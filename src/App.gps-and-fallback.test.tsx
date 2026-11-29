import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import App from './App';
import { createMockOverview, MOCK_NEARBY_POINTS } from './test/fixtures';

function mockPosition(lat: number, lng: number, accuracy = 25): GeolocationPosition {
  return {
    coords: {
      latitude: lat,
      longitude: lng,
      accuracy,
      altitude: null,
      altitudeAccuracy: null,
      heading: null,
      speed: null,
      toJSON: () => ({}),
    },
    timestamp: Date.now(),
    toJSON: () => ({}),
  };
}

describe('App GPS detection, manual search, and multi-tier fallback resilience', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('loads detected location and AQI when GPS permission is granted', async () => {
    const getCurrentPosition = vi.fn((success: PositionCallback) => {
      success(mockPosition(12.5218, 76.8951, 20));
    });
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: { getCurrentPosition, watchPosition: vi.fn(), clearWatch: vi.fn() },
    });

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('/api/config')) {
          return new Response(JSON.stringify({ mapsApiKey: '' }), { status: 200 });
        }
        if (url.includes('/api/geocode/reverse')) {
          return new Response(
            JSON.stringify({
              name: 'Ashok Nagar, Mandya',
              area: 'Ashok Nagar',
              city: 'Mandya',
              country: 'India',
              formattedAddress: 'Ashok Nagar, Mandya, Karnataka, India',
              source: 'Google Geocoding API',
            }),
            { status: 200 }
          );
        }
        if (url.includes('/api/air-quality/overview')) {
          return new Response(JSON.stringify(createMockOverview()), { status: 200 });
        }
        if (url.includes('/api/air-quality/nearby')) {
          return new Response(JSON.stringify({ points: MOCK_NEARBY_POINTS }), { status: 200 });
        }
        return new Response('{}', { status: 404 });
      })
    );

    render(<App />);

    expect(await screen.findByText('Ashok Nagar, Mandya')).toBeInTheDocument();
    expect(screen.getByText('112')).toBeInTheDocument();
    expect(screen.getByText('GPS On')).toBeInTheDocument();
  });

  it('handles GPS permission denied gracefully and allows manual search to Mandya/Maddur', async () => {
    const user = userEvent.setup();
    const getCurrentPosition = vi.fn((_success: PositionCallback, error?: PositionErrorCallback) => {
      error?.({
        code: 1,
        message: 'User denied Geolocation',
        PERMISSION_DENIED: 1,
        POSITION_UNAVAILABLE: 2,
        TIMEOUT: 3,
      });
    });
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: { getCurrentPosition, watchPosition: vi.fn(), clearWatch: vi.fn() },
    });

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('/api/config')) {
          return new Response(JSON.stringify({ mapsApiKey: '' }), { status: 200 });
        }
        if (url.includes('/api/geocode/search')) {
          return new Response(
            JSON.stringify({
              results: [
                {
                  id: 'maddur',
                  name: 'Maddur',
                  formattedAddress: 'Maddur, Karnataka, India',
                  lat: 12.5847,
                  lng: 77.0439,
                },
              ],
            }),
            { status: 200 }
          );
        }
        if (url.includes('/api/geocode/reverse')) {
          return new Response(
            JSON.stringify({
              name: 'Maddur',
              area: 'Maddur',
              city: 'Maddur',
              country: 'India',
              formattedAddress: 'Maddur, Karnataka, India',
              source: 'Google Geocoding API',
            }),
            { status: 200 }
          );
        }
        if (url.includes('/api/air-quality/overview') && url.includes('12.5847')) {
          return new Response(
            JSON.stringify(
              createMockOverview({
                location: { lat: 12.5847, lng: 77.0439 },
                current: { aqi: 121, pm25: 44.1, pm10: 111.1 } as any,
              })
            ),
            { status: 200 }
          );
        }
        if (url.includes('/api/air-quality/overview')) {
          return new Response(
            JSON.stringify(
              createMockOverview({
                current: { aqi: 44, pm25: 12.2, pm10: 25.2 } as any,
              })
            ),
            { status: 200 }
          );
        }
        if (url.includes('/api/air-quality/nearby')) {
          return new Response(JSON.stringify({ points: MOCK_NEARBY_POINTS }), { status: 200 });
        }
        return new Response('{}', { status: 404 });
      })
    );

    render(<App />);

    // Default city still loads AQI when GPS permission is denied
    expect(await screen.findByText('Manhattan, New York')).toBeInTheDocument();
    expect(screen.getByText('44')).toBeInTheDocument();
    expect(screen.getByText('GPS Off')).toBeInTheDocument();

    // Clicking Locate Me with permission denied shows non-blocking gpsNotice (not error)
    await user.click(screen.getAllByRole('button', { name: /locate me/i })[0]);
    expect(await screen.findByText(/Location access was denied/i)).toBeInTheDocument();

    // User can still search manually for Maddur and load its AQI
    const searchInput = screen.getByPlaceholderText(/Search city, neighborhood/i);
    await user.type(searchInput, 'Maddur');
    const option = await screen.findByText('Maddur, Karnataka, India');
    await user.click(option);

    expect(await screen.findByRole('heading', { name: 'Maddur' })).toBeInTheDocument();
    expect(await screen.findByText('121')).toBeInTheDocument();
  });

  it('retries lower-accuracy GPS on high-accuracy timeout and refines inaccurate initial fixes', async () => {
    let callCount = 0;
    const getCurrentPosition = vi.fn(
      (success: PositionCallback, error?: PositionErrorCallback, options?: PositionOptions) => {
        callCount += 1;
        if (callCount === 1 && options?.enableHighAccuracy) {
          // Simulate initial GPS timeout on high-accuracy
          error?.({
            code: 3,
            message: 'Timeout',
            PERMISSION_DENIED: 1,
            POSITION_UNAVAILABLE: 2,
            TIMEOUT: 3,
          });
          return;
        }
        if (callCount === 2) {
          // Fallback non-high-accuracy succeeds
          success(mockPosition(12.5218, 76.8951, 80));
          return;
        }
        // Subsequent Locate Me click returns coarse fix -> triggers watchPosition refinement
        success(mockPosition(12.50, 76.85, 2500));
      }
    );
    const clearWatch = vi.fn();
    const watchPosition = vi.fn((success: PositionCallback) => {
      success(mockPosition(12.5847, 77.0439, 35));
      return 77;
    });

    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: { getCurrentPosition, watchPosition, clearWatch },
    });

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('/api/config')) return new Response(JSON.stringify({ mapsApiKey: '' }), { status: 200 });
        if (url.includes('/api/geocode/reverse')) {
          const isMaddur = url.includes('12.5847');
          return new Response(
            JSON.stringify({
              name: isMaddur ? 'Maddur' : 'Ashok Nagar, Mandya',
              city: isMaddur ? 'Maddur' : 'Mandya',
              source: 'Google Geocoding API',
            }),
            { status: 200 }
          );
        }
        if (url.includes('/api/air-quality/overview')) {
          return new Response(JSON.stringify(createMockOverview()), { status: 200 });
        }
        if (url.includes('/api/air-quality/nearby')) {
          return new Response(JSON.stringify({ points: MOCK_NEARBY_POINTS }), { status: 200 });
        }
        return new Response('{}', { status: 404 });
      })
    );

    const user = userEvent.setup();
    render(<App />);

    expect(await screen.findByText('Ashok Nagar, Mandya')).toBeInTheDocument();

    // Trigger Locate Me -> coarse fix (2500m) refined by watchPosition to Maddur (35m)
    await user.click(screen.getAllByRole('button', { name: /locate me/i })[0]);

    await waitFor(() => {
      expect(watchPosition).toHaveBeenCalled();
      expect(clearWatch).toHaveBeenCalledWith(77);
      expect(screen.getByRole('heading', { name: 'Maddur' })).toBeInTheDocument();
    });
  });

  it('handles unavailable browser geolocation services gracefully', async () => {
    const user = userEvent.setup();
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: undefined,
    });

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('/api/config')) return new Response(JSON.stringify({ mapsApiKey: '' }), { status: 200 });
        if (url.includes('/api/air-quality/overview')) {
          return new Response(JSON.stringify(createMockOverview()), { status: 200 });
        }
        if (url.includes('/api/air-quality/nearby')) {
          return new Response(JSON.stringify({ points: MOCK_NEARBY_POINTS }), { status: 200 });
        }
        return new Response('{}', { status: 404 });
      })
    );

    render(<App />);
    expect(await screen.findByText('112')).toBeInTheDocument();

    await user.click(screen.getAllByRole('button', { name: /locate me/i })[0]);
    expect(await screen.findByText(/Browser geolocation is unavailable/i)).toBeInTheDocument();
    // Dashboard AQI stays visible and unblocked
    expect(screen.getByText('112')).toBeInTheDocument();
  });

  it('falls back to direct Open-Meteo and then last-known cached readings when backend overview fails', async () => {
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: {
        getCurrentPosition: vi.fn((success: PositionCallback) => {
          success(mockPosition(12.5218, 76.8951, 20));
        }),
        watchPosition: vi.fn(),
        clearWatch: vi.fn(),
      },
    });

    // Seed last-known overview in localStorage for Tier 2 test after direct fallback check
    let failOpenMeteo = false;

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('/api/config')) return new Response(JSON.stringify({ mapsApiKey: '' }), { status: 200 });
        if (url.includes('/api/geocode/reverse')) {
          return new Response(JSON.stringify({ name: 'Ashok Nagar, Mandya', city: 'Mandya' }), { status: 200 });
        }
        // Simulate backend API error on overview & nearby
        if (url.includes('/api/air-quality/overview')) {
          return new Response(JSON.stringify({ error: 'Upstream failure' }), { status: 502 });
        }
        if (url.includes('/api/air-quality/nearby')) {
          return new Response('down', { status: 502 });
        }
        if (url.includes('air-quality-api.open-meteo.com')) {
          if (failOpenMeteo) return new Response('down', { status: 503 });
          return new Response(
            JSON.stringify({
              current: { time: '2026-11-29T15:00', pm2_5: 38.0, pm10: 105.0, us_aqi: 107 },
              hourly: {
                time: ['2026-11-29T14:00', '2099-11-29T16:00'],
                us_aqi: [100, 90],
                pm2_5: [35, 29],
                pm10: [90, 75],
              },
            }),
            { status: 200 }
          );
        }
        if (url.includes('api.open-meteo.com')) {
          if (failOpenMeteo) return new Response('down', { status: 503 });
          return new Response(
            JSON.stringify({
              current: { temperature_2m: 22.5, apparent_temperature: 23.0, relative_humidity_2m: 65, wind_speed_10m: 7, weather_code: 1, is_day: 1 },
            }),
            { status: 200 }
          );
        }
        return new Response('{}', { status: 404 });
      })
    );

    const user = userEvent.setup();
    render(<App />);

    // Tier 1 fallback (direct Open-Meteo) renders approximate data without error banner blocking
    expect(await screen.findByText(/Approximate Fallback/i)).toBeInTheDocument();
    expect(screen.queryByText('Upstream failure')).not.toBeInTheDocument();

    // Now simulate complete upstream + Open-Meteo outage on next Locate Me -> Tier 2 Last Known cached data!
    failOpenMeteo = true;
    await user.click(screen.getAllByRole('button', { name: /locate me/i })[0]);

    expect(await screen.findByText(/Last Known · Approximate/i)).toBeInTheDocument();
    expect(screen.queryByText('Upstream failure')).not.toBeInTheDocument();
  });
});
