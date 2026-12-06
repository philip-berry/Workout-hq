/** API credential format: whq_<43 base64url chars>. Only the SHA-256 hex is stored. */
export const API_SCOPES = [
  "activities:read",
  "activities:write",
  "analytics:read",
  "recovery:read",
  "recovery:write",
  "plans:read",
  "plans:write",
  "imports:write",
] as const;
export type ApiScope = (typeof API_SCOPES)[number];

export function generateToken(): string {
  const b = new Uint8Array(32);
  crypto.getRandomValues(b);
  const b64 = btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  return `whq_${b64}`;
}

export async function sha256Hex(s: string): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return Array.from(new Uint8Array(d), (x) => x.toString(16).padStart(2, "0")).join("");
}

export function looksLikeToken(s: string): boolean {
  return /^whq_[A-Za-z0-9_-]{43}$/.test(s);
}

export function hasScope(granted: readonly string[], needed: ApiScope): boolean {
  return granted.includes(needed);
}
