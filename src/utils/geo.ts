import type { FloodReport, InaRiskResult, RiskLevel } from "../types/flood";

/**
 * Menghitung jarak antara dua koordinat (km) menggunakan rumus Haversine.
 */
export function haversineKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371; // Radius bumi (km)
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

/**
 * Menginterpretasikan nilai piksel dari ArcGIS REST ImageServer inaRISK BNPB.
 */
export function interpretInaRiskValue(
  rawValue: string | number | null | undefined
): InaRiskResult {
  if (
    rawValue === null ||
    rawValue === undefined ||
    rawValue === "" ||
    String(rawValue).trim().toLowerCase() === "nodata"
  ) {
    return {
      level: "safe",
      label: "Tidak Terdeteksi Risiko / Aman",
      description:
        "Titik koordinat ini tidak berada di dalam zona bahaya banjir historis inaRISK BNPB.",
      rawValue: rawValue ?? "NoData",
    };
  }

  const rawStr = String(rawValue).trim();
  const num = Number(rawStr);

  if (!Number.isFinite(num) || num <= 0) {
    return {
      level: "safe",
      label: "Tidak Terdeteksi Risiko / Aman",
      description:
        "Indeks bahaya banjir bernilai 0 pada kajian risiko historis inaRISK BNPB.",
      rawValue: rawStr,
    };
  }

  let level: RiskLevel = "low";

  // Tangani baik skala indeks (0.01 - 1.0) maupun skala kelas diskrit (1, 2, 3)
  if (rawStr === "1" || (num > 0 && num <= 0.33)) {
    level = "low";
  } else if (rawStr === "2" || (num > 0.33 && num <= 0.66)) {
    level = "medium";
  } else {
    level = "high";
  }

  if (level === "low") {
    return {
      level: "low",
      label: "Risiko Rendah",
      description:
        "Wilayah memiliki kerawanan banjir kategori rendah secara historis. Tetap pantau drainase lokal saat hujan deras.",
      rawValue: rawStr,
    };
  }

  if (level === "medium") {
    return {
      level: "medium",
      label: "Risiko Sedang",
      description:
        "Wilayah termasuk zona waspada banjir kategori sedang. Berpotensi tergenang saat curah hujan tinggi atau luapan sungai.",
      rawValue: rawStr,
    };
  }

  return {
    level: "high",
    label: "Risiko Tinggi",
    description:
      "Wilayah berada di zona bahaya banjir tinggi berdasarkan peta kajian risiko inaRISK BNPB. Waspada genangan berulang.",
    rawValue: rawStr,
  };
}

interface RawPetaBencanaGeometry {
  coordinates?: [number, number];
  properties?: {
    pkey?: string | number;
    created_at?: string;
    title?: string;
    text?: string;
    source?: string;
    report_data?: {
      flood_depth?: number;
      report_type?: string;
    };
  };
}

interface RawPetaBencanaPayload {
  result?: {
    objects?: {
      output?: {
        geometries?: RawPetaBencanaGeometry[];
      };
    };
  };
}

export function parsePetaBencanaReports(
  payload: unknown,
  centerLat: number,
  centerLon: number
): { allWithDistance: FloodReport[]; totalIndonesiaReports: number } {
  const typed = payload as RawPetaBencanaPayload | null;
  const geometries = typed?.result?.objects?.output?.geometries ?? [];

  const allWithDistance: FloodReport[] = [];

  for (let i = 0; i < geometries.length; i++) {
    const item = geometries[i];
    const coords = item.coordinates;
    if (!Array.isArray(coords) || coords.length < 2) continue;
    const [rLon, rLat] = coords;
    if (!Number.isFinite(rLat) || !Number.isFinite(rLon)) continue;

    const props = item.properties ?? {};
    const depth =
      typeof props.report_data?.flood_depth === "number"
        ? props.report_data.flood_depth
        : undefined;

    let severity: "low" | "medium" | "high" = "medium";
    if (depth !== undefined) {
      if (depth >= 70) severity = "high";
      else if (depth >= 30) severity = "medium";
      else severity = "low";
    }

    const distanceKm = haversineKm(centerLat, centerLon, rLat, rLon);

    allWithDistance.push({
      id: String(props.pkey ?? `pb-${i}`),
      lat: rLat,
      lon: rLon,
      distanceKm,
      createdAt: props.created_at || new Date().toISOString(),
      title: props.title?.trim() || "Laporan Genangan Banjir",
      text:
        props.text?.trim() ||
        "Warga melaporkan adanya genangan air di sekitar titik lokasi ini.",
      waterDepthCm: depth,
      source: props.source || "PetaBencana.id",
      severity,
    });
  }

  allWithDistance.sort((a, b) => a.distanceKm - b.distanceKm);

  return {
    allWithDistance,
    totalIndonesiaReports: geometries.length,
  };
}

export function formatRelativeTimeId(isoDate: string): string {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return "Waktu tidak diketahui";
  const diffMs = Date.now() - date.getTime();
  const diffMin = Math.max(1, Math.floor(diffMs / 60000));
  if (diffMin < 60) return `${diffMin} menit lalu`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `${diffHours} jam lalu`;
  const diffDays = Math.floor(diffHours / 24);
  return `${diffDays} hari lalu`;
}

export function formatShortLocationName(displayName: string): string {
  const parts = displayName
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length <= 2) return displayName;
  return parts.slice(0, 3).join(", ");
}
