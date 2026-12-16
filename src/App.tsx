import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  Copy,
  MapPin,
  PanelLeftClose,
  PanelLeftOpen,
  PhoneCall,
  Waves,
} from "lucide-react";
import AiNewsCard from "./components/AiNewsCard";
import FloodMap from "./components/FloodMap";
import HelpChatbot from "./components/HelpChatbot";
import SafetyInfoSection from "./components/SafetyInfoSection";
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
  const [isForcingInaRisk, setIsForcingInaRisk] = useState(false);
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
  const [lastCheckedAt, setLastCheckedAt] = useState<Date | null>(null);
  const [copiedSummary, setCopiedSummary] = useState(false);
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);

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
        setLastCheckedAt(new Date());
        setIsLoadingData(false);
        return;
      }

      const fetchInaRiskFromSource = async (force: boolean): Promise<InaRiskResult> => {
        try {
          const res = await fetch(
            `/api/inarisk?lat=${encodeURIComponent(loc.lat)}&lon=${encodeURIComponent(
              loc.lon
            )}${force ? "&force=1" : ""}`,
            { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) }
          );
          if (res.ok) {
            const json = (await res.json()) as {
              ok: boolean;
              value?: string | number | null;
              serviceName?: string;
              unavailable?: boolean;
              message?: string;
              cached?: boolean;
            };

            if (json.ok && !json.unavailable) {
              const interpreted = interpretInaRiskValue(json.value);
              return {
                ...interpreted,
                serviceName: json.serviceName,
                cached: json.cached,
              };
            }
          }
        } catch {
          // Lanjutkan ke fallback langsung browser
        }

        // Fallback langsung dari browser pengguna (berguna jika server cloud/Vercel terblokir)
        const geometry = encodeURIComponent(
          JSON.stringify({ x: loc.lon, y: loc.lat, spatialReference: { wkid: 4326 } })
        );
        for (const svc of ["layer_bahaya_banjir", "INDEKS_BAHAYA_BANJIR"]) {
          try {
            const directUrl = `https://gis.bnpb.go.id/server/rest/services/inarisk/${svc}/ImageServer/identify?geometry=${geometry}&geometryType=esriGeometryPoint&returnGeometry=false&returnCatalogItems=false&f=json`;
            const directRes = await fetch(directUrl, {
              signal: AbortSignal.timeout(6500),
            });
            if (directRes.ok) {
              const directJson = (await directRes.json()) as {
                value?: string | number;
                error?: unknown;
              };
              if (!directJson.error && directJson.value !== undefined) {
                const interpreted = interpretInaRiskValue(directJson.value);
                return {
                  ...interpreted,
                  serviceName: `${svc} (Direct)`,
                  cached: false,
                };
              }
            }
          } catch {
            // Lanjut ke service berikutnya
          }
        }

        return {
          level: "unavailable",
          label: "Data inaRISK Tidak Tersedia",
          description: "",
          rawValue: null,
          unavailable: true,
          errorMessage:
            "Server inaRISK BNPB sedang lambat atau membatasi akses (CORS/timeout). Klik 'Paksa Konek inaRISK' untuk mencoba koneksi ulang atau aktifkan Layer Overlay Visual di peta.",
        };
      };

      const inaRiskPromise = fetchInaRiskFromSource(false);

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
          if (res.ok) {
            const json = (await res.json()) as {
              ok: boolean;
              data?: unknown;
              unavailable?: boolean;
              message?: string;
              cached?: boolean;
            };
            if (json.ok && !json.unavailable && json.data) {
              const parsed = parsePetaBencanaReports(json.data, loc.lat, loc.lon);
              return {
                reports: parsed.allWithDistance,
                total: parsed.totalIndonesiaReports,
                unavailable: false,
                errorMessage: null,
                cached: Boolean(json.cached),
              };
            }
          }
        } catch {
          // Lanjutkan ke fallback langsung browser
        }

        // Fallback langsung dari browser ke PetaBencana.id (mendukung CORS)
        try {
          const directRes = await fetch(
            "https://data.petabencana.id/reports?timeperiod=259200",
            { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) }
          );
          if (directRes.ok) {
            const directData = await directRes.json();
            const parsed = parsePetaBencanaReports(directData, loc.lat, loc.lon);
            return {
              reports: parsed.allWithDistance,
              total: parsed.totalIndonesiaReports,
              unavailable: false,
              errorMessage: null,
              cached: false,
            };
          }
        } catch {
          // Tangani di bawah
        }

        return {
          reports: [],
          total: 0,
          unavailable: true,
          errorMessage:
            "Server PetaBencana.id sedang sibuk atau melebihi batas waktu 8 detik.",
          cached: false,
        };
      })();

      const [inaRes, pbRes] = await Promise.all([inaRiskPromise, petaBencanaPromise]);

      if (fetchId !== activeFetchIdRef.current) return;

      setInaRisk(inaRes);
      setAllReports(pbRes.reports);
      setTotalIndonesiaReports(pbRes.total);
      setPetaBencanaError(pbRes.unavailable ? pbRes.errorMessage : null);
      setPetaBencanaCached(pbRes.cached);
      setLastCheckedAt(new Date());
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

  const handleCopySummary = useCallback(async () => {
    const waktu = lastCheckedAt
      ? new Intl.DateTimeFormat("id-ID", {
          dateStyle: "medium",
          timeStyle: "short",
          timeZone: "Asia/Jakarta",
        }).format(lastCheckedAt)
      : "-";
    const riskText = inaRisk ? inaRisk.label : "Belum tersedia";
    const reportText = petaBencanaError
      ? "Tidak tersedia"
      : `${filteredReports.length} laporan aktif (radius ${radiusKm} km)`;

    const summaryText = [
      `Info CekBanjir ID — ${currentLocation.shortName}`,
      `Koordinat: ${currentLocation.lat.toFixed(5)}, ${currentLocation.lon.toFixed(5)}`,
      `Kerawanan inaRISK: ${riskText}`,
      `Laporan Terdekat (PetaBencana.id): ${reportText}`,
      `Diperiksa: ${waktu} WIB${isDemoMode ? " (Simulasi Mode Demo)" : ""}`,
      `Kontak Darurat: BNPB 117 | BASARNAS 115 | Darurat 112 | PLN 123`,
    ].join("\n");

    try {
      await navigator.clipboard.writeText(summaryText);
      setCopiedSummary(true);
      setTimeout(() => setCopiedSummary(false), 2200);
    } catch {
      // Abaikan jika izin clipboard dibatasi iframe
    }
  }, [
    currentLocation,
    filteredReports.length,
    inaRisk,
    isDemoMode,
    lastCheckedAt,
    petaBencanaError,
    radiusKm,
  ]);

  const scrollToSafetyInfo = useCallback(() => {
    setIsSidebarOpen(true);
    setTimeout(() => {
      const el = document.getElementById("pusat-informasi");
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    }, 60);
  }, []);

  const handleForceConnectInaRisk = useCallback(async () => {
    setIsForcingInaRisk(true);
    try {
      if (isDemoMode) {
        const demo = getDemoDataForLocation(
          currentLocation.shortName,
          currentLocation.lat,
          currentLocation.lon
        );
        setInaRisk(demo.inaRisk);
        setLastCheckedAt(new Date());
        return;
      }

      // 1. Coba force=1 via backend proxy (bypass cache & race semua endpoint BNPB)
      try {
        const res = await fetch(
          `/api/inarisk?lat=${encodeURIComponent(
            currentLocation.lat
          )}&lon=${encodeURIComponent(currentLocation.lon)}&force=1`,
          { signal: AbortSignal.timeout(9500) }
        );
        if (res.ok) {
          const json = (await res.json()) as {
            ok: boolean;
            value?: string | number | null;
            serviceName?: string;
            unavailable?: boolean;
          };
          if (json.ok && !json.unavailable) {
            const interpreted = interpretInaRiskValue(json.value);
            setInaRisk({
              ...interpreted,
              serviceName: json.serviceName,
              cached: false,
            });
            setLastCheckedAt(new Date());
            return;
          }
        }
      } catch {
        // Lanjutkan ke koneksi langsung browser
      }

      // 2. Fallback paksa langsung dari browser ke API inaRISK BNPB
      const geometry = encodeURIComponent(
        JSON.stringify({
          x: currentLocation.lon,
          y: currentLocation.lat,
          spatialReference: { wkid: 4326 },
        })
      );
      for (const svc of [
        "layer_bahaya_banjir",
        "INDEKS_BAHAYA_BANJIR",
        "layer_risiko_banjir",
      ]) {
        try {
          const directUrl = `https://gis.bnpb.go.id/server/rest/services/inarisk/${svc}/ImageServer/identify?geometry=${geometry}&geometryType=esriGeometryPoint&returnGeometry=false&returnCatalogItems=false&f=json`;
          const directRes = await fetch(directUrl, {
            signal: AbortSignal.timeout(8000),
          });
          if (directRes.ok) {
            const directJson = (await directRes.json()) as {
              value?: string | number;
              error?: unknown;
            };
            if (!directJson.error && directJson.value !== undefined) {
              const interpreted = interpretInaRiskValue(directJson.value);
              setInaRisk({
                ...interpreted,
                serviceName: `${svc} (Direct)`,
                cached: false,
              });
              setLastCheckedAt(new Date());
              return;
            }
          }
        } catch {
          // Coba service berikutnya
        }
      }

      setInaRisk({
        level: "unavailable",
        label: "Data inaRISK Tidak Tersedia",
        description: "",
        rawValue: null,
        unavailable: true,
        errorMessage:
          "Koneksi paksa ke semua endpoint inaRISK (server & browser) belum berhasil merespons. Server BNPB kemungkinan sedang mengalami gangguan sementara; gunakan Layer Overlay Visual pada peta atau Cek Berita AI.",
      });
    } finally {
      setIsForcingInaRisk(false);
    }
  }, [currentLocation, isDemoMode]);

  const handleDownloadInaRiskJson = useCallback(() => {
    if (!inaRisk || inaRisk.unavailable) return;
    const payload = {
      source: "inaRISK BNPB via CekBanjir ID",
      pic: "Fitra Hidiyanto (Pusat Riset Teknologi Transportasi - BRIN)",
      downloadedAt: new Date().toISOString(),
      location: {
        name: currentLocation.name,
        shortName: currentLocation.shortName,
        latitude: currentLocation.lat,
        longitude: currentLocation.lon,
      },
      inaRisk: {
        level: inaRisk.level,
        label: inaRisk.label,
        rawValue: inaRisk.rawValue,
        serviceName: inaRisk.serviceName ?? "layer_bahaya_banjir",
        description: inaRisk.description,
      },
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `inarisk-${currentLocation.lat.toFixed(4)}-${currentLocation.lon.toFixed(
      4
    )}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, [currentLocation, inaRisk]);

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      {/* Compact Header */}
      <header className="h-14 bg-white border-b border-slate-200 px-3 sm:px-6 flex items-center justify-between gap-2 sm:gap-4 shrink-0 z-30">
        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
          <button
            type="button"
            onClick={() => setIsSidebarOpen((v) => !v)}
            aria-label={isSidebarOpen ? "Sembunyikan menu kiri" : "Tampilkan menu kiri"}
            title={isSidebarOpen ? "Sembunyikan Menu" : "Tampilkan Menu"}
            className="h-9 px-2.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
          >
            {isSidebarOpen ? (
              <>
                <PanelLeftClose className="w-4 h-4 text-slate-600" />
                <span className="hidden sm:inline">Sembunyikan</span>
              </>
            ) : (
              <>
                <PanelLeftOpen className="w-4 h-4 text-sky-600" />
                <span>Menu</span>
              </>
            )}
          </button>

          <img
            src="/assets/aistudio/Logo_BRIN_9a044316.png"
            alt="Logo BRIN - Badan Riset dan Inovasi Nasional"
            referrerPolicy="no-referrer"
            className="h-6 sm:h-7 w-auto object-contain shrink-0"
          />
          <span className="hidden sm:inline-block h-6 w-px bg-slate-200 shrink-0" aria-hidden="true" />
          <div className="hidden sm:flex w-7 h-7 rounded-lg bg-sky-600 text-white items-center justify-center shrink-0">
            <Waves className="w-4 h-4" />
          </div>
          <div className="flex items-baseline gap-2 min-w-0">
            <span className="text-sm sm:text-base font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
              CekBanjir ID
            </span>
            <span className="hidden xl:inline text-xs text-slate-500 truncate">
              Pusat Riset Teknologi Transportasi · BRIN
            </span>
          </div>
        </div>

        <div className="flex items-center gap-3 sm:gap-4 shrink-0">
          <button
            type="button"
            onClick={scrollToSafetyInfo}
            className="hidden md:inline-flex items-center gap-1.5 text-xs font-semibold text-red-700 hover:text-red-800 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <PhoneCall className="w-3.5 h-3.5" />
            <span>Darurat 117/112</span>
          </button>

          {/* Toggle Mode Demo */}
          <div className="flex items-center gap-2 shrink-0">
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
        </div>
      </header>

      {/* Main Split Workspace: Left Panel (collapsible) + Map */}
      <main
        className={`flex-1 flex flex-col lg:grid lg:min-h-0 lg:h-[calc(100vh-3.5rem-2.25rem)] ${
          isSidebarOpen ? "lg:grid-cols-[440px_1fr]" : "lg:grid-cols-[1fr]"
        }`}
      >
        {/* Sidebar / Control & Results Panel */}
        {isSidebarOpen && (
          <aside className="bg-slate-50 border-b lg:border-b-0 lg:border-r border-slate-200 lg:overflow-y-auto p-4 space-y-4">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-200/80">
              <div className="text-xs font-semibold text-slate-700 truncate">
                Pencarian &amp; Status Wilayah
              </div>
              <button
                type="button"
                onClick={() => setIsSidebarOpen(false)}
                className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <PanelLeftClose className="w-3.5 h-3.5" />
                <span>Minimize</span>
              </button>
            </div>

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

          <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 px-0.5">
            <span className="tabular-nums truncate">
              {lastCheckedAt
                ? `Diperiksa: ${new Intl.DateTimeFormat("id-ID", {
                    hour: "2-digit",
                    minute: "2-digit",
                    timeZone: "Asia/Jakarta",
                  }).format(lastCheckedAt)} WIB`
                : "Memeriksa data..."}
            </span>
            <button
              type="button"
              onClick={handleCopySummary}
              className="inline-flex items-center gap-1 font-semibold text-sky-700 hover:text-sky-800 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {copiedSummary ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                  <span className="text-emerald-700">Ringkasan Tersalin</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>Salin Ringkasan</span>
                </>
              )}
            </button>
          </div>

          <StatusCards
            isLoadingData={isLoadingData}
            isForcingInaRisk={isForcingInaRisk}
            inaRisk={inaRisk}
            petaBencana={petaBencanaResult}
            radiusKm={radiusKm}
            onChangeRadius={setRadiusKm}
            selectedReportId={selectedReportId}
            onSelectReport={handleSelectReport}
            onEnableMapLayer={handleEnableMapLayer}
            onForceConnectInaRisk={handleForceConnectInaRisk}
            onDownloadInaRiskJson={handleDownloadInaRiskJson}
            isDemoMode={isDemoMode}
          />

          <AiNewsCard
            locationName={currentLocation.shortName}
            isLoading={isAiLoading}
            result={aiResult}
            error={aiError}
            onCheckNews={handleCheckAiNews}
          />

            <SafetyInfoSection />
          </aside>
        )}

        {/* Interactive Map Area */}
        <section
          ref={mapSectionRef}
          className={`${
            isSidebarOpen ? "h-[480px] sm:h-[540px]" : "h-[calc(100vh-3.5rem-2.5rem)] min-h-[500px]"
          } lg:h-full w-full relative`}
          aria-label="Peta Interaktif Pemantauan Banjir"
        >
          {!isSidebarOpen && (
            <button
              type="button"
              onClick={() => setIsSidebarOpen(true)}
              className="absolute top-3 right-14 z-[410] h-10 px-3.5 rounded-xl bg-white/95 backdrop-blur-sm border border-slate-200 shadow-sm hover:bg-slate-50 text-slate-900 text-xs font-semibold inline-flex items-center gap-2 whitespace-nowrap cursor-pointer"
            >
              <PanelLeftOpen className="w-4 h-4 text-sky-600" />
              <span>Tampilkan Menu Kiri</span>
            </button>
          )}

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
      <footer className="h-auto lg:h-9 bg-white border-t border-slate-200 px-4 py-2 lg:py-0 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-center text-[11px] text-slate-500 shrink-0">
        <span>
          PIC: Fitra Hidiyanto · Pusat Riset Teknologi Transportasi · BRIN
        </span>
        <span className="hidden sm:inline" aria-hidden="true">
          ·
        </span>
        <span>
          Data Risiko: inaRISK BNPB | Laporan Real-Time: PetaBencana.id | Peta:
          OpenStreetMap
        </span>
        <span className="hidden sm:inline" aria-hidden="true">
          ·
        </span>
        <span>Darurat: BNPB 117 / BASARNAS 115 / 112</span>
      </footer>

      {/* Help & General Q&A Chatbot (Gemini Flash Lite) */}
      <HelpChatbot
        context={{
          locationName: currentLocation.shortName,
          inaRiskLabel: inaRisk?.label ?? "Memuat",
          reportCount: filteredReports.length,
          radiusKm,
          isDemoMode,
        }}
      />
    </div>
  );
}
