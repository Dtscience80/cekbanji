import { requireAuth, type AuthHeaders } from "./_lib/auth.js";

interface ApiRequest {
  headers?: AuthHeaders;
  query: Record<string, string | string[] | undefined>;
}

interface ApiResponse {
  status: (code: number) => ApiResponse;
  json: (body: unknown) => void;
  send: (body: Buffer) => void;
  setHeader: (name: string, value: string) => void;
}

function readIntParam(val: string | string[] | undefined): number {
  const raw = (Array.isArray(val) ? val[0] : val) ?? "";
  if (!/^\d+$/.test(raw)) return Number.NaN;
  return Number.parseInt(raw, 10);
}

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (!requireAuth(req, res)) return;
  const z = readIntParam(req.query.z);
  const x = readIntParam(req.query.x);
  const y = readIntParam(req.query.y);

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

    const buffer = Buffer.from(await response.arrayBuffer());
    res.setHeader("Content-Type", "image/png");
    res.setHeader("Cache-Control", "public, s-maxage=60, stale-while-revalidate=120");
    res.status(200).send(buffer);
  } catch {
    res.status(504).json({
      ok: false,
      error: "Batas waktu permintaan tile TomTom habis.",
    });
  }
}
