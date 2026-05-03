import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Dialog as DialogPrimitive } from 'radix-ui';
import { Plus, Trash2, Play, Loader2, ArrowDownToLine, UserPlus, ChevronsUpDown } from 'lucide-react';
import { ReactTransliterate, RenderComponentProps, type Language } from 'better-react-transliterate';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '../ui/collapsible';
import { Button } from '../ui/button';
import type { StoryDialogue } from '~/lib/story-script';

interface LanguageOption {
  label: string;
  code: string;
}

interface VoiceOption {
  name: string;
  gender: string;
}

interface CastMemberOption {
  id: string;
  name: string;
  voice: string;
  isNarrator: boolean;
}

type DialogueStatus = 'idle' | 'generating' | 'ready' | 'adding' | 'error';

interface DialogueCell {
  id: string;
  speakerId: string;
  languageCode: string;
  text: string;
  status: DialogueStatus;
  progress: number;
  audioBase64: string | null;
  errorMessage: string | null;
}

interface ScriptNotebookProps {
  voices: VoiceOption[];
  languages: LanguageOption[];
  castMembers: CastMemberOption[];
  initialDialogues?: StoryDialogue[];
  onNarratorVoiceChange: (voice: string) => void;
  onCharacterVoiceChange: (characterId: string, voice: string) => void;
  onAddCharacter: (input: { name: string; voice: string }) => string | null;
  onRemoveCharacter: (characterId: string) => void;
  onGenerateDialogueAudio: (input: {
    text: string;
    voice: string;
    languageCode: string;
    dialogueId: string;
    characterId: string;
    characterName: string;
  }) => Promise<string | null>;
  onAppendGeneratedAudioToCharacterTrack: (input: { audioBase64: string; clipName: string; characterId: string }) => Promise<void>;
  onDialoguesChange?: (dialogues: StoryDialogue[]) => void;
}

const TRANSLITERATION_LANGS: Record<string, Language> = {
  hi: 'hi',
  bn: 'bn',
  gu: 'gu',
  kn: 'kn',
  ml: 'ml',
  mr: 'mr',
  or: 'or',
  pa: 'pa',
  ta: 'ta',
  te: 'te',
};

function getTransliterationLang(languageCode: string): Language | null {
  const normalized = languageCode.split('-')[0]?.toLowerCase();
  if (!normalized) {
    return null;
  }
  return TRANSLITERATION_LANGS[normalized] ?? null;
}

function getDefaultSpeakerId(castMembers: CastMemberOption[]): string {
  return castMembers.find((member) => !member.isNarrator)?.id ?? castMembers[0]?.id ?? 'narrator';
}

const BULK_GENERATION_GAP_MS = 1200;
const RATE_LIMIT_BACKOFF_BASE_MS = 2500;
const RATE_LIMIT_MAX_RETRIES = 3;

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isRateLimitError(error: unknown): boolean {
  const message = (error as Error)?.message?.toLowerCase() ?? '';
  return message.includes('429') || message.includes('rate limit') || message.includes('too many requests');
}

function createCell(castMembers: CastMemberOption[], languages: LanguageOption[], index: number): DialogueCell {
  return {
    id: `${Date.now()}-${index}-${crypto.randomUUID()}`,
    speakerId: getDefaultSpeakerId(castMembers),
    languageCode: languages[0]?.code ?? 'en-IN',
    text: '',
    status: 'idle',
    progress: 0,
    audioBase64: null,
    errorMessage: null,
  };
}

function createCellFromDialogue(
  dialogue: StoryDialogue,
  castMembers: CastMemberOption[],
  languages: LanguageOption[],
  index: number,
): DialogueCell {
  return {
    id: dialogue.id || `${Date.now()}-${index}-${crypto.randomUUID()}`,
    speakerId: dialogue.speakerId || getDefaultSpeakerId(castMembers),
    languageCode: dialogue.languageCode || languages[0]?.code || 'en-IN',
    text: dialogue.text || '',
    status: 'idle',
    progress: 0,
    audioBase64: null,
    errorMessage: null,
  };
}

export function ScriptNotebook({
  voices,
  languages,
  castMembers,
  initialDialogues,
  onNarratorVoiceChange,
  onCharacterVoiceChange,
  onAddCharacter,
  onRemoveCharacter,
  onGenerateDialogueAudio,
  onAppendGeneratedAudioToCharacterTrack,
  onDialoguesChange,
}: ScriptNotebookProps) {
  const [cells, setCells] = useState<DialogueCell[]>(() =>
    initialDialogues?.length
      ? initialDialogues.map((dialogue, index) => createCellFromDialogue(dialogue, castMembers, languages, index))
      : [createCell(castMembers, languages, 0), createCell(castMembers, languages, 1)],
  );
  const [characterDialogOpen, setCharacterDialogOpen] = useState(false);
  const [characterDialogError, setCharacterDialogError] = useState<string | null>(null);
  const [newCharacterName, setNewCharacterName] = useState('');
  const [newCharacterVoice, setNewCharacterVoice] = useState(voices[0]?.name ?? 'Shubh');
  const [bulkProcessing, setBulkProcessing] = useState(false);
  const [bulkStatusMessage, setBulkStatusMessage] = useState<string | null>(null);
  const cellsRef = useRef<DialogueCell[]>(cells);

  const narrator = useMemo(() => castMembers.find((member) => member.isNarrator) ?? null, [castMembers]);
  const characters = useMemo(() => castMembers.filter((member) => !member.isNarrator), [castMembers]);
  const castMemberById = useMemo(() => {
    return new Map(castMembers.map((member) => [member.id, member]));
  }, [castMembers]);

  useEffect(() => {
    if (voices.length && !voices.some((voice) => voice.name === newCharacterVoice)) {
      setNewCharacterVoice(voices[0].name);
    }
  }, [newCharacterVoice, voices]);

  useEffect(() => {
    if (!castMembers.length) {
      return;
    }

    const defaultSpeakerId = getDefaultSpeakerId(castMembers);
    setCells((prev) =>
      prev.map((cell) =>
        castMemberById.has(cell.speakerId)
          ? cell
          : {
            ...cell,
            speakerId: defaultSpeakerId,
            status: 'idle',
            progress: 0,
            audioBase64: null,
            errorMessage: null,
          },
      ),
    );
  }, [castMemberById, castMembers]);

  useEffect(() => {
    if (!onDialoguesChange) {
      return;
    }

    onDialoguesChange(
      cells.map((cell) => ({
        id: cell.id,
        speakerId: cell.speakerId,
        languageCode: cell.languageCode,
        text: cell.text,
      })),
    );
  }, [cells, onDialoguesChange]);

  useEffect(() => {
    cellsRef.current = cells;
  }, [cells]);

  const completedCount = useMemo(() => cells.filter((cell) => cell.status === 'ready').length, [cells]);
  const activeCount = useMemo(() => cells.filter((cell) => cell.status === 'generating' || cell.status === 'adding').length, [cells]);
  const progressPercent = useMemo(() => {
    if (!cells.length) {
      return 0;
    }
    const totalProgress = cells.reduce((sum, cell) => sum + cell.progress, 0);
    return Math.min(100, Math.round(totalProgress / cells.length));
  }, [cells]);

  const updateCell = (id: string, updater: (cell: DialogueCell) => DialogueCell) => {
    setCells((prev) => prev.map((cell) => (cell.id === id ? updater(cell) : cell)));
  };

  const addCell = () => {
    setCells((prev) => [...prev, createCell(castMembers, languages, prev.length)]);
  };

  const removeCell = (id: string) => {
    setCells((prev) => prev.filter((cell) => cell.id !== id));
  };

  const handleAddCharacter = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmedName = newCharacterName.trim();

    if (!trimmedName) {
      setCharacterDialogError('Enter a character name.');
      return;
    }

    const errorMessage = onAddCharacter({ name: trimmedName, voice: newCharacterVoice });
    if (errorMessage) {
      setCharacterDialogError(errorMessage);
      return;
    }

    setCharacterDialogError(null);
    setNewCharacterName('');
    setCharacterDialogOpen(false);
  };

  const generateCellAudio = async (cellId: string) => {
    const cell = cells.find((item) => item.id === cellId);
    if (!cell || !cell.text.trim()) {
      return;
    }

    const speaker = castMemberById.get(cell.speakerId);
    if (!speaker) {
      updateCell(cellId, (current) => ({
        ...current,
        status: 'error',
        progress: 0,
        errorMessage: 'Select a valid character for this dialogue.',
      }));
      return;
    }

    updateCell(cellId, (current) => ({
      ...current,
      status: 'generating',
      progress: 15,
      errorMessage: null,
    }));

    try {
      const audioBase64 = await onGenerateDialogueAudio({
        text: cell.text.trim(),
        voice: speaker.voice,
        languageCode: cell.languageCode,
        dialogueId: cell.id,
        characterId: speaker.id,
        characterName: speaker.name,
      });

      if (!audioBase64) {
        updateCell(cellId, (current) => ({
          ...current,
          status: 'error',
          progress: 0,
          errorMessage: 'No audio returned from API.',
        }));
        return;
      }

      updateCell(cellId, (current) => ({
        ...current,
        status: 'ready',
        progress: 100,
        audioBase64,
        errorMessage: null,
      }));
    } catch (error) {
      updateCell(cellId, (current) => ({
        ...current,
        status: 'error',
        progress: 0,
        errorMessage: (error as Error).message,
      }));
    }
  };

  const appendCellAudioToTrack = async (cell: DialogueCell, index: number) => {
    if (!cell.audioBase64) {
      return;
    }

    const speaker = castMemberById.get(cell.speakerId);
    if (!speaker) {
      updateCell(cell.id, (current) => ({
        ...current,
        status: 'error',
        progress: 0,
        errorMessage: 'Select a valid character before adding to track.',
      }));
      return;
    }

    updateCell(cell.id, (current) => ({ ...current, status: 'adding', progress: 100 }));
    try {
      await onAppendGeneratedAudioToCharacterTrack({
        audioBase64: cell.audioBase64,
        clipName: `${speaker.name} - Line ${index + 1}`,
        characterId: speaker.id,
      });
      updateCell(cell.id, (current) => ({ ...current, status: 'ready', progress: 100 }));
    } catch (error) {
      updateCell(cell.id, (current) => ({
        ...current,
        status: 'error',
        progress: 0,
        errorMessage: (error as Error).message,
      }));
    }
  };

  const generateDialogueWithRetry = async (input: {
    text: string;
    voice: string;
    languageCode: string;
    dialogueId: string;
    characterId: string;
    characterName: string;
  }): Promise<string | null> => {
    let attempt = 0;
    while (true) {
      try {
        return await onGenerateDialogueAudio(input);
      } catch (error) {
        if (!isRateLimitError(error) || attempt >= RATE_LIMIT_MAX_RETRIES) {
          throw error;
        }
        attempt += 1;
        await wait(RATE_LIMIT_BACKOFF_BASE_MS * 2 ** (attempt - 1));
      }
    }
  };

  const generateAndAppendAllDialogues = async () => {
    if (bulkProcessing) {
      return;
    }

    const queue = cellsRef.current
      .map((cell, index) => ({ cellId: cell.id, index }))
      .filter(({ cellId }) => {
        const cell = cellsRef.current.find((item) => item.id === cellId);
        return Boolean(cell?.text.trim());
      });

    if (!queue.length) {
      setBulkStatusMessage('No dialogue text available to generate.');
      return;
    }

    setBulkProcessing(true);
    setBulkStatusMessage(`Queued ${queue.length} dialogue${queue.length === 1 ? '' : 's'}...`);

    let processed = 0;

    for (const entry of queue) {
      const currentCell = cellsRef.current.find((item) => item.id === entry.cellId);
      if (!currentCell || !currentCell.text.trim()) {
        continue;
      }

      const speaker = castMemberById.get(currentCell.speakerId);
      if (!speaker) {
        updateCell(currentCell.id, (cell) => ({
          ...cell,
          status: 'error',
          progress: 0,
          errorMessage: 'Select a valid character for this dialogue.',
        }));
        processed += 1;
        setBulkStatusMessage(`Processed ${processed}/${queue.length}`);
        continue;
      }

      updateCell(currentCell.id, (cell) => ({
        ...cell,
        status: 'generating',
        progress: 15,
        errorMessage: null,
      }));

      try {
        const audioBase64 = await generateDialogueWithRetry({
          text: currentCell.text.trim(),
          voice: speaker.voice,
          languageCode: currentCell.languageCode,
          dialogueId: currentCell.id,
          characterId: speaker.id,
          characterName: speaker.name,
        });

        if (!audioBase64) {
          updateCell(currentCell.id, (cell) => ({
            ...cell,
            status: 'error',
            progress: 0,
            errorMessage: 'No audio returned from API.',
          }));
        } else {
          updateCell(currentCell.id, (cell) => ({
            ...cell,
            status: 'ready',
            progress: 100,
            audioBase64,
            errorMessage: null,
          }));

          updateCell(currentCell.id, (cell) => ({ ...cell, status: 'adding', progress: 100 }));
          await onAppendGeneratedAudioToCharacterTrack({
            audioBase64,
            clipName: `${speaker.name} - Line ${entry.index + 1}`,
            characterId: speaker.id,
          });
          updateCell(currentCell.id, (cell) => ({ ...cell, status: 'ready', progress: 100 }));
        }
      } catch (error) {
        updateCell(currentCell.id, (cell) => ({
          ...cell,
          status: 'error',
          progress: 0,
          errorMessage: (error as Error).message || 'Failed to generate audio.',
        }));
      }

      processed += 1;
      setBulkStatusMessage(`Processed ${processed}/${queue.length}`);
      if (processed < queue.length) {
        await wait(BULK_GENERATION_GAP_MS);
      }
    }

    setBulkProcessing(false);
    setBulkStatusMessage(`Completed ${processed}/${queue.length} dialogue${queue.length === 1 ? '' : 's'}.`);
  };
  const [isOpen, setIsOpen] = useState(false);

  return (
    <div className="flex h-full flex-col gap-3 overflow-hidden rounded-xl bg-card p-3 text-foreground">
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          onClick={() => void generateAndAppendAllDialogues()}
          disabled={bulkProcessing || activeCount > 0}
          variant='secondary'
          className="inline-flex items-center gap-1 rounded-md border border-input bg-background px-2 py-1 text-xs text-foreground hover:bg-muted disabled:cursor-not-allowed disabled:opacity-60"
        >
          {bulkProcessing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ArrowDownToLine className="h-3.5 w-3.5" />}
          {bulkProcessing ? 'Generating & Adding...' : 'Add All Dialogues'}
        </Button>
        {bulkStatusMessage ? <span className="text-xs text-muted-foreground">{bulkStatusMessage}</span> : null}
      </div>

      <Collapsible
        open={isOpen}
        onOpenChange={setIsOpen}
        className=" rounded-lg  border-border/70 bg-background/70 p-1">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Cast & Voice Mapping</h3>
          <div className='flex gap-2 items-center'>


            <DialogPrimitive.Root
              open={characterDialogOpen}
              onOpenChange={(open) => {
                setCharacterDialogOpen(open);
                if (!open) {
                  setCharacterDialogError(null);
                }
              }}
            >
              <DialogPrimitive.Trigger asChild>
                <button
                  type="button"
                  className="inline-flex items-center gap-1 rounded-md border border-input bg-background px-2 py-1 text-xs text-foreground hover:bg-muted"
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  Add Character
                </button>
              </DialogPrimitive.Trigger>
              <DialogPrimitive.Portal>
                <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[1px]" />
                <DialogPrimitive.Content className="fixed left-1/2 top-1/2 z-50 w-[min(94vw,420px)] -translate-x-1/2 -translate-y-1/2 rounded-xl border border-border bg-card p-4 shadow-lg">
                  <DialogPrimitive.Title className="text-sm font-semibold">Add Character</DialogPrimitive.Title>
                  <DialogPrimitive.Description className="mt-1 text-xs text-muted-foreground">
                    Create a character and assign a voice. A matching waveform track is added automatically.
                  </DialogPrimitive.Description>
                  <form onSubmit={handleAddCharacter} className="mt-3 space-y-3">
                    <div className="space-y-1">
                      <label htmlFor="new-character-name" className="text-xs text-muted-foreground">
                        Name
                      </label>
                      <input
                        id="new-character-name"
                        value={newCharacterName}
                        onChange={(event) => setNewCharacterName(event.target.value)}
                        placeholder="e.g. Old Wizard"
                        className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm text-foreground"
                      />
                    </div>
                    <div className="space-y-1">
                      <label htmlFor="new-character-voice" className="text-xs text-muted-foreground">
                        Voice
                      </label>
                      <select
                        id="new-character-voice"
                        value={newCharacterVoice}
                        onChange={(event) => setNewCharacterVoice(event.target.value)}
                        className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm text-foreground"
                      >
                        {voices.map((voice) => (
                          <option key={voice.name} value={voice.name}>
                            {voice.name} ({voice.gender})
                          </option>
                        ))}
                      </select>
                    </div>
                    {characterDialogError ? <p className="text-xs text-destructive">{characterDialogError}</p> : null}
                    <div className="flex justify-end gap-2">
                      <DialogPrimitive.Close asChild>
                        <button
                          type="button"
                          className="rounded-md border border-input bg-background px-2 py-1 text-xs text-foreground hover:bg-muted"
                        >
                          Cancel
                        </button>
                      </DialogPrimitive.Close>
                      <button
                        type="submit"
                        className="rounded-md border border-input bg-primary px-2 py-1 text-xs text-primary-foreground hover:opacity-90"
                      >
                        Add Character
                      </button>
                    </div>
                  </form>
                </DialogPrimitive.Content>
              </DialogPrimitive.Portal>
            </DialogPrimitive.Root>
            <CollapsibleTrigger asChild>
              <Button variant="ghost" size="icon" className="size-8">
                <ChevronsUpDown />
                <span className="sr-only">Toggle details</span>
              </Button>
            </CollapsibleTrigger>
          </div>
        </div>

        <CollapsibleContent className="space-y-2">
          {narrator ? (
            <div className="flex flex-wrap items-center gap-2 rounded-md border border-border/70 bg-background/90 p-2">
              <span className="w-20 text-xs font-medium">Narrator</span>
              <select
                value={narrator.voice}
                onChange={(event) => onNarratorVoiceChange(event.target.value)}
                className="h-8 flex-1 min-w-36 rounded-md border border-input bg-background px-2 text-xs text-foreground"
              >
                {voices.map((voice) => (
                  <option key={voice.name} value={voice.name}>
                    {voice.name} ({voice.gender})
                  </option>
                ))}
              </select>
            </div>
          ) : null}
          {characters.map((character) => (
            <div key={character.id} className="flex flex-wrap items-center gap-2 rounded-md border border-border/70 bg-background/90 p-2">
              <span className="w-20 truncate text-xs font-medium">{character.name}</span>
              <select
                value={character.voice}
                onChange={(event) => onCharacterVoiceChange(character.id, event.target.value)}
                className="h-8 flex-1 min-w-36 rounded-md border border-input bg-background px-2 text-xs text-foreground"
              >
                {voices.map((voice) => (
                  <option key={voice.name} value={voice.name}>
                    {voice.name} ({voice.gender})
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => onRemoveCharacter(character.id)}
                className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-input bg-background text-muted-foreground hover:bg-muted"
                aria-label={`Remove ${character.name}`}
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ))}
        </CollapsibleContent>
      </Collapsible>



      <div className="flex-1 space-y-3 overflow-y-auto pr-1">
        {cells.map((cell, index) => {
          const canGenerate = !!cell.text.trim() && cell.status !== 'generating' && cell.status !== 'adding' && !bulkProcessing;
          const canAppend = !!cell.audioBase64 && cell.status !== 'generating' && cell.status !== 'adding' && !bulkProcessing;
          const transliterationLang = getTransliterationLang(cell.languageCode);
          const speaker = castMemberById.get(cell.speakerId);

          return (
            <article key={cell.id} className="rounded-lg bg-background text-foreground">
              <div className="flex gap-2 w-full">
                <div className='flex  items-center gap-2 w-fit '>
                  <span className="rounded bg-muted px-2 py-0.5 text-xs text-muted-foreground">#{index + 1}</span>
                  <select
                    value={cell.speakerId}
                    onChange={(event) =>
                      updateCell(cell.id, (current) => ({
                        ...current,
                        speakerId: event.target.value,
                        status: 'idle',
                        progress: 0,
                        audioBase64: null,
                        errorMessage: null,
                      }))
                    }
                    className="h-8 rounded-md border border-input bg-background px-2 text-xs text-foreground"
                  >
                    {castMembers.map((member) => (
                      <option key={member.id} value={member.id}>
                        {member.name}
                      </option>
                    ))}
                  </select>
                  <span className="text-xs text-muted-foreground">Voice: {speaker?.voice ?? 'Unknown'}</span>
                  <select
                    value={cell.languageCode}
                    onChange={(event) => updateCell(cell.id, (current) => ({ ...current, languageCode: event.target.value }))}
                    className="h-8 rounded-md border border-input bg-background px-2 text-xs text-foreground"
                  >
                    {languages.map((language) => (
                      <option key={language.code} value={language.code}>
                        {language.label}
                      </option>
                    ))}
                  </select>
                </div>


                <ReactTransliterate
                  id="editor-input"
                  key={`${cell.id}-${cell.languageCode}`}
                  lang={transliterationLang ?? undefined}
                  enabled={Boolean(transliterationLang)}
                  containerStyles={{
                    backgroundColor: 'var(--background)',
                    borderBottom: '1px solid var(--border)',
                    borderRadius: '10px',
                    color: 'var(--foreground)',
                    padding: '5px',
                    width: '100%'
                  }}
                  activeItemStyles={{
                    backgroundColor: 'var(--muted)',
                    border: '1px solid var(--border)',
                    borderRadius: '6px',
                    color: 'var(--foreground)',
                    padding: '6px',
                  }}
                  value={cell.text}
                  onChangeText={(value) =>
                    updateCell(cell.id, (current) => ({
                      ...current,
                      text: value,
                      status: current.audioBase64 ? 'ready' : 'idle',
                      progress: current.audioBase64 ? 100 : 0,
                    }))
                  }
                  renderComponent={(props: RenderComponentProps) => (
                    <textarea
                      rows={1}
                      placeholder="Write dialogue text here..."
                      className="w-full rounded-md bg-background p-2 text-sm text-foreground placeholder:text-muted-foreground"
                      {...props}

                    />
                  )}
                />
                <div className="mb-2 flex items-center gap-2 justify-between  ">




                  <div className="mt-2 flex  items-center gap-2">

                    <button
                      type="button"
                      onClick={() => void generateCellAudio(cell.id)}
                      disabled={!canGenerate}
                      className="inline-flex items-center gap-1 rounded-md border border-input bg-background px-2 py-1 text-xs text-foreground hover:bg-muted disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {cell.status === 'generating' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
                      {/* {cell.status === 'generating' ? 'Generating...' : 'Generate Audio'} */}
                    </button>

                    <button
                      type="button"
                      onClick={() => void appendCellAudioToTrack(cell, index)}
                      disabled={!canAppend}
                      className="inline-flex items-center gap-1 rounded-md border border-input bg-background px-2 py-1 text-xs text-foreground hover:bg-muted disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {cell.status === 'adding' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ArrowDownToLine className="h-3.5 w-3.5" />}
                      {/* {cell.status === 'adding' ? 'Adding...' : `Add to ${speaker?.name ?? 'Track'}`} */}
                    </button>

                    <span className="text-xs text-muted-foreground">{cell.progress}%</span>
                    <button
                      type="button"
                      onClick={() => removeCell(cell.id)}
                      className=" inline-flex h-8 w-8 items-center justify-center rounded-md border border-input bg-background text-muted-foreground hover:bg-muted"
                      aria-label={`Remove dialogue ${index + 1}`}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </div>




              {cell.errorMessage ? <p className="mt-2 text-xs text-destructive">{cell.errorMessage}</p> : null}


            </article>
          );
        })}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2">
        <button
          type="button"
          onClick={addCell}
          className="inline-flex items-center gap-1 rounded-md border border-input bg-background px-2 py-1 text-xs text-foreground hover:bg-muted"
        >
          <Plus className="h-3.5 w-3.5" /> Add Dialogue
        </button>
        <div className="text-xs text-muted-foreground">
          Progress: {progressPercent}% | Ready: {completedCount}/{cells.length} | Active: {activeCount}
        </div>


      </div>
    </div>
  );
}

export default ScriptNotebook;
