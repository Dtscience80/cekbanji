import {
  extractBearerToken,
  getClientIp,
  getEnvAdminCredentials,
  safeStringEqual,
  signSessionToken,
  verifySessionToken,
  type AuthHeaders,
} from "./_lib/auth.js";

interface ApiRequest {
  method?: string;
  url?: string;
  headers?: AuthHeaders;
  query?: Record<string, string | string[] | undefined>;
  body?: unknown;
}

interface ApiResponse {
  status: (code: number) => ApiResponse;
  json: (body: unknown) => void;
  setHeader: (name: string, value: string) => void;
}

const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_MAX_FAILURES = 10;
const loginFailures = new Map<string, { count: number; resetAt: number }>();

function isRateLimited(key: string): boolean {
  const entry = loginFailures.get(key);
  if (!entry) return false;
  if (entry.resetAt <= Date.now()) {
    loginFailures.delete(key);
    return false;
  }
  return entry.count >= LOGIN_MAX_FAILURES;
}

function recordFailure(key: string) {
  const now = Date.now();
  const entry = loginFailures.get(key);
  if (!entry || entry.resetAt <= now) {
    loginFailures.set(key, { count: 1, resetAt: now + LOGIN_WINDOW_MS });
  } else {
    entry.count += 1;
  }
}

function resolveAction(req: ApiRequest): string {
  const qAction = req.query?.action;
  const fromQuery = (Array.isArray(qAction) ? qAction[0] : qAction) ?? "";
  if (fromQuery.trim()) return fromQuery.trim().toLowerCase();

  const rawUrl = req.url ?? "";
  const pathname = rawUrl.split("?")[0];
  const match = pathname.match(/\/api\/auth\/([^/]+)\/?$/i);
  if (match?.[1]) return match[1].toLowerCase();

  return "status";
}

function parseBody(body: unknown): Record<string, unknown> {
  if (body && typeof body === "object" && !Array.isArray(body)) {
    return body as Record<string, unknown>;
  }
  if (typeof body === "string" && body.trim()) {
    try {
      const parsed = JSON.parse(body);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      return {};
    }
  }
  return {};
}

export default async function handler(req: ApiRequest, res: ApiResponse) {
  res.setHeader("Cache-Control", "no-store");
  try {
    const action = resolveAction(req);
  const method = (req.method || "GET").toUpperCase();

  if (action === "status") {
    if (method !== "GET") {
      res.status(405).json({ ok: false, error: "Method tidak didukung." });
      return;
    }
    const envCreds = getEnvAdminCredentials();
    const token = extractBearerToken(req);
    const session = token ? verifySessionToken(token) : null;

    res.status(200).json({
      ok: true,
      mode: "env",
      configured: Boolean(envCreds),
      authenticated: Boolean(session),
      username: session?.username,
    });
    return;
  }

  if (action === "login") {
    if (method !== "POST") {
      res.status(405).json({ ok: false, error: "Method tidak didukung." });
      return;
    }

    const clientKey = getClientIp(req);
    if (isRateLimited(clientKey)) {
      res.status(429).json({
        ok: false,
        error:
          "Terlalu banyak percobaan login gagal. Coba lagi dalam beberapa menit.",
      });
      return;
    }

    const envCreds = getEnvAdminCredentials();
    if (!envCreds) {
      res.status(503).json({
        ok: false,
        error:
          "Kredensial admin belum dikonfigurasi di Vercel. Tambahkan APP_ADMIN_USERNAME dan APP_ADMIN_PASSWORD di Vercel Project Settings > Environment Variables, lalu Redeploy.",
      });
      return;
    }

    const body = parseBody(req.body);
    const username =
      typeof body.username === "string" ? body.username.trim() : "";
    const password = typeof body.password === "string" ? body.password : "";

    if (!username || !password) {
      res.status(400).json({
        ok: false,
        error: "Username dan password wajib diisi.",
      });
      return;
    }

    const userOk = safeStringEqual(username, envCreds.username);
    const passOk = safeStringEqual(password, envCreds.password);
    if (!userOk || !passOk) {
      recordFailure(clientKey);
      res.status(401).json({
        ok: false,
        error: "Username atau password salah.",
      });
      return;
    }

    loginFailures.delete(clientKey);
    const signed = signSessionToken(envCreds.username);
    if (!signed) {
      res.status(503).json({
        ok: false,
        error: "Konfigurasi sesi server belum lengkap.",
      });
      return;
    }

    res.status(200).json({
      ok: true,
      token: signed.token,
      username: envCreds.username,
      expiresAt: signed.expiresAt,
      mode: "env",
    });
    return;
  }

  if (action === "me") {
    if (method !== "GET") {
      res.status(405).json({ ok: false, error: "Method tidak didukung." });
      return;
    }
    const token = extractBearerToken(req);
    const session = token ? verifySessionToken(token) : null;
    if (!session) {
      res.status(401).json({ ok: false, error: "Sesi tidak aktif." });
      return;
    }
    res.status(200).json({
      ok: true,
      username: session.username,
      expiresAt: session.exp,
    });
    return;
  }

  if (action === "logout") {
    if (method !== "POST") {
      res.status(405).json({ ok: false, error: "Method tidak didukung." });
      return;
    }
    res.status(200).json({ ok: true });
    return;
  }

  if (action === "change-password") {
    if (method !== "POST") {
      res.status(405).json({ ok: false, error: "Method tidak didukung." });
      return;
    }
    const token = extractBearerToken(req);
    const session = token ? verifySessionToken(token) : null;
    if (!session) {
      res.status(401).json({
        ok: false,
        error: "Sesi belum aktif atau telah berakhir. Silakan login kembali.",
      });
      return;
    }
    res.status(409).json({
      ok: false,
      error:
        "Password dikelola melalui APP_ADMIN_PASSWORD di Vercel Environment Variables (atau Settings > Secrets). Perbarui nilai tersebut lalu Redeploy untuk mengganti password.",
    });
    return;
  }

  if (action === "setup") {
    if (method !== "POST") {
      res.status(405).json({ ok: false, error: "Method tidak didukung." });
      return;
    }
    res.status(409).json({
      ok: false,
      error:
        "Pada deployment Vercel, atur APP_ADMIN_USERNAME dan APP_ADMIN_PASSWORD di Project Settings > Environment Variables, lalu Redeploy.",
    });
    return;
  }

  res.status(404).json({ ok: false, error: "Endpoint autentikasi tidak ditemukan." });
  } catch (err) {
    console.error("Auth handler error:", err instanceof Error ? err.message : "unknown");
    res.status(500).json({
      ok: false,
      error: "Terjadi kesalahan internal pada server autentikasi. Periksa log Vercel untuk detailnya.",
    });
  }
}
