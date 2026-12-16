import { GoogleGenAI } from "@google/genai";

interface ApiRequest {
  method?: string;
  body?: {
    locationName?: unknown;
    lat?: unknown;
    lon?: unknown;
    force?: unknown;
  };
}

interface ApiResponse {
  status: (code: number) => ApiResponse;
  json: (body: unknown) => void;
}

const aiNewsCache = new Map<
  string,
  {
    expiresAt: number;
    payload: {
      location: string;
      checkedAt: string;
      summary: ReturnType<typeof parseThreePoints>;
      sources: Array<{ url: string; title: string }>;
    };
  }
>();

function isSafeHttpUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

function parseThreePoints(text: string) {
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
  "gemini-4-hydrogen": 8500,
  "gemini-3.5-flash-lite": 7500,
  "gemini-3.8-flash": 4500,
  "gemini-3.6-flash": 4500,
};

const NEWS_MODEL_CHAIN = [
  "gemini-4-hydrogen",
  "gemini-3.5-flash-lite",
  "gemini-3.8-flash",
  "gemini-3.6-flash",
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

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (req.method !== "POST") {
    res.status(405).json({ ok: false, error: "Method not allowed" });
    return;
  }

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
      res.status(200).json({
        ok: true,
        ...cached.payload,
        cached: true,
      });
      return;
    }
  }

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === "MY_GEMINI_API_KEY") {
    res.status(503).json({
      ok: false,
      error:
        "Kunci API Gemini (GEMINI_API_KEY) belum dikonfigurasi di Environment Variables Vercel.",
    });
    return;
  }

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { "User-Agent": "aistudio-build" } },
  });

  const todayStr = new Intl.DateTimeFormat("id-ID", {
    dateStyle: "full",
    timeZone: "Asia/Jakarta",
  }).format(new Date());

  const validCoords =
    Number.isFinite(lat) &&
    Number.isFinite(lon) &&
    lat >= -90 &&
    lat <= 90 &&
    lon >= -180 &&
    lon <= 180;

  const coordInfo = validCoords
    ? ` (koordinat ${lat.toFixed(4)}, ${lon.toFixed(4)})`
    : "";

  const prompt = `Cari laporan berita terkini, info BPBD, atau laporan warga hari ini (${todayStr}) mengenai banjir, genangan air, luapan sungai, atau cuaca ekstrem di wilayah: "${locationName}"${coordInfo}, Indonesia.

Berikan ringkasan dalam Bahasa Indonesia yang faktual, ringkas, dan tepat dalam TEPAT 3 poin bernomor berikut:
1. Status Terkini: (jelaskan apakah ada laporan banjir/genangan hari ini atau kondisi terpantau aman/normal berdasarkan berita terbaru)
2. Sumber & Waktu: (sebutkan sumber berita/instansi dan tanggal/waktu laporan terbaru yang ditemukan)
3. Saran Rute & Mitigasi: (berikan saran praktis untuk warga/pengendara di area tersebut)`;

  try {
    let interaction: Awaited<ReturnType<typeof ai.interactions.create>> | null = null;
    let modelUsed: string = NEWS_MODEL_CHAIN[0];
    let lastError: unknown = null;

    for (const model of NEWS_MODEL_CHAIN) {
      const timeoutMs = MODEL_TIMEOUT_MS[model] ?? 6000;
      try {
        const resModel = await ai.interactions.create(
          {
            model,
            input: prompt,
            system_instruction:
              "Anda adalah asisten informasi kebencanaan banjir Indonesia yang akurat dan ringkas. Selalu gunakan pencarian web untuk memeriksa berita terbaru hari ini. Jangan mengarang peristiwa banjir jika tidak ditemukan di berita terbaru; nyatakan dengan jelas jika tidak ada laporan banjir terbaru hari ini.",
            ...(model === "gemini-4-hydrogen"
              ? { generation_config: { thinking_level: "low" } }
              : {}),
            tools: [{ type: "google_search" }],
            store: false,
          },
          { maxRetries: 0, timeout: timeoutMs }
        );
        if (!resModel.output_text?.trim()) {
          lastError = new Error(`Model ${model} returned empty output.`);
          continue;
        }
        interaction = resModel;
        modelUsed = model;
        break;
      } catch (err) {
        lastError = err;
        if (isInvalidApiKeyError(err)) {
          throw err;
        }
      }
    }

    if (!interaction) {
      throw lastError ?? new Error("Semua model Gemini mengalami error.");
    }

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

    const payload = {
      location: locationName,
      checkedAt: new Date().toISOString(),
      summary: parseThreePoints(outputText),
      sources: Array.from(sourcesMap.values()),
    };

    aiNewsCache.set(cacheKey, {
      expiresAt: Date.now() + 3 * 60 * 1000,
      payload,
    });

    res.status(200).json({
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
        ? "Kunci API Gemini tidak valid atau tidak memiliki izin."
        : isQuotaError
        ? "Kuota sementara layanan AI / Google Search Grounding sedang penuh (429). Tunggu beberapa saat lalu klik Perbarui."
        : "Gagal mengambil ringkasan berita banjir terbaru dari AI.",
    });
  }
}
