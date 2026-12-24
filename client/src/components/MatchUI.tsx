import React, { useEffect, useMemo, useState } from 'react';
import {
  Pause,
  RotateCcw,
  Home,
  Play,
  Settings,
  Trophy,
  Users,
  Keyboard,
  AlertTriangle,
  Wifi,
  WifiOff,
  SlidersHorizontal,
} from 'lucide-react';
import {
  ConnectionStatus,
  DEFAULT_KEY_BINDINGS,
  GameSettings,
  KeyBindings,
  MatchSnapshot,
  PlayerSide,
  ShotType,
} from '@shared/types';
import { PLAYER_COLORS } from '@shared/constants';
import { MobileControls } from './MobileControls';

export function formatKeyLabel(code: string): string {
  if (!code) return '?';
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  const map: Record<string, string> = {
    Space: 'SPACE',
    ShiftLeft: 'SHIFT',
    ShiftRight: 'R-SHIFT',
    ControlLeft: 'CTRL',
    ControlRight: 'R-CTRL',
    AltLeft: 'ALT',
    AltRight: 'R-ALT',
    Escape: 'ESC',
    ArrowUp: '↑',
    ArrowDown: '↓',
    ArrowLeft: '←',
    ArrowRight: '→',
    Enter: 'ENTER',
    Tab: 'TAB',
  };
  return map[code] ?? code.toUpperCase();
}

const KEY_ACTION_LIST: { key: keyof KeyBindings; label: string; group: string }[] = [
  { key: 'moveUp', label: 'Move Forward', group: 'Movement' },
  { key: 'moveDown', label: 'Move Back', group: 'Movement' },
  { key: 'moveLeft', label: 'Move Left', group: 'Movement' },
  { key: 'moveRight', label: 'Move Right', group: 'Movement' },
  { key: 'shotNormal', label: 'Normal Shot / Serve', group: 'Actions' },
  { key: 'shotPower', label: 'Power Shot / Smash', group: 'Actions' },
  { key: 'shotLob', label: 'Lob Shot', group: 'Actions' },
  { key: 'shotDrop', label: 'Drop Shot', group: 'Actions' },
  { key: 'dash', label: 'Dash / Sprint', group: 'Actions' },
  { key: 'pause', label: 'Pause Menu', group: 'System' },
];

interface GameHUDProps {
  snap: MatchSnapshot;
  localSide: PlayerSide;
  pingMs: number | null;
  connectionStatus: ConnectionStatus;
  isMultiplayer: boolean;
  keyBindings: KeyBindings;
  onPause: () => void;
  onTouchMove: (x: number, z: number, active: boolean) => void;
  onTouchShot: (type: ShotType) => void;
  onTouchDash: () => void;
}

export const GameHUD: React.FC<GameHUDProps> = ({
  snap,
  localSide,
  pingMs,
  connectionStatus,
  isMultiplayer,
  keyBindings,
  onPause,
  onTouchMove,
  onTouchShot,
  onTouchDash,
}) => {
  const leftPlayer = snap.players[localSide];
  const rightPlayer = snap.players[localSide === 0 ? 1 : 0];
  const dashPct = Math.max(0, Math.min(100, (1 - leftPlayer.dashCooldown / 1.35) * 100));
  const isYourServe = snap.phase === 'serving' && snap.server === localSide;

  const statusMeta: Record<ConnectionStatus, { label: string; color: string }> = {
    connecting: { label: 'CONNECTING', color: '#facc15' },
    connected: { label: pingMs !== null ? `${pingMs} ms` : 'CONNECTED', color: '#4ade80' },
    reconnecting: { label: 'RECONNECTING', color: '#fb923c' },
    disconnected: { label: 'OFFLINE', color: '#fb7185' },
  };
  const sm = statusMeta[connectionStatus];

  return (
    <>
      <div className="hud-top">
        <div className="hud-top-left">
          {isMultiplayer && (
            <div className="conn-badge" style={{ borderColor: `${sm.color}66`, color: sm.color }}>
              {connectionStatus === 'disconnected' ? (
                <WifiOff size={12} />
              ) : (
                <Wifi size={12} />
              )}
              <span>{sm.label}</span>
            </div>
          )}
        </div>

        <div className="scoreboard">
          <div className="score-side">
            <div className="score-name">
              {snap.server === leftPlayer.side && <span className="serve-dot" />}
              <span className="score-name-text">{leftPlayer.name}</span>
            </div>
            <div key={`l-${leftPlayer.score}`} className="score-num score-pop">
              {snap.practiceMode ? '—' : leftPlayer.score}
            </div>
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
            <div key={`r-${rightPlayer.score}`} className="score-num score-pop">
              {snap.practiceMode ? '—' : rightPlayer.score}
            </div>
            <div className="score-name">
              <span className="score-name-text">{rightPlayer.name}</span>
              {snap.server === rightPlayer.side && <span className="serve-dot" />}
            </div>
          </div>
        </div>

        <button className="btn-icon ui-interactive" onClick={onPause} title="Pause">
          <Pause size={20} />
        </button>
      </div>

      {/* Center Callouts */}
      {(snap.phase === 'countdown' ||
        snap.phase === 'point' ||
        (snap.phase === 'serving' && snap.callout)) && (
        <div className="hud-center-callout">
          <div
            key={`${snap.phase}-${snap.callout}-${Math.ceil(snap.phaseTimer)}`}
            className="callout-text"
          >
            {snap.phase === 'countdown'
              ? Math.max(1, Math.ceil(snap.phaseTimer))
              : isYourServe
              ? 'YOUR SERVE'
              : snap.callout}
          </div>
          {isYourServe && (
            <div className="callout-sub">
              Tap SERVE or press {formatKeyLabel(keyBindings.shotNormal)}
            </div>
          )}
        </div>
      )}

      {/* Mobile multi-touch controls (automatically hidden on desktop mouse devices) */}
      <MobileControls
        onMove={onTouchMove}
        onShot={onTouchShot}
        onDash={onTouchDash}
        dashPct={dashPct}
        isYourServe={isYourServe}
      />

      {/* Desktop bottom HUD */}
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
            <span className="kbd">
              {formatKeyLabel(keyBindings.moveUp)}
              {formatKeyLabel(keyBindings.moveLeft)}
              {formatKeyLabel(keyBindings.moveDown)}
              {formatKeyLabel(keyBindings.moveRight)}
            </span>{' '}
            Move
          </span>
          <span className="ctrl-chip">
            <span className="kbd">{formatKeyLabel(keyBindings.shotNormal)}</span> Hit
          </span>
          <span className="ctrl-chip">
            <span className="kbd">L-CLICK / {formatKeyLabel(keyBindings.shotPower)}</span> Power
          </span>
          <span className="ctrl-chip">
            <span className="kbd">{formatKeyLabel(keyBindings.shotLob)}</span> Lob
          </span>
          <span className="ctrl-chip">
            <span className="kbd">{formatKeyLabel(keyBindings.shotDrop)}</span> Drop
          </span>
          <span className="ctrl-chip">
            <span className="kbd">{formatKeyLabel(keyBindings.dash)}</span> Dash
          </span>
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
  rematchBusy?: boolean;
  onRematch: () => void;
  onMainMenu: () => void;
  onChangeMode: () => void;
}

export const ResultsScreen: React.FC<ResultsScreenProps> = ({
  snap,
  localSide,
  isMultiplayer,
  rematchBusy = false,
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
      <div className={`panel result-panel ${victory ? 'result-victory' : 'result-defeat'}`} style={{ maxWidth: 480 }}>
        <div className="result-banner">
          <Trophy
            size={48}
            color={victory ? '#facc15' : '#94a3b8'}
            className={victory ? 'trophy-bounce' : ''}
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
            disabled={rematchWaiting || rematchBusy}
          >
            <RotateCcw size={18} />{' '}
            {rematchWaiting
              ? 'Waiting for Opponent...'
              : rematchBusy
              ? 'Starting...'
              : 'Rematch'}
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
  const [tab, setTab] = useState<'general' | 'controls'>('general');
  const [listeningAction, setListeningAction] = useState<keyof KeyBindings | null>(null);

  const update = <K extends keyof GameSettings>(k: K, v: GameSettings[K]) => {
    onChange({ ...settings, [k]: v });
  };

  // Detect duplicate keybindings in real time
  const duplicates = useMemo(() => {
    const counts = new Map<string, number>();
    const kb = settings.keyBindings ?? DEFAULT_KEY_BINDINGS;
    for (const item of KEY_ACTION_LIST) {
      const code = kb[item.key];
      if (!code) continue;
      counts.set(code, (counts.get(code) ?? 0) + 1);
    }
    const dupSet = new Set<string>();
    counts.forEach((cnt, code) => {
      if (cnt > 1) dupSet.add(code);
    });
    return dupSet;
  }, [settings.keyBindings]);

  useEffect(() => {
    if (!listeningAction) return;
    const onKeyDown = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      // Ignore pure modifier hold duplicates if user is pressing Esc to cancel non-pause rebind
      if (e.code === 'Escape' && listeningAction !== 'pause') {
        setListeningAction(null);
        return;
      }
      onChange({
        ...settings,
        keyBindings: {
          ...DEFAULT_KEY_BINDINGS,
          ...settings.keyBindings,
          [listeningAction]: e.code,
        },
      });
      setListeningAction(null);
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [listeningAction, onChange, settings]);

  const resetBindings = () => {
    setListeningAction(null);
    onChange({
      ...settings,
      keyBindings: { ...DEFAULT_KEY_BINDINGS },
    });
  };

  const kb = settings.keyBindings ?? DEFAULT_KEY_BINDINGS;

  return (
    <div className="menu-backdrop">
      <div className="panel panel-scroll">
        <div className="panel-header">
          <div>
            <h2 className="panel-title">Settings</h2>
            <p className="panel-subtitle">Audio, visuals, profile &amp; PC keyboard controls</p>
          </div>
          <button
            className="btn btn-ghost"
            onClick={() => {
              setListeningAction(null);
              onBack();
            }}
          >
            Done
          </button>
        </div>

        {/* Tab Bar */}
        <div className="settings-tabs">
          <button
            className={`settings-tab ${tab === 'general' ? 'active' : ''}`}
            onClick={() => {
              setListeningAction(null);
              setTab('general');
            }}
          >
            <SlidersHorizontal size={15} /> General
          </button>
          <button
            className={`settings-tab ${tab === 'controls' ? 'active' : ''}`}
            onClick={() => setTab('controls')}
          >
            <Keyboard size={15} /> Controls
          </button>
        </div>

        {tab === 'general' ? (
          <>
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
              <span className="setting-label">SFX ({Math.round(settings.sfxVolume * 100)}%)</span>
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
                Music ({Math.round(settings.musicVolume * 100)}%)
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
          </>
        ) : (
          <div className="controls-editor">
            {duplicates.size > 0 && (
              <div className="dup-warning">
                <AlertTriangle size={15} /> Duplicate key assigned — some actions share a key.
              </div>
            )}

            <div className="keybind-list">
              {KEY_ACTION_LIST.map((item) => {
                const code = kb[item.key] ?? DEFAULT_KEY_BINDINGS[item.key];
                const isListening = listeningAction === item.key;
                const isDup = duplicates.has(code);
                return (
                  <div key={item.key} className="keybind-row">
                    <div>
                      <div className="setting-label">{item.label}</div>
                      <div className="keybind-group">{item.group}</div>
                    </div>
                    <button
                      type="button"
                      data-rebinding={isListening ? 'true' : undefined}
                      className={`keybind-btn ${isListening ? 'listening' : ''} ${
                        isDup && !isListening ? 'duplicate' : ''
                      }`}
                      onClick={() => setListeningAction(isListening ? null : item.key)}
                    >
                      {isListening ? 'PRESS KEY...' : formatKeyLabel(code)}
                    </button>
                  </div>
                );
              })}
            </div>

            <div className="controls-note">
              Arrow keys and mouse clicks (Left: Power, Right: Drop) also stay active.
            </div>

            <button className="btn btn-ghost" style={{ width: '100%', marginTop: 10 }} onClick={resetBindings}>
              <RotateCcw size={15} /> Reset to Defaults
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
