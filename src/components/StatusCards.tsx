import {
  AlertTriangle,
  Car,
  CheckCircle2,
  Download,
  Droplets,
  HelpCircle,
  Layers,
  MapPin,
  RefreshCw,
  ShieldAlert,
  Waves,
  Wind,
} from "lucide-react";
import type {
  AirQualityResult,
  FloodReport,
  InaRiskResult,
  PetaBencanaResult,
  RadiusKm,
  TrafficFlowResult,
} from "../types/flood";
import { formatRelativeTimeId } from "../utils/geo";

interface StatusCardsProps {
  isLoadingData: boolean;
  isForcingInaRisk: boolean;
  inaRisk: InaRiskResult | null;
  trafficFlow: TrafficFlowResult | null;
  airQuality: AirQualityResult | null;
  petaBencana: PetaBencanaResult | null;
  radiusKm: RadiusKm;
  onChangeRadius: (radius: RadiusKm) => void;
  selectedReportId: string | null;
  onSelectReport: (report: FloodReport) => void;
  onEnableMapLayer: () => void;
  showTrafficLayer: boolean;
  onToggleTrafficLayer: (next: boolean) => void;
  onForceConnectInaRisk: () => void;
  onDownloadInaRiskJson: () => void;
  isDemoMode: boolean;
}

function getRiskTheme(level: InaRiskResult["level"]) {
  switch (level) {
    case "safe":
    case "low":
      return {
        container: "bg-emerald-50/70 border-emerald-200",
        title: "text-emerald-900",
        text: "text-emerald-800",
        icon: CheckCircle2,
        iconColor: "text-emerald-600",
        statusTag: level === "safe" ? "AMAN" : "RENDAH",
      };
    case "medium":
      return {
        container: "bg-amber-50/80 border-amber-200",
        title: "text-amber-950",
        text: "text-amber-900",
        icon: AlertTriangle,
        iconColor: "text-amber-600",
        statusTag: "WASPADA",
      };
    case "high":
      return {
        container: "bg-red-50/80 border-red-200",
        title: "text-red-950",
        text: "text-red-900",
        icon: ShieldAlert,
        iconColor: "text-red-600",
        statusTag: "BAHAYA",
      };
    default:
      return {
        container: "bg-slate-100/80 border-slate-200",
        title: "text-slate-900",
        text: "text-slate-700",
        icon: HelpCircle,
        iconColor: "text-slate-500",
        statusTag: "TIDAK TERSEDIA",
      };
  }
}

export default function StatusCards({
  isLoadingData,
  isForcingInaRisk,
  inaRisk,
  trafficFlow,
  airQuality,
  petaBencana,
  radiusKm,
  onChangeRadius,
  selectedReportId,
  onSelectReport,
  onEnableMapLayer,
  showTrafficLayer,
  onToggleTrafficLayer,
  onForceConnectInaRisk,
  onDownloadInaRiskJson,
  isDemoMode,
}: StatusCardsProps) {
  const riskTheme = getRiskTheme(inaRisk?.level ?? "unavailable");
  const RiskIcon = riskTheme.icon;

  return (
    <div className="space-y-4">
      {/* KARTU 1: TINGKAT KERAWANAN (inaRISK BNPB) */}
      <div
        className={`rounded-xl border p-4 transition-colors ${
          isLoadingData ? "bg-white border-slate-200" : riskTheme.container
        }`}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-0.5">
            <div className="text-xs font-medium text-slate-500">
              Tingkat Kerawanan Historis (inaRISK BNPB)
              {isDemoMode ? " · Simulasi" : ""}
            </div>
            {isLoadingData ? (
              <div className="h-6 w-44 bg-slate-200 rounded animate-pulse mt-1" />
            ) : (
              <h2 className={`text-base font-bold ${riskTheme.title}`}>
                {inaRisk?.label ?? "Memuat status..."}
              </h2>
            )}
          </div>

          {!isLoadingData && (
            <div className="flex items-center gap-1.5 shrink-0">
              <RiskIcon className={`w-5 h-5 ${riskTheme.iconColor}`} />
              <span className={`text-xs font-bold tracking-wide ${riskTheme.title}`}>
                {riskTheme.statusTag}
              </span>
            </div>
          )}
        </div>

        {isLoadingData ? (
          <div className="mt-3 space-y-2">
            <div className="h-3.5 w-full bg-slate-100 rounded animate-pulse" />
            <div className="h-3.5 w-3/4 bg-slate-100 rounded animate-pulse" />
          </div>
        ) : (
          <div className="mt-2.5 space-y-2">
            <p className={`text-xs leading-relaxed ${riskTheme.text}`}>
              {inaRisk?.unavailable
                ? inaRisk.errorMessage ||
                  "Server inaRISK BNPB sedang membatasi akses atau mengalami timeout. Anda tetap dapat melihat zona warna risiko secara visual pada peta interaktif atau menggunakan Cek Berita AI di bawah."
                : inaRisk?.description}
            </p>

            {inaRisk?.unavailable ? (
              <div className="pt-1 space-y-2">
                <button
                  type="button"
                  onClick={onEnableMapLayer}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-sky-700 hover:text-sky-800 underline underline-offset-2 cursor-pointer"
                >
                  <Layers className="w-3.5 h-3.5" />
                  <span>Aktifkan Layer Overlay Visual inaRISK di Peta</span>
                </button>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-600 pt-1">
                <span>Nilai Indeks Piksel:</span>
                <span className="font-mono tabular-nums font-semibold text-slate-800">
                  {String(inaRisk?.rawValue ?? "NoData")}
                </span>
                {inaRisk?.serviceName && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono">{inaRisk.serviceName}</span>
                  </>
                )}
                {inaRisk?.cached && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>Cache Grid 110m</span>
                  </>
                )}
              </div>
            )}

            {/* Force Connect & Download inaRISK Controls */}
            <div className="pt-2 border-t border-slate-200/70 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onForceConnectInaRisk}
                disabled={isForcingInaRisk}
                className="h-8 px-3 rounded-lg bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-60 text-slate-800 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 text-sky-600 ${
                    isForcingInaRisk ? "animate-spin" : ""
                  }`}
                />
                <span>
                  {isForcingInaRisk
                    ? "Menghubungkan Server..."
                    : "Konek Server"}
                </span>
              </button>

              {inaRisk && !inaRisk.unavailable && (
                <button
                  type="button"
                  onClick={onDownloadInaRiskJson}
                  className="h-8 px-3 rounded-lg bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5 text-slate-600" />
                  <span>Unduh JSON</span>
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* KARTU 1A: LALU LINTAS / TRAFFIC (TomTom Flow Segment Data) */}
      <div
        className={`rounded-xl border p-4 transition-colors ${
          isLoadingData || !trafficFlow
            ? "bg-white border-slate-200"
            : `${trafficFlow.bgClass} ${trafficFlow.borderClass}`
        }`}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-0.5 min-w-0">
            <div
              className={`text-xs font-medium flex items-center gap-1.5 ${
                !isLoadingData && trafficFlow?.status === "Ditutup"
                  ? "text-zinc-300"
                  : "text-slate-500"
              }`}
            >
              <Car className="w-3.5 h-3.5 shrink-0" />
              <span>
                Lalu Lintas Titik Lokasi (TomTom)
                {isDemoMode ? " · Simulasi" : ""}
              </span>
            </div>
            {isLoadingData || !trafficFlow ? (
              <div className="h-6 w-40 bg-slate-200 rounded animate-pulse mt-1" />
            ) : trafficFlow.unavailable ? (
              <h2 className="text-sm font-bold text-slate-800">
                Data Kecepatan Tidak Tersedia
              </h2>
            ) : (
              <div className="flex items-baseline gap-2 flex-wrap pt-0.5">
                <span
                  className={`text-2xl font-extrabold tabular-nums leading-none ${trafficFlow.textClass}`}
                >
                  {trafficFlow.currentSpeedKmh}
                </span>
                <span
                  className={`text-xs font-medium ${
                    trafficFlow.status === "Ditutup"
                      ? "text-zinc-300"
                      : "text-slate-600"
                  }`}
                >
                  km/jam
                </span>
              </div>
            )}
          </div>

          {!isLoadingData && trafficFlow && (
            <span
              className={`px-2.5 py-1 rounded-full text-[11px] font-bold tracking-wide whitespace-nowrap shrink-0 ${trafficFlow.badgeClass}`}
            >
              {trafficFlow.status}
            </span>
          )}
        </div>

        {isLoadingData || !trafficFlow ? (
          <div className="mt-3 space-y-2">
            <div className="h-3.5 w-full bg-slate-100 rounded animate-pulse" />
            <div className="h-3.5 w-2/3 bg-slate-100 rounded animate-pulse" />
          </div>
        ) : trafficFlow.unavailable ? (
          <div className="mt-2 space-y-2">
            <p className="text-xs text-slate-600 leading-relaxed">
              {trafficFlow.errorMessage ||
                "Data kecepatan lalu lintas TomTom belum tersedia untuk titik ini."}
            </p>
            <button
              type="button"
              onClick={() => onToggleTrafficLayer(!showTrafficLayer)}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 hover:text-emerald-800 underline underline-offset-2 cursor-pointer"
            >
              <Layers className="w-3.5 h-3.5" />
              <span>
                {showTrafficLayer
                  ? "Sembunyikan Layer Traffic di Peta"
                  : "Tampilkan Layer Traffic di Peta"}
              </span>
            </button>
          </div>
        ) : (
          <div className="mt-2.5 space-y-2">
            <div
              className={`flex flex-wrap items-center gap-x-3 gap-y-1 text-xs ${
                trafficFlow.status === "Ditutup" ? "text-zinc-200" : "text-slate-700"
              }`}
            >
              <span className="inline-flex items-center gap-1">
                <span>Normal:</span>
                <strong className="font-mono tabular-nums">
                  {trafficFlow.freeFlowSpeedKmh} km/jam
                </strong>
              </span>
              {typeof trafficFlow.confidence === "number" && (
                <>
                  <span aria-hidden="true" className="opacity-50">
                    ·
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span>Akurasi:</span>
                    <strong className="font-mono tabular-nums">
                      {Math.round(trafficFlow.confidence * 100)}%
                    </strong>
                  </span>
                </>
              )}
              {trafficFlow.cached && (
                <>
                  <span aria-hidden="true" className="opacity-50">
                    ·
                  </span>
                  <span className="text-[11px] opacity-80">Cache 1 mnt</span>
                </>
              )}
            </div>

            <p
              className={`text-xs leading-relaxed ${
                trafficFlow.status === "Ditutup"
                  ? "text-zinc-300"
                  : trafficFlow.textClass
              }`}
            >
              {trafficFlow.advice}
            </p>

            <div className="pt-1.5 border-t border-slate-200/70 flex items-center gap-2">
              <button
                type="button"
                onClick={() => onToggleTrafficLayer(!showTrafficLayer)}
                className="h-8 px-3 rounded-lg bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Car className="w-3.5 h-3.5 text-emerald-600" />
                <span>
                  {showTrafficLayer ? "Matikan Layer Traffic" : "Aktifkan Layer Traffic"}
                </span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* KARTU 1B: KUALITAS UDARA & ISPU INDONESIA (KLH / OpenWeatherMap) */}
      <div
        className={`rounded-xl border p-4 transition-colors ${
          isLoadingData || !airQuality
            ? "bg-white border-slate-200"
            : `${airQuality.bgClass} ${airQuality.borderClass}`
        }`}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-0.5 min-w-0">
            <div
              className={`text-xs font-medium flex items-center gap-1.5 ${
                !isLoadingData && airQuality?.category === "Berbahaya"
                  ? "text-zinc-300"
                  : "text-slate-500"
              }`}
            >
              <Wind className="w-3.5 h-3.5 shrink-0" />
              <span>
                Kualitas Udara &amp; ISPU (KLH)
                {isDemoMode ? " · Simulasi" : ""}
              </span>
            </div>
            {isLoadingData || !airQuality ? (
              <div className="h-6 w-40 bg-slate-200 rounded animate-pulse mt-1" />
            ) : airQuality.unavailable ? (
              <h2 className="text-sm font-bold text-slate-800">
                Data Udara Tidak Tersedia
              </h2>
            ) : (
              <div className="flex items-baseline gap-2 flex-wrap pt-0.5">
                <span
                  className={`text-2xl font-extrabold tabular-nums leading-none ${airQuality.textClass}`}
                >
                  {airQuality.ispuValue}
                </span>
                <span
                  className={`text-xs font-medium ${
                    airQuality.category === "Berbahaya"
                      ? "text-zinc-300"
                      : "text-slate-600"
                  }`}
                >
                  ISPU
                </span>
              </div>
            )}
          </div>

          {!isLoadingData && airQuality && (
            <span
              className={`px-2.5 py-1 rounded-full text-[11px] font-bold tracking-wide whitespace-nowrap shrink-0 ${airQuality.badgeClass}`}
            >
              {airQuality.category}
            </span>
          )}
        </div>

        {isLoadingData || !airQuality ? (
          <div className="mt-3 space-y-2">
            <div className="h-3.5 w-full bg-slate-100 rounded animate-pulse" />
            <div className="h-3.5 w-2/3 bg-slate-100 rounded animate-pulse" />
          </div>
        ) : airQuality.unavailable ? (
          <p className="mt-2 text-xs text-slate-600 leading-relaxed">
            {airQuality.errorMessage ||
              "Data kualitas udara OpenWeatherMap belum tersedia saat ini. Fitur pemantauan banjir inaRISK tetap berjalan normal."}
          </p>
        ) : (
          <div className="mt-2.5 space-y-2">
            <div
              className={`flex flex-wrap items-center gap-x-3 gap-y-1 text-xs ${
                airQuality.category === "Berbahaya"
                  ? "text-zinc-200"
                  : "text-slate-700"
              }`}
            >
              <span className="inline-flex items-center gap-1">
                <span>PM2.5:</span>
                <strong className="font-mono tabular-nums">
                  {airQuality.pm25.toFixed(1)} µg/m³
                </strong>
              </span>
              {airQuality.pm10 !== undefined && (
                <>
                  <span aria-hidden="true" className="opacity-50">
                    ·
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span>PM10:</span>
                    <strong className="font-mono tabular-nums">
                      {airQuality.pm10.toFixed(1)} µg/m³
                    </strong>
                  </span>
                </>
              )}
              {airQuality.cached && (
                <>
                  <span aria-hidden="true" className="opacity-50">
                    ·
                  </span>
                  <span className="text-[11px] opacity-80">Cache 5 mnt</span>
                </>
              )}
            </div>

            <p
              className={`text-xs leading-relaxed ${
                airQuality.category === "Berbahaya"
                  ? "text-zinc-300"
                  : airQuality.textClass
              }`}
            >
              {airQuality.healthAdvice}
            </p>
          </div>
        )}
      </div>

      {/* KARTU 2: LAPORAN BANJIR AKTIF TERDEKAT (PetaBencana.id) */}
      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
          <div>
            <div className="text-xs font-medium text-slate-500">
              Laporan Banjir Aktif Terdekat (PetaBencana.id)
              {isDemoMode ? " · Simulasi" : ""}
            </div>
            <h2 className="text-base font-bold text-slate-900 mt-0.5 flex items-center gap-1.5">
              <Waves className="w-4 h-4 text-sky-600 shrink-0" />
              {isLoadingData ? (
                <span>Memeriksa laporan 72 jam terakhir...</span>
              ) : petaBencana?.unavailable ? (
                <span>Data Real-Time Tidak Tersedia</span>
              ) : (
                <span className="tabular-nums">
                  {petaBencana?.reports.length ?? 0} Laporan dalam {radiusKm} km
                </span>
              )}
            </h2>
          </div>

          {/* Radius Filter Buttons */}
          <div
            className="inline-flex items-center p-0.5 bg-slate-100 rounded-lg border border-slate-200"
            role="group"
            aria-label="Filter radius laporan"
          >
            {([2, 5, 10] as RadiusKm[]).map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => onChangeRadius(r)}
                className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors tabular-nums whitespace-nowrap shrink-0 cursor-pointer ${
                  radiusKm === r
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {r} km
              </button>
            ))}
          </div>
        </div>

        {/* Body Kartu PetaBencana */}
        {isLoadingData ? (
          <div className="mt-3 space-y-2.5">
            <div className="h-14 w-full bg-slate-100 rounded-lg animate-pulse" />
            <div className="h-14 w-full bg-slate-100 rounded-lg animate-pulse" />
          </div>
        ) : petaBencana?.unavailable ? (
          <div className="mt-3 rounded-lg bg-slate-50 border border-slate-200 p-3 text-xs text-slate-700 leading-relaxed">
            {petaBencana.errorMessage ||
              "Server PetaBencana.id sedang membatasi akses atau mengalami timeout (8 detik). Gunakan tombol Cek Info & Berita Banjir Hari Ini (AI) di bawah untuk memantau kabar genangan terbaru."}
          </div>
        ) : petaBencana && petaBencana.reports.length > 0 ? (
          <div className="mt-3 space-y-2 max-h-64 overflow-y-auto pr-0.5">
            {petaBencana.reports.map((report) => {
              const isSelected = report.id === selectedReportId;
              const depthBadgeClass =
                report.severity === "high"
                  ? "text-red-700"
                  : report.severity === "medium"
                  ? "text-amber-700"
                  : "text-sky-700";

              return (
                <button
                  key={report.id}
                  type="button"
                  onClick={() => onSelectReport(report)}
                  className={`w-full text-left rounded-lg border p-3 transition-colors cursor-pointer ${
                    isSelected
                      ? "bg-sky-50/70 border-sky-300"
                      : "bg-slate-50/60 border-slate-200 hover:bg-slate-100/70"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="text-xs font-bold text-slate-900 leading-snug">
                      {report.title}
                    </div>
                    <span className="text-xs font-mono tabular-nums font-semibold text-slate-700 shrink-0">
                      {report.distanceKm.toFixed(2)} km
                    </span>
                  </div>

                  {report.waterDepthCm !== undefined && (
                    <div
                      className={`mt-1 text-xs font-semibold flex items-center gap-1 ${depthBadgeClass}`}
                    >
                      <Droplets className="w-3.5 h-3.5 shrink-0" />
                      <span className="tabular-nums">
                        Estimasi Tinggi Air: {report.waterDepthCm} cm
                      </span>
                    </div>
                  )}

                  <p className="mt-1 text-xs text-slate-600 line-clamp-2 leading-relaxed">
                    {report.text}
                  </p>

                  <div className="mt-1.5 flex items-center gap-1.5 text-[11px] text-slate-500">
                    <span>{formatRelativeTimeId(report.createdAt)}</span>
                    <span aria-hidden="true">·</span>
                    <span className="truncate">{report.source}</span>
                    <span aria-hidden="true">·</span>
                    <span className="text-sky-700 font-medium inline-flex items-center gap-0.5 shrink-0">
                      <MapPin className="w-3 h-3" />
                      Lihat di peta
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        ) : (
          <div className="mt-3 rounded-lg bg-emerald-50/60 border border-emerald-200 p-3 text-xs text-emerald-900 leading-relaxed">
            Tidak ada laporan banjir aktif dalam radius{" "}
            <span className="font-semibold tabular-nums">{radiusKm} km</span> selama 72
            jam terakhir (dari total{" "}
            <span className="font-mono tabular-nums">
              {petaBencana?.totalIndonesiaReports ?? 0}
            </span>{" "}
            laporan nasional).
          </div>
        )}
      </div>
    </div>
  );
}
