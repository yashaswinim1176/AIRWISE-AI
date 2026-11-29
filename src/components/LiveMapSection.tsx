import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useMap,
} from '@vis.gl/react-google-maps';
import {
  Layers,
  Loader2,
  Minus,
  Navigation,
  Plus,
  RefreshCw,
  RotateCcw,
  X,
} from 'lucide-react';
import type {
  AirQualityOverview,
  LocationInfo,
  NearbyReadingPoint,
} from '../types/airwise';
import { getAqiCategory, getMapMarkerColor } from '../utils/aqi';
import { LocationSearchBox, type SelectedLocationPayload } from './LocationSearchBox';

interface LiveMapSectionProps {
  mapsApiKey: string;
  location: LocationInfo;
  overview: AirQualityOverview | null;
  nearbyPoints: NearbyReadingPoint[];
  nearbyLoading: boolean;
  locating?: boolean;
  onLocateMe: () => void;
  onSelectLocation: (loc: SelectedLocationPayload) => void;
  onRefreshNearby: () => void;
}

type SelectedMarkerData =
  | {
      kind: 'current';
      id: string;
      name: string;
      lat: number;
      lng: number;
      aqi: number;
      pm25: number | null;
      pm10: number | null;
      source: string;
      isEstimate: boolean;
    }
  | ({
      kind: 'nearby';
    } & NearbyReadingPoint);

const MapController: React.FC<{
  center: { lat: number; lng: number };
  locationMode: LocationInfo['mode'];
  showHeatmap: boolean;
  mapsApiKey: string;
}> = ({ center, locationMode, showHeatmap, mapsApiKey }) => {
  const map = useMap();
  const overlayRef = useRef<google.maps.ImageMapType | null>(null);

  useEffect(() => {
    if (!map) return;
    map.panTo(center);
    if (locationMode === 'gps') {
      const currentZoom = map.getZoom() ?? 12;
      if (currentZoom < 13) map.setZoom(13);
    }
  }, [map, center.lat, center.lng, locationMode]);

  useEffect(() => {
    if (!map) return;

    // Remove previous overlay if any
    const removeExisting = () => {
      for (let i = map.overlayMapTypes.getLength() - 1; i >= 0; i--) {
        const layer = map.overlayMapTypes.getAt(i);
        if (layer === overlayRef.current || layer?.name === 'Air Quality Heatmap') {
          map.overlayMapTypes.removeAt(i);
        }
      }
      overlayRef.current = null;
    };

    removeExisting();

    if (showHeatmap && mapsApiKey && typeof google !== 'undefined' && google.maps?.ImageMapType) {
      const aqTileOverlay = new google.maps.ImageMapType({
        getTileUrl: (coord, zoom) => {
          if (zoom < 0 || zoom > 16) return null;
          const numTiles = 1 << zoom;
          if (coord.y < 0 || coord.y >= numTiles) return null;
          const x = ((coord.x % numTiles) + numTiles) % numTiles;
          return `https://airquality.googleapis.com/v1/mapTypes/US_AQI/heatmapTiles/${zoom}/${x}/${coord.y}?key=${mapsApiKey}`;
        },
        tileSize: new google.maps.Size(256, 256),
        maxZoom: 16,
        minZoom: 0,
        name: 'Air Quality Heatmap',
        opacity: 0.55,
      });
      overlayRef.current = aqTileOverlay;
      map.overlayMapTypes.insertAt(0, aqTileOverlay);
    }

    return removeExisting;
  }, [map, showHeatmap, mapsApiKey]);

  return null;
};

const DemoPollutionMap: React.FC<{
  location: LocationInfo;
  focusCenter: { lat: number; lng: number };
  currentAqi: number;
  overview: AirQualityOverview | null;
  nearbyPoints: NearbyReadingPoint[];
  showHeatmap: boolean;
  selectedMarker: SelectedMarkerData | null;
  onSelectMarker: (marker: SelectedMarkerData | null) => void;
  onSelectLocation: (loc: SelectedLocationPayload) => void;
}> = ({
  location,
  focusCenter,
  currentAqi,
  overview,
  nearbyPoints,
  showHeatmap,
  selectedMarker,
  onSelectMarker,
  onSelectLocation,
}) => {
  const [zoomScale, setZoomScale] = useState<number>(1);

  const projectPoint = (lat: number, lng: number) => {
    const spanDeg = 0.14 / zoomScale;
    const xPct = 50 + ((lng - focusCenter.lng) / spanDeg) * 44;
    const yPct = 50 - ((lat - focusCenter.lat) / spanDeg) * 44;
    return {
      x: Math.max(8, Math.min(92, xPct)),
      y: Math.max(10, Math.min(88, yPct)),
    };
  };

  const currentPos = projectPoint(location.lat, location.lng);

  return (
    <div
      data-testid="demo-pollution-map"
      role="region"
      aria-label="Interactive Demo Air Quality Map"
      onClick={() => onSelectMarker(null)}
      className="relative h-full w-full overflow-hidden bg-gradient-to-br from-[#EAF4FB] via-[#F2F8FD] to-[#E2F1F8] select-none"
    >
      {/* Subtle Demo Street & Park Grid */}
      <svg
        aria-hidden="true"
        className="absolute inset-0 w-full h-full pointer-events-none"
        viewBox="0 0 800 560"
        preserveAspectRatio="none"
      >
        <defs>
          <pattern id="demo-map-grid" width="64" height="64" patternUnits="userSpaceOnUse">
            <path d="M 64 0 L 0 0 0 64" fill="none" stroke="#CBD5E1" strokeOpacity="0.45" strokeWidth="1" />
          </pattern>
        </defs>
        <rect width="800" height="560" fill="url(#demo-map-grid)" />
        {/* Parks & Greenbelts */}
        <ellipse cx="210" cy="145" rx="95" ry="55" fill="#D1FAE5" fillOpacity="0.55" />
        <ellipse cx="620" cy="390" rx="105" ry="62" fill="#D1FAE5" fillOpacity="0.5" />
        {/* Waterway */}
        <path
          d="M -20 430 Q 220 350 420 410 T 830 340"
          fill="none"
          stroke="#BAE6FD"
          strokeWidth="22"
          strokeLinecap="round"
        />
        {/* Major Arterial Corridors */}
        <path d="M 0 280 Q 380 250 800 295" fill="none" stroke="#FFFFFF" strokeWidth="7" strokeOpacity="0.85" />
        <path d="M 390 0 Q 415 280 370 560" fill="none" stroke="#FFFFFF" strokeWidth="7" strokeOpacity="0.85" />
        <path d="M 110 40 L 690 510" fill="none" stroke="#FFFFFF" strokeWidth="4" strokeOpacity="0.65" />
      </svg>

      {/* AQI Heatmap Radial Overlay */}
      {showHeatmap &&
        [
          { lat: location.lat, lng: location.lng, aqi: currentAqi, key: 'heat-current' },
          ...nearbyPoints.map((p) => ({ lat: p.lat, lng: p.lng, aqi: p.aqi, key: `heat-${p.id}` })),
        ].map((pt) => {
          const pos = projectPoint(pt.lat, pt.lng);
          const color = getMapMarkerColor(pt.aqi).bg;
          return (
            <div
              key={pt.key}
              aria-hidden="true"
              className="absolute -translate-x-1/2 -translate-y-1/2 rounded-full pointer-events-none transition-all duration-300"
              style={{
                left: `${pos.x}%`,
                top: `${pos.y}%`,
                width: `${130 * zoomScale}px`,
                height: `${130 * zoomScale}px`,
                background: `radial-gradient(circle, ${color}44 0%, ${color}18 45%, transparent 72%)`,
              }}
            />
          );
        })}

      {/* Demo Map Badge & Coordinates */}
      <div className="absolute top-3 left-3 z-10 flex items-center gap-2 bg-white/95 backdrop-blur border border-slate-200 rounded-xl px-3 py-1.5 shadow-sm">
        <span className="w-2 h-2 rounded-full bg-cyan-600" />
        <span className="text-xs font-semibold text-[#0B1F3A]">Demo Map View</span>
        <span className="text-[11px] font-mono text-slate-500">
          {focusCenter.lat.toFixed(3)}, {focusCenter.lng.toFixed(3)}
        </span>
      </div>

      {/* Zoom Controls */}
      <div
        className="absolute top-3 right-3 z-10 flex flex-col bg-white/95 backdrop-blur border border-slate-200 rounded-xl shadow-sm overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={() => setZoomScale((z) => Math.min(1.8, Number((z + 0.25).toFixed(2))))}
          aria-label="Zoom in map"
          className="p-2 text-slate-700 hover:bg-slate-100 border-b border-slate-100 transition-colors"
        >
          <Plus className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => setZoomScale((z) => Math.max(0.7, Number((z - 0.25).toFixed(2))))}
          aria-label="Zoom out map"
          className="p-2 text-slate-700 hover:bg-slate-100 border-b border-slate-100 transition-colors"
        >
          <Minus className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => setZoomScale(1)}
          aria-label="Reset map zoom"
          className="p-2 text-slate-700 hover:bg-slate-100 transition-colors"
        >
          <RotateCcw className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Current Location Pin */}
      <button
        type="button"
        data-testid="map-marker"
        aria-label={`${location.name}${overview ? ` (AQI ${currentAqi})` : ''}`}
        onClick={(e) => {
          e.stopPropagation();
          onSelectMarker({
            kind: 'current',
            id: 'current-location',
            name: location.name,
            lat: location.lat,
            lng: location.lng,
            aqi: currentAqi,
            pm25: overview?.current.pm25 ?? null,
            pm10: overview?.current.pm10 ?? null,
            source: overview?.current.source || 'Live Reading',
            isEstimate: false,
          });
        }}
        className="absolute -translate-x-1/2 -translate-y-1/2 z-20 group focus:outline-none"
        style={{ left: `${currentPos.x}%`, top: `${currentPos.y}%` }}
      >
        <div className="px-2.5 py-1 rounded-full bg-[#0B1F3A] text-white border-2 border-cyan-400 shadow-md flex items-center gap-1.5 group-hover:scale-105 transition-transform">
          <span className="font-mono text-xs font-bold tabular-nums">
            {overview ? currentAqi : '•'}
          </span>
          <span className="text-[11px] font-medium max-w-[110px] truncate">
            {location.city || location.name}
          </span>
        </div>
      </button>

      {/* Nearby Monitoring Points */}
      {nearbyPoints.map((pt) => {
        const pos = projectPoint(pt.lat, pt.lng);
        const colors = getMapMarkerColor(pt.aqi);
        return (
          <button
            key={pt.id}
            type="button"
            data-testid="map-marker"
            aria-label={`${pt.name} · AQI ${pt.aqi}`}
            onClick={(e) => {
              e.stopPropagation();
              onSelectMarker({ kind: 'nearby', ...pt });
            }}
            className="absolute -translate-x-1/2 -translate-y-1/2 z-10 group focus:outline-none"
            style={{ left: `${pos.x}%`, top: `${pos.y}%` }}
          >
            <div
              className="px-2 py-1 rounded-full border-2 shadow-sm flex items-center gap-1 group-hover:scale-105 transition-transform"
              style={{
                backgroundColor: colors.bg,
                borderColor: colors.border,
                color: colors.glyph,
              }}
            >
              <span className="font-mono text-[11px] font-bold tabular-nums">{pt.aqi}</span>
              <span className="hidden sm:inline text-[10px] font-medium max-w-[85px] truncate">
                {pt.directionLabel}
              </span>
            </div>
          </button>
        );
      })}

      {/* Selected Marker Info Card */}
      {selectedMarker && (
        <div
          data-testid="map-info-window"
          onClick={(e) => e.stopPropagation()}
          className="absolute bottom-4 left-4 right-4 sm:left-auto sm:right-4 sm:w-80 z-30 bg-white border border-slate-200 rounded-2xl shadow-lg p-3.5 text-[#0B1F3A] space-y-2"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="text-sm font-bold leading-snug">{selectedMarker.name}</div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                {selectedMarker.isEstimate
                  ? `Estimated Regional Reading · ${selectedMarker.source}`
                  : `Measured / Live Reading · ${selectedMarker.source}`}
              </div>
            </div>
            <button
              type="button"
              onClick={() => onSelectMarker(null)}
              aria-label="Close info window"
              className="p-1 text-slate-400 hover:text-slate-700 rounded-md"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="flex items-baseline gap-2.5 py-1.5 border-y border-slate-100">
            <span
              className="font-mono text-2xl font-bold tabular-nums"
              style={{ color: getAqiCategory(selectedMarker.aqi).colorHex }}
            >
              {selectedMarker.aqi}
            </span>
            <div>
              <div className="text-xs font-semibold">
                {getAqiCategory(selectedMarker.aqi).label}
              </div>
              <div className="text-[11px] text-slate-600 tabular-nums">
                PM2.5: {selectedMarker.pm25 ?? '—'} µg/m³ · PM10: {selectedMarker.pm10 ?? '—'} µg/m³
              </div>
            </div>
          </div>

          <p className="text-xs text-slate-700 leading-relaxed">
            {getAqiCategory(selectedMarker.aqi).precaution}
          </p>

          {selectedMarker.kind === 'nearby' && (
            <button
              type="button"
              onClick={() => {
                onSelectLocation({
                  lat: selectedMarker.lat,
                  lng: selectedMarker.lng,
                  name: selectedMarker.name,
                  formattedAddress: selectedMarker.name,
                });
                onSelectMarker(null);
              }}
              className="w-full py-1.5 px-3 text-xs font-semibold text-white bg-cyan-600 hover:bg-cyan-700 rounded-lg transition-colors"
            >
              Load Dashboard for This Area
            </button>
          )}
        </div>
      )}
    </div>
  );
};

export const LiveMapSection: React.FC<LiveMapSectionProps> = ({
  mapsApiKey,
  location,
  overview,
  nearbyPoints,
  nearbyLoading,
  locating = false,
  onLocateMe,
  onSelectLocation,
  onRefreshNearby,
}) => {
  const [showHeatmap, setShowHeatmap] = useState(true);
  const [selectedMarker, setSelectedMarker] = useState<SelectedMarkerData | null>(null);
  const [focusCenter, setFocusCenter] = useState<{ lat: number; lng: number }>({
    lat: location.lat,
    lng: location.lng,
  });

  useEffect(() => {
    setFocusCenter({ lat: location.lat, lng: location.lng });
  }, [location.lat, location.lng]);

  const sortedPoints = useMemo(() => {
    return [...nearbyPoints].sort((a, b) => a.aqi - b.aqi);
  }, [nearbyPoints]);

  const currentAqi = overview?.current.aqi ?? 0;
  const currentColors = getMapMarkerColor(currentAqi);

  return (
    <div className="space-y-4">
      {/* Map Controls Header */}
      <section className="bg-white border border-slate-200/90 rounded-2xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold text-[#0B1F3A]">
            Live Pollution Map & Nearby Air Quality
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Click any marker to inspect AQI, PM2.5, PM10, and health guidance. Surrounding points reflect real regional readings.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 lg:w-[560px]">
          <LocationSearchBox
            onSelectLocation={(loc) => {
              setSelectedMarker(null);
              onSelectLocation(loc);
            }}
            className="flex-1"
          />
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setSelectedMarker(null);
                onLocateMe();
              }}
              disabled={locating}
              className="h-10 px-3.5 inline-flex items-center justify-center gap-1.5 text-xs font-semibold text-white bg-[#0B1F3A] hover:bg-slate-800 disabled:opacity-75 rounded-xl transition-colors whitespace-nowrap"
            >
              {locating ? (
                <Loader2 className="w-3.5 h-3.5 text-cyan-400 animate-spin" />
              ) : (
                <Navigation className="w-3.5 h-3.5 text-cyan-400" />
              )}
              <span>{locating ? 'Locating...' : 'Locate Me'}</span>
            </button>
            <button
              type="button"
              onClick={() => setShowHeatmap((v) => !v)}
              aria-pressed={showHeatmap}
              className={`h-10 px-3 inline-flex items-center justify-center gap-1.5 text-xs font-semibold rounded-xl border transition-colors whitespace-nowrap ${
                showHeatmap
                  ? 'bg-cyan-50 border-cyan-300 text-cyan-900'
                  : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>AQI Heatmap</span>
            </button>
          </div>
        </div>
      </section>

      {/* Main Map + Side Exploration List */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-8 bg-white border border-slate-200/90 rounded-2xl overflow-hidden flex flex-col">
          <div className="h-[520px] lg:h-[580px] w-full relative">
            {mapsApiKey ? (
              <GoogleMap
                mapId="DEMO_MAP_ID"
                defaultCenter={{ lat: location.lat, lng: location.lng }}
                defaultZoom={12}
                gestureHandling="greedy"
                internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
                style={{ width: '100%', height: '100%' }}
                onClick={() => setSelectedMarker(null)}
              >
                <MapController
                  center={focusCenter}
                  locationMode={location.mode}
                  showHeatmap={showHeatmap}
                  mapsApiKey={mapsApiKey}
                />

                {/* User / Selected Location Marker */}
                <AdvancedMarker
                  position={{ lat: location.lat, lng: location.lng }}
                  title={`${location.name}${overview ? ` (AQI ${currentAqi})` : ''}`}
                  onClick={() =>
                    setSelectedMarker({
                      kind: 'current',
                      id: 'current-location',
                      name: location.name,
                      lat: location.lat,
                      lng: location.lng,
                      aqi: currentAqi,
                      pm25: overview?.current.pm25 ?? null,
                      pm10: overview?.current.pm10 ?? null,
                      source: overview?.current.source || 'Live Reading',
                      isEstimate: false,
                    })
                  }
                >
                  <Pin
                    background="#0B1F3A"
                    borderColor="#0891B2"
                    glyphColor="#FFFFFF"
                    scale={1.25}
                  >
                    <span className="font-mono text-[11px] font-bold">
                      {overview ? currentAqi : '•'}
                    </span>
                  </Pin>
                </AdvancedMarker>

                {/* Nearby Monitoring Points */}
                {nearbyPoints.map((pt) => {
                  const colors = getMapMarkerColor(pt.aqi);
                  return (
                    <AdvancedMarker
                      key={pt.id}
                      position={{ lat: pt.lat, lng: pt.lng }}
                      title={`${pt.name} · AQI ${pt.aqi}`}
                      onClick={() => setSelectedMarker({ kind: 'nearby', ...pt })}
                    >
                      <Pin
                        background={colors.bg}
                        borderColor={colors.border}
                        glyphColor={colors.glyph}
                        scale={1.05}
                      >
                        <span className="font-mono text-[10px] font-bold">
                          {pt.aqi}
                        </span>
                      </Pin>
                    </AdvancedMarker>
                  );
                })}

                {selectedMarker && (
                  <InfoWindow
                    position={{ lat: selectedMarker.lat, lng: selectedMarker.lng }}
                    onCloseClick={() => setSelectedMarker(null)}
                    maxWidth={290}
                  >
                    <div className="p-1 text-[#0B1F3A] space-y-2">
                      <div>
                        <div className="text-sm font-bold leading-snug">
                          {selectedMarker.name}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          {selectedMarker.isEstimate
                            ? `Estimated Regional Reading · ${selectedMarker.source}`
                            : `Measured / Live Reading · ${selectedMarker.source}`}
                        </div>
                      </div>

                      <div className="flex items-baseline gap-2.5 py-1.5 border-y border-slate-100">
                        <span
                          className="font-mono text-2xl font-bold tabular-nums"
                          style={{
                            color: getAqiCategory(selectedMarker.aqi).colorHex,
                          }}
                        >
                          {selectedMarker.aqi}
                        </span>
                        <div>
                          <div className="text-xs font-semibold">
                            {getAqiCategory(selectedMarker.aqi).label}
                          </div>
                          <div className="text-[11px] text-slate-600 tabular-nums">
                            PM2.5: {selectedMarker.pm25 ?? '—'} µg/m³ · PM10:{' '}
                            {selectedMarker.pm10 ?? '—'} µg/m³
                          </div>
                        </div>
                      </div>

                      <p className="text-xs text-slate-700 leading-relaxed">
                        {getAqiCategory(selectedMarker.aqi).precaution}
                      </p>

                      {selectedMarker.kind === 'nearby' && (
                        <button
                          type="button"
                          onClick={() => {
                            onSelectLocation({
                              lat: selectedMarker.lat,
                              lng: selectedMarker.lng,
                              name: selectedMarker.name,
                              formattedAddress: selectedMarker.name,
                            });
                            setSelectedMarker(null);
                          }}
                          className="w-full py-1.5 px-3 text-xs font-semibold text-white bg-cyan-600 hover:bg-cyan-700 rounded-lg transition-colors"
                        >
                          Load Dashboard for This Area
                        </button>
                      )}
                    </div>
                  </InfoWindow>
                )}
              </GoogleMap>
            ) : (
              <DemoPollutionMap
                location={location}
                focusCenter={focusCenter}
                currentAqi={currentAqi}
                overview={overview}
                nearbyPoints={nearbyPoints}
                showHeatmap={showHeatmap}
                selectedMarker={selectedMarker}
                onSelectMarker={setSelectedMarker}
                onSelectLocation={onSelectLocation}
              />
            )}
          </div>

          {/* Map Legend Bar */}
          <div className="px-4 py-2.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 bg-white">
            <div className="flex flex-wrap items-center gap-4">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#0B1F3A]" />
                Current ({currentColors.tierLabel})
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#16A34A]" />
                Good (0–50)
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#EAB308]" />
                Moderate (101–200)
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#F97316]" />
                Poor (201–300)
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#DC2626]" />
                Very Poor (301+)
              </span>
            </div>
            <span className="text-[11px] text-slate-500">
              {mapsApiKey
                ? showHeatmap
                  ? 'Google US_AQI Heatmap Overlay Active'
                  : 'Heatmap Off'
                : showHeatmap
                  ? 'Demo Map · AQI Heatmap Overlay Active'
                  : 'Demo Map · Heatmap Off'}
            </span>
          </div>
        </div>

        {/* Right Panel: Cleaner Areas & Hotspots */}
        <aside className="lg:col-span-4 bg-white border border-slate-200/90 rounded-2xl p-5 flex flex-col">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
            <div>
              <h2 className="text-sm font-bold text-[#0B1F3A]">
                Surrounding Air Readings
              </h2>
              <p className="text-xs text-slate-500">
                Sorted cleanest to highest pollution
              </p>
            </div>
            <button
              type="button"
              onClick={onRefreshNearby}
              disabled={nearbyLoading}
              aria-label="Refresh nearby readings"
              className="p-2 text-slate-500 hover:text-[#0B1F3A] hover:bg-slate-100 rounded-lg transition-colors"
            >
              {nearbyLoading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <RefreshCw className="w-4 h-4" />
              )}
            </button>
          </div>

          <div className="flex-1 overflow-y-auto airwise-scroll divide-y divide-slate-100 mt-1 max-h-[500px]">
            {sortedPoints.length > 0 ? (
              sortedPoints.map((pt) => {
                const cat = getAqiCategory(pt.aqi);
                return (
                  <button
                    key={pt.id}
                    type="button"
                    onClick={() => {
                      setFocusCenter({ lat: pt.lat, lng: pt.lng });
                      setSelectedMarker({ kind: 'nearby', ...pt });
                    }}
                    className="w-full py-3 px-2 text-left hover:bg-sky-50/70 transition-colors flex items-center justify-between gap-3 rounded-lg"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-[#0B1F3A] truncate">
                        {pt.name}
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        {pt.distanceKm} km away · {pt.isEstimate ? 'Est. grid' : 'Live station'}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div
                        className="font-mono text-base font-bold tabular-nums"
                        style={{ color: cat.colorHex }}
                      >
                        {pt.aqi}
                      </div>
                      <div className="text-[11px] text-slate-500">{cat.label}</div>
                    </div>
                  </button>
                );
              })
            ) : (
              <div className="py-12 text-center text-sm text-slate-500">
                {nearbyLoading
                  ? 'Sampling nearby air quality stations...'
                  : 'No surrounding readings available yet.'}
              </div>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
};
