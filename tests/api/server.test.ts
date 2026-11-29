// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';

const generateContentMock = vi.fn();

vi.mock('@google/genai', () => ({
  ThinkingLevel: { LOW: 'LOW' },
  GoogleGenAI: class MockGoogleGenAI {
    models = {
      generateContent: generateContentMock,
    };
  },
}));

import {
  buildRuleBasedAssistantReply,
  clearServerCaches,
  computeIndiaNaqi,
  createApiApp,
  extractStandardAqi,
  parseCoordinate,
  pm25ToAqi,
} from '../../server';

describe('server.ts unit helpers and API endpoints', () => {
  const originalMapsKey = process.env.GOOGLE_MAPS_API_KEY;
  const originalViteMapsKey = process.env.VITE_GOOGLE_MAPS_API_KEY;
  const originalGeminiKey = process.env.GEMINI_API_KEY;
  const originalEnableMaps = process.env.ENABLE_GOOGLE_MAPS;

  beforeEach(() => {
    clearServerCaches();
    generateContentMock.mockReset();
    process.env.ENABLE_GOOGLE_MAPS = 'true';
    process.env.GOOGLE_MAPS_API_KEY = 'test-maps-key';
    process.env.VITE_GOOGLE_MAPS_API_KEY = 'test-maps-key';
    delete process.env.GEMINI_API_KEY;
  });

  afterEach(() => {
    process.env.GOOGLE_MAPS_API_KEY = originalMapsKey;
    process.env.VITE_GOOGLE_MAPS_API_KEY = originalViteMapsKey;
    if (originalEnableMaps !== undefined) {
      process.env.ENABLE_GOOGLE_MAPS = originalEnableMaps;
    } else {
      delete process.env.ENABLE_GOOGLE_MAPS;
    }
    if (originalGeminiKey) {
      process.env.GEMINI_API_KEY = originalGeminiKey;
    } else {
      delete process.env.GEMINI_API_KEY;
    }
    vi.unstubAllGlobals();
  });

  it('normalizes 0-500 local AQI scales and converts 1-10 regional scales (like UK DAQI)', () => {
    expect(parseCoordinate('12.52', -90, 90)).toBe(12.52);
    expect(parseCoordinate('95', -90, 90)).toBeNull();
    expect(parseCoordinate('not-a-number', -90, 90)).toBeNull();

    // India NAQI uses ind_cpcb directly
    expect(
      extractStandardAqi(
        [
          { code: 'uaqi', aqi: 35 },
          { code: 'ind_cpcb', aqi: 112 },
        ],
        41,
        113.1,
        12.52,
        76.89
      )
    ).toEqual({ aqi: 112, uaqi: 35 });

    // UK DAQI (1-10 scale) should NOT return 2 on a 0-500 gauge; compute from PM2.5 instead
    expect(
      extractStandardAqi(
        [
          { code: 'uaqi', aqi: 80 },
          { code: 'gbr_defra', aqi: 2 },
        ],
        9.5,
        17.6,
        51.5,
        -0.12
      )
    ).toEqual({ aqi: 40, uaqi: 80 });

    // India CPCB NAQI sub-index picks max of PM2.5 and PM10
    expect(computeIndiaNaqi(41, 113.1)).toBe(110);
    expect(pm25ToAqi(12)).toBe(50);
  });

  it('serves /api/health and /api/config cleanly in Google Maps mode and default Demo mode', async () => {
    const app = createApiApp();
    const health = await request(app).get('/api/health');
    expect(health.status).toBe(200);
    expect(health.body).toEqual({
      ok: true,
      hasMapsKey: true,
      demoMapMode: false,
      hasGeminiKey: false,
    });

    const config = await request(app).get('/api/config');
    expect(config.status).toBe(200);
    expect(config.body).toEqual({ mapsApiKey: 'test-maps-key', demoMapMode: false });

    delete process.env.ENABLE_GOOGLE_MAPS;
    const demoConfig = await request(app).get('/api/config');
    expect(demoConfig.status).toBe(200);
    expect(demoConfig.body).toEqual({ mapsApiKey: '', demoMapMode: true });
  });

  it('validates coordinates and returns Google Air Quality + Weather overview when upstream succeeds', async () => {
    const app = createApiApp();
    const bad = await request(app).get('/api/air-quality/overview?lat=200&lng=76');
    expect(bad.status).toBe(400);

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: string | URL) => {
        const url = String(input);
        if (url.includes('airquality.googleapis.com/v1/currentConditions')) {
          return new Response(
            JSON.stringify({
              dateTime: '2026-11-29T15:00:00Z',
              indexes: [
                { code: 'uaqi', aqi: 35, dominantPollutant: 'pm10' },
                { code: 'ind_cpcb', aqi: 112, dominantPollutant: 'pm10' },
              ],
              pollutants: [
                { code: 'pm25', displayName: 'PM2.5', concentration: { value: 41.0, units: 'MICROGRAMS_PER_CUBIC_METER' } },
                { code: 'pm10', displayName: 'PM10', concentration: { value: 113.1, units: 'MICROGRAMS_PER_CUBIC_METER' } },
              ],
              healthRecommendations: {
                generalPopulation: 'Reduce prolonged outdoor exertion.',
              },
            }),
            { status: 200 }
          );
        }
        if (url.includes('airquality.googleapis.com/v1/forecast')) {
          return new Response(
            JSON.stringify({
              hourlyForecasts: [
                { dateTime: '2026-11-29T16:00:00Z', indexes: [{ code: 'ind_cpcb', aqi: 108 }], pollutants: [{ code: 'pm25', concentration: { value: 38 } }] },
                { dateTime: '2026-11-29T17:00:00Z', indexes: [{ code: 'ind_cpcb', aqi: 96 }], pollutants: [{ code: 'pm25', concentration: { value: 33 } }] },
                { dateTime: '2026-11-29T18:00:00Z', indexes: [{ code: 'ind_cpcb', aqi: 84 }], pollutants: [{ code: 'pm25', concentration: { value: 28 } }] },
                { dateTime: '2026-11-29T19:00:00Z', indexes: [{ code: 'ind_cpcb', aqi: 80 }], pollutants: [{ code: 'pm25', concentration: { value: 25 } }] },
              ],
            }),
            { status: 200 }
          );
        }
        if (url.includes('airquality.googleapis.com/v1/history')) {
          return new Response(
            JSON.stringify({
              hoursInfo: [
                { dateTime: '2026-11-29T14:00:00Z', indexes: [{ code: 'ind_cpcb', aqi: 110 }], pollutants: [] },
              ],
            }),
            { status: 200 }
          );
        }
        if (url.includes('weather.googleapis.com/v1/currentConditions')) {
          return new Response(
            JSON.stringify({
              temperature: { degrees: 24.4 },
              feelsLikeTemperature: { degrees: 25.0 },
              relativeHumidity: 67,
              wind: { speed: { value: 10 } },
              uvIndex: 3,
              airPressure: { meanSeaLevelMillibars: 1014 },
              weatherCondition: { description: { text: 'Mostly cloudy' } },
              isDaytime: true,
            }),
            { status: 200 }
          );
        }
        return new Response('{}', { status: 404 });
      })
    );

    const res = await request(app).get('/api/air-quality/overview?lat=12.5218&lng=76.8951');
    expect(res.status).toBe(200);
    expect(res.body.current.aqi).toBe(112);
    expect(res.body.current.pm25).toBe(41);
    expect(res.body.current.pm10).toBe(113.1);
    expect(res.body.current.source).toBe('Google Maps Air Quality API');
    expect(res.body.weather.temperatureC).toBe(24.4);
    expect(res.body.forecastSummary.trend).toBe('improving');
  });

  it('falls back to Open-Meteo when Google AQ hits 429 quota exceeded and returns 502 if all upstreams fail', async () => {
    const app = createApiApp();

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: string | URL) => {
        const url = String(input);
        if (url.includes('googleapis.com')) {
          return new Response('RESOURCE_EXHAUSTED', { status: 429 });
        }
        if (url.includes('air-quality-api.open-meteo.com')) {
          return new Response(
            JSON.stringify({
              current: { time: '2026-11-29T15:00', pm2_5: 42.0, pm10: 110.0, us_aqi: 117 },
              hourly: {
                time: ['2026-11-29T14:00', '2099-11-29T16:00'],
                us_aqi: [110, 95],
                pm2_5: [38, 31],
                pm10: [90, 75],
              },
            }),
            { status: 200 }
          );
        }
        if (url.includes('api.open-meteo.com')) {
          return new Response(
            JSON.stringify({
              current: {
                temperature_2m: 23.2,
                apparent_temperature: 24.0,
                relative_humidity_2m: 70,
                wind_speed_10m: 8,
                weather_code: 2,
                surface_pressure: 1012,
                is_day: 1,
              },
            }),
            { status: 200 }
          );
        }
        return new Response('{}', { status: 500 });
      })
    );

    const fallbackRes = await request(app).get('/api/air-quality/overview?lat=12.5847&lng=77.0439');
    expect(fallbackRes.status).toBe(200);
    expect(fallbackRes.body.quotaExceeded).toBe(true);
    expect(fallbackRes.body.current.isApproximate).toBe(true);
    expect(fallbackRes.body.current.source).toContain('Open-Meteo');
    expect(fallbackRes.body.weather.temperatureC).toBe(23.2);

    // Complete upstream failure on an uncached coordinate returns 502 cleanly
    clearServerCaches();
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('Upstream error', { status: 503 }))
    );

    const failRes = await request(app).get('/api/air-quality/overview?lat=40.7128&lng=-74.006');
    expect(failRes.status).toBe(502);
    expect(failRes.body.error).toContain('Unable to retrieve air quality data');
  });

  it('handles reverse geocode and search with fallbacks and query validation', async () => {
    const app = createApiApp();
    const shortSearch = await request(app).get('/api/geocode/search?q=a');
    expect(shortSearch.status).toBe(200);
    expect(shortSearch.body.results).toEqual([]);

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: string | URL) => {
        const url = String(input);
        if (url.includes('geocode.googleapis.com')) {
          return new Response('unavailable', { status: 500 });
        }
        if (url.includes('bigdatacloud.net')) {
          return new Response(
            JSON.stringify({
              locality: 'Ashok Nagar',
              city: 'Mandya',
              countryName: 'India',
            }),
            { status: 200 }
          );
        }
        if (url.includes('places.googleapis.com')) {
          return new Response(
            JSON.stringify({
              places: [
                {
                  id: 'place-maddur',
                  displayName: { text: 'Maddur' },
                  formattedAddress: 'Maddur, Karnataka, India',
                  location: { latitude: 12.5847, longitude: 77.0439 },
                },
              ],
            }),
            { status: 200 }
          );
        }
        return new Response('{}', { status: 404 });
      })
    );

    const revRes = await request(app).get('/api/geocode/reverse?lat=12.5218&lng=76.8951');
    expect(revRes.status).toBe(200);
    expect(revRes.body.name).toBe('Ashok Nagar, Mandya');
    expect(revRes.body.source).toBe('BigDataCloud Geocoding');

    const searchRes = await request(app).get('/api/geocode/search?q=Maddur');
    expect(searchRes.status).toBe(200);
    expect(searchRes.body.results[0]).toMatchObject({
      name: 'Maddur',
      lat: 12.5847,
      lng: 77.0439,
    });
  });

  it('evaluates and recommends the lowest-exposure corridor in POST /api/routes/exposure', async () => {
    const app = createApiApp();
    const badRoute = await request(app).post('/api/routes/exposure').send({ routes: [] });
    expect(badRoute.status).toBe(400);

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: string | URL) => {
        const url = String(input);
        if (url.includes('air-quality-api.open-meteo.com')) {
          return new Response(
            JSON.stringify([
              { current: { pm2_5: 48, pm10: 120, us_aqi: 132 } },
              { current: { pm2_5: 50, pm10: 130, us_aqi: 137 } },
              { current: { pm2_5: 14, pm10: 28, us_aqi: 55 } },
              { current: { pm2_5: 16, pm10: 32, us_aqi: 59 } },
            ]),
            { status: 200 }
          );
        }
        return new Response('{}', { status: 404 });
      })
    );

    const res = await request(app)
      .post('/api/routes/exposure')
      .send({
        travelMode: 'DRIVING',
        routes: [
          {
            id: 'route-0',
            label: 'Route A',
            distanceMeters: 20000,
            durationSeconds: 1800,
            samplePoints: [
              { lat: 12.52, lng: 76.89 },
              { lat: 12.55, lng: 76.96 },
            ],
          },
          {
            id: 'route-1',
            label: 'Route B',
            distanceMeters: 22500,
            durationSeconds: 1920,
            samplePoints: [
              { lat: 12.53, lng: 76.91 },
              { lat: 12.58, lng: 77.04 },
            ],
          },
        ],
      });

    expect(res.status).toBe(200);
    expect(res.body.routes).toHaveLength(2);
    const recommended = res.body.routes.find((r: any) => r.isRecommended);
    expect(recommended.id).toBe('route-1');
    expect(recommended.exposureSavingsPercent).toBeGreaterThan(50);
  });

  it('uses Gemini AI when configured and falls back to rule-based guidance on failure or missing key', async () => {
    const app = createApiApp();

    const emptyMsg = await request(app).post('/api/assistant/chat').send({ message: '   ' });
    expect(emptyMsg.status).toBe(400);

    // Without GEMINI_API_KEY -> deterministic rule-based fallback
    const ruleRes = await request(app)
      .post('/api/assistant/chat')
      .send({
        message: 'Should I wear an N95 mask?',
        context: { locationName: 'Mandya', aqi: 245, pm25: 92 },
      });
    expect(ruleRes.status).toBe(200);
    expect(ruleRes.body.provider).toBe('rule-based-fallback');
    expect(ruleRes.body.reply).toContain('N95');

    // Direct unit check on rule-based intents
    expect(
      buildRuleBasedAssistantReply('Can I go jogging?', { locationName: 'Mandya', aqi: 220, pm25: 88 })
    ).toContain('Avoid outdoor jogging');
    expect(
      buildRuleBasedAssistantReply('Safe for children?', { locationName: 'Mandya', aqi: 42 })
    ).toContain('safe for children');

    // With GEMINI_API_KEY -> Gemini AI responds
    process.env.GEMINI_API_KEY = 'test-gemini-key';
    generateContentMock.mockResolvedValueOnce({
      text: 'In Mandya (AQI 112), light walks are okay, though sensitive groups should avoid busy roads.',
    });

    const geminiRes = await request(app)
      .post('/api/assistant/chat')
      .send({
        message: 'Is it safe to go outside today?',
        context: { locationName: 'Mandya', aqi: 112, pm25: 41 },
      });
    expect(geminiRes.status).toBe(200);
    expect(geminiRes.body.provider).toBe('gemini');
    expect(geminiRes.body.reply).toContain('Mandya');

    // When Gemini throws -> seamlessly falls back to rule-based-fallback
    generateContentMock.mockRejectedValueOnce(new Error('429 quota exceeded'));
    const fallbackOnError = await request(app)
      .post('/api/assistant/chat')
      .send({
        message: 'Will pollution increase today?',
        context: {
          locationName: 'Mandya',
          aqi: 112,
          forecastSummary: { in6h: 98, in12h: 85, trend: 'improving' },
        },
      });
    expect(fallbackOnError.status).toBe(200);
    expect(fallbackOnError.body.provider).toBe('rule-based-fallback');
    expect(fallbackOnError.body.reply).toContain('98');
  });

  it('validates and enriches 8-point regional grid in GET /api/air-quality/nearby', async () => {
    const app = createApiApp();
    const invalidRes = await request(app).get('/api/air-quality/nearby?lat=invalid&lng=76');
    expect(invalidRes.status).toBe(400);

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: string | URL) => {
        const url = String(input);
        if (url.includes('air-quality-api.open-meteo.com')) {
          return new Response(
            JSON.stringify([
              { current: { pm2_5: 12.0, pm10: 25.0, us_aqi: 44 } },
              { current: { pm2_5: 25.0, pm10: 55.0, us_aqi: 78 } },
              { current: { pm2_5: 32.0, pm10: 70.0, us_aqi: 94 } },
              { current: { pm2_5: 38.0, pm10: 85.0, us_aqi: 108 } },
              { current: { pm2_5: 75.0, pm10: 170.0, us_aqi: 162 } },
              { current: { pm2_5: 20.0, pm10: 42.0, us_aqi: 68 } },
              { current: { pm2_5: 28.0, pm10: 60.0, us_aqi: 85 } },
              { current: { pm2_5: 22.0, pm10: 48.0, us_aqi: 72 } },
            ]),
            { status: 200 }
          );
        }
        if (url.includes('airquality.googleapis.com/v1/currentConditions')) {
          return new Response(
            JSON.stringify({
              indexes: [{ code: 'ind_cpcb', aqi: 46 }],
              pollutants: [
                { code: 'pm25', concentration: { value: 13.5 } },
                { code: 'pm10', concentration: { value: 28.0 } },
              ],
            }),
            { status: 200 }
          );
        }
        if (url.includes('geocode.googleapis.com/v4/geocode/location')) {
          return new Response(
            JSON.stringify({
              results: [
                {
                  addressComponents: [
                    { longText: 'Kaveri Nagar', types: ['neighborhood'] },
                  ],
                },
              ],
            }),
            { status: 200 }
          );
        }
        return new Response('{}', { status: 404 });
      })
    );

    const res = await request(app).get('/api/air-quality/nearby?lat=12.5218&lng=76.8951');
    expect(res.status).toBe(200);
    expect(res.body.points).toHaveLength(8);
    const enrichedLive = res.body.points.filter((p: any) => !p.isEstimate);
    expect(enrichedLive.length).toBeGreaterThanOrEqual(2);
    expect(enrichedLive[0].name).toContain('Kaveri Nagar');
  });

  it('serves Demo City search, reverse gazetteer, and 8-point nearby grid with zero external Google Maps calls when disabled', async () => {
    delete process.env.ENABLE_GOOGLE_MAPS;
    const app = createApiApp();
    const fetchSpy = vi.fn(async (_input: RequestInfo | URL) => new Response('offline', { status: 503 }));
    vi.stubGlobal('fetch', fetchSpy);

    const searchRes = await request(app).get('/api/geocode/search?q=Maddur');
    expect(searchRes.status).toBe(200);
    expect(searchRes.body.results[0]).toMatchObject({
      name: 'Maddur',
      source: 'Demo City Directory',
    });

    const revRes = await request(app).get('/api/geocode/reverse?lat=12.5218&lng=76.8951');
    expect(revRes.status).toBe(200);
    expect(revRes.body.city).toBe('Mandya');

    const nearbyRes = await request(app).get('/api/air-quality/nearby?lat=12.5218&lng=76.8951');
    expect(nearbyRes.status).toBe(200);
    expect(nearbyRes.body.points).toHaveLength(8);
    expect(nearbyRes.body.points[0].source).toBe('Demo Regional Air Quality Grid');

    // Ensure no Google Maps APIs were called
    const calledUrls = fetchSpy.mock.calls.map((c) => String(c[0]));
    expect(calledUrls.some((u) => u.includes('googleapis.com'))).toBe(false);
  });
});


