import React, { useEffect, useRef, useState } from 'react';
import {
  AIDifficulty,
  ConnectionStatus,
  DEFAULT_KEY_BINDINGS,
  DEFAULT_SETTINGS,
  GameSettings,
  MatchSnapshot,
  PlayerSide,
  ShotType,
  UIScreen,
} from '@shared/types';
import { createMatchSnapshot } from '@shared/rules';
import { GameEngine } from './game/GameEngine';
import { MultiplayerClient } from './multiplayer/MultiplayerClient';
import { crazyGames } from './sdk/CrazyGamesSDK';
import { MainMenu } from './components/MainMenu';
import { ModeSelectScreen, DifficultySelectScreen } from './components/ModeScreens';
import {
  MultiplayerMenuScreen,
  WaitingRoomScreen,
  JoinRoomScreen,
} from './components/MultiplayerScreens';
import { GameHUD, PauseMenu, ResultsScreen, SettingsScreen } from './components/MatchUI';

const SETTINGS_KEY = 'pickleball_arena_settings_v1';

function loadSettings(): GameSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<GameSettings>;
      return {
        ...DEFAULT_SETTINGS,
        ...parsed,
        keyBindings: {
          ...DEFAULT_KEY_BINDINGS,
          ...(parsed.keyBindings ?? {}),
        },
      };
    }
  } catch {
    // Ignore storage errors
  }
  return { ...DEFAULT_SETTINGS, keyBindings: { ...DEFAULT_KEY_BINDINGS } };
}

export default function App() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);
  const mpRef = useRef<MultiplayerClient | null>(null);
  const screenRef = useRef<UIScreen>('main_menu');
  const prevScreenRef = useRef<UIScreen>('main_menu');
  const rematchInFlightRef = useRef(false);
  const loadingTimerRef = useRef<number | null>(null);

  const [screen, setScreen] = useState<UIScreen>('main_menu');
  const [settings, setSettings] = useState<GameSettings>(loadSettings);
  const [difficulty, setDifficulty] = useState<AIDifficulty>('medium');
  const [practiceMode, setPracticeMode] = useState(false);
  const [isMultiplayer, setIsMultiplayer] = useState(false);
  const [snap, setSnap] = useState<MatchSnapshot>(() =>
    createMatchSnapshot('PLAYER 1', 'PRO BOT')
  );
  const [localSide, setLocalSide] = useState<PlayerSide>(0);
  const [roomCode, setRoomCode] = useState('');
  const [mpError, setMpError] = useState('');
  const [mpLoading, setMpLoading] = useState(false);
  const [rematchBusy, setRematchBusy] = useState(false);
  const [pingMs, setPingMs] = useState<number | null>(null);
  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>('disconnected');
  const [inviteCode, setInviteCode] = useState('');

  useEffect(() => {
    screenRef.current = screen;
    document.body.dataset.screen = screen;
  }, [screen]);

  // Persist settings and push live to engine (including updated key bindings!)
  useEffect(() => {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    } catch {
      // Ignore
    }
    engineRef.current?.applySettings(settings);
  }, [settings]);

  // Initialize CrazyGames SDK & GameEngine
  useEffect(() => {
    let disposed = false;

    crazyGames.loadingStart();
    void crazyGames.init().then(async () => {
      if (disposed) return;
      const cgName = await crazyGames.getPlayerName();
      if (cgName) {
        setSettings((prev) => ({ ...prev, playerName: cgName }));
      }
      const codeFromUrl = crazyGames.getInviteRoomCode();
      if (codeFromUrl) {
        setInviteCode(codeFromUrl);
        setScreen('join_room');
      }
    });

    if (containerRef.current) {
      const engine = new GameEngine(containerRef.current, settings, {
        onSnapshot: (nextSnap, side) => {
          setSnap(nextSnap);
          setLocalSide(side);
        },
        onEvent: () => {},
        onPauseToggle: () => {
          if (screenRef.current === 'game') {
            engine.setPaused(true);
            setScreen('pause');
          } else if (screenRef.current === 'pause') {
            engine.setPaused(false);
            setScreen('game');
          }
        },
        onMatchEnd: (finalSnap, side) => {
          rematchInFlightRef.current = false;
          setRematchBusy(false);
          setSnap(finalSnap);
          setLocalSide(side);
          setScreen('results');
        },
      });
      engineRef.current = engine;
    }

    mpRef.current = new MultiplayerClient();
    crazyGames.loadingStop();

    return () => {
      disposed = true;
      if (loadingTimerRef.current !== null) {
        window.clearTimeout(loadingTimerRef.current);
      }
      void mpRef.current?.leave();
      engineRef.current?.dispose();
      engineRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const clickSfx = () => {
    engineRef.current?.audioEngine.unlock();
    engineRef.current?.audioEngine.playButtonClick();
  };

  const clearPendingLoadingTimer = () => {
    if (loadingTimerRef.current !== null) {
      window.clearTimeout(loadingTimerRef.current);
      loadingTimerRef.current = null;
    }
  };

  const leaveMultiplayerIfActive = async () => {
    if (mpRef.current?.isConnected || connectionStatus !== 'disconnected') {
      await mpRef.current?.leave();
    }
    setIsMultiplayer(false);
    setRoomCode('');
    setPingMs(null);
    setConnectionStatus('disconnected');
  };

  const wireMultiplayerCallbacks = () => {
    const mp = mpRef.current;
    if (!mp) return;
    mp.setCallbacks({
      onSideAssigned: (side, code) => {
        setLocalSide(side);
        setRoomCode(code);
      },
      onConnectionStatus: (status) => {
        setConnectionStatus(status);
      },
      onMatchStart: () => {
        rematchInFlightRef.current = false;
        setRematchBusy(false);
        setIsMultiplayer(true);
        setMpError('');
        clearPendingLoadingTimer();
        if (screenRef.current === 'results' || screenRef.current === 'game') {
          engineRef.current?.attachMultiplayer(mp);
          setScreen('game');
        } else {
          setScreen('loading');
          engineRef.current?.attachMultiplayer(mp);
          loadingTimerRef.current = window.setTimeout(() => {
            loadingTimerRef.current = null;
            setScreen('game');
          }, 320);
        }
      },
      onStateUpdate: (nextSnap, serverTick) => {
        engineRef.current?.applyServerSnapshot(nextSnap, mp.localSide, serverTick);
      },
      onGameEvent: (ev) => {
        engineRef.current?.handleExternalEvent(ev);
      },
      onPing: (rtt) => setPingMs(rtt),
      onDisconnected: (reason) => {
        rematchInFlightRef.current = false;
        setRematchBusy(false);
        setMpError(reason);
        setIsMultiplayer(false);
        setConnectionStatus('disconnected');
        engineRef.current?.setMenuOrbit(true);
        setScreen('multiplayer_menu');
      },
    });
  };

  const startSingleplayerMatch = (
    diff: AIDifficulty,
    practice = false,
    instant = false
  ) => {
    clickSfx();
    clearPendingLoadingTimer();
    void leaveMultiplayerIfActive();
    setDifficulty(diff);
    setPracticeMode(practice);
    setIsMultiplayer(false);

    if (instant) {
      // Immediate rematch/restart — zero stale timeout or flicker!
      engineRef.current?.startSingleplayer(diff, practice);
      setScreen('game');
      return;
    }

    setScreen('loading');
    loadingTimerRef.current = window.setTimeout(() => {
      loadingTimerRef.current = null;
      engineRef.current?.startSingleplayer(diff, practice);
      setScreen('game');
    }, 260);
  };

  const startQuickMatch = async () => {
    clickSfx();
    setMpError('');
    setScreen('quick_match');
    try {
      wireMultiplayerCallbacks();
      await mpRef.current!.quickMatch(settings.playerName, settings.colorIndex);
    } catch (err) {
      setMpError(
        `Could not connect to multiplayer server (${(err as Error).message}). Start the backend with "npm run dev:server".`
      );
      setScreen('multiplayer_menu');
    }
  };

  const createPrivateRoom = async () => {
    clickSfx();
    setMpError('');
    setScreen('private_room');
    try {
      wireMultiplayerCallbacks();
      const code = await mpRef.current!.createPrivateRoom(
        settings.playerName,
        settings.colorIndex
      );
      setRoomCode(code);
    } catch (err) {
      setMpError(
        `Could not create room (${(err as Error).message}). Start the backend with "npm run dev:server".`
      );
      setScreen('multiplayer_menu');
    }
  };

  const joinPrivateRoom = async (code: string) => {
    clickSfx();
    setMpError('');
    setMpLoading(true);
    try {
      wireMultiplayerCallbacks();
      await mpRef.current!.joinByCode(code, settings.playerName, settings.colorIndex);
      setRoomCode(code.toUpperCase());
      setScreen('private_room');
    } catch (err) {
      setMpError((err as Error).message || 'Could not join room.');
    } finally {
      setMpLoading(false);
    }
  };

  const handleRematch = async () => {
    if (rematchInFlightRef.current) return;
    rematchInFlightRef.current = true;
    setRematchBusy(true);
    clickSfx();

    try {
      if (isMultiplayer) {
        await crazyGames.requestMidgameAd();
        mpRef.current?.requestRematch();
      } else {
        // Complete immediate reset for single-player rematch (no duplicate requests / stuck ad!)
        startSingleplayerMatch(difficulty, practiceMode, true);
      }
    } finally {
      rematchInFlightRef.current = false;
      setRematchBusy(false);
    }
  };

  const returnToMainMenu = () => {
    clickSfx();
    clearPendingLoadingTimer();
    rematchInFlightRef.current = false;
    setRematchBusy(false);
    void leaveMultiplayerIfActive();
    engineRef.current?.setMenuOrbit(true);
    setScreen('main_menu');
  };

  const openSettings = () => {
    clickSfx();
    prevScreenRef.current = screen;
    setScreen('settings');
  };

  const closeSettings = () => {
    clickSfx();
    setScreen(prevScreenRef.current);
  };

  return (
    <div className="app-root">
      <div className="canvas-layer" ref={containerRef} />

      <div className="ui-layer">
        {screen === 'main_menu' && (
          <MainMenu
            settings={settings}
            onPlaySingleplayer={() => {
              clickSfx();
              setScreen('difficulty_select');
            }}
            onPlayMultiplayer={() => {
              clickSfx();
              setMpError('');
              setScreen('multiplayer_menu');
            }}
            onOpenModes={() => {
              clickSfx();
              setScreen('mode_select');
            }}
            onOpenSettings={openSettings}
            onToggleSfx={() =>
              setSettings((s) => ({ ...s, sfxMuted: !s.sfxMuted }))
            }
            onToggleMusic={() =>
              setSettings((s) => ({ ...s, musicMuted: !s.musicMuted }))
            }
          />
        )}

        {screen === 'mode_select' && (
          <ModeSelectScreen
            onBack={() => {
              clickSfx();
              setScreen('main_menu');
            }}
            onSelectSingleplayer={() => {
              clickSfx();
              setScreen('difficulty_select');
            }}
            onSelectMultiplayer={() => {
              clickSfx();
              setMpError('');
              setScreen('multiplayer_menu');
            }}
            onSelectPractice={() => startSingleplayerMatch('medium', true)}
          />
        )}

        {screen === 'difficulty_select' && (
          <DifficultySelectScreen
            onBack={() => {
              clickSfx();
              setScreen('main_menu');
            }}
            onSelect={(d) => startSingleplayerMatch(d, false)}
            onPractice={() => startSingleplayerMatch('medium', true)}
          />
        )}

        {screen === 'multiplayer_menu' && (
          <MultiplayerMenuScreen
            onBack={() => {
              clickSfx();
              setScreen('main_menu');
            }}
            onQuickMatch={startQuickMatch}
            onCreatePrivate={createPrivateRoom}
            onOpenJoin={() => {
              clickSfx();
              setMpError('');
              setScreen('join_room');
            }}
            error={mpError}
          />
        )}

        {screen === 'quick_match' && (
          <WaitingRoomScreen
            mode="quick"
            roomCode={roomCode}
            playerName={settings.playerName}
            onCancel={() => {
              clickSfx();
              void leaveMultiplayerIfActive();
              setScreen('multiplayer_menu');
            }}
          />
        )}

        {screen === 'private_room' && (
          <WaitingRoomScreen
            mode="private"
            roomCode={roomCode}
            playerName={settings.playerName}
            opponentName={
              snap.players[localSide === 0 ? 1 : 0]?.connected &&
              snap.players[localSide === 0 ? 1 : 0]?.id
                ? snap.players[localSide === 0 ? 1 : 0].name
                : undefined
            }
            onCancel={() => {
              clickSfx();
              void leaveMultiplayerIfActive();
              setScreen('multiplayer_menu');
            }}
          />
        )}

        {screen === 'join_room' && (
          <JoinRoomScreen
            initialCode={inviteCode}
            error={mpError}
            loading={mpLoading}
            onBack={() => {
              clickSfx();
              setScreen('multiplayer_menu');
            }}
            onJoin={joinPrivateRoom}
          />
        )}

        {screen === 'loading' && (
          <div className="menu-backdrop">
            <div className="panel" style={{ textAlign: 'center', maxWidth: 360 }}>
              <h2 className="panel-title">Preparing Court</h2>
              <div className="spinner" />
              <p className="panel-subtitle">Warming up paddles...</p>
            </div>
          </div>
        )}

        {screen === 'game' && (
          <GameHUD
            snap={snap}
            localSide={localSide}
            pingMs={pingMs}
            connectionStatus={connectionStatus}
            isMultiplayer={isMultiplayer}
            keyBindings={settings.keyBindings}
            onPause={() => {
              clickSfx();
              engineRef.current?.setPaused(true);
              setScreen('pause');
            }}
            onTouchMove={(x, z, active) => engineRef.current?.setTouchMove(x, z, active)}
            onTouchShot={(type: ShotType) => engineRef.current?.triggerTouchShot(type)}
            onTouchDash={() => engineRef.current?.triggerTouchDash()}
          />
        )}

        {screen === 'pause' && (
          <PauseMenu
            isMultiplayer={isMultiplayer}
            onResume={() => {
              clickSfx();
              engineRef.current?.setPaused(false);
              setScreen('game');
            }}
            onRestart={() => startSingleplayerMatch(difficulty, practiceMode, true)}
            onSettings={openSettings}
            onMainMenu={returnToMainMenu}
          />
        )}

        {screen === 'results' && (
          <ResultsScreen
            snap={snap}
            localSide={localSide}
            isMultiplayer={isMultiplayer}
            rematchBusy={rematchBusy}
            onRematch={handleRematch}
            onChangeMode={() => {
              clickSfx();
              rematchInFlightRef.current = false;
              setRematchBusy(false);
              void leaveMultiplayerIfActive();
              engineRef.current?.setMenuOrbit(true);
              setScreen('mode_select');
            }}
            onMainMenu={returnToMainMenu}
          />
        )}

        {screen === 'settings' && (
          <SettingsScreen
            settings={settings}
            onChange={setSettings}
            onBack={closeSettings}
          />
        )}
      </div>
    </div>
  );
}
