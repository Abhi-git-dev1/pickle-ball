import React from 'react';
import { Pause, RotateCcw, Home, Play, Settings, Trophy, Users } from 'lucide-react';
import { GameSettings, MatchSnapshot, PlayerSide, ShotType } from '@shared/types';
import { PLAYER_COLORS } from '@shared/constants';

interface GameHUDProps {
  snap: MatchSnapshot;
  localSide: PlayerSide;
  pingMs: number | null;
  isMultiplayer: boolean;
  onPause: () => void;
  onTouchShot: (type: ShotType) => void;
  onTouchDash: () => void;
}

export const GameHUD: React.FC<GameHUDProps> = ({
  snap,
  localSide,
  pingMs,
  isMultiplayer,
  onPause,
  onTouchShot,
  onTouchDash,
}) => {
  const leftPlayer = snap.players[localSide];
  const rightPlayer = snap.players[localSide === 0 ? 1 : 0];
  const dashPct = Math.max(0, Math.min(100, (1 - leftPlayer.dashCooldown / 1.35) * 100));
  const isYourServe = snap.phase === 'serving' && snap.server === localSide;

  return (
    <>
      <div className="hud-top">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          {isMultiplayer && pingMs !== null && (
            <div className="ping-badge">{pingMs} ms</div>
          )}
        </div>

        <div className="scoreboard">
          <div className="score-side">
            <div className="score-name">
              {snap.server === leftPlayer.side && <span className="serve-dot" />}
              {leftPlayer.name}
            </div>
            <div className="score-num">{snap.practiceMode ? '—' : leftPlayer.score}</div>
          </div>

          <div className="score-divider">
            <span>{snap.practiceMode ? 'PRACTICE' : 'TO 11'}</span>
            {snap.rallyCount > 0 && (
              <strong style={{ color: '#facc15', fontSize: 13 }}>
                RALLY {snap.rallyCount}
              </strong>
            )}
          </div>

          <div className="score-side">
            <div className="score-num">{snap.practiceMode ? '—' : rightPlayer.score}</div>
            <div className="score-name">
              {rightPlayer.name}
              {snap.server === rightPlayer.side && <span className="serve-dot" />}
            </div>
          </div>
        </div>

        <button className="btn-icon ui-interactive" onClick={onPause} title="Pause (ESC)">
          <Pause size={20} />
        </button>
      </div>

      {/* Center Callouts */}
      {(snap.phase === 'countdown' ||
        snap.phase === 'point' ||
        (snap.phase === 'serving' && snap.callout)) && (
        <div className="hud-center-callout">
          <div className="callout-text">
            {snap.phase === 'countdown'
              ? Math.max(1, Math.ceil(snap.phaseTimer))
              : isYourServe
              ? 'YOUR SERVE'
              : snap.callout}
          </div>
          {isYourServe && (
            <div className="callout-sub">Press SPACE or CLICK to serve</div>
          )}
        </div>
      )}

      <div className="hud-bottom">
        <div className="dash-meter">
          <div className="dash-label">
            <span>DASH</span>
            <span>{dashPct >= 99 ? 'READY' : `${Math.round(dashPct)}%`}</span>
          </div>
          <div className="dash-track">
            <div className="dash-fill" style={{ width: `${dashPct}%` }} />
          </div>
        </div>

        <div className="controls-bar">
          <span className="ctrl-chip">
            <span className="kbd">WASD</span> Move
          </span>
          <span className="ctrl-chip">
            <span className="kbd">SPACE</span> Hit
          </span>
          <span className="ctrl-chip">
            <span className="kbd">L-CLICK</span> Power
          </span>
          <span className="ctrl-chip">
            <span className="kbd">E</span> Lob
          </span>
          <span className="ctrl-chip">
            <span className="kbd">Q</span> Drop
          </span>
          <span className="ctrl-chip">
            <span className="kbd">SHIFT</span> Dash
          </span>
        </div>

        <div className="touch-controls">
          <button className="btn btn-secondary" onClick={onTouchDash}>
            DASH
          </button>
          <button className="btn btn-primary" onClick={() => onTouchShot('normal')}>
            HIT
          </button>
          <button className="btn btn-danger" onClick={() => onTouchShot('power')}>
            PWR
          </button>
        </div>
      </div>
    </>
  );
};

interface PauseMenuProps {
  onResume: () => void;
  onRestart?: () => void;
  onSettings: () => void;
  onMainMenu: () => void;
  isMultiplayer: boolean;
}

export const PauseMenu: React.FC<PauseMenuProps> = ({
  onResume,
  onRestart,
  onSettings,
  onMainMenu,
  isMultiplayer,
}) => (
  <div className="menu-backdrop">
    <div className="panel" style={{ maxWidth: 380, textAlign: 'center' }}>
      <h2 className="panel-title" style={{ marginBottom: 18 }}>
        {isMultiplayer ? 'Match Menu' : 'Paused'}
      </h2>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <button className="btn btn-primary" onClick={onResume}>
          <Play size={18} fill="currentColor" /> Resume
        </button>
        {!isMultiplayer && onRestart && (
          <button className="btn btn-secondary" onClick={onRestart}>
            <RotateCcw size={18} /> Restart Match
          </button>
        )}
        <button className="btn btn-ghost" onClick={onSettings}>
          <Settings size={17} /> Settings
        </button>
        <button className="btn btn-danger" onClick={onMainMenu}>
          <Home size={17} /> Main Menu
        </button>
      </div>
    </div>
  </div>
);

interface ResultsScreenProps {
  snap: MatchSnapshot;
  localSide: PlayerSide;
  isMultiplayer: boolean;
  onRematch: () => void;
  onMainMenu: () => void;
  onChangeMode: () => void;
}

export const ResultsScreen: React.FC<ResultsScreenProps> = ({
  snap,
  localSide,
  isMultiplayer,
  onRematch,
  onMainMenu,
  onChangeMode,
}) => {
  const me = snap.players[localSide];
  const opp = snap.players[localSide === 0 ? 1 : 0];
  const victory = snap.winner === localSide;
  const rematchWaiting = isMultiplayer && me.rematchReady && !opp.rematchReady;

  return (
    <div className="menu-backdrop">
      <div className="panel" style={{ maxWidth: 480 }}>
        <div className="result-banner">
          <Trophy
            size={44}
            color={victory ? '#facc15' : '#94a3b8'}
            style={{ margin: '0 auto 6px' }}
          />
          <div className="result-title" style={{ color: victory ? '#facc15' : '#fb7185' }}>
            {victory ? 'VICTORY!' : 'DEFEAT'}
          </div>
          <p className="panel-subtitle">{snap.callout}</p>
        </div>

        <div className="result-score">
          <div style={{ textAlign: 'center' }}>
            <div style={{ fontSize: 13, color: '#94a3b8', letterSpacing: '0.1em' }}>
              {me.name}
            </div>
            <div style={{ color: victory ? '#facc15' : '#fff' }}>{me.score}</div>
          </div>
          <span style={{ color: '#475569' }}>—</span>
          <div style={{ textAlign: 'center' }}>
            <div style={{ fontSize: 13, color: '#94a3b8', letterSpacing: '0.1em' }}>
              {opp.name}
            </div>
            <div style={{ color: !victory ? '#fb7185' : '#fff' }}>{opp.score}</div>
          </div>
        </div>

        <div className="stats-grid">
          <div className="stat-box">
            <div className="stat-val">{me.stats.shotsHit}</div>
            <div className="stat-lbl">Shots Hit</div>
          </div>
          <div className="stat-box">
            <div className="stat-val">{me.stats.smashes}</div>
            <div className="stat-lbl">Smashes</div>
          </div>
          <div className="stat-box">
            <div className="stat-val">{snap.longestRally}</div>
            <div className="stat-lbl">Best Rally</div>
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <button
            className="btn btn-primary"
            onClick={onRematch}
            disabled={rematchWaiting}
          >
            <RotateCcw size={18} />{' '}
            {rematchWaiting ? 'Waiting for Opponent...' : 'Rematch'}
          </button>
          <div className="menu-row">
            <button className="btn btn-ghost" onClick={onChangeMode}>
              <Users size={16} /> Modes
            </button>
            <button className="btn btn-ghost" onClick={onMainMenu}>
              <Home size={16} /> Menu
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

interface SettingsScreenProps {
  settings: GameSettings;
  onChange: (next: GameSettings) => void;
  onBack: () => void;
}

export const SettingsScreen: React.FC<SettingsScreenProps> = ({
  settings,
  onChange,
  onBack,
}) => {
  const update = <K extends keyof GameSettings>(k: K, v: GameSettings[K]) => {
    onChange({ ...settings, [k]: v });
  };

  return (
    <div className="menu-backdrop">
      <div className="panel">
        <div className="panel-header">
          <div>
            <h2 className="panel-title">Settings</h2>
            <p className="panel-subtitle">Customize audio, visuals &amp; player profile</p>
          </div>
          <button className="btn btn-ghost" onClick={onBack}>
            Done
          </button>
        </div>

        <div className="setting-row">
          <span className="setting-label">Player Name</span>
          <input
            className="text-input"
            style={{ maxWidth: 190, padding: '7px 12px', fontSize: 14 }}
            value={settings.playerName}
            maxLength={14}
            onChange={(e) => update('playerName', e.target.value.toUpperCase())}
          />
        </div>

        <div className="setting-row">
          <span className="setting-label">Jersey Color</span>
          <div className="color-swatches">
            {PLAYER_COLORS.map((c, idx) => (
              <button
                key={c.name}
                title={c.name}
                className={`swatch ${settings.colorIndex === idx ? 'active' : ''}`}
                style={{ background: c.jersey }}
                onClick={() => update('colorIndex', idx)}
              />
            ))}
          </div>
        </div>

        <div className="setting-row">
          <span className="setting-label">SFX Volume ({Math.round(settings.sfxVolume * 100)}%)</span>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={settings.sfxVolume}
            onChange={(e) => update('sfxVolume', Number(e.target.value))}
          />
        </div>

        <div className="setting-row">
          <span className="setting-label">
            Music Volume ({Math.round(settings.musicVolume * 100)}%)
          </span>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={settings.musicVolume}
            onChange={(e) => update('musicVolume', Number(e.target.value))}
          />
        </div>

        <div className="setting-row">
          <span className="setting-label">Mute Music</span>
          <button
            className="btn btn-ghost"
            onClick={() => update('musicMuted', !settings.musicMuted)}
          >
            {settings.musicMuted ? 'MUTED' : 'ON'}
          </button>
        </div>

        <div className="setting-row">
          <span className="setting-label">Camera Shake</span>
          <button
            className="btn btn-ghost"
            onClick={() => update('cameraShake', !settings.cameraShake)}
          >
            {settings.cameraShake ? 'ON' : 'OFF'}
          </button>
        </div>

        <div className="setting-row">
          <span className="setting-label">Ball Landing Marker</span>
          <button
            className="btn btn-ghost"
            onClick={() => update('showLandingMarker', !settings.showLandingMarker)}
          >
            {settings.showLandingMarker ? 'ON' : 'OFF'}
          </button>
        </div>

        <div className="setting-row" style={{ borderBottom: 'none' }}>
          <span className="setting-label">Graphics Quality</span>
          <div style={{ display: 'flex', gap: 6 }}>
            {(['low', 'medium', 'high'] as const).map((q) => (
              <button
                key={q}
                className={`btn ${settings.quality === q ? 'btn-primary' : 'btn-ghost'}`}
                style={{ fontSize: 13, padding: '6px 12px' }}
                onClick={() => update('quality', q)}
              >
                {q.toUpperCase()}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
