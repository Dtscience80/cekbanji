import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Copy,
  KeyRound,
  LogOut,
  PhoneCall,
} from "lucide-react";
import AiNewsCard from "./components/AiNewsCard";
import ChangePasswordModal from "./components/ChangePasswordModal";
import FloodMap from "./components/FloodMap";
import HelpChatbot from "./components/HelpChatbot";
import LoginPage from "./components/LoginPage";
import SafetyInfoSection from "./components/SafetyInfoSection";
import SearchPanel from "./components/SearchPanel";
import StatusCards from "./components/StatusCards";
import { DEFAULT_LOCATION, getDemoDataForLocation } from "./data/demoData";
import type {
  AiNewsResult,
  AirQualityResult,
  FloodReport,
  InaRiskResult,
  PetaBencanaResult,
  RadiusKm,
  SearchLocation,
  TrafficFlowResult,
} from "./types/flood";
import {
  convertPm25ToIspu,
  createUnavailableAirQuality,
  getDemoAirQuality,
} from "./utils/airQuality";
import {
  classifyTrafficFlow,
  createUnavailableTrafficFlow,
  getDemoTrafficFlow,
} from "./utils/trafficFlow";
import {
  authFetch,
  setAuthToken,
  setUnauthorizedListener,
} from "./utils/authClient";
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
  const [authStatus, setAuthStatus] = useState<"loading" | "login" | "setup" | "authenticated">("loading");
  const [authMode, setAuthMode] = useState<"env" | "claimed" | "setup">("env");
  const [currentUsername, setCurrentUsername] = useState<string | null>(null);
  const [showChangePassword, setShowChangePassword] = useState(false);

  const [currentLocation, setCurrentLocation] =
    useState<SearchLocation>(DEFAULT_LOCATION);
  const [history, setHistory] = useState<SearchLocation[]>(loadHistory);
  const [isDemoMode, setIsDemoMode] = useState(false);

  const [radiusKm, setRadiusKm] = useState<RadiusKm>(5);
  const [isLoadingData, setIsLoadingData] = useState(true);
  const [isForcingInaRisk, setIsForcingInaRisk] = useState(false);
  const [inaRisk, setInaRisk] = useState<InaRiskResult | null>(null);
  const [trafficFlow, setTrafficFlow] = useState<TrafficFlowResult | null>(null);
  const [airQuality, setAirQuality] = useState<AirQualityResult | null>(null);
  const [allReports, setAllReports] = useState<FloodReport[]>([]);
  const [totalIndonesiaReports, setTotalIndonesiaReports] = useState(0);
  const [petaBencanaError, setPetaBencanaError] = useState<string | null>(null);
  const [petaBencanaCached, setPetaBencanaCached] = useState(false);

  const [selectedReportId, setSelectedReportId] = useState<string | null>(null);
  const [showInaRiskLayer, setShowInaRiskLayer] = useState(true);
  const [inaRiskOpacity, setInaRiskOpacity] = useState(0.35);
  const [showTrafficLayer, setShowTrafficLayer] = useState(false);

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
  const activeAiFetchIdRef = useRef(0);
  const activePickIdRef = useRef(0);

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

      if (demoActive) {
        const demo = getDemoDataForLocation(loc.shortName, loc.lat, loc.lon);
        const demoTraffic = getDemoTrafficFlow(loc.lat, loc.lon);
        const demoAir = getDemoAirQuality(loc.lat, loc.lon);
        if (fetchId !== activeFetchIdRef.current) return;
        setInaRisk(demo.inaRisk);
        setTrafficFlow(demoTraffic);
        setAirQuality(demoAir);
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
          const res = await authFetch(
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
            "Server inaRISK BNPB sedang lambat atau membatasi akses (CORS/timeout). Klik 'Konek Server' untuk mencoba koneksi ulang atau aktifkan Layer Overlay Visual di peta.",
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
          const res = await authFetch("/api/petabencana", {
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

      const airQualityPromise = (async (): Promise<AirQualityResult> => {
        try {
          const res = await authFetch(
            `/api/air-quality?lat=${encodeURIComponent(loc.lat)}&lon=${encodeURIComponent(
              loc.lon
            )}`,
            { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) }
          );
          if (res.ok) {
            const json = (await res.json()) as {
              ok: boolean;
              pm2_5?: number;
              pm10?: number | null;
              owmAqi?: number | null;
              updatedAt?: string;
              cached?: boolean;
              unavailable?: boolean;
              error?: string;
            };
            if (json.ok && !json.unavailable && typeof json.pm2_5 === "number") {
              return {
                ...convertPm25ToIspu(json.pm2_5),
                pm10: typeof json.pm10 === "number" ? json.pm10 : undefined,
                owmAqi: typeof json.owmAqi === "number" ? json.owmAqi : undefined,
                updatedAt: json.updatedAt,
                cached: Boolean(json.cached),
              };
            }
            return createUnavailableAirQuality(
              json.error ||
                "Data kualitas udara OpenWeatherMap belum tersedia untuk titik ini."
            );
          }
        } catch {
          // Tangani dengan pesan ramah di bawah
        }
        return createUnavailableAirQuality(
          "Tidak dapat menghubungi layanan kualitas udara OpenWeatherMap saat ini. Pemantauan banjir tetap berjalan normal."
        );
      })();

      const trafficFlowPromise = (async (): Promise<TrafficFlowResult> => {
        try {
          const res = await authFetch(
            `/api/traffic-flow?lat=${encodeURIComponent(loc.lat)}&lon=${encodeURIComponent(
              loc.lon
            )}`,
            { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) }
          );
          if (res.ok) {
            const json = (await res.json()) as {
              ok: boolean;
              currentSpeed?: number;
              freeFlowSpeed?: number;
              currentTravelTime?: number | null;
              freeFlowTravelTime?: number | null;
              confidence?: number | null;
              roadClosure?: boolean;
              updatedAt?: string;
              cached?: boolean;
              unavailable?: boolean;
              error?: string;
            };
            if (
              json.ok &&
              !json.unavailable &&
              typeof json.currentSpeed === "number" &&
              typeof json.freeFlowSpeed === "number"
            ) {
              return classifyTrafficFlow({
                currentSpeed: json.currentSpeed,
                freeFlowSpeed: json.freeFlowSpeed,
                currentTravelTime: json.currentTravelTime,
                freeFlowTravelTime: json.freeFlowTravelTime,
                confidence: json.confidence,
                roadClosure: json.roadClosure,
                updatedAt: json.updatedAt,
                cached: json.cached,
              });
            }
            return createUnavailableTrafficFlow(
              json.error ||
                "Data kecepatan lalu lintas TomTom belum tersedia untuk titik ini."
            );
          }
        } catch {
          // Tangani dengan pesan ramah di bawah
        }
        return createUnavailableTrafficFlow(
          "Tidak dapat menghubungi layanan kecepatan lalu lintas TomTom saat ini."
        );
      })();

      const [inaRes, pbRes, trafficRes, aqRes] = await Promise.all([
        inaRiskPromise,
        petaBencanaPromise,
        trafficFlowPromise,
        airQualityPromise,
      ]);

      if (fetchId !== activeFetchIdRef.current) return;

      setInaRisk(inaRes);
      setTrafficFlow(trafficRes);
      setAirQuality(aqRes);
      setAllReports(pbRes.reports);
      setTotalIndonesiaReports(pbRes.total);
      setPetaBencanaError(pbRes.unavailable ? pbRes.errorMessage : null);
      setPetaBencanaCached(pbRes.cached);
      setLastCheckedAt(new Date());
      setIsLoadingData(false);
    },
    []
  );

  const runAiNewsCheck = useCallback(
    async (loc: SearchLocation, demoActive: boolean, forceRefresh = false) => {
      const aiFetchId = ++activeAiFetchIdRef.current;
      setIsAiLoading(true);
      setAiError(null);
      if (!forceRefresh) {
        setAiResult(null);
      }

      if (demoActive) {
        const demo = getDemoDataForLocation(loc.shortName, loc.lat, loc.lon);
        setTimeout(() => {
          if (aiFetchId !== activeAiFetchIdRef.current) return;
          setAiResult(demo.aiResult);
          setIsAiLoading(false);
        }, 300);
        return;
      }

      try {
        const res = await authFetch("/api/cek-berita-ai", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            locationName: loc.shortName,
            lat: loc.lat,
            lon: loc.lon,
            force: forceRefresh,
          }),
          signal: AbortSignal.timeout(28000),
        });

        const json = (await res.json()) as {
          ok: boolean;
          error?: string;
          location?: string;
          checkedAt?: string;
          summary?: AiNewsResult["summary"];
          sources?: AiNewsResult["sources"];
        };

        if (aiFetchId !== activeAiFetchIdRef.current) return;

        if (!res.ok || !json.ok || !json.summary) {
          setAiError(
            json.error || "Gagal memuat ringkasan berita banjir terbaru dari layanan AI."
          );
          return;
        }

        setAiResult({
          location: json.location || loc.shortName,
          checkedAt: json.checkedAt || new Date().toISOString(),
          summary: json.summary,
          sources: json.sources ?? [],
        });
      } catch {
        if (aiFetchId !== activeAiFetchIdRef.current) return;
        setAiError(
          "Waktu tunggu habis atau koneksi ke layanan AI terganggu. Klik Perbarui untuk mencoba lagi."
        );
      } finally {
        if (aiFetchId === activeAiFetchIdRef.current) {
          setIsAiLoading(false);
        }
      }
    },
    []
  );

  // Check auth status on initial load
  useEffect(() => {
    let active = true;
    const checkStatus = async () => {
      try {
        const res = await fetch("/api/auth/status", {
          signal: AbortSignal.timeout(5000),
        });
        if (!active) return;
        if (res.ok) {
          const json = (await res.json()) as {
            ok: boolean;
            mode?: "env" | "claimed" | "setup";
            authenticated?: boolean;
            username?: string;
          };
          const resolvedMode = json.mode ?? "env";
          setAuthMode(resolvedMode);
          if (json.authenticated && json.username) {
            setCurrentUsername(json.username);
            setAuthStatus("authenticated");
          } else if (resolvedMode === "setup") {
            setAuthStatus("setup");
          } else {
            setAuthStatus("login");
          }
          return;
        }
      } catch {
        // Fallback ke halaman login
      }
      if (active) setAuthStatus("login");
    };
    checkStatus();

    setUnauthorizedListener(() => {
      setAuthToken(null);
      setCurrentUsername(null);
      setAuthStatus("login");
    });

    return () => {
      active = false;
      setUnauthorizedListener(null);
    };
  }, []);

  // Muat data peta & jalankan cek berita AI otomatis setelah pengguna login atau lokasi berubah
  useEffect(() => {
    if (authStatus !== "authenticated") return;
    fetchFloodData(currentLocation, isDemoMode);
    runAiNewsCheck(currentLocation, isDemoMode, false);
  }, [authStatus, currentLocation, isDemoMode, fetchFloodData, runAiNewsCheck]);

  const handleAuthenticated = useCallback((token: string, username: string) => {
    setAuthToken(token);
    setCurrentUsername(username);
    setAuthStatus("authenticated");
  }, []);

  const handleLogout = useCallback(async () => {
    try {
      await authFetch("/api/auth/logout", { method: "POST" });
    } catch {
      // Tetap lanjutkan logout lokal
    }
    setAuthToken(null);
    setCurrentUsername(null);
    setAuthStatus("login");
  }, []);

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
      if (typeof window !== "undefined" && window.innerWidth < 1024) {
        window.scrollTo({ top: 0, behavior: "smooth" });
      }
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

  const handleCheckAiNews = useCallback(() => {
    runAiNewsCheck(currentLocation, isDemoMode, true);
  }, [currentLocation, isDemoMode, runAiNewsCheck]);

  const handlePickMapPoint = useCallback(
    async (lat: number, lon: number) => {
      const pickId = ++activePickIdRef.current;
      setIsLoadingData(true);
      let label = `Titik Peta (${lat.toFixed(4)}, ${lon.toFixed(4)})`;
      try {
        const revRes = await fetch(
          `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lon}`,
          { signal: AbortSignal.timeout(2800) }
        );
        if (revRes.ok) {
          const revData = (await revRes.json()) as { display_name?: string };
          if (revData.display_name) {
            label = formatShortLocationName(revData.display_name);
          }
        }
      } catch {
        // Gunakan label koordinat jika reverse geocoding tidak merespons
      }

      if (pickId !== activePickIdRef.current) return;

      handleSelectLocation({
        name: label,
        shortName: label,
        lat,
        lon,
      });
    },
    [handleSelectLocation]
  );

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
    const trafficText =
      trafficFlow && !trafficFlow.unavailable
        ? `${trafficFlow.status} · ${trafficFlow.currentSpeedKmh} km/jam (normal ${trafficFlow.freeFlowSpeedKmh} km/jam)`
        : "Tidak tersedia";
    const airText =
      airQuality && !airQuality.unavailable
        ? `ISPU ${airQuality.ispuValue} (${airQuality.category}) · PM2.5 ${airQuality.pm25.toFixed(1)} µg/m³`
        : "Tidak tersedia";
    const reportText = petaBencanaError
      ? "Tidak tersedia"
      : `${filteredReports.length} laporan aktif (radius ${radiusKm} km)`;

    const summaryText = [
      `Info CekBanjir ID — ${currentLocation.shortName}`,
      `Koordinat: ${currentLocation.lat.toFixed(5)}, ${currentLocation.lon.toFixed(5)}`,
      `Kerawanan inaRISK: ${riskText}`,
      `Lalu Lintas (TomTom): ${trafficText}`,
      `Kualitas Udara (ISPU KLH): ${airText}`,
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
    airQuality,
    currentLocation,
    filteredReports.length,
    inaRisk,
    isDemoMode,
    lastCheckedAt,
    petaBencanaError,
    radiusKm,
    trafficFlow,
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
        const res = await authFetch(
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
      instansi: "Pusat Riset Teknologi Transportasi - BRIN",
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

  if (authStatus === "loading") {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="flex flex-col items-center gap-3 text-slate-600">
          <img
            src="/assets/aistudio/cekbanjir_favicon_ebf60fa3.png"
            alt="Logo CekBanjir ID"
            referrerPolicy="no-referrer"
            className="h-12 w-12 object-contain animate-pulse"
          />
          <span className="text-xs font-medium">Memeriksa sesi...</span>
        </div>
      </div>
    );
  }

  if (authStatus !== "authenticated") {
    return (
      <LoginPage
        mode={authStatus === "setup" ? "setup" : authMode === "setup" ? "env" : authMode}
        onAuthenticated={handleAuthenticated}
      />
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      {/* Compact Header */}
      <header className="h-14 bg-white border-b border-slate-200 px-3 sm:px-6 flex items-center justify-between gap-2 sm:gap-4 shrink-0 z-30">
        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
          <img
            src="/assets/aistudio/Logo_BRIN_9a044316.png"
            alt="Logo BRIN - Badan Riset dan Inovasi Nasional"
            referrerPolicy="no-referrer"
            className="h-6 sm:h-7 w-auto object-contain shrink-0"
          />
          <span className="h-6 w-px bg-slate-200 shrink-0" aria-hidden="true" />
          <img
            src="/assets/aistudio/cekbanjir_favicon_ebf60fa3.png"
            alt="Logo CekBanjir ID"
            referrerPolicy="no-referrer"
            className="h-8 w-8 sm:h-9 sm:w-9 object-contain shrink-0"
          />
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
            <span className="hidden sm:inline text-xs font-medium text-slate-600 whitespace-nowrap">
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

          {/* Change Password */}
          <button
            type="button"
            onClick={() => setShowChangePassword(true)}
            title="Ganti password"
            aria-label="Ganti password akun"
            className="h-8 px-2.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <KeyRound className="w-3.5 h-3.5 text-slate-600" />
            <span className="hidden md:inline">Password</span>
          </button>

          {/* Logout */}
          <button
            type="button"
            onClick={handleLogout}
            title={currentUsername ? `Keluar (${currentUsername})` : "Keluar"}
            aria-label="Keluar dari aplikasi"
            className="h-8 px-2.5 rounded-lg border border-slate-200 bg-white hover:bg-red-50 hover:border-red-200 hover:text-red-700 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Keluar</span>
          </button>
        </div>
      </header>

      {/* Main Split Workspace: Left Panel (collapsible like Google Maps) + Map */}
      <main
        className={`relative flex-1 flex flex-col lg:grid lg:min-h-0 lg:h-[calc(100vh-3.5rem-2.25rem)] ${
          isSidebarOpen ? "lg:grid-cols-[440px_1fr]" : "lg:grid-cols-[1fr]"
        }`}
      >
        {/* Sidebar / Control & Results Panel */}
        {isSidebarOpen && (
          <aside className="contents lg:block bg-slate-50 lg:border-r border-slate-200 lg:overflow-y-auto lg:p-4 lg:space-y-4">
            {/* Mobile-only top block: Search stays at very top (order-1), above the Map (order-2) */}
            <div className="order-1 p-3 pb-2 bg-slate-50 border-b border-slate-200/80 space-y-2.5 lg:p-0 lg:pb-0 lg:border-b-0 lg:space-y-4">
              <div className="flex lg:hidden items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-700 truncate">
                  Pencarian &amp; Status Wilayah
                </span>
                <button
                  type="button"
                  onClick={() => setIsSidebarOpen(false)}
                  aria-label="Sembunyikan panel pencarian dan info"
                  className="h-7 px-2.5 rounded-lg bg-white border border-slate-200 shadow-xs text-slate-700 hover:bg-slate-100 text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <ChevronUp className="w-3.5 h-3.5" />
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
            </div>

            {/* Detail Status, AI News & Info block: order-3 below Map on mobile, directly under Search on desktop */}
            <div className="order-3 p-4 pt-3 bg-slate-50 space-y-4 lg:p-0">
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
                trafficFlow={trafficFlow}
                airQuality={airQuality}
                petaBencana={petaBencanaResult}
                radiusKm={radiusKm}
                onChangeRadius={setRadiusKm}
                selectedReportId={selectedReportId}
                onSelectReport={handleSelectReport}
                onEnableMapLayer={handleEnableMapLayer}
                showTrafficLayer={showTrafficLayer}
                onToggleTrafficLayer={setShowTrafficLayer}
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
            </div>
          </aside>
        )}

        {/* Google Maps-style Minimize Side Panel Tab (<) on Desktop */}
        {isSidebarOpen && (
          <div className="hidden lg:flex items-center absolute left-[440px] top-1/2 -translate-y-1/2 z-[450] group pointer-events-none">
            <button
              type="button"
              onClick={() => setIsSidebarOpen(false)}
              aria-label="Sembunyikan panel samping"
              className="pointer-events-auto w-6 h-12 bg-white hover:bg-slate-50 border border-l-0 border-slate-200 rounded-r-lg shadow-[2px_1px_8px_rgba(15,23,42,0.14)] flex items-center justify-center text-slate-600 hover:text-slate-900 transition-colors cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="ml-2 px-2.5 py-1 rounded-md bg-slate-900 text-white text-xs font-medium whitespace-nowrap shadow-md opacity-0 group-hover:opacity-100 transition-opacity duration-150">
              Ciutkan panel samping
            </span>
          </div>
        )}

        {/* Interactive Map Area (placed near top on mobile: order-2 right below search) */}
        <section
          ref={mapSectionRef}
          className={`order-2 lg:order-none ${
            isSidebarOpen
              ? "h-[290px] sm:h-[340px]"
              : "h-[calc(100vh-3.5rem-2.5rem)] min-h-[480px]"
          } lg:h-full w-full relative border-b lg:border-b-0 border-slate-200`}
          aria-label="Peta Interaktif Pemantauan Banjir"
        >
          {/* Google Maps-style Expand Side Panel Tab (>) when collapsed */}
          {!isSidebarOpen && (
            <div className="absolute left-0 top-1/2 -translate-y-1/2 z-[450] flex items-center group pointer-events-none">
              <button
                type="button"
                onClick={() => setIsSidebarOpen(true)}
                aria-label="Tampilkan panel samping"
                className="pointer-events-auto w-6 h-12 bg-white hover:bg-slate-50 border border-l-0 border-slate-200 rounded-r-lg shadow-[2px_1px_8px_rgba(15,23,42,0.16)] flex items-center justify-center text-slate-600 hover:text-slate-900 transition-colors cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
              <span className="ml-2 px-2.5 py-1 rounded-md bg-slate-900 text-white text-xs font-medium whitespace-nowrap shadow-md opacity-0 group-hover:opacity-100 transition-opacity duration-150">
                Tampilkan panel samping
              </span>
            </div>
          )}

          <FloodMap
            location={currentLocation}
            radiusKm={radiusKm}
            inaRisk={inaRisk}
            trafficFlow={trafficFlow}
            airQuality={airQuality}
            reports={filteredReports}
            selectedReportId={selectedReportId}
            onSelectReport={(id) => setSelectedReportId(id)}
            onPickMapPoint={handlePickMapPoint}
            showInaRiskLayer={showInaRiskLayer}
            onToggleInaRiskLayer={setShowInaRiskLayer}
            inaRiskOpacity={inaRiskOpacity}
            onChangeInaRiskOpacity={setInaRiskOpacity}
            showTrafficLayer={showTrafficLayer}
            onToggleTrafficLayer={setShowTrafficLayer}
          />
        </section>
      </main>

      {/* Compact Attribution Footer */}
      <footer className="h-auto lg:h-9 bg-white border-t border-slate-200 px-4 py-2 lg:py-0 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-center text-[11px] text-slate-500 shrink-0">
        <span>Pusat Riset Teknologi Transportasi · BRIN</span>
        <span className="hidden sm:inline" aria-hidden="true">
          ·
        </span>
        <span>
          Banjir: inaRISK BNPB &amp; PetaBencana.id | Lalu Lintas: TomTom |
          Udara: OpenWeatherMap | Peta: OpenStreetMap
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
          trafficStatus:
            trafficFlow && !trafficFlow.unavailable ? trafficFlow.status : undefined,
          trafficSpeedKmh:
            trafficFlow && !trafficFlow.unavailable
              ? trafficFlow.currentSpeedKmh
              : undefined,
          ispuValue:
            airQuality && !airQuality.unavailable ? airQuality.ispuValue : undefined,
          ispuCategory:
            airQuality && !airQuality.unavailable ? airQuality.category : undefined,
          pm25: airQuality && !airQuality.unavailable ? airQuality.pm25 : undefined,
          isDemoMode,
        }}
      />
      {showChangePassword && (
        <ChangePasswordModal
          username={currentUsername}
          authMode={authMode}
          onClose={() => setShowChangePassword(false)}
        />
      )}
    </div>
  );
}
