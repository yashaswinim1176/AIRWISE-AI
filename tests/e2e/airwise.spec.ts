import { expect, test, type Page } from '@playwright/test';

async function mockAirwiseApis(page: Page) {
  await page.route('https://maps.googleapis.com/**', (route) => route.abort());
  await page.route('https://places.googleapis.com/**', (route) => route.abort());
  await page.route('**/api/**', async (route) => {
    const url = new URL(route.request().url());

    if (url.pathname === '/api/config') {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ mapsApiKey: '' }),
      });
    }

    if (url.pathname === '/api/geocode/reverse') {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          lat: 12.5218,
          lng: 76.8951,
          name: 'Ashok Nagar, Mandya',
          area: 'Ashok Nagar',
          city: 'Mandya',
          country: 'India',
          formattedAddress: 'Ashok Nagar, Mandya, Karnataka, India',
          source: 'Google Geocoding API',
        }),
      });
    }

    if (url.pathname === '/api/geocode/search') {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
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
      });
    }

    if (url.pathname === '/api/air-quality/overview') {
      const lat = Number(url.searchParams.get('lat') || '0');
      const isMaddur = Math.abs(lat - 12.5847) < 0.02;
      const isMandya = Math.abs(lat - 12.5218) < 0.02;
      const aqi = isMaddur ? 121 : isMandya ? 112 : 48;

      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          location: { lat, lng: Number(url.searchParams.get('lng') || '0') },
          current: {
            aqi,
            uaqi: 35,
            pm25: isMaddur ? 46.2 : isMandya ? 41.0 : 11.4,
            pm10: isMaddur ? 124.0 : isMandya ? 113.1 : 22.0,
            dominantPollutant: 'pm10',
            pollutants: [
              { code: 'pm25', name: 'PM2.5', value: isMaddur ? 46.2 : isMandya ? 41.0 : 11.4, unit: 'µg/m³' },
              { code: 'pm10', name: 'PM10', value: isMaddur ? 124.0 : isMandya ? 113.1 : 22.0, unit: 'µg/m³' },
              { code: 'no2', name: 'NO₂', value: 16.4, unit: 'ppb' },
            ],
            healthAdvice: {
              general: 'Air quality is moderate. Reduce prolonged outdoor exertion if conditions worsen.',
              athletes: 'Moderate outdoor intensity.',
              children: 'Monitor sensitive children.',
              elderly: 'Prefer morning hours.',
              sensitive: 'Keep medication accessible.',
            },
            updatedAt: '2026-11-29T15:00:00Z',
            source: 'Google Maps Air Quality API',
            isApproximate: false,
          },
          weather: {
            temperatureC: isMaddur ? 25.1 : 24.4,
            feelsLikeC: 25.0,
            humidity: 67,
            windKmh: 10,
            uvIndex: 3,
            pressureMb: 1014,
            conditionText: 'Partly cloudy',
            isDaytime: true,
            source: 'Google Maps Weather API',
          },
          history: [
            { time: '2026-11-29T13:00:00Z', label: '1 PM', aqi: aqi - 6, pm25: 38, pm10: 95, isPrediction: false },
          ],
          forecast: [
            { time: '2026-11-29T16:00:00Z', label: '4 PM', aqi: aqi - 4, pm25: 39, pm10: 102, isPrediction: true },
            { time: '2026-11-29T19:00:00Z', label: '7 PM', aqi: aqi - 18, pm25: 30, pm10: 80, isPrediction: true },
          ],
          forecastSummary: {
            in6h: Math.max(25, aqi - 18),
            in12h: Math.max(25, aqi - 24),
            in24h: Math.max(30, aqi - 10),
            trend: 'improving',
            recommendation: 'Conditions are projected to improve into the evening.',
            bestWindow: '7 PM – 10 PM',
          },
        }),
      });
    }

    if (url.pathname === '/api/air-quality/nearby') {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          points: [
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
              id: 'south',
              name: 'Industrial Basin (South Basin)',
              directionLabel: 'South Basin',
              lat: 12.4858,
              lng: 76.8891,
              aqi: 184,
              pm25: 72.1,
              pm10: 155.0,
              distanceKm: 4.1,
              source: 'Open-Meteo Regional Air Quality Grid',
              isEstimate: true,
            },
          ],
        }),
      });
    }

    if (url.pathname === '/api/assistant/chat') {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          reply: 'With AQI 112 in Ashok Nagar, Mandya, light walks are fine, though sensitive groups should avoid heavy traffic.',
          provider: 'rule-based-fallback',
        }),
      });
    }

    if (url.pathname === '/api/routes/exposure') {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          routes: [
            {
              id: 'route-0',
              label: 'Route A',
              distanceMeters: 21500,
              durationSeconds: 1500,
              avgAqi: 124,
              peakAqi: 138,
              avgPm25: 45.2,
              exposureScore: 49.0,
              exposureSavingsPercent: 0,
              isRecommended: false,
              reason: 'Higher estimated corridor exposure along highway.',
              samplePoints: [],
            },
            {
              id: 'route-1',
              label: 'Route B',
              distanceMeters: 23200,
              durationSeconds: 1680,
              avgAqi: 72,
              peakAqi: 84,
              avgPm25: 22.1,
              exposureScore: 31.0,
              exposureSavingsPercent: 37,
              isRecommended: true,
              reason: 'Route B has ~37% lower estimated pollution exposure along green roads.',
              samplePoints: [],
            },
          ],
        }),
      });
    }

    return route.continue();
  });
}

test.describe('AIRWISE AI end-to-end user flows', () => {
  test('loads live GPS location, navigates all 4 sections, and exercises AI assistant, Demo Map, and Clean-Air Routes', async ({
    context,
    page,
  }) => {
    await context.grantPermissions(['geolocation']);
    await context.setGeolocation({
      latitude: 12.5218,
      longitude: 76.8951,
      accuracy: 20,
    });
    await mockAirwiseApis(page);

    await page.goto('/');

    await expect(page.getByText('Ashok Nagar, Mandya')).toBeVisible();
    await expect(page.getByText('112').first()).toBeVisible();
    await expect(page.getByText('24.4')).toBeVisible();
    await expect(page.getByText('67')).toBeVisible();
    await expect(page.getByRole('heading', { name: '24-Hour Air Quality Prediction' })).toBeVisible();

    // Navigate to AI Assistant
    await page.getByRole('button', { name: 'AI Assistant' }).click();
    await expect(page.getByText('Live context: AQI 112')).toBeVisible();

    const chatInput = page.getByLabel('Ask AIRWISE AI Assistant');
    await chatInput.fill('Can I go jogging today?');
    await page.getByRole('button', { name: /Send/i }).click();
    await expect(
      page.getByText(/With AQI 112 in Ashok Nagar, Mandya/i)
    ).toBeVisible();

    // Navigate to Demo Live Map & inspect a nearby marker
    await page.getByRole('button', { name: 'Live Map' }).click();
    await expect(page.getByTestId('demo-pollution-map')).toBeVisible();
    await expect(page.getByText('Surrounding Air Readings')).toBeVisible();
    await page.getByRole('button', { name: /Kaveri Parklands \(North Sector\) · AQI 44/i }).click();
    await expect(page.getByTestId('map-info-window')).toContainText('PM2.5: 11.4 µg/m³');

    // Navigate to Demo Clean-Air Routes, verify no Walk/Cycle selector, and compare routes
    await page.getByRole('button', { name: 'Clean-Air Routes' }).click();
    await expect(page.getByText('AI Clean-Air Route Recommendation')).toBeVisible();
    await expect(page.getByTestId('demo-route-map')).toBeVisible();
    await expect(page.getByRole('button', { name: /^Walk$/i })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /^Cycle$/i })).toHaveCount(0);

    const destInput = page.getByPlaceholder(/Where are you heading/i);
    await destInput.fill('Maddur');
    await destInput.press('Enter');
    const compareBtn = page.getByRole('button', { name: /Compare/i });
    await expect(compareBtn).toBeEnabled();
    await compareBtn.click();
    await expect(page.getByText('Recommendation: Route B')).toBeVisible();
  });

  test('falls back cleanly when GPS permission is denied and updates via manual location search', async ({
    page,
  }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'geolocation', {
        configurable: true,
        value: {
          getCurrentPosition: (
            _success: PositionCallback,
            error?: PositionErrorCallback
          ) => {
            error?.({
              code: 1,
              message: 'User denied Geolocation',
              PERMISSION_DENIED: 1,
              POSITION_UNAVAILABLE: 2,
              TIMEOUT: 3,
            });
          },
          watchPosition: () => 1,
          clearWatch: () => {},
        },
      });
    });

    await mockAirwiseApis(page);
    await page.goto('/');

    // Fallback city loads without blocking error
    await expect(page.getByText('Manhattan, New York')).toBeVisible();
    await expect(page.getByText('48').first()).toBeVisible();

    // Manual search switches dashboard to Maddur
    const searchInput = page.getByPlaceholder(/Search city, neighborhood/i);
    await searchInput.fill('Maddur');
    const resultBtn = page.getByRole('button', { name: /Maddur, Karnataka, India/i }).first();
    await expect(resultBtn).toBeVisible();
    await resultBtn.click();

    await expect(page.getByRole('heading', { name: 'Maddur' })).toBeVisible();
    await expect(page.getByText('121').first()).toBeVisible();
  });
});
