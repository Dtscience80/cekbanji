import { useEffect, useRef, useState } from "react";
import L from "leaflet";
import {
  AlertCircle,
  Car,
  ChevronDown,
  ChevronUp,
  Crosshair,
  Layers,
  Map as MapIcon,
  MousePointerClick,
  RefreshCw,
  Satellite,
} from "lucide-react";
import type {
  AirQualityResult,
  BasemapType,
  FloodReport,
  InaRiskResult,
  RadiusKm,
  SearchLocation,
  TrafficFlowResult,
} from "../types/flood";
import { getAuthToken } from "../utils/authClient";
import { formatRelativeTimeId } from "../utils/geo";

interface FloodMapProps {
  location: SearchLocation;
  radiusKm: RadiusKm;
  inaRisk: InaRiskResult | null;
  trafficFlow: TrafficFlowResult | null;
  airQuality: AirQualityResult | null;
  reports: FloodReport[];
  selectedReportId: string | null;
  onSelectReport: (id: string) => void;
  onPickMapPoint: (lat: number, lon: number) => void;
  showInaRiskLayer: boolean;
  onToggleInaRiskLayer: (next: boolean) => void;
  inaRiskOpacity: number;
  onChangeInaRiskOpacity: (opacity: number) => void;
  showTrafficLayer: boolean;
  onToggleTrafficLayer: (next: boolean) => void;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function createMainLocationIcon(color: string): L.DivIcon {
  return L.divIcon({
    className: "custom-div-icon",
    iconSize: [34, 42],
    iconAnchor: [17, 40],
    popupAnchor: [0, -36],
    html: `
      <svg width="34" height="42" viewBox="0 0 34 42" fill="none" xmlns="http://www.w3.org/2000/svg">
        <path d="M17 1C8.71573 1 2 7.71573 2 16C2 26.5 17 40 17 40C17 40 32 26.5 32 16C32 7.71573 25.2843 1 17 1Z" fill="${color}" stroke="#FFFFFF" stroke-width="2.5"/>
        <circle cx="17" cy="16" r="5.5" fill="#FFFFFF"/>
      </svg>
    `,
  });
}

function createReportIcon(severity: FloodReport["severity"], isSelected: boolean): L.DivIcon {
  const fill =
    severity === "high" ? "#DC2626" : severity === "medium" ? "#EA580C" : "#0284C7";
  const ring = isSelected ? "#0F172A" : "#FFFFFF";
  const size = isSelected ? 28 : 22;

  return L.divIcon({
    className: "custom-div-icon",
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    popupAnchor: [0, -(size / 2 + 4)],
    html: `
      <div style="width:${size}px;height:${size}px;border-radius:9999px;background:${fill};border:2.5px solid ${ring};box-shadow:0 2px 8px rgba(15,23,42,0.28);display:flex;align-items:center;justify-content:center;">
        <div style="width:6px;height:6px;border-radius:9999px;background:#FFFFFF;"></div>
      </div>
    `,
  });
}

export default function FloodMap({
  location,
  radiusKm,
  inaRisk,
  trafficFlow,
  airQuality,
  reports,
  selectedReportId,
  onSelectReport,
  onPickMapPoint,
  showInaRiskLayer,
  onToggleInaRiskLayer,
  inaRiskOpacity,
  onChangeInaRiskOpacity,
  showTrafficLayer,
  onToggleTrafficLayer,
}: FloodMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const basemapLayerRef = useRef<L.TileLayer | null>(null);
  const trafficLayerRef = useRef<L.TileLayer | null>(null);
  const inaRiskOverlayRef = useRef<L.ImageOverlay | null>(null);
  const mainMarkerRef = useRef<L.Marker | null>(null);
  const radiusCircleRef = useRef<L.Circle | null>(null);
  const reportMarkersRef = useRef<Map<string, L.Marker>>(new Map());

  const [basemap, setBasemap] = useState<BasemapType>("osm");
  const [overlayStatus, setOverlayStatus] = useState<"idle" | "loading" | "error">("idle");
  const [trafficStatus, setTrafficStatus] = useState<"idle" | "loading" | "error">("idle");
  const [legendExpanded, setLegendExpanded] = useState(true);
  const [pickPointMode, setPickPointMode] = useState(false);
  const [isLayerPanelOpen, setIsLayerPanelOpen] = useState(() =>
    typeof window !== "undefined" ? window.innerWidth >= 640 : true
  );

  const showOverlayRef = useRef(showInaRiskLayer);
  const opacityRef = useRef(inaRiskOpacity);
  const pickPointModeRef = useRef(pickPointMode);
  const onPickMapPointRef = useRef(onPickMapPoint);
  const activeOverlayServiceRef = useRef<"layer_risiko_banjir" | "layer_bahaya_banjir">(
    "layer_risiko_banjir"
  );
  const overlayFallbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  showOverlayRef.current = showInaRiskLayer;
  opacityRef.current = inaRiskOpacity;
  pickPointModeRef.current = pickPointMode;
  onPickMapPointRef.current = onPickMapPoint;

  const focusLocationUpper = (
    map: L.Map,
    lat: number,
    lon: number,
    rKm: RadiusKm
  ) => {
    const targetZoom = rKm === 2 ? 15 : rKm === 5 ? 14 : 13;
    map.setView([lat, lon], targetZoom, { animate: false });
    const mapHeight = map.getSize().y;
    if (mapHeight > 220) {
      // Posisikan titik lokasi di ~20-24% bagian atas peta agar area sekitar langsung terlihat tanpa seret ke bawah
      const desiredPinY = Math.max(112, Math.round(mapHeight * 0.22));
      const offsetY = Math.round(mapHeight / 2 - desiredPinY);
      if (offsetY > 10) {
        map.panBy([0, offsetY], { animate: true });
      }
    }
  };

  const renderInaRiskOverlay = (map: L.Map) => {
    if (overlayFallbackTimerRef.current) {
      clearTimeout(overlayFallbackTimerRef.current);
      overlayFallbackTimerRef.current = null;
    }

    if (!showOverlayRef.current) {
      if (inaRiskOverlayRef.current) {
        map.removeLayer(inaRiskOverlayRef.current);
        inaRiskOverlayRef.current = null;
      }
      setOverlayStatus("idle");
      return;
    }

    const bounds = map.getBounds();
    const size = map.getSize();
    if (size.x < 10 || size.y < 10) return;

    const xmin = bounds.getWest().toFixed(6);
    const ymin = bounds.getSouth().toFixed(6);
    const xmax = bounds.getEast().toFixed(6);
    const ymax = bounds.getNorth().toFixed(6);

    const mountOverlayForService = (
      serviceName: "layer_risiko_banjir" | "layer_bahaya_banjir"
    ) => {
      if (!mapRef.current || !showOverlayRef.current) return;
      const imageUrl = `https://gis.bnpb.go.id/server/rest/services/inarisk/${serviceName}/ImageServer/exportImage?bbox=${xmin},${ymin},${xmax},${ymax}&bboxSR=4326&imageSR=4326&size=${size.x},${size.y}&format=png32&transparent=true&f=image`;

      setOverlayStatus("loading");
      let settled = false;

      const nextOverlay = L.imageOverlay(imageUrl, bounds, {
        opacity: opacityRef.current,
        interactive: false,
      });

      const triggerFallback = () => {
        if (settled) return;
        settled = true;
        if (serviceName === "layer_risiko_banjir") {
          activeOverlayServiceRef.current = "layer_bahaya_banjir";
          mountOverlayForService("layer_bahaya_banjir");
        } else {
          setOverlayStatus("error");
        }
      };

      nextOverlay.on("load", () => {
        if (settled) return;
        settled = true;
        if (overlayFallbackTimerRef.current) {
          clearTimeout(overlayFallbackTimerRef.current);
          overlayFallbackTimerRef.current = null;
        }
        setOverlayStatus("idle");
      });

      nextOverlay.on("error", triggerFallback);

      if (serviceName === "layer_risiko_banjir") {
        overlayFallbackTimerRef.current = setTimeout(triggerFallback, 3000);
      }

      nextOverlay.addTo(map);
      if (inaRiskOverlayRef.current) {
        map.removeLayer(inaRiskOverlayRef.current);
      }
      inaRiskOverlayRef.current = nextOverlay;
    };

    mountOverlayForService(activeOverlayServiceRef.current);
  };

  // Initialize Leaflet Map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [location.lat, location.lon],
      zoom: 14,
      zoomControl: true,
    });

    map.zoomControl.setPosition("topright");

    // Dedicated pane above basemap (200) and inaRISK overlay (400), below markers (600) & popups (700)
    const trafficPane = map.createPane("trafficPane");
    trafficPane.style.zIndex = "420";
    trafficPane.style.pointerEvents = "none";

    const osmLayer = L.tileLayer(
      "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
      {
        maxZoom: 19,
        attribution: "&copy; OpenStreetMap contributors",
      }
    ).addTo(map);

    basemapLayerRef.current = osmLayer;
    mapRef.current = map;

    const handleMoveEnd = () => {
      if (mapRef.current) {
        renderInaRiskOverlay(mapRef.current);
      }
    };

    const handleMapClick = (e: L.LeafletMouseEvent) => {
      if (pickPointModeRef.current) {
        setPickPointMode(false);
        onPickMapPointRef.current(e.latlng.lat, e.latlng.lng);
      }
    };

    map.on("moveend", handleMoveEnd);
    map.on("click", handleMapClick);

    const resizeObserver = new ResizeObserver(() => {
      map.invalidateSize();
    });
    resizeObserver.observe(containerRef.current);

    return () => {
      if (overlayFallbackTimerRef.current) {
        clearTimeout(overlayFallbackTimerRef.current);
      }
      resizeObserver.disconnect();
      map.off("moveend", handleMoveEnd);
      map.off("click", handleMapClick);
      map.remove();
      mapRef.current = null;
      basemapLayerRef.current = null;
      trafficLayerRef.current = null;
      inaRiskOverlayRef.current = null;
    };
  }, []);

  // Switch basemap
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (basemapLayerRef.current) {
      map.removeLayer(basemapLayerRef.current);
    }

    const nextTileLayer =
      basemap === "osm"
        ? L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
            maxZoom: 19,
            attribution: "&copy; OpenStreetMap contributors",
          })
        : L.tileLayer(
            "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
            {
              maxZoom: 19,
              attribution: "Tiles &copy; Esri &mdash; Esri, Maxar, Earthstar Geographics",
            }
          );

    nextTileLayer.addTo(map);
    nextTileLayer.bringToBack();
    basemapLayerRef.current = nextTileLayer;
  }, [basemap]);

  // Toggle or adjust inaRISK overlay
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (!showInaRiskLayer) {
      if (overlayFallbackTimerRef.current) {
        clearTimeout(overlayFallbackTimerRef.current);
        overlayFallbackTimerRef.current = null;
      }
      if (inaRiskOverlayRef.current) {
        map.removeLayer(inaRiskOverlayRef.current);
        inaRiskOverlayRef.current = null;
      }
      setOverlayStatus("idle");
      return;
    }

    if (inaRiskOverlayRef.current) {
      inaRiskOverlayRef.current.setOpacity(inaRiskOpacity);
    } else {
      renderInaRiskOverlay(map);
    }
  }, [showInaRiskLayer, inaRiskOpacity]);

  // Toggle TomTom Traffic Flow real-time layer (independent of inaRISK)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (!showTrafficLayer) {
      if (trafficLayerRef.current) {
        map.removeLayer(trafficLayerRef.current);
        trafficLayerRef.current = null;
      }
      setTrafficStatus("idle");
      return;
    }

    if (trafficLayerRef.current) return;

    let loadedAny = false;
    let errorCount = 0;
    setTrafficStatus("loading");

    const AuthorizedTrafficLayer = L.TileLayer.extend({
      createTile(
        this: L.TileLayer,
        coords: L.Coords,
        done: L.DoneCallback
      ): HTMLElement {
        const tile = document.createElement("img") as HTMLImageElement & {
          _objectUrl?: string;
          _abortCtrl?: AbortController;
        };
        tile.alt = "";
        tile.setAttribute("role", "presentation");

        const url = this.getTileUrl(coords);
        const token = getAuthToken();
        const ctrl = new AbortController();
        tile._abortCtrl = ctrl;

        fetch(url, {
          signal: ctrl.signal,
          headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        })
          .then((res) => {
            if (!res.ok) throw new Error(`tile_http_${res.status}`);
            return res.blob();
          })
          .then((blob) => {
            if (ctrl.signal.aborted) return;
            const objectUrl = URL.createObjectURL(blob);
            tile._objectUrl = objectUrl;
            tile.onload = () => done(undefined, tile);
            tile.onerror = () => done(new Error("tile_img_error"), tile);
            tile.src = objectUrl;
          })
          .catch((err) => {
            if (!ctrl.signal.aborted) done(err as Error, tile);
          });

        return tile;
      },
    }) as new (urlTemplate: string, options?: L.TileLayerOptions) => L.TileLayer;

    const trafficLayer = new AuthorizedTrafficLayer(
      "/api/traffic-tile?z={z}&x={x}&y={y}",
      {
        pane: "trafficPane",
        maxZoom: 19,
        opacity: 0.92,
        attribution: "Traffic &copy; TomTom",
      }
    );

    trafficLayer.on("tileunload", (event: L.TileEvent) => {
      const img = event.tile as HTMLImageElement & {
        _objectUrl?: string;
        _abortCtrl?: AbortController;
      };
      img._abortCtrl?.abort();
      if (img._objectUrl) {
        URL.revokeObjectURL(img._objectUrl);
        img._objectUrl = undefined;
      }
    });

    trafficLayer.on("tileload", () => {
      loadedAny = true;
      setTrafficStatus("idle");
    });

    trafficLayer.on("tileerror", () => {
      errorCount += 1;
      if (!loadedAny && errorCount >= 2) {
        setTrafficStatus("error");
      }
    });

    trafficLayer.addTo(map);
    trafficLayerRef.current = trafficLayer;

    return () => {
      if (trafficLayerRef.current) {
        map.removeLayer(trafficLayerRef.current);
        trafficLayerRef.current = null;
      }
    };
  }, [showTrafficLayer]);

  const lastFocusedKeyRef = useRef<string>("");

  // Update main location marker, radius circle, and map view
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const focusKey = `${location.lat.toFixed(6)},${location.lon.toFixed(6)},${radiusKm}`;
    if (lastFocusedKeyRef.current !== focusKey) {
      lastFocusedKeyRef.current = focusKey;
      focusLocationUpper(map, location.lat, location.lon, radiusKm);
    }

    if (mainMarkerRef.current) {
      map.removeLayer(mainMarkerRef.current);
    }
    if (radiusCircleRef.current) {
      map.removeLayer(radiusCircleRef.current);
    }

    const pinColor =
      inaRisk?.level === "high"
        ? "#DC2626"
        : inaRisk?.level === "medium"
        ? "#D97706"
        : inaRisk?.level === "low" || inaRisk?.level === "safe"
        ? "#16A34A"
        : "#0284C7";

    const circleColor =
      inaRisk?.level === "high"
        ? "#DC2626"
        : inaRisk?.level === "medium"
        ? "#D97706"
        : "#0284C7";

    radiusCircleRef.current = L.circle([location.lat, location.lon], {
      radius: radiusKm * 1000,
      color: circleColor,
      weight: 1.5,
      opacity: 0.7,
      fillColor: circleColor,
      fillOpacity: 0.08,
      dashArray: "6 5",
    }).addTo(map);

    const riskText = inaRisk ? inaRisk.label : "Memuat data...";
    const inaRiskBadgeStyle =
      inaRisk?.level === "high"
        ? { bg: "#DC2626", text: "#FFFFFF" }
        : inaRisk?.level === "medium"
        ? { bg: "#FACC15", text: "#0F172A" }
        : inaRisk?.level === "low" || inaRisk?.level === "safe"
        ? { bg: "#16A34A", text: "#FFFFFF" }
        : { bg: "#64748B", text: "#FFFFFF" };
    const inaRiskHtml = !inaRisk
      ? `<div style="font-size:11.5px;color:#64748B;margin-bottom:4px;">Status inaRISK: Memuat data...</div>`
      : `<div style="display:flex;align-items:center;flex-wrap:wrap;gap:5px;font-size:11.5px;color:#334155;margin-bottom:4px;">
          <span>Status inaRISK:</span>
          <span style="display:inline-flex;align-items:center;gap:4px;padding:1px 7px;border-radius:9999px;background:${inaRiskBadgeStyle.bg};color:${inaRiskBadgeStyle.text};font-weight:700;font-size:11px;">${escapeHtml(
            riskText
          )}</span>
        </div>`;
    const trafficHtml = !trafficFlow
      ? `<div style="font-size:11.5px;color:#64748B;margin-bottom:4px;">Lalu Lintas: Memuat...</div>`
      : trafficFlow.unavailable
      ? `<div style="font-size:11.5px;color:#64748B;margin-bottom:4px;">Lalu Lintas: <span style="color:#475569;">Tidak tersedia</span></div>`
      : `<div style="display:flex;align-items:center;flex-wrap:wrap;gap:5px;font-size:11.5px;color:#334155;margin-bottom:4px;">
          <span>Traffic:</span>
          <span style="display:inline-flex;align-items:center;gap:4px;padding:1px 7px;border-radius:9999px;background:${escapeHtml(
            trafficFlow.colorHex
          )};color:${
          trafficFlow.status === "Padat" ? "#0F172A" : "#FFFFFF"
        };font-weight:700;font-size:11px;">${escapeHtml(trafficFlow.status)} · ${
          trafficFlow.currentSpeedKmh
        } km/jam</span>
          <span style="font-family:monospace;color:#475569;">normal ${
            trafficFlow.freeFlowSpeedKmh
          }</span>
        </div>`;

    const airQualityHtml = !airQuality
      ? `<div style="font-size:11.5px;color:#64748B;margin-bottom:4px;">Kualitas Udara (ISPU): Memuat...</div>`
      : airQuality.unavailable
      ? `<div style="font-size:11.5px;color:#64748B;margin-bottom:4px;">Kualitas Udara (ISPU): <span style="color:#475569;">Tidak tersedia</span></div>`
      : `<div style="display:flex;align-items:center;flex-wrap:wrap;gap:5px;font-size:11.5px;color:#334155;margin-bottom:5px;">
          <span>ISPU:</span>
          <span style="display:inline-flex;align-items:center;gap:4px;padding:1px 7px;border-radius:9999px;background:${escapeHtml(
            airQuality.colorHex
          )};color:${
          airQuality.category === "Tidak Sehat" ? "#0F172A" : "#FFFFFF"
        };font-weight:700;font-size:11px;">${airQuality.ispuValue} · ${escapeHtml(
          airQuality.category
        )}</span>
          <span style="font-family:monospace;color:#475569;">PM2.5 ${airQuality.pm25.toFixed(
            1
          )} µg/m³</span>
        </div>`;

    const popupHtml = `
      <div style="min-width:225px;max-width:280px;">
        <div style="font-weight:700;color:#0F172A;margin-bottom:4px;">${escapeHtml(
          location.shortName
        )}</div>
        ${inaRiskHtml}
        ${trafficHtml}
        ${airQualityHtml}
        <div style="font-size:11px;color:#64748B;font-family:monospace;">
          ${location.lat.toFixed(5)}, ${location.lon.toFixed(5)} · Radius ${radiusKm} km
        </div>
        <div style="font-size:10.5px;color:#0284C7;margin-top:4px;">
          Geser pin ini untuk cek lokasi lain
        </div>
      </div>
    `;

    const marker = L.marker([location.lat, location.lon], {
      icon: createMainLocationIcon(pinColor),
      draggable: true,
      autoPan: true,
      title: "Geser pin untuk memindahkan titik lokasi",
      zIndexOffset: 500,
    })
      .addTo(map)
      .bindPopup(popupHtml, { autoPan: false });

    marker.on("dragstart", () => {
      marker.closePopup();
    });

    marker.on("drag", () => {
      const pos = marker.getLatLng();
      radiusCircleRef.current?.setLatLng(pos);
    });

    marker.on("dragend", () => {
      const pos = marker.getLatLng();
      onPickMapPointRef.current(pos.lat, pos.lng);
    });

    marker.openPopup();
    mainMarkerRef.current = marker;
  }, [location, radiusKm, inaRisk, trafficFlow, airQuality]);

  // Update PetaBencana report markers
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    reportMarkersRef.current.forEach((marker) => {
      map.removeLayer(marker);
    });
    reportMarkersRef.current.clear();

    for (const report of reports) {
      const isSelected = report.id === selectedReportId;
      const depthLabel =
        report.waterDepthCm !== undefined
          ? `<div style="font-size:12px;font-weight:600;color:#B91C1C;margin-bottom:4px;">Estimasi Tinggi Air: ${report.waterDepthCm} cm</div>`
          : "";

      const popupHtml = `
        <div style="min-width:210px;max-width:270px;">
          <div style="font-weight:700;color:#0F172A;margin-bottom:4px;">${escapeHtml(
            report.title
          )}</div>
          ${depthLabel}
          <div style="font-size:12px;color:#334155;margin-bottom:6px;">${escapeHtml(
            report.text
          )}</div>
          <div style="font-size:11px;color:#64748B;">
            Jarak ${report.distanceKm.toFixed(2)} km · ${escapeHtml(
        formatRelativeTimeId(report.createdAt)
      )} · ${escapeHtml(report.source)}
          </div>
        </div>
      `;

      const marker = L.marker([report.lat, report.lon], {
        icon: createReportIcon(report.severity, isSelected),
        zIndexOffset: isSelected ? 600 : 300,
      })
        .addTo(map)
        .bindPopup(popupHtml);

      marker.on("click", () => {
        onSelectReport(report.id);
      });

      reportMarkersRef.current.set(report.id, marker);

      if (isSelected) {
        marker.openPopup();
        map.panTo([report.lat, report.lon], { animate: true });
      }
    }
  }, [reports, selectedReportId, onSelectReport]);

  return (
    <div className="relative w-full h-full min-h-[280px] sm:min-h-[340px] lg:min-h-[440px] bg-slate-200 overflow-hidden">
      <div
        ref={containerRef}
        className={`w-full h-full ${pickPointMode ? "[&_.leaflet-grab]:cursor-crosshair" : ""}`}
      />

      {/* Top-left floating control: inaRISK Layer Toggle + Traffic Toggle + Opacity + Basemap + Quick Map Tools */}
      <div className="absolute top-3 left-3 right-14 sm:right-auto z-[450] flex flex-col items-start gap-2 max-w-sm pointer-events-none">
        {!isLayerPanelOpen ? (
          <button
            type="button"
            onClick={() => setIsLayerPanelOpen(true)}
            aria-label="Expand kontrol layer inaRISK dan peta"
            title="Expand kontrol"
            className="pointer-events-auto h-9 px-3 rounded-xl bg-white/95 backdrop-blur-sm border border-slate-200 shadow-sm hover:bg-slate-50 text-slate-800 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Layers className="w-3.5 h-3.5 text-sky-600" />
            <span>Layer inaRISK &amp; Peta</span>
            <ChevronDown className="w-3.5 h-3.5 text-slate-500" />
          </button>
        ) : (
        <div className="w-full sm:w-auto bg-white/95 backdrop-blur-sm border border-slate-200 rounded-xl shadow-sm p-3 pointer-events-auto">
          <div className="flex items-center justify-between gap-2.5">
            <label className="flex items-center gap-2 cursor-pointer select-none min-w-0">
              <input
                type="checkbox"
                checked={showInaRiskLayer}
                onChange={(e) => onToggleInaRiskLayer(e.target.checked)}
                className="w-4 h-4 rounded border-slate-300 text-sky-600 focus:ring-sky-500 shrink-0"
              />
              <span className="text-xs sm:text-sm font-semibold text-slate-800 flex items-center gap-1.5 truncate">
                <Layers className="w-4 h-4 text-sky-600 shrink-0" />
                <span className="truncate">Tampilkan Peta Risiko inaRISK BNPB</span>
              </span>
            </label>
            <button
              type="button"
              onClick={() => setIsLayerPanelOpen(false)}
              aria-label="Minimize kontrol layer peta"
              title="Minimize kontrol"
              className="h-7 px-2 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-600 hover:text-slate-900 text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ChevronUp className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Minimize</span>
            </button>
          </div>

          {showInaRiskLayer && (
            <div className="mt-2.5 pt-2.5 border-t border-slate-100">
              <div className="flex items-center justify-between text-xs text-slate-600 mb-1">
                <span>Transparansi Layer</span>
                <span className="font-mono tabular-nums font-medium text-slate-800">
                  {Math.round(inaRiskOpacity * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                value={Math.round(inaRiskOpacity * 100)}
                onChange={(e) => onChangeInaRiskOpacity(Number(e.target.value) / 100)}
                aria-label="Opasitas layer inaRISK BNPB"
                className="w-full h-1.5 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-sky-600"
              />
              {overlayStatus === "loading" && (
                <p className="mt-1.5 text-[11px] text-slate-500">
                  Memuat citra overlay inaRISK BNPB...
                </p>
              )}
              {overlayStatus === "error" && (
                <p className="mt-1.5 text-[11px] text-amber-700 flex items-center gap-1">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  <span>Layer citra inaRISK sedang lambat merespons.</span>
                </p>
              )}
              <button
                type="button"
                onClick={() => {
                  if (mapRef.current) {
                    activeOverlayServiceRef.current = "layer_bahaya_banjir";
                    renderInaRiskOverlay(mapRef.current);
                  }
                }}
                className="mt-2 inline-flex items-center gap-1.5 text-[11px] font-semibold text-sky-700 hover:text-sky-800 cursor-pointer"
              >
                <RefreshCw className="w-3 h-3" />
                <span>Muat Ulang Layer inaRISK</span>
              </button>
            </div>
          )}

          {/* Independent TomTom Traffic Flow Layer Toggle */}
          <div className="mt-2.5 pt-2.5 border-t border-slate-100">
            <label className="flex items-center gap-2 cursor-pointer select-none min-w-0">
              <input
                type="checkbox"
                checked={showTrafficLayer}
                onChange={(e) => onToggleTrafficLayer(e.target.checked)}
                className="w-4 h-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 shrink-0"
              />
              <span className="text-xs sm:text-sm font-semibold text-slate-800 flex items-center gap-1.5 truncate">
                <Car className="w-4 h-4 text-emerald-600 shrink-0" />
                <span className="truncate">Lalu Lintas / Traffic (TomTom)</span>
              </span>
            </label>
            {showTrafficLayer && trafficStatus === "loading" && (
              <p className="mt-1.5 text-[11px] text-slate-500">
                Memuat lapisan lalu lintas real-time...
              </p>
            )}
            {showTrafficLayer && trafficStatus === "error" && (
              <p className="mt-1.5 text-[11px] text-amber-700 flex items-start gap-1 leading-snug">
                <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <span>
                  Lapisan lalu lintas TomTom belum dapat dimuat (pastikan TOMTOM_API_KEY
                  sudah dikonfigurasi di server).
                </span>
              </p>
            )}
          </div>

          {/* Basemap Switcher */}
          <div className="mt-2.5 pt-2.5 border-t border-slate-100 flex items-center justify-between gap-2">
            <span className="text-xs text-slate-500 whitespace-nowrap">Peta Dasar</span>
            <div className="inline-flex items-center p-0.5 bg-slate-100 rounded-lg border border-slate-200">
              <button
                type="button"
                onClick={() => setBasemap("osm")}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer ${
                  basemap === "osm"
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <MapIcon className="w-3.5 h-3.5" />
                <span>Peta Jalan</span>
              </button>
              <button
                type="button"
                onClick={() => setBasemap("satellite")}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer ${
                  basemap === "satellite"
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <Satellite className="w-3.5 h-3.5" />
                <span>Satelit</span>
              </button>
            </div>
          </div>

          {/* Map Quick Actions: Fokus Lokasi & Pilih Titik di Peta */}
          <div className="mt-2.5 pt-2.5 border-t border-slate-100 flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                if (mapRef.current) {
                  focusLocationUpper(
                    mapRef.current,
                    location.lat,
                    location.lon,
                    radiusKm
                  );
                }
              }}
              className="flex-1 h-8 px-2.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-[11px] font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <Crosshair className="w-3.5 h-3.5 text-sky-600" />
              <span>Fokus Lokasi</span>
            </button>

            <button
              type="button"
              onClick={() => setPickPointMode((v) => !v)}
              className={`flex-1 h-8 px-2.5 rounded-lg border text-[11px] font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
                pickPointMode
                  ? "bg-sky-600 border-sky-600 text-white"
                  : "border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700"
              }`}
            >
              <MousePointerClick className="w-3.5 h-3.5" />
              <span>{pickPointMode ? "Klik Peta..." : "Pilih Titik Peta"}</span>
            </button>
          </div>
        </div>
        )}
      </div>

      {/* Bottom-left floating Legend */}
      <div className="absolute bottom-4 left-3 z-[400] max-w-[260px]">
        <div className="bg-white/95 backdrop-blur-sm border border-slate-200 rounded-xl shadow-sm p-3 text-xs text-slate-700">
          <button
            type="button"
            onClick={() => setLegendExpanded((v) => !v)}
            className="w-full flex items-center justify-between gap-4 font-semibold text-slate-900"
          >
            <span>Legenda Peta Banjir</span>
            <span className="text-[11px] font-medium text-sky-700">
              {legendExpanded ? "Tutup" : "Buka"}
            </span>
          </button>

          {legendExpanded && (
            <div className="mt-2.5 space-y-1.5 border-t border-slate-100 pt-2">
              <div className="flex items-center gap-2">
                <span className="w-3 h-3 rounded-xs bg-emerald-600 shrink-0" />
                <span>Risiko Rendah / Aman</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="w-3 h-3 rounded-xs bg-amber-500 shrink-0" />
                <span>Risiko Sedang / Waspada</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="w-3 h-3 rounded-xs bg-red-600 shrink-0" />
                <span>Risiko Tinggi / Bahaya</span>
              </div>
              <div className="flex items-center gap-2 pt-1 border-t border-slate-100">
                <span className="w-3 h-3 rounded-full bg-sky-600 border-2 border-white shadow-xs shrink-0" />
                <span>Laporan Banjir PetaBencana</span>
              </div>
              {showTrafficLayer && (
                <div className="pt-1.5 mt-1 border-t border-slate-100 space-y-1">
                  <div className="font-semibold text-slate-800 text-[11px]">
                    Lalu Lintas (TomTom)
                  </div>
                  <div className="flex items-center gap-3 text-[11px]">
                    <span className="inline-flex items-center gap-1">
                      <span className="w-3 h-1 rounded-full bg-emerald-500" />
                      Lancar
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="w-3 h-1 rounded-full bg-amber-400" />
                      Padat
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="w-3 h-1 rounded-full bg-red-600" />
                      Macet
                    </span>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
