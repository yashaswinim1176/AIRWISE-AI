import React from 'react';
import { getAqiCategory } from '../utils/aqi';

interface AqiGaugeProps {
  aqi: number;
  dominantPollutant: string;
  loading?: boolean;
}

export const AqiGauge: React.FC<AqiGaugeProps> = ({
  aqi,
  dominantPollutant,
  loading = false,
}) => {
  const category = getAqiCategory(aqi);
  const clamped = Math.max(0, Math.min(500, aqi));
  const radius = 84;
  const strokeWidth = 14;
  const circumference = 2 * Math.PI * radius;
  // Use 270-degree arc (0.75 of circle)
  const arcLength = circumference * 0.75;
  const fillRatio = clamped / 500;
  const dashOffset = arcLength * (1 - fillRatio);

  return (
    <div className="relative flex flex-col items-center justify-center">
      <div className="relative w-56 h-52 flex items-center justify-center">
        <svg
          viewBox="0 0 210 195"
          className="w-full h-full overflow-visible"
          role="img"
          aria-label={`Air Quality Index ${aqi}, ${category.label}`}
        >
          <defs>
            <linearGradient id="aqiTrackGrad" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#16A34A" stopOpacity="0.18" />
              <stop offset="40%" stopColor="#EAB308" stopOpacity="0.18" />
              <stop offset="75%" stopColor="#F97316" stopOpacity="0.18" />
              <stop offset="100%" stopColor="#DC2626" stopOpacity="0.18" />
            </linearGradient>
          </defs>

          {/* Background Track Arc */}
          <circle
            cx="105"
            cy="108"
            r={radius}
            fill="none"
            stroke="url(#aqiTrackGrad)"
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeDasharray={`${arcLength} ${circumference}`}
            transform="rotate(135 105 108)"
          />

          {/* Active AQI Arc */}
          <circle
            cx="105"
            cy="108"
            r={radius}
            fill="none"
            stroke={category.colorHex}
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeDasharray={`${arcLength} ${circumference}`}
            strokeDashoffset={loading ? arcLength : dashOffset}
            transform="rotate(135 105 108)"
            style={{
              transition: 'stroke-dashoffset 600ms cubic-bezier(0.16, 1, 0.3, 1), stroke 300ms ease',
            }}
          />
        </svg>

        {/* Center Readout */}
        <div className="absolute inset-0 flex flex-col items-center justify-center pt-3">
          <span className="text-xs font-medium text-slate-500 tracking-wide">
            Live AQI
          </span>
          <span
            className="font-mono text-5xl font-bold tracking-tight text-[#0B1F3A] tabular-nums mt-0.5"
          >
            {loading ? '—' : Math.round(aqi)}
          </span>
          <span
            className="mt-1.5 text-sm font-semibold"
            style={{ color: category.colorHex }}
          >
            {category.label}
          </span>
        </div>
      </div>

      {/* Scale legend */}
      <div className="flex items-center gap-3 text-xs text-slate-500 mt-1">
        <span>Scale 0–500</span>
        <span aria-hidden="true">·</span>
        <span>
          Primary: <strong className="font-semibold text-[#0B1F3A] uppercase">{dominantPollutant || 'PM2.5'}</strong>
        </span>
      </div>
    </div>
  );
};
