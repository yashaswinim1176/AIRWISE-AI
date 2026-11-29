import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { APIProvider } from '@vis.gl/react-google-maps';
import { Loader2, Navigation, Wind } from 'lucide-react';
import type {
  AirQualityOverview,
  AnalyzedRouteOption,
  ChatMessage,
  ForecastPoint,
  LocationInfo,
  NavSection,
  NearbyReadingPoint,
  PollutantReading,
} from './types/airwise';
import type { SelectedLocationPayload } from './components/LocationSearchBox';
import { pm25ToUsAqi } from './utils/aqi';
import { DashboardSection } from './components/DashboardSection';
import { AssistantSection } from './components/AssistantSection';
import { LiveMapSection } from './components/LiveMapSection';
import { CleanAirRoutesSection } from './components/CleanAirRoutesSection';

const DEFAULT_LOCATION: LocationInfo = {
  lat: 40.7128,
  lng: -74.006,
  name: 'Manhattan, New York',
  area: 'Lower Manhattan',
  city: 'New York',
  country: 'United States',
  formattedAddress: 'New York, NY, USA',
  source: 'Default city',
  mode: 'default',
};

const INITIAL_ASSISTANT_MESSAGE: ChatMessage = {
  id: 'welcome',
  role: 'assistant',
  content:
    'Hello! I am AIRWISE AI Assistant. Ask me whether it is safe to jog today, if children should play outdoors, whether you need an N95 mask, or where cleaner air is nearby.',
  timestamp: new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }),
};

const CHAT_STORAGE_KEY = 'airwise_chat_history_v1';
const LAST_OVERVIEW_STORAGE_KEY = 'airwise_last_overview_v1';

function linearSubIndex(value: number, bps: Array<[number, number, number, number]>): number {
  const c = Math.max(0, value);
  for (const [cLow, cHigh, iLow, iHigh] of bps) {
    if (c <= cHigh) {
      return Math.round(((iHigh - iLow) / (cHigh - cLow)) * (c - cLow) + iLow);
    }
  }
  return 500;
}

function isLikelyIndiaCoords(lat: number, lng: number): boolean {
  return lat >= 6 && lat <= 37.5 && lng >= 68 && lng <= 97.5;
}

function computeIndiaNaqiClient(pm25: number | null, pm10: number | null): number | null {
  const subs: number[] = [];
  if (pm25 !== null && Number.isFinite(pm25)) {
    subs.push(
      linearSubIndex(pm25, [
        [0, 30, 0, 50],
        [30.1, 60, 51, 100],
        [60.1, 90, 101, 200],
        [90.1, 120, 201, 300],
        [120.1, 250, 301, 400],
        [250.1, 500, 401, 500],
      ])
    );
  }
  if (pm10 !== null && Number.isFinite(pm10)) {
    subs.push(
      linearSubIndex(pm10, [
        [0, 50, 0, 50],
        [50.1, 100, 51, 100],
        [100.1, 250, 101, 200],
        [250.1, 350, 201, 300],
        [350.1, 430, 301, 400],
        [430.1, 800, 401, 500],
      ])
    );
  }
  return subs.length > 0 ? Math.max(...subs) : null;
}

function wmoCodeToText(code: number | null | undefined): string {
  if (code === null || code === undefined) return 'Partly Cloudy';
  if (code === 0) return 'Clear Sky';
  if (code <= 3) return 'Partly Cloudy';
  if (code <= 48) return 'Foggy / Hazy';
  if (code <= 57) return 'Light Drizzle';
  if (code <= 67) return 'Rain';
  if (code <= 77) return 'Snow';
  if (code <= 82) return 'Rain Showers';
  if (code >= 95) return 'Thunderstorm';
  return 'Cloudy';
}

function haversineDistanceKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) ** 2;
  return Number((R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))).toFixed(1));
}

async function fetchDirectOpenMeteoOverview(
  lat: number,
  lng: number,
  signal?: AbortSignal
): Promise<AirQualityOverview | null> {
  const aqUrl = new URL('https://air-quality-api.open-meteo.com/v1/air-quality');
  aqUrl.searchParams.set('latitude', String(lat));
  aqUrl.searchParams.set('longitude', String(lng));
  aqUrl.searchParams.set(
    'current',
    'us_aqi,pm10,pm2_5,carbon_monoxide,nitrogen_dioxide,sulphur_dioxide,ozone'
  );
  aqUrl.searchParams.set('hourly', 'us_aqi,pm10,pm2_5');
  aqUrl.searchParams.set('past_hours', '12');
  aqUrl.searchParams.set('forecast_hours', '24');
  aqUrl.searchParams.set('timezone', 'auto');

  const wxUrl = new URL('https://api.open-meteo.com/v1/forecast');
  wxUrl.searchParams.set('latitude', String(lat));
  wxUrl.searchParams.set('longitude', String(lng));
  wxUrl.searchParams.set(
    'current',
    'temperature_2m,relative_humidity_2m,apparent_temperature,wind_speed_10m,weather_code,surface_pressure,is_day'
  );
  wxUrl.searchParams.set('timezone', 'auto');

  const [aqRes, wxRes] = await Promise.allSettled([
    fetch(aqUrl.toString(), { signal }),
    fetch(wxUrl.toString(), { signal }),
  ]);

  if (aqRes.status !== 'fulfilled' || !aqRes.value.ok) {
    return null;
  }

  const aqJson = await aqRes.value.json();
  const curr = aqJson?.current || {};
  const pm25 = typeof curr.pm2_5 === 'number' && Number.isFinite(curr.pm2_5) ? Number(curr.pm2_5.toFixed(1)) : null;
  const pm10 = typeof curr.pm10 === 'number' && Number.isFinite(curr.pm10) ? Number(curr.pm10.toFixed(1)) : null;
  const useIndia = isLikelyIndiaCoords(lat, lng);
  const indiaNaqi = useIndia ? computeIndiaNaqiClient(pm25, pm10) : null;
  const currentAqi =
    indiaNaqi !== null
      ? indiaNaqi
      : typeof curr.us_aqi === 'number' && Number.isFinite(curr.us_aqi)
        ? Math.round(curr.us_aqi)
        : pm25 !== null
          ? pm25ToUsAqi(pm25)
          : 50;

  let updatedAt = new Date().toISOString();
  try {
    if (curr.time) updatedAt = new Date(curr.time).toISOString();
  } catch {
    // Keep ISO fallback
  }

  const pollutants: PollutantReading[] = [
    pm25 !== null ? { code: 'pm25', name: 'PM2.5', value: pm25, unit: 'µg/m³' } : null,
    pm10 !== null ? { code: 'pm10', name: 'PM10', value: pm10, unit: 'µg/m³' } : null,
    typeof curr.nitrogen_dioxide === 'number'
      ? { code: 'no2', name: 'NO₂', value: Number(curr.nitrogen_dioxide.toFixed(1)), unit: 'µg/m³' }
      : null,
    typeof curr.ozone === 'number'
      ? { code: 'o3', name: 'O₃', value: Number(curr.ozone.toFixed(1)), unit: 'µg/m³' }
      : null,
    typeof curr.sulphur_dioxide === 'number'
      ? { code: 'so2', name: 'SO₂', value: Number(curr.sulphur_dioxide.toFixed(1)), unit: 'µg/m³' }
      : null,
    typeof curr.carbon_monoxide === 'number'
      ? { code: 'co', name: 'CO', value: Number(curr.carbon_monoxide.toFixed(1)), unit: 'µg/m³' }
      : null,
  ].filter((p): p is PollutantReading => p !== null);

  let weather: AirQualityOverview['weather'] = {
    temperatureC: null,
    feelsLikeC: null,
    humidity: null,
    windKmh: null,
    uvIndex: null,
    pressureMb: null,
    conditionText: 'Clear',
    isDaytime: true,
    source: 'Open-Meteo Weather API',
  };

  if (wxRes.status === 'fulfilled' && wxRes.value.ok) {
    try {
      const wxJson = await wxRes.value.json();
      const cw = wxJson?.current;
      if (cw) {
        weather = {
          temperatureC: typeof cw.temperature_2m === 'number' ? Number(cw.temperature_2m.toFixed(1)) : null,
          feelsLikeC: typeof cw.apparent_temperature === 'number' ? Number(cw.apparent_temperature.toFixed(1)) : null,
          humidity: typeof cw.relative_humidity_2m === 'number' ? Math.round(cw.relative_humidity_2m) : null,
          windKmh: typeof cw.wind_speed_10m === 'number' ? Math.round(cw.wind_speed_10m) : null,
          uvIndex: null,
          pressureMb: typeof cw.surface_pressure === 'number' ? Math.round(cw.surface_pressure) : null,
          conditionText: wmoCodeToText(cw.weather_code),
          isDaytime: cw.is_day === 1,
          source: 'Open-Meteo Weather API',
        };
      }
    } catch {
      // Ignore weather parse failure
    }
  }

  const history: ForecastPoint[] = [];
  const forecast: ForecastPoint[] = [];
  const times: string[] = aqJson?.hourly?.time || [];
  const aqis: number[] = aqJson?.hourly?.us_aqi || [];
  const pm25s: number[] = aqJson?.hourly?.pm2_5 || [];
  const pm10s: number[] = aqJson?.hourly?.pm10 || [];
  const nowMs = Date.now();

  for (let i = 0; i < times.length; i++) {
    const tMs = new Date(times[i]).getTime();
    const p25 = typeof pm25s[i] === 'number' ? Number(pm25s[i].toFixed(1)) : null;
    const p10 = typeof pm10s[i] === 'number' ? Number(pm10s[i].toFixed(1)) : null;
    const naqi = useIndia ? computeIndiaNaqiClient(p25, p10) : null;
    const point: ForecastPoint = {
      time: times[i],
      label: new Date(times[i]).toLocaleTimeString([], { hour: 'numeric' }),
      aqi:
        naqi !== null
          ? naqi
          : typeof aqis[i] === 'number'
            ? Math.round(aqis[i])
            : pm25ToUsAqi(p25 ?? 12),
      pm25: p25,
      pm10: p10,
      isPrediction: tMs > nowMs,
    };
    if (tMs <= nowMs) {
      history.push(point);
    } else {
      forecast.push(point);
    }
  }

  const trimmedHistory = history.slice(-12);
  const trimmedForecast = forecast.slice(0, 24);
  const in6h = trimmedForecast[Math.min(5, trimmedForecast.length - 1)]?.aqi ?? null;
  const in12h = trimmedForecast[Math.min(11, trimmedForecast.length - 1)]?.aqi ?? null;
  const in24h = trimmedForecast[Math.min(23, trimmedForecast.length - 1)]?.aqi ?? null;
  const avgFc =
    trimmedForecast.length > 0
      ? trimmedForecast.reduce((sum, p) => sum + p.aqi, 0) / trimmedForecast.length
      : currentAqi;
  const delta = avgFc - currentAqi;
  const trend: 'improving' | 'worsening' | 'steady' =
    delta <= -8 ? 'improving' : delta >= 8 ? 'worsening' : 'steady';

  let bestWindow = 'Next 24 hours remain fairly consistent';
  if (trimmedForecast.length >= 4) {
    let minIdx = 0;
    for (let i = 1; i < trimmedForecast.length; i++) {
      if (trimmedForecast[i].aqi < trimmedForecast[minIdx].aqi) minIdx = i;
    }
    const startWin = trimmedForecast[minIdx];
    const endWin = trimmedForecast[Math.min(minIdx + 2, trimmedForecast.length - 1)];
    bestWindow = `${startWin.label} – ${endWin.label} (est. AQI ~${startWin.aqi})`;
  }

  return {
    location: { lat, lng },
    current: {
      aqi: currentAqi,
      uaqi: null,
      pm25,
      pm10,
      dominantPollutant: (pm25 ?? 0) >= (pm10 ?? 0) * 0.5 ? 'pm25' : 'pm10',
      pollutants,
      healthAdvice: {
        general: '',
        athletes: '',
        children: '',
        elderly: '',
        sensitive: '',
      },
      updatedAt,
      source: 'Open-Meteo Regional Air Quality (Approximate Fallback)',
      isApproximate: true,
    },
    weather,
    history: trimmedHistory,
    forecast: trimmedForecast,
    forecastSummary: {
      in6h,
      in12h,
      in24h,
      trend,
      recommendation:
        trend === 'improving'
          ? 'Air quality is projected to improve over the next 12–24 hours.'
          : trend === 'worsening'
            ? 'Pollution levels may rise in the coming hours; plan outdoor exercise earlier.'
            : 'Air quality is expected to stay relatively steady over the next 24 hours.',
      bestWindow,
    },
  };
}

async function fetchDirectOpenMeteoNearby(
  lat: number,
  lng: number,
  signal?: AbortSignal
): Promise<NearbyReadingPoint[]> {
  const offsets = [
    { id: 'north', directionLabel: 'North Sector', dLat: 0.038, dLng: 0.005 },
    { id: 'northeast', directionLabel: 'Northeast Zone', dLat: 0.048, dLng: 0.052 },
    { id: 'east', directionLabel: 'East Corridor', dLat: 0.004, dLng: 0.045 },
    { id: 'southeast', directionLabel: 'Southeast District', dLat: -0.045, dLng: 0.048 },
    { id: 'south', directionLabel: 'South Basin', dLat: -0.036, dLng: -0.006 },
    { id: 'southwest', directionLabel: 'Southwest Parklands', dLat: -0.05, dLng: -0.052 },
    { id: 'west', directionLabel: 'West Quarter', dLat: -0.004, dLng: -0.044 },
    { id: 'northwest', directionLabel: 'Northwest Ridge', dLat: 0.046, dLng: -0.048 },
  ];
  const coords = offsets.map((o) => ({
    ...o,
    lat: Number((lat + o.dLat).toFixed(5)),
    lng: Number((lng + o.dLng).toFixed(5)),
  }));
  const lats = coords.map((c) => c.lat).join(',');
  const lngs = coords.map((c) => c.lng).join(',');
  const res = await fetch(
    `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${lats}&longitude=${lngs}&current=us_aqi,pm2_5,pm10`,
    { signal }
  );
  if (!res.ok) return [];
  const json = await res.json();
  const list = Array.isArray(json) ? json : [json];
  const useIndia = isLikelyIndiaCoords(lat, lng);

  return coords.map((c, idx) => {
    const item = list[idx]?.current || {};
    const pm25 = typeof item.pm2_5 === 'number' ? Number(item.pm2_5.toFixed(1)) : null;
    const pm10 = typeof item.pm10 === 'number' ? Number(item.pm10.toFixed(1)) : null;
    const naqi = useIndia ? computeIndiaNaqiClient(pm25, pm10) : null;
    const aqi =
      naqi !== null
        ? naqi
        : typeof item.us_aqi === 'number'
          ? Math.round(item.us_aqi)
          : pm25 !== null
            ? pm25ToUsAqi(pm25)
            : 50;
    return {
      id: c.id,
      name: c.directionLabel,
      directionLabel: c.directionLabel,
      lat: c.lat,
      lng: c.lng,
      aqi,
      pm25,
      pm10,
      distanceKm: haversineDistanceKm(lat, lng, c.lat, c.lng),
      source: 'Open-Meteo Regional Grid (Fallback)',
      isEstimate: true,
    };
  });
}

function buildBaselineApproximateOverview(
  lat: number,
  lng: number,
  nearbyFallback: NearbyReadingPoint[]
): AirQualityOverview {
  const validNearby = nearbyFallback.filter((p) => Number.isFinite(p.aqi));
  const avgAqi =
    validNearby.length > 0
      ? Math.round(validNearby.reduce((s, p) => s + p.aqi, 0) / validNearby.length)
      : 55;
  const pm25Vals = validNearby.map((p) => p.pm25).filter((v): v is number => v !== null);
  const avgPm25 =
    pm25Vals.length > 0
      ? Number((pm25Vals.reduce((s, v) => s + v, 0) / pm25Vals.length).toFixed(1))
      : null;

  return {
    location: { lat, lng },
    current: {
      aqi: avgAqi,
      uaqi: null,
      pm25: avgPm25,
      pm10: null,
      dominantPollutant: 'pm25',
      pollutants: avgPm25 !== null ? [{ code: 'pm25', name: 'PM2.5', value: avgPm25, unit: 'µg/m³' }] : [],
      healthAdvice: {
        general: '',
        athletes: '',
        children: '',
        elderly: '',
        sensitive: '',
      },
      updatedAt: new Date().toISOString(),
      source: 'Approximate Regional Baseline (Live feeds temporarily unavailable)',
      isApproximate: true,
    },
    weather: {
      temperatureC: null,
      feelsLikeC: null,
      humidity: null,
      windKmh: null,
      uvIndex: null,
      pressureMb: null,
      conditionText: 'Unavailable offline',
      isDaytime: true,
      source: 'Offline fallback',
    },
    history: [],
    forecast: [],
    forecastSummary: {
      in6h: avgAqi,
      in12h: avgAqi,
      in24h: avgAqi,
      trend: 'steady',
      recommendation: 'Showing approximate baseline while live air quality feeds reconnect.',
      bestWindow: 'Refresh shortly for updated hourly forecast estimates',
    },
  };
}

const GOOGLE_MAPS_ENABLED = import.meta.env.VITE_ENABLE_GOOGLE_MAPS === 'true';

export default function App() {
  const [activeSection, setActiveSection] = useState<NavSection>('dashboard');
  const [mapsApiKey, setMapsApiKey] = useState<string>(
    GOOGLE_MAPS_ENABLED
      ? (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined) || ''
      : ''
  );
  const [quotaExceeded, setQuotaExceeded] = useState(false);

  const [location, setLocation] = useState<LocationInfo>(DEFAULT_LOCATION);
  const [locationSharingEnabled, setLocationSharingEnabled] = useState<boolean>(true);
  const [locating, setLocating] = useState<boolean>(false);
  const [gpsNotice, setGpsNotice] = useState<string | null>(null);

  const [overview, setOverview] = useState<AirQualityOverview | null>(null);
  const [overviewLoading, setOverviewLoading] = useState<boolean>(true);
  const [overviewError, setOverviewError] = useState<string | null>(null);

  const [nearbyPoints, setNearbyPoints] = useState<NearbyReadingPoint[]>([]);
  const [nearbyLoading, setNearbyLoading] = useState<boolean>(false);

  const [alertThreshold, setAlertThreshold] = useState<number>(100);
  const [notificationPermission, setNotificationPermission] = useState<
    NotificationPermission | 'unsupported'
  >(() => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      return 'unsupported';
    }
    return Notification.permission;
  });

  const [messages, setMessages] = useState<ChatMessage[]>(() => {
    try {
      const saved = localStorage.getItem(CHAT_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // Ignore storage error
    }
    return [INITIAL_ASSISTANT_MESSAGE];
  });
  const [assistantSending, setAssistantSending] = useState<boolean>(false);
  const [activeRoutes, setActiveRoutes] = useState<AnalyzedRouteOption[]>([]);

  const lastNotifiedRef = useRef<string>('');
  const didInitialLocateRef = useRef<boolean>(false);
  const requestSeqRef = useRef<number>(0);
  const fetchAbortRef = useRef<AbortController | null>(null);
  const overviewCacheRef = useRef<Map<string, AirQualityOverview>>(new Map());
  const nearbyCacheRef = useRef<Map<string, NearbyReadingPoint[]>>(new Map());
  const lastKnownNearbyRef = useRef<NearbyReadingPoint[]>([]);
  const lastKnownOverviewRef = useRef<AirQualityOverview | null>(
    (() => {
      try {
        const saved = localStorage.getItem(LAST_OVERVIEW_STORAGE_KEY);
        if (saved) {
          const parsed = JSON.parse(saved);
          if (parsed?.current && typeof parsed.current.aqi === 'number') {
            return parsed as AirQualityOverview;
          }
        }
      } catch {
        // Ignore storage errors
      }
      return null;
    })()
  );

  // Listen for Case A GMP quota exceeded events
  useEffect(() => {
    const handler = () => setQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', handler);
    return () => window.removeEventListener('gmp-quota-exceeded', handler);
  }, []);

  // Load runtime Maps key only if Google Maps integration is explicitly enabled
  useEffect(() => {
    if (!GOOGLE_MAPS_ENABLED || mapsApiKey) return;
    fetch('/api/config')
      .then((r) => r.json())
      .then((data) => {
        if (data?.mapsApiKey) setMapsApiKey(data.mapsApiKey);
      })
      .catch(() => {
        // Handled cleanly
      });
  }, [mapsApiKey]);

  // Persist chat history
  useEffect(() => {
    try {
      localStorage.setItem(CHAT_STORAGE_KEY, JSON.stringify(messages.slice(-30)));
    } catch {
      // Ignore storage error
    }
  }, [messages]);

  const loadAirQualityAndNearby = useCallback(
    async (lat: number, lng: number, seqId?: number, signal?: AbortSignal) => {
      const activeSeq = seqId ?? ++requestSeqRef.current;
      const controller = signal ? null : new AbortController();
      const activeSignal = signal ?? controller?.signal;

      if (!signal) {
        fetchAbortRef.current?.abort();
        fetchAbortRef.current = controller;
      }

      const coordKey = `${lat.toFixed(2)},${lng.toFixed(2)}`;
      setOverviewLoading(true);
      setOverviewError(null);
      setNearbyLoading(true);

      const commitOverview = (data: AirQualityOverview, persist = true) => {
        if (requestSeqRef.current !== activeSeq || activeSignal?.aborted) return;
        overviewCacheRef.current.set(coordKey, data);
        lastKnownOverviewRef.current = data;
        if (persist) {
          try {
            localStorage.setItem(LAST_OVERVIEW_STORAGE_KEY, JSON.stringify(data));
          } catch {
            // Ignore storage quota errors
          }
        }
        setOverview(data);
        setOverviewError(null);
      };

      const nearbyPromise = (async () => {
        try {
          const res = await fetch(`/api/air-quality/nearby?lat=${lat}&lng=${lng}`, {
            signal: activeSignal,
          });
          if (res.status === 429) {
            window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
          }
          const rawText = await res.text();
          let data: any = null;
          try {
            data = rawText ? JSON.parse(rawText) : null;
          } catch {
            data = null;
          }
          if (data?.quotaExceeded) {
            window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
          }
          if (res.ok && Array.isArray(data?.points) && data.points.length > 0) {
            if (requestSeqRef.current === activeSeq && !activeSignal?.aborted) {
              nearbyCacheRef.current.set(coordKey, data.points);
              lastKnownNearbyRef.current = data.points;
              setNearbyPoints(data.points);
            }
            return data.points as NearbyReadingPoint[];
          }
        } catch (err: unknown) {
          if ((err as { name?: string })?.name === 'AbortError' || activeSignal?.aborted) {
            return [] as NearbyReadingPoint[];
          }
        }

        // Direct browser fallback for nearby grid if backend nearby endpoint failed
        try {
          const directPoints = await fetchDirectOpenMeteoNearby(lat, lng, activeSignal);
          if (directPoints.length > 0 && requestSeqRef.current === activeSeq && !activeSignal?.aborted) {
            nearbyCacheRef.current.set(coordKey, directPoints);
            lastKnownNearbyRef.current = directPoints;
            setNearbyPoints(directPoints);
            return directPoints;
          }
        } catch {
          // Ignore and fall back to cached nearby points
        }

        const cachedNearby = nearbyCacheRef.current.get(coordKey) || lastKnownNearbyRef.current;
        if (cachedNearby.length > 0 && requestSeqRef.current === activeSeq && !activeSignal?.aborted) {
          setNearbyPoints(cachedNearby);
        }
        return cachedNearby;
      })().finally(() => {
        if (requestSeqRef.current === activeSeq) {
          setNearbyLoading(false);
        }
      });

      const overviewPromise = (async () => {
        for (let attempt = 0; attempt < 2; attempt++) {
          if (activeSignal?.aborted) return;
          try {
            const res = await fetch(`/api/air-quality/overview?lat=${lat}&lng=${lng}`, {
              signal: activeSignal,
            });
            if (res.status === 429) {
              window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
            }
            const rawText = await res.text();
            let data: AirQualityOverview | null = null;
            try {
              data = rawText ? (JSON.parse(rawText) as AirQualityOverview) : null;
            } catch {
              data = null;
            }
            if (!res.ok || !data || !data.current) {
              throw new Error((data as unknown as { error?: string })?.error || 'Primary API unavailable');
            }
            if (data.quotaExceeded) {
              window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
            }
            commitOverview(data, true);
            return;
          } catch (err: unknown) {
            if ((err as { name?: string })?.name === 'AbortError' || activeSignal?.aborted) {
              return;
            }
            if (attempt === 0) {
              await new Promise((r) => setTimeout(r, 300));
            }
          }
        }

        if (activeSignal?.aborted) return;

        // Tier 1 Fallback: Direct client-side Open-Meteo API fetch
        try {
          const directOverview = await fetchDirectOpenMeteoOverview(lat, lng, activeSignal);
          if (directOverview) {
            commitOverview(directOverview, true);
            return;
          }
        } catch (err: unknown) {
          if ((err as { name?: string })?.name === 'AbortError' || activeSignal?.aborted) {
            return;
          }
        }

        // Tier 2 Fallback: Exact coordinate cache or last-known reading (approximate)
        const cached = overviewCacheRef.current.get(coordKey) || lastKnownOverviewRef.current;
        if (cached) {
          const baseSource = cached.current.source.replace(/\s*\(Last Known[^)]*\)/i, '');
          const approxOverview: AirQualityOverview = {
            ...cached,
            location: { lat, lng },
            current: {
              ...cached.current,
              isApproximate: true,
              source: `${baseSource} (Last Known · Approximate)`,
            },
          };
          commitOverview(approxOverview, false);
          return;
        }

        // Tier 3 Fallback: Synthesize approximate baseline from nearby grid if available
        const fallbackNearby = await nearbyPromise;
        const baselineOverview = buildBaselineApproximateOverview(lat, lng, fallbackNearby);
        commitOverview(baselineOverview, false);
      })().finally(() => {
        if (requestSeqRef.current === activeSeq) {
          setOverviewLoading(false);
        }
      });

      await Promise.all([overviewPromise, nearbyPromise]);
    },
    []
  );

  const updateLocationFromCoords = useCallback(
    async (
      lat: number,
      lng: number,
      mode: LocationInfo['mode'],
      customName?: string,
      customAddr?: string
    ) => {
      const seqId = ++requestSeqRef.current;
      fetchAbortRef.current?.abort();
      const controller = new AbortController();
      fetchAbortRef.current = controller;

      // Update coordinates and known label immediately so UI & Map respond right away
      setLocation((prev) => ({
        lat,
        lng,
        name: customName || `${lat.toFixed(4)}, ${lng.toFixed(4)}`,
        area: customName || prev.area || 'Selected Area',
        city: customName || prev.city || 'Selected Location',
        country: prev.country || '',
        formattedAddress: customAddr || `${lat.toFixed(4)}, ${lng.toFixed(4)}`,
        source: customName ? 'Selected Location' : 'GPS Coordinates',
        mode,
      }));

      const reversePromise = fetch(`/api/geocode/reverse?lat=${lat}&lng=${lng}`, {
        signal: controller.signal,
      })
        .then(async (revRes) => {
          if (revRes.status === 429) {
            window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
          }
          const rev = await revRes.json();
          if (rev?.quotaExceeded) {
            window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
          }
          if (requestSeqRef.current !== seqId || controller.signal.aborted) return;

          setLocation({
            lat,
            lng,
            name: customName || rev.name || `${lat.toFixed(4)}, ${lng.toFixed(4)}`,
            area: rev.area || customName || 'Selected Area',
            city: rev.city || customName || 'Urban Area',
            country: rev.country || '',
            formattedAddress: customAddr || rev.formattedAddress || rev.name || '',
            source: rev.source || 'Geocoding',
            mode,
          });
        })
        .catch(() => {
          // Keep coordinate label if reverse geocoding fails
        });

      await Promise.all([
        reversePromise,
        loadAirQualityAndNearby(lat, lng, seqId, controller.signal),
      ]);
    },
    [loadAirQualityAndNearby]
  );

  const requestAccuratePosition = useCallback(
    (preferHighAccuracy: boolean): Promise<GeolocationPosition> => {
      return new Promise((resolve, reject) => {
        if (typeof navigator === 'undefined' || !navigator.geolocation) {
          reject(new Error('UNSUPPORTED'));
          return;
        }

        const getPos = (options: PositionOptions) =>
          new Promise<GeolocationPosition>((res, rej) =>
            navigator.geolocation.getCurrentPosition(res, rej, options)
          );

        if (!preferHighAccuracy) {
          getPos({ enableHighAccuracy: false, timeout: 7000, maximumAge: 60000 })
            .then(resolve)
            .catch(reject);
          return;
        }

        // High-accuracy GPS fix first, with short watch refinement if initial fix is coarse (>350m)
        getPos({ enableHighAccuracy: true, timeout: 12000, maximumAge: 0 })
          .then((firstPos) => {
            if (firstPos.coords.accuracy <= 350) {
              resolve(firstPos);
              return;
            }
            let bestPos = firstPos;
            let settled = false;
            let watchId: number | null = null;
            const finish = () => {
              if (settled) return;
              settled = true;
              if (watchId !== null) navigator.geolocation.clearWatch(watchId);
              resolve(bestPos);
            };
            const timer = window.setTimeout(finish, 3000);
            try {
              watchId = navigator.geolocation.watchPosition(
                (pos) => {
                  if (pos.coords.accuracy < bestPos.coords.accuracy) {
                    bestPos = pos;
                  }
                  if (bestPos.coords.accuracy <= 150) {
                    window.clearTimeout(timer);
                    finish();
                  }
                },
                () => {
                  window.clearTimeout(timer);
                  finish();
                },
                { enableHighAccuracy: true, maximumAge: 0 }
              );
              if (settled && watchId !== null) {
                navigator.geolocation.clearWatch(watchId);
              }
            } catch {
              window.clearTimeout(timer);
              finish();
            }
          })
          .catch((err: GeolocationPositionError) => {
            // Permission denied should not retry silently
            if (err?.code === 1) {
              reject(err);
              return;
            }
            // Retry once with standard network/Wi-Fi accuracy on timeout/unavailable
            getPos({ enableHighAccuracy: false, timeout: 8000, maximumAge: 30000 })
              .then(resolve)
              .catch(reject);
          });
      });
    },
    []
  );

  const handleLocateMe = useCallback(() => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setLocationSharingEnabled(false);
      setGpsNotice('Browser geolocation is unavailable in this environment. Use the search bar to select any city or neighborhood.');
      return;
    }

    setLocating(true);
    setGpsNotice(null);
    setLocationSharingEnabled(true);

    requestAccuratePosition(true)
      .then((pos) => {
        setGpsNotice(null);
        setLocationSharingEnabled(true);
        return updateLocationFromCoords(pos.coords.latitude, pos.coords.longitude, 'gps');
      })
      .catch((err: GeolocationPositionError | Error) => {
        setLocationSharingEnabled(false);
        const code = (err as GeolocationPositionError)?.code;
        if (code === 1) {
          setGpsNotice('Location access was denied. Enable browser location permission or search for your city below.');
        } else {
          setGpsNotice('Could not lock onto an accurate GPS signal right now. Use the search bar to pick your location.');
        }
        if (!overview) {
          void loadAirQualityAndNearby(location.lat, location.lng);
        }
      })
      .finally(() => {
        setLocating(false);
      });
  }, [loadAirQualityAndNearby, location.lat, location.lng, overview, requestAccuratePosition, updateLocationFromCoords]);

  // Initial location detection on mount (one-shot, respectful of permission)
  useEffect(() => {
    if (didInitialLocateRef.current) return;
    didInitialLocateRef.current = true;

    if (typeof navigator !== 'undefined' && navigator.geolocation) {
      setLocating(true);
      requestAccuratePosition(true)
        .then((pos) => {
          setLocationSharingEnabled(true);
          setGpsNotice(null);
          return updateLocationFromCoords(pos.coords.latitude, pos.coords.longitude, 'gps');
        })
        .catch(() => {
          setLocationSharingEnabled(false);
          void loadAirQualityAndNearby(DEFAULT_LOCATION.lat, DEFAULT_LOCATION.lng);
        })
        .finally(() => {
          setLocating(false);
        });
    } else {
      setLocationSharingEnabled(false);
      void loadAirQualityAndNearby(DEFAULT_LOCATION.lat, DEFAULT_LOCATION.lng);
    }
  }, [loadAirQualityAndNearby, requestAccuratePosition, updateLocationFromCoords]);

  // Browser Notification trigger when AQI exceeds threshold
  useEffect(() => {
    if (!overview || notificationPermission !== 'granted') return;
    const aqi = overview.current.aqi;
    if (aqi <= alertThreshold) return;

    const sig = `${location.lat.toFixed(2)}:${location.lng.toFixed(2)}:${alertThreshold}:${aqi}`;
    if (lastNotifiedRef.current === sig) return;
    lastNotifiedRef.current = sig;

    const body =
      aqi > 300
        ? `Very poor air quality (AQI ${aqi}) in ${location.name}. Avoid outdoor exercise.`
        : aqi > 200
          ? `Poor air quality (AQI ${aqi}) in ${location.name}. Limit outdoor activities.`
          : `Air quality in ${location.name} is AQI ${aqi}, above your ${alertThreshold} threshold.`;

    try {
      new Notification('AIRWISE AI Pollution Alert', { body });
    } catch {
      // Ignore environments restricting Notification constructor
    }
  }, [overview, alertThreshold, notificationPermission, location.lat, location.lng, location.name]);

  const handleRequestNotifications = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setNotificationPermission('unsupported');
      return;
    }
    const perm = await Notification.requestPermission();
    setNotificationPermission(perm);
  };

  const handleSelectLocation = (loc: SelectedLocationPayload) => {
    setGpsNotice(null);
    void updateLocationFromCoords(loc.lat, loc.lng, 'search', loc.name, loc.formattedAddress);
  };

  const handleToggleLocationSharing = () => {
    if (locationSharingEnabled) {
      setLocationSharingEnabled(false);
    } else {
      handleLocateMe();
    }
  };

  const cleanerNearbyArea = useMemo(() => {
    if (nearbyPoints.length === 0) return null;
    const sorted = [...nearbyPoints].sort((a, b) => a.aqi - b.aqi);
    return sorted[0];
  }, [nearbyPoints]);

  const sendAssistantMessage = useCallback(
    async (text: string) => {
      const userMsg: ChatMessage = {
        id: `u-${Date.now()}`,
        role: 'user',
        content: text,
        timestamp: new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }),
      };

      const updatedMessages = [...messages, userMsg];
      setMessages(updatedMessages);
      setAssistantSending(true);

      const recommendedRoute = activeRoutes.find((r) => r.isRecommended) || activeRoutes[0] || null;

      try {
        const res = await fetch('/api/assistant/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            message: text,
            history: updatedMessages.slice(-8),
            context: {
              locationName: location.name,
              coordinates: { lat: location.lat, lng: location.lng },
              aqi: overview?.current.aqi ?? null,
              pm25: overview?.current.pm25 ?? null,
              pm10: overview?.current.pm10 ?? null,
              dominantPollutant: overview?.current.dominantPollutant ?? null,
              temperatureC: overview?.weather.temperatureC ?? null,
              humidity: overview?.weather.humidity ?? null,
              windKmh: overview?.weather.windKmh ?? null,
              forecastSummary: overview?.forecastSummary ?? null,
              cleanerArea: cleanerNearbyArea
                ? {
                    name: cleanerNearbyArea.name,
                    aqi: cleanerNearbyArea.aqi,
                    distanceKm: cleanerNearbyArea.distanceKm,
                  }
                : null,
              activeRouteSummary: recommendedRoute
                ? {
                    label: recommendedRoute.label,
                    distanceMeters: recommendedRoute.distanceMeters,
                    avgAqi: recommendedRoute.avgAqi,
                    exposureSavingsPercent: recommendedRoute.exposureSavingsPercent,
                  }
                : null,
            },
          }),
        });

        const data = await res.json();
        const replyMsg: ChatMessage = {
          id: `a-${Date.now()}`,
          role: 'assistant',
          content:
            data?.reply ||
            'I could not process that request right now. Please try asking again.',
          timestamp: new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }),
          provider: data?.provider,
        };
        setMessages((prev) => [...prev, replyMsg]);
      } catch {
        setMessages((prev) => [
          ...prev,
          {
            id: `a-err-${Date.now()}`,
            role: 'assistant',
            content:
              'I encountered a connection issue reaching the assistant service. Please check your connection and try again.',
            timestamp: new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }),
          },
        ]);
      } finally {
        setAssistantSending(false);
      }
    },
    [activeRoutes, cleanerNearbyArea, location.lat, location.lng, location.name, messages, overview]
  );

  const handleAskAssistantFromDashboard = (question: string) => {
    setActiveSection('assistant');
    void sendAssistantMessage(question);
  };

  const navItems: Array<{ id: NavSection; label: string }> = [
    { id: 'dashboard', label: 'Dashboard' },
    { id: 'assistant', label: 'AI Assistant' },
    { id: 'map', label: 'Live Map' },
    { id: 'routes', label: 'Clean-Air Routes' },
  ];

  const appShell = (
    <div className="min-h-screen flex flex-col bg-[#F5F9FD] text-[#0B1F3A]">
      {/* Case A Quota Defense Banner */}
      {quotaExceeded && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 hover:text-amber-800"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
        </div>
      )}

      {/* Strict 3-Zone Top Bar Contract */}
      <header className="bg-white/95 backdrop-blur border-b border-slate-200/80 sticky top-0 z-40">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line Brand Wordmark */}
          <button
            type="button"
            onClick={() => setActiveSection('dashboard')}
            className="flex items-center gap-2 text-lg font-extrabold tracking-tight text-[#0B1F3A] whitespace-nowrap shrink-0"
          >
            <span className="w-7 h-7 rounded-lg bg-gradient-to-br from-cyan-600 to-emerald-500 flex items-center justify-center text-white">
              <Wind className="w-4 h-4" />
            </span>
            <span>AIRWISE AI</span>
          </button>

          {/* Zone 2: Exactly 4 Main Sections */}
          <nav
            aria-label="Primary Navigation"
            className="hidden md:flex items-center gap-7"
          >
            {navItems.map((item) => {
              const active = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveSection(item.id)}
                  className={`py-2 text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'border-cyan-600 text-[#0B1F3A] font-semibold'
                      : 'border-transparent text-slate-600 hover:text-[#0B1F3A]'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: 1 Primary Action */}
          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={handleLocateMe}
              disabled={locating}
              className="px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-[#0B1F3A] hover:bg-slate-800 disabled:opacity-75 rounded-xl inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
            >
              {locating ? (
                <Loader2 className="w-3.5 h-3.5 text-cyan-400 animate-spin" />
              ) : (
                <Navigation className="w-3.5 h-3.5 text-cyan-400" />
              )}
              <span>{locating ? 'Locating...' : 'Locate Me'}</span>
            </button>
          </div>
        </div>

        {/* Mobile Compact Section Bar (under 15% viewport height) */}
        <nav
          aria-label="Mobile Navigation"
          className="md:hidden border-t border-slate-100 px-3 py-1.5 flex items-center justify-around gap-1 bg-white"
        >
          {navItems.map((item) => {
            const active = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveSection(item.id)}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-sky-50 text-cyan-800 font-semibold'
                    : 'text-slate-600 hover:text-[#0B1F3A]'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6">
        {activeSection === 'dashboard' && (
          <DashboardSection
            location={location}
            overview={overview}
            loading={overviewLoading}
            locating={locating}
            gpsNotice={gpsNotice}
            onDismissGpsNotice={() => setGpsNotice(null)}
            error={overviewError}
            locationSharingEnabled={locationSharingEnabled}
            onToggleLocationSharing={handleToggleLocationSharing}
            onLocateMe={handleLocateMe}
            onSelectLocation={handleSelectLocation}
            alertThreshold={alertThreshold}
            onChangeAlertThreshold={setAlertThreshold}
            notificationPermission={notificationPermission}
            onRequestNotifications={() => void handleRequestNotifications()}
            onNavigate={setActiveSection}
            onAskAssistant={handleAskAssistantFromDashboard}
          />
        )}

        {activeSection === 'assistant' && (
          <AssistantSection
            location={location}
            currentAqi={overview?.current.aqi ?? null}
            messages={messages}
            isSending={assistantSending}
            onSendMessage={(text) => void sendAssistantMessage(text)}
            onClearChat={() => setMessages([INITIAL_ASSISTANT_MESSAGE])}
          />
        )}

        {activeSection === 'map' && (
          <LiveMapSection
            mapsApiKey={mapsApiKey}
            location={location}
            overview={overview}
            nearbyPoints={nearbyPoints}
            nearbyLoading={nearbyLoading}
            locating={locating}
            onLocateMe={handleLocateMe}
            onSelectLocation={handleSelectLocation}
            onRefreshNearby={() => void loadAirQualityAndNearby(location.lat, location.lng)}
          />
        )}

        {activeSection === 'routes' && (
          <CleanAirRoutesSection
            mapsApiKey={mapsApiKey}
            currentLocation={location}
            onRoutesAnalyzed={setActiveRoutes}
          />
        )}
      </main>

      {/* Quiet Footer */}
      <footer className="border-t border-slate-200/80 bg-white mt-auto">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-4 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500">
          <span>AIRWISE AI — Breathe Smarter. Live Healthier.</span>
          <span>
            Predictions and route exposure comparisons are informational estimates, not medical advice.
          </span>
        </div>
      </footer>
    </div>
  );

  if (mapsApiKey) {
    return (
      <APIProvider apiKey={mapsApiKey} libraries={['places', 'routes', 'marker']} language="en">
        {appShell}
      </APIProvider>
    );
  }

  return appShell;
}
