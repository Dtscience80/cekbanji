import { requireAuth, type AuthHeaders } from "./_lib/auth.js";

interface ApiRequest {
  headers?: AuthHeaders;
  query: Record<string, string | string[] | undefined>;
}

interface ApiResponse {
  status: (code: number) => ApiResponse;
  json: (body: unknown) => void;
  setHeader: (name: string, value: string) => void;
}

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (!requireAuth(req, res)) return;
  try {
    const response = await fetch(
      "https://data.petabencana.id/reports?timeperiod=259200",
      {
        signal: AbortSignal.timeout(8000),
        headers: {
          Accept: "application/json",
          "User-Agent": "CekBanjirID/1.0",
        },
      }
    );

    if (!response.ok) {
      res.status(200).json({
        ok: false,
        unavailable: true,
        reason: `http_${response.status}`,
        message: "Server PetaBencana.id sedang sibuk atau membatasi akses.",
      });
      return;
    }

    const data = await response.json();
    res.setHeader("Cache-Control", "s-maxage=60, stale-while-revalidate=120");
    res.status(200).json({ ok: true, data, cached: false });
  } catch (err) {
    const isTimeout =
      err instanceof Error &&
      (err.name === "TimeoutError" || err.name === "AbortError");
    res.status(200).json({
      ok: false,
      unavailable: true,
      reason: isTimeout ? "timeout" : "network",
      message: isTimeout
        ? "Permintaan ke server PetaBencana.id melebihi batas waktu 8 detik."
        : "Gagal terhubung ke server PetaBencana.id.",
    });
  }
}
