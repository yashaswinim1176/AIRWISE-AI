import React, { useEffect, useRef, useState } from 'react';
import {
  AdvancedMarker,
  Map as GoogleMap,
  Pin,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Loader2,
  Navigation,
  Route as RouteIcon,
} from 'lucide-react';
import type {
  AnalyzedRouteOption,
  LocationInfo,
  RouteTravelMode,
} from '../types/airwise';
import { getAqiCategory } from '../utils/aqi';
import { LocationSearchBox, type SelectedLocationPayload } from './LocationSearchBox';

interface CleanAirRoutesSectionProps {
  mapsApiKey: string;
  currentLocation: LocationInfo;
  onRoutesAnalyzed?: (routes: AnalyzedRouteOption[]) => void;
}

const RouteMapOverlay: React.FC<{
  routes: AnalyzedRouteOption[];
  selectedRouteId: string | null;
  origin: { lat: number; lng: number } | null;
  destination: { lat: number; lng: number } | null;
}> = ({ routes, selectedRouteId, origin, destination }) => {
  const map = useMap();
  const polylinesRef = useRef<google.maps.Polyline[]>([]);

  useEffect(() => {
    if (!map || typeof google === 'undefined') return;

    polylinesRef.current.forEach((p) => p.setMap(null));
    polylinesRef.current = [];

    if (routes.length === 0) return;

    const bounds = new google.maps.LatLngBounds();
    const created: google.maps.Polyline[] = [];

    // Draw non-selected routes first so the active/recommended route sits on top
    const ordered = [...routes].sort((a, b) => {
      if (a.id === selectedRouteId) return 1;
      if (b.id === selectedRouteId) return -1;
      return 0;
    });

    for (const r of ordered) {
      if (!r.path || r.path.length === 0) continue;
      r.path.forEach((pt) => bounds.extend(pt));
      const isSelected = r.id === selectedRouteId;
      const strokeColor = r.isRecommended
        ? '#059669'
        : isSelected
          ? '#0891B2'
          : '#94A3B8';

      const polyline = new google.maps.Polyline({
        path: r.path,
        geodesic: true,
        strokeColor,
        strokeOpacity: isSelected ? 0.95 : 0.65,
        strokeWeight: isSelected ? 6 : 4,
        zIndex: isSelected ? 20 : 10,
        map,
      });
      created.push(polyline);
    }

    polylinesRef.current = created;
    if (!bounds.isEmpty()) {
      map.fitBounds(bounds, 48);
    }

    return () => {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
    };
  }, [map, routes, selectedRouteId]);

  return (
    <>
      {origin && (
        <AdvancedMarker position={origin} title="Start Location">
          <Pin background="#0B1F3A" borderColor="#0891B2" glyphColor="#FFFFFF">
            <span className="text-[11px] font-bold">A</span>
          </Pin>
        </AdvancedMarker>
      )}
      {destination && (
        <AdvancedMarker position={destination} title="Destination">
          <Pin background="#059669" borderColor="#065F46" glyphColor="#FFFFFF">
            <span className="text-[11px] font-bold">B</span>
          </Pin>
        </AdvancedMarker>
      )}
    </>
  );
};

function sampleRoutePath(
  path: Array<{ lat: number; lng: number }>,
  count = 5
): Array<{ lat: number; lng: number }> {
  if (path.length <= count) return path;
  const samples: Array<{ lat: number; lng: number }> = [];
  for (let i = 0; i < count; i++) {
    const idx = Math.min(
      path.length - 1,
      Math.round((i / (count - 1)) * (path.length - 1))
    );
    samples.push(path[idx]);
  }
  return samples;
}

function normalizeLatLng(pt: google.maps.LatLng | google.maps.LatLngAltitude): {
  lat: number;
  lng: number;
} {
  const rawLat = (pt as unknown as { lat: number | (() => number) }).lat;
  const rawLng = (pt as unknown as { lng: number | (() => number) }).lng;
  return {
    lat: typeof rawLat === 'function' ? rawLat.call(pt) : Number(rawLat),
    lng: typeof rawLng === 'function' ? rawLng.call(pt) : Number(rawLng),
  };
}

export const CleanAirRoutesSection: React.FC<CleanAirRoutesSectionProps> = ({
  mapsApiKey,
  currentLocation,
  onRoutesAnalyzed,
}) => {
  const routesLib = useMapsLibrary('routes');

  const [origin, setOrigin] = useState<SelectedLocationPayload>({
    lat: currentLocation.lat,
    lng: currentLocation.lng,
    name: currentLocation.name,
    formattedAddress: currentLocation.formattedAddress,
  });
  const [destination, setDestination] = useState<SelectedLocationPayload | null>(null);
  const travelMode: RouteTravelMode = 'DRIVING';
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [analyzedRoutes, setAnalyzedRoutes] = useState<AnalyzedRouteOption[]>([]);
  const [selectedRouteId, setSelectedRouteId] = useState<string | null>(null);

  useEffect(() => {
    setOrigin({
      lat: currentLocation.lat,
      lng: currentLocation.lng,
      name: currentLocation.name,
      formattedAddress: currentLocation.formattedAddress,
    });
  }, [currentLocation.lat, currentLocation.lng, currentLocation.name, currentLocation.formattedAddress]);

  const computeCleanAirRoutes = async () => {
    if (!destination) {
      setError('Please select a destination to compare routes.');
      return;
    }
    if (!routesLib?.Route) {
      setError('Google Maps Routes library is still loading. Please try again in a moment.');
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const request: google.maps.routes.ComputeRoutesRequest = {
        origin: { lat: origin.lat, lng: origin.lng },
        destination: { lat: destination.lat, lng: destination.lng },
        travelMode,
        computeAlternativeRoutes: true,
        fields: ['path', 'distanceMeters', 'durationMillis', 'viewport', 'localizedValues'],
        internalUsageAttributionIds: ['gmp_mcp_codeassist_v1_aistudio'],
      };

      const { routes } = await routesLib.Route.computeRoutes(request);

      if (!routes || routes.length === 0) {
        setError('No routes were found between these locations for the selected travel mode.');
        setAnalyzedRoutes([]);
        setLoading(false);
        return;
      }

      // If only 1 route came back for DRIVING, also compute an avoidHighways alternative for clean-air comparison
      let rawRoutes = [...routes];
      if (rawRoutes.length === 1 && travelMode === 'DRIVING') {
        try {
          const altRes = await routesLib.Route.computeRoutes({
            ...request,
            computeAlternativeRoutes: false,
            routeModifiers: { avoidHighways: true },
          });
          const altRoute = altRes.routes?.[0];
          if (
            altRoute &&
            altRoute.distanceMeters !== rawRoutes[0].distanceMeters
          ) {
            rawRoutes.push(altRoute);
          }
        } catch {
          // Alternative modifier route optional
        }
      }

      const routePayloads = rawRoutes.map((r, idx) => {
        const path = (r.path || []).map(normalizeLatLng);
        const samples = sampleRoutePath(
          path.length > 0
            ? path
            : [
                { lat: origin.lat, lng: origin.lng },
                { lat: destination.lat, lng: destination.lng },
              ],
          5
        );
        return {
          id: `route-${idx}`,
          label: `Route ${String.fromCharCode(65 + idx)}`,
          summary:
            r.localizedValues?.distance && r.localizedValues?.duration
              ? `${r.localizedValues.distance} · ${r.localizedValues.duration}`
              : '',
          distanceMeters: r.distanceMeters ?? 0,
          durationSeconds: Math.round((r.durationMillis ?? 600000) / 1000),
          path,
          samplePoints: samples,
        };
      });

      const expRes = await fetch('/api/routes/exposure', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          travelMode,
          routes: routePayloads.map(({ path: _p, ...rest }) => rest),
        }),
      });

      if (expRes.status === 429) {
        window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
      }

      if (!expRes.ok) {
        throw new Error('Could not evaluate air quality along the computed routes.');
      }

      const expJson = await expRes.json();
      if (expJson?.quotaExceeded) {
        window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
      }

      const merged: AnalyzedRouteOption[] = (expJson.routes || []).map(
        (analyzed: Omit<AnalyzedRouteOption, 'path'>, i: number) => ({
          ...analyzed,
          path: routePayloads[i]?.path || [],
        })
      );

      setAnalyzedRoutes(merged);
      const recommended = merged.find((m) => m.isRecommended) || merged[0];
      setSelectedRouteId(recommended?.id ?? null);
      onRoutesAnalyzed?.(merged);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('OVER_QUERY_LIMIT')) {
        window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
      }
      setError('Unable to compute routes right now. Please verify both locations and try again.');
    } finally {
      setLoading(false);
    }
  };

  const recommendedRoute = analyzedRoutes.find((r) => r.isRecommended);

  return (
    <div className="space-y-5">
      {/* Route Planner Controls */}
      <section className="bg-white border border-slate-200/90 rounded-2xl p-5 space-y-4">
        <div>
          <h1 className="text-lg font-bold text-[#0B1F3A]">
            AI Clean-Air Route Recommendation
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Compare available Google Maps routes by travel time, distance, and estimated corridor air pollution exposure.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          <div className="md:col-span-5">
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-medium text-slate-600">
                Starting Location
              </label>
              <button
                type="button"
                onClick={() =>
                  setOrigin({
                    lat: currentLocation.lat,
                    lng: currentLocation.lng,
                    name: currentLocation.name,
                    formattedAddress: currentLocation.formattedAddress,
                  })
                }
                className="text-[11px] font-medium text-cyan-700 hover:text-cyan-900 inline-flex items-center gap-1"
              >
                <Navigation className="w-3 h-3" />
                Use current location
              </button>
            </div>
            <LocationSearchBox
              initialValue={origin.name}
              placeholder="Choose start address or landmark..."
              onSelectLocation={setOrigin}
            />
          </div>

          <div className="md:col-span-5">
            <label className="block text-xs font-medium text-slate-600 mb-1.5">
              Destination
            </label>
            <LocationSearchBox
              initialValue={destination?.name || ''}
              placeholder="Where are you heading? (e.g., Central Park, University)..."
              onSelectLocation={setDestination}
            />
          </div>

          <div className="md:col-span-2">
            <button
              type="button"
              disabled={loading || !destination}
              onClick={() => void computeCleanAirRoutes()}
              className="w-full h-10 px-4 inline-flex items-center justify-center gap-1.5 text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 rounded-xl transition-colors whitespace-nowrap"
            >
              {loading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <RouteIcon className="w-4 h-4" />
              )}
              <span>Compare</span>
            </button>
          </div>
        </div>

        {error && (
          <div className="flex items-center gap-2 text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl px-3.5 py-2.5">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}
      </section>

      {/* Map + Route Comparison */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-7 bg-white border border-slate-200/90 rounded-2xl overflow-hidden">
          <div className="h-[460px] lg:h-[520px] w-full">
            {mapsApiKey ? (
              <GoogleMap
                mapId="DEMO_MAP_ID"
                defaultCenter={{ lat: origin.lat, lng: origin.lng }}
                defaultZoom={13}
                gestureHandling="greedy"
                internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
                style={{ width: '100%', height: '100%' }}
              >
                <RouteMapOverlay
                  routes={analyzedRoutes}
                  selectedRouteId={selectedRouteId}
                  origin={{ lat: origin.lat, lng: origin.lng }}
                  destination={
                    destination
                      ? { lat: destination.lat, lng: destination.lng }
                      : null
                  }
                />
              </GoogleMap>
            ) : (
              <div className="h-full flex items-center justify-center bg-sky-50 text-sm text-slate-600">
                Loading Google Maps...
              </div>
            )}
          </div>
        </div>

        <div className="lg:col-span-5 bg-white border border-slate-200/90 rounded-2xl p-5 flex flex-col justify-between">
          <div>
            <h2 className="text-sm font-bold text-[#0B1F3A] mb-3">
              Route Options & Air Exposure
            </h2>

            {analyzedRoutes.length === 0 ? (
              <div className="py-12 px-4 text-center space-y-2 border border-dashed border-slate-200 rounded-xl">
                <RouteIcon className="w-6 h-6 text-cyan-600 mx-auto" />
                <p className="text-sm font-medium text-[#0B1F3A]">
                  Enter a destination to compare routes
                </p>
                <p className="text-xs text-slate-500 max-w-xs mx-auto leading-relaxed">
                  We calculate available Google Maps routes and sample air quality readings along each corridor to recommend lower-exposure paths.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {recommendedRoute && (
                  <div className="bg-emerald-50/70 border border-emerald-200 rounded-xl p-3.5 text-xs text-emerald-950">
                    <div className="font-semibold flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                      <span>Recommendation: {recommendedRoute.label}</span>
                    </div>
                    <p className="mt-1 text-emerald-900 leading-relaxed">
                      {recommendedRoute.reason}
                    </p>
                  </div>
                )}

                <div className="space-y-2.5">
                  {analyzedRoutes.map((route) => {
                    const isSelected = route.id === selectedRouteId;
                    const cat = getAqiCategory(route.avgAqi);
                    const km = (route.distanceMeters / 1000).toFixed(1);
                    const mins = Math.max(1, Math.round(route.durationSeconds / 60));

                    return (
                      <button
                        key={route.id}
                        type="button"
                        onClick={() => setSelectedRouteId(route.id)}
                        className={`w-full text-left p-4 rounded-xl border transition-colors ${
                          isSelected
                            ? 'border-cyan-600 bg-sky-50/50'
                            : 'border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-bold text-[#0B1F3A]">
                              {route.label}
                            </span>
                            {route.isRecommended && (
                              <span className="text-[11px] font-semibold text-emerald-700">
                                · Cleaner Air Pick
                              </span>
                            )}
                          </div>
                          <span
                            className="font-mono text-sm font-bold tabular-nums"
                            style={{ color: cat.colorHex }}
                          >
                            Avg AQI {route.avgAqi}
                          </span>
                        </div>

                        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600 tabular-nums">
                          <span className="inline-flex items-center gap-1">
                            <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
                            {km} km
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Clock className="w-3.5 h-3.5 text-slate-400" />
                            {mins} min
                          </span>
                          <span>Peak AQI {route.peakAqi}</span>
                          <span>PM2.5 ~{route.avgPm25} µg/m³</span>
                        </div>

                        <p className="mt-2 text-xs text-slate-500 leading-relaxed">
                          {route.reason}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          <p className="mt-4 pt-3 border-t border-slate-100 text-[11px] text-slate-500 leading-relaxed">
            Note: Street-level sensors are not available on every road segment. Route exposure comparisons are approximate estimates combining Google Maps Routes with available corridor air quality readings.
          </p>
        </div>
      </div>
    </div>
  );
};
