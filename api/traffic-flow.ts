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

const trafficFlowCache = new Map<
  string,
  {
    currentSpeed: number;
    freeFlowSpeed: number;
    currentTravelTime: number | null;
    freeFlowTravelTime: number | null;
    confidence: number | null;
    roadClosure: boolean;
    updatedAt: string;
    expiresAt: number;
  }
>();

function readParam(val: string | string[] | undefined): string {
  return (Array.isArray(val) ? val[0] : val) ?? "";
}

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (!requireAuth(req, res)) return;
  const lat = Number(readParam(req.query.lat));
  const lon = Number(readParam(req.query.lon));

  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lon) ||
    lat < -90 ||
    lat > 90 ||
    lon < -180 ||
    lon > 180
  ) {
    res.status(400).json({ ok: false, error: "Koordinat tidak valid." });
    return;
  }

  const apiKey = process.env.TOMTOM_API_KEY?.trim();
  if (!apiKey) {
    res.status(200).json({
      ok: false,
      unavailable: true,
      error:
        "Kunci TOMTOM_API_KEY belum dikonfigurasi di server. Tambahkan di Settings > Secrets atau Vercel Environment Variables.",
    });
    return;
  }

  const cacheKey = `${lat.toFixed(4)},${lon.toFixed(4)}`;
  const now = Date.now();
  const cached = trafficFlowCache.get(cacheKey);
  if (cached && cached.expiresAt > now) {
    res.setHeader("Cache-Control", "s-maxage=60, stale-while-revalidate=120");
    res.status(200).json({
      ok: true,
      currentSpeed: cached.currentSpeed,
      freeFlowSpeed: cached.freeFlowSpeed,
      currentTravelTime: cached.currentTravelTime,
      freeFlowTravelTime: cached.freeFlowTravelTime,
      confidence: cached.confidence,
      roadClosure: cached.roadClosure,
      updatedAt: cached.updatedAt,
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
        error: "Data lalu lintas titik lokasi sedang tidak dapat diakses.",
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
      ...record,
      expiresAt: now + 60 * 1000,
    });

    res.setHeader("Cache-Control", "s-maxage=60, stale-while-revalidate=120");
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
}
