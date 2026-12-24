interface CrazyGamesUser {
  username?: string;
  profilePictureUrl?: string;
}

interface CrazyGamesSDKGlobal {
  init?: () => Promise<void>;
  environment?: 'crazygames' | 'local' | 'disabled';
  game?: {
    loadingStart?: () => void;
    loadingStop?: () => void;
    gameplayStart?: () => void;
    gameplayStop?: () => void;
    happytime?: () => void;
    inviteLink?: (params: Record<string, string>) => string;
    getInviteParam?: (key: string) => string | null;
    showInviteButton?: (params: Record<string, string>) => string;
    hideInviteButton?: () => void;
  };
  ad?: {
    requestAd?: (
      type: 'midgame' | 'rewarded',
      callbacks: {
        adStarted?: () => void;
        adFinished?: () => void;
        adError?: (error: unknown) => void;
      }
    ) => void;
  };
  user?: {
    getUser?: () => Promise<CrazyGamesUser | null>;
  };
}

declare global {
  interface Window {
    CrazyGames?: {
      SDK?: CrazyGamesSDKGlobal;
    };
  }
}

class CrazyGamesService {
  private initialized = false;
  private available = false;
  private gameplayActive = false;

  async init(): Promise<void> {
    if (this.initialized) return;
    this.initialized = true;
    try {
      const sdk = window.CrazyGames?.SDK;
      if (!sdk || typeof sdk.init !== 'function') {
        this.available = false;
        return;
      }
      await sdk.init();
      this.available = true;
    } catch {
      this.available = false;
    }
  }

  get isAvailable(): boolean {
    return this.available;
  }

  loadingStart(): void {
    try {
      window.CrazyGames?.SDK?.game?.loadingStart?.();
    } catch {
      // Safe no-op in local dev
    }
  }

  loadingStop(): void {
    try {
      window.CrazyGames?.SDK?.game?.loadingStop?.();
    } catch {
      // Safe no-op in local dev
    }
  }

  gameplayStart(): void {
    if (this.gameplayActive) return;
    this.gameplayActive = true;
    try {
      window.CrazyGames?.SDK?.game?.gameplayStart?.();
    } catch {
      // Safe no-op in local dev
    }
  }

  gameplayStop(): void {
    if (!this.gameplayActive) return;
    this.gameplayActive = false;
    try {
      window.CrazyGames?.SDK?.game?.gameplayStop?.();
    } catch {
      // Safe no-op in local dev
    }
  }

  happytime(): void {
    try {
      window.CrazyGames?.SDK?.game?.happytime?.();
    } catch {
      // Safe no-op in local dev
    }
  }

  async getPlayerName(): Promise<string | null> {
    try {
      const user = await window.CrazyGames?.SDK?.user?.getUser?.();
      return user?.username ? user.username.toUpperCase().slice(0, 14) : null;
    } catch {
      return null;
    }
  }

  getInviteRoomCode(): string | null {
    try {
      const sdkCode = window.CrazyGames?.SDK?.game?.getInviteParam?.('roomCode');
      if (sdkCode) return sdkCode.toUpperCase();
    } catch {
      // Fall back to query param
    }
    const params = new URLSearchParams(window.location.search);
    const param = params.get('roomCode');
    return param ? param.toUpperCase() : null;
  }

  getInviteLink(roomCode: string): string {
    try {
      const link = window.CrazyGames?.SDK?.game?.inviteLink?.({ roomCode });
      if (link) return link;
    } catch {
      // Fallback URL
    }
    const url = new URL(window.location.href);
    url.searchParams.set('roomCode', roomCode);
    return url.toString();
  }

  requestMidgameAd(callbacks?: { onPause?: () => void; onResume?: () => void }): Promise<void> {
    return new Promise((resolve) => {
      const adFn = window.CrazyGames?.SDK?.ad?.requestAd;
      if (!this.available || typeof adFn !== 'function') {
        resolve();
        return;
      }
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        window.clearTimeout(guardTimer);
        callbacks?.onResume?.();
        resolve();
      };
      // Safety guard so a swallowed ad callback can never block rematch
      const guardTimer = window.setTimeout(finish, 1800);
      try {
        adFn('midgame', {
          adStarted: () => {
            window.clearTimeout(guardTimer);
            this.gameplayStop();
            callbacks?.onPause?.();
          },
          adFinished: finish,
          adError: finish,
        });
      } catch {
        finish();
      }
    });
  }
}

export const crazyGames = new CrazyGamesService();
