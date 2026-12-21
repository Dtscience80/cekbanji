import type { TrafficFlowResult } from "../types/flood";

export interface RawTrafficSegment {
  currentSpeed: number;
  freeFlowSpeed: number;
  currentTravelTime?: number | null;
  freeFlowTravelTime?: number | null;
  confidence?: number | null;
  roadClosure?: boolean;
  updatedAt?: string;
  cached?: boolean;
}

export function classifyTrafficFlow(raw: RawTrafficSegment): TrafficFlowResult {
  const currentSpeed = Math.max(0, Math.round(raw.currentSpeed));
  const freeFlowSpeed = Math.max(1, Math.round(raw.freeFlowSpeed));
  const roadClosure = Boolean(raw.roadClosure);
  const ratio = currentSpeed / freeFlowSpeed;

  const baseMeta = {
    currentSpeedKmh: currentSpeed,
    freeFlowSpeedKmh: freeFlowSpeed,
    currentTravelTimeSec:
      typeof raw.currentTravelTime === "number" ? raw.currentTravelTime : undefined,
    freeFlowTravelTimeSec:
      typeof raw.freeFlowTravelTime === "number" ? raw.freeFlowTravelTime : undefined,
    confidence: typeof raw.confidence === "number" ? raw.confidence : undefined,
    roadClosure,
    updatedAt: raw.updatedAt,
    cached: raw.cached,
  };

  if (roadClosure) {
    return {
      ...baseMeta,
      status: "Ditutup",
      colorHex: "#18181B",
      bgClass: "bg-zinc-900",
      textClass: "text-zinc-50",
      borderClass: "border-zinc-800",
      badgeClass: "bg-zinc-950 text-white border border-zinc-600",
      advice:
        "Ruas jalan terdeteksi ditutup atau tidak dapat dilalui. Segera gunakan rute alternatif.",
    };
  }

  if (ratio >= 0.75) {
    return {
      ...baseMeta,
      status: "Lancar",
      colorHex: "#16A34A",
      bgClass: "bg-emerald-50/70",
      textClass: "text-emerald-900",
      borderClass: "border-emerald-200",
      badgeClass: "bg-emerald-600 text-white",
      advice:
        "Arus lalu lintas bergerak lancar mendekati kecepatan normal di ruas jalan terdekat.",
    };
  }

  if (ratio >= 0.45) {
    return {
      ...baseMeta,
      status: "Padat",
      colorHex: "#D97706",
      bgClass: "bg-amber-50/80",
      textClass: "text-amber-950",
      borderClass: "border-amber-200",
      badgeClass: "bg-amber-500 text-slate-950",
      advice:
        "Kecepatan kendaraan melambat akibat kepadatan atau hambatan di jalur ini. Siapkan waktu tempuh ekstra.",
    };
  }

  return {
    ...baseMeta,
    status: "Macet",
    colorHex: "#DC2626",
    bgClass: "bg-red-50/80",
    textClass: "text-red-950",
    borderClass: "border-red-200",
    badgeClass: "bg-red-600 text-white",
    advice:
      "Arus lalu lintas tersendat berat. Pertimbangkan rute alternatif dan cek potensi genangan di peta.",
  };
}

export function createUnavailableTrafficFlow(errorMessage: string): TrafficFlowResult {
  return {
    status: "Tidak Tersedia",
    currentSpeedKmh: 0,
    freeFlowSpeedKmh: 0,
    colorHex: "#64748B",
    bgClass: "bg-slate-100/80",
    textClass: "text-slate-700",
    borderClass: "border-slate-200",
    badgeClass: "bg-slate-500 text-white",
    advice: errorMessage,
    unavailable: true,
    errorMessage,
  };
}

export function getDemoTrafficFlow(lat: number, lon: number): TrafficFlowResult {
  const seed = Math.abs(Math.sin(lat * 43.123 + lon * 19.771)) % 1;
  const freeFlowSpeed = 35 + Math.round((seed * 100) % 25); // 35 - 60 km/jam
  const ratio = 0.3 + seed * 0.65; // 0.30 - 0.95
  const currentSpeed = Math.max(8, Math.round(freeFlowSpeed * ratio));

  return classifyTrafficFlow({
    currentSpeed,
    freeFlowSpeed,
    confidence: 0.92,
    roadClosure: false,
    updatedAt: new Date().toISOString(),
  });
}
