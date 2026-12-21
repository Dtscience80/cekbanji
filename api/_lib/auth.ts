import crypto from "node:crypto";

export interface AuthHeaders {
  authorization?: string | string[];
  "x-forwarded-for"?: string | string[];
  "x-real-ip"?: string | string[];
  [key: string]: string | string[] | undefined;
}

export interface AuthLikeRequest {
  headers?: AuthHeaders;
}

export interface AuthLikeResponse {
  status: (code: number) => AuthLikeResponse;
  json: (body: unknown) => void;
}

export interface VerifiedSession {
  username: string;
  jti: string;
  exp: number;
}

export const SESSION_TTL_MS = 12 * 60 * 60 * 1000;

export function getEnvAdminCredentials(): {
  username: string;
  password: string;
} | null {
  const password = process.env.APP_ADMIN_PASSWORD?.trim();
  if (!password) return null;
  const username = process.env.APP_ADMIN_USERNAME?.trim() || "admin";
  return { username, password };
}

/**
 * Derive a stable signing key across Vercel serverless invocations without
 * falling back to a hardcoded secret. Rotating APP_ADMIN_PASSWORD (or
 * SESSION_SECRET) automatically invalidates previously issued tokens.
 */
function getSigningSecret(): string | null {
  const explicitSecret = process.env.SESSION_SECRET?.trim();
  if (explicitSecret) return explicitSecret;

  const envCreds = getEnvAdminCredentials();
  if (!envCreds) return null;

  return crypto
    .createHmac("sha256", "cekbanjir-session-key-v1")
    .update(envCreds.password, "utf8")
    .digest("hex");
}

export function safeStringEqual(a: string, b: string): boolean {
  const hashA = crypto.createHash("sha256").update(a, "utf8").digest();
  const hashB = crypto.createHash("sha256").update(b, "utf8").digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

export function signSessionToken(
  username: string
): { token: string; expiresAt: number } | null {
  const secret = getSigningSecret();
  if (!secret) return null;

  const now = Date.now();
  const expiresAt = now + SESSION_TTL_MS;
  const payload = {
    u: username,
    jti: crypto.randomBytes(16).toString("hex"),
    iat: now,
    exp: expiresAt,
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload), "utf8").toString(
    "base64url"
  );
  const sig = crypto
    .createHmac("sha256", secret)
    .update(encodedPayload)
    .digest("base64url");
  return { token: `${encodedPayload}.${sig}`, expiresAt };
}

export function verifySessionToken(token: string): VerifiedSession | null {
  const secret = getSigningSecret();
  if (!secret) return null;

  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [encodedPayload, sig] = parts;
  if (!encodedPayload || !sig) return null;

  const expectedSig = crypto
    .createHmac("sha256", secret)
    .update(encodedPayload)
    .digest("base64url");

  const sigBuf = Buffer.from(sig, "utf8");
  const expectedBuf = Buffer.from(expectedSig, "utf8");
  if (sigBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return null;

  try {
    const parsed = JSON.parse(
      Buffer.from(encodedPayload, "base64url").toString("utf8")
    ) as { u?: unknown; jti?: unknown; exp?: unknown };
    if (
      typeof parsed.u !== "string" ||
      typeof parsed.jti !== "string" ||
      typeof parsed.exp !== "number"
    ) {
      return null;
    }
    if (parsed.exp <= Date.now()) return null;
    return { username: parsed.u, jti: parsed.jti, exp: parsed.exp };
  } catch {
    return null;
  }
}

export function extractBearerToken(req: AuthLikeRequest): string | null {
  const headers = req.headers;
  if (!headers) return null;

  let raw = headers.authorization;
  if (!raw) {
    for (const [k, v] of Object.entries(headers)) {
      if (k.toLowerCase() === "authorization") {
        raw = v;
        break;
      }
    }
  }

  const headerValue = Array.isArray(raw) ? raw[0] : raw;
  if (typeof headerValue !== "string" || !headerValue.startsWith("Bearer ")) {
    return null;
  }
  const token = headerValue.slice(7).trim();
  return token || null;
}

export function requireAuth(
  req: AuthLikeRequest,
  res: AuthLikeResponse
): VerifiedSession | null {
  const token = extractBearerToken(req);
  const session = token ? verifySessionToken(token) : null;
  if (!session) {
    res.status(401).json({
      ok: false,
      error: "Sesi belum aktif atau telah berakhir. Silakan login kembali.",
    });
    return null;
  }
  return session;
}

export function getClientIp(req: AuthLikeRequest): string {
  const headers = req.headers;
  if (!headers) return "unknown";

  const xff = headers["x-forwarded-for"];
  const rawXff = Array.isArray(xff) ? xff[0] : xff;
  if (typeof rawXff === "string" && rawXff.trim()) {
    return rawXff.split(",")[0].trim();
  }

  const xri = headers["x-real-ip"];
  const rawXri = Array.isArray(xri) ? xri[0] : xri;
  if (typeof rawXri === "string" && rawXri.trim()) {
    return rawXri.trim();
  }

  return "unknown";
}
