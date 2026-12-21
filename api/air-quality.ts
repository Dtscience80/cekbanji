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

const airQualityCache = new Map<
  string,
  {
    pm2_5: number;
    pm10: number | null;
    owmAqi: number | null;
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

  const apiKey = process.env.OPENWEATHERMAP_API_KEY?.trim();
  if (!apiKey) {
    res.status(200).json({
      ok: false,
      unavailable: true,
      error:
        "Kunci OPENWEATHERMAP_API_KEY belum dikonfigurasi di server. Tambahkan di Settings > Secrets atau Vercel Environment Variables.",
    });
    return;
  }

  const cacheKey = `${lat.toFixed(2)},${lon.toFixed(2)}`;
  const now = Date.now();
  const cached = airQualityCache.get(cacheKey);
  if (cached && cached.expiresAt > now) {
    res.setHeader("Cache-Control", "s-maxage=300, stale-while-revalidate=600");
    res.status(200).json({
      ok: true,
      pm2_5: cached.pm2_5,
      pm10: cached.pm10,
      owmAqi: cached.owmAqi,
      updatedAt: cached.updatedAt,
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
        error: "Gagal mengakses layanan kualitas udara OpenWeatherMap.",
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
        error: "Data PM2.5 tidak tersedia untuk titik koordinat ini.",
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

    airQualityCache.set(cacheKey, {
      ...record,
      expiresAt: now + 5 * 60 * 1000,
    });

    res.setHeader("Cache-Control", "s-maxage=300, stale-while-revalidate=600");
    res.status(200).json({
      ok: true,
      ...record,
      cached: false,
    });
  } catch {
    res.status(200).json({
      ok: false,
      unavailable: true,
      error: "Koneksi ke layanan OpenWeatherMap melebihi batas waktu.",
    });
  }
}
