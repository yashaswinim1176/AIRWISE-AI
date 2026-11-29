import type {
  AirQualityOverview,
  LocationInfo,
  NearbyReadingPoint,
} from '../types/airwise';

export const MANDYA_LOCATION: LocationInfo = {
  lat: 12.5218,
  lng: 76.8951,
  name: 'Ashok Nagar, Mandya',
  area: 'Ashok Nagar',
  city: 'Mandya',
  country: 'India',
  formattedAddress: 'Ashok Nagar, Mandya, Karnataka, India',
  source: 'Google Geocoding API',
  mode: 'gps',
};

export function createMockOverview(
  overrides: Partial<AirQualityOverview> = {}
): AirQualityOverview {
  const base: AirQualityOverview = {
    location: { lat: 12.5218, lng: 76.8951 },
    current: {
      aqi: 112,
      uaqi: 35,
      pm25: 41.0,
      pm10: 113.1,
      dominantPollutant: 'pm10',
      pollutants: [
        { code: 'pm25', name: 'PM2.5', value: 41.0, unit: 'µg/m³' },
        { code: 'pm10', name: 'PM10', value: 113.1, unit: 'µg/m³' },
        { code: 'no2', name: 'NO₂', value: 18.2, unit: 'ppb' },
        { code: 'o3', name: 'O₃', value: 34.5, unit: 'ppb' },
      ],
      healthAdvice: {
        general: 'Reduce the intensity of your outdoor activities near busy roads.',
        athletes: 'Avoid intense activities outdoors.',
        children: 'Limit prolonged outdoor exertion.',
        elderly: 'Prefer indoor spaces if sensitive.',
        sensitive: 'Keep relevant medication available.',
      },
      updatedAt: '2026-11-29T15:00:00Z',
      source: 'Google Maps Air Quality API',
      isApproximate: false,
    },
    weather: {
      temperatureC: 24.5,
      feelsLikeC: 25.1,
      humidity: 68,
      windKmh: 9,
      uvIndex: 2,
      pressureMb: 1015,
      conditionText: 'Partly cloudy',
      isDaytime: true,
      source: 'Google Maps Weather API',
    },
    history: [
      { time: '2026-11-29T11:00:00Z', label: '11 AM', aqi: 98, pm25: 34.2, pm10: 95.0, isPrediction: false },
      { time: '2026-11-29T12:00:00Z', label: '12 PM', aqi: 104, pm25: 37.8, pm10: 102.1, isPrediction: false },
      { time: '2026-11-29T13:00:00Z', label: '1 PM', aqi: 108, pm25: 39.5, pm10: 109.4, isPrediction: false },
      { time: '2026-11-29T14:00:00Z', label: '2 PM', aqi: 112, pm25: 41.0, pm10: 113.1, isPrediction: false },
    ],
    forecast: [
      { time: '2026-11-29T16:00:00Z', label: '4 PM', aqi: 110, pm25: 39.0, pm10: 105.0, isPrediction: true },
      { time: '2026-11-29T17:00:00Z', label: '5 PM', aqi: 105, pm25: 36.2, pm10: 96.4, isPrediction: true },
      { time: '2026-11-29T18:00:00Z', label: '6 PM', aqi: 96, pm25: 32.1, pm10: 88.2, isPrediction: true },
      { time: '2026-11-29T19:00:00Z', label: '7 PM', aqi: 89, pm25: 29.5, pm10: 79.0, isPrediction: true },
      { time: '2026-11-29T20:00:00Z', label: '8 PM', aqi: 85, pm25: 27.8, pm10: 74.1, isPrediction: true },
      { time: '2026-11-29T21:00:00Z', label: '9 PM', aqi: 82, pm25: 26.4, pm10: 69.5, isPrediction: true },
    ],
    forecastSummary: {
      in6h: 82,
      in12h: 76,
      in24h: 94,
      trend: 'improving',
      recommendation: 'Air quality is projected to improve over the next 12–24 hours as atmospheric dispersion strengthens.',
      bestWindow: '9 PM – 11 PM (est. AQI ~82)',
    },
    quotaExceeded: false,
  };

  return {
    ...base,
    ...overrides,
    current: { ...base.current, ...(overrides.current || {}) },
    weather: { ...base.weather, ...(overrides.weather || {}) },
    forecastSummary: { ...base.forecastSummary, ...(overrides.forecastSummary || {}) },
  };
}

export const MOCK_NEARBY_POINTS: NearbyReadingPoint[] = [
  {
    id: 'north',
    name: 'Kaveri Parklands (North Sector)',
    directionLabel: 'North Sector',
    lat: 12.5598,
    lng: 76.9001,
    aqi: 44,
    pm25: 11.4,
    pm10: 24.0,
    distanceKm: 4.2,
    source: 'Google Maps Air Quality API',
    isEstimate: false,
  },
  {
    id: 'east',
    name: 'East Corridor',
    directionLabel: 'East Corridor',
    lat: 12.5258,
    lng: 76.9401,
    aqi: 145,
    pm25: 53.2,
    pm10: 128.0,
    distanceKm: 4.9,
    source: 'Open-Meteo Regional Air Quality Grid',
    isEstimate: true,
  },
  {
    id: 'south',
    name: 'Industrial Basin (South Basin)',
    directionLabel: 'South Basin',
    lat: 12.4858,
    lng: 76.8891,
    aqi: 228,
    pm25: 88.5,
    pm10: 192.3,
    distanceKm: 4.1,
    source: 'Open-Meteo Regional Air Quality Grid',
    isEstimate: true,
  },
];
