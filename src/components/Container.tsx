import React, { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import { type ClipTrack } from '@waveform-playlist/core';
import { getGlobalAudioContext } from '@waveform-playlist/playout';
import { WaveformPlaylistProvider } from '@waveform-playlist/browser';
import { LANGUAGE_SUPPORT, VOICES_DATALIST } from '~/data/voices';
import { STORY_NARRATOR_ID, STORY_NARRATOR_NAME, type StoryDialogue, type StoryScript } from '~/lib/story-script';
import { saveAudioOutput } from '~/lib/local-audio/indexeddb';
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from '~/components/ui/resizable';
import { PlaylistWithDrag } from './container/PlaylistWithDrag';
import { ScriptNotebook } from './script/ScriptNotebook';
import {
  INITIAL_SEED_AUDIO,
  createTemplateTracks,
  syncTracksWithNames,
  type StoryCastMember,
  type StoryCharacter,
} from './container/constants';
import {
  appendAudioBufferToTrack,
  appendAudioBufferToTrackAtTime,
  base64ToBlob,
  buildClipWithProcessedAudio,
  getTimelineEndTime,
  processClipAudioBufferWithEffect,
  type ClipEffectId,
} from './container/utils';

interface PendingMediaClip {
  id: string;
  file: File;
}

interface MultiClipExampleProps {
  pendingMediaClip?: PendingMediaClip | null;
  onPendingMediaClipHandled?: (id: string) => void;
  initialStoryScript?: StoryScript | null;
  onStoryScriptChange?: (script: StoryScript) => void;
}

const DEFAULT_NARRATOR_VOICE = VOICES_DATALIST[0]?.name ?? 'Shubh';
const DEFAULT_CHARACTER_VOICE = VOICES_DATALIST[1]?.name ?? DEFAULT_NARRATOR_VOICE;
const INITIAL_CHARACTER_NAME = 'Character 1';

function normalizeCharacterName(name: string): string {
  return name.trim().replace(/\s+/g, ' ');
}

function buildInitialNarratorVoice(initialStoryScript?: StoryScript | null): string {
  return initialStoryScript?.narrator?.voice || DEFAULT_NARRATOR_VOICE;
}

function buildInitialCharacters(initialStoryScript?: StoryScript | null): StoryCharacter[] {
  if (initialStoryScript?.characters?.length) {
    return initialStoryScript.characters.map((character, index) => ({
      id: character.id || `character-${index + 1}`,
      name: normalizeCharacterName(character.name) || `Character ${index + 1}`,
      voice: character.voice || VOICES_DATALIST[(index + 1) % VOICES_DATALIST.length]?.name || DEFAULT_CHARACTER_VOICE,
    }));
  }

  return [
    {
      id: 'character-1',
      name: INITIAL_CHARACTER_NAME,
      voice: DEFAULT_CHARACTER_VOICE,
    },
  ];
}

function buildInitialDialogues(initialStoryScript?: StoryScript | null): StoryDialogue[] {
  return initialStoryScript?.dialogues ?? [];
}

function areDialoguesEqual(a: StoryDialogue[], b: StoryDialogue[]): boolean {
  if (a === b) {
    return true;
  }

  if (a.length !== b.length) {
    return false;
  }

  for (let index = 0; index < a.length; index += 1) {
    const left = a[index];
    const right = b[index];

    if (
      left.id !== right.id ||
      left.speakerId !== right.speakerId ||
      left.languageCode !== right.languageCode ||
      left.text !== right.text
    ) {
      return false;
    }
  }

  return true;
}

export function MultiClipExample({
  pendingMediaClip,
  onPendingMediaClipHandled,
  initialStoryScript,
  onStoryScriptChange,
}: MultiClipExampleProps) {
  const initialCharacters = buildInitialCharacters(initialStoryScript);
  const [tracks, setTracks] = useState<ClipTrack[]>(() =>
    createTemplateTracks([STORY_NARRATOR_NAME, ...initialCharacters.map((character) => character.name)]),
  );
  const [error, setError] = useState<Error | null>(null);
  const [loadedCount, setLoadedCount] = useState(0);
  const [applyingClipEffect, setApplyingClipEffect] = useState(false);
  const [recording, setRecording] = useState(false);
  const [narratorVoice, setNarratorVoice] = useState(() => buildInitialNarratorVoice(initialStoryScript));
  const [characters, setCharacters] = useState<StoryCharacter[]>(() => initialCharacters);
  const [dialogues, setDialogues] = useState<StoryDialogue[]>(() => buildInitialDialogues(initialStoryScript));
  const [selectedInputCharacterId, setSelectedInputCharacterId] = useState<string>(STORY_NARRATOR_ID);
  const [viewportWidth, setViewportWidth] = useState<number>(typeof window !== 'undefined' ? window.innerWidth : 1200);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const recordingStreamRef = useRef<MediaStream | null>(null);
  const lastHandledPendingClipRef = useRef<string | null>(null);

  const castMembers = useMemo<StoryCastMember[]>(
    () => [
      { id: STORY_NARRATOR_ID, name: STORY_NARRATOR_NAME, voice: narratorVoice, isNarrator: true },
      ...characters.map((character) => ({ ...character, isNarrator: false })),
    ],
    [characters, narratorVoice],
  );

  const castMemberById = useMemo(() => {
    return new Map(castMembers.map((member) => [member.id, member]));
  }, [castMembers]);

  const selectedInputTrackName = castMemberById.get(selectedInputCharacterId)?.name ?? castMembers[0]?.name ?? STORY_NARRATOR_NAME;
  const characterTargets = useMemo(() => castMembers.map((member) => ({ id: member.id, name: member.name })), [castMembers]);

  const notifyOutputsChanged = useCallback(() => {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('bulbul:outputs-changed'));
    }
  }, []);

  const persistBlobToIndexedDb = useCallback(
    async (input: { source: 'generated' | 'recorded'; name: string; mimeType: string; blob: Blob; durationMs?: number | null }) => {
      await saveAudioOutput({
        source: input.source,
        name: input.name,
        mimeType: input.mimeType,
        blob: input.blob,
        bytes: input.blob.size,
        durationMs: input.durationMs ?? null,
      });
      notifyOutputsChanged();
    },
    [notifyOutputsChanged],
  );

  const appendToTrack = useCallback((targetTrackName: string, audioBuffer: AudioBuffer, clipName: string) => {
    setTracks((prev) => appendAudioBufferToTrack(prev, targetTrackName, audioBuffer, clipName));
  }, []);

  const handleDialoguesChange = useCallback((nextDialogues: StoryDialogue[]) => {
    setDialogues((current) => (areDialoguesEqual(current, nextDialogues) ? current : nextDialogues));
  }, []);

  useEffect(() => {
    if (!castMemberById.has(selectedInputCharacterId)) {
      setSelectedInputCharacterId(castMembers[0]?.id ?? STORY_NARRATOR_ID);
    }
  }, [castMemberById, castMembers, selectedInputCharacterId]);

  useEffect(() => {
    if (!onStoryScriptChange) {
      return;
    }

    onStoryScriptChange({
      narrator: {
        id: STORY_NARRATOR_ID,
        name: STORY_NARRATOR_NAME,
        voice: narratorVoice,
      },
      characters: characters.map((character) => ({
        id: character.id,
        name: character.name,
        voice: character.voice,
      })),
      dialogues: dialogues.map((dialogue) => ({
        id: dialogue.id,
        speakerId: dialogue.speakerId,
        languageCode: dialogue.languageCode,
        text: dialogue.text,
      })),
    });
  }, [characters, dialogues, narratorVoice, onStoryScriptChange]);

  useEffect(() => {
    setTracks((prev) => syncTracksWithNames(prev, castMembers.map((member) => member.name)));
  }, [castMembers]);

  useEffect(() => {
    const onResize = () => setViewportWidth(window.innerWidth);
    window.addEventListener('resize', onResize);

    return () => {
      window.removeEventListener('resize', onResize);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    const audioContext = getGlobalAudioContext();

    const loadSeedAudio = async () => {
      for (const seed of INITIAL_SEED_AUDIO) {
        try {
          const response = await fetch(seed.src);
          if (!response.ok) {
            throw new Error(`Failed to fetch ${seed.src}: ${response.statusText}`);
          }

          const arrayBuffer = await response.arrayBuffer();
          const audioBuffer = await audioContext.decodeAudioData(arrayBuffer);

          if (!cancelled) {
            appendToTrack(seed.track, audioBuffer, seed.label);
            setLoadedCount((prev) => prev + 1);
          }
        } catch (err) {
          if (!cancelled) {
            console.error(`Failed to load ${seed.src}:`, err);
            setError(err as Error);
          }
        }
      }
    };

    void loadSeedAudio();

    return () => {
      cancelled = true;
    };
  }, [appendToTrack]);

  useEffect(() => {
    return () => {
      if (recordingStreamRef.current) {
        recordingStreamRef.current.getTracks().forEach((track) => track.stop());
        recordingStreamRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (!pendingMediaClip) {
      return;
    }

    if (lastHandledPendingClipRef.current === pendingMediaClip.id) {
      return;
    }

    lastHandledPendingClipRef.current = pendingMediaClip.id;

    const addPendingMedia = async () => {
      try {
        const audioContext = getGlobalAudioContext();
        const arrayBuffer = await pendingMediaClip.file.arrayBuffer();
        const audioBuffer = await audioContext.decodeAudioData(arrayBuffer);
        appendToTrack(selectedInputTrackName, audioBuffer, pendingMediaClip.file.name);
      } catch (err) {
        console.error('Failed to add media from library:', err);
        setError(err as Error);
      } finally {
        onPendingMediaClipHandled?.(pendingMediaClip.id);
      }
    };

    void addPendingMedia();
  }, [appendToTrack, onPendingMediaClipHandled, pendingMediaClip, selectedInputTrackName]);

  const handleGenerateDialogueAudio = useCallback(
    async ({ text, voice, languageCode }: { text: string; voice: string; languageCode: string }) => {
      const trimmedText = text.trim();
      if (!trimmedText) {
        return null;
      }

      const response = await fetch('/api/audio/generate', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          text: trimmedText,
          voice,
          languageCode,
        }),
      });

      const payload = (await response.json()) as {
        error?: string;
        warning?: string | null;
        audioBase64?: string | null;
        mimeType?: string;
        persistTarget?: 'indexeddb' | 'cloud' | 'indexeddb_fallback';
      };

      if (!response.ok) {
        throw new Error(payload.error || `Failed to generate audio (${response.status})`);
      }

      const audioBase64 = payload.audioBase64 ?? null;
      const mimeType = payload.mimeType || 'audio/wav';
      const persistTarget = payload.persistTarget ?? 'indexeddb';

      if (audioBase64 && (persistTarget === 'indexeddb' || persistTarget === 'indexeddb_fallback')) {
        const blob = base64ToBlob(audioBase64, mimeType);
        await persistBlobToIndexedDb({
          source: 'generated',
          name: `generated-${Date.now()}.wav`,
          mimeType,
          blob,
          durationMs: null,
        });
      }

      if (persistTarget === 'cloud') {
        notifyOutputsChanged();
      }

      if (payload.warning) {
        console.warn(payload.warning);
      }

      return audioBase64;
    },
    [notifyOutputsChanged, persistBlobToIndexedDb],
  );

  const handleAppendGeneratedAudioToCharacterTrack = useCallback(
    async ({ audioBase64, clipName, characterId }: { audioBase64: string; clipName: string; characterId: string }) => {
      const targetCharacter = castMemberById.get(characterId);
      if (!targetCharacter) {
        throw new Error('Selected character track does not exist.');
      }

      try {
        const audioContext = getGlobalAudioContext();
        const wavBuffer = await base64ToBlob(audioBase64, 'audio/wav').arrayBuffer();
        const audioBuffer = await audioContext.decodeAudioData(wavBuffer);
        setTracks((prev) => {
          const startTime = getTimelineEndTime(prev);
          return appendAudioBufferToTrackAtTime(prev, targetCharacter.name, audioBuffer, clipName, startTime);
        });
      } catch (err) {
        setError(err as Error);
        throw err;
      }
    },
    [castMemberById],
  );

  const handlePickLocalAudio = () => {
    fileInputRef.current?.click();
  };

  const handleLocalAudioSelected = async (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []);
    if (!files.length) {
      return;
    }

    try {
      const audioContext = getGlobalAudioContext();
      for (const file of files) {
        const arrayBuffer = await file.arrayBuffer();
        const audioBuffer = await audioContext.decodeAudioData(arrayBuffer);
        appendToTrack(selectedInputTrackName, audioBuffer, file.name);
      }
    } catch (err) {
      console.error('Failed to add local audio:', err);
      setError(err as Error);
    } finally {
      event.target.value = '';
    }
  };

  const handleStartRecording = async () => {
    try {
      if (!navigator.mediaDevices || !window.MediaRecorder) {
        throw new Error('Media recording is not supported in this browser.');
      }

      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mediaRecorder = new MediaRecorder(stream);

      recordingStreamRef.current = stream;
      mediaRecorderRef.current = mediaRecorder;
      recordedChunksRef.current = [];

      mediaRecorder.ondataavailable = (evt) => {
        if (evt.data.size > 0) {
          recordedChunksRef.current.push(evt.data);
        }
      };

      mediaRecorder.onstop = async () => {
        try {
          const blob = new Blob(recordedChunksRef.current, { type: mediaRecorder.mimeType || 'audio/webm' });
          const audioContext = getGlobalAudioContext();
          const arrayBuffer = await blob.arrayBuffer();
          const audioBuffer = await audioContext.decodeAudioData(arrayBuffer);
          appendToTrack(selectedInputTrackName, audioBuffer, 'Mic Recording');

          const recordingName = `mic-recording-${Date.now()}.${blob.type.includes('wav') ? 'wav' : 'webm'}`;
          const recordingFile = new File([blob], recordingName, { type: blob.type || 'audio/webm' });
          const formData = new FormData();
          formData.append('audio', recordingFile);
          formData.append('durationMs', String(Math.round(audioBuffer.duration * 1000)));

          const uploadResponse = await fetch('/api/audio/upload-recording', {
            method: 'POST',
            body: formData,
          });

          const uploadPayload = (await uploadResponse.json()) as {
            error?: string;
            warning?: string | null;
            persistTarget?: 'indexeddb' | 'cloud' | 'indexeddb_fallback';
          };

          if (!uploadResponse.ok) {
            throw new Error(uploadPayload.error || `Failed to persist recording (${uploadResponse.status})`);
          }

          if (uploadPayload.persistTarget === 'indexeddb' || uploadPayload.persistTarget === 'indexeddb_fallback') {
            await persistBlobToIndexedDb({
              source: 'recorded',
              name: recordingFile.name,
              mimeType: recordingFile.type || 'audio/webm',
              blob,
              durationMs: Math.round(audioBuffer.duration * 1000),
            });
          }

          if (uploadPayload.persistTarget === 'cloud') {
            notifyOutputsChanged();
          }

          if (uploadPayload.warning) {
            console.warn(uploadPayload.warning);
          }
        } catch (err) {
          console.error('Failed to process recording:', err);
          try {
            const blob = new Blob(recordedChunksRef.current, { type: mediaRecorder.mimeType || 'audio/webm' });
            await persistBlobToIndexedDb({
              source: 'recorded',
              name: `mic-recording-${Date.now()}.webm`,
              mimeType: blob.type || 'audio/webm',
              blob,
              durationMs: null,
            });
          } catch (persistError) {
            console.error('Failed to save recording locally after upload error:', persistError);
          }
          setError(err as Error);
        } finally {
          if (recordingStreamRef.current) {
            recordingStreamRef.current.getTracks().forEach((track) => track.stop());
            recordingStreamRef.current = null;
          }
          mediaRecorderRef.current = null;
          recordedChunksRef.current = [];
        }
      };

      mediaRecorder.start();
      setRecording(true);
    } catch (err) {
      console.error('Failed to start recording:', err);
      setError(err as Error);
      setRecording(false);
    }
  };

  const handleStopRecording = () => {
    if (!mediaRecorderRef.current) {
      return;
    }

    if (mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }

    setRecording(false);
  };

  const handleAddCharacter = useCallback(
    (input: { name: string; voice: string }) => {
      const normalizedName = normalizeCharacterName(input.name);
      if (!normalizedName) {
        return 'Enter a character name.';
      }

      const duplicateName = castMembers.some((member) => member.name.toLowerCase() === normalizedName.toLowerCase());
      if (duplicateName) {
        return 'Character name already exists. Use a unique name.';
      }

      const nextCharacter: StoryCharacter = {
        id: `character-${crypto.randomUUID()}`,
        name: normalizedName,
        voice: input.voice,
      };

      setCharacters((prev) => [...prev, nextCharacter]);
      setSelectedInputCharacterId(nextCharacter.id);
      return null;
    },
    [castMembers],
  );

  const handleCharacterVoiceChange = useCallback((characterId: string, voice: string) => {
    setCharacters((prev) =>
      prev.map((character) => (character.id === characterId ? { ...character, voice } : character)),
    );
  }, []);

  const handleRemoveCharacter = useCallback((characterId: string) => {
    setCharacters((prev) => prev.filter((character) => character.id !== characterId));
    setSelectedInputCharacterId((current) => (current === characterId ? STORY_NARRATOR_ID : current));
  }, []);

  const handleRemoveClip = useCallback((trackId: string, clipId: string) => {
    setTracks((prev) =>
      prev.map((track) =>
        track.id !== trackId
          ? track
          : {
            ...track,
            clips: track.clips.filter((clip) => clip.id !== clipId),
          },
      ),
    );
  }, []);

  const handleApplyClipEffect = useCallback(
    async (trackId: string, clipId: string, effectId: ClipEffectId) => {
      const targetTrack = tracks.find((track) => track.id === trackId);
      const targetClip = targetTrack?.clips.find((clip) => clip.id === clipId);
      if (!targetClip) {
        return;
      }

      try {
        setApplyingClipEffect(true);
        const processedBuffer = await processClipAudioBufferWithEffect(targetClip, effectId);
        setTracks((prev) =>
          prev.map((track) =>
            track.id !== trackId
              ? track
              : {
                ...track,
                clips: track.clips.map((clip) =>
                  clip.id !== clipId ? clip : buildClipWithProcessedAudio(clip, processedBuffer, effectId),
                ),
              },
          ),
        );
      } catch (err) {
        console.error('Failed to apply clip effect:', err);
        setError(err as Error);
      } finally {
        setApplyingClipEffect(false);
      }
    },
    [tracks],
  );

  const handleRemoveTrack = useCallback(
    (trackIndex: number) => {
      const track = tracks[trackIndex];
      if (!track) {
        return;
      }

      const matchedMember = castMembers.find((member) => member.name === track.name);
      if (!matchedMember || matchedMember.isNarrator) {
        return;
      }

      handleRemoveCharacter(matchedMember.id);
    },
    [castMembers, handleRemoveCharacter, tracks],
  );

  const loading = loadedCount < INITIAL_SEED_AUDIO.length;
  const totalClips = tracks.reduce((sum, track) => sum + track.clips.length, 0);
  const waveHeight = useMemo(() => {
    const growthSteps = Math.max(0, totalClips - 3);
    return Math.min(180, 90 + growthSteps * 6);
  }, [totalClips]);
  const samplesPerPixel = viewportWidth < 768 ? 1536 : 1024;

  if (error) {
    return (
      <div className="rounded-xl border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive">
        Error: {error.message}
      </div>
    );
  }

  return (
    <div className="space-y-2 h-full">
      <input
        ref={fileInputRef}
        type="file"
        accept="audio/*"
        multiple
        onChange={handleLocalAudioSelected}
        style={{ display: 'none' }}
      />

      <ResizablePanelGroup orientation="vertical" className="h-[80vh] min-h-[720px] rounded-xl ">
        <ResizablePanel defaultSize={40} minSize={26} className="overflow-hidden">
          <ScriptNotebook
            voices={VOICES_DATALIST}
            languages={LANGUAGE_SUPPORT.map((language) => ({ label: language.label, code: language.code }))}
            castMembers={castMembers}
            initialDialogues={dialogues}
            onNarratorVoiceChange={setNarratorVoice}
            onCharacterVoiceChange={handleCharacterVoiceChange}
            onAddCharacter={handleAddCharacter}
            onRemoveCharacter={handleRemoveCharacter}
            onGenerateDialogueAudio={handleGenerateDialogueAudio}
            onAppendGeneratedAudioToCharacterTrack={handleAppendGeneratedAudioToCharacterTrack}
            onDialoguesChange={handleDialoguesChange}
          />
        </ResizablePanel>
        <ResizableHandle withHandle />
        <ResizablePanel defaultSize={60} minSize={28} className="overflow-auto w-full">
          <WaveformPlaylistProvider
            tracks={tracks}
            samplesPerPixel={samplesPerPixel}
            mono
            waveHeight={waveHeight}
            automaticScroll
            controls={{ show: true, width: viewportWidth < 768 ? 150 : 200 }}
            timescale
            barWidth={4}
            barGap={2}
          >
            <PlaylistWithDrag
              tracks={tracks}
              onTracksChange={setTracks}
              onRemoveTrack={handleRemoveTrack}
              onRemoveClip={handleRemoveClip}
              onApplyClipEffect={handleApplyClipEffect}
              applyingClipEffect={applyingClipEffect}
              loading={loading}
              loadedCount={loadedCount}
              totalCount={INITIAL_SEED_AUDIO.length}
              characterTargets={characterTargets}
              selectedInputCharacterId={selectedInputCharacterId}
              onInputCharacterChange={setSelectedInputCharacterId}
              onPickLocalAudio={handlePickLocalAudio}
              onStartRecording={handleStartRecording}
              onStopRecording={handleStopRecording}
              recording={recording}
            />
          </WaveformPlaylistProvider>
        </ResizablePanel>
      </ResizablePanelGroup>
    </div>
  );
}

export default MultiClipExample;
