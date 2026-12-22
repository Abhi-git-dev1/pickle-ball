import React, { useState } from 'react';
import { ArrowLeft, Copy, Check, KeyRound, Lock, Zap, Link2 } from 'lucide-react';
import { crazyGames } from '../sdk/CrazyGamesSDK';

interface MultiplayerMenuProps {
  onBack: () => void;
  onQuickMatch: () => void;
  onCreatePrivate: () => void;
  onOpenJoin: () => void;
  error?: string;
}

export const MultiplayerMenuScreen: React.FC<MultiplayerMenuProps> = ({
  onBack,
  onQuickMatch,
  onCreatePrivate,
  onOpenJoin,
  error,
}) => (
  <div className="menu-backdrop">
    <div className="panel panel-wide">
      <div className="panel-header">
        <div>
          <h2 className="panel-title">Online Multiplayer</h2>
          <p className="panel-subtitle">Real-time server-authoritative 1v1 matches</p>
        </div>
        <button className="btn btn-ghost" onClick={onBack}>
          <ArrowLeft size={16} /> Back
        </button>
      </div>
      {error && <div className="error-banner">{error}</div>}
      <div className="card-grid-3">
        <button className="select-card" onClick={onQuickMatch}>
          <Zap size={28} color="#facc15" />
          <div className="select-card-title">Quick Match</div>
          <p className="select-card-desc">Auto-match with the next available player online.</p>
        </button>
        <button className="select-card" onClick={onCreatePrivate}>
          <Lock size={28} color="#38bdf8" />
          <div className="select-card-title">Create Private</div>
          <p className="select-card-desc">Get a 6-letter room code to challenge a friend.</p>
        </button>
        <button className="select-card" onClick={onOpenJoin}>
          <KeyRound size={28} color="#4ade80" />
          <div className="select-card-title">Join With Code</div>
          <p className="select-card-desc">Enter your friend&apos;s room code to hop right in.</p>
        </button>
      </div>
    </div>
  </div>
);

interface WaitingRoomProps {
  mode: 'quick' | 'private';
  roomCode: string;
  playerName: string;
  opponentName?: string;
  onCancel: () => void;
}

export const WaitingRoomScreen: React.FC<WaitingRoomProps> = ({
  mode,
  roomCode,
  playerName,
  opponentName,
  onCancel,
}) => {
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  const copyCode = async () => {
    if (!roomCode) return;
    try {
      await navigator.clipboard.writeText(roomCode);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  const copyInvite = async () => {
    if (!roomCode) return;
    try {
      await navigator.clipboard.writeText(crazyGames.getInviteLink(roomCode));
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      // Ignore
    }
  };

  return (
    <div className="menu-backdrop">
      <div className="panel" style={{ textAlign: 'center' }}>
        <h2 className="panel-title">
          {mode === 'quick' ? 'Finding Opponent...' : 'Private Lobby'}
        </h2>
        <p className="panel-subtitle">
          {mode === 'quick'
            ? 'Searching the arena queue for a real player'
            : 'Share this code with a friend to start the match'}
        </p>

        <div className="spinner" />

        {mode === 'private' && roomCode && (
          <div className="room-code-box">
            <div style={{ fontSize: 11, letterSpacing: '0.18em', color: '#fef08a', marginBottom: 4 }}>
              ROOM CODE
            </div>
            <div className="room-code-value">{roomCode}</div>
            <div style={{ display: 'flex', gap: 8, justifyContent: 'center', marginTop: 12 }}>
              <button className="btn btn-ghost" onClick={copyCode}>
                {copiedCode ? <Check size={16} /> : <Copy size={16} />}
                {copiedCode ? 'Copied' : 'Copy Code'}
              </button>
              <button className="btn btn-ghost" onClick={copyInvite}>
                {copiedLink ? <Check size={16} /> : <Link2 size={16} />}
                {copiedLink ? 'Link Copied' : 'Invite Link'}
              </button>
            </div>
          </div>
        )}

        <div className="slot-row">
          <div className="player-slot filled">{playerName} (YOU)</div>
          <div className={`player-slot ${opponentName ? 'filled' : ''}`}>
            {opponentName || 'Waiting...'}
          </div>
        </div>

        <button className="btn btn-ghost" style={{ width: '100%' }} onClick={onCancel}>
          Cancel
        </button>
      </div>
    </div>
  );
};

interface JoinRoomProps {
  onBack: () => void;
  onJoin: (code: string) => void;
  initialCode?: string;
  error?: string;
  loading?: boolean;
}

export const JoinRoomScreen: React.FC<JoinRoomProps> = ({
  onBack,
  onJoin,
  initialCode = '',
  error,
  loading,
}) => {
  const [code, setCode] = useState(initialCode);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (code.trim().length >= 4) {
      onJoin(code.trim().toUpperCase());
    }
  };

  return (
    <div className="menu-backdrop">
      <div className="panel">
        <div className="panel-header">
          <div>
            <h2 className="panel-title">Join Room</h2>
            <p className="panel-subtitle">Enter the 6-character code from your host</p>
          </div>
          <button className="btn btn-ghost" onClick={onBack}>
            <ArrowLeft size={16} /> Back
          </button>
        </div>

        {error && <div className="error-banner">{error}</div>}

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <input
            className="text-input code-input"
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8))}
            placeholder="AB12CD"
            autoFocus
          />
          <button
            type="submit"
            className="btn btn-primary"
            disabled={loading || code.trim().length < 4}
          >
            {loading ? 'Joining...' : 'Join Match'}
          </button>
        </form>
      </div>
    </div>
  );
};
