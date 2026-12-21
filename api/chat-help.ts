import { GoogleGenAI } from "@google/genai";
import { requireAuth, type AuthHeaders } from "./_lib/auth.js";

interface ApiRequest {
  method?: string;
  headers?: AuthHeaders;
  body?: {
    message?: unknown;
    history?: unknown;
    context?: {
      locationName?: unknown;
      inaRiskLabel?: unknown;
      reportCount?: unknown;
      radiusKm?: unknown;
      trafficStatus?: unknown;
      trafficSpeedKmh?: unknown;
      ispuValue?: unknown;
      ispuCategory?: unknown;
      pm25?: unknown;
      isDemoMode?: unknown;
    };
  };
}

interface ApiResponse {
  status: (code: number) => ApiResponse;
  json: (body: unknown) => void;
}

const MODEL_TIMEOUT_MS: Record<string, number> = {
  "gemini-3.5-flash-lite": 8000,
  "gemini-3.1-flash-lite": 8000,
};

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

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (!requireAuth(req, res)) return;
  if (req.method !== "POST") {
    res.status(405).json({ ok: false, error: "Method not allowed" });
    return;
  }

  const rawMessage =
    typeof req.body?.message === "string" ? req.body.message.trim().slice(0, 1500) : "";

  if (!rawMessage) {
    res.status(400).json({ ok: false, error: "Pertanyaan tidak boleh kosong." });
    return;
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

  const rawHistory = Array.isArray(req.body?.history)
    ? req.body.history.slice(-8)
    : [];
  const context = req.body?.context;

  const contextLines: string[] = [];
  if (typeof context?.locationName === "string" && context.locationName) {
    contextLines.push(`Lokasi aktif di peta: ${context.locationName.slice(0, 150)}`);
  }
  if (typeof context?.inaRiskLabel === "string" && context.inaRiskLabel) {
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
    contextLines.push(
      `Mode Demo saat ini: ${context.isDemoMode ? "Aktif (Simulasi)" : "Nonaktif (Data Live)"}`
    );
  }

  const systemInstruction = `Anda adalah Asisten Bantuan resmi untuk aplikasi web "CekBanjir ID" (dikembangkan oleh Pusat Riset Teknologi Transportasi, BRIN untuk pemantauan terpadu banjir, lalu lintas, dan kualitas udara di Indonesia).

Informasi Pembuat / PIC (Person in Charge) Web ini (jangan ditampilkan kecuali pengguna bertanya):
- Pembuat & PIC resmi aplikasi CekBanjir ID adalah Fitra Hidiyanto, pegawai Pusat Riset Teknologi Transportasi — BRIN (Badan Riset dan Inovasi Nasional).
- Jika pengguna bertanya siapa pembuat, developer, pengembang, penanggung jawab, atau PIC web ini, sebutkan dengan jelas: Fitra Hidiyanto (Pegawai Pusat Riset Teknologi Transportasi, BRIN).

Pengetahuan lengkap tentang web CekBanjir ID:
1. Pencarian Lokasi: Nominatim OpenStreetMap (khusus Indonesia), tombol GPS, pin yang dapat digeser manual di peta, tombol "Pilih Titik Peta", contoh lokasi cepat, dan riwayat pencarian lokal.
2. Tiga Pilar Informasi Real-Time:
   - Banjir (inaRISK BNPB & PetaBencana.id): Risiko historis + laporan genangan aktif 72 jam (radius 2/5/10 km).
   - Lalu Lintas / Traffic (TomTom): Layer jalan real-time (Hijau = Lancar, Kuning = Padat, Merah = Macet) + status & kecepatan (km/jam) di titik lokasi.
   - Kualitas Udara & ISPU (OpenWeatherMap / KLH): Konversi PM2.5 ke ISPU Indonesia (Baik, Sedang, Tidak Sehat, Sangat Tidak Sehat, Berbahaya).
3. Info Harian AI: Ringkasan berita harian terpadu untuk Banjir & Cuaca, Lalu Lintas, dan Kualitas Udara di sekitar lokasi aktif.
4. Peta Interaktif (Leaflet.js): Overlay inaRISK (default 35%), layer Traffic TomTom independen, basemap Jalan/Satelit, panel yang dapat di-minimize/expand.

Konteks sesi pengguna saat ini:
${contextLines.length > 0 ? contextLines.join("\n") : "Belum ada konteks tambahan."}

Aturan menjawab:
- Jawab dalam Bahasa Indonesia yang ramah, jelas, akurat, dan ringkas layaknya customer service profesional.
- Gunakan teks biasa (plain text). JANGAN gunakan tanda bintang (*, **, ***), pagar (#), backtick, atau format Markdown lainnya. Jika perlu membuat poin daftar, gunakan penomoran (1., 2., ...) atau tanda hubung (-).
- Anda juga boleh menjawab pertanyaan umum di luar aplikasi secara informatif.`;

  const turnSteps: Array<
    | { type: "user_input"; content: Array<{ type: "text"; text: string }> }
    | { type: "model_output"; content: Array<{ type: "text"; text: string }> }
  > = [];

  for (const item of rawHistory) {
    if (
      item &&
      typeof item === "object" &&
      "text" in item &&
      "role" in item &&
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
    let reply = "";
    let modelUsed: string = CHAT_MODEL_CHAIN[0];
    let lastError: unknown = null;

    for (const model of CHAT_MODEL_CHAIN) {
      const timeoutMs = MODEL_TIMEOUT_MS[model] ?? 6000;
      try {
        const interaction = await ai.interactions.create(
          {
            model,
            input: turnSteps,
            system_instruction: systemInstruction,
            store: false,
          },
          { maxRetries: 0, timeout: timeoutMs }
        );
        const text = interaction.output_text?.trim();
        if (!text) {
          lastError = new Error(`Model ${model} returned empty output.`);
          continue;
        }
        reply = text;
        modelUsed = model;
        break;
      } catch (err) {
        lastError = err;
        if (isInvalidApiKeyError(err)) {
          throw err;
        }
      }
    }

    if (!reply) {
      throw lastError ?? new Error("Semua model Gemini mengalami error.");
    }

    const cleanReply = reply
      .replace(/\r\n/g, "\n")
      .replace(/^[ \t]*\*{1,3}[ \t]+/gm, "- ")
      .replace(/^[ \t]*#{1,6}[ \t]+/gm, "")
      .replace(/\*{1,3}/g, "")
      .replace(/`+/g, "")
      .replace(/\n{3,}/g, "\n\n")
      .trim();

    res.status(200).json({ ok: true, reply: cleanReply, modelUsed });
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
        ? "Kuota permintaan asisten AI sementara penuh (429). Silakan tunggu beberapa detik lalu coba lagi."
        : "Gagal memproses pertanyaan di asisten AI.",
    });
  }
}
