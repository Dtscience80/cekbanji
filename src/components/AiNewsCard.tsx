import { ExternalLink, Newspaper, RefreshCw } from "lucide-react";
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
  const hasStructuredPoints =
    result &&
    (result.summary.statusTerkini ||
      result.summary.sumberWaktu ||
      result.summary.saranMitigasi);

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
      <div className="space-y-1">
        <div className="text-xs font-medium text-slate-500">
          Pemantauan Berita & Laporan Harian (Google Search Grounding)
        </div>
        <button
          type="button"
          onClick={onCheckNews}
          disabled={isLoading}
          className="w-full h-11 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-65 text-white text-sm font-semibold transition-colors flex items-center justify-center gap-2 cursor-pointer"
        >
          {isLoading ? (
            <>
              <RefreshCw className="w-4 h-4 animate-spin shrink-0" />
              <span>Mencari Berita Banjir Terkini...</span>
            </>
          ) : (
            <>
              <Newspaper className="w-4 h-4 shrink-0" />
              <span>Cek Info &amp; Berita Banjir Hari Ini (AI)</span>
            </>
          )}
        </button>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800 leading-relaxed">
          {error}
        </div>
      )}

      {isLoading && (
        <div className="space-y-2.5 pt-1">
          <div className="h-4 w-3/4 bg-slate-100 rounded animate-pulse" />
          <div className="h-12 w-full bg-slate-100 rounded-lg animate-pulse" />
          <div className="h-12 w-full bg-slate-100 rounded-lg animate-pulse" />
        </div>
      )}

      {!isLoading && result && (
        <div className="pt-2 border-t border-slate-100 space-y-3">
          <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
            <span className="font-medium text-slate-700 truncate">
              Ringkasan: {result.location}
            </span>
            <span className="shrink-0">
              {result.isDemo
                ? "Simulasi Demo"
                : formatRelativeTimeId(result.checkedAt)}
            </span>
          </div>

          {hasStructuredPoints ? (
            <div className="space-y-2.5 text-xs leading-relaxed">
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
                Tidak ada tautan eksternal tambahan yang dilampirkan untuk kueri "{locationName}".
              </p>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
