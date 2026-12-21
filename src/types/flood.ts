export type RiskLevel = "safe" | "low" | "medium" | "high" | "unavailable";

export type RadiusKm = 2 | 5 | 10;

export type BasemapType = "osm" | "satellite";

export interface SearchLocation {
  name: string;
  shortName: string;
  lat: number;
  lon: number;
  isGps?: boolean;
}

export interface NominatimSuggestion {
  place_id: number;
  display_name: string;
  lat: string;
  lon: string;
  type?: string;
  address?: {
    road?: string;
    suburb?: string;
    village?: string;
    city_district?: string;
    city?: string;
    county?: string;
    state?: string;
  };
}

export interface InaRiskResult {
  level: RiskLevel;
  label: string;
  description: string;
  rawValue: string | number | null;
  serviceName?: string;
  unavailable?: boolean;
  errorMessage?: string;
  cached?: boolean;
}

export interface FloodReport {
  id: string;
  lat: number;
  lon: number;
  distanceKm: number;
  createdAt: string;
  title: string;
  text: string;
  waterDepthCm?: number;
  source: string;
  severity: "low" | "medium" | "high";
}

export interface PetaBencanaResult {
  reports: FloodReport[];
  totalIndonesiaReports: number;
  unavailable?: boolean;
  errorMessage?: string;
  cached?: boolean;
}

export interface GroundingSource {
  url: string;
  title: string;
}

export interface AiNewsResult {
  location: string;
  checkedAt: string;
  summary: {
    banjir?: string;
    traffic?: string;
    udara?: string;
    statusTerkini: string;
    sumberWaktu: string;
    saranMitigasi: string;
    rawText: string;
  };
  sources: GroundingSource[];
  isDemo?: boolean;
}

export interface QuickChipPreset {
  label: string;
  query: string;
  lat: number;
  lon: number;
}

export type TrafficStatus =
  | "Lancar"
  | "Padat"
  | "Macet"
  | "Ditutup"
  | "Tidak Tersedia";

export interface TrafficFlowResult {
  status: TrafficStatus;
  currentSpeedKmh: number;
  freeFlowSpeedKmh: number;
  currentTravelTimeSec?: number;
  freeFlowTravelTimeSec?: number;
  confidence?: number;
  roadClosure?: boolean;
  colorHex: string;
  bgClass: string;
  textClass: string;
  borderClass: string;
  badgeClass: string;
  advice: string;
  updatedAt?: string;
  cached?: boolean;
  unavailable?: boolean;
  errorMessage?: string;
}

export type IspuCategory =
  | "Baik"
  | "Sedang"
  | "Tidak Sehat"
  | "Sangat Tidak Sehat"
  | "Berbahaya"
  | "Tidak Tersedia";

export interface AirQualityResult {
  pm25: number;
  ispuValue: number;
  category: IspuCategory;
  colorHex: string;
  bgClass: string;
  textClass: string;
  borderClass: string;
  badgeClass: string;
  healthAdvice: string;
  pm10?: number;
  owmAqi?: number;
  updatedAt?: string;
  cached?: boolean;
  unavailable?: boolean;
  errorMessage?: string;
}

export interface CameraReportRecord {
  id: string;
  ownerId: string;
  referenceId: string;
  locationName: string;
  lat: number;
  lon: number;
  inaRiskLabel: string;
  inaRiskLevel: RiskLevel;
  inaRiskRaw?: string;
  ispuValue: number;
  ispuCategory: IspuCategory;
  pm25: number;
  photoUrl: string;
  note?: string;
  capturedAt: string;
  createdAt?: string;
}

