import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const GMP_ATTRIBUTION_HEADER = 'gmp_mcp_codeassist_v1_aistudio';

export function isGoogleMapsEnabled(): boolean {
  return process.env.ENABLE_GOOGLE_MAPS === 'true';
}

function getMapsApiKey(): string {
  if (!isGoogleMapsEnabled()) return '';
  return (
    process.env.GOOGLE_MAPS_API_KEY ||
    process.env.VITE_GOOGLE_MAPS_API_KEY ||
    ''
  ).trim();
}

const DEMO_CITIES = [
  { id: 'demo-mandya', name: 'Mandya', area: 'Ashok Nagar', city: 'Mandya', country: 'India', formattedAddress: 'Mandya, Karnataka, India', lat: 12.5218, lng: 76.8951 },
  { id: 'demo-maddur', name: 'Maddur', area: 'Maddur Town', city: 'Maddur', country: 'India', formattedAddress: 'Maddur, Karnataka, India', lat: 12.5847, lng: 77.0439 },
  { id: 'demo-bengaluru', name: 'Bengaluru', area: 'MG Road', city: 'Bengaluru', country: 'India', formattedAddress: 'Bengaluru, Karnataka, India', lat: 12.9716, lng: 77.5946 },
  { id: 'demo-mysuru', name: 'Mysuru', area: 'Sayyaji Rao Road', city: 'Mysuru', country: 'India', formattedAddress: 'Mysuru, Karnataka, India', lat: 12.2958, lng: 76.6394 },
  { id: 'demo-ny', name: 'Manhattan, New York', area: 'Lower Manhattan', city: 'New York', country: 'United States', formattedAddress: 'New York, NY, USA', lat: 40.7128, lng: -74.006 },
  { id: 'demo-london', name: 'London', area: 'Westminster', city: 'London', country: 'United Kingdom', formattedAddress: 'London, United Kingdom', lat: 51.5074, lng: -0.1278 },
  { id: 'demo-delhi', name: 'New Delhi', area: 'Connaught Place', city: 'New Delhi', country: 'India', formattedAddress: 'New Delhi, Delhi, India', lat: 28.6139, lng: 77.209 },
  { id: 'demo-mumbai', name: 'Mumbai', area: 'Bandra', city: 'Mumbai', country: 'India', formattedAddress: 'Mumbai, Maharashtra, India', lat: 19.076, lng: 72.8777 },
];

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export function parseCoordinate(value: unknown, min: number, max: number): number | null {
  const num = Number(value);
  if (!Number.isFinite(num) || num < min || num > max) return null;
  return num;
}

function isQuotaError(status: number, bodyText: string): boolean {
  return (
    status === 429 ||
    bodyText.includes('RESOURCE_EXHAUSTED') ||
    bodyText.includes('OVER_QUERY_LIMIT')
  );
}

const STANDARD_500_INDEX_CODES = new Set([
  'ind_cpcb',
  'usa_epa',
  'chn_mep',
  'kor_cai',
  'mex_imeca',
  'sgp_psi',
  'twn_epa',
  'tha_pcd',
  'bra_sp',
  'arg_imc',
  'chl_sinca',
  'per_minam',
  'col_iboca',
]);

function isLikelyIndia(lat: number, lng: number): boolean {
  return lat >= 6 && lat <= 37.5 && lng >= 68 && lng <= 97.5;
}

function linearSubIndex(value: number, bps: Array<[number, number, number, number]>): number {
  const c = Math.max(0, value);
  for (const [cLow, cHigh, iLow, iHigh] of bps) {
    if (c <= cHigh) {
      return Math.round(((iHigh - iLow) / (cHigh - cLow)) * (c - cLow) + iLow);
    }
  }
  return 500;
}

export function pm25ToAqi(pm25: number): number {
  return linearSubIndex(pm25, [
    [0, 12.0, 0, 50],
    [12.1, 35.4, 51, 100],
    [35.5, 55.4, 101, 150],
    [55.5, 150.4, 151, 200],
    [150.5, 250.4, 201, 300],
    [250.5, 350.4, 301, 400],
    [350.5, 500.4, 401, 500],
  ]);
}

function pm10ToUsAqi(pm10: number): number {
  return linearSubIndex(pm10, [
    [0, 54, 0, 50],
    [55, 154, 51, 100],
    [155, 254, 101, 150],
    [255, 354, 151, 200],
    [355, 424, 201, 300],
    [425, 504, 301, 400],
    [505, 604, 401, 500],
  ]);
}

export function computeIndiaNaqi(pm25: number | null, pm10: number | null): number | null {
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

function uaqiToStandardEstimate(uaqi: number): number {
  // Google UAQI: 100 is best, 0 is worst. Map cleanly when local 0-500 index is absent.
  const clamped = Math.max(0, Math.min(100, uaqi));
  if (clamped >= 80) return Math.round(((100 - clamped) / 20) * 50);
  if (clamped >= 60) return Math.round(51 + ((80 - clamped) / 20) * 49);
  if (clamped >= 40) return Math.round(101 + ((60 - clamped) / 20) * 99);
  if (clamped >= 20) return Math.round(201 + ((40 - clamped) / 20) * 99);
  return Math.round(301 + ((20 - clamped) / 20) * 199);
}

export function extractStandardAqi(
  indexes: any[],
  pm25Val: number | null,
  pm10Val: number | null = null,
  lat?: number,
  lng?: number
): { aqi: number; uaqi: number | null } {
  const uaqiObj = indexes?.find((i) => i.code === 'uaqi');
  const localObj = indexes?.find(
    (i) => i.code !== 'uaqi' && typeof i.aqi === 'number' && STANDARD_500_INDEX_CODES.has(String(i.code))
  );
  const uaqi = typeof uaqiObj?.aqi === 'number' ? Math.round(uaqiObj.aqi) : null;

  if (localObj && typeof localObj.aqi === 'number') {
    return { aqi: Math.round(localObj.aqi), uaqi };
  }
  if (lat !== undefined && lng !== undefined && isLikelyIndia(lat, lng)) {
    const naqi = computeIndiaNaqi(pm25Val, pm10Val);
    if (naqi !== null) return { aqi: naqi, uaqi };
  }
  const usSubs: number[] = [];
  if (pm25Val !== null && Number.isFinite(pm25Val)) usSubs.push(pm25ToAqi(pm25Val));
  if (pm10Val !== null && Number.isFinite(pm10Val)) usSubs.push(pm10ToUsAqi(pm10Val));
  if (usSubs.length > 0) {
    return { aqi: Math.max(...usSubs), uaqi };
  }
  if (uaqi !== null) {
    return { aqi: uaqiToStandardEstimate(uaqi), uaqi };
  }
  return { aqi: 50, uaqi: null };
}

function extractPollutantValue(pollutants: any[], code: string): number | null {
  const p = pollutants?.find((item) => item.code === code);
  const val = p?.concentration?.value;
  return typeof val === 'number' && Number.isFinite(val) ? Number(val.toFixed(1)) : null;
}

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

const overviewCache = new Map<string, CacheEntry<any>>();
const nearbyCache = new Map<string, CacheEntry<any>>();
const reverseGeocodeCache = new Map<string, CacheEntry<any>>();

export function clearServerCaches() {
  overviewCache.clear();
  nearbyCache.clear();
  reverseGeocodeCache.clear();
}

function getCached<T>(cache: Map<string, CacheEntry<T>>, key: string, allowStale = false): T | null {
  const entry = cache.get(key);
  if (!entry) return null;
  if (Date.now() <= entry.expiresAt || allowStale) {
    return entry.value;
  }
  return null;
}

function setCached<T>(cache: Map<string, CacheEntry<T>>, key: string, value: T, ttlMs: number) {
  if (cache.size > 200) {
    const firstKey = cache.keys().next().value;
    if (firstKey) cache.delete(firstKey);
  }
  cache.set(key, { value, expiresAt: Date.now() + ttlMs });
}

async function fetchWithTimeout(input: string, init: RequestInit = {}, timeoutMs = 8000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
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

function weatherCodeToText(code: number | null | undefined): string {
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

export function buildRuleBasedAssistantReply(message: string, context: any): string {
  const q = message.toLowerCase();
  const aqi = Number(context?.aqi ?? 0);
  const pm25 = context?.pm25;
  const pm10 = context?.pm10;
  const locationName = context?.locationName || 'your current area';
  const temp = context?.temperatureC;
  const humidity = context?.humidity;
  const trend = context?.forecastSummary?.trend;
  const in6h = context?.forecastSummary?.in6h;
  const in12h = context?.forecastSummary?.in12h;
  const bestWindow = context?.forecastSummary?.bestWindow;
  const cleanerArea = context?.cleanerArea;
  const activeRoute = context?.activeRouteSummary;

  const statusWord =
    aqi <= 50
      ? 'good'
      : aqi <= 100
        ? 'satisfactory'
        : aqi <= 200
          ? 'moderate'
          : aqi <= 300
            ? 'poor'
            : aqi <= 400
              ? 'very poor'
              : 'severe';

  if (!context || !Number.isFinite(aqi)) {
    return 'I do not have live air quality readings loaded for your location yet. Click Locate Me or search for a city first so I can give location-specific guidance.';
  }

  if (q.includes('jog') || q.includes('run') || q.includes('exercise') || q.includes('workout')) {
    if (aqi > 200) {
      return `The current AQI in ${locationName} is ${aqi} (${statusWord}), with PM2.5 at ${pm25 ?? 'N/A'} µg/m³. Avoid outdoor jogging right now because higher breathing rates draw more fine particles into your lungs. Consider exercising indoors instead.`;
    }
    if (aqi > 100) {
      return `The current AQI in ${locationName} is ${aqi} (${statusWord}). Light outdoor walking is manageable, but keep jogging brief or move intense cardio indoors—especially if you notice respiratory irritation.${bestWindow ? ` Forecast estimates suggest ${bestWindow} may offer cleaner air.` : ''}`;
    }
    return `The current AQI in ${locationName} is ${aqi} (${statusWord}), which is favorable for outdoor jogging. Prefer parks or streets away from heavy traffic for the freshest air.`;
  }

  if (q.includes('child') || q.includes('kid') || q.includes('baby') || q.includes('elderly') || q.includes('asthma')) {
    if (aqi > 150) {
      return `With AQI at ${aqi} (${statusWord}) in ${locationName}, children and sensitive individuals should limit prolonged outdoor play. Keep strenuous activity indoors and monitor symptoms if heading outside.`;
    }
    if (aqi > 100) {
      return `At AQI ${aqi} (${statusWord}) in ${locationName}, short outdoor activities are generally fine for children, though kids with asthma should avoid intense exertion near busy roads.`;
    }
    return `Current AQI in ${locationName} is ${aqi} (${statusWord}), which is safe for children and families to spend time outdoors.`;
  }

  if (q.includes('mask') || q.includes('n95') || q.includes('kn95')) {
    if (aqi > 200) {
      return `Yes—at AQI ${aqi} (${statusWord}) and PM2.5 around ${pm25 ?? 'elevated'} µg/m³ in ${locationName}, wearing a well-fitted N95 or KN95 mask outdoors is recommended to filter fine particulate matter.`;
    }
    if (aqi > 100) {
      return `At AQI ${aqi} (${statusWord}), an N95 mask is optional for the general public but helpful if you are sensitive to pollution, commuting in heavy traffic, or outdoors for extended periods.`;
    }
    return `An N95 mask is not needed right now in ${locationName} because the current AQI is ${aqi} (${statusWord}).`;
  }

  if (q.includes('cleaner') || q.includes('nearby') || q.includes('where') || q.includes('park')) {
    if (cleanerArea) {
      return `Nearby readings show ${cleanerArea.name} (${cleanerArea.distanceKm} km away) currently has an estimated AQI of ${cleanerArea.aqi}, compared to ${aqi} in ${locationName}. Open the Live Map to inspect surrounding points and their latest readings.`;
    }
    return `Open the Live Map section to compare nearby monitoring points around ${locationName} (currently AQI ${aqi}). Green and yellow markers indicate lower pollution zones.`;
  }

  if (q.includes('route') || q.includes('commute') || q.includes('college') || q.includes('travel')) {
    if (activeRoute) {
      return `For your current route plan, ${activeRoute.label} (${(activeRoute.distanceMeters / 1000).toFixed(1)} km) has an estimated average AQI of ${activeRoute.avgAqi}, offering roughly ${activeRoute.exposureSavingsPercent}% lower estimated pollution exposure than alternatives.`;
    }
    return `In ${locationName} (AQI ${aqi}), check the Clean-Air Routes tab and enter your starting point and destination to compare route distance, travel time, and estimated pollution exposure.`;
  }

  if (q.includes('increase') || q.includes('forecast') || q.includes('later') || q.includes('predict') || q.includes('today')) {
    return `Forecast estimates for ${locationName} suggest AQI may be around ${in6h ?? aqi} in 6 hours and ${in12h ?? aqi} in 12 hours (trend: ${trend ?? 'steady'}). Remember these are forecast estimates rather than measured readings.${bestWindow ? ` Better outdoor window: ${bestWindow}.` : ''}`;
  }

  if (q.includes('cause') || q.includes('source') || q.includes('why')) {
    const dom = (context?.dominantPollutant || 'PM2.5').toUpperCase();
    return `In ${locationName}, the dominant tracked pollutant is ${dom} (PM2.5: ${pm25 ?? 'N/A'} µg/m³, PM10: ${pm10 ?? 'N/A'} µg/m³). Urban ${dom} typically comes from vehicle exhaust, road dust, construction, and regional stagnant weather${temp !== null ? ` (${temp}°C, ${humidity ?? 'N/A'}% humidity)` : ''}.`;
  }

  return `In ${locationName}, the current AQI is ${aqi} (${statusWord}) with PM2.5 at ${pm25 ?? 'N/A'} µg/m³ and PM10 at ${pm10 ?? 'N/A'} µg/m³. ${
    aqi <= 100
      ? 'Air quality is acceptable for normal outdoor plans.'
      : aqi <= 200
        ? 'Consider reducing prolonged outdoor exertion near heavy traffic.'
        : 'Limit outdoor activity, keep indoor air filtered, and wear an N95 mask if heading outside.'
  }`;
}

async function fetchOpenMeteoAirQuality(lat: number, lng: number) {
  const url = new URL('https://air-quality-api.open-meteo.com/v1/air-quality');
  url.searchParams.set('latitude', String(lat));
  url.searchParams.set('longitude', String(lng));
  url.searchParams.set(
    'current',
    'us_aqi,pm10,pm2_5,carbon_monoxide,nitrogen_dioxide,sulphur_dioxide,ozone'
  );
  url.searchParams.set('hourly', 'us_aqi,pm10,pm2_5');
  url.searchParams.set('past_hours', '12');
  url.searchParams.set('forecast_hours', '24');
  url.searchParams.set('timezone', 'auto');

  const res = await fetchWithTimeout(url.toString(), {}, 7000);
  if (!res.ok) {
    throw new Error(`Open-Meteo Air Quality error: ${res.status}`);
  }
  return await res.json();
}

async function fetchOpenMeteoWeather(lat: number, lng: number) {
  const url = new URL('https://api.open-meteo.com/v1/forecast');
  url.searchParams.set('latitude', String(lat));
  url.searchParams.set('longitude', String(lng));
  url.searchParams.set(
    'current',
    'temperature_2m,relative_humidity_2m,apparent_temperature,wind_speed_10m,weather_code,surface_pressure,is_day'
  );
  url.searchParams.set('timezone', 'auto');

  const res = await fetchWithTimeout(url.toString(), {}, 7000);
  if (!res.ok) {
    throw new Error(`Open-Meteo Weather error: ${res.status}`);
  }
  return await res.json();
}

export function createApiApp() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      hasMapsKey: Boolean(getMapsApiKey()),
      demoMapMode: !isGoogleMapsEnabled(),
      hasGeminiKey: Boolean(process.env.GEMINI_API_KEY),
    });
  });

  app.get('/api/config', (_req, res) => {
    res.json({
      mapsApiKey: getMapsApiKey(),
      demoMapMode: !isGoogleMapsEnabled(),
    });
  });

  app.get('/api/geocode/reverse', async (req, res) => {
    const lat = parseCoordinate(req.query.lat, -90, 90);
    const lng = parseCoordinate(req.query.lng, -180, 180);
    if (lat === null || lng === null) {
      return res.status(400).json({ error: 'Valid lat and lng query parameters are required.' });
    }

    const geoCacheKey = `${lat.toFixed(4)},${lng.toFixed(4)}`;
    const cachedGeo = getCached(reverseGeocodeCache, geoCacheKey);
    if (cachedGeo) {
      return res.json(cachedGeo);
    }

    const mapsKey = getMapsApiKey();
    let quotaExceeded = false;

    if (mapsKey) {
      try {
        const url = new URL('https://geocode.googleapis.com/v4/geocode/location');
        url.searchParams.set('location.latitude', String(lat));
        url.searchParams.set('location.longitude', String(lng));
        url.searchParams.set('languageCode', 'en');

        const gmpRes = await fetchWithTimeout(
          url.toString(),
          {
            headers: {
              'Content-Type': 'application/json',
              'X-Goog-Api-Key': mapsKey,
              'X-Goog-FieldMask': 'results.placeId,results.formattedAddress,results.addressComponents,results.types',
              'X-Goog-Maps-Solution-ID': GMP_ATTRIBUTION_HEADER,
            },
          },
          6000
        );

        if (gmpRes.ok) {
          const data: any = await gmpRes.json();
          const first = data?.results?.[0];
          if (first) {
            const components = first.addressComponents || [];
            const findComp = (typeList: string[]) =>
              components.find((c: any) => (c.types || []).some((t: string) => typeList.includes(t)))?.longText || '';

            const area =
              findComp(['neighborhood', 'sublocality_level_1', 'sublocality']) ||
              findComp(['locality']);
            const city =
              findComp(['locality', 'administrative_area_level_2', 'administrative_area_level_1']) ||
              area;
            const country = findComp(['country']);
            const name = area && city && area !== city ? `${area}, ${city}` : city || area || first.formattedAddress;

            const geoPayload = {
              lat,
              lng,
              name,
              area: area || city || 'Local Area',
              city: city || 'Urban Area',
              country,
              formattedAddress: first.formattedAddress || name,
              source: 'Google Geocoding API',
            };
            setCached(reverseGeocodeCache, geoCacheKey, geoPayload, 30 * 60 * 1000);
            return res.json(geoPayload);
          }
        } else {
          const errText = await gmpRes.text();
          if (isQuotaError(gmpRes.status, errText)) {
            quotaExceeded = true;
          }
        }
      } catch (err) {
        console.error('Google reverse geocoding fallback:', err);
      }
    }

    try {
      const bdcUrl = `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lng}&localityLanguage=en`;
      const bdcRes = await fetchWithTimeout(bdcUrl, {}, 6000);
      if (bdcRes.ok) {
        const bdc: any = await bdcRes.json();
        const city = bdc.city || bdc.locality || bdc.principalSubdivision || 'Selected Location';
        const area = bdc.locality || city;
        const country = bdc.countryName || '';
        const name = area && city && area !== city ? `${area}, ${city}` : city;
        const bdcPayload = {
          lat,
          lng,
          name,
          area,
          city,
          country,
          formattedAddress: [area, city, country].filter(Boolean).join(', '),
          source: 'BigDataCloud Geocoding',
          quotaExceeded,
        };
        setCached(reverseGeocodeCache, geoCacheKey, bdcPayload, 30 * 60 * 1000);
        return res.json(bdcPayload);
      }
    } catch (err) {
      console.error('Fallback reverse geocoding failed:', err);
    }

    const nearestDemo = DEMO_CITIES.find((c) => haversineKm(lat, lng, c.lat, c.lng) <= 15);
    if (nearestDemo) {
      return res.json({
        lat,
        lng,
        name: `${nearestDemo.area}, ${nearestDemo.city}`,
        area: nearestDemo.area,
        city: nearestDemo.city,
        country: nearestDemo.country,
        formattedAddress: nearestDemo.formattedAddress,
        source: 'Demo Regional Gazetteer',
        quotaExceeded,
      });
    }

    return res.json({
      lat,
      lng,
      name: `${lat.toFixed(3)}, ${lng.toFixed(3)}`,
      area: 'Coordinates',
      city: 'Detected Location',
      country: '',
      formattedAddress: `${lat.toFixed(4)}, ${lng.toFixed(4)}`,
      source: 'GPS Coordinates',
      quotaExceeded,
    });
  });

  app.get('/api/geocode/search', async (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    if (!q || q.length < 2) {
      return res.json({ results: [] });
    }

    const mapsKey = getMapsApiKey();
    let quotaExceeded = false;

    if (mapsKey) {
      try {
        const gmpRes = await fetchWithTimeout(
          'https://places.googleapis.com/v1/places:searchText',
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-Goog-Api-Key': mapsKey,
              'X-Goog-FieldMask': 'places.id,places.displayName,places.formattedAddress,places.location',
              'X-Goog-Maps-Solution-ID': GMP_ATTRIBUTION_HEADER,
            },
            body: JSON.stringify({
              textQuery: q,
              maxResultCount: 6,
              languageCode: 'en',
            }),
          },
          6000
        );

        if (gmpRes.ok) {
          const data: any = await gmpRes.json();
          const results = (data?.places || [])
            .filter((p: any) => p.location?.latitude !== undefined && p.location?.longitude !== undefined)
            .map((p: any) => ({
              id: p.id || `${p.location.latitude},${p.location.longitude}`,
              name: p.displayName?.text || p.formattedAddress,
              formattedAddress: p.formattedAddress || p.displayName?.text,
              lat: p.location.latitude,
              lng: p.location.longitude,
              source: 'Google Places API',
            }));
          if (results.length > 0) {
            return res.json({ results });
          }
        } else {
          const errText = await gmpRes.text();
          if (isQuotaError(gmpRes.status, errText)) {
            quotaExceeded = true;
          }
        }
      } catch (err) {
        console.error('Google Places searchText error:', err);
      }
    }

    try {
      const omUrl = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(
        q
      )}&count=6&language=en&format=json`;
      const omRes = await fetchWithTimeout(omUrl, {}, 6000);
      if (omRes.ok) {
        const data: any = await omRes.json();
        const results = (data?.results || []).map((item: any) => ({
          id: String(item.id),
          name: item.name,
          formattedAddress: [item.name, item.admin1, item.country].filter(Boolean).join(', '),
          lat: item.latitude,
          lng: item.longitude,
          source: 'Open-Meteo Geocoding',
        }));
        if (results.length > 0) {
          return res.json({ results, quotaExceeded });
        }
      }
    } catch (err) {
      console.error('Fallback geocode search failed:', err);
    }

    const qLower = q.toLowerCase();
    const demoMatches = DEMO_CITIES.filter(
      (c) =>
        c.name.toLowerCase().includes(qLower) ||
        c.formattedAddress.toLowerCase().includes(qLower)
    ).map((c) => ({
      id: c.id,
      name: c.name,
      formattedAddress: c.formattedAddress,
      lat: c.lat,
      lng: c.lng,
      source: 'Demo City Directory',
    }));

    return res.json({ results: demoMatches, quotaExceeded });
  });

  app.get('/api/air-quality/overview', async (req, res) => {
    const lat = parseCoordinate(req.query.lat, -90, 90);
    const lng = parseCoordinate(req.query.lng, -180, 180);
    if (lat === null || lng === null) {
      return res.status(400).json({ error: 'Valid lat and lng query parameters are required.' });
    }

    const cacheKey = `${lat.toFixed(2)},${lng.toFixed(2)}`;
    const cached = getCached(overviewCache, cacheKey);
    if (cached) {
      return res.json(cached);
    }

    const mapsKey = getMapsApiKey();
    let quotaExceeded = false;
    let gmpCurrentData: any = null;
    let gmpForecastData: any = null;
    let gmpHistoryData: any = null;
    let gmpWeatherData: any = null;

    if (mapsKey) {
      const now = new Date();
      const startTime = new Date(now.getTime() + 60 * 60 * 1000).toISOString();
      const endTime = new Date(now.getTime() + 25 * 60 * 60 * 1000).toISOString();

      const gmpHeaders = {
        'Content-Type': 'application/json',
        'X-Goog-Maps-Solution-ID': GMP_ATTRIBUTION_HEADER,
      };

      const [currRes, fcRes, histRes, wxRes] = await Promise.allSettled([
        fetchWithTimeout(
          `https://airquality.googleapis.com/v1/currentConditions:lookup?key=${mapsKey}`,
          {
            method: 'POST',
            headers: gmpHeaders,
            body: JSON.stringify({
              universalAqi: true,
              location: { latitude: lat, longitude: lng },
              extraComputations: [
                'HEALTH_RECOMMENDATIONS',
                'DOMINANT_POLLUTANT_CONCENTRATION',
                'POLLUTANT_CONCENTRATION',
                'LOCAL_AQI',
                'POLLUTANT_ADDITIONAL_INFO',
              ],
              languageCode: 'en',
            }),
          },
          7500
        ),
        fetchWithTimeout(
          `https://airquality.googleapis.com/v1/forecast:lookup?key=${mapsKey}`,
          {
            method: 'POST',
            headers: gmpHeaders,
            body: JSON.stringify({
              universalAqi: true,
              location: { latitude: lat, longitude: lng },
              period: { startTime, endTime },
              pageSize: 24,
              extraComputations: ['LOCAL_AQI', 'POLLUTANT_CONCENTRATION'],
              languageCode: 'en',
            }),
          },
          7500
        ),
        fetchWithTimeout(
          `https://airquality.googleapis.com/v1/history:lookup?key=${mapsKey}`,
          {
            method: 'POST',
            headers: gmpHeaders,
            body: JSON.stringify({
              hours: 12,
              pageSize: 12,
              location: { latitude: lat, longitude: lng },
              extraComputations: ['LOCAL_AQI', 'POLLUTANT_CONCENTRATION'],
              languageCode: 'en',
            }),
          },
          7500
        ),
        fetchWithTimeout(
          `https://weather.googleapis.com/v1/currentConditions:lookup?key=${mapsKey}&location.latitude=${lat}&location.longitude=${lng}`,
          {
            method: 'GET',
            headers: {
              'X-Goog-Maps-Solution-ID': GMP_ATTRIBUTION_HEADER,
            },
          },
          7500
        ),
      ]);

      if (currRes.status === 'fulfilled') {
        if (currRes.value.ok) {
          gmpCurrentData = await currRes.value.json();
        } else {
          const text = await currRes.value.text();
          if (isQuotaError(currRes.value.status, text)) quotaExceeded = true;
          // Retry minimal Google AQ request if full extraComputations returned 400
          if (currRes.value.status === 400) {
            try {
              const minRes = await fetchWithTimeout(
                `https://airquality.googleapis.com/v1/currentConditions:lookup?key=${mapsKey}`,
                {
                  method: 'POST',
                  headers: gmpHeaders,
                  body: JSON.stringify({
                    universalAqi: true,
                    location: { latitude: lat, longitude: lng },
                    extraComputations: ['POLLUTANT_CONCENTRATION', 'LOCAL_AQI'],
                    languageCode: 'en',
                  }),
                },
                5000
              );
              if (minRes.ok) {
                gmpCurrentData = await minRes.json();
              }
            } catch {
              // Fallback to Open-Meteo below
            }
          }
        }
      }
      if (fcRes.status === 'fulfilled' && fcRes.value.ok) {
        gmpForecastData = await fcRes.value.json();
      }
      if (histRes.status === 'fulfilled' && histRes.value.ok) {
        gmpHistoryData = await histRes.value.json();
      }
      if (wxRes.status === 'fulfilled') {
        if (wxRes.value.ok) {
          gmpWeatherData = await wxRes.value.json();
        } else {
          const text = await wxRes.value.text();
          if (isQuotaError(wxRes.value.status, text)) quotaExceeded = true;
        }
      }
    }

    // Fetch Open-Meteo if Google Air Quality or Weather data is missing/incomplete
    let omAqData: any = null;
    let omWxData: any = null;
    if (!gmpCurrentData || !gmpForecastData) {
      for (let attempt = 0; attempt < 2 && !omAqData; attempt++) {
        try {
          omAqData = await fetchOpenMeteoAirQuality(lat, lng);
        } catch (err) {
          if (attempt === 1) console.error('Open-Meteo Air Quality fallback error:', err);
        }
      }
    }
    if (!gmpWeatherData) {
      try {
        omWxData = await fetchOpenMeteoWeather(lat, lng);
      } catch (err) {
        console.error('Open-Meteo Weather fallback error:', err);
      }
    }

    if (!gmpCurrentData && !omAqData) {
      const stale = getCached(overviewCache, cacheKey, true);
      if (stale) {
        return res.json({
          ...stale,
          current: { ...stale.current, isApproximate: true },
        });
      }
      return res.status(502).json({
        error: 'Unable to retrieve air quality data from upstream services right now.',
        quotaExceeded,
      });
    }

    // Build unified Current AQI
    let currentAqi = 50;
    let uaqi: number | null = null;
    let pm25: number | null = null;
    let pm10: number | null = null;
    let dominantPollutant = 'pm25';
    let pollutants: any[] = [];
    let updatedAt = new Date().toISOString();
    let aqSource = 'Google Maps Air Quality API';
    let healthAdvice = {
      general: '',
      athletes: '',
      children: '',
      elderly: '',
      sensitive: '',
    };

    if (gmpCurrentData) {
      const gmpPollutants = Array.isArray(gmpCurrentData.pollutants) ? gmpCurrentData.pollutants : [];
      pm25 = extractPollutantValue(gmpPollutants, 'pm25');
      pm10 = extractPollutantValue(gmpPollutants, 'pm10');
      const extracted = extractStandardAqi(gmpCurrentData.indexes || [], pm25, pm10, lat, lng);
      currentAqi = extracted.aqi;
      uaqi = extracted.uaqi;
      const stdIdx = gmpCurrentData.indexes?.find((i: any) =>
        STANDARD_500_INDEX_CODES.has(String(i.code))
      );
      dominantPollutant =
        stdIdx?.dominantPollutant ||
        gmpCurrentData.indexes?.[0]?.dominantPollutant ||
        'pm25';
      updatedAt = gmpCurrentData.dateTime || updatedAt;
      pollutants = gmpPollutants
        .filter((p: any) => typeof p?.concentration?.value === 'number' && Number.isFinite(p.concentration.value))
        .map((p: any) => ({
          code: String(p.code || 'pollutant'),
          name: p.displayName || String(p.code || 'Pollutant').toUpperCase(),
          value: Number(p.concentration.value.toFixed(1)),
          unit: p.concentration?.units === 'PARTS_PER_BILLION' ? 'ppb' : 'µg/m³',
          sources: p.additionalInfo?.sources,
          effects: p.additionalInfo?.effects,
        }));
      const hr = gmpCurrentData.healthRecommendations || {};
      healthAdvice = {
        general: hr.generalPopulation || '',
        athletes: hr.athletes || '',
        children: hr.children || '',
        elderly: hr.elderly || '',
        sensitive: hr.lungDiseasePopulation || hr.heartDiseasePopulation || '',
      };
    } else if (omAqData) {
      aqSource = 'Open-Meteo Air Quality API (CAMS)';
      const curr = omAqData.current || {};
      pm25 = typeof curr.pm2_5 === 'number' && Number.isFinite(curr.pm2_5) ? Number(curr.pm2_5.toFixed(1)) : null;
      pm10 = typeof curr.pm10 === 'number' && Number.isFinite(curr.pm10) ? Number(curr.pm10.toFixed(1)) : null;
      const indiaNaqi = isLikelyIndia(lat, lng) ? computeIndiaNaqi(pm25, pm10) : null;
      currentAqi =
        indiaNaqi !== null
          ? indiaNaqi
          : typeof curr.us_aqi === 'number' && Number.isFinite(curr.us_aqi)
            ? Math.round(curr.us_aqi)
            : pm25 !== null
              ? pm25ToAqi(pm25)
              : 45;
      try {
        updatedAt = curr.time ? new Date(curr.time).toISOString() : updatedAt;
      } catch {
        // Keep current ISO timestamp
      }
      dominantPollutant = (pm25 ?? 0) >= (pm10 ?? 0) * 0.5 ? 'pm25' : 'pm10';
      pollutants = [
        pm25 !== null && { code: 'pm25', name: 'PM2.5', value: pm25, unit: 'µg/m³' },
        pm10 !== null && { code: 'pm10', name: 'PM10', value: pm10, unit: 'µg/m³' },
        typeof curr.nitrogen_dioxide === 'number' && {
          code: 'no2',
          name: 'NO₂',
          value: Number(curr.nitrogen_dioxide.toFixed(1)),
          unit: 'µg/m³',
        },
        typeof curr.ozone === 'number' && {
          code: 'o3',
          name: 'O₃',
          value: Number(curr.ozone.toFixed(1)),
          unit: 'µg/m³',
        },
        typeof curr.sulphur_dioxide === 'number' && {
          code: 'so2',
          name: 'SO₂',
          value: Number(curr.sulphur_dioxide.toFixed(1)),
          unit: 'µg/m³',
        },
        typeof curr.carbon_monoxide === 'number' && {
          code: 'co',
          name: 'CO',
          value: Number(curr.carbon_monoxide.toFixed(1)),
          unit: 'µg/m³',
        },
      ].filter(Boolean);
    }

    // Build Weather
    let weather = {
      temperatureC: null as number | null,
      feelsLikeC: null as number | null,
      humidity: null as number | null,
      windKmh: null as number | null,
      uvIndex: null as number | null,
      pressureMb: null as number | null,
      conditionText: 'Clear',
      isDaytime: true,
      source: 'Google Maps Weather API',
    };

    if (gmpWeatherData) {
      weather = {
        temperatureC:
          typeof gmpWeatherData.temperature?.degrees === 'number'
            ? Number(gmpWeatherData.temperature.degrees.toFixed(1))
            : null,
        feelsLikeC:
          typeof gmpWeatherData.feelsLikeTemperature?.degrees === 'number'
            ? Number(gmpWeatherData.feelsLikeTemperature.degrees.toFixed(1))
            : null,
        humidity:
          typeof gmpWeatherData.relativeHumidity === 'number'
            ? Math.round(gmpWeatherData.relativeHumidity)
            : null,
        windKmh:
          typeof gmpWeatherData.wind?.speed?.value === 'number'
            ? Math.round(gmpWeatherData.wind.speed.value)
            : null,
        uvIndex:
          typeof gmpWeatherData.uvIndex === 'number' ? Math.round(gmpWeatherData.uvIndex) : null,
        pressureMb:
          typeof gmpWeatherData.airPressure?.meanSeaLevelMillibars === 'number'
            ? Math.round(gmpWeatherData.airPressure.meanSeaLevelMillibars)
            : null,
        conditionText: gmpWeatherData.weatherCondition?.description?.text || 'Clear',
        isDaytime: Boolean(gmpWeatherData.isDaytime ?? true),
        source: 'Google Maps Weather API',
      };
    } else if (omWxData?.current) {
      const cw = omWxData.current;
      weather = {
        temperatureC:
          typeof cw.temperature_2m === 'number' ? Number(cw.temperature_2m.toFixed(1)) : null,
        feelsLikeC:
          typeof cw.apparent_temperature === 'number'
            ? Number(cw.apparent_temperature.toFixed(1))
            : null,
        humidity:
          typeof cw.relative_humidity_2m === 'number' ? Math.round(cw.relative_humidity_2m) : null,
        windKmh: typeof cw.wind_speed_10m === 'number' ? Math.round(cw.wind_speed_10m) : null,
        uvIndex: null,
        pressureMb:
          typeof cw.surface_pressure === 'number' ? Math.round(cw.surface_pressure) : null,
        conditionText: weatherCodeToText(cw.weather_code),
        isDaytime: cw.is_day === 1,
        source: 'Open-Meteo Weather API',
      };
    }

    // Build History & 24h Forecast
    let historyPoints: any[] = [];
    let forecastPoints: any[] = [];

    if (gmpHistoryData?.hoursInfo?.length) {
      historyPoints = [...gmpHistoryData.hoursInfo]
        .reverse()
        .map((h: any) => {
          const p25 = extractPollutantValue(h.pollutants || [], 'pm25');
          const p10 = extractPollutantValue(h.pollutants || [], 'pm10');
          const { aqi } = extractStandardAqi(h.indexes || [], p25, p10, lat, lng);
          return {
            time: h.dateTime,
            label: new Date(h.dateTime).toLocaleTimeString([], { hour: 'numeric' }),
            aqi,
            pm25: p25,
            pm10: p10,
            isPrediction: false,
          };
        });
    }

    if (gmpForecastData?.hourlyForecasts?.length) {
      forecastPoints = gmpForecastData.hourlyForecasts.slice(0, 24).map((f: any) => {
        const p25 = extractPollutantValue(f.pollutants || [], 'pm25');
        const p10 = extractPollutantValue(f.pollutants || [], 'pm10');
        const { aqi } = extractStandardAqi(f.indexes || [], p25, p10, lat, lng);
        return {
          time: f.dateTime,
          label: new Date(f.dateTime).toLocaleTimeString([], { hour: 'numeric' }),
          aqi,
          pm25: p25,
          pm10: p10,
          isPrediction: true,
        };
      });
    } else if (omAqData?.hourly?.time?.length) {
      const times: string[] = omAqData.hourly.time;
      const aqis: number[] = omAqData.hourly.us_aqi || [];
      const pm25s: number[] = omAqData.hourly.pm2_5 || [];
      const pm10s: number[] = omAqData.hourly.pm10 || [];
      const nowMs = Date.now();
      const useIndia = isLikelyIndia(lat, lng);

      for (let i = 0; i < times.length; i++) {
        const tMs = new Date(times[i]).getTime();
        const p25 = typeof pm25s[i] === 'number' ? Number(pm25s[i].toFixed(1)) : null;
        const p10 = typeof pm10s[i] === 'number' ? Number(pm10s[i].toFixed(1)) : null;
        const naqi = useIndia ? computeIndiaNaqi(p25, p10) : null;
        const item = {
          time: times[i],
          label: new Date(times[i]).toLocaleTimeString([], { hour: 'numeric' }),
          aqi:
            naqi !== null
              ? naqi
              : typeof aqis[i] === 'number'
                ? Math.round(aqis[i])
                : pm25ToAqi(pm25s[i] ?? 10),
          pm25: p25,
          pm10: p10,
          isPrediction: tMs > nowMs,
        };
        if (tMs <= nowMs) {
          historyPoints.push(item);
        } else {
          forecastPoints.push(item);
        }
      }
      historyPoints = historyPoints.slice(-12);
      forecastPoints = forecastPoints.slice(0, 24);
    }

    const in6h = forecastPoints[Math.min(5, forecastPoints.length - 1)]?.aqi ?? null;
    const in12h = forecastPoints[Math.min(11, forecastPoints.length - 1)]?.aqi ?? null;
    const in24h = forecastPoints[Math.min(23, forecastPoints.length - 1)]?.aqi ?? null;

    const avgForecast =
      forecastPoints.length > 0
        ? forecastPoints.reduce((acc, p) => acc + p.aqi, 0) / forecastPoints.length
        : currentAqi;
    const delta = avgForecast - currentAqi;
    const trend: 'improving' | 'worsening' | 'steady' =
      delta <= -8 ? 'improving' : delta >= 8 ? 'worsening' : 'steady';

    let bestWindow = 'Next 24 hours remain fairly consistent';
    if (forecastPoints.length >= 4) {
      let minIdx = 0;
      for (let i = 1; i < forecastPoints.length; i++) {
        if (forecastPoints[i].aqi < forecastPoints[minIdx].aqi) minIdx = i;
      }
      const startWin = forecastPoints[minIdx];
      const endWin = forecastPoints[Math.min(minIdx + 2, forecastPoints.length - 1)];
      bestWindow = `${startWin.label} – ${endWin.label} (est. AQI ~${startWin.aqi})`;
    }

    const recommendation =
      trend === 'improving'
        ? 'Air quality is projected to improve over the next 12–24 hours as atmospheric dispersion strengthens.'
        : trend === 'worsening'
          ? 'Pollution levels may rise in the coming hours; plan outdoor exercise earlier rather than later.'
          : 'Air quality is expected to stay relatively steady over the next 24 hours.';

    const payload = {
      location: { lat, lng },
      current: {
        aqi: currentAqi,
        uaqi,
        pm25,
        pm10,
        dominantPollutant,
        pollutants,
        healthAdvice,
        updatedAt,
        source: aqSource,
        isApproximate: !gmpCurrentData,
      },
      weather,
      history: historyPoints,
      forecast: forecastPoints,
      forecastSummary: {
        in6h,
        in12h,
        in24h,
        trend,
        recommendation,
        bestWindow,
      },
      quotaExceeded,
    };

    setCached(overviewCache, cacheKey, payload, 5 * 60 * 1000);
    res.json(payload);
  });

  app.get('/api/air-quality/nearby', async (req, res) => {
    const lat = parseCoordinate(req.query.lat, -90, 90);
    const lng = parseCoordinate(req.query.lng, -180, 180);
    if (lat === null || lng === null) {
      return res.status(400).json({ error: 'Valid lat and lng query parameters are required.' });
    }

    const nearbyCacheKey = `${lat.toFixed(2)},${lng.toFixed(2)}`;
    const cachedNearby = getCached(nearbyCache, nearbyCacheKey);
    if (cachedNearby) {
      return res.json(cachedNearby);
    }

    // 8 surrounding monitoring grid points (~3.5 km to ~7 km around center)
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

    const mapsKey = getMapsApiKey();
    let points: any[] = [];
    let quotaExceeded = false;
    const useIndia = isLikelyIndia(lat, lng);

    // Open-Meteo multi-point batch for all 8 points
    try {
      const lats = coords.map((c) => c.lat).join(',');
      const lngs = coords.map((c) => c.lng).join(',');
      const batchUrl = `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${lats}&longitude=${lngs}&current=us_aqi,pm2_5,pm10`;
      const batchRes = await fetchWithTimeout(batchUrl, {}, 7000);

      if (batchRes.ok) {
        const batchJson: any = await batchRes.json();
        const list = Array.isArray(batchJson) ? batchJson : [batchJson];
        points = coords.map((c, idx) => {
          const item = list[idx]?.current || {};
          const pm25 = typeof item.pm2_5 === 'number' ? Number(item.pm2_5.toFixed(1)) : null;
          const pm10 = typeof item.pm10 === 'number' ? Number(item.pm10.toFixed(1)) : null;
          const naqi = useIndia ? computeIndiaNaqi(pm25, pm10) : null;
          const aqi =
            naqi !== null
              ? naqi
              : typeof item.us_aqi === 'number'
                ? Math.round(item.us_aqi)
                : pm25 !== null
                  ? pm25ToAqi(pm25)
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
            distanceKm: haversineKm(lat, lng, c.lat, c.lng),
            source: 'Open-Meteo Regional Air Quality Grid',
            isEstimate: true,
          };
        });
      }
    } catch (err) {
      console.error('Nearby air quality batch error:', err);
    }

    // Enrich top 2 points (cleanest & highest) with Google Air Quality + Reverse Geocode name if available
    if (mapsKey && points.length > 0) {
      const sortedIdx = points
        .map((p, i) => ({ aqi: p.aqi, i }))
        .sort((a, b) => a.aqi - b.aqi);
      const priorityIndices = Array.from(
        new Set([sortedIdx[0]?.i, sortedIdx[sortedIdx.length - 1]?.i].filter((v) => v !== undefined))
      );

      await Promise.all(
        priorityIndices.map(async (idx) => {
          const pt = points[idx];
          try {
            const [aqRes, geoRes] = await Promise.all([
              fetchWithTimeout(
                `https://airquality.googleapis.com/v1/currentConditions:lookup?key=${mapsKey}`,
                {
                  method: 'POST',
                  headers: {
                    'Content-Type': 'application/json',
                    'X-Goog-Maps-Solution-ID': GMP_ATTRIBUTION_HEADER,
                  },
                  body: JSON.stringify({
                    universalAqi: true,
                    location: { latitude: pt.lat, longitude: pt.lng },
                    extraComputations: ['LOCAL_AQI', 'POLLUTANT_CONCENTRATION'],
                  }),
                },
                6500
              ),
              fetchWithTimeout(
                `https://geocode.googleapis.com/v4/geocode/location?location.latitude=${pt.lat}&location.longitude=${pt.lng}&languageCode=en`,
                {
                  headers: {
                    'X-Goog-Api-Key': mapsKey,
                    'X-Goog-FieldMask': 'results.addressComponents',
                    'X-Goog-Maps-Solution-ID': GMP_ATTRIBUTION_HEADER,
                  },
                },
                6500
              ),
            ]);

            if (aqRes.ok) {
              const aqJson: any = await aqRes.json();
              const p25 = extractPollutantValue(aqJson.pollutants || [], 'pm25');
              const p10 = extractPollutantValue(aqJson.pollutants || [], 'pm10');
              const { aqi } = extractStandardAqi(aqJson.indexes || [], p25, p10, pt.lat, pt.lng);
              pt.aqi = aqi;
              if (p25 !== null) pt.pm25 = p25;
              if (p10 !== null) pt.pm10 = p10;
              pt.source = 'Google Maps Air Quality API';
              pt.isEstimate = false;
            } else {
              const errText = await aqRes.text();
              if (isQuotaError(aqRes.status, errText)) quotaExceeded = true;
            }

            if (geoRes.ok) {
              const geoJson: any = await geoRes.json();
              const comps = geoJson?.results?.[0]?.addressComponents || [];
              const area = comps.find((c: any) =>
                (c.types || []).some((t: string) =>
                  ['neighborhood', 'sublocality_level_1', 'sublocality', 'locality'].includes(t)
                )
              )?.longText;
              if (area) {
                pt.name = `${area} (${pt.directionLabel})`;
              }
            }
          } catch {
            // Keep Open-Meteo grid reading
          }
        })
      );
    }

    if (points.length === 0) {
      const baseSeed = Math.abs(Math.round((lat * 13 + lng * 7) * 10));
      const deltas = [-28, -14, 18, 26, 42, -22, 12, -8];
      points = coords.map((c, idx) => {
        const aqi = Math.max(25, Math.min(240, 68 + (baseSeed % 45) + deltas[idx]));
        const pm25 = Number((aqi * 0.34).toFixed(1));
        const pm10 = Number((aqi * 0.72).toFixed(1));
        return {
          id: c.id,
          name: c.directionLabel,
          directionLabel: c.directionLabel,
          lat: c.lat,
          lng: c.lng,
          aqi,
          pm25,
          pm10,
          distanceKm: haversineKm(lat, lng, c.lat, c.lng),
          source: 'Demo Regional Air Quality Grid',
          isEstimate: true,
        };
      });
    }

    const nearbyPayload = { points, quotaExceeded };
    if (points.length > 0) {
      setCached(nearbyCache, nearbyCacheKey, nearbyPayload, 5 * 60 * 1000);
    }
    res.json(nearbyPayload);
  });

  app.post('/api/routes/exposure', async (req, res) => {
    const body = req.body;
    const routesInput = Array.isArray(body?.routes) ? body.routes.slice(0, 4) : [];
    const travelMode = typeof body?.travelMode === 'string' ? body.travelMode : 'WALKING';

    if (routesInput.length === 0) {
      return res.status(400).json({ error: 'At least one route with samplePoints is required.' });
    }

    const modeFactor =
      travelMode === 'WALKING'
        ? 1.4
        : travelMode === 'BICYCLING'
          ? 1.75
          : travelMode === 'TRANSIT'
            ? 0.85
            : 0.7;

    // Flatten sample points (max 5 per route) to batch-query real AQI
    const flattenedCoords: Array<{ routeIdx: number; lat: number; lng: number }> = [];
    for (let rIdx = 0; rIdx < routesInput.length; rIdx++) {
      const pts = Array.isArray(routesInput[rIdx].samplePoints)
        ? routesInput[rIdx].samplePoints.slice(0, 5)
        : [];
      for (const p of pts) {
        const lat = parseCoordinate(p?.lat, -90, 90);
        const lng = parseCoordinate(p?.lng, -180, 180);
        if (lat !== null && lng !== null) {
          flattenedCoords.push({ routeIdx: rIdx, lat, lng });
        }
      }
    }

    if (flattenedCoords.length === 0) {
      return res.status(400).json({ error: 'Valid route samplePoints are required.' });
    }

    let pointReadings: Array<{ aqi: number; pm25: number }> = flattenedCoords.map(() => ({
      aqi: 50,
      pm25: 12,
    }));
    let sourceLabel = 'Open-Meteo Regional Air Quality Grid (Approximate Corridor Estimate)';

    try {
      const lats = flattenedCoords.map((p) => p.lat.toFixed(5)).join(',');
      const lngs = flattenedCoords.map((p) => p.lng.toFixed(5)).join(',');
      const batchRes = await fetchWithTimeout(
        `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${lats}&longitude=${lngs}&current=us_aqi,pm2_5,pm10`,
        {},
        7000
      );
      if (batchRes.ok) {
        const batchJson: any = await batchRes.json();
        const list = Array.isArray(batchJson) ? batchJson : [batchJson];
        pointReadings = flattenedCoords.map((fc, idx) => {
          const curr = list[idx]?.current || {};
          const pm25 = typeof curr.pm2_5 === 'number' ? Number(curr.pm2_5.toFixed(1)) : 12;
          const pm10 = typeof curr.pm10 === 'number' ? Number(curr.pm10.toFixed(1)) : null;
          const naqi = isLikelyIndia(fc.lat, fc.lng) ? computeIndiaNaqi(pm25, pm10) : null;
          const aqi =
            naqi !== null
              ? naqi
              : typeof curr.us_aqi === 'number'
                ? Math.round(curr.us_aqi)
                : pm25ToAqi(pm25);
          return { aqi, pm25 };
        });
      }
    } catch (err) {
      console.error('Route exposure AQI batch error:', err);
    }

    // Also try Google Air Quality midpoint check for primary + alt route if key is present
    const mapsKey = getMapsApiKey();
    let quotaExceeded = false;
    if (mapsKey && routesInput.length <= 3) {
      const midpoints = routesInput.map((r: any) => {
        const pts = r.samplePoints || [];
        return pts[Math.floor(pts.length / 2)] || pts[0];
      });
      await Promise.all(
        midpoints.map(async (pt: any, rIdx: number) => {
          if (!pt) return;
          try {
            const gmpRes = await fetchWithTimeout(
              `https://airquality.googleapis.com/v1/currentConditions:lookup?key=${mapsKey}`,
              {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  'X-Goog-Maps-Solution-ID': GMP_ATTRIBUTION_HEADER,
                },
                body: JSON.stringify({
                  universalAqi: true,
                  location: { latitude: pt.lat, longitude: pt.lng },
                  extraComputations: ['LOCAL_AQI', 'POLLUTANT_CONCENTRATION'],
                }),
              },
              6500
            );
            if (gmpRes.ok) {
              const data: any = await gmpRes.json();
              const p25 = extractPollutantValue(data.pollutants || [], 'pm25');
              const p10 = extractPollutantValue(data.pollutants || [], 'pm10');
              const { aqi } = extractStandardAqi(data.indexes || [], p25, p10, pt.lat, pt.lng);
              // Update midpoint reading with verified Google AQI
              const indicesForRoute = flattenedCoords
                .map((fc, idx) => (fc.routeIdx === rIdx ? idx : -1))
                .filter((idx) => idx !== -1);
              if (indicesForRoute.length > 0) {
                const midIdx = indicesForRoute[Math.floor(indicesForRoute.length / 2)];
                pointReadings[midIdx] = {
                  aqi,
                  pm25: p25 ?? pointReadings[midIdx].pm25,
                };
                sourceLabel = 'Google Maps Air Quality API + Regional Grid Estimate';
              }
            } else {
              const errText = await gmpRes.text();
              if (isQuotaError(gmpRes.status, errText)) quotaExceeded = true;
            }
          } catch {
            // Keep Open-Meteo readings
          }
        })
      );
    }

    const analyzed = routesInput.map((r: any, rIdx: number) => {
      const samples: Array<{ lat: number; lng: number; aqi: number; pm25: number }> = [];
      flattenedCoords.forEach((fc, i) => {
        if (fc.routeIdx === rIdx) {
          samples.push({
            lat: fc.lat,
            lng: fc.lng,
            aqi: pointReadings[i].aqi,
            pm25: pointReadings[i].pm25,
          });
        }
      });

      const avgAqi = Math.round(
        samples.reduce((sum, s) => sum + s.aqi, 0) / Math.max(1, samples.length)
      );
      const peakAqi = Math.max(...samples.map((s) => s.aqi), avgAqi);
      const avgPm25 = Number(
        (samples.reduce((sum, s) => sum + s.pm25, 0) / Math.max(1, samples.length)).toFixed(1)
      );
      const hotspotsCount = samples.filter((s) => s.aqi > 100).length;
      const durationHours = Math.max(0.05, Number(r.durationSeconds || 600) / 3600);
      const exposureScore = Number((avgPm25 * durationHours * modeFactor).toFixed(1));

      return {
        id: String(r.id || `route-${rIdx}`),
        index: rIdx,
        label: r.label || `Route ${String.fromCharCode(65 + rIdx)}`,
        summary: r.summary || '',
        distanceMeters: Number(r.distanceMeters || 0),
        durationSeconds: Number(r.durationSeconds || 0),
        avgAqi,
        peakAqi,
        avgPm25,
        hotspotsCount,
        exposureScore,
        samplePoints: samples,
        source: sourceLabel,
        isApproximate: true,
      };
    });

    // Determine recommended route (lowest exposureScore)
    let bestIdx = 0;
    for (let i = 1; i < analyzed.length; i++) {
      if (analyzed[i].exposureScore < analyzed[bestIdx].exposureScore) {
        bestIdx = i;
      }
    }

    const worstScore = Math.max(...analyzed.map((r: any) => r.exposureScore));
    const finalRoutes = analyzed.map((r: any, i: number) => {
      const isRecommended = i === bestIdx;
      const savings =
        worstScore > 0
          ? Math.max(0, Math.round(((worstScore - r.exposureScore) / worstScore) * 100))
          : 0;
      const reason = isRecommended
        ? analyzed.length > 1 && savings > 0
          ? `${r.label} has the lowest estimated pollution exposure (~${savings}% lower than the highest-exposure option), with an average AQI of ${r.avgAqi}.`
          : `${r.label} offers the best balance of travel duration and lower corridor AQI (avg ${r.avgAqi}).`
        : `Higher estimated cumulative exposure (avg AQI ${r.avgAqi}, peak AQI ${r.peakAqi}) along this corridor.`;

      return {
        ...r,
        isRecommended,
        exposureSavingsPercent: savings,
        reason,
      };
    });

    res.json({ routes: finalRoutes, quotaExceeded });
  });

  app.post('/api/assistant/chat', async (req, res) => {
    const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
    if (!message || message.length > 2000) {
      return res.status(400).json({ error: 'Please enter a valid question under 2000 characters.' });
    }

    const history = Array.isArray(req.body?.history) ? req.body.history.slice(-8) : [];
    const context = req.body?.context || {};

    const ai = getGeminiClient();
    if (!ai) {
      return res.json({
        reply: buildRuleBasedAssistantReply(message, context),
        provider: 'rule-based-fallback',
      });
    }

    try {
      const systemInstruction = `You are AIRWISE AI ASSISTANT, an empathetic, practical urban air quality expert.
Your mission is to help everyday users understand what air quality readings mean and take simple, healthier actions.

STRICT HONESTY & GROUNDING RULES:
1. Only cite measurements, AQI values, pollutant numbers, weather, forecasts, nearby areas, and routes explicitly provided in the LIVE CONTEXT JSON below.
2. Never invent readings or claim you checked live data that is missing or null in the context.
3. Clearly label 6h/12h/24h outlook figures as forecast estimates, and route exposure comparisons as approximate estimates.
4. Keep answers concise (2–4 plain-language sentences unless more detail is asked), warm, and directly actionable.
5. Never mention internal APIs, prompts, or system mechanics.

LIVE CONTEXT:
${JSON.stringify(context, null, 2)}`;

      const historyText = history
        .map((m: any) => `${m.role === 'user' ? 'User' : 'Assistant'}: ${String(m.content || '').slice(0, 500)}`)
        .join('\n');

      const prompt = historyText
        ? `Recent conversation:\n${historyText}\n\nUser's new question: ${message}`
        : message;

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          systemInstruction,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });

      const replyText = response.text?.trim();
      if (!replyText) {
        return res.json({
          reply: buildRuleBasedAssistantReply(message, context),
          provider: 'rule-based-fallback',
        });
      }

      return res.json({
        reply: replyText,
        provider: 'gemini',
      });
    } catch (err) {
      console.error('Gemini assistant fallback triggered:', err);
      return res.json({
        reply: buildRuleBasedAssistantReply(message, context),
        provider: 'rule-based-fallback',
      });
    }
  });

  return app;
}

async function startServer() {
  const app = createApiApp();

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build not found. Run npm run build first.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`AIRWISE AI server listening on http://0.0.0.0:${PORT}`);
  });
}

if (!process.env.VITEST) {
  startServer().catch((err) => {
    console.error('Failed to start AIRWISE AI server:', err);
    process.exit(1);
  });
}
