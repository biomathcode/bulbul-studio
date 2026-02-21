import React from 'react';
import { DndContext } from '@dnd-kit/core';
import { restrictToHorizontalAxis } from '@dnd-kit/modifiers';
import { type ClipTrack } from '@waveform-playlist/core';
import {
  usePlaylistData,
  usePlaylistControls,
  useClipDragHandlers,
  useDragSensors,
  useClipSplitting,
  usePlaybackShortcuts,
  Waveform,
} from '@waveform-playlist/browser';
import { PlaylistToolbar } from './PlaylistToolbar';
import type { ClipEffectId } from './utils';
import { Loader2, Trash2, Wand2, Volume2 } from 'lucide-react';

interface PlaylistWithDragProps {
  tracks: ClipTrack[];
  onTracksChange: (tracks: ClipTrack[]) => void;
  onRemoveTrack: (trackIndex: number) => void;
  onRemoveClip: (trackId: string, clipId: string) => void;
  onApplyClipEffect: (trackId: string, clipId: string, effectId: ClipEffectId) => Promise<void>;
  applyingClipEffect?: boolean;
  loading?: boolean;
  loadedCount?: number;
  totalCount?: number;
  characterTargets: Array<{ id: string; name: string }>;
  selectedInputCharacterId: string;
  onInputCharacterChange: (id: string) => void;
  onPickLocalAudio: () => void;
  onStartRecording: () => Promise<void>;
  onStopRecording: () => void;
  recording?: boolean;
}

interface CustomTrackControlsProps {
  trackIndex: number;
  onRemoveClip: (trackId: string, clipId: string) => void;
  onApplyClipEffect: (trackId: string, clipId: string, effectId: ClipEffectId) => Promise<void>;
  applyingClipEffect?: boolean;
}

const effectOptions: Array<{ id: ClipEffectId; label: string }> = [
  { id: 'distortion', label: 'Distortion' },
  { id: 'delay', label: 'Delay' },
  { id: 'lowpass', label: 'Low Pass' },
  { id: 'highpass', label: 'High Pass' },
  { id: 'bitcrusher', label: 'Bit Crusher' },
  { id: 'chorus', label: 'Chorus' },
];

function CustomTrackControls({
  trackIndex,
  onRemoveClip,
  onApplyClipEffect,
  applyingClipEffect,
}: CustomTrackControlsProps) {
  const { tracks, trackStates } = usePlaylistData();
  const { setTrackMute, setTrackSolo, setTrackVolume } = usePlaylistControls();
  const [effectByClipId, setEffectByClipId] = React.useState<Record<string, ClipEffectId>>({});

  const track = tracks[trackIndex];
  const trackState = trackStates[trackIndex];

  if (!track || !trackState) {
    return null;
  }

  return (
    <div className="relative flex h-full flex-col gap-2 overflow-hidden rounded-md border border-border/80 bg-card/70 p-2">
      <div className="flex items-center justify-between gap-2">
        <div className="truncate text-xs font-semibold">{trackState.name || `Track ${trackIndex + 1}`}</div>
        <div className="flex items-center gap-1">
          <button
            className="rounded border px-1.5 py-0.5 text-[10px]"
            onClick={() => setTrackMute(trackIndex, !trackState.muted)}
            title="Mute Track"
          >
            {trackState.muted ? 'Unmute' : 'Mute'}
          </button>
          <button
            className="rounded border px-1.5 py-0.5 text-[10px]"
            onClick={() => setTrackSolo(trackIndex, !trackState.soloed)}
            title="Solo Track"
          >
            {trackState.soloed ? 'Unsolo' : 'Solo'}
          </button>
        </div>
      </div>

      <div className="flex items-center gap-1">
        <Volume2 size={12} />
        <input
          type="range"
          min="0"
          max="1"
          step="0.01"
          value={trackState.volume}
          onChange={(event) => setTrackVolume(trackIndex, Number(event.target.value))}
          className="w-full"
          aria-label={`Volume for ${trackState.name}`}
        />
      </div>

      <div className="flex-1 space-y-1 overflow-y-auto pr-1">
        {track.clips.length === 0 ? (
          <p className="text-[10px] text-muted-foreground">No clips</p>
        ) : (
          track.clips.map((clip, index) => {
            const selectedEffect = effectByClipId[clip.id] ?? 'distortion';
            return (
              <div key={clip.id} className="space-y-1 rounded border bg-background/70 p-1.5">
                <p className="truncate text-[10px]">{clip.name || `Clip ${index + 1}`}</p>
                <div className="flex items-center gap-1">
                  <select
                    value={selectedEffect}
                    className="h-6 min-w-0 flex-1 rounded border px-1 text-[10px]"
                    onChange={(event) =>
                      setEffectByClipId((prev) => ({ ...prev, [clip.id]: event.target.value as ClipEffectId }))
                    }
                  >
                    {effectOptions.map((effect) => (
                      <option key={effect.id} value={effect.id}>
                        {effect.label}
                      </option>
                    ))}
                  </select>
                  <button
                    className="inline-flex h-6 w-6 items-center justify-center rounded border"
                    title="Apply FX To Clip"
                    disabled={applyingClipEffect}
                    onClick={() => void onApplyClipEffect(track.id, clip.id, selectedEffect)}
                  >
                    {applyingClipEffect ? <Loader2 className="h-3 w-3 animate-spin" /> : <Wand2 className="h-3 w-3" />}
                  </button>
                  <button
                    className="inline-flex h-6 w-6 items-center justify-center rounded border"
                    title="Remove Clip"
                    onClick={() => onRemoveClip(track.id, clip.id)}
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}

export const PlaylistWithDrag: React.FC<PlaylistWithDragProps> = ({
  tracks,
  onTracksChange,
  onRemoveTrack,
  onRemoveClip,
  onApplyClipEffect,
  applyingClipEffect,
  loading,
  loadedCount,
  totalCount,
  characterTargets,
  selectedInputCharacterId,
  onInputCharacterChange,
  onPickLocalAudio,
  onStartRecording,
  onStopRecording,
  recording,
}) => {
  const { samplesPerPixel, sampleRate } = usePlaylistData();
  const { setSelectedTrackId } = usePlaylistControls();

  const sensors = useDragSensors();
  const { onDragStart: handleDragStart, onDragMove, onDragEnd, collisionModifier } = useClipDragHandlers({
    tracks,
    onTracksChange,
    samplesPerPixel,
    sampleRate,
  });

  const onDragStart = (event: any) => {
    const trackIndex = event.active?.data?.current?.trackIndex;
    if (trackIndex !== undefined && tracks[trackIndex]) {
      setSelectedTrackId(tracks[trackIndex].id);
    }
    handleDragStart(event);
  };

  const { splitClipAtPlayhead } = useClipSplitting({
    tracks,
    onTracksChange,
    sampleRate,
    samplesPerPixel,
  });

  usePlaybackShortcuts({
    additionalShortcuts: [
      {
        key: 's',
        action: splitClipAtPlayhead,
        description: 'Split clip at playhead',
        preventDefault: true,
      },
    ],
  });

  const renderTrackControls = React.useCallback(
    (trackIndex: number) => (
      <CustomTrackControls
        trackIndex={trackIndex}
        onRemoveClip={onRemoveClip}
        onApplyClipEffect={onApplyClipEffect}
        applyingClipEffect={applyingClipEffect}
      />
    ),
    [applyingClipEffect, onApplyClipEffect, onRemoveClip],
  );

  return (
    <DndContext
      sensors={sensors}
      onDragStart={onDragStart}
      onDragMove={onDragMove}
      onDragEnd={onDragEnd}
      modifiers={[restrictToHorizontalAxis, collisionModifier]}
    >
      <PlaylistToolbar
        loading={loading}
        loadedCount={loadedCount}
        totalCount={totalCount}
        characterTargets={characterTargets}
        selectedInputCharacterId={selectedInputCharacterId}
        onInputCharacterChange={onInputCharacterChange}
        onPickLocalAudio={onPickLocalAudio}
        onStartRecording={onStartRecording}
        onStopRecording={onStopRecording}
        recording={recording}
      />

      <Waveform
        showClipHeaders
        interactiveClips
        onRemoveTrack={onRemoveTrack}
        renderTrackControls={renderTrackControls}
      />
    </DndContext>
  );
};
