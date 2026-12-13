const encoder = new TextEncoder();

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export function extractBearerOrHeader(
  request: Request,
  fallbackHeader: string,
): string | null {
  const auth = request.headers.get("Authorization");
  if (auth) {
    const match = auth.match(/^Bearer\s+(.+)$/i);
    if (match && match[1].trim().length > 0) {
      return match[1].trim();
    }
  }

  const headerVal = request.headers.get(fallbackHeader);
  if (headerVal && headerVal.trim().length > 0) {
    return headerVal.trim();
  }

  return null;
}

export function extractPlayerToken(request: Request): string | null {
  return extractBearerOrHeader(request, "X-Player-Token");
}

export function generatePlayerCredentials(): {
  playerId: string;
  playerToken: string;
} {
  const idBytes = new Uint8Array(4);
  crypto.getRandomValues(idBytes);

  const tokenBytes = new Uint8Array(32);
  crypto.getRandomValues(tokenBytes);

  return {
    playerId: `p_${toHex(idBytes)}`,
    playerToken: toHex(tokenBytes),
  };
}

const SESSION_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function generateSessionCode(): string {
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  let code = "";
  for (let i = 0; i < bytes.length; i++) {
    code += SESSION_CODE_ALPHABET[bytes[i] % SESSION_CODE_ALPHABET.length];
  }
  return code;
}

export function generateCatchPin(): string {
  const arr = new Uint32Array(1);
  crypto.getRandomValues(arr);
  return String(arr[0] % 10_000).padStart(4, "0");
}

export async function hashToken(token: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(token));
  return toHex(new Uint8Array(digest));
}
