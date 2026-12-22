import { PlayerInput, PlayerSide, ShotType } from '@shared/types';

export class InputController {
  private keys = new Set<string>();
  private queuedShot: ShotType | null = null;
  private queuedDash = false;
  private localSide: PlayerSide = 0;
  private enabled = true;
  private onPauseToggle?: () => void;
  private onFirstGesture?: () => void;
  private mouseNormX = 0;
  private mouseNormY = 0;
  private useMouseAim = false;

  constructor(callbacks?: { onPauseToggle?: () => void; onFirstGesture?: () => void }) {
    this.onPauseToggle = callbacks?.onPauseToggle;
    this.onFirstGesture = callbacks?.onFirstGesture;
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('mousedown', this.handleMouseDown);
    window.addEventListener('mousemove', this.handleMouseMove);
    window.addEventListener('contextmenu', this.handleContextMenu);
    window.addEventListener('blur', this.handleBlur);
  }

  setSide(side: PlayerSide): void {
    this.localSide = side;
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) {
      this.keys.clear();
      this.queuedShot = null;
      this.queuedDash = false;
    }
  }

  private handleKeyDown = (e: KeyboardEvent): void => {
    this.onFirstGesture?.();

    const code = e.code;
    if (code === 'Escape') {
      this.onPauseToggle?.();
      return;
    }

    // Do not intercept typing in form inputs
    const target = e.target as HTMLElement | null;
    if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;

    if (!this.enabled) return;

    if (
      code === 'Space' ||
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight'
    ) {
      e.preventDefault();
    }

    if (!this.keys.has(code)) {
      if (code === 'Space') this.queuedShot = 'normal';
      else if (code === 'KeyE') this.queuedShot = 'lob';
      else if (code === 'KeyQ') this.queuedShot = 'drop';
      else if (code === 'KeyF') this.queuedShot = 'power';
      else if (code === 'ShiftLeft' || code === 'ShiftRight') this.queuedDash = true;
    }

    this.keys.add(code);
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private handleMouseDown = (e: MouseEvent): void => {
    this.onFirstGesture?.();
    if (!this.enabled) return;
    const target = e.target as HTMLElement | null;
    if (target && target.tagName !== 'CANVAS') return;

    if (e.button === 0) {
      this.queuedShot = 'power';
    } else if (e.button === 2) {
      this.queuedShot = 'drop';
    }
  };

  private handleMouseMove = (e: MouseEvent): void => {
    this.mouseNormX = (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
    this.mouseNormY = (e.clientY / Math.max(1, window.innerHeight)) * 2 - 1;
    this.useMouseAim = true;
  };

  private handleContextMenu = (e: MouseEvent): void => {
    if (this.enabled && (e.target as HTMLElement | null)?.tagName === 'CANVAS') {
      e.preventDefault();
    }
  };

  private handleBlur = (): void => {
    this.keys.clear();
  };

  sample(): PlayerInput {
    let rawX = 0;
    let rawZ = 0;

    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) rawX -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) rawX += 1;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) rawZ -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) rawZ += 1;

    // If playing on far side (multiplayer side 1), invert camera-relative inputs
    const sign = this.localSide === 0 ? 1 : -1;
    const moveX = rawX * sign;
    const moveZ = rawZ * sign;

    const aimX =
      Math.abs(rawX) > 0.1
        ? moveX * 0.88
        : this.useMouseAim
        ? this.mouseNormX * sign * 0.72
        : 0;

    const shot = this.queuedShot;
    const dash = this.queuedDash;
    this.queuedShot = null;
    this.queuedDash = false;

    return {
      moveX,
      moveZ,
      dash,
      shot,
      aimX,
      aimZ: -rawZ * 0.35 + (this.useMouseAim ? -this.mouseNormY * 0.25 : 0),
    };
  }

  triggerTouchShot(shotType: ShotType): void {
    this.onFirstGesture?.();
    this.queuedShot = shotType;
  }

  triggerTouchDash(): void {
    this.onFirstGesture?.();
    this.queuedDash = true;
  }

  dispose(): void {
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('mousedown', this.handleMouseDown);
    window.removeEventListener('mousemove', this.handleMouseMove);
    window.removeEventListener('contextmenu', this.handleContextMenu);
    window.removeEventListener('blur', this.handleBlur);
  }
}
