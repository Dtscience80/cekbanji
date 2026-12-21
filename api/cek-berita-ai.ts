import { GoogleGenAI } from "@google/genai";
import { requireAuth, type AuthHeaders } from "./_lib/auth.js";

interface ApiRequest {
  method?: string;
  headers?: AuthHeaders;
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
  const stripMarkdown = (s: string) =>
    s
      .replace(/\*\*/g, "")
      .replace(/^\s*[-•]\s*/gm, "")
      .trim();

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

async function fetchGoogleNewsRss(query: string, limit = 2): Promise<RssNewsItem[]> {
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

async function fetchIndonesianBalancedNewsRss(locationName: string) {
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

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (!requireAuth(req, res)) return;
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

    const invokeChain = async (
      inputText: string,
      systemInst: string,
      withSearch: boolean
    ) => {
      let lastErr: unknown = null;
      for (const model of NEWS_MODEL_CHAIN) {
        const timeoutMs = MODEL_TIMEOUT_MS[model] ?? 6000;
        try {
          const resModel = await ai.interactions.create(
            {
              model,
              input: inputText,
              system_instruction: systemInst,
              ...(withSearch ? { tools: [{ type: "google_search" as const }] } : {}),
              store: false,
            },
            { maxRetries: 0, timeout: timeoutMs }
          );
          if (!resModel.output_text?.trim()) {
            lastErr = new Error(`Model ${model} returned empty output.`);
            continue;
          }
          return { interaction: resModel, model };
        } catch (err) {
          lastErr = err;
          if (isInvalidApiKeyError(err)) throw err;
        }
      }
      throw lastErr ?? new Error("Semua model Gemini mengalami error.");
    };

    try {
      const grounded = await invokeChain(
        prompt,
        "Anda adalah asisten pemantauan perkotaan Indonesia yang menyeimbangkan informasi banjir/cuaca, lalu lintas (traffic), dan kualitas udara (ISPU). Selalu gunakan pencarian web untuk memeriksa berita terbaru hari ini. Jangan mengarang kejadian jika tidak ditemukan; nyatakan dengan jelas bila tidak ada laporan terbaru.",
        true
      );
      modelUsed = grounded.model;
      outputText = grounded.interaction.output_text?.trim() || "";

      for (const step of grounded.interaction.steps ?? []) {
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
      if (isInvalidApiKeyError(searchErr)) throw searchErr;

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

      const synthesized = await invokeChain(
        synthesisPrompt,
        "Anda adalah asisten informasi perkotaan Indonesia (banjir, lalu lintas, kualitas udara) yang faktual, ringkas, dan hanya menyimpulkan berdasarkan data berita yang diberikan.",
        false
      );
      modelUsed = synthesized.model;
      outputText = synthesized.interaction.output_text?.trim() || "";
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
