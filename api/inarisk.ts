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

const inariskCache = new Map<
  string,
  { value: string | number | null; serviceName: string; expiresAt: number }
>();

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (!requireAuth(req, res)) return;
  const lat = Number(Array.isArray(req.query.lat) ? req.query.lat[0] : req.query.lat);
  const lon = Number(Array.isArray(req.query.lon) ? req.query.lon[0] : req.query.lon);
  const forceParam = Array.isArray(req.query.force)
    ? req.query.force[0]
    : req.query.force;
  const force = forceParam === "1" || forceParam === "true";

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

  const cacheKey = `${lat.toFixed(3)},${lon.toFixed(3)}`;
  const now = Date.now();
  if (!force) {
    const cached = inariskCache.get(cacheKey);
    if (cached && cached.expiresAt > now) {
      res.setHeader("Cache-Control", "s-maxage=3600, stale-while-revalidate=86400");
      res.status(200).json({
        ok: true,
        value: cached.value,
        serviceName: cached.serviceName,
        cached: true,
      });
      return;
    }
  }

  const geometry = JSON.stringify({
    x: lon,
    y: lat,
    spatialReference: { wkid: 4326 },
  });

  const queryService = async (serviceName: string, timeoutMs: number) => {
    const targetUrl = new URL(
      `https://gis.bnpb.go.id/server/rest/services/inarisk/${serviceName}/ImageServer/identify`
    );
    targetUrl.searchParams.set("geometry", geometry);
    targetUrl.searchParams.set("geometryType", "esriGeometryPoint");
    targetUrl.searchParams.set("returnGeometry", "false");
    targetUrl.searchParams.set("returnCatalogItems", "false");
    targetUrl.searchParams.set("f", "json");

    const response = await fetch(targetUrl.toString(), {
      signal: AbortSignal.timeout(timeoutMs),
      headers: {
        Accept: "application/json",
        "User-Agent": "Mozilla/5.0 (compatible; CekBanjirID/1.0)",
      },
    });
    if (!response.ok) {
      throw new Error(`HTTP_${response.status}`);
    }
    const data = (await response.json()) as {
      value?: string | number;
      error?: { message?: string };
    };
    if (data.error) {
      throw new Error("ARCGIS_ERROR");
    }
    return {
      value: data.value ?? null,
      serviceName,
    };
  };

  try {
    const services = force
      ? ["layer_risiko_banjir", "layer_bahaya_banjir", "INDEKS_BAHAYA_BANJIR"]
      : ["layer_bahaya_banjir", "INDEKS_BAHAYA_BANJIR", "layer_risiko_banjir"];

    const winner = await Promise.any(
      services.map((svc) => queryService(svc, force ? 8500 : 6500))
    );

    inariskCache.set(cacheKey, {
      value: winner.value,
      serviceName: winner.serviceName,
      expiresAt: Date.now() + 24 * 60 * 60 * 1000,
    });

    res.setHeader("Cache-Control", "s-maxage=3600, stale-while-revalidate=86400");
    res.status(200).json({
      ok: true,
      value: winner.value,
      serviceName: winner.serviceName,
      cached: false,
      forced: force,
    });
  } catch {
    res.status(200).json({
      ok: false,
      unavailable: true,
      reason: "timeout",
      message:
        "Server inaRISK BNPB lambat merespons dari server cloud. Coba klik Konek Server untuk koneksi langsung dari browser Anda.",
    });
  }
}
