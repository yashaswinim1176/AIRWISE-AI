import type { AqiCategoryInfo } from '../types/airwise';

export function getAqiCategory(aqi: number): AqiCategoryInfo {
  const safeAqi = Math.max(0, Math.round(aqi));

  if (safeAqi <= 50) {
    return {
      key: 'good',
      label: 'Good',
      rangeLabel: '0–50',
      colorHex: '#16A34A',
      markerBg: '#16A34A',
      markerBorder: '#14532D',
      textColor: 'text-emerald-700',
      surfaceBg: 'bg-emerald-50',
      summary: 'Air quality is clean and poses minimal health risk for everyday outdoor activities.',
      precaution: 'Great conditions for outdoor exercise, walking, and opening windows for ventilation.',
    };
  }

  if (safeAqi <= 100) {
    return {
      key: 'satisfactory',
      label: 'Satisfactory',
      rangeLabel: '51–100',
      colorHex: '#65A30D',
      markerBg: '#84CC16',
      markerBorder: '#3F6212',
      textColor: 'text-lime-700',
      surfaceBg: 'bg-lime-50',
      summary: 'Air quality is acceptable, though unusually sensitive individuals may notice mild irritation.',
      precaution: 'Normal outdoor activity is safe for most people; sensitive groups should pace intense exertion.',
    };
  }

  if (safeAqi <= 200) {
    return {
      key: 'moderate',
      label: 'Moderate',
      rangeLabel: '101–200',
      colorHex: '#D97706',
      markerBg: '#EAB308',
      markerBorder: '#854D0E',
      textColor: 'text-amber-700',
      surfaceBg: 'bg-amber-50',
      summary: 'Air quality is currently moderate. Reduce prolonged outdoor exposure if conditions worsen.',
      precaution: 'Children, older adults, and people with asthma should limit heavy outdoor exertion and consider cleaner routes.',
    };
  }

  if (safeAqi <= 300) {
    return {
      key: 'poor',
      label: 'Poor',
      rangeLabel: '201–300',
      colorHex: '#EA580C',
      markerBg: '#F97316',
      markerBorder: '#9A3412',
      textColor: 'text-orange-700',
      surfaceBg: 'bg-orange-50',
      summary: 'Poor air quality detected. Prolonged outdoor exposure may cause breathing discomfort.',
      precaution: 'Avoid outdoor jogging or vigorous workouts, wear an N95/KN95 mask outdoors, and keep windows closed.',
    };
  }

  if (safeAqi <= 400) {
    return {
      key: 'very_poor',
      label: 'Very Poor',
      rangeLabel: '301–400',
      colorHex: '#DC2626',
      markerBg: '#EF4444',
      markerBorder: '#7F1D1D',
      textColor: 'text-red-700',
      surfaceBg: 'bg-red-50',
      summary: 'Very poor air quality. Respiratory symptoms can affect even healthy adults during outdoor activity.',
      precaution: 'Move exercise indoors, wear a well-fitted N95 mask if travel is essential, and run indoor air filtration.',
    };
  }

  return {
    key: 'severe',
    label: 'Severe',
    rangeLabel: '401–500',
    colorHex: '#991B1B',
    markerBg: '#991B1B',
    markerBorder: '#450A0A',
    textColor: 'text-rose-900',
    surfaceBg: 'bg-rose-50',
    summary: 'Severe pollution alert. Health effects can occur for everyone, with heightened risk for sensitive groups.',
    precaution: 'Stay indoors whenever possible, seal drafts, run HEPA purification, and postpone non-essential outdoor trips.',
  };
}

export function getMapMarkerColor(aqi: number): {
  bg: string;
  border: string;
  glyph: string;
  tierLabel: string;
} {
  if (aqi <= 50) {
    return { bg: '#16A34A', border: '#14532D', glyph: '#FFFFFF', tierLabel: 'Good Air' };
  }
  if (aqi <= 100) {
    return { bg: '#22C55E', border: '#166534', glyph: '#FFFFFF', tierLabel: 'Satisfactory Air' };
  }
  if (aqi <= 200) {
    return { bg: '#EAB308', border: '#854D0E', glyph: '#0B1F3A', tierLabel: 'Moderate Air' };
  }
  if (aqi <= 300) {
    return { bg: '#F97316', border: '#9A3412', glyph: '#FFFFFF', tierLabel: 'Poor Air' };
  }
  return { bg: '#DC2626', border: '#7F1D1D', glyph: '#FFFFFF', tierLabel: 'High Pollution' };
}

export function pm25ToUsAqi(pm25: number): number {
  const c = Math.max(0, pm25);
  const breakpoints = [
    { cLow: 0, cHigh: 12.0, iLow: 0, iHigh: 50 },
    { cLow: 12.1, cHigh: 35.4, iLow: 51, iHigh: 100 },
    { cLow: 35.5, cHigh: 55.4, iLow: 101, iHigh: 150 },
    { cLow: 55.5, cHigh: 150.4, iLow: 151, iHigh: 200 },
    { cLow: 150.5, cHigh: 250.4, iLow: 201, iHigh: 300 },
    { cLow: 250.5, cHigh: 350.4, iLow: 301, iHigh: 400 },
    { cLow: 350.5, cHigh: 500.4, iLow: 401, iHigh: 500 },
  ];
  for (const bp of breakpoints) {
    if (c <= bp.cHigh) {
      return Math.round(((bp.iHigh - bp.iLow) / (bp.cHigh - bp.cLow)) * (c - bp.cLow) + bp.iLow);
    }
  }
  return 500;
}

export interface ExposureEstimateResult {
  score: number;
  category: 'Low' | 'Moderate' | 'Elevated' | 'High';
  colorClass: string;
  estimatedInhaledUg: number;
  suggestions: string[];
}

export function calculatePersonalExposure(params: {
  aqi: number;
  pm25: number | null;
  outdoorMinutes: number;
  activityType: 'commuting' | 'walking' | 'jogging' | 'cycling';
  highTrafficExposure: boolean;
}): ExposureEstimateResult {
  const effectivePm25 = params.pm25 ?? Math.max(5, params.aqi * 0.35);
  const ventilationFactorMap: Record<typeof params.activityType, number> = {
    commuting: 0.75,
    walking: 1.25,
    cycling: 1.9,
    jogging: 2.35,
  };
  const trafficMultiplier = params.highTrafficExposure ? 1.22 : 1.0;
  const hours = Math.max(0, params.outdoorMinutes) / 60;
  const ventilationRateM3PerHour = 0.6 * ventilationFactorMap[params.activityType];
  const estimatedInhaledUg = Math.round(effectivePm25 * hours * ventilationRateM3PerHour * trafficMultiplier);

  // Normalized 0-100 informational index (purely relative exposure estimate, not medical)
  const rawScore = Math.min(100, Math.round((estimatedInhaledUg / 180) * 100));

  let category: ExposureEstimateResult['category'] = 'Low';
  let colorClass = 'text-emerald-700';
  if (rawScore >= 70) {
    category = 'High';
    colorClass = 'text-red-700';
  } else if (rawScore >= 45) {
    category = 'Elevated';
    colorClass = 'text-orange-700';
  } else if (rawScore >= 20) {
    category = 'Moderate';
    colorClass = 'text-amber-700';
  }

  const suggestions: string[] = [];
  if (params.activityType === 'jogging' || params.activityType === 'cycling') {
    if (params.aqi > 100) {
      suggestions.push('High breathing rates multiply particulate intake; shift intense cardio indoors or to early low-AQI hours.');
    } else {
      suggestions.push('Your current air quality supports outdoor cardio; prefer park paths away from arterial traffic.');
    }
  }
  if (params.highTrafficExposure) {
    suggestions.push('Using side streets or green corridors can meaningfully reduce roadside PM2.5 and NO2 spikes.');
  }
  if (params.aqi > 150) {
    suggestions.push('Wearing a well-sealed N95/KN95 respirator outdoors can substantially cut fine particle inhalation.');
  }
  if (params.outdoorMinutes > 90 && params.aqi > 100) {
    suggestions.push('Splitting long outdoor sessions or taking indoor breaks helps keep daily cumulative exposure lower.');
  }
  if (suggestions.length === 0) {
    suggestions.push('Maintain awareness of hourly forecast shifts and check Clean-Air Routes before longer commutes.');
  }

  return {
    score: rawScore,
    category,
    colorClass,
    estimatedInhaledUg,
    suggestions,
  };
}

export function formatTimeShort(isoString: string): string {
  try {
    const d = new Date(isoString);
    return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  } catch {
    return isoString;
  }
}

export function formatHourLabel(isoString: string): string {
  try {
    const d = new Date(isoString);
    return d.toLocaleTimeString([], { hour: 'numeric' });
  } catch {
    return isoString;
  }
}
