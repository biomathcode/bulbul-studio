import React from 'react';
import styled from 'styled-components';
import {
  usePlaybackAnimation,
  usePlaylistControls,
  usePlaylistState,
  AudioPosition,
  ExportWavButton,
} from '@waveform-playlist/browser';
import { Download, Film, Loader2, Mic, MicOff, Music2, Pause, Play, Repeat, Scroll, SkipBack, Square, ZoomIn, ZoomOut } from 'lucide-react';
import { Button } from '../ui/button';
import type { VideoExportFormat } from './video-export';

const Controls = styled.div`
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin-bottom: 16px;
  padding: 12px;
  border-radius: 14px;
  border: 1px solid color-mix(in oklab, var(--color-border) 80%, transparent);
  background:
    linear-gradient(180deg, color-mix(in oklab, var(--color-card) 95%, var(--color-primary) 5%) 0%, var(--color-card) 100%);
`;

const ControlGroup = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
  padding: 10px;
  border-radius: 10px;
  border: 1px solid color-mix(in oklab, var(--color-border) 90%, transparent);
  background: color-mix(in oklab, var(--color-muted) 55%, transparent);

  label {
    font-size: 0.8rem;
    color: color-mix(in oklab, var(--color-foreground) 70%, transparent);
  }

  button,
  select,
  input {
    border-radius: 8px;
    border: 1px solid color-mix(in oklab, var(--color-border) 90%, transparent);
    background: var(--color-card);
    color: var(--color-foreground);
    padding: 0.4rem 0.65rem;
    font-size: 0.82rem;
    min-height: 34px;
  }

  button {
    cursor: pointer;
    transition: background-color 160ms ease;
  }

  button:hover:not(:disabled) {
    background: color-mix(in oklab, var(--color-primary) 12%, var(--color-card));
  }

  button:disabled {
    opacity: 0.6;
    cursor: not-allowed;
  }
`;

interface PlaylistToolbarProps {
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
  onExportVideo: (format: VideoExportFormat) => Promise<void>;
  exportingVideo?: boolean;
  exportStatus?: string | null;
}

export const PlaylistToolbar: React.FC<PlaylistToolbarProps> = ({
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
  onExportVideo,
  exportingVideo,
  exportStatus,
}) => {
  const { play, pause, stop, seekTo, zoomIn, zoomOut, setAutomaticScroll, setLoopEnabled } = usePlaylistControls();
  const { isPlaying } = usePlaybackAnimation();
  const { isAutomaticScroll, isLoopEnabled } = usePlaylistState();
  const [videoFormat, setVideoFormat] = React.useState<VideoExportFormat>('mp4');
  const hasCharacterTargets = characterTargets.length > 0;

  return (
    <Controls style={{
      background: 'white',
      border: 'none',
      padding: '0',
      display: 'flex',
      flexDirection: 'row',
      justifyContent: 'space-between',
      marginTop: '10px',
      width: '100%'
    }}>
      <ControlGroup style={{
        border: 'none',
        padding: '0',
        background: 'white'
      }}>
        <Button onClick={() => void play()} title="Play">
          <Play size={15} />
        </Button>
        <Button onClick={pause} title="Pause">
          <Pause size={15} />
        </Button>
        <Button onClick={stop} title="Stop">
          <Square size={15} />
        </Button>
        <Button onClick={() => seekTo(0)} title="Rewind to Start">
          <SkipBack size={15} />
        </Button>
        <Button onClick={() => setLoopEnabled(!isLoopEnabled)} title="Toggle Loop">
          <Repeat size={15} style={{ opacity: isLoopEnabled ? 1 : 0.55 }} />
        </Button>
        <Button onClick={zoomIn} title="Zoom In">
          <ZoomIn size={15} />
        </Button>
        <Button onClick={zoomOut} title="Zoom Out">
          <ZoomOut size={15} />
        </Button>
        <Button onClick={() => setAutomaticScroll(!isAutomaticScroll)} title="Toggle Auto Scroll">
          <Scroll size={15} style={{ opacity: isAutomaticScroll ? 1 : 0.55 }} />
        </Button>
        <span style={{ fontSize: '0.78rem', color: 'var(--color-muted-foreground)' }}>{isPlaying ? 'Playing' : 'Stopped'}</span>
        {loading && (
          <span style={{ fontSize: '0.78rem', color: 'var(--color-muted-foreground)' }}>
            Loading: {loadedCount}/{totalCount}
          </span>
        )}
        <AudioPosition />
        <ExportWavButton />
        <select
          value={videoFormat}
          onChange={(event) => setVideoFormat(event.target.value as VideoExportFormat)}
          aria-label="Video export format"
          disabled={exportingVideo}
        >
          <option value="mp4">MP4 video</option>
          <option value="webm">WebM video</option>
        </select>
        <Button onClick={() => void onExportVideo(videoFormat)} title="Export Captioned Video" disabled={exportingVideo}>
          {exportingVideo ? <Loader2 size={15} className="animate-spin" /> : <Film size={15} />}
          <Download size={13} />
        </Button>
        {exportStatus ? (
          <span style={{ fontSize: '0.78rem', color: 'var(--color-muted-foreground)' }}>{exportStatus}</span>
        ) : null}
      </ControlGroup>

      <ControlGroup style={{
        border: 'none',
        padding: '0',
        background: 'white'
      }}>
        <label htmlFor="input-character">Current character</label>
        <select
          id="input-character"
          value={selectedInputCharacterId}
          onChange={(e) => onInputCharacterChange(e.target.value)}
          disabled={!hasCharacterTargets}
        >
          {characterTargets.map((target) => (
            <option key={target.id} value={target.id}>
              {target.name}
            </option>
          ))}
        </select>
        <Button onClick={onPickLocalAudio} title="Add Local Audio" disabled={!hasCharacterTargets}>
          <Music2 size={15} />
        </Button>

        {!recording ? (
          <Button onClick={() => void onStartRecording()} title="Start Recording" disabled={!hasCharacterTargets}>
            <Mic size={15} />
          </Button>
        ) : (
          <Button onClick={onStopRecording} title="Stop Recording">
            <MicOff size={15} />
          </Button>
        )}
      </ControlGroup>
    </Controls>
  );
};
