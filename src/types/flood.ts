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
