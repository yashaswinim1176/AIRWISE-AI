import React, { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  Bell,
  BellRing,
  Compass,
  Droplets,
  Loader2,
  Navigation,
  ShieldCheck,
  Sparkles,
  Thermometer,
  TrendingDown,
  TrendingUp,
  Wind,
  X,
} from 'lucide-react';
import type { AirQualityOverview, LocationInfo, NavSection } from '../types/airwise';
import {
  calculatePersonalExposure,
  formatTimeShort,
  getAqiCategory,
} from '../utils/aqi';
import { AqiGauge } from './AqiGauge';
import { LocationSearchBox, type SelectedLocationPayload } from './LocationSearchBox';

interface DashboardSectionProps {
  location: LocationInfo;
  overview: AirQualityOverview | null;
  loading: boolean;
  locating?: boolean;
  gpsNotice?: string | null;
  onDismissGpsNotice?: () => void;
  error: string | null;
  locationSharingEnabled: boolean;
  onToggleLocationSharing: () => void;
  onLocateMe: () => void;
  onSelectLocation: (loc: SelectedLocationPayload) => void;
  alertThreshold: number;
  onChangeAlertThreshold: (val: number) => void;
  notificationPermission: NotificationPermission | 'unsupported';
  onRequestNotifications: () => void;
  onNavigate: (section: NavSection) => void;
  onAskAssistant: (question: string) => void;
}

export const DashboardSection: React.FC<DashboardSectionProps> = ({
  location,
  overview,
  loading,
  locating = false,
  gpsNotice = null,
  onDismissGpsNotice,
  error,
  locationSharingEnabled,
  onToggleLocationSharing,
  onLocateMe,
  onSelectLocation,
  alertThreshold,
  onChangeAlertThreshold,
  notificationPermission,
  onRequestNotifications,
  onNavigate,
  onAskAssistant,
}) => {
  const [outdoorMinutes, setOutdoorMinutes] = useState<number>(60);
  const [activityType, setActivityType] = useState<
    'commuting' | 'walking' | 'jogging' | 'cycling'
  >('walking');
  const [highTrafficExposure, setHighTrafficExposure] = useState<boolean>(false);

  const currentAqi = overview?.current.aqi ?? 0;
  const category = getAqiCategory(currentAqi);
  const isAlertActive = Boolean(overview && currentAqi > alertThreshold);

  const exposure = useMemo(
    () =>
      calculatePersonalExposure({
        aqi: currentAqi,
        pm25: overview?.current.pm25 ?? null,
        outdoorMinutes,
        activityType,
        highTrafficExposure,
      }),
    [currentAqi, overview?.current.pm25, outdoorMinutes, activityType, highTrafficExposure]
  );

  const chartData = useMemo(() => {
    if (!overview) return [];
    const hist = (overview.history || []).slice(-6).map((p) => ({
      ...p,
      measuredAqi: p.aqi,
      predictedAqi: null as number | null,
      kind: 'Recent Observation',
    }));
    const fc = (overview.forecast || []).slice(0, 24).map((p) => ({
      ...p,
      measuredAqi: null as number | null,
      predictedAqi: p.aqi,
      kind: 'Forecast Estimate',
    }));
    // Bridge last measured point to forecast line seamlessly
    if (hist.length > 0 && fc.length > 0) {
      hist[hist.length - 1] = {
        ...hist[hist.length - 1],
        predictedAqi: hist[hist.length - 1].aqi,
      };
    }
    return [...hist, ...fc];
  }, [overview]);

  const alertMessage = useMemo(() => {
    if (currentAqi > 300) {
      return 'Very poor air quality detected. Avoid outdoor exercise and keep indoor air filtered.';
    }
    if (currentAqi > 200) {
      return 'Poor air quality detected. Consider limiting outdoor activities and wearing an N95 mask.';
    }
    return 'Air quality is deteriorating above your threshold. Reduce prolonged outdoor exposure.';
  }, [currentAqi]);

  return (
    <div className="space-y-6">
      {/* Location & Search Control Bar */}
      <section className="bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
              <h1 className="text-xl sm:text-2xl font-bold text-[#0B1F3A] tracking-tight truncate">
                {location.name}
              </h1>
              <span className="text-xs text-slate-500 whitespace-nowrap font-mono tabular-nums">
                {location.lat.toFixed(4)}, {location.lng.toFixed(4)}
              </span>
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
              <span>
                {loading
                  ? 'Analyzing air quality...'
                  : overview
                    ? `Updated ${formatTimeShort(overview.current.updatedAt)}`
                    : 'Loading live readings...'}
              </span>
              {overview && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>Source: {overview.current.source}</span>
                </>
              )}
              <span aria-hidden="true">·</span>
              <span>
                {locationSharingEnabled ? 'Location sharing enabled' : 'Manual location mode'}
              </span>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 lg:w-[540px] shrink-0">
            <LocationSearchBox
              onSelectLocation={onSelectLocation}
              className="flex-1"
            />
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={onLocateMe}
                disabled={locating}
                className="h-10 px-3.5 inline-flex items-center justify-center gap-1.5 text-sm font-medium text-white bg-[#0B1F3A] hover:bg-slate-800 disabled:opacity-75 rounded-xl transition-colors whitespace-nowrap shrink-0"
              >
                {locating ? (
                  <Loader2 className="w-4 h-4 text-cyan-400 animate-spin" />
                ) : (
                  <Navigation className="w-4 h-4 text-cyan-400" />
                )}
                <span>{locating ? 'Locating...' : 'Locate Me'}</span>
              </button>
              <button
                type="button"
                onClick={onToggleLocationSharing}
                aria-pressed={locationSharingEnabled}
                title="Toggle live browser location sharing"
                className={`h-10 px-3 text-xs font-medium rounded-xl border transition-colors whitespace-nowrap shrink-0 ${
                  locationSharingEnabled
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800 hover:bg-emerald-100'
                    : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                }`}
              >
                {locationSharingEnabled ? 'GPS On' : 'GPS Off'}
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Active Smart Pollution Alert Banner */}
      {isAlertActive && (
        <div
          role="alert"
          className="bg-amber-50 border border-amber-300 rounded-2xl px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-semibold text-[#0B1F3A]">
                Smart Pollution Alert · AQI {currentAqi} (exceeds your {alertThreshold} threshold)
              </p>
              <p className="text-sm text-slate-700 mt-0.5">{alertMessage}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onAskAssistant('What precautions should I follow right now?')}
            className="px-3.5 py-2 text-xs font-semibold text-[#0B1F3A] bg-white border border-amber-300 rounded-xl hover:bg-amber-100/60 transition-colors whitespace-nowrap shrink-0"
          >
            Ask AI Precautions
          </button>
        </div>
      )}

      {gpsNotice && (
        <div className="bg-sky-50 border border-sky-200 text-sky-900 rounded-2xl px-4 py-3 text-xs sm:text-sm flex items-center justify-between gap-3">
          <span>{gpsNotice}</span>
          {onDismissGpsNotice && (
            <button
              type="button"
              onClick={onDismissGpsNotice}
              aria-label="Dismiss location notice"
              className="p-1 text-sky-700 hover:text-sky-950 rounded-md shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      )}

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-800 rounded-2xl px-4 py-3 text-sm">
          {error}
        </div>
      )}

      {/* Primary Focal Anchor: Live AQI Gauge + Key Metrics */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Left: Circular Gauge & Plain-Language Explanation */}
        <div className="lg:col-span-5 bg-white border border-slate-200/90 rounded-2xl p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-[#0B1F3A]">
                Current Air Quality
              </h2>
              <span className="text-xs text-slate-500">
                {category.rangeLabel} AQI tier
              </span>
            </div>

            <div className="my-4">
              <AqiGauge
                aqi={currentAqi}
                dominantPollutant={overview?.current.dominantPollutant || 'PM2.5'}
                loading={loading && !overview}
              />
            </div>
          </div>

          <div className="pt-4 border-t border-slate-100 space-y-2.5">
            <p className="text-sm font-medium text-[#0B1F3A] leading-relaxed">
              {overview?.current.healthAdvice.general || category.summary}
            </p>
            <p className="text-xs text-slate-600 leading-relaxed">
              {category.precaution}
            </p>
            <div className="pt-2 flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => onAskAssistant('Is it safe to go outside today?')}
                className="px-3.5 py-2 text-xs font-semibold text-white bg-cyan-600 hover:bg-cyan-700 rounded-xl inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Ask AI About Today</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('routes')}
                className="px-3.5 py-2 text-xs font-semibold text-[#0B1F3A] bg-sky-50 hover:bg-sky-100 border border-sky-200 rounded-xl inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <Compass className="w-3.5 h-3.5 text-cyan-700" />
                <span>Find Cleaner Route</span>
              </button>
            </div>
          </div>
        </div>

        {/* Right: Pollutants & Weather Grid */}
        <div className="lg:col-span-7 bg-white border border-slate-200/90 rounded-2xl p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-base font-semibold text-[#0B1F3A]">
                Pollutants & Local Weather
              </h2>
              <span className="text-xs text-slate-500">
                {overview?.weather.conditionText || 'Live measurements'}
              </span>
            </div>

            {/* 4 Key Metrics */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pb-5 border-b border-slate-100">
              <div>
                <div className="text-xs text-slate-500 flex items-center gap-1">
                  <span>PM2.5</span>
                </div>
                <div className="mt-1 font-mono text-2xl font-bold text-[#0B1F3A] tabular-nums">
                  {overview?.current.pm25 ?? '—'}
                  <span className="text-xs font-sans font-normal text-slate-500 ml-1">µg/m³</span>
                </div>
                <div className="text-xs text-slate-500 mt-0.5">Fine particles</div>
              </div>

              <div>
                <div className="text-xs text-slate-500">PM10</div>
                <div className="mt-1 font-mono text-2xl font-bold text-[#0B1F3A] tabular-nums">
                  {overview?.current.pm10 ?? '—'}
                  <span className="text-xs font-sans font-normal text-slate-500 ml-1">µg/m³</span>
                </div>
                <div className="text-xs text-slate-500 mt-0.5">Coarse dust</div>
              </div>

              <div>
                <div className="text-xs text-slate-500 flex items-center gap-1">
                  <Thermometer className="w-3.5 h-3.5 text-cyan-600" />
                  <span>Temperature</span>
                </div>
                <div className="mt-1 font-mono text-2xl font-bold text-[#0B1F3A] tabular-nums">
                  {overview?.weather.temperatureC ?? '—'}
                  <span className="text-xs font-sans font-normal text-slate-500 ml-0.5">°C</span>
                </div>
                <div className="text-xs text-slate-500 mt-0.5">
                  Feels like {overview?.weather.feelsLikeC ?? '—'}°C
                </div>
              </div>

              <div>
                <div className="text-xs text-slate-500 flex items-center gap-1">
                  <Droplets className="w-3.5 h-3.5 text-cyan-600" />
                  <span>Humidity</span>
                </div>
                <div className="mt-1 font-mono text-2xl font-bold text-[#0B1F3A] tabular-nums">
                  {overview?.weather.humidity ?? '—'}
                  <span className="text-xs font-sans font-normal text-slate-500 ml-0.5">%</span>
                </div>
                <div className="text-xs text-slate-500 mt-0.5 flex items-center gap-1">
                  <Wind className="w-3 h-3 text-slate-400" />
                  <span>{overview?.weather.windKmh ?? '—'} km/h wind</span>
                </div>
              </div>
            </div>

            {/* Additional Pollutant Breakdown Table */}
            <div className="mt-5">
              <div className="text-xs font-medium text-slate-500 mb-2.5">
                Measured Pollutant Concentrations
              </div>
              {overview?.current.pollutants?.length ? (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-6 gap-y-3">
                  {overview.current.pollutants.slice(0, 6).map((pol) => (
                    <div
                      key={pol.code}
                      className="flex items-baseline justify-between py-1.5 border-b border-slate-100"
                    >
                      <span className="text-sm font-medium text-[#0B1F3A]">{pol.name}</span>
                      <span className="font-mono text-sm text-slate-700 tabular-nums">
                        {pol.value}{' '}
                        <span className="text-xs text-slate-400 font-sans">{pol.unit}</span>
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-slate-500">
                  {loading ? 'Loading pollutant details...' : 'No detailed pollutant breakdown reported for this coordinate.'}
                </p>
              )}
            </div>
          </div>

          {/* AQI Color Scale Reference Bar */}
          <div className="mt-6 pt-4 border-t border-slate-100">
            <div className="flex items-center justify-between text-xs text-slate-500 mb-2">
              <span>Standard AQI Guide</span>
              <span>0–50 Good · 51–100 Satisfactory · 101–200 Moderate · 201+ Poor to Severe</span>
            </div>
            <div className="grid grid-cols-6 h-2 rounded-full overflow-hidden gap-0.5">
              <div className="bg-[#16A34A]" title="0–50 Good" />
              <div className="bg-[#84CC16]" title="51–100 Satisfactory" />
              <div className="bg-[#EAB308]" title="101–200 Moderate" />
              <div className="bg-[#F97316]" title="201–300 Poor" />
              <div className="bg-[#EF4444]" title="301–400 Very Poor" />
              <div className="bg-[#991B1B]" title="401–500 Severe" />
            </div>
          </div>
        </div>
      </section>

      {/* AI Pollution Prediction (6h / 12h / 24h) */}
      <section className="bg-white border border-slate-200/90 rounded-2xl p-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 mb-5">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-semibold text-[#0B1F3A]">
                24-Hour Air Quality Prediction
              </h2>
              <span className="text-xs font-medium text-cyan-700">
                Forecast Estimates (Not Measured Data)
              </span>
            </div>
            <p className="text-sm text-slate-600 mt-1">
              {overview?.forecastSummary.recommendation ||
                'Analyzing recent hourly patterns and weather dispersion...'}
            </p>
          </div>

          <div className="flex items-center gap-6 shrink-0">
            <div>
              <div className="text-xs text-slate-500">Est. in 6h</div>
              <div className="font-mono text-lg font-bold text-[#0B1F3A] tabular-nums">
                {overview?.forecastSummary.in6h ?? '—'}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Est. in 12h</div>
              <div className="font-mono text-lg font-bold text-[#0B1F3A] tabular-nums">
                {overview?.forecastSummary.in12h ?? '—'}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Est. in 24h</div>
              <div className="font-mono text-lg font-bold text-[#0B1F3A] tabular-nums">
                {overview?.forecastSummary.in24h ?? '—'}
              </div>
            </div>
            <div className="hidden sm:block pl-3 border-l border-slate-200">
              <div className="text-xs text-slate-500">Trend</div>
              <div className="text-sm font-semibold text-[#0B1F3A] flex items-center gap-1 capitalize">
                {overview?.forecastSummary.trend === 'improving' ? (
                  <TrendingDown className="w-4 h-4 text-emerald-600" />
                ) : overview?.forecastSummary.trend === 'worsening' ? (
                  <TrendingUp className="w-4 h-4 text-orange-600" />
                ) : null}
                <span>{overview?.forecastSummary.trend ?? 'Steady'}</span>
              </div>
            </div>
          </div>
        </div>

        <div className="h-64 w-full">
          {chartData.length > 0 ? (
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartData} margin={{ top: 10, right: 12, left: -16, bottom: 0 }}>
                <defs>
                  <linearGradient id="measuredFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#0B1F3A" stopOpacity={0.18} />
                    <stop offset="95%" stopColor="#0B1F3A" stopOpacity={0.0} />
                  </linearGradient>
                  <linearGradient id="predictedFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#0891B2" stopOpacity={0.22} />
                    <stop offset="95%" stopColor="#0891B2" stopOpacity={0.0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 11, fill: '#64748B' }}
                  tickLine={false}
                  axisLine={{ stroke: '#E2E8F0' }}
                  minTickGap={24}
                />
                <YAxis
                  tick={{ fontSize: 11, fill: '#64748B' }}
                  tickLine={false}
                  axisLine={false}
                  domain={[0, 'auto']}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#FFFFFF',
                    border: '1px solid #E2E8F0',
                    borderRadius: '12px',
                    fontSize: '12px',
                  }}
                  formatter={(value: unknown, name: unknown) => [
                    `AQI ${value}`,
                    name === 'measuredAqi' ? 'Recent Observation' : 'Forecast Estimate',
                  ]}
                />
                <ReferenceLine
                  y={alertThreshold}
                  stroke="#D97706"
                  strokeDasharray="4 4"
                  label={{
                    value: `Alert ${alertThreshold}`,
                    position: 'insideTopRight',
                    fill: '#B45309',
                    fontSize: 11,
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="measuredAqi"
                  stroke="#0B1F3A"
                  strokeWidth={2}
                  fill="url(#measuredFill)"
                  connectNulls={false}
                />
                <Area
                  type="monotone"
                  dataKey="predictedAqi"
                  stroke="#0891B2"
                  strokeWidth={2}
                  strokeDasharray="5 4"
                  fill="url(#predictedFill)"
                  connectNulls={false}
                />
              </AreaChart>
            </ResponsiveContainer>
          ) : (
            <div className="h-full flex items-center justify-center text-sm text-slate-500">
              {loading ? 'Loading hourly forecast chart...' : 'Hourly forecast chart unavailable.'}
            </div>
          )}
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
          <div className="flex items-center gap-4">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-0.5 bg-[#0B1F3A] inline-block" />
              Recent hourly values
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-0.5 border-t-2 border-dashed border-cyan-600 inline-block" />
              Predicted AQI estimate
            </span>
          </div>
          <span>
            Best outdoor window: <strong className="text-[#0B1F3A]">{overview?.forecastSummary.bestWindow || '—'}</strong>
          </span>
        </div>
      </section>

      {/* Bottom Split: Personal Pollution Exposure Score + Smart Alerts */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Personal Pollution Exposure Score */}
        <div className="lg:col-span-7 bg-white border border-slate-200/90 rounded-2xl p-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="text-base font-semibold text-[#0B1F3A]">
                Personal Pollution Exposure Estimate
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Informational estimate based on outdoor duration and activity intensity — not a medical measurement.
              </p>
            </div>
            <div className="text-right shrink-0">
              <div className={`font-mono text-2xl font-bold tabular-nums ${exposure.colorClass}`}>
                {exposure.score}/100 · {exposure.category}
              </div>
              <div className="text-xs text-slate-500 tabular-nums">
                ~{exposure.estimatedInhaledUg} µg est. PM2.5 intake
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 py-4 border-y border-slate-100">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-2">
                Outdoor Activity Type
              </label>
              <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 rounded-xl">
                {(
                  [
                    { id: 'commuting', label: 'Commute' },
                    { id: 'walking', label: 'Walking' },
                    { id: 'cycling', label: 'Cycling' },
                    { id: 'jogging', label: 'Jogging' },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActivityType(item.id)}
                    className={`py-1.5 px-2.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                      activityType === item.id
                        ? 'bg-white text-[#0B1F3A] shadow-sm'
                        : 'text-slate-600 hover:text-[#0B1F3A]'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between text-xs font-medium text-slate-600 mb-2">
                <label htmlFor="outdoor-duration">Outdoor Duration</label>
                <span className="font-mono font-semibold text-[#0B1F3A] tabular-nums">
                  {outdoorMinutes} min
                </span>
              </div>
              <input
                id="outdoor-duration"
                type="range"
                min={15}
                max={360}
                step={15}
                value={outdoorMinutes}
                onChange={(e) => setOutdoorMinutes(Number(e.target.value))}
                className="w-full accent-cyan-600 cursor-pointer"
              />
              <label className="mt-2.5 flex items-center gap-2 text-xs text-slate-600 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={highTrafficExposure}
                  onChange={(e) => setHighTrafficExposure(e.target.checked)}
                  className="rounded border-slate-300 text-cyan-600 focus:ring-cyan-500"
                />
                <span>Near heavy traffic / main roads</span>
              </label>
            </div>
          </div>

          <div className="mt-4 space-y-1.5">
            {exposure.suggestions.map((tip, i) => (
              <p key={i} className="text-xs text-slate-600 flex items-start gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <span>{tip}</span>
              </p>
            ))}
          </div>
        </div>

        {/* Smart Pollution Alerts */}
        <div className="lg:col-span-5 bg-white border border-slate-200/90 rounded-2xl p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-base font-semibold text-[#0B1F3A]">
                Smart Pollution Alerts
              </h2>
              {notificationPermission === 'granted' ? (
                <BellRing className="w-4 h-4 text-emerald-600" />
              ) : (
                <Bell className="w-4 h-4 text-slate-400" />
              )}
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Receive immediate alerts whenever local AQI crosses your selected safety threshold.
            </p>

            <div className="mt-4">
              <div className="text-xs font-medium text-slate-600 mb-2">
                Alert Trigger Threshold
              </div>
              <div className="grid grid-cols-4 gap-1.5 p-1 bg-slate-100 rounded-xl">
                {[100, 150, 200, 300].map((val) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => onChangeAlertThreshold(val)}
                    className={`py-2 text-xs font-mono font-semibold rounded-lg transition-colors tabular-nums ${
                      alertThreshold === val
                        ? 'bg-white text-[#0B1F3A] shadow-sm'
                        : 'text-slate-600 hover:text-[#0B1F3A]'
                    }`}
                  >
                    &gt; {val}
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-4 text-xs text-slate-600 space-y-1.5">
              <p>· Above 100: Deteriorating — limit prolonged exertion</p>
              <p>· Above 200: Poor — avoid outdoor exercise, wear N95</p>
              <p>· Above 300: Very poor — stay indoors with air filtration</p>
            </div>
          </div>

          <div className="mt-5 pt-4 border-t border-slate-100 flex items-center justify-between gap-3">
            <span className="text-xs text-slate-500">
              {notificationPermission === 'granted'
                ? 'Browser alerts active'
                : notificationPermission === 'denied'
                  ? 'Browser alerts blocked in settings'
                  : notificationPermission === 'unsupported'
                    ? 'In-app alerts active'
                    : 'Browser notifications off'}
            </span>
            {notificationPermission !== 'granted' &&
              notificationPermission !== 'unsupported' && (
                <button
                  type="button"
                  onClick={onRequestNotifications}
                  className="px-3.5 py-2 text-xs font-semibold text-[#0B1F3A] bg-sky-50 hover:bg-sky-100 border border-sky-200 rounded-xl transition-colors whitespace-nowrap"
                >
                  Enable Alerts
                </button>
              )}
          </div>
        </div>
      </section>
    </div>
  );
};
