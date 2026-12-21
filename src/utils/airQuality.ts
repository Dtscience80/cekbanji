import type { AirQualityResult, IspuCategory } from "../types/flood";

interface IspuBracket {
  pmLow: number;
  pmHigh: number;
  ispuLow: number;
  ispuHigh: number;
  category: IspuCategory;
  colorHex: string;
  bgClass: string;
  textClass: string;
  borderClass: string;
  badgeClass: string;
  healthAdvice: string;
}

/**
 * Tabel ambang batas & kategori ISPU Indonesia (KLH) untuk parameter PM2.5 (µg/m³):
 * - 0 – 15.5     => ISPU 1–50   (Baik - Hijau)
 * - 15.6 – 55.4  => ISPU 51–100 (Sedang - Biru)
 * - 55.5 – 150.4 => ISPU 101–200 (Tidak Sehat - Kuning)
 * - 150.5 – 250.4 => ISPU 201–300 (Sangat Tidak Sehat - Merah)
 * - > 250.4      => ISPU >300   (Berbahaya - Hitam)
 */
const ISPU_BRACKETS: IspuBracket[] = [
  {
    pmLow: 0,
    pmHigh: 15.5,
    ispuLow: 1,
    ispuHigh: 50,
    category: "Baik",
    colorHex: "#16A34A",
    bgClass: "bg-emerald-50/80",
    textClass: "text-emerald-900",
    borderClass: "border-emerald-200",
    badgeClass: "bg-emerald-600 text-white",
    healthAdvice:
      "Kualitas udara sangat baik dan tidak berdampak buruk bagi kesehatan maupun aktivitas luar ruang.",
  },
  {
    pmLow: 15.6,
    pmHigh: 55.4,
    ispuLow: 51,
    ispuHigh: 100,
    category: "Sedang",
    colorHex: "#2563EB",
    bgClass: "bg-blue-50/80",
    textClass: "text-blue-950",
    borderClass: "border-blue-200",
    badgeClass: "bg-blue-600 text-white",
    healthAdvice:
      "Kualitas udara masih dapat diterima; kelompok sensitif disarankan mengurangi aktivitas fisik berat di luar.",
  },
  {
    pmLow: 55.5,
    pmHigh: 150.4,
    ispuLow: 101,
    ispuHigh: 200,
    category: "Tidak Sehat",
    colorHex: "#CA8A04",
    bgClass: "bg-yellow-50/90",
    textClass: "text-yellow-950",
    borderClass: "border-yellow-300",
    badgeClass: "bg-yellow-500 text-slate-950",
    healthAdvice:
      "Dapat merugikan kelompok sensitif dan mengurangi jarak pandang. Gunakan masker saat berkendara.",
  },
  {
    pmLow: 150.5,
    pmHigh: 250.4,
    ispuLow: 201,
    ispuHigh: 300,
    category: "Sangat Tidak Sehat",
    colorHex: "#DC2626",
    bgClass: "bg-red-50/90",
    textClass: "text-red-950",
    borderClass: "border-red-300",
    badgeClass: "bg-red-600 text-white",
    healthAdvice:
      "Berpotensi meningkatkan risiko gangguan pernapasan pada seluruh masyarakat. Batasi aktivitas luar ruang.",
  },
];

export function convertPm25ToIspu(pm25Raw: number): Omit<
  AirQualityResult,
  "pm10" | "owmAqi" | "updatedAt" | "cached" | "unavailable" | "errorMessage"
> {
  const pm25 = Math.max(0, Number.isFinite(pm25Raw) ? pm25Raw : 0);

  if (pm25 > 250.4) {
    // Ekstrapolasi linear konservatif di atas 300
    const ispuValue = Math.round(300 + ((pm25 - 250.4) / 100) * 100);
    return {
      pm25: Number(pm25.toFixed(1)),
      ispuValue: Math.max(301, ispuValue),
      category: "Berbahaya",
      colorHex: "#18181B",
      bgClass: "bg-zinc-900",
      textClass: "text-zinc-50",
      borderClass: "border-zinc-800",
      badgeClass: "bg-zinc-950 text-white border border-zinc-600",
      healthAdvice:
        "Kualitas udara berbahaya. Hindari aktivitas luar ruangan dan gunakan masker respirator (N95) bila terpaksa keluar.",
    };
  }

  let matched = ISPU_BRACKETS[0];
  for (const bracket of ISPU_BRACKETS) {
    if (pm25 >= bracket.pmLow && pm25 <= bracket.pmHigh) {
      matched = bracket;
      break;
    }
    if (pm25 > bracket.pmHigh) {
      matched = bracket;
    }
  }

  // Tangani celah desimal kecil (mis. 15.55) secara mulus
  const clampedPm = Math.min(Math.max(pm25, matched.pmLow), matched.pmHigh);
  const ratio =
    matched.pmHigh > matched.pmLow
      ? (clampedPm - matched.pmLow) / (matched.pmHigh - matched.pmLow)
      : 0;
  const ispuValue = Math.round(
    matched.ispuLow + ratio * (matched.ispuHigh - matched.ispuLow)
  );

  return {
    pm25: Number(pm25.toFixed(1)),
    ispuValue,
    category: matched.category,
    colorHex: matched.colorHex,
    bgClass: matched.bgClass,
    textClass: matched.textClass,
    borderClass: matched.borderClass,
    badgeClass: matched.badgeClass,
    healthAdvice: matched.healthAdvice,
  };
}

export function createUnavailableAirQuality(errorMessage: string): AirQualityResult {
  return {
    pm25: 0,
    ispuValue: 0,
    category: "Tidak Tersedia",
    colorHex: "#64748B",
    bgClass: "bg-slate-100/80",
    textClass: "text-slate-700",
    borderClass: "border-slate-200",
    badgeClass: "bg-slate-500 text-white",
    healthAdvice: errorMessage,
    unavailable: true,
    errorMessage,
  };
}

export function getDemoAirQuality(lat: number, lon: number): AirQualityResult {
  // Variasi deterministik realistis agar terlihat natural di Mode Demo
  const seed = Math.abs(Math.sin(lat * 12.9898 + lon * 78.233)) % 1;
  const pm25 = Number((10 + seed * 58).toFixed(1));
  return {
    ...convertPm25ToIspu(pm25),
    pm10: Number((pm25 * 1.45).toFixed(1)),
    owmAqi: pm25 <= 15.5 ? 1 : pm25 <= 55.4 ? 2 : 3,
    updatedAt: new Date().toISOString(),
  };
}
