import { requireAuth, type AuthHeaders } from "./_lib/auth.js";

interface ApiRequest {
  headers?: AuthHeaders;
  query: Record<string, string | string[] | undefined>;
}

interface ApiResponse {
  status: (code: number) => ApiResponse;
  json: (body: unknown) => void;
}

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (!requireAuth(req, res)) return;
  const rawQ = Array.isArray(req.query.q) ? req.query.q[0] : req.query.q;
  const q = typeof rawQ === "string" ? rawQ.trim() : "";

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
      signal: AbortSignal.timeout(8000),
      headers: {
        Accept: "application/json",
        "User-Agent": "CekBanjirID/1.0 (Pusat Riset Teknologi Transportasi BRIN)",
      },
    });
    if (!response.ok) {
      res.status(502).json({ ok: false, error: "Gagal mengakses layanan Nominatim." });
      return;
    }
    const results = await response.json();
    res.status(200).json({ ok: true, results });
  } catch {
    res.status(504).json({ ok: false, error: "Timeout saat mencari alamat." });
  }
}
