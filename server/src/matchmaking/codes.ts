const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

const activeCodes = new Map<string, string>(); // code -> roomId

export function generateRoomCode(roomId: string, length = 6): string {
  for (let attempt = 0; attempt < 25; attempt++) {
    let code = '';
    for (let i = 0; i < length; i++) {
      code += ALPHABET[Math.floor(Math.random() * ALPHABET.length)];
    }
    if (!activeCodes.has(code)) {
      activeCodes.set(code, roomId);
      return code;
    }
  }
  const fallback = `${Date.now().toString(36).slice(-6)}`.toUpperCase();
  activeCodes.set(fallback, roomId);
  return fallback;
}

export function resolveRoomCode(code: string): string | undefined {
  return activeCodes.get(code.trim().toUpperCase());
}

export function releaseRoomCode(code: string): void {
  activeCodes.delete(code.trim().toUpperCase());
}
