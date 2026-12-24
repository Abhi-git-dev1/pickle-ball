import React, { useEffect, useRef, useState } from 'react';
import { RotateCw } from 'lucide-react';
import { ShotType } from '@shared/types';

interface MobileControlsProps {
  onMove: (x: number, z: number, active: boolean) => void;
  onShot: (type: ShotType) => void;
  onDash: () => void;
  dashPct: number;
  isYourServe: boolean;
}

const STICK_RADIUS = 46;
const DEADZONE = 0.12;

export const MobileControls: React.FC<MobileControlsProps> = ({
  onMove,
  onShot,
  onDash,
  dashPct,
  isYourServe,
}) => {
  const [isTouchDevice, setIsTouchDevice] = useState(false);
  const [isPortrait, setIsPortrait] = useState(false);
  const [knobOffset, setKnobOffset] = useState({ x: 0, y: 0 });
  const [stickActive, setStickActive] = useState(false);
  const baseRef = useRef<HTMLDivElement | null>(null);
  const activePointerId = useRef<number | null>(null);

  useEffect(() => {
    const check = () => {
      const coarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;
      const touchPoints = (navigator.maxTouchPoints ?? 0) > 0;
      setIsTouchDevice(coarse || touchPoints);
      setIsPortrait(window.innerHeight > window.innerWidth * 1.05);
    };
    check();
    window.addEventListener('resize', check);
    window.addEventListener('orientationchange', check);
    return () => {
      window.removeEventListener('resize', check);
      window.removeEventListener('orientationchange', check);
      onMove(0, 0, false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!isTouchDevice) return null;

  const updateStickFromPointer = (clientX: number, clientY: number) => {
    const el = baseRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > STICK_RADIUS) {
      dx = (dx / dist) * STICK_RADIUS;
      dy = (dy / dist) * STICK_RADIUS;
    }
    setKnobOffset({ x: dx, y: dy });

    const normX = dx / STICK_RADIUS;
    const normZ = dy / STICK_RADIUS;
    const mag = Math.hypot(normX, normZ);
    if (mag < DEADZONE) {
      onMove(0, 0, true);
    } else {
      const scaled = (mag - DEADZONE) / (1 - DEADZONE);
      onMove((normX / mag) * scaled, (normZ / mag) * scaled, true);
    }
  };

  const handleStickDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (activePointerId.current !== null) return;
    activePointerId.current = e.pointerId;
    e.currentTarget.setPointerCapture(e.pointerId);
    setStickActive(true);
    updateStickFromPointer(e.clientX, e.clientY);
  };

  const handleStickMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activePointerId.current !== e.pointerId) return;
    e.preventDefault();
    updateStickFromPointer(e.clientX, e.clientY);
  };

  const handleStickEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activePointerId.current !== e.pointerId) return;
    activePointerId.current = null;
    setStickActive(false);
    setKnobOffset({ x: 0, y: 0 });
    onMove(0, 0, false);
  };

  const fireShot = (type: ShotType) => (e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();
    onShot(type);
  };

  const fireDash = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();
    onDash();
  };

  return (
    <div className="mobile-controls-layer">
      {isPortrait && (
        <div className="rotate-hint">
          <RotateCw size={14} /> Rotate for best view
        </div>
      )}

      {/* Left Virtual Joystick */}
      <div
        ref={baseRef}
        className={`joystick-base ${stickActive ? 'active' : ''}`}
        onPointerDown={handleStickDown}
        onPointerMove={handleStickMove}
        onPointerUp={handleStickEnd}
        onPointerCancel={handleStickEnd}
        onLostPointerCapture={handleStickEnd}
      >
        <div className="joystick-crosshair" />
        <div
          className="joystick-knob"
          style={{
            transform: `translate3d(${knobOffset.x}px, ${knobOffset.y}px, 0)`,
          }}
        />
      </div>

      {/* Right Action Buttons Cluster */}
      <div className="mobile-actions">
        <div className="mobile-actions-top">
          <button
            type="button"
            className="touch-btn touch-btn-small touch-lob"
            onPointerDown={fireShot('lob')}
          >
            LOB
          </button>
          <button
            type="button"
            className="touch-btn touch-btn-small touch-drop"
            onPointerDown={fireShot('drop')}
          >
            DROP
          </button>
        </div>
        <div className="mobile-actions-main">
          <button
            type="button"
            className={`touch-btn touch-btn-dash ${dashPct >= 99 ? 'ready' : ''}`}
            onPointerDown={fireDash}
          >
            <span>DASH</span>
            <span className="touch-dash-bar">
              <span className="touch-dash-fill" style={{ width: `${dashPct}%` }} />
            </span>
          </button>
          <button
            type="button"
            className="touch-btn touch-btn-power"
            onPointerDown={fireShot('power')}
          >
            PWR
          </button>
          <button
            type="button"
            className={`touch-btn touch-btn-hit ${isYourServe ? 'pulse' : ''}`}
            onPointerDown={fireShot('normal')}
          >
            {isYourServe ? 'SERVE' : 'HIT'}
          </button>
        </div>
      </div>
    </div>
  );
};
