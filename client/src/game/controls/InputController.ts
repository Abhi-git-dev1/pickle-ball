import { DEFAULT_KEY_BINDINGS, KeyBindings, PlayerInput, PlayerSide, ShotType } from '@shared/types';

export class InputController {
  private keys = new Set<string>();
  private queuedShot: ShotType | null = null;
  private queuedDash = false;
  private localSide: PlayerSide = 0;
  private enabled = true;
  private keyBindings: KeyBindings = { ...DEFAULT_KEY_BINDINGS };
  private onPauseToggle?: () => void;
  private onFirstGesture?: () => void;
  private mouseNormX = 0;
  private mouseNormY = 0;
  private useMouseAim = false;
  // Continuous virtual joystick input for mobile touch devices
  private touchMoveX = 0;
  private touchMoveZ = 0;
  private touchActive = false;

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

  setKeyBindings(bindings: KeyBindings): void {
    this.keyBindings = { ...DEFAULT_KEY_BINDINGS, ...bindings };
  }

  setSide(side: PlayerSide): void {
    this.localSide = side;
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) {
      this.clearState();
    }
  }

  clearState(): void {
    this.keys.clear();
    this.queuedShot = null;
    this.queuedDash = false;
    this.touchMoveX = 0;
    this.touchMoveZ = 0;
    this.touchActive = false;
  }

  setTouchMove(x: number, z: number, active: boolean): void {
    this.touchMoveX = Math.max(-1, Math.min(1, x));
    this.touchMoveZ = Math.max(-1, Math.min(1, z));
    this.touchActive = active;
    if (active) this.useMouseAim = false;
  }

  private matchesBinding(code: string, bound: string): boolean {
    if (code === bound) return true;
    // Treat Left/Right Shift as interchangeable when Shift is bound
    if ((bound === 'ShiftLeft' || bound === 'ShiftRight') && (code === 'ShiftLeft' || code === 'ShiftRight')) {
      return true;
    }
    return false;
  }

  private handleKeyDown = (e: KeyboardEvent): void => {
    this.onFirstGesture?.();

    const target = e.target as HTMLElement | null;
    // Do not intercept typing or key rebinding capture UI
    if (
      target &&
      (target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.dataset.rebinding === 'true')
    ) {
      return;
    }

    const code = e.code;
    const kb = this.keyBindings;

    if (this.matchesBinding(code, kb.pause) || code === 'Escape') {
      if (this.enabled || document.body.dataset.screen === 'pause') {
        this.onPauseToggle?.();
      }
      return;
    }

    if (!this.enabled) return;

    if (
      code === 'Space' ||
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight' ||
      this.matchesBinding(code, kb.moveUp) ||
      this.matchesBinding(code, kb.moveDown) ||
      this.matchesBinding(code, kb.moveLeft) ||
      this.matchesBinding(code, kb.moveRight)
    ) {
      e.preventDefault();
    }

    if (!this.keys.has(code)) {
      if (this.matchesBinding(code, kb.shotNormal)) this.queuedShot = 'normal';
      else if (this.matchesBinding(code, kb.shotLob)) this.queuedShot = 'lob';
      else if (this.matchesBinding(code, kb.shotDrop)) this.queuedShot = 'drop';
      else if (this.matchesBinding(code, kb.shotPower)) this.queuedShot = 'power';
      else if (this.matchesBinding(code, kb.dash)) this.queuedDash = true;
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
    if (!this.touchActive) this.useMouseAim = true;
  };

  private handleContextMenu = (e: MouseEvent): void => {
    if (this.enabled && (e.target as HTMLElement | null)?.tagName === 'CANVAS') {
      e.preventDefault();
    }
  };

  private handleBlur = (): void => {
    this.keys.clear();
  };

  private isDown(bound: string, fallback?: string): boolean {
    if (this.keys.has(bound)) return true;
    if (
      (bound === 'ShiftLeft' || bound === 'ShiftRight') &&
      (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight'))
    ) {
      return true;
    }
    return fallback ? this.keys.has(fallback) : false;
  }

  sample(): PlayerInput {
    const kb = this.keyBindings;
    let rawX = 0;
    let rawZ = 0;

    if (this.isDown(kb.moveLeft, 'ArrowLeft')) rawX -= 1;
    if (this.isDown(kb.moveRight, 'ArrowRight')) rawX += 1;
    if (this.isDown(kb.moveUp, 'ArrowUp')) rawZ -= 1;
    if (this.isDown(kb.moveDown, 'ArrowDown')) rawZ += 1;

    // Combine touch joystick seamlessly when held
    if (this.touchActive || Math.abs(this.touchMoveX) > 0.01 || Math.abs(this.touchMoveZ) > 0.01) {
      rawX = Math.max(-1, Math.min(1, rawX + this.touchMoveX));
      rawZ = Math.max(-1, Math.min(1, rawZ + this.touchMoveZ));
    }

    // Normalize diagonal keyboard input
    const len = Math.hypot(rawX, rawZ);
    if (len > 1) {
      rawX /= len;
      rawZ /= len;
    }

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
