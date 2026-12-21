import { Car, ExternalLink, Newspaper, RefreshCw, Waves, Wind } from "lucide-react";
import type { AiNewsResult } from "../types/flood";
import { formatRelativeTimeId } from "../utils/geo";

interface AiNewsCardProps {
  locationName: string;
  isLoading: boolean;
  result: AiNewsResult | null;
  error: string | null;
  onCheckNews: () => void;
}

export default function AiNewsCard({
  locationName,
  isLoading,
  result,
  error,
  onCheckNews,
}: AiNewsCardProps) {
  const hasBalancedTopics =
    result && (result.summary.banjir || result.summary.traffic || result.summary.udara);

  const hasLegacyPoints =
    result &&
    !hasBalancedTopics &&
    (result.summary.statusTerkini ||
      result.summary.sumberWaktu ||
      result.summary.saranMitigasi);

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="text-xs font-medium text-slate-500">
            Pemantauan Berita &amp; Info Harian (Google Search AI)
          </div>
          <h2 className="text-sm font-bold text-slate-900 mt-0.5 flex items-center gap-1.5">
            <Newspaper className="w-4 h-4 text-sky-600 shrink-0" />
            <span className="truncate">Info Harian: Banjir, Traffic &amp; Udara</span>
          </h2>
        </div>

        <button
          type="button"
          onClick={onCheckNews}
          disabled={isLoading}
          className="h-8 px-3 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? "animate-spin" : ""}`} />
          <span>{isLoading ? "Memuat..." : "Perbarui"}</span>
        </button>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800 leading-relaxed">
          {error}
        </div>
      )}

      {isLoading && (
        <div className="space-y-2.5 pt-1">
          <div className="text-xs text-slate-500">
            Mengumpulkan info banjir, lalu lintas &amp; kualitas udara terkini sekitar{" "}
            <span className="font-semibold text-slate-700">{locationName}</span>...
          </div>
          <div className="h-14 w-full bg-slate-100 rounded-lg animate-pulse" />
          <div className="h-14 w-full bg-slate-100 rounded-lg animate-pulse" />
          <div className="h-14 w-full bg-slate-100 rounded-lg animate-pulse" />
        </div>
      )}

      {!isLoading && result && (
        <div className="pt-2 border-t border-slate-100 space-y-3">
          <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
            <span className="font-medium text-slate-700 truncate">
              Wilayah: {result.location}
            </span>
            <span className="shrink-0 tabular-nums">
              {result.isDemo
                ? "Simulasi Demo"
                : formatRelativeTimeId(result.checkedAt)}
            </span>
          </div>

          {hasBalancedTopics ? (
            <div className="space-y-2 text-xs leading-relaxed">
              {result.summary.banjir && (
                <div className="rounded-lg bg-sky-50/70 border border-sky-200/80 p-3">
                  <div className="font-bold text-sky-950 mb-0.5 flex items-center gap-1.5">
                    <Waves className="w-3.5 h-3.5 text-sky-600 shrink-0" />
                    <span>1. Banjir &amp; Cuaca</span>
                  </div>
                  <p className="text-slate-700">{result.summary.banjir}</p>
                </div>
              )}
              {result.summary.traffic && (
                <div className="rounded-lg bg-amber-50/70 border border-amber-200/80 p-3">
                  <div className="font-bold text-amber-950 mb-0.5 flex items-center gap-1.5">
                    <Car className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                    <span>2. Lalu Lintas (Traffic)</span>
                  </div>
                  <p className="text-slate-700">{result.summary.traffic}</p>
                </div>
              )}
              {result.summary.udara && (
                <div className="rounded-lg bg-emerald-50/70 border border-emerald-200/80 p-3">
                  <div className="font-bold text-emerald-950 mb-0.5 flex items-center gap-1.5">
                    <Wind className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    <span>3. Kualitas Udara (ISPU)</span>
                  </div>
                  <p className="text-slate-700">{result.summary.udara}</p>
                </div>
              )}
              {result.summary.sumberWaktu && (
                <div className="rounded-lg bg-slate-50 border border-slate-200/80 p-3">
                  <div className="font-bold text-slate-900 mb-0.5">
                    Sumber &amp; Waktu
                  </div>
                  <p className="text-slate-700">{result.summary.sumberWaktu}</p>
                </div>
              )}
              {result.summary.saranMitigasi && (
                <div className="rounded-lg bg-slate-50 border border-slate-200/80 p-3">
                  <div className="font-bold text-slate-900 mb-0.5">
                    Saran Rute &amp; Mitigasi
                  </div>
                  <p className="text-slate-700">{result.summary.saranMitigasi}</p>
                </div>
              )}
            </div>
          ) : hasLegacyPoints ? (
            <div className="space-y-2 text-xs leading-relaxed">
              {result.summary.statusTerkini && (
                <div className="rounded-lg bg-slate-50 border border-slate-200/80 p-3">
                  <div className="font-bold text-slate-900 mb-0.5">
                    1. Status Terkini
                  </div>
                  <p className="text-slate-700">{result.summary.statusTerkini}</p>
                </div>
              )}
              {result.summary.sumberWaktu && (
                <div className="rounded-lg bg-slate-50 border border-slate-200/80 p-3">
                  <div className="font-bold text-slate-900 mb-0.5">
                    2. Sumber &amp; Waktu
                  </div>
                  <p className="text-slate-700">{result.summary.sumberWaktu}</p>
                </div>
              )}
              {result.summary.saranMitigasi && (
                <div className="rounded-lg bg-slate-50 border border-slate-200/80 p-3">
                  <div className="font-bold text-slate-900 mb-0.5">
                    3. Saran Rute &amp; Mitigasi
                  </div>
                  <p className="text-slate-700">{result.summary.saranMitigasi}</p>
                </div>
              )}
            </div>
          ) : (
            <div className="rounded-lg bg-slate-50 border border-slate-200/80 p-3 text-xs text-slate-700 whitespace-pre-line leading-relaxed">
              {result.summary.rawText}
            </div>
          )}

          {/* Grounding Sources */}
          <div className="pt-1">
            <div className="text-xs font-semibold text-slate-700 mb-1.5">
              Sumber Berita &amp; Referensi ({result.sources.length})
            </div>
            {result.sources.length > 0 ? (
              <ul className="space-y-1.5">
                {result.sources.map((src) => (
                  <li key={src.url}>
                    <a
                      href={src.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="group flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white hover:bg-sky-50/60 hover:border-sky-200 px-3 py-2 text-xs transition-colors"
                    >
                      <span className="text-slate-800 group-hover:text-sky-800 font-medium truncate">
                        {src.title}
                      </span>
                      <ExternalLink className="w-3.5 h-3.5 text-slate-400 group-hover:text-sky-600 shrink-0" />
                    </a>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-[11px] text-slate-500">
                Tidak ada tautan eksternal tambahan yang dilampirkan untuk kueri &ldquo;{locationName}&rdquo;.
              </p>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
