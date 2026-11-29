export type NavSection = 'dashboard' | 'assistant' | 'map' | 'routes';

export type AqiCategoryKey =
  | 'good'
  | 'satisfactory'
  | 'moderate'
  | 'poor'
  | 'very_poor'
  | 'severe';

export interface AqiCategoryInfo {
  key: AqiCategoryKey;
  label: string;
  rangeLabel: string;
  colorHex: string;
  markerBg: string;
  markerBorder: string;
  textColor: string;
  surfaceBg: string;
  summary: string;
  precaution: string;
}

export interface PollutantReading {
  code: string;
  name: string;
  value: number;
  unit: string;
  sources?: string;
  effects?: string;
}

export interface ForecastPoint {
  time: string;
  label: string;
  aqi: number;
  pm25: number | null;
  pm10: number | null;
  isPrediction: boolean;
}

export interface WeatherSnapshot {
  temperatureC: number | null;
  feelsLikeC: number | null;
  humidity: number | null;
  windKmh: number | null;
  uvIndex: number | null;
  pressureMb: number | null;
  conditionText: string;
  isDaytime: boolean;
  source: string;
}

export interface LocationInfo {
  lat: number;
  lng: number;
  name: string;
  area: string;
  city: string;
  country: string;
  formattedAddress: string;
  source: string;
  mode: 'gps' | 'search' | 'default';
}

export interface AirQualityOverview {
  location: {
    lat: number;
    lng: number;
  };
  current: {
    aqi: number;
    uaqi: number | null;
    pm25: number | null;
    pm10: number | null;
    dominantPollutant: string;
    pollutants: PollutantReading[];
    healthAdvice: {
      general: string;
      athletes: string;
      children: string;
      elderly: string;
      sensitive: string;
    };
    updatedAt: string;
    source: string;
    isApproximate: boolean;
  };
  weather: WeatherSnapshot;
  history: ForecastPoint[];
  forecast: ForecastPoint[];
  forecastSummary: {
    in6h: number | null;
    in12h: number | null;
    in24h: number | null;
    trend: 'improving' | 'worsening' | 'steady';
    recommendation: string;
    bestWindow: string;
  };
  quotaExceeded?: boolean;
}

export interface NearbyReadingPoint {
  id: string;
  name: string;
  directionLabel: string;
  lat: number;
  lng: number;
  aqi: number;
  pm25: number | null;
  pm10: number | null;
  distanceKm: number;
  source: string;
  isEstimate: boolean;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  provider?: 'gemini' | 'rule-based-fallback';
}

export type RouteTravelMode = 'WALKING' | 'BICYCLING' | 'DRIVING' | 'TRANSIT';

export interface AnalyzedRouteOption {
  id: string;
  index: number;
  label: string;
  summary: string;
  distanceMeters: number;
  durationSeconds: number;
  avgAqi: number;
  peakAqi: number;
  avgPm25: number;
  hotspotsCount: number;
  exposureScore: number;
  isRecommended: boolean;
  exposureSavingsPercent: number;
  reason: string;
  isApproximate: boolean;
  source: string;
  path: Array<{ lat: number; lng: number }>;
  samplePoints: Array<{ lat: number; lng: number; aqi: number; pm25: number }>;
}
