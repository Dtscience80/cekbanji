import "dotenv/config";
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
  statusTerkini: string;
  sumberWaktu: string;
  saranMitigasi: string;
  rawText: string;
}

function parseThreePoints(text: string): ParsedAiSummary {
  const clean = text.trim();
  const statusMatch = clean.match(
    /(?:^|\n)\s*(?:1\.|\*\*1\.|\*|-)?\s*\*?\*?Status Terkini\*?\*?\s*[:\-–]\s*([\s\S]*?)(?=(?:\n\s*(?:2\.|\*\*2\.|\*|-)?\s*\*?\*?Sumber|$))/i
  );
  const sumberMatch = clean.match(
    /(?:^|\n)\s*(?:2\.|\*\*2\.|\*|-)?\s*\*?\*?Sumber\s*(?:&|\/|dan)?\s*Waktu\*?\*?\s*[:\-–]\s*([\s\S]*?)(?=(?:\n\s*(?:3\.|\*\*3\.|\*|-)?\s*\*?\*?Saran|$))/i
  );
  const saranMatch = clean.match(
    /(?:^|\n)\s*(?:3\.|\*\*3\.|\*|-)?\s*\*?\*?Saran\s*(?:Rute)?\s*(?:&|\/|dan)?\s*Mitigasi\*?\*?\s*[:\-–]\s*([\s\S]*)$/i
  );

  const stripMarkdown = (s: string) =>
    s
      .replace(/\*\*/g, "")
      .replace(/^\s*[-•]\s*/gm, "")
      .trim();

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

function buildNewsSearchQueries(locationName: string): string[] {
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

  const queries: string[] = [];
  if (parts.length >= 2) {
    const areaPart = parts.slice(-3, -1).join(" ") || parts.slice(0, 2).join(" ");
    if (areaPart) queries.push(`banjir ${areaPart}`);
  }
  const primaryRegion = parts.length >= 2 ? parts[parts.length - 2] : parts[0];
  if (primaryRegion) {
    queries.push(`banjir ${primaryRegion}`);
  }
  if (parts[0] && parts[0] !== primaryRegion) {
    queries.push(`banjir ${parts[0]}`);
  }
  return Array.from(new Set(queries)).slice(0, 2);
}

async function fetchGoogleNewsRss(query: string): Promise<RssNewsItem[]> {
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
    if (items.length >= 5) break;
  }
  return items;
}

async function fetchIndonesianFloodNewsRss(locationName: string): Promise<RssNewsItem[]> {
  const queries = buildNewsSearchQueries(locationName);
  for (const q of queries) {
    try {
      const items = await fetchGoogleNewsRss(q);
      if (items.length > 0) return items;
    } catch {
      // Coba query wilayah yang lebih luas
    }
  }
  return [];
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: "64kb" }));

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

    const prompt = `Cari laporan berita terkini, info BPBD, atau laporan warga hari ini (${todayStr}) mengenai banjir, genangan air, luapan sungai, atau cuaca ekstrem di wilayah: "${locationName}"${coordInfo}, Indonesia.

Berikan ringkasan dalam Bahasa Indonesia yang faktual, ringkas, dan tepat dalam TEPAT 3 poin bernomor berikut:
1. Status Terkini: (jelaskan apakah ada laporan banjir/genangan hari ini atau kondisi terpantau aman/normal berdasarkan berita terbaru)
2. Sumber & Waktu: (sebutkan sumber berita/instansi dan tanggal/waktu laporan terbaru yang ditemukan)
3. Saran Rute & Mitigasi: (berikan saran praktis untuk warga/pengendara di area tersebut)`;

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
                  "Anda adalah asisten informasi kebencanaan banjir Indonesia yang akurat dan ringkas. Selalu gunakan pencarian web untuk memeriksa berita terbaru hari ini. Jangan mengarang peristiwa banjir jika tidak ditemukan di berita terbaru; nyatakan dengan jelas jika tidak ada laporan banjir terbaru hari ini.",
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
        // Fallback ke Google News Indonesia RSS langsung + rangkuman Gemini Flash Lite
        const rssItems = await fetchIndonesianFloodNewsRss(locationName);
        for (const item of rssItems) {
          if (!sourcesMap.has(item.url)) {
            sourcesMap.set(item.url, {
              url: item.url,
              title: `${item.title} (${item.source})`,
            });
          }
        }

        const rssContext =
          rssItems.length > 0
            ? rssItems
                .map(
                  (it, idx) =>
                    `${idx + 1}. "${it.title}" — ${it.source} (${it.pubDate || "Terbaru"})`
                )
                .join("\n")
            : "Tidak ditemukan berita banjir terbaru di indeks Google Berita Indonesia untuk wilayah tersebut.";

        const synthesisPrompt = `Tanggal hari ini: ${todayStr}
Wilayah yang dicek: "${locationName}"${coordInfo}

Hasil indeks berita terkini (Google Berita Indonesia):
${rssContext}

Berdasarkan hasil berita di atas, rangkum dalam Bahasa Indonesia yang faktual dan ringkas menjadi TEPAT 3 poin bernomor berikut (jangan mengarang kejadian di luar sumber di atas):
1. Status Terkini: (ringkas apakah berita di atas melaporkan banjir/genangan terbaru di sekitar ${locationName} atau hanya informasi kewaspadaan/normal)
2. Sumber & Waktu: (sebutkan sumber media/instansi dan tanggal terbit dari berita di atas)
3. Saran Rute & Mitigasi: (berikan saran praktis untuk warga dan pengendara di wilayah ${locationName})`;

        const synthesized = await runModelFallback(
          NEWS_MODEL_CHAIN,
          (model, timeoutMs) =>
            ai.interactions.create(
              {
                model,
                input: synthesisPrompt,
                system_instruction:
                  "Anda adalah asisten informasi kebencanaan banjir Indonesia yang faktual, ringkas, dan hanya menyimpulkan berdasarkan data berita yang diberikan.",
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
    if (typeof context?.reportCount === "number" && typeof context?.radiusKm === "number") {
      contextLines.push(
        `Laporan aktif PetaBencana terdekat: ${context.reportCount} laporan dalam radius ${context.radiusKm} km`
      );
    }
    if (typeof context?.isDemoMode === "boolean") {
      contextLines.push(`Mode Demo saat ini: ${context.isDemoMode ? "Aktif (Simulasi)" : "Nonaktif (Data Live)"}`);
    }

    const systemInstruction = `Anda adalah Asisten Bantuan resmi untuk aplikasi web "CekBanjir ID" (dikembangkan untuk pemantauan kerawanan & genangan banjir di Indonesia).

Informasi Pembuat / PIC (Person in Charge) Web ini:
- Pembuat & PIC resmi aplikasi CekBanjir ID adalah **Fitra Hidiyanto**, pegawai **Pusat Riset Teknologi Transportasi — BRIN (Badan Riset dan Inovasi Nasional)**.
- Jika pengguna bertanya siapa pembuat, developer, pengembang, penanggung jawab, atau PIC web ini, sebutkan dengan jelas: **Fitra Hidiyanto (Pegawai Pusat Riset Teknologi Transportasi, BRIN)**.

Pengetahuan lengkap tentang web CekBanjir ID:
1. Pencarian Lokasi: Menggunakan Nominatim OpenStreetMap (khusus Indonesia), tombol "Gunakan Lokasi Saya" (GPS), 4 contoh cepat (Jl. Dayeuhkolot Bandung, Baleendah Kab. Bandung, Kemang Jakarta Selatan, Bekasi Utara), dan 5 riwayat pencarian terakhir di localStorage.
2. Sumber Data Banjir:
   - inaRISK BNPB: Kajian risiko/bahaya banjir historis jangka panjang (Aman/NoData, Rendah 0.01-0.33, Sedang 0.34-0.66, Tinggi >0.66). Tersedia tombol "Konek Server" untuk memaksa koneksi ulang ke semua endpoint BNPB sekaligus (melewati cache) serta fallback langsung dari browser, dan tombol "Unduh JSON" untuk mengunduh data titik tersebut.
   - PetaBencana.id: Laporan genangan aktif real-time 72 jam terakhir dari warga/instansi, disaring dengan rumus jarak Haversine dalam radius 2 km, 5 km, atau 10 km.
   - Info & Berita Banjir Hari Ini (AI): Ringkasan berita harian terkini yang otomatis dimuat untuk wilayah yang sedang dicek menggunakan pencarian web terverifikasi.
3. Peta Interaktif (Leaflet.js): Mendukung overlay peta risiko inaRISK BNPB dengan slider transparansi 0-100%, tombol muat ulang layer, pengalih basemap (Peta Jalan OSM vs Citra Satelit Esri), penanda laporan aktif, serta panel kiri yang bisa di-minimize/dimunculkan untuk tampilan peta layar penuh.
4. Informasi Darurat & Keselamatan: Kontak darurat BNPB (117), BASARNAS (115), Layanan Darurat (112), PLN (123), Ambulans (119), Polri (110), panduan sebelum/saat/sesudah banjir, serta keselamatan berkendara/transportasi saat genangan.
5. Mode Demo: Simulasi data realistis untuk uji coba UI atau presentasi tanpa bergantung pada kondisi jaringan lapangan.

Konteks sesi pengguna saat ini:
${contextLines.length > 0 ? contextLines.join("\n") : "Belum ada konteks tambahan."}

Aturan menjawab:
- Jawab dalam Bahasa Indonesia yang ramah, jelas, akurat, dan ringkas.
- Anda juga boleh menjawab pertanyaan umum di luar aplikasi (seperti keselamatan transportasi saat banjir, drainase, cuaca, atau topik pengetahuan umum lainnya) secara informatif.
- Jangan mengarang angka atau status banjir lapangan yang tidak ada di konteks.`;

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

      const reply = interaction.output_text?.trim();
      if (!reply) {
        res.status(500).json({
          ok: false,
          error: "Asisten tidak mengembalikan jawaban. Silakan coba ulangi pertanyaan.",
        });
        return;
      }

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
