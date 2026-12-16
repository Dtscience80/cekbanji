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

async function startServer() {
  const app = express();
  app.use(express.json({ limit: "64kb" }));

  // Proxy inaRISK BNPB Identify API with fast fallback & 24-hour grid caching (~110m)
  app.get("/api/inarisk", async (req, res) => {
    const lat = Number(req.query.lat);
    const lon = Number(req.query.lon);

    if (!isValidCoordinate(lat, lon)) {
      res.status(400).json({ ok: false, error: "Koordinat tidak valid." });
      return;
    }

    const cacheKey = `${lat.toFixed(3)},${lon.toFixed(3)}`;
    const now = Date.now();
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

    const geometry = JSON.stringify({
      x: lon,
      y: lat,
      spatialReference: { wkid: 4326 },
    });

    const queryInaRiskService = async (
      serviceName: string,
      timeoutMs: number
    ): Promise<{ ok: true; value: string | number | null } | { ok: false; reason: string }> => {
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
        return { ok: true, value: data.value ?? null };
      } catch (err) {
        const isTimeout =
          err instanceof Error &&
          (err.name === "TimeoutError" || err.name === "AbortError");
        return { ok: false, reason: isTimeout ? "timeout" : "network" };
      }
    };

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
          ? "Server inaRISK BNPB melebihi batas waktu tunggu. Gunakan Layer Overlay Visual inaRISK pada peta atau Cek Berita AI."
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

  // Gemini AI + Google Search Grounding for live flood news check
  app.post("/api/cek-berita-ai", async (req, res) => {
    const locationName =
      typeof req.body?.locationName === "string"
        ? req.body.locationName.trim().slice(0, 200)
        : "";
    const lat = Number(req.body?.lat);
    const lon = Number(req.body?.lon);

    if (!locationName) {
      res.status(400).json({
        ok: false,
        error: "Nama wilayah atau alamat wajib diisi sebelum mengecek berita AI.",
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
      const interaction = await ai.interactions.create({
        model: "gemini-4-hydrogen",
        input: prompt,
        system_instruction:
          "Anda adalah asisten informasi kebencanaan banjir Indonesia yang akurat dan ringkas. Selalu gunakan pencarian web untuk memeriksa berita terbaru hari ini. Jangan mengarang peristiwa banjir jika tidak ditemukan di berita terbaru; nyatakan dengan jelas jika tidak ada laporan banjir terbaru hari ini.",
        tools: [{ type: "google_search" }],
        store: false,
      });

      const outputText = interaction.output_text?.trim() || "";
      const sourcesMap = new Map<string, { url: string; title: string }>();

      for (const step of interaction.steps ?? []) {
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

      const parsed = parseThreePoints(outputText);

      res.json({
        ok: true,
        location: locationName,
        checkedAt: new Date().toISOString(),
        summary: parsed,
        sources: Array.from(sourcesMap.values()),
      });
    } catch (err) {
      console.error("Gemini API error:", err);
      const message =
        err instanceof Error ? err.message : "Terjadi kesalahan pada layanan AI.";
      const isKeyError =
        message.includes("API_KEY_INVALID") ||
        message.includes("PERMISSION_DENIED") ||
        message.includes("403") ||
        message.includes("400");

      res.status(isKeyError ? 403 : 500).json({
        ok: false,
        error: isKeyError
          ? "Kunci API Gemini tidak valid atau tidak memiliki izin. Periksa Settings > Secrets."
          : "Gagal mengambil ringkasan berita banjir terbaru dari AI. Silakan coba beberapa saat lagi.",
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
