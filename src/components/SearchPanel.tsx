import { useEffect, useRef, useState } from "react";
import {
  Clock,
  LocateFixed,
  MapPin,
  Search,
  Trash2,
  X,
} from "lucide-react";
import type { NominatimSuggestion, SearchLocation } from "../types/flood";
import { QUICK_CHIPS } from "../data/demoData";
import { authFetch } from "../utils/authClient";
import { formatShortLocationName } from "../utils/geo";

interface SearchPanelProps {
  currentLocation: SearchLocation;
  history: SearchLocation[];
  isGpsLoading: boolean;
  gpsError: string | null;
  onSelectLocation: (loc: SearchLocation) => void;
  onUseGps: () => void;
  onClearHistory: () => void;
}

export default function SearchPanel({
  currentLocation,
  history,
  isGpsLoading,
  gpsError,
  onSelectLocation,
  onUseGps,
  onClearHistory,
}: SearchPanelProps) {
  const [query, setQuery] = useState(currentLocation.shortName);
  const [suggestions, setSuggestions] = useState<NominatimSuggestion[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [showDropdown, setShowDropdown] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const skipNextAutocompleteRef = useRef(false);

  // Sinkronkan input teks saat user memilih chip, riwayat, atau GPS
  useEffect(() => {
    skipNextAutocompleteRef.current = true;
    setQuery(currentLocation.shortName);
    setSuggestions([]);
    setShowDropdown(false);
    setSearchError(null);
  }, [currentLocation]);

  // Tutup dropdown saat klik di luar
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setShowDropdown(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // Fetch Nominatim autocomplete (debounce 450ms, tanpa custom User-Agent di browser)
  useEffect(() => {
    if (skipNextAutocompleteRef.current) {
      skipNextAutocompleteRef.current = false;
      return;
    }

    const trimmed = query.trim();
    if (trimmed.length < 3) {
      setSuggestions([]);
      setShowDropdown(false);
      setSearchError(null);
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setIsSearching(true);
      setSearchError(null);
      try {
        const directUrl = `https://nominatim.openstreetmap.org/search?format=json&countrycodes=id&addressdetails=1&limit=5&q=${encodeURIComponent(
          trimmed
        )}`;
        const timeoutId = setTimeout(() => controller.abort(), 8000);
        let data: NominatimSuggestion[] = [];

        try {
          const res = await fetch(directUrl, { signal: controller.signal });
          clearTimeout(timeoutId);
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          data = (await res.json()) as NominatimSuggestion[];
        } catch {
          clearTimeout(timeoutId);
          // Fallback ke backend proxy jika browser dibatasi
          const proxyRes = await authFetch(
            `/api/nominatim?q=${encodeURIComponent(trimmed)}`,
            { signal: AbortSignal.timeout(8000) }
          );
          if (proxyRes.ok) {
            const proxyJson = (await proxyRes.json()) as {
              ok: boolean;
              results?: NominatimSuggestion[];
            };
            data = proxyJson.results ?? [];
          }
        }

        setSuggestions(data);
        setShowDropdown(true);
      } catch {
        setSearchError("Pencarian alamat sedang lambat. Coba tekan Enter atau pilih contoh lokasi.");
      } finally {
        setIsSearching(false);
      }
    }, 450);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  const handleSelectSuggestion = (item: NominatimSuggestion) => {
    const lat = parseFloat(item.lat);
    const lon = parseFloat(item.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return;

    const shortName = formatShortLocationName(item.display_name);
    skipNextAutocompleteRef.current = true;
    setQuery(shortName);
    setShowDropdown(false);
    setSuggestions([]);
    onSelectLocation({
      name: item.display_name,
      shortName,
      lat,
      lon,
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = query.trim();
    if (!trimmed) return;

    // Jika sudah ada saran teratas yang cocok, pakai langsung
    if (suggestions.length > 0 && showDropdown) {
      handleSelectSuggestion(suggestions[0]);
      return;
    }

    setIsSearching(true);
    setSearchError(null);
    try {
      const directUrl = `https://nominatim.openstreetmap.org/search?format=json&countrycodes=id&addressdetails=1&limit=5&q=${encodeURIComponent(
        trimmed
      )}`;
      let data: NominatimSuggestion[] = [];
      try {
        const res = await fetch(directUrl, {
          signal: AbortSignal.timeout(8000),
        });
        if (!res.ok) throw new Error("Direct Nominatim failed");
        data = (await res.json()) as NominatimSuggestion[];
      } catch {
        const proxyRes = await authFetch(
          `/api/nominatim?q=${encodeURIComponent(trimmed)}`,
          { signal: AbortSignal.timeout(8000) }
        );
        if (proxyRes.ok) {
          const proxyJson = (await proxyRes.json()) as {
            ok: boolean;
            results?: NominatimSuggestion[];
          };
          data = proxyJson.results ?? [];
        }
      }

      if (data.length === 0) {
        setSearchError(
          `Lokasi "${trimmed}" tidak ditemukan di Indonesia. Coba tambah nama kota/kecamatan.`
        );
        return;
      }

      if (data.length === 1) {
        handleSelectSuggestion(data[0]);
      } else {
        setSuggestions(data);
        setShowDropdown(true);
      }
    } catch {
      setSearchError("Gagal menghubungi server pencarian alamat (timeout).");
    } finally {
      setIsSearching(false);
    }
  };

  return (
    <section className="space-y-3" ref={wrapperRef}>
      <form onSubmit={handleSubmit} className="relative">
        <label htmlFor="location-search" className="sr-only">
          Cari alamat, jalan, kelurahan, atau kecamatan di Indonesia
        </label>
        <div className="flex gap-2">
          <div className="relative flex-1 min-w-0">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              id="location-search"
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onFocus={() => {
                if (suggestions.length > 0) setShowDropdown(true);
              }}
              placeholder="Ketik jalan, kelurahan, atau kecamatan..."
              className="w-full h-11 pl-9 pr-8 text-sm bg-white border border-slate-300 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-600 transition-colors"
            />
            {query && (
              <button
                type="button"
                onClick={() => {
                  setQuery("");
                  setSuggestions([]);
                  setShowDropdown(false);
                }}
                aria-label="Bersihkan pencarian"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-1"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <button
            type="submit"
            disabled={isSearching}
            className="h-11 px-4 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-60 text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isSearching ? "Mencari..." : "Cek"}
          </button>
        </div>

        {/* Autocomplete Dropdown */}
        {showDropdown && (
          <div className="absolute left-0 right-0 top-full mt-1.5 bg-white border border-slate-200 rounded-xl shadow-lg z-30 overflow-hidden">
            {suggestions.length === 0 ? (
              <div className="px-3.5 py-3 text-xs text-slate-500">
                Tidak ada saran alamat yang cocok.
              </div>
            ) : (
              <ul className="divide-y divide-slate-100 max-h-60 overflow-y-auto">
                {suggestions.map((item) => (
                  <li key={item.place_id}>
                    <button
                      type="button"
                      onClick={() => handleSelectSuggestion(item)}
                      className="w-full text-left px-3.5 py-2.5 hover:bg-slate-50 transition-colors flex items-start gap-2.5 cursor-pointer"
                    >
                      <MapPin className="w-4 h-4 text-sky-600 mt-0.5 shrink-0" />
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-slate-900 truncate">
                          {formatShortLocationName(item.display_name)}
                        </div>
                        <div className="text-xs text-slate-500 line-clamp-1">
                          {item.display_name}
                        </div>
                      </div>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </form>

      {/* GPS Button */}
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onUseGps}
          disabled={isGpsLoading}
          className="inline-flex items-center justify-center gap-2 h-10 px-3.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <LocateFixed className="w-4 h-4 text-sky-600" />
          <span>{isGpsLoading ? "Mengambil Lokasi GPS..." : "Gunakan Lokasi Saya"}</span>
        </button>

        <span className="text-[11px] font-mono tabular-nums text-slate-500 truncate">
          {currentLocation.lat.toFixed(4)}, {currentLocation.lon.toFixed(4)}
        </span>
      </div>

      {gpsError && (
        <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
          {gpsError}
        </p>
      )}

      {searchError && (
        <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
          {searchError}
        </p>
      )}

      {/* Quick Chips */}
      <div>
        <div className="text-xs font-medium text-slate-500 mb-1.5">
          Contoh Wilayah Rawan & Pantauan
        </div>
        <div className="flex flex-wrap gap-1.5">
          {QUICK_CHIPS.map((chip) => {
            const isActive =
              Math.abs(currentLocation.lat - chip.lat) < 0.001 &&
              Math.abs(currentLocation.lon - chip.lon) < 0.001;
            return (
              <button
                key={chip.label}
                type="button"
                onClick={() =>
                  onSelectLocation({
                    name: chip.label,
                    shortName: chip.label,
                    lat: chip.lat,
                    lon: chip.lon,
                  })
                }
                className={`px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap cursor-pointer ${
                  isActive
                    ? "bg-sky-50 border-sky-300 text-sky-800"
                    : "bg-white border-slate-200 text-slate-700 hover:bg-slate-50 hover:border-slate-300"
                }`}
              >
                {chip.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Recent Searches (localStorage) */}
      {history.length > 0 && (
        <div className="pt-1">
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-xs font-medium text-slate-500 flex items-center gap-1">
              <Clock className="w-3.5 h-3.5" />
              <span>Riwayat Pencarian Terakhir</span>
            </span>
            <button
              type="button"
              onClick={onClearHistory}
              className="text-[11px] text-slate-400 hover:text-red-600 inline-flex items-center gap-1 cursor-pointer"
            >
              <Trash2 className="w-3 h-3" />
              <span>Hapus</span>
            </button>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {history.map((item) => (
              <button
                key={`${item.lat}-${item.lon}-${item.shortName}`}
                type="button"
                onClick={() => onSelectLocation(item)}
                className="px-2.5 py-1 rounded-lg text-xs bg-slate-100 hover:bg-slate-200 text-slate-700 transition-colors max-w-[200px] truncate cursor-pointer"
                title={item.name}
              >
                {item.shortName}
              </button>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
