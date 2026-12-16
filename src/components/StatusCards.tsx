import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Droplets,
  HelpCircle,
  Layers,
  MapPin,
  RefreshCw,
  ShieldAlert,
  Waves,
} from "lucide-react";
import type {
  FloodReport,
  InaRiskResult,
  PetaBencanaResult,
  RadiusKm,
} from "../types/flood";
import { formatRelativeTimeId } from "../utils/geo";

interface StatusCardsProps {
  isLoadingData: boolean;
  isForcingInaRisk: boolean;
  inaRisk: InaRiskResult | null;
  petaBencana: PetaBencanaResult | null;
  radiusKm: RadiusKm;
  onChangeRadius: (radius: RadiusKm) => void;
  selectedReportId: string | null;
  onSelectReport: (report: FloodReport) => void;
  onEnableMapLayer: () => void;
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
  petaBencana,
  radiusKm,
  onChangeRadius,
  selectedReportId,
  onSelectReport,
  onEnableMapLayer,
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
                    ? "Menghubungkan inaRISK..."
                    : "Paksa Konek inaRISK"}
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
