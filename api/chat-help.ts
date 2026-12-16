import { GoogleGenAI } from "@google/genai";

interface ApiRequest {
  method?: string;
  body?: {
    message?: unknown;
    history?: unknown;
    context?: {
      locationName?: unknown;
      inaRiskLabel?: unknown;
      reportCount?: unknown;
      radiusKm?: unknown;
      isDemoMode?: unknown;
    };
  };
}

interface ApiResponse {
  status: (code: number) => ApiResponse;
  json: (body: unknown) => void;
}

const MODEL_TIMEOUT_MS: Record<string, number> = {
  "gemini-3.5-flash-lite": 7500,
  "gemini-4-hydrogen": 7500,
  "gemini-3.8-flash": 4500,
  "gemini-3.6-flash": 4500,
};

const CHAT_MODEL_CHAIN = [
  "gemini-3.5-flash-lite",
  "gemini-4-hydrogen",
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

  const systemInstruction = `Anda adalah Asisten Bantuan resmi untuk aplikasi web "CekBanjir ID" (dikembangkan untuk pemantauan kerawanan & genangan banjir di Indonesia).

Informasi Pembuat / PIC (Person in Charge) Web ini:
- Pembuat & PIC resmi aplikasi CekBanjir ID adalah **Fitra Hidiyanto**, pegawai **Pusat Riset Teknologi Transportasi — BRIN (Badan Riset dan Inovasi Nasional)**.
- Jika pengguna bertanya siapa pembuat, developer, pengembang, penanggung jawab, atau PIC web ini, sebutkan dengan jelas: **Fitra Hidiyanto (Pegawai Pusat Riset Teknologi Transportasi, BRIN)**.

Pengetahuan lengkap tentang web CekBanjir ID:
1. Pencarian Lokasi: Menggunakan Nominatim OpenStreetMap (khusus Indonesia), tombol "Gunakan Lokasi Saya" (GPS), 4 contoh cepat, dan 5 riwayat pencarian terakhir di localStorage.
2. Sumber Data Banjir:
   - inaRISK BNPB: Kajian risiko/bahaya banjir historis jangka panjang. Tersedia tombol "Konek Server" untuk memaksa koneksi ulang ke semua endpoint BNPB sekaligus (melewati cache) serta fallback langsung dari browser, dan tombol "Unduh JSON" untuk mengunduh data titik tersebut.
   - PetaBencana.id: Laporan genangan aktif real-time 72 jam terakhir dengan radius 2 km, 5 km, atau 10 km.
   - Info & Berita Banjir Hari Ini (AI): Ringkasan berita harian terkini yang otomatis dimuat untuk lokasi yang dicek menggunakan pencarian web terverifikasi.
3. Peta Interaktif (Leaflet.js): Overlay peta inaRISK BNPB dengan slider transparansi 0-100%, pengalih basemap, dan panel kiri yang dapat di-minimize.
4. Informasi Darurat & Keselamatan: BNPB (117), BASARNAS (115), Layanan Darurat (112), PLN (123), Ambulans (119), Polri (110).

Konteks sesi pengguna saat ini:
${contextLines.length > 0 ? contextLines.join("\n") : "Belum ada konteks tambahan."}

Aturan menjawab:
- Jawab dalam Bahasa Indonesia yang ramah, jelas, akurat, dan ringkas.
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
            ...(model === "gemini-4-hydrogen"
              ? { generation_config: { thinking_level: "low" } }
              : {}),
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

    res.status(200).json({ ok: true, reply, modelUsed });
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
