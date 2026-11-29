import { describe, expect, it } from 'vitest';
import {
  calculatePersonalExposure,
  formatHourLabel,
  formatTimeShort,
  getAqiCategory,
  getMapMarkerColor,
  pm25ToUsAqi,
} from './aqi';

describe('AQI category and scale utilities', () => {
  it('classifies all 6 official AQI tiers accurately including boundary values', () => {
    expect(getAqiCategory(0).label).toBe('Good');
    expect(getAqiCategory(50).label).toBe('Good');
    expect(getAqiCategory(51).label).toBe('Satisfactory');
    expect(getAqiCategory(100).label).toBe('Satisfactory');
    expect(getAqiCategory(101).label).toBe('Moderate');
    expect(getAqiCategory(200).label).toBe('Moderate');
    expect(getAqiCategory(201).label).toBe('Poor');
    expect(getAqiCategory(300).label).toBe('Poor');
    expect(getAqiCategory(301).label).toBe('Very Poor');
    expect(getAqiCategory(400).label).toBe('Very Poor');
    expect(getAqiCategory(401).label).toBe('Severe');
    expect(getAqiCategory(500).label).toBe('Severe');
  });

  it('clamps out-of-range and fractional AQI inputs safely', () => {
    expect(getAqiCategory(-15).key).toBe('good');
    expect(getAqiCategory(49.6).key).toBe('good');
    expect(getAqiCategory(50.4).key).toBe('good');
    expect(getAqiCategory(850).key).toBe('severe');
  });

  it('returns distinct color-coded Google Maps pin palettes by AQI tier', () => {
    expect(getMapMarkerColor(32)).toMatchObject({ bg: '#16A34A', tierLabel: 'Good Air' });
    expect(getMapMarkerColor(75)).toMatchObject({ bg: '#22C55E', tierLabel: 'Satisfactory Air' });
    expect(getMapMarkerColor(145)).toMatchObject({ bg: '#EAB308', tierLabel: 'Moderate Air' });
    expect(getMapMarkerColor(245)).toMatchObject({ bg: '#F97316', tierLabel: 'Poor Air' });
    expect(getMapMarkerColor(360)).toMatchObject({ bg: '#DC2626', tierLabel: 'High Pollution' });
  });

  it('converts PM2.5 concentrations to US EPA AQI breakpoints accurately', () => {
    expect(pm25ToUsAqi(0)).toBe(0);
    expect(pm25ToUsAqi(12.0)).toBe(50);
    expect(pm25ToUsAqi(35.4)).toBe(100);
    expect(pm25ToUsAqi(55.4)).toBe(150);
    expect(pm25ToUsAqi(150.4)).toBe(200);
    expect(pm25ToUsAqi(650)).toBe(500);
  });

  it('calculates personal exposure score and tailors guidance to activity, traffic, and AQI', () => {
    const cleanWalk = calculatePersonalExposure({
      aqi: 35,
      pm25: 8,
      outdoorMinutes: 30,
      activityType: 'walking',
      highTrafficExposure: false,
    });
    expect(cleanWalk.category).toBe('Low');
    expect(cleanWalk.score).toBeLessThan(20);

    const pollutedRun = calculatePersonalExposure({
      aqi: 220,
      pm25: 92,
      outdoorMinutes: 120,
      activityType: 'jogging',
      highTrafficExposure: true,
    });
    expect(pollutedRun.category).toBe('High');
    expect(pollutedRun.score).toBeGreaterThanOrEqual(70);
    expect(pollutedRun.estimatedInhaledUg).toBeGreaterThan(cleanWalk.estimatedInhaledUg);
    expect(pollutedRun.suggestions.some((s) => s.includes('N95'))).toBe(true);
    expect(pollutedRun.suggestions.some((s) => s.includes('side streets'))).toBe(true);
    expect(pollutedRun.suggestions.some((s) => s.includes('cardio'))).toBe(true);
  });

  it('formats timestamps cleanly without throwing on valid ISO strings', () => {
    expect(formatTimeShort('2026-11-29T15:30:00Z')).toMatch(/\d/);
    expect(formatHourLabel('2026-11-29T15:30:00Z')).toMatch(/\d/);
  });
});
