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

function haversineMeters(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number }
): number {
  const R = 6371000;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((a.lat * Math.PI) / 180) *
      Math.cos((b.lat * Math.PI) / 180) *
      Math.sin(dLng / 2) ** 2;
  return Math.round(R * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h)));
}

function buildDemoRoutes(
  origin: { lat: number; lng: number },
  destination: { lat: number; lng: number }
) {
  const straightMeters = Math.max(1200, haversineMeters(origin, destination));
  const dLat = destination.lat - origin.lat;
  const dLng = destination.lng - origin.lng;
  const len = Math.hypot(dLat, dLng) || 0.01;
  const perpLat = (-dLng / len) * Math.max(0.008, len * 0.16);
  const perpLng = (dLat / len) * Math.max(0.008, len * 0.16);

  const specs = [
    { id: 'route-0', label: 'Route A', curve: 0.15, distMult: 1.14, speedMps: 11.2 },
    { id: 'route-1', label: 'Route B', curve: -1.0, distMult: 1.24, speedMps: 10.4 },
    { id: 'route-2', label: 'Route C', curve: 1.15, distMult: 1.32, speedMps: 10.0 },
  ];

  return specs.map((spec) => {
    const path: Array<{ lat: number; lng: number }> = [];
    for (let i = 0; i <= 6; i++) {
      const t = i / 6;
      const arc = Math.sin(Math.PI * t) * spec.curve;
      path.push({
        lat: Number((origin.lat + dLat * t + perpLat * arc).toFixed(5)),
        lng: Number((origin.lng + dLng * t + perpLng * arc).toFixed(5)),
      });
    }
    const distanceMeters = Math.round(straightMeters * spec.distMult);
    const durationSeconds = Math.max(240, Math.round(distanceMeters / spec.speedMps));
    return {
      id: spec.id,
      label: spec.label,
      summary: `${(distanceMeters / 1000).toFixed(1)} km · ${Math.round(durationSeconds / 60)} min`,
      distanceMeters,
      durationSeconds,
      path,
      samplePoints: sampleRoutePath(path, 5),
    };
  });
}

function computeLocalDemoExposure(
  routePayloads: ReturnType<typeof buildDemoRoutes>
): AnalyzedRouteOption[] {
  const evaluated = routePayloads.map((r, idx) => {
    const avgAqi = idx === 1 ? 64 : idx === 2 ? 79 : 112;
    const peakAqi = idx === 1 ? 74 : idx === 2 ? 92 : 128;
    const avgPm25 = Number((avgAqi * 0.32).toFixed(1));
    const exposureScore = Number(
      (avgPm25 * Math.max(0.05, r.durationSeconds / 3600) * 0.7).toFixed(1)
    );
    return {
      id: r.id,
      index: idx,
      label: r.label,
      summary: r.summary,
      distanceMeters: r.distanceMeters,
      durationSeconds: r.durationSeconds,
      avgAqi,
      peakAqi,
      avgPm25,
      hotspotsCount: avgAqi > 100 ? 2 : 0,
      exposureScore,
      exposureSavingsPercent: idx === 1 ? 38 : idx === 2 ? 22 : 0,
      isRecommended: idx === 1,
      reason:
        idx === 1
          ? `${r.label} avoids primary arterial traffic with ~38% lower estimated corridor exposure (avg AQI ${avgAqi}).`
          : `Higher estimated corridor exposure (avg AQI ${avgAqi}, peak AQI ${peakAqi}).`,
      samplePoints: r.samplePoints.map((p) => ({ ...p, aqi: avgAqi, pm25: avgPm25 })),
      path: r.path,
      source: 'Demo Corridor Air Quality Model',
      isApproximate: true,
    };
  });
  return evaluated;
}

const DemoRouteMap: React.FC<{
  routes: AnalyzedRouteOption[];
  selectedRouteId: string | null;
  origin: { lat: number; lng: number; name?: string };
  destination: { lat: number; lng: number; name?: string } | null;
  onSelectRoute: (id: string) => void;
}> = ({ routes, selectedRouteId, origin, destination, onSelectRoute }) => {
  const allPts = [
    origin,
    ...(destination ? [destination] : []),
    ...routes.flatMap((r) => r.path || []),
  ];
  const minLat = Math.min(...allPts.map((p) => p.lat));
  const maxLat = Math.max(...allPts.map((p) => p.lat));
  const minLng = Math.min(...allPts.map((p) => p.lng));
  const maxLng = Math.max(...allPts.map((p) => p.lng));
  const padLat = Math.max(0.01, (maxLat - minLat) * 0.25);
  const padLng = Math.max(0.01, (maxLng - minLng) * 0.25);

  const project = (pt: { lat: number; lng: number }) => {
    const x =
      ((pt.lng - (minLng - padLng)) / (maxLng - minLng + padLng * 2)) * 520 + 40;
    const y =
      420 -
      ((pt.lat - (minLat - padLat)) / (maxLat - minLat + padLat * 2)) * 360;
    return { x, y };
  };

  const originSvg = project(origin);
  const destSvg = destination ? project(destination) : null;

  return (
    <div
      data-testid="demo-route-map"
      role="region"
      aria-label="Interactive Demo Clean-Air Route Map"
      className="relative h-full w-full bg-gradient-to-br from-[#EAF4FB] via-[#F4F9FD] to-[#E5F2F8] overflow-hidden select-none"
    >
      <div className="absolute top-3 left-3 z-10 flex items-center gap-2 bg-white/95 backdrop-blur border border-slate-200 rounded-xl px-3 py-1.5 shadow-sm">
        <span className="w-2 h-2 rounded-full bg-emerald-600" />
        <span className="text-xs font-semibold text-[#0B1F3A]">Demo Route Corridor Map</span>
      </div>

      <svg
        viewBox="0 0 600 460"
        className="w-full h-full"
        preserveAspectRatio="xMidYMid meet"
      >
        <defs>
          <pattern id="demo-route-grid" width="48" height="48" patternUnits="userSpaceOnUse">
            <path d="M 48 0 L 0 0 0 48" fill="none" stroke="#CBD5E1" strokeOpacity="0.45" strokeWidth="1" />
          </pattern>
        </defs>
        <rect width="600" height="460" fill="url(#demo-route-grid)" />

        {/* Route Polylines */}
        {[...routes]
          .sort((a, b) => (a.id === selectedRouteId ? 1 : b.id === selectedRouteId ? -1 : 0))
          .map((r) => {
            if (!r.path?.length) return null;
            const isSelected = r.id === selectedRouteId;
            const stroke = r.isRecommended
              ? '#059669'
              : isSelected
                ? '#0891B2'
                : '#94A3B8';
            const ptsStr = r.path
              .map((p) => {
                const proj = project(p);
                return `${proj.x.toFixed(1)},${proj.y.toFixed(1)}`;
              })
              .join(' ');
            return (
              <polyline
                key={r.id}
                points={ptsStr}
                fill="none"
                stroke={stroke}
                strokeWidth={isSelected ? 7 : 4.5}
                strokeOpacity={isSelected ? 0.95 : 0.65}
                strokeLinecap="round"
                strokeLinejoin="round"
                className="cursor-pointer transition-all"
                onClick={() => onSelectRoute(r.id)}
              />
            );
          })}

        {/* Origin Marker A */}
        <g transform={`translate(${originSvg.x}, ${originSvg.y})`}>
          <circle r="14" fill="#0B1F3A" stroke="#0891B2" strokeWidth="3" />
          <text
            textAnchor="middle"
            dy="4"
            fill="#FFFFFF"
            fontSize="12"
            fontWeight="bold"
          >
            A
          </text>
        </g>

        {/* Destination Marker B */}
        {destSvg && (
          <g transform={`translate(${destSvg.x}, ${destSvg.y})`}>
            <circle r="14" fill="#059669" stroke="#065F46" strokeWidth="3" />
            <text
              textAnchor="middle"
              dy="4"
              fill="#FFFFFF"
              fontSize="12"
              fontWeight="bold"
            >
              B
            </text>
          </g>
        )}
      </svg>

      {routes.length > 0 && (
        <div className="absolute bottom-3 left-3 right-3 flex flex-wrap items-center justify-between gap-2 bg-white/95 backdrop-blur border border-slate-200 rounded-xl px-3 py-2 text-[11px] text-slate-600">
          <div className="flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-1 rounded-full bg-[#059669]" />
              Cleaner Air Pick
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-1 rounded-full bg-[#94A3B8]" />
              Alternative Corridor
            </span>
          </div>
          <span>Click any corridor line or card to inspect</span>
        </div>
      )}
    </div>
  );
};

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

    setLoading(true);
    setError(null);

    try {
      let routePayloads: ReturnType<typeof buildDemoRoutes> = [];

      if (mapsApiKey && routesLib?.Route) {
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

        routePayloads = rawRoutes.map((r, idx) => {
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
      } else {
        // Demo Route Mode: generate deterministic alternative corridors without requiring live Google Routes API
        routePayloads = buildDemoRoutes(origin, destination);
      }

      let merged: AnalyzedRouteOption[] = [];
      try {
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

        merged = (expJson.routes || []).map(
          (analyzed: Omit<AnalyzedRouteOption, 'path'>, i: number) => ({
            ...analyzed,
            path: routePayloads[i]?.path || [],
          })
        );
      } catch {
        if (mapsApiKey && routesLib?.Route) {
          throw new Error('Could not evaluate air quality along the computed routes.');
        }
        merged = computeLocalDemoExposure(routePayloads);
      }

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
              <DemoRouteMap
                routes={analyzedRoutes}
                selectedRouteId={selectedRouteId}
                origin={{ lat: origin.lat, lng: origin.lng, name: origin.name }}
                destination={
                  destination
                    ? { lat: destination.lat, lng: destination.lng, name: destination.name }
                    : null
                }
                onSelectRoute={setSelectedRouteId}
              />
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
