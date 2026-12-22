import React from 'react';
import {
  Play,
  Users,
  Settings,
  Volume2,
  VolumeX,
  Music,
  Trophy,
  Zap,
} from 'lucide-react';
import { GameSettings } from '@shared/types';

interface MainMenuProps {
  settings: GameSettings;
  onPlaySingleplayer: () => void;
  onPlayMultiplayer: () => void;
  onOpenModes: () => void;
  onOpenSettings: () => void;
  onToggleSfx: () => void;
  onToggleMusic: () => void;
}

export const MainMenu: React.FC<MainMenuProps> = ({
  settings,
  onPlaySingleplayer,
  onPlayMultiplayer,
  onOpenModes,
  onOpenSettings,
  onToggleSfx,
  onToggleMusic,
}) => {
  return (
    <>
      <div className="top-right-controls">
        <button
          className="btn-icon"
          onClick={onToggleSfx}
          title={settings.sfxMuted ? 'Unmute SFX' : 'Mute SFX'}
        >
          {settings.sfxMuted ? <VolumeX size={20} /> : <Volume2 size={20} />}
        </button>
        <button
          className="btn-icon"
          onClick={onToggleMusic}
          title={settings.musicMuted ? 'Unmute Music' : 'Mute Music'}
          style={{ opacity: settings.musicMuted ? 0.55 : 1 }}
        >
          <Music size={20} />
        </button>
      </div>

      <div className="menu-backdrop">
        <div className="main-menu-wrap">
          <div className="logo-badge">
            <Trophy size={14} /> 3D ARCADE SPORTS · ONLINE &amp; SOLO
          </div>
          <h1 className="logo-title">
            PICKLEBALL
            <span>ARENA</span>
          </h1>
          <div className="menu-actions">
            <button className="btn btn-primary" onClick={onPlaySingleplayer}>
              <Play size={22} fill="currentColor" /> PLAY SINGLEPLAYER
            </button>
            <button className="btn btn-secondary" onClick={onPlayMultiplayer}>
              <Users size={22} /> MULTIPLAYER
            </button>
            <div className="menu-row">
              <button className="btn btn-ghost" onClick={onOpenModes}>
                <Zap size={17} /> MODES
              </button>
              <button className="btn btn-ghost" onClick={onOpenSettings}>
                <Settings size={17} /> SETTINGS
              </button>
            </div>
          </div>
        </div>
      </div>
    </>
  );
};
