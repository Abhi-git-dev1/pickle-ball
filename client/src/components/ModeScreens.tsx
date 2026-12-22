import React from 'react';
import { ArrowLeft, Bot, Globe, Target, Trophy } from 'lucide-react';
import { AI_PROFILES } from '@shared/constants';
import { AIDifficulty } from '@shared/types';

interface ModeSelectProps {
  onBack: () => void;
  onSelectSingleplayer: () => void;
  onSelectMultiplayer: () => void;
  onSelectPractice: () => void;
}

export const ModeSelectScreen: React.FC<ModeSelectProps> = ({
  onBack,
  onSelectSingleplayer,
  onSelectMultiplayer,
  onSelectPractice,
}) => (
  <div className="menu-backdrop">
    <div className="panel panel-wide">
      <div className="panel-header">
        <div>
          <h2 className="panel-title">Game Modes</h2>
          <p className="panel-subtitle">Choose how you want to step onto the court</p>
        </div>
        <button className="btn btn-ghost" onClick={onBack}>
          <ArrowLeft size={16} /> Back
        </button>
      </div>
      <div className="card-grid-3">
        <button className="select-card" onClick={onSelectSingleplayer}>
          <Bot size={28} color="#facc15" />
          <div className="select-card-title">VS AI</div>
          <p className="select-card-desc">
            First to 11, win by 2. Three smart difficulty tiers.
          </p>
        </button>
        <button className="select-card" onClick={onSelectMultiplayer}>
          <Globe size={28} color="#38bdf8" />
          <div className="select-card-title">Online 1v1</div>
          <p className="select-card-desc">
            Quick match or private room codes with real players.
          </p>
        </button>
        <button className="select-card" onClick={onSelectPractice}>
          <Target size={28} color="#4ade80" />
          <div className="select-card-title">Practice</div>
          <p className="select-card-desc">
            No pressure rallies to dial in power shots, drops &amp; lobs.
          </p>
        </button>
      </div>
    </div>
  </div>
);

interface DifficultySelectProps {
  onBack: () => void;
  onSelect: (difficulty: AIDifficulty) => void;
  onPractice: () => void;
}

export const DifficultySelectScreen: React.FC<DifficultySelectProps> = ({
  onBack,
  onSelect,
  onPractice,
}) => (
  <div className="menu-backdrop">
    <div className="panel panel-wide">
      <div className="panel-header">
        <div>
          <h2 className="panel-title">Singleplayer</h2>
          <p className="panel-subtitle">Select opponent difficulty · First to 11 (win by 2)</p>
        </div>
        <button className="btn btn-ghost" onClick={onBack}>
          <ArrowLeft size={16} /> Back
        </button>
      </div>
      <div className="card-grid-3">
        {(['easy', 'medium', 'hard'] as AIDifficulty[]).map((diff) => {
          const p = AI_PROFILES[diff];
          return (
            <button key={diff} className="select-card" onClick={() => onSelect(diff)}>
              <Trophy
                size={26}
                className={
                  diff === 'easy'
                    ? 'badge-easy'
                    : diff === 'medium'
                    ? 'badge-medium'
                    : 'badge-hard'
                }
              />
              <div
                className={`select-card-title ${
                  diff === 'easy'
                    ? 'badge-easy'
                    : diff === 'medium'
                    ? 'badge-medium'
                    : 'badge-hard'
                }`}
              >
                {p.label}
              </div>
              <p className="select-card-desc">{p.description}</p>
            </button>
          );
        })}
      </div>
      <div style={{ marginTop: 14, display: 'flex', justifyContent: 'center' }}>
        <button className="btn btn-ghost" onClick={onPractice}>
          <Target size={16} /> Warm-Up Practice Mode
        </button>
      </div>
    </div>
  </div>
);
