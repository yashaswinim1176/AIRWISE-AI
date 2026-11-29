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
  Navigation,
  RefreshCw,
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
              <div className="h-full flex items-center justify-center bg-sky-50 text-sm text-slate-600 p-6 text-center">
                Loading Google Maps configuration...
              </div>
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
              {showHeatmap ? 'Google US_AQI Heatmap Overlay Active' : 'Heatmap Off'}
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
