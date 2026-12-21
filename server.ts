import "dotenv/config";
import crypto from "crypto";
import express from "express";
import path from "path";
import { fileURLToPath } from "url";
import { GoogleGenAI } from "@google/genai";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;
const FETCH_TIMEOUT_MS = 8000;

// In-memory caches
interface CacheEntry<T> {
  data: T;
  expiresAt: number;
}

const inariskCache = new Map<
  string,
  CacheEntry<{ value: string | number | null; serviceName: string }>
>();
let petabencanaCache: CacheEntry<unknown> | null = null;
const aiNewsCache = new Map<
  string,
  CacheEntry<{
    location: string;
    checkedAt: string;
    summary: ParsedAiSummary;
    sources: Array<{ url: string; title: string }>;
  }>
>();
const airQualityCache = new Map<
  string,
  CacheEntry<{
    pm2_5: number;
    pm10: number | null;
    owmAqi: number | null;
    updatedAt: string;
  }>
>();
const trafficFlowCache = new Map<
  string,
  CacheEntry<{
    currentSpeed: number;
    freeFlowSpeed: number;
    currentTravelTime: number | null;
    freeFlowTravelTime: number | null;
    confidence: number | null;
    roadClosure: boolean;
    updatedAt: string;
  }>
>();
let risikoLayerCooldownUntil = 0;

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === "MY_GEMINI_API_KEY") {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { "User-Agent": "aistudio-build" } },
  });
}

function isValidCoordinate(lat: number, lon: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lon) &&
    lat >= -90 &&
    lat <= 90 &&
    lon >= -180 &&
    lon <= 180
  );
}

function isSafeHttpUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

interface ParsedAiSummary {
  banjir?: string;
  traffic?: string;
  udara?: string;
  statusTerkini: string;
  sumberWaktu: string;
  saranMitigasi: string;
  rawText: string;
}

function parseThreePoints(text: string): ParsedAiSummary {
  const clean = text.trim();
  const stripMarkdown = (s: string) =>
    s
      .replace(/\*\*/g, "")
      .replace(/^\s*[-•]\s*/gm, "")
      .trim();

  // Balanced 5-point format: Banjir, Lalu Lintas, Kualitas Udara, Sumber & Waktu, Saran Rute & Mitigasi
  const banjirMatch = clean.match(
    /(?:^|\n)\s*(?:1\.|\*\*1\.|\*|-)?\s*\*?\*?Banjir\s*(?:&|\/|dan)?\s*(?:Cuaca)?\*?\*?\s*[:\-–]\s*([\s\S]*?)(?=(?:\n\s*(?:2\.|\*\*2\.|\*|-)?\s*\*?\*?(?:Lalu Lintas|Traffic)|$))/i
  );
  const trafficMatch = clean.match(
    /(?:^|\n)\s*(?:2\.|\*\*2\.|\*|-)?\s*\*?\*?(?:Lalu Lintas|Traffic)(?:\s*\([^)]*\))?\*?\*?\s*[:\-–]\s*([\s\S]*?)(?=(?:\n\s*(?:3\.|\*\*3\.|\*|-)?\s*\*?\*?(?:Kualitas Udara|Udara|ISPU)|$))/i
  );
  const udaraMatch = clean.match(
    /(?:^|\n)\s*(?:3\.|\*\*3\.|\*|-)?\s*\*?\*?(?:Kualitas Udara|Udara)(?:\s*\([^)]*\))?\*?\*?\s*[:\-–]\s*([\s\S]*?)(?=(?:\n\s*(?:4\.|\*\*4\.|\*|-)?\s*\*?\*?Sumber|$))/i
  );
  const sumberBalancedMatch = clean.match(
    /(?:^|\n)\s*(?:4\.|\*\*4\.|\*|-)?\s*\*?\*?Sumber\s*(?:&|\/|dan)?\s*Waktu\*?\*?\s*[:\-–]\s*([\s\S]*?)(?=(?:\n\s*(?:5\.|\*\*5\.|\*|-)?\s*\*?\*?Saran|$))/i
  );
  const saranBalancedMatch = clean.match(
    /(?:^|\n)\s*(?:5\.|\*\*5\.|\*|-)?\s*\*?\*?Saran\s*(?:Rute)?\s*(?:&|\/|dan)?\s*Mitigasi\*?\*?\s*[:\-–]\s*([\s\S]*)$/i
  );

  if (banjirMatch || trafficMatch || udaraMatch) {
    const banjir = banjirMatch ? stripMarkdown(banjirMatch[1]) : "";
    const traffic = trafficMatch ? stripMarkdown(trafficMatch[1]) : "";
    const udara = udaraMatch ? stripMarkdown(udaraMatch[1]) : "";
    return {
      banjir,
      traffic,
      udara,
      statusTerkini: [banjir, traffic, udara].filter(Boolean).join(" "),
      sumberWaktu: sumberBalancedMatch ? stripMarkdown(sumberBalancedMatch[1]) : "",
      saranMitigasi: saranBalancedMatch ? stripMarkdown(saranBalancedMatch[1]) : "",
      rawText: clean,
    };
  }

  // Fallback legacy 3-point format
  const statusMatch = clean.match(
    /(?:^|\n)\s*(?:1\.|\*\*1\.|\*|-)?\s*\*?\*?Status Terkini\*?\*?\s*[:\-–]\s*([\s\S]*?)(?=(?:\n\s*(?:2\.|\*\*2\.|\*|-)?\s*\*?\*?Sumber|$))/i
  );
  const sumberMatch = clean.match(
    /(?:^|\n)\s*(?:2\.|\*\*2\.|\*|-)?\s*\*?\*?Sumber\s*(?:&|\/|dan)?\s*Waktu\*?\*?\s*[:\-–]\s*([\s\S]*?)(?=(?:\n\s*(?:3\.|\*\*3\.|\*|-)?\s*\*?\*?Saran|$))/i
  );
  const saranMatch = clean.match(
    /(?:^|\n)\s*(?:3\.|\*\*3\.|\*|-)?\s*\*?\*?Saran\s*(?:Rute)?\s*(?:&|\/|dan)?\s*Mitigasi\*?\*?\s*[:\-–]\s*([\s\S]*)$/i
  );

  return {
    statusTerkini: statusMatch ? stripMarkdown(statusMatch[1]) : "",
    sumberWaktu: sumberMatch ? stripMarkdown(sumberMatch[1]) : "",
    saranMitigasi: saranMatch ? stripMarkdown(saranMatch[1]) : "",
    rawText: clean,
  };
}

const MODEL_TIMEOUT_MS: Record<string, number> = {
  "gemini-3.5-flash-lite": 8000,
  "gemini-3.1-flash-lite": 8000,
};

const NEWS_MODEL_CHAIN = [
  "gemini-3.5-flash-lite",
  "gemini-3.1-flash-lite",
] as const;

const CHAT_MODEL_CHAIN = [
  "gemini-3.5-flash-lite",
  "gemini-3.1-flash-lite",
] as const;

function isInvalidApiKeyError(err: unknown): boolean {
  const message = err instanceof Error ? err.message : "";
  const status = (err as { status?: number })?.status;
  return (
    status === 401 ||
    status === 403 ||
    message.includes("API_KEY_INVALID") ||
    message.includes("PERMISSION_DENIED")
  );
}

async function runModelFallback<T extends { output_text?: string }>(
  models: readonly string[],
  invoke: (model: string, timeoutMs: number) => Promise<T>
): Promise<{ result: T; modelUsed: string }> {
  let lastError: unknown = null;

  for (const model of models) {
    const timeoutMs = MODEL_TIMEOUT_MS[model] ?? 6000;
    try {
      const result = await invoke(model, timeoutMs);
      if (!result.output_text?.trim()) {
        lastError = new Error(`Model ${model} returned empty output.`);
        continue;
      }
      return { result, modelUsed: model };
    } catch (err) {
      lastError = err;
      if (isInvalidApiKeyError(err)) {
        throw err;
      }
      // Langsung ganti ke model berikutnya tanpa delay
    }
  }

  throw lastError ?? new Error("Semua model Gemini mengalami error.");
}

interface RssNewsItem {
  title: string;
  url: string;
  pubDate: string;
  source: string;
}

function decodeXmlEntities(str: string): string {
  return str
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

function extractRegionLabel(locationName: string): string {
  const parts = locationName
    .split(",")
    .map((p) =>
      p
        .replace(
          /^(Jl\.|Jalan|Kec\.|Kecamatan|Kel\.|Kelurahan|Kota|Kab\.|Kabupaten)\s+/i,
          ""
        )
        .trim()
    )
    .filter(Boolean);

  if (parts.length >= 2) {
    return parts[parts.length - 2] || parts[0];
  }
  return parts[0] || locationName.trim();
}

function buildNewsSearchQueries(locationName: string): string[] {
  const region = extractRegionLabel(locationName);
  return [
    `banjir ${region}`,
    `("lalu lintas" OR macet OR rekayasa) ${region}`,
    `("kualitas udara" OR polusi OR ISPU) ${region}`,
  ];
}

async function fetchGoogleNewsRss(query: string, limit = 3): Promise<RssNewsItem[]> {
  const rssUrl = new URL("https://news.google.com/rss/search");
  rssUrl.searchParams.set("q", query);
  rssUrl.searchParams.set("hl", "id");
  rssUrl.searchParams.set("gl", "ID");
  rssUrl.searchParams.set("ceid", "ID:id");

  const response = await fetch(rssUrl.toString(), {
    signal: AbortSignal.timeout(4500),
    headers: {
      Accept: "application/rss+xml, application/xml, text/xml",
      "User-Agent": "Mozilla/5.0 (compatible; CekBanjirID/1.0)",
    },
  });
  if (!response.ok) return [];
  const xml = await response.text();

  const items: RssNewsItem[] = [];
  const itemMatches = xml.matchAll(/<item>([\s\S]*?)<\/item>/gi);
  for (const m of itemMatches) {
    const block = m[1];
    const titleMatch = block.match(/<title>([\s\S]*?)<\/title>/i);
    const linkMatch = block.match(/<link>([\s\S]*?)<\/link>/i);
    const dateMatch = block.match(/<pubDate>([\s\S]*?)<\/pubDate>/i);
    const sourceMatch = block.match(/<source[^>]*>([\s\S]*?)<\/source>/i);

    const title = titleMatch ? decodeXmlEntities(titleMatch[1]) : "";
    const url = linkMatch ? decodeXmlEntities(linkMatch[1]) : "";
    const pubDate = dateMatch ? decodeXmlEntities(dateMatch[1]) : "";
    const source = sourceMatch ? decodeXmlEntities(sourceMatch[1]) : "Google Berita";

    if (title && url && isSafeHttpUrl(url)) {
      items.push({ title, url, pubDate, source });
    }
    if (items.length >= limit) break;
  }
  return items;
}

async function fetchIndonesianBalancedNewsRss(
  locationName: string
): Promise<{
  banjir: RssNewsItem[];
  traffic: RssNewsItem[];
  udara: RssNewsItem[];
  combined: RssNewsItem[];
}> {
  const [banjirQ, trafficQ, udaraQ] = buildNewsSearchQueries(locationName);
  const [banjirRes, trafficRes, udaraRes] = await Promise.allSettled([
    fetchGoogleNewsRss(banjirQ, 2),
    fetchGoogleNewsRss(trafficQ, 2),
    fetchGoogleNewsRss(udaraQ, 2),
  ]);

  const banjir = banjirRes.status === "fulfilled" ? banjirRes.value : [];
  const traffic = trafficRes.status === "fulfilled" ? trafficRes.value : [];
  const udara = udaraRes.status === "fulfilled" ? udaraRes.value : [];

  const seen = new Set<string>();
  const combined: RssNewsItem[] = [];
  for (const item of [...banjir, ...traffic, ...udara]) {
    if (!seen.has(item.url)) {
      seen.add(item.url);
      combined.push(item);
    }
  }
  return { banjir, traffic, udara, combined };
}

// ===== Server-Side Authentication (scrypt + HMAC-SHA256 Bearer Tokens) =====
const SESSION_SECRET =
  process.env.SESSION_SECRET?.trim() || crypto.randomBytes(32).toString("hex");
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_MAX_FAILURES = 10;

interface ClaimedAdminRecord {
  username: string;
  salt: string;
  hashHex: string;
}

let claimedAdmin: ClaimedAdminRecord | null = null;
const revokedTokenIds = new Map<string, number>();
const loginFailures = new Map<string, { count: number; resetAt: number }>();

function getEnvAdminCredentials(): { username: string; password: string } | null {
  const password = process.env.APP_ADMIN_PASSWORD?.trim();
  if (!password) return null;
  const username = process.env.APP_ADMIN_USERNAME?.trim() || "admin";
  return { username, password };
}

function safeStringEqual(a: string, b: string): boolean {
  const hashA = crypto.createHash("sha256").update(a, "utf8").digest();
  const hashB = crypto.createHash("sha256").update(b, "utf8").digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

function deriveScryptHex(password: string, salt: string): Promise<string> {
  return new Promise((resolve, reject) => {
    crypto.scrypt(password, salt, 64, (err, derivedKey) => {
      if (err) reject(err);
      else resolve(derivedKey.toString("hex"));
    });
  });
}

async function verifyScryptPassword(
  password: string,
  salt: string,
  expectedHex: string
): Promise<boolean> {
  const actualHex = await deriveScryptHex(password, salt);
  const actualBuf = Buffer.from(actualHex, "hex");
  const expectedBuf = Buffer.from(expectedHex, "hex");
  if (actualBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

function signSessionToken(username: string): { token: string; expiresAt: number } {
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
    .createHmac("sha256", SESSION_SECRET)
    .update(encodedPayload)
    .digest("base64url");
  return { token: `${encodedPayload}.${sig}`, expiresAt };
}

function verifySessionToken(
  token: string
): { username: string; jti: string; exp: number } | null {
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [encodedPayload, sig] = parts;
  if (!encodedPayload || !sig) return null;

  const expectedSig = crypto
    .createHmac("sha256", SESSION_SECRET)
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
    const now = Date.now();
    if (parsed.exp <= now) return null;
    if (revokedTokenIds.has(parsed.jti)) return null;
    return { username: parsed.u, jti: parsed.jti, exp: parsed.exp };
  } catch {
    return null;
  }
}

function extractBearerToken(req: express.Request): string | null {
  const authHeader = req.headers.authorization;
  if (typeof authHeader !== "string" || !authHeader.startsWith("Bearer ")) {
    return null;
  }
  const token = authHeader.slice(7).trim();
  return token || null;
}

function pruneRevokedTokens() {
  const now = Date.now();
  for (const [jti, exp] of revokedTokenIds.entries()) {
    if (exp <= now) revokedTokenIds.delete(jti);
  }
}

function getClientKey(req: express.Request): string {
  return req.ip || req.socket.remoteAddress || "unknown";
}

function isLoginRateLimited(key: string): boolean {
  const entry = loginFailures.get(key);
  if (!entry) return false;
  if (entry.resetAt <= Date.now()) {
    loginFailures.delete(key);
    return false;
  }
  return entry.count >= LOGIN_MAX_FAILURES;
}

function recordLoginFailure(key: string) {
  const now = Date.now();
  const entry = loginFailures.get(key);
  if (!entry || entry.resetAt <= now) {
    loginFailures.set(key, { count: 1, resetAt: now + LOGIN_WINDOW_MS });
  } else {
    entry.count += 1;
  }
}

async function startServer() {
  const app = express();
  app.set("trust proxy", 1);
  app.use(express.json({ limit: "64kb" }));

  // Public auth status & lifecycle endpoints
  app.get("/api/auth/status", (req, res) => {
    const envCreds = getEnvAdminCredentials();
    const mode: "env" | "claimed" | "setup" = envCreds
      ? "env"
      : claimedAdmin
      ? "claimed"
      : "setup";
    const token = extractBearerToken(req);
    const session = token ? verifySessionToken(token) : null;

    res.json({
      ok: true,
      mode,
      configured: mode !== "setup",
      authenticated: Boolean(session),
      username: session?.username,
    });
  });

  // One-time first-run admin claim (only available when APP_ADMIN_PASSWORD is unset and unclaimed)
  app.post("/api/auth/setup", async (req, res) => {
    if (getEnvAdminCredentials() || claimedAdmin) {
      res.status(409).json({
        ok: false,
        error: "Akun admin sudah dikonfigurasi. Silakan masuk melalui halaman login.",
      });
      return;
    }

    const username =
      typeof req.body?.username === "string" ? req.body.username.trim() : "";
    const password =
      typeof req.body?.password === "string" ? req.body.password : "";

    if (!/^[a-zA-Z0-9._-]{3,40}$/.test(username)) {
      res.status(400).json({
        ok: false,
        error: "Username harus 3–40 karakter (huruf, angka, titik, garis bawah, atau strip).",
      });
      return;
    }

    if (password.length < 6 || password.length > 128) {
      res.status(400).json({
        ok: false,
        error: "Password minimal 6 karakter.",
      });
      return;
    }

    const salt = crypto.randomBytes(16).toString("hex");
    const hashHex = await deriveScryptHex(password, salt);
    // Double-check atomically after async scrypt
    if (getEnvAdminCredentials() || claimedAdmin) {
      res.status(409).json({
        ok: false,
        error: "Akun admin sudah dikonfigurasi. Silakan masuk melalui halaman login.",
      });
      return;
    }

    claimedAdmin = { username, salt, hashHex };
    const { token, expiresAt } = signSessionToken(username);
    res.status(201).json({
      ok: true,
      token,
      username,
      expiresAt,
      mode: "claimed",
    });
  });

  app.post("/api/auth/login", async (req, res) => {
    const clientKey = getClientKey(req);
    if (isLoginRateLimited(clientKey)) {
      res.status(429).json({
        ok: false,
        error: "Terlalu banyak percobaan login gagal. Coba lagi dalam beberapa menit.",
      });
      return;
    }

    const envCreds = getEnvAdminCredentials();
    if (!envCreds && !claimedAdmin) {
      res.status(409).json({
        ok: false,
        needsSetup: true,
        error: "Kredensial admin belum diatur. Silakan buat akun admin terlebih dahulu.",
      });
      return;
    }

    const username =
      typeof req.body?.username === "string" ? req.body.username.trim() : "";
    const password =
      typeof req.body?.password === "string" ? req.body.password : "";

    if (!username || !password) {
      res.status(400).json({
        ok: false,
        error: "Username dan password wajib diisi.",
      });
      return;
    }

    let valid = false;
    let resolvedUsername = username;

    if (envCreds) {
      // Environment secrets always take precedence over any claimed fallback hash
      const userOk = safeStringEqual(username, envCreds.username);
      const passOk = safeStringEqual(password, envCreds.password);
      valid = userOk && passOk;
      resolvedUsername = envCreds.username;
    } else if (claimedAdmin) {
      const userOk = safeStringEqual(username, claimedAdmin.username);
      const passOk = await verifyScryptPassword(
        password,
        claimedAdmin.salt,
        claimedAdmin.hashHex
      );
      valid = userOk && passOk;
      resolvedUsername = claimedAdmin.username;
    }

    if (!valid) {
      recordLoginFailure(clientKey);
      res.status(401).json({
        ok: false,
        error: "Username atau password salah.",
      });
      return;
    }

    loginFailures.delete(clientKey);
    const { token, expiresAt } = signSessionToken(resolvedUsername);
    res.json({
      ok: true,
      token,
      username: resolvedUsername,
      expiresAt,
      mode: envCreds ? "env" : "claimed",
    });
  });

  app.get("/api/auth/me", (req, res) => {
    const token = extractBearerToken(req);
    const session = token ? verifySessionToken(token) : null;
    if (!session) {
      res.status(401).json({ ok: false, error: "Sesi tidak aktif." });
      return;
    }
    res.json({ ok: true, username: session.username, expiresAt: session.exp });
  });

  app.post("/api/auth/logout", (req, res) => {
    pruneRevokedTokens();
    const token = extractBearerToken(req);
    const session = token ? verifySessionToken(token) : null;
    if (session) {
      revokedTokenIds.set(session.jti, session.exp);
    }
    res.json({ ok: true });
  });

  // Change password for the active claimed admin session (env secrets always take precedence)
  app.post("/api/auth/change-password", async (req, res) => {
    const token = extractBearerToken(req);
    const session = token ? verifySessionToken(token) : null;
    if (!session) {
      res.status(401).json({
        ok: false,
        error: "Sesi belum aktif atau telah berakhir. Silakan login kembali.",
      });
      return;
    }

    if (getEnvAdminCredentials()) {
      res.status(409).json({
        ok: false,
        error:
          "Password dikelola melalui APP_ADMIN_PASSWORD di Settings > Secrets. Perbarui nilai secret tersebut untuk mengganti password.",
      });
      return;
    }

    if (!claimedAdmin) {
      res.status(409).json({
        ok: false,
        error: "Akun admin belum diaktifkan.",
      });
      return;
    }

    const clientKey = `chg:${getClientKey(req)}`;
    if (isLoginRateLimited(clientKey)) {
      res.status(429).json({
        ok: false,
        error: "Terlalu banyak percobaan gagal. Coba lagi dalam beberapa menit.",
      });
      return;
    }

    const currentPassword =
      typeof req.body?.currentPassword === "string" ? req.body.currentPassword : "";
    const newPassword =
      typeof req.body?.newPassword === "string" ? req.body.newPassword : "";

    if (!currentPassword || !newPassword) {
      res.status(400).json({
        ok: false,
        error: "Password lama dan password baru wajib diisi.",
      });
      return;
    }

    if (newPassword.length < 6 || newPassword.length > 128) {
      res.status(400).json({
        ok: false,
        error: "Password baru minimal 6 karakter.",
      });
      return;
    }

    const valid = await verifyScryptPassword(
      currentPassword,
      claimedAdmin.salt,
      claimedAdmin.hashHex
    );
    if (!valid) {
      recordLoginFailure(clientKey);
      res.status(401).json({
        ok: false,
        error: "Password lama tidak sesuai.",
      });
      return;
    }

    loginFailures.delete(clientKey);
    const newSalt = crypto.randomBytes(16).toString("hex");
    const newHashHex = await deriveScryptHex(newPassword, newSalt);
    claimedAdmin = {
      username: claimedAdmin.username,
      salt: newSalt,
      hashHex: newHashHex,
    };

    pruneRevokedTokens();
    revokedTokenIds.set(session.jti, session.exp);
    const { token: newToken, expiresAt } = signSessionToken(claimedAdmin.username);

    res.json({
      ok: true,
      token: newToken,
      username: claimedAdmin.username,
      expiresAt,
      message: "Password berhasil diperbarui.",
    });
  });

  // Protect all application data & AI API endpoints behind server-verified Bearer tokens
  app.use("/api", (req, res, next) => {
    if (req.path.startsWith("/auth/")) {
      next();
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
    next();
  });

  // Proxy inaRISK BNPB Identify API with fast fallback, force=1 race mode, and 24-hour grid caching (~110m)
  app.get("/api/inarisk", async (req, res) => {
    const lat = Number(req.query.lat);
    const lon = Number(req.query.lon);
    const force = req.query.force === "1" || req.query.force === "true";

    if (!isValidCoordinate(lat, lon)) {
      res.status(400).json({ ok: false, error: "Koordinat tidak valid." });
      return;
    }

    const cacheKey = `${lat.toFixed(3)},${lon.toFixed(3)}`;
    const now = Date.now();
    if (!force) {
      const cached = inariskCache.get(cacheKey);
      if (cached && cached.expiresAt > now) {
        res.json({
          ok: true,
          value: cached.data.value,
          serviceName: cached.data.serviceName,
          cached: true,
        });
        return;
      }
    } else {
      risikoLayerCooldownUntil = 0;
    }

    const geometry = JSON.stringify({
      x: lon,
      y: lat,
      spatialReference: { wkid: 4326 },
    });

    const queryInaRiskService = async (
      serviceName: string,
      timeoutMs: number
    ): Promise<{ ok: true; value: string | number | null; serviceName: string } | { ok: false; reason: string }> => {
      const targetUrl = new URL(
        `https://gis.bnpb.go.id/server/rest/services/inarisk/${serviceName}/ImageServer/identify`
      );
      targetUrl.searchParams.set("geometry", geometry);
      targetUrl.searchParams.set("geometryType", "esriGeometryPoint");
      targetUrl.searchParams.set("returnGeometry", "false");
      targetUrl.searchParams.set("returnCatalogItems", "false");
      targetUrl.searchParams.set("f", "json");

      try {
        const response = await fetch(targetUrl.toString(), {
          signal: AbortSignal.timeout(timeoutMs),
          headers: {
            Accept: "application/json",
            "User-Agent": "Mozilla/5.0 (compatible; CekBanjirID/1.0)",
          },
        });
        if (!response.ok) {
          return { ok: false, reason: `http_${response.status}` };
        }
        const data = (await response.json()) as {
          value?: string | number;
          error?: { message?: string };
        };
        if (data.error) {
          return { ok: false, reason: "arcgis_error" };
        }
        return { ok: true, value: data.value ?? null, serviceName };
      } catch (err) {
        const isTimeout =
          err instanceof Error &&
          (err.name === "TimeoutError" || err.name === "AbortError");
        return { ok: false, reason: isTimeout ? "timeout" : "network" };
      }
    };

    if (force) {
      try {
        const winner = await Promise.any(
          ["layer_risiko_banjir", "layer_bahaya_banjir", "INDEKS_BAHAYA_BANJIR"].map(
            async (svc) => {
              const r = await queryInaRiskService(svc, 8000);
              if (!r.ok) throw new Error(r.reason);
              return r;
            }
          )
        );
        inariskCache.set(cacheKey, {
          data: { value: winner.value, serviceName: winner.serviceName },
          expiresAt: Date.now() + 24 * 60 * 60 * 1000,
        });
        res.json({
          ok: true,
          value: winner.value,
          serviceName: winner.serviceName,
          cached: false,
          forced: true,
        });
        return;
      } catch {
        res.json({
          ok: false,
          unavailable: true,
          reason: "timeout",
          message:
            "Paksa koneksi ke semua endpoint inaRISK BNPB gagal atau melebihi 8 detik. Coba koneksi langsung dari browser atau lihat Layer Overlay Visual pada peta.",
        });
        return;
      }
    }

    const servicesToTry: Array<{ name: string; timeoutMs: number }> =
      now < risikoLayerCooldownUntil
        ? [
            { name: "layer_bahaya_banjir", timeoutMs: 5000 },
            { name: "INDEKS_BAHAYA_BANJIR", timeoutMs: 5000 },
          ]
        : [
            { name: "layer_risiko_banjir", timeoutMs: 2800 },
            { name: "layer_bahaya_banjir", timeoutMs: 5000 },
            { name: "INDEKS_BAHAYA_BANJIR", timeoutMs: 5000 },
          ];

    let lastReason = "network";

    for (const svc of servicesToTry) {
      const result = await queryInaRiskService(svc.name, svc.timeoutMs);
      if (result.ok) {
        inariskCache.set(cacheKey, {
          data: { value: result.value, serviceName: svc.name },
          expiresAt: now + 24 * 60 * 60 * 1000,
        });
        res.json({
          ok: true,
          value: result.value,
          serviceName: svc.name,
          cached: false,
        });
        return;
      }

      lastReason = result.reason;
      if (svc.name === "layer_risiko_banjir") {
        // Lewati sementara layer_risiko_banjir selama 10 menit jika sedang macet
        risikoLayerCooldownUntil = Date.now() + 10 * 60 * 1000;
      }
    }

    res.json({
      ok: false,
      unavailable: true,
      reason: lastReason,
      message:
        lastReason === "timeout"
          ? "Server inaRISK BNPB melebihi batas waktu tunggu. Gunakan tombol Konek Server, Layer Overlay Visual di peta, atau Cek Berita AI."
          : "Gagal terhubung ke server inaRISK BNPB (pembatasan akses/jaringan).",
    });
  });

  // Proxy PetaBencana.id real-time reports (last 72h = 259200s) with 8s timeout & 60s cache
  app.get("/api/petabencana", async (_req, res) => {
    const now = Date.now();
    if (petabencanaCache && petabencanaCache.expiresAt > now) {
      res.json({ ok: true, data: petabencanaCache.data, cached: true });
      return;
    }

    try {
      const response = await fetch(
        "https://data.petabencana.id/reports?timeperiod=259200",
        {
          signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
          headers: {
            Accept: "application/json",
          },
        }
      );

      if (!response.ok) {
        res.json({
          ok: false,
          unavailable: true,
          reason: `http_${response.status}`,
          message: "Server PetaBencana.id sedang sibuk atau membatasi akses.",
        });
        return;
      }

      const data = await response.json();
      petabencanaCache = {
        data,
        expiresAt: now + 60 * 1000,
      };

      res.json({ ok: true, data, cached: false });
    } catch (err) {
      const isTimeout =
        err instanceof Error &&
        (err.name === "TimeoutError" || err.name === "AbortError");
      res.json({
        ok: false,
        unavailable: true,
        reason: isTimeout ? "timeout" : "network",
        message: isTimeout
          ? "Permintaan ke server PetaBencana.id melebihi batas waktu 8 detik."
          : "Gagal terhubung ke server PetaBencana.id.",
      });
    }
  });

  // Fallback Nominatim server proxy (if browser direct call hits rate-limit or network error)
  app.get("/api/nominatim", async (req, res) => {
    const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
    if (!q || q.length > 200) {
      res.status(400).json({ ok: false, error: "Query pencarian tidak valid." });
      return;
    }

    const targetUrl = new URL("https://nominatim.openstreetmap.org/search");
    targetUrl.searchParams.set("format", "json");
    targetUrl.searchParams.set("countrycodes", "id");
    targetUrl.searchParams.set("addressdetails", "1");
    targetUrl.searchParams.set("limit", "5");
    targetUrl.searchParams.set("q", q);

    try {
      const response = await fetch(targetUrl.toString(), {
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
        headers: {
          Accept: "application/json",
          "User-Agent": "CekBanjirID/1.0 (https://cekbanjir.id)",
        },
      });
      if (!response.ok) {
        res.status(502).json({ ok: false, error: "Gagal mengakses layanan Nominatim." });
        return;
      }
      const results = await response.json();
      res.json({ ok: true, results });
    } catch {
      res.status(504).json({ ok: false, error: "Timeout saat mencari alamat." });
    }
  });

  // Server-side proxy for TomTom Traffic Flow tiles (keeps TOMTOM_API_KEY strictly server-side)
  app.get("/api/traffic-tile", async (req, res) => {
    const readInt = (val: unknown): number => {
      const raw = typeof val === "string" ? val : Array.isArray(val) ? String(val[0] ?? "") : "";
      if (!/^\d+$/.test(raw)) return Number.NaN;
      return Number.parseInt(raw, 10);
    };

    const z = readInt(req.query.z);
    const x = readInt(req.query.x);
    const y = readInt(req.query.y);

    if (!Number.isInteger(z) || z < 0 || z > 22) {
      res.status(400).json({ ok: false, error: "Zoom tile tidak valid." });
      return;
    }

    const maxIndex = 2 ** z;
    if (
      !Number.isInteger(x) ||
      !Number.isInteger(y) ||
      x < 0 ||
      y < 0 ||
      x >= maxIndex ||
      y >= maxIndex
    ) {
      res.status(400).json({ ok: false, error: "Koordinat tile tidak valid." });
      return;
    }

    const apiKey = process.env.TOMTOM_API_KEY?.trim();
    if (!apiKey) {
      res.status(503).json({
        ok: false,
        error:
          "Kunci TOMTOM_API_KEY belum dikonfigurasi di server. Tambahkan di Settings > Secrets atau Vercel Environment Variables.",
      });
      return;
    }

    try {
      const tileUrl = `https://api.tomtom.com/traffic/map/4/tile/flow/relative0/${z}/${x}/${y}.png?key=${encodeURIComponent(
        apiKey
      )}`;
      const response = await fetch(tileUrl, {
        signal: AbortSignal.timeout(7000),
        headers: { Accept: "image/png" },
      });

      if (!response.ok) {
        res.status(502).json({
          ok: false,
          error: "Gagal mengambil tile lalu lintas dari TomTom.",
        });
        return;
      }

      const contentType = response.headers.get("content-type") ?? "";
      if (!contentType.startsWith("image/")) {
        res.status(502).json({
          ok: false,
          error: "Respons tile TomTom tidak valid.",
        });
        return;
      }

      const buffer = Buffer.from(await response.arrayBuffer());
      res.setHeader("Content-Type", "image/png");
      res.setHeader("Cache-Control", "public, max-age=60, stale-while-revalidate=120");
      res.status(200).send(buffer);
    } catch {
      res.status(504).json({
        ok: false,
        error: "Batas waktu permintaan tile TomTom habis.",
      });
    }
  });

  // Server-side proxy for OpenWeatherMap Air Pollution API (keeps OPENWEATHERMAP_API_KEY strictly server-side)
  app.get("/api/air-quality", async (req, res) => {
    const lat = Number(req.query.lat);
    const lon = Number(req.query.lon);

    if (!isValidCoordinate(lat, lon)) {
      res.status(400).json({ ok: false, error: "Koordinat tidak valid." });
      return;
    }

    const apiKey = process.env.OPENWEATHERMAP_API_KEY?.trim();
    if (!apiKey) {
      res.status(200).json({
        ok: false,
        unavailable: true,
        error:
          "Kunci OPENWEATHERMAP_API_KEY belum dikonfigurasi di server. Tambahkan di Settings > Secrets untuk mengaktifkan data kualitas udara (ISPU) live.",
      });
      return;
    }

    const cacheKey = `${lat.toFixed(2)},${lon.toFixed(2)}`;
    const now = Date.now();
    const cached = airQualityCache.get(cacheKey);
    if (cached && cached.expiresAt > now) {
      res.setHeader("Cache-Control", "public, max-age=300");
      res.status(200).json({
        ok: true,
        ...cached.data,
        cached: true,
      });
      return;
    }

    try {
      const targetUrl = new URL("https://api.openweathermap.org/data/2.5/air_pollution");
      targetUrl.searchParams.set("lat", String(lat));
      targetUrl.searchParams.set("lon", String(lon));
      targetUrl.searchParams.set("appid", apiKey);

      const response = await fetch(targetUrl.toString(), {
        signal: AbortSignal.timeout(7000),
        headers: { Accept: "application/json" },
      });

      if (!response.ok) {
        res.status(200).json({
          ok: false,
          unavailable: true,
          error: "Layanan kualitas udara OpenWeatherMap sedang tidak dapat diakses.",
        });
        return;
      }

      const data = (await response.json()) as {
        list?: Array<{
          main?: { aqi?: number };
          components?: { pm2_5?: number; pm10?: number };
          dt?: number;
        }>;
      };

      const item = data.list?.[0];
      const pm2_5 = Number(item?.components?.pm2_5);
      if (!Number.isFinite(pm2_5)) {
        res.status(200).json({
          ok: false,
          unavailable: true,
          error: "Data PM2.5 belum tersedia untuk titik koordinat ini.",
        });
        return;
      }

      const pm10Val = Number(item?.components?.pm10);
      const owmAqiVal = Number(item?.main?.aqi);
      const updatedAt = item?.dt
        ? new Date(item.dt * 1000).toISOString()
        : new Date().toISOString();

      const record = {
        pm2_5,
        pm10: Number.isFinite(pm10Val) ? pm10Val : null,
        owmAqi: Number.isFinite(owmAqiVal) ? owmAqiVal : null,
        updatedAt,
      };

      if (airQualityCache.size > 500) {
        airQualityCache.clear();
      }
      airQualityCache.set(cacheKey, {
        data: record,
        expiresAt: now + 5 * 60 * 1000,
      });

      res.setHeader("Cache-Control", "public, max-age=300");
      res.status(200).json({
        ok: true,
        ...record,
        cached: false,
      });
    } catch {
      res.status(200).json({
        ok: false,
        unavailable: true,
        error: "Koneksi ke layanan kualitas udara OpenWeatherMap melebihi batas waktu.",
      });
    }
  });

  // Server-side proxy for TomTom Traffic Flow Segment Data API (speed & status at coordinate)
  app.get("/api/traffic-flow", async (req, res) => {
    const lat = Number(req.query.lat);
    const lon = Number(req.query.lon);

    if (!isValidCoordinate(lat, lon)) {
      res.status(400).json({ ok: false, error: "Koordinat tidak valid." });
      return;
    }

    const apiKey = process.env.TOMTOM_API_KEY?.trim();
    if (!apiKey) {
      res.status(200).json({
        ok: false,
        unavailable: true,
        error:
          "Kunci TOMTOM_API_KEY belum dikonfigurasi di server. Tambahkan di Settings > Secrets untuk mengaktifkan data kecepatan lalu lintas.",
      });
      return;
    }

    const cacheKey = `${lat.toFixed(4)},${lon.toFixed(4)}`;
    const now = Date.now();
    const cached = trafficFlowCache.get(cacheKey);
    if (cached && cached.expiresAt > now) {
      res.setHeader("Cache-Control", "public, max-age=60");
      res.status(200).json({
        ok: true,
        ...cached.data,
        cached: true,
      });
      return;
    }

    try {
      const targetUrl = new URL(
        "https://api.tomtom.com/traffic/services/4/flowSegmentData/relative0/10/json"
      );
      targetUrl.searchParams.set("point", `${lat},${lon}`);
      targetUrl.searchParams.set("unit", "KMPH");
      targetUrl.searchParams.set("key", apiKey);

      const response = await fetch(targetUrl.toString(), {
        signal: AbortSignal.timeout(7000),
        headers: { Accept: "application/json" },
      });

      if (!response.ok) {
        res.status(200).json({
          ok: false,
          unavailable: true,
          error: "Data kecepatan lalu lintas TomTom sedang tidak dapat diakses.",
        });
        return;
      }

      const data = (await response.json()) as {
        flowSegmentData?: {
          currentSpeed?: number;
          freeFlowSpeed?: number;
          currentTravelTime?: number;
          freeFlowTravelTime?: number;
          confidence?: number;
          roadClosure?: boolean;
        };
      };

      const seg = data.flowSegmentData;
      const currentSpeed = Number(seg?.currentSpeed);
      const freeFlowSpeed = Number(seg?.freeFlowSpeed);

      if (!Number.isFinite(currentSpeed) || !Number.isFinite(freeFlowSpeed)) {
        res.status(200).json({
          ok: false,
          unavailable: true,
          error: "Data kecepatan lalu lintas belum tersedia untuk titik koordinat ini.",
        });
        return;
      }

      const record = {
        currentSpeed,
        freeFlowSpeed,
        currentTravelTime: Number.isFinite(Number(seg?.currentTravelTime))
          ? Number(seg?.currentTravelTime)
          : null,
        freeFlowTravelTime: Number.isFinite(Number(seg?.freeFlowTravelTime))
          ? Number(seg?.freeFlowTravelTime)
          : null,
        confidence: Number.isFinite(Number(seg?.confidence))
          ? Number(seg?.confidence)
          : null,
        roadClosure: Boolean(seg?.roadClosure),
        updatedAt: new Date().toISOString(),
      };

      if (trafficFlowCache.size > 500) {
        trafficFlowCache.clear();
      }
      trafficFlowCache.set(cacheKey, {
        data: record,
        expiresAt: now + 60 * 1000,
      });

      res.setHeader("Cache-Control", "public, max-age=60");
      res.status(200).json({
        ok: true,
        ...record,
        cached: false,
      });
    } catch {
      res.status(200).json({
        ok: false,
        unavailable: true,
        error: "Koneksi ke layanan kecepatan lalu lintas TomTom melebihi batas waktu.",
      });
    }
  });

  // Gemini AI + Google Search Grounding for live flood news check
  app.post("/api/cek-berita-ai", async (req, res) => {
    const locationName =
      typeof req.body?.locationName === "string"
        ? req.body.locationName.trim().slice(0, 200)
        : "";
    const lat = Number(req.body?.lat);
    const lon = Number(req.body?.lon);
    const force = req.body?.force === true;

    if (!locationName) {
      res.status(400).json({
        ok: false,
        error: "Nama wilayah atau alamat wajib diisi sebelum mengecek berita AI.",
      });
      return;
    }

    const cacheKey = locationName.toLowerCase();
    const now = Date.now();
    if (!force) {
      const cached = aiNewsCache.get(cacheKey);
      if (cached && cached.expiresAt > now) {
        res.json({
          ok: true,
          ...cached.data,
          cached: true,
        });
        return;
      }
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        ok: false,
        error:
          "Kunci API Gemini belum dikonfigurasi di server. Silakan periksa panel Settings > Secrets.",
      });
      return;
    }

    const todayStr = new Intl.DateTimeFormat("id-ID", {
      dateStyle: "full",
      timeZone: "Asia/Jakarta",
    }).format(new Date());

    const coordInfo = isValidCoordinate(lat, lon)
      ? ` (koordinat ${lat.toFixed(4)}, ${lon.toFixed(4)})`
      : "";

    const prompt = `Cari laporan berita dan informasi terkini hari ini (${todayStr}) di wilayah: "${locationName}"${coordInfo}, Indonesia secara SEIMBANG untuk 3 topik berikut:
- Banjir, genangan air, atau peringatan cuaca ekstrem (BMKG/BPBD)
- Lalu lintas, kemacetan, penutupan jalan, atau rekayasa arus
- Kualitas udara, polusi, atau status ISPU/PM2.5

Berikan ringkasan dalam Bahasa Indonesia yang faktual, ringkas, dan tepat dalam TEPAT 5 poin bernomor berikut:
1. Banjir & Cuaca: (ringkas status banjir/genangan/cuaca terkini atau nyatakan aman/tidak ada laporan terbaru)
2. Lalu Lintas: (ringkas info kemacetan, rekayasa lalu lintas, atau kondisi jalan terkini; nyatakan normal bila tidak ada gangguan)
3. Kualitas Udara: (ringkas info kualitas udara, polusi, atau ISPU terkini untuk area tersebut)
4. Sumber & Waktu: (sebutkan sumber berita/instansi dan tanggal/waktu laporan terbaru yang ditemukan)
5. Saran Rute & Mitigasi: (berikan saran praktis gabungan untuk warga dan pengendara)`;

    try {
      let outputText = "";
      let modelUsed: string = NEWS_MODEL_CHAIN[0];
      const sourcesMap = new Map<string, { url: string; title: string }>();

      try {
        const grounded = await runModelFallback(
          NEWS_MODEL_CHAIN,
          (model, timeoutMs) =>
            ai.interactions.create(
              {
                model,
                input: prompt,
                system_instruction:
                  "Anda adalah asisten pemantauan perkotaan Indonesia yang menyeimbangkan informasi banjir/cuaca, lalu lintas (traffic), dan kualitas udara (ISPU). Selalu gunakan pencarian web untuk memeriksa berita terbaru hari ini. Jangan mengarang kejadian jika tidak ditemukan; nyatakan dengan jelas bila tidak ada laporan terbaru.",
                tools: [{ type: "google_search" }],
                store: false,
              },
              { maxRetries: 0, timeout: timeoutMs }
            )
        );
        modelUsed = grounded.modelUsed;
        outputText = grounded.result.output_text?.trim() || "";

        for (const step of grounded.result.steps ?? []) {
          if (step.type === "model_output") {
            for (const block of step.content ?? []) {
              if (block.type === "text") {
                for (const ann of block.annotations ?? []) {
                  if (ann.type === "url_citation" && ann.url && isSafeHttpUrl(ann.url)) {
                    if (!sourcesMap.has(ann.url)) {
                      sourcesMap.set(ann.url, {
                        url: ann.url,
                        title: ann.title?.trim() || new URL(ann.url).hostname,
                      });
                    }
                  }
                }
              }
            }
          }
        }
      } catch (searchErr) {
        if (isInvalidApiKeyError(searchErr)) {
          throw searchErr;
        }
        // Fallback ke Google News Indonesia RSS untuk 3 topik sekaligus + rangkuman Gemini Flash Lite
        const rss = await fetchIndonesianBalancedNewsRss(locationName);
        for (const item of rss.combined) {
          if (!sourcesMap.has(item.url)) {
            sourcesMap.set(item.url, {
              url: item.url,
              title: `${item.title} (${item.source})`,
            });
          }
        }

        const fmtList = (items: RssNewsItem[], emptyLabel: string) =>
          items.length > 0
            ? items
                .map(
                  (it, idx) =>
                    `  ${idx + 1}. "${it.title}" — ${it.source} (${it.pubDate || "Terbaru"})`
                )
                .join("\n")
            : `  (${emptyLabel})`;

        const synthesisPrompt = `Tanggal hari ini: ${todayStr}
Wilayah yang dicek: "${locationName}"${coordInfo}

Hasil indeks berita terkini (Google Berita Indonesia):
[Banjir & Cuaca]
${fmtList(rss.banjir, "Tidak ditemukan berita banjir terbaru untuk wilayah ini")}
[Lalu Lintas / Traffic]
${fmtList(rss.traffic, "Tidak ditemukan berita kemacetan/rekayasa terbaru untuk wilayah ini")}
[Kualitas Udara / ISPU]
${fmtList(rss.udara, "Tidak ditemukan berita kualitas udara/polusi terbaru untuk wilayah ini")}

Berdasarkan hasil berita di atas, rangkum secara faktual, seimbang, dan ringkas dalam Bahasa Indonesia menjadi TEPAT 5 poin bernomor berikut (jangan mengarang kejadian di luar sumber di atas):
1. Banjir & Cuaca: (ringkas temuan banjir/genangan/cuaca sekitar ${locationName})
2. Lalu Lintas: (ringkas temuan kemacetan/rekayasa lalu lintas sekitar ${locationName})
3. Kualitas Udara: (ringkas temuan kualitas udara/ISPU/polusi sekitar ${locationName})
4. Sumber & Waktu: (sebutkan sumber media/instansi dan tanggal terbit dari berita di atas)
5. Saran Rute & Mitigasi: (berikan saran praktis gabungan untuk warga dan pengendara di wilayah ${locationName})`;

        const synthesized = await runModelFallback(
          NEWS_MODEL_CHAIN,
          (model, timeoutMs) =>
            ai.interactions.create(
              {
                model,
                input: synthesisPrompt,
                system_instruction:
                  "Anda adalah asisten informasi perkotaan Indonesia (banjir, lalu lintas, kualitas udara) yang faktual, ringkas, dan hanya menyimpulkan berdasarkan data berita yang diberikan.",
                store: false,
              },
              { maxRetries: 0, timeout: timeoutMs }
            )
        );
        modelUsed = synthesized.modelUsed;
        outputText = synthesized.result.output_text?.trim() || "";
      }

      const parsed = parseThreePoints(outputText);
      const payload = {
        location: locationName,
        checkedAt: new Date().toISOString(),
        summary: parsed,
        sources: Array.from(sourcesMap.values()),
      };

      aiNewsCache.set(cacheKey, {
        data: payload,
        expiresAt: Date.now() + 3 * 60 * 1000,
      });

      res.json({
        ok: true,
        ...payload,
        modelUsed,
        cached: false,
      });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Terjadi kesalahan pada layanan AI.";
      const status = (err as { status?: number })?.status;
      const isKeyError =
        status === 403 ||
        message.includes("API_KEY_INVALID") ||
        message.includes("PERMISSION_DENIED") ||
        message.includes("403") ||
        message.includes("400");
      const isQuotaError =
        status === 429 ||
        message.includes("429") ||
        message.includes("RESOURCE_EXHAUSTED") ||
        message.includes("too_many_requests") ||
        message.toLowerCase().includes("quota");

      res.status(isKeyError ? 403 : isQuotaError ? 429 : 500).json({
        ok: false,
        error: isKeyError
          ? "Kunci API Gemini tidak valid atau tidak memiliki izin. Periksa Settings > Secrets."
          : isQuotaError
          ? "Kuota sementara layanan AI / Google Search Grounding sedang penuh (429). Tunggu beberapa saat lalu klik Perbarui, atau gunakan API Key berbayar di Settings > Secrets."
          : "Gagal mengambil ringkasan berita banjir terbaru dari AI. Silakan coba beberapa saat lagi.",
      });
    }
  });

  // Chatbot Bantuan & Informasi Umum menggunakan Gemini Flash Lite (gemini-3.5-flash-lite)
  app.post("/api/chat-help", async (req, res) => {
    const rawMessage =
      typeof req.body?.message === "string" ? req.body.message.trim().slice(0, 1500) : "";

    if (!rawMessage) {
      res.status(400).json({
        ok: false,
        error: "Pertanyaan tidak boleh kosong.",
      });
      return;
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        ok: false,
        error:
          "Kunci API Gemini belum dikonfigurasi di server. Silakan periksa panel Settings > Secrets.",
      });
      return;
    }

    const rawHistory = Array.isArray(req.body?.history) ? req.body.history.slice(-8) : [];
    const context = req.body?.context as
      | {
          locationName?: string;
          inaRiskLabel?: string;
          reportCount?: number;
          radiusKm?: number;
          trafficStatus?: string;
          trafficSpeedKmh?: number;
          ispuValue?: number;
          ispuCategory?: string;
          pm25?: number;
          isDemoMode?: boolean;
        }
      | undefined;

    const contextLines: string[] = [];
    if (context?.locationName && typeof context.locationName === "string") {
      contextLines.push(`Lokasi aktif di peta: ${context.locationName.slice(0, 150)}`);
    }
    if (context?.inaRiskLabel && typeof context.inaRiskLabel === "string") {
      contextLines.push(`Status inaRISK lokasi aktif: ${context.inaRiskLabel.slice(0, 80)}`);
    }
    if (
      typeof context?.trafficStatus === "string" &&
      typeof context?.trafficSpeedKmh === "number"
    ) {
      contextLines.push(
        `Lalu Lintas (TomTom) titik aktif: ${context.trafficStatus.slice(0, 40)} (${context.trafficSpeedKmh} km/jam)`
      );
    }
    if (
      typeof context?.ispuValue === "number" &&
      typeof context?.ispuCategory === "string"
    ) {
      const pmPart =
        typeof context.pm25 === "number" ? `, PM2.5 ${context.pm25.toFixed(1)} µg/m³` : "";
      contextLines.push(
        `Kualitas Udara (ISPU KLH) titik aktif: ${context.ispuValue} (${context.ispuCategory.slice(0, 40)}${pmPart})`
      );
    }
    if (typeof context?.reportCount === "number" && typeof context?.radiusKm === "number") {
      contextLines.push(
        `Laporan aktif PetaBencana terdekat: ${context.reportCount} laporan dalam radius ${context.radiusKm} km`
      );
    }
    if (typeof context?.isDemoMode === "boolean") {
      contextLines.push(`Mode Demo saat ini: ${context.isDemoMode ? "Aktif (Simulasi)" : "Nonaktif (Data Live)"}`);
    }

    const systemInstruction = `Anda adalah Asisten Bantuan resmi untuk aplikasi web "CekBanjir ID" (dikembangkan oleh Pusat Riset Teknologi Transportasi, BRIN untuk pemantauan terpadu banjir, lalu lintas, dan kualitas udara di Indonesia).

Informasi Pembuat / PIC (Person in Charge) Web ini (jangan ditampilkan kecuali pengguna bertanya):
- Pembuat & PIC resmi aplikasi CekBanjir ID adalah Fitra Hidiyanto, pegawai Pusat Riset Teknologi Transportasi — BRIN (Badan Riset dan Inovasi Nasional).
- Jika pengguna bertanya siapa pembuat, developer, pengembang, penanggung jawab, atau PIC web ini, sebutkan dengan jelas: Fitra Hidiyanto (Pegawai Pusat Riset Teknologi Transportasi, BRIN).

Pengetahuan lengkap tentang web CekBanjir ID:
1. Pencarian Lokasi: Menggunakan Nominatim OpenStreetMap (khusus Indonesia), tombol "Gunakan Lokasi Saya" (GPS), pin hijau/merah yang bisa digeser manual di peta, tombol "Pilih Titik Peta", contoh lokasi cepat, dan riwayat pencarian terakhir di localStorage.
2. Tiga Pilar Informasi Real-Time:
   - Banjir (inaRISK BNPB & PetaBencana.id): Risiko historis jangka panjang (Aman/NoData, Rendah 0.01-0.33, Sedang 0.34-0.66, Tinggi >0.66) + laporan genangan aktif 72 jam dalam radius 2/5/10 km.
   - Lalu Lintas / Traffic (TomTom): Layer peta lalu lintas real-time (Hijau = Lancar, Kuning = Padat, Merah = Macet) + status & kecepatan (km/jam) di titik lokasi.
   - Kualitas Udara & ISPU (OpenWeatherMap / KLH): Nilai PM2.5 dikonversi ke ISPU Indonesia (0-15.5 Baik/Hijau, 15.6-55.4 Sedang/Biru, 55.5-150.4 Tidak Sehat/Kuning, 150.5-250.4 Sangat Tidak Sehat/Merah, >250.4 Berbahaya/Hitam).
3. Info Harian AI: Ringkasan berita harian terpadu untuk Banjir & Cuaca, Lalu Lintas (Traffic), dan Kualitas Udara (ISPU) di wilayah sekitar titik lokasi.
4. Peta Interaktif (Leaflet.js): Overlay inaRISK dengan slider transparansi (default 35%), layer Traffic TomTom independen, pengalih basemap (Peta Jalan vs Satelit), serta panel samping & panel kontrol yang bisa di-minimize/expand.
5. Mode Demo: Simulasi data realistis untuk uji coba UI atau presentasi.

Konteks sesi pengguna saat ini:
${contextLines.length > 0 ? contextLines.join("\n") : "Belum ada konteks tambahan."}

Aturan menjawab:
- Jawab dalam Bahasa Indonesia yang ramah, jelas, akurat, dan ringkas layaknya customer service profesional.
- Gunakan teks biasa (plain text). JANGAN gunakan tanda bintang (*, **, ***), pagar (#), backtick, atau format Markdown lainnya. Jika perlu membuat poin daftar, gunakan penomoran (1., 2., ...) atau tanda hubung (-).
- Anda juga boleh menjawab pertanyaan umum di luar aplikasi (seperti keselamatan transportasi saat banjir/macet, kualitas udara, drainase, cuaca, atau topik pengetahuan umum lainnya) secara informatif.
- Jangan mengarang angka atau status lapangan yang tidak ada di konteks.`;

    const turnSteps: Array<
      | { type: "user_input"; content: Array<{ type: "text"; text: string }> }
      | { type: "model_output"; content: Array<{ type: "text"; text: string }> }
    > = [];

    for (const item of rawHistory) {
      if (
        item &&
        typeof item.text === "string" &&
        item.text.trim() &&
        (item.role === "user" || item.role === "assistant")
      ) {
        turnSteps.push({
          type: item.role === "user" ? "user_input" : "model_output",
          content: [{ type: "text", text: item.text.trim().slice(0, 1500) }],
        });
      }
    }

    turnSteps.push({
      type: "user_input",
      content: [{ type: "text", text: rawMessage }],
    });

    try {
      const { result: interaction, modelUsed } = await runModelFallback(
        CHAT_MODEL_CHAIN,
        (model, timeoutMs) =>
          ai.interactions.create(
            {
              model,
              input: turnSteps,
              system_instruction: systemInstruction,
              store: false,
            },
            { maxRetries: 0, timeout: timeoutMs }
          )
      );

      const rawReply = interaction.output_text?.trim();
      if (!rawReply) {
        res.status(500).json({
          ok: false,
          error: "Asisten tidak mengembalikan jawaban. Silakan coba ulangi pertanyaan.",
        });
        return;
      }

      const reply = rawReply
        .replace(/\r\n/g, "\n")
        .replace(/^[ \t]*\*{1,3}[ \t]+/gm, "- ")
        .replace(/^[ \t]*#{1,6}[ \t]+/gm, "")
        .replace(/\*{1,3}/g, "")
        .replace(/`+/g, "")
        .replace(/\n{3,}/g, "\n\n")
        .trim();

      res.json({ ok: true, reply, modelUsed });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Terjadi kesalahan pada layanan AI.";
      const status = (err as { status?: number })?.status;
      const isKeyError =
        status === 403 ||
        message.includes("API_KEY_INVALID") ||
        message.includes("PERMISSION_DENIED") ||
        message.includes("403") ||
        message.includes("400");
      const isQuotaError =
        status === 429 ||
        message.includes("429") ||
        message.includes("RESOURCE_EXHAUSTED") ||
        message.includes("too_many_requests") ||
        message.toLowerCase().includes("quota");

      res.status(isKeyError ? 403 : isQuotaError ? 429 : 500).json({
        ok: false,
        error: isKeyError
          ? "Kunci API Gemini tidak valid atau tidak memiliki izin. Periksa Settings > Secrets."
          : isQuotaError
          ? "Kuota permintaan asisten AI sementara penuh (429). Silakan tunggu beberapa detik lalu coba lagi."
          : "Gagal memproses pertanyaan di asisten AI. Silakan coba beberapa saat lagi.",
      });
    }
  });

  // Vite middleware in development, static dist in production
  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, "dist");
    app.use(express.static(distPath));
    app.get("/{*splat}", (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`CekBanjir ID server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
