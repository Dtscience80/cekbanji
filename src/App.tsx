import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { MapPin, Waves } from "lucide-react";
import AiNewsCard from "./components/AiNewsCard";
import FloodMap from "./components/FloodMap";
import SearchPanel from "./components/SearchPanel";
import StatusCards from "./components/StatusCards";
import { DEFAULT_LOCATION, getDemoDataForLocation } from "./data/demoData";
import type {
  AiNewsResult,
  FloodReport,
  InaRiskResult,
  PetaBencanaResult,
  RadiusKm,
  SearchLocation,
} from "./types/flood";
import {
  formatShortLocationName,
  interpretInaRiskValue,
  parsePetaBencanaReports,
} from "./utils/geo";

const HISTORY_STORAGE_KEY = "cekbanjir_history_v1";
const FETCH_TIMEOUT_MS = 8000;

function loadHistory(): SearchLocation[] {
  try {
    const raw = localStorage.getItem(HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is SearchLocation =>
          typeof item?.name === "string" &&
          typeof item?.shortName === "string" &&
          Number.isFinite(item?.lat) &&
          Number.isFinite(item?.lon)
      )
      .slice(0, 5);
  } catch {
    return [];
  }
}

export default function App() {
  const [currentLocation, setCurrentLocation] =
    useState<SearchLocation>(DEFAULT_LOCATION);
  const [history, setHistory] = useState<SearchLocation[]>(loadHistory);
  const [isDemoMode, setIsDemoMode] = useState(false);

  const [radiusKm, setRadiusKm] = useState<RadiusKm>(5);
  const [isLoadingData, setIsLoadingData] = useState(true);
  const [inaRisk, setInaRisk] = useState<InaRiskResult | null>(null);
  const [allReports, setAllReports] = useState<FloodReport[]>([]);
  const [totalIndonesiaReports, setTotalIndonesiaReports] = useState(0);
  const [petaBencanaError, setPetaBencanaError] = useState<string | null>(null);
  const [petaBencanaCached, setPetaBencanaCached] = useState(false);

  const [selectedReportId, setSelectedReportId] = useState<string | null>(null);
  const [showInaRiskLayer, setShowInaRiskLayer] = useState(true);
  const [inaRiskOpacity, setInaRiskOpacity] = useState(0.65);

  const [isGpsLoading, setIsGpsLoading] = useState(false);
  const [gpsError, setGpsError] = useState<string | null>(null);

  const [isAiLoading, setIsAiLoading] = useState(false);
  const [aiResult, setAiResult] = useState<AiNewsResult | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);

  const mapSectionRef = useRef<HTMLDivElement | null>(null);
  const activeFetchIdRef = useRef(0);

  const saveToHistory = useCallback((loc: SearchLocation) => {
    setHistory((prev) => {
      const filtered = prev.filter(
        (item) =>
          !(
            Math.abs(item.lat - loc.lat) < 0.0005 &&
            Math.abs(item.lon - loc.lon) < 0.0005
          )
      );
      const next = [loc, ...filtered].slice(0, 5);
      try {
        localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Abaikan jika storage penuh
      }
      return next;
    });
  }, []);

  const fetchFloodData = useCallback(
    async (loc: SearchLocation, demoActive: boolean) => {
      const fetchId = ++activeFetchIdRef.current;
      setIsLoadingData(true);
      setSelectedReportId(null);
      setAiResult(null);
      setAiError(null);

      if (demoActive) {
        const demo = getDemoDataForLocation(loc.shortName, loc.lat, loc.lon);
        if (fetchId !== activeFetchIdRef.current) return;
        setInaRisk(demo.inaRisk);
        setAllReports(demo.reports);
        setTotalIndonesiaReports(demo.totalIndonesiaReports);
        setPetaBencanaError(null);
        setPetaBencanaCached(false);
        setIsLoadingData(false);
        return;
      }

      // Jalankan pengecekan inaRISK BNPB & PetaBencana.id secara paralel dengan timeout 8 detik
      const inaRiskPromise = (async (): Promise<InaRiskResult> => {
        try {
          const res = await fetch(
            `/api/inarisk?lat=${encodeURIComponent(loc.lat)}&lon=${encodeURIComponent(
              loc.lon
            )}`,
            { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) }
          );
          if (!res.ok) {
            return {
              level: "unavailable",
              label: "Data inaRISK Tidak Tersedia",
              description: "",
              rawValue: null,
              unavailable: true,
              errorMessage:
                "Server inaRISK BNPB sedang membatasi akses atau mengalami gangguan sementara. Silakan aktifkan Layer Overlay Visual inaRISK pada peta atau gunakan Cek Berita AI.",
            };
          }
          const json = (await res.json()) as {
            ok: boolean;
            value?: string | number | null;
            serviceName?: string;
            unavailable?: boolean;
            message?: string;
            cached?: boolean;
          };

          if (!json.ok || json.unavailable) {
            return {
              level: "unavailable",
              label: "Data inaRISK Tidak Tersedia",
              description: "",
              rawValue: null,
              unavailable: true,
              errorMessage:
                json.message ||
                "Server inaRISK BNPB sedang lambat atau membatasi akses (CORS/timeout). Anda tetap dapat melihat warna zona risiko pada Layer Overlay Peta inaRISK.",
            };
          }

          const interpreted = interpretInaRiskValue(json.value);
          return {
            ...interpreted,
            serviceName: json.serviceName,
            cached: json.cached,
          };
        } catch {
          return {
            level: "unavailable",
            label: "Data inaRISK Tidak Tersedia",
            description: "",
            rawValue: null,
            unavailable: true,
            errorMessage:
              "Koneksi ke server inaRISK BNPB melebihi batas waktu 8 detik. Lihat Layer Overlay Visual inaRISK langsung di peta atau aktifkan Mode Demo.",
          };
        }
      })();

      const petaBencanaPromise = (async (): Promise<{
        reports: FloodReport[];
        total: number;
        unavailable: boolean;
        errorMessage: string | null;
        cached: boolean;
      }> => {
        try {
          const res = await fetch("/api/petabencana", {
            signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
          });
          if (!res.ok) {
            return {
              reports: [],
              total: 0,
              unavailable: true,
              errorMessage:
                "Server PetaBencana.id sedang sibuk atau membatasi akses sementara.",
              cached: false,
            };
          }
          const json = (await res.json()) as {
            ok: boolean;
            data?: unknown;
            unavailable?: boolean;
            message?: string;
            cached?: boolean;
          };

          if (!json.ok || json.unavailable) {
            return {
              reports: [],
              total: 0,
              unavailable: true,
              errorMessage:
                json.message ||
                "Server PetaBencana.id tidak merespons dalam 8 detik. Coba Cek Berita AI atau aktifkan Mode Demo.",
              cached: false,
            };
          }

          const parsed = parsePetaBencanaReports(json.data, loc.lat, loc.lon);
          return {
            reports: parsed.allWithDistance,
            total: parsed.totalIndonesiaReports,
            unavailable: false,
            errorMessage: null,
            cached: Boolean(json.cached),
          };
        } catch {
          return {
            reports: [],
            total: 0,
            unavailable: true,
            errorMessage:
              "Permintaan ke API PetaBencana.id melebihi batas waktu 8 detik.",
            cached: false,
          };
        }
      })();

      const [inaRes, pbRes] = await Promise.all([inaRiskPromise, petaBencanaPromise]);

      if (fetchId !== activeFetchIdRef.current) return;

      setInaRisk(inaRes);
      setAllReports(pbRes.reports);
      setTotalIndonesiaReports(pbRes.total);
      setPetaBencanaError(pbRes.unavailable ? pbRes.errorMessage : null);
      setPetaBencanaCached(pbRes.cached);
      setIsLoadingData(false);
    },
    []
  );

  // Muat data awal & setiap lokasi atau Mode Demo berubah
  useEffect(() => {
    fetchFloodData(currentLocation, isDemoMode);
  }, [currentLocation, isDemoMode, fetchFloodData]);

  // Filter laporan berdasarkan radius aktif (2 / 5 / 10 km)
  const filteredReports = useMemo(
    () => allReports.filter((r) => r.distanceKm <= radiusKm),
    [allReports, radiusKm]
  );

  const petaBencanaResult: PetaBencanaResult = useMemo(
    () => ({
      reports: filteredReports,
      totalIndonesiaReports,
      unavailable: Boolean(petaBencanaError),
      errorMessage: petaBencanaError ?? undefined,
      cached: petaBencanaCached,
    }),
    [filteredReports, totalIndonesiaReports, petaBencanaError, petaBencanaCached]
  );

  const handleSelectLocation = useCallback(
    (loc: SearchLocation) => {
      setGpsError(null);
      setCurrentLocation(loc);
      saveToHistory(loc);
    },
    [saveToHistory]
  );

  const handleUseGps = useCallback(() => {
    if (!("geolocation" in navigator)) {
      setGpsError("Peramban Anda tidak mendukung fitur geolokasi GPS.");
      return;
    }

    setIsGpsLoading(true);
    setGpsError(null);

    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = pos.coords.latitude;
        const lon = pos.coords.longitude;
        let label = `Lokasi GPS (${lat.toFixed(4)}, ${lon.toFixed(4)})`;

        // Reverse geocode ringan tanpa custom header User-Agent
        try {
          const revRes = await fetch(
            `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lon}`,
            { signal: AbortSignal.timeout(5000) }
          );
          if (revRes.ok) {
            const revData = (await revRes.json()) as { display_name?: string };
            if (revData.display_name) {
              label = formatShortLocationName(revData.display_name);
            }
          }
        } catch {
          // Gunakan label koordinat jika reverse geocoding lambat
        }

        const gpsLoc: SearchLocation = {
          name: label,
          shortName: label,
          lat,
          lon,
          isGps: true,
        };
        setIsGpsLoading(false);
        handleSelectLocation(gpsLoc);
      },
      (err) => {
        setIsGpsLoading(false);
        if (err.code === err.PERMISSION_DENIED) {
          setGpsError(
            "Izin lokasi ditolak. Aktifkan izin lokasi di browser Anda atau ketik nama daerah."
          );
        } else {
          setGpsError("Gagal memperoleh sinyal lokasi GPS. Coba cari alamat secara manual.");
        }
      },
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 60000 }
    );
  }, [handleSelectLocation]);

  const handleClearHistory = useCallback(() => {
    setHistory([]);
    try {
      localStorage.removeItem(HISTORY_STORAGE_KEY);
    } catch {
      // Abaikan
    }
  }, []);

  const handleCheckAiNews = useCallback(async () => {
    setIsAiLoading(true);
    setAiError(null);

    if (isDemoMode) {
      const demo = getDemoDataForLocation(
        currentLocation.shortName,
        currentLocation.lat,
        currentLocation.lon
      );
      setTimeout(() => {
        setAiResult(demo.aiResult);
        setIsAiLoading(false);
      }, 350);
      return;
    }

    try {
      const res = await fetch("/api/cek-berita-ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          locationName: currentLocation.shortName,
          lat: currentLocation.lat,
          lon: currentLocation.lon,
        }),
        signal: AbortSignal.timeout(25000),
      });

      const json = (await res.json()) as {
        ok: boolean;
        error?: string;
        location?: string;
        checkedAt?: string;
        summary?: AiNewsResult["summary"];
        sources?: AiNewsResult["sources"];
      };

      if (!res.ok || !json.ok || !json.summary) {
        setAiError(
          json.error || "Gagal memuat ringkasan berita banjir terbaru dari layanan AI."
        );
        return;
      }

      setAiResult({
        location: json.location || currentLocation.shortName,
        checkedAt: json.checkedAt || new Date().toISOString(),
        summary: json.summary,
        sources: json.sources ?? [],
      });
    } catch {
      setAiError(
        "Waktu tunggu habis atau koneksi ke layanan AI terganggu. Silakan coba lagi."
      );
    } finally {
      setIsAiLoading(false);
    }
  }, [currentLocation, isDemoMode]);

  const handleSelectReport = useCallback((report: FloodReport) => {
    setSelectedReportId(report.id);
    if (window.innerWidth < 1024 && mapSectionRef.current) {
      mapSectionRef.current.scrollIntoView({ behavior: "smooth" });
    }
  }, []);

  const handleEnableMapLayer = useCallback(() => {
    setShowInaRiskLayer(true);
    if (window.innerWidth < 1024 && mapSectionRef.current) {
      mapSectionRef.current.scrollIntoView({ behavior: "smooth" });
    }
  }, []);

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      {/* Compact Header */}
      <header className="h-14 bg-white border-b border-slate-200 px-3 sm:px-6 flex items-center justify-between gap-3 sm:gap-4 shrink-0 z-30">
        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
          <img
            src="/assets/aistudio/Logo_BRIN_9a044316.png"
            alt="Logo BRIN - Badan Riset dan Inovasi Nasional"
            referrerPolicy="no-referrer"
            className="h-6 sm:h-8 w-auto object-contain shrink-0"
          />
          <span className="h-6 w-px bg-slate-200 shrink-0" aria-hidden="true" />
          <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg bg-sky-600 text-white flex items-center justify-center shrink-0">
            <Waves className="w-4 h-4" />
          </div>
          <div className="flex items-baseline gap-2.5 min-w-0">
            <span className="text-sm sm:text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
              CekBanjir ID
            </span>
            <span className="hidden lg:inline text-xs text-slate-500 truncate">
              Pantau Kerawanan Historis &amp; Genangan Real-Time Indonesia
            </span>
          </div>
        </div>

        {/* Toggle Mode Demo */}
        <div className="flex items-center gap-2.5 shrink-0">
          <span className="text-xs font-medium text-slate-600 whitespace-nowrap">
            Mode Demo
          </span>
          <button
            type="button"
            role="switch"
            aria-checked={isDemoMode}
            aria-label="Aktifkan Mode Demo Simulasi"
            onClick={() => setIsDemoMode((v) => !v)}
            className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors cursor-pointer shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600 ${
              isDemoMode ? "bg-amber-500" : "bg-slate-300"
            }`}
          >
            <span
              className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform ${
                isDemoMode ? "translate-x-6" : "translate-x-1"
              }`}
            />
          </button>
        </div>
      </header>

      {/* Main Split Workspace: Left Panel (desktop) / Top Panel (mobile) + Map */}
      <main className="flex-1 flex flex-col lg:grid lg:grid-cols-[440px_1fr] lg:min-h-0 lg:h-[calc(100vh-3.5rem-2.25rem)]">
        {/* Sidebar / Control & Results Panel */}
        <aside className="bg-slate-50 border-b lg:border-b-0 lg:border-r border-slate-200 lg:overflow-y-auto p-4 space-y-4">
          {isDemoMode && (
            <div className="rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900 leading-relaxed">
              <strong>Mode Demo Aktif:</strong> Menampilkan simulasi data banjir realistis
              untuk pengujian UI. Matikan toggle di kanan atas untuk data live.
            </div>
          )}

          <SearchPanel
            currentLocation={currentLocation}
            history={history}
            isGpsLoading={isGpsLoading}
            gpsError={gpsError}
            onSelectLocation={handleSelectLocation}
            onUseGps={handleUseGps}
            onClearHistory={handleClearHistory}
          />

          <div className="lg:hidden">
            <button
              type="button"
              onClick={() =>
                mapSectionRef.current?.scrollIntoView({ behavior: "smooth" })
              }
              className="w-full h-10 rounded-xl border border-sky-200 bg-sky-50 text-sky-800 text-xs font-semibold flex items-center justify-center gap-1.5"
            >
              <MapPin className="w-3.5 h-3.5" />
              <span>Lihat Peta Interaktif di Bawah</span>
            </button>
          </div>

          <StatusCards
            isLoadingData={isLoadingData}
            inaRisk={inaRisk}
            petaBencana={petaBencanaResult}
            radiusKm={radiusKm}
            onChangeRadius={setRadiusKm}
            selectedReportId={selectedReportId}
            onSelectReport={handleSelectReport}
            onEnableMapLayer={handleEnableMapLayer}
            isDemoMode={isDemoMode}
          />

          <AiNewsCard
            locationName={currentLocation.shortName}
            isLoading={isAiLoading}
            result={aiResult}
            error={aiError}
            onCheckNews={handleCheckAiNews}
          />
        </aside>

        {/* Interactive Map Area */}
        <section
          ref={mapSectionRef}
          className="h-[480px] sm:h-[540px] lg:h-full w-full relative"
          aria-label="Peta Interaktif Pemantauan Banjir"
        >
          <FloodMap
            location={currentLocation}
            radiusKm={radiusKm}
            inaRisk={inaRisk}
            reports={filteredReports}
            selectedReportId={selectedReportId}
            onSelectReport={(id) => setSelectedReportId(id)}
            showInaRiskLayer={showInaRiskLayer}
            onToggleInaRiskLayer={setShowInaRiskLayer}
            inaRiskOpacity={inaRiskOpacity}
            onChangeInaRiskOpacity={setInaRiskOpacity}
          />
        </section>
      </main>

      {/* Compact Attribution Footer */}
      <footer className="h-auto lg:h-9 bg-white border-t border-slate-200 px-4 py-2 lg:py-0 flex items-center justify-center text-center text-[11px] text-slate-500 shrink-0">
        Data Risiko: inaRISK BNPB | Laporan Real-Time: PetaBencana.id | Peta: OpenStreetMap
      </footer>
    </div>
  );
}
