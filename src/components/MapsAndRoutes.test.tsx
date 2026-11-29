import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LiveMapSection } from './LiveMapSection';
import { CleanAirRoutesSection } from './CleanAirRoutesSection';
import {
  MANDYA_LOCATION,
  MOCK_NEARBY_POINTS,
  createMockOverview,
} from '../test/fixtures';

const useMapMock = vi.fn();
const useMapsLibraryMock = vi.fn();

vi.mock('@vis.gl/react-google-maps', () => ({
  Map: ({
    children,
    onClick,
  }: {
    children?: React.ReactNode;
    onClick?: () => void;
  }) => (
    <div data-testid="google-map" onClick={() => onClick?.()}>
      {children}
    </div>
  ),
  AdvancedMarker: ({
    children,
    title,
    onClick,
  }: {
    children?: React.ReactNode;
    title?: string;
    onClick?: () => void;
  }) => (
    <button
      type="button"
      data-testid="map-marker"
      aria-label={title}
      onClick={(e) => {
        e.stopPropagation();
        onClick?.();
      }}
    >
      {children}
    </button>
  ),
  Pin: ({ children }: { children?: React.ReactNode }) => <span>{children}</span>,
  InfoWindow: ({
    children,
    onCloseClick,
  }: {
    children?: React.ReactNode;
    onCloseClick?: () => void;
  }) => (
    <div data-testid="map-info-window">
      <button type="button" onClick={onCloseClick} aria-label="Close info window">
        ×
      </button>
      {children}
    </div>
  ),
  useMap: () => useMapMock(),
  useMapsLibrary: (lib: string) => useMapsLibraryMock(lib),
}));

describe('LiveMapSection and CleanAirRoutesSection (Google Maps mocked)', () => {
  const overlayList: Array<{ name?: string }> = [];
  let mockMapInstance: {
    panTo: ReturnType<typeof vi.fn>;
    getZoom: ReturnType<typeof vi.fn>;
    setZoom: ReturnType<typeof vi.fn>;
    fitBounds: ReturnType<typeof vi.fn>;
    overlayMapTypes: {
      getLength: () => number;
      getAt: (i: number) => { name?: string } | undefined;
      removeAt: (i: number) => void;
      insertAt: (i: number, layer: { name?: string }) => void;
    };
  };
  let polylineSetMapMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    overlayList.length = 0;
    polylineSetMapMock = vi.fn();

    mockMapInstance = {
      panTo: vi.fn(),
      getZoom: vi.fn(() => 11),
      setZoom: vi.fn(),
      fitBounds: vi.fn(),
      overlayMapTypes: {
        getLength: () => overlayList.length,
        getAt: (i: number) => overlayList[i],
        removeAt: (i: number) => {
          overlayList.splice(i, 1);
        },
        insertAt: (i: number, layer: { name?: string }) => {
          overlayList.splice(i, 0, layer);
        },
      },
    };

    useMapMock.mockReturnValue(mockMapInstance);
    useMapsLibraryMock.mockReturnValue(null);

    (globalThis as unknown as { google: unknown }).google = {
      maps: {
        ImageMapType: class MockImageMapType {
          name: string;
          constructor(opts: { name: string }) {
            this.name = opts.name;
          }
        },
        Size: class MockSize {
          constructor(
            public width: number,
            public height: number
          ) {}
        },
        LatLngBounds: class MockLatLngBounds {
          private points: Array<{ lat: number; lng: number }> = [];
          extend(pt: { lat: number; lng: number }) {
            this.points.push(pt);
          }
          isEmpty() {
            return this.points.length === 0;
          }
        },
        Polyline: class MockPolyline {
          setMap = polylineSetMapMock;
          constructor(public opts: unknown) {}
        },
      },
    };
  });

  it('initializes LiveMapSection with markers, heatmap toggle, InfoWindow, and area selection', async () => {
    const user = userEvent.setup();
    const onSelectLocation = vi.fn();
    const onLocateMe = vi.fn();
    const onRefreshNearby = vi.fn();
    const overview = createMockOverview();

    render(
      <LiveMapSection
        mapsApiKey="test-maps-key"
        location={MANDYA_LOCATION}
        overview={overview}
        nearbyPoints={MOCK_NEARBY_POINTS}
        nearbyLoading={false}
        onLocateMe={onLocateMe}
        onSelectLocation={onSelectLocation}
        onRefreshNearby={onRefreshNearby}
      />
    );

    // Map initialized & zoomed for GPS location
    expect(screen.getByTestId('google-map')).toBeInTheDocument();
    expect(mockMapInstance.panTo).toHaveBeenCalledWith({
      lat: MANDYA_LOCATION.lat,
      lng: MANDYA_LOCATION.lng,
    });
    expect(mockMapInstance.setZoom).toHaveBeenCalledWith(13);

    // Heatmap overlay attached on mount
    expect(overlayList.some((l) => l.name === 'Air Quality Heatmap')).toBe(true);
    expect(screen.getByText('Google US_AQI Heatmap Overlay Active')).toBeInTheDocument();

    // Renders 1 current marker + 3 nearby markers
    expect(screen.getAllByTestId('map-marker')).toHaveLength(4);

    // Toggle heatmap off
    await user.click(screen.getByRole('button', { name: /AQI Heatmap/i }));
    expect(screen.getByText('Heatmap Off')).toBeInTheDocument();
    expect(overlayList).toHaveLength(0);

    // Click a nearby area marker to open InfoWindow and switch dashboard to it
    await user.click(
      screen.getByRole('button', {
        name: /Kaveri Parklands \(North Sector\) · AQI 44/i,
      })
    );

    const infoWindow = screen.getByTestId('map-info-window');
    expect(infoWindow).toHaveTextContent('Kaveri Parklands (North Sector)');
    expect(infoWindow).toHaveTextContent('PM2.5: 11.4 µg/m³');

    await user.click(
      screen.getByRole('button', { name: 'Load Dashboard for This Area' })
    );
    expect(onSelectLocation).toHaveBeenCalledWith({
      lat: 12.5598,
      lng: 76.9001,
      name: 'Kaveri Parklands (North Sector)',
      formattedAddress: 'Kaveri Parklands (North Sector)',
    });

    await user.click(screen.getByRole('button', { name: /Locate Me/i }));
    expect(onLocateMe).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: 'Refresh nearby readings' }));
    expect(onRefreshNearby).toHaveBeenCalledTimes(1);
  });

  it('compares Google Maps routes via Routes API + /api/routes/exposure without Walk/Cycle/Drive/Transit selector', async () => {
    const user = userEvent.setup();
    const onRoutesAnalyzed = vi.fn();

    const computeRoutesMock = vi
      .fn()
      .mockResolvedValueOnce({
        routes: [
          {
            path: [
              { lat: () => 12.5218, lng: () => 76.8951 },
              { lat: () => 12.5847, lng: () => 77.0439 },
            ],
            distanceMeters: 21000,
            durationMillis: 1500000,
            localizedValues: { distance: '21 km', duration: '25 mins' },
          },
        ],
      })
      .mockResolvedValueOnce({
        routes: [
          {
            path: [
              { lat: () => 12.5218, lng: () => 76.8951 },
              { lat: () => 12.56, lng: () => 76.95 },
              { lat: () => 12.5847, lng: () => 77.0439 },
            ],
            distanceMeters: 23400,
            durationMillis: 1680000,
            localizedValues: { distance: '23.4 km', duration: '28 mins' },
          },
        ],
      });

    useMapsLibraryMock.mockImplementation((lib: string) => {
      if (lib === 'routes') {
        return {
          Route: { computeRoutes: computeRoutesMock },
        };
      }
      return null;
    });

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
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
        if (url.includes('/api/routes/exposure')) {
          return new Response(
            JSON.stringify({
              routes: [
                {
                  id: 'route-0',
                  label: 'Route A',
                  distanceMeters: 21000,
                  durationSeconds: 1500,
                  avgAqi: 134,
                  peakAqi: 148,
                  avgPm25: 49.5,
                  exposureScore: 55.8,
                  exposureSavingsPercent: 0,
                  isRecommended: false,
                  reason: 'Direct highway corridor passes heavier traffic.',
                  samples: [],
                },
                {
                  id: 'route-1',
                  label: 'Route B',
                  distanceMeters: 23400,
                  durationSeconds: 1680,
                  avgAqi: 78,
                  peakAqi: 88,
                  avgPm25: 24.2,
                  exposureScore: 36.4,
                  exposureSavingsPercent: 35,
                  isRecommended: true,
                  reason: 'Estimated 35% lower pollution exposure along secondary roads.',
                  samples: [],
                },
              ],
            }),
            { status: 200 }
          );
        }
        return new Response('{}', { status: 404 });
      })
    );

    render(
      <CleanAirRoutesSection
        mapsApiKey="test-maps-key"
        currentLocation={MANDYA_LOCATION}
        onRoutesAnalyzed={onRoutesAnalyzed}
      />
    );

    // Ensure the removed Walk / Cycle / Drive / Transit selector stays absent
    expect(screen.queryByRole('button', { name: /^Walk$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Cycle$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Drive$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Transit$/i })).not.toBeInTheDocument();

    const destInput = screen.getByPlaceholderText(/Where are you heading/i);
    await user.type(destInput, 'Maddur{Enter}');

    const compareBtn = screen.getByRole('button', { name: /Compare/i });
    await waitFor(() => expect(compareBtn).toBeEnabled());

    await user.click(compareBtn);

    await waitFor(() => {
      expect(screen.getByText('Recommendation: Route B')).toBeInTheDocument();
    });

    expect(computeRoutesMock).toHaveBeenCalledTimes(2);
    expect(screen.getByText('Avg AQI 78')).toBeInTheDocument();
    expect(screen.getByText('Avg AQI 134')).toBeInTheDocument();
    expect(screen.getByText(/Cleaner Air Pick/i)).toBeInTheDocument();
    expect(onRoutesAnalyzed).toHaveBeenCalledTimes(1);
    expect(mockMapInstance.fitBounds).toHaveBeenCalled();
  });

  it('shows a clear message when Routes API returns zero routes or fails', async () => {
    const user = userEvent.setup();
    const computeRoutesMock = vi.fn().mockResolvedValueOnce({ routes: [] });

    useMapsLibraryMock.mockImplementation((lib: string) =>
      lib === 'routes' ? { Route: { computeRoutes: computeRoutesMock } } : null
    );

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        if (String(input).includes('/api/geocode/search')) {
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
        return new Response('{}', { status: 404 });
      })
    );

    render(
      <CleanAirRoutesSection
        mapsApiKey="test-maps-key"
        currentLocation={MANDYA_LOCATION}
      />
    );

    const destInput = screen.getByPlaceholderText(/Where are you heading/i);
    await user.type(destInput, 'Maddur{Enter}');

    const compareBtn = screen.getByRole('button', { name: /Compare/i });
    await waitFor(() => expect(compareBtn).toBeEnabled());
    await user.click(compareBtn);

    expect(
      await screen.findByText(/No routes were found between these locations/i)
    ).toBeInTheDocument();
  });

  it('renders interactive DemoPollutionMap when Google Maps is disabled (mapsApiKey="")', async () => {
    const user = userEvent.setup();
    const onSelectLocation = vi.fn();

    render(
      <LiveMapSection
        mapsApiKey=""
        location={MANDYA_LOCATION}
        overview={createMockOverview()}
        nearbyPoints={MOCK_NEARBY_POINTS}
        nearbyLoading={false}
        onLocateMe={vi.fn()}
        onSelectLocation={onSelectLocation}
        onRefreshNearby={vi.fn()}
      />
    );

    expect(screen.getByTestId('demo-pollution-map')).toBeInTheDocument();
    expect(screen.getByText('Demo Map View')).toBeInTheDocument();
    expect(screen.getByText('Demo Map · AQI Heatmap Overlay Active')).toBeInTheDocument();
    expect(screen.getAllByTestId('map-marker')).toHaveLength(4);

    // Zoom controls & heatmap toggle work
    await user.click(screen.getByRole('button', { name: 'Zoom in map' }));
    await user.click(screen.getByRole('button', { name: /AQI Heatmap/i }));
    expect(screen.getByText('Demo Map · Heatmap Off')).toBeInTheDocument();

    // Click marker opens InfoWindow & triggers area selection
    await user.click(
      screen.getByRole('button', {
        name: /Kaveri Parklands \(North Sector\) · AQI 44/i,
      })
    );
    expect(screen.getByTestId('map-info-window')).toHaveTextContent(
      'Kaveri Parklands (North Sector)'
    );
    await user.click(
      screen.getByRole('button', { name: 'Load Dashboard for This Area' })
    );
    expect(onSelectLocation).toHaveBeenCalledWith({
      lat: 12.5598,
      lng: 76.9001,
      name: 'Kaveri Parklands (North Sector)',
      formattedAddress: 'Kaveri Parklands (North Sector)',
    });
  });

  it('computes and renders DemoRouteMap corridors without Google Maps Routes library', async () => {
    const user = userEvent.setup();
    useMapsLibraryMock.mockReturnValue(null);

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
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
        // Simulate offline exposure backend to verify local demo corridor exposure fallback too
        if (url.includes('/api/routes/exposure')) {
          return new Response('unavailable', { status: 503 });
        }
        return new Response('{}', { status: 404 });
      })
    );

    render(
      <CleanAirRoutesSection
        mapsApiKey=""
        currentLocation={MANDYA_LOCATION}
      />
    );

    expect(screen.getByTestId('demo-route-map')).toBeInTheDocument();
    expect(screen.getByText('Demo Route Corridor Map')).toBeInTheDocument();

    const destInput = screen.getByPlaceholderText(/Where are you heading/i);
    await user.type(destInput, 'Maddur{Enter}');

    const compareBtn = screen.getByRole('button', { name: /Compare/i });
    await waitFor(() => expect(compareBtn).toBeEnabled());
    await user.click(compareBtn);

    expect(await screen.findByText('Recommendation: Route B')).toBeInTheDocument();
    expect(screen.getByText('Route A')).toBeInTheDocument();
    expect(screen.getByText('Route C')).toBeInTheDocument();
    expect(screen.getAllByText(/Cleaner Air Pick/i).length).toBeGreaterThanOrEqual(2);
  });
});

