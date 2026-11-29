import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { AqiGauge } from './AqiGauge';
import { DashboardSection } from './DashboardSection';
import { createMockOverview, MANDYA_LOCATION } from '../test/fixtures';

describe('AqiGauge and DashboardSection', () => {
  it('renders AqiGauge with correct AQI tier label, primary pollutant, and loading state', () => {
    const { rerender } = render(<AqiGauge aqi={42} dominantPollutant="pm25" />);
    expect(screen.getByText('42')).toBeInTheDocument();
    expect(screen.getByText('Good')).toBeInTheDocument();
    expect(screen.getByText('pm25')).toBeInTheDocument();

    rerender(<AqiGauge aqi={415} dominantPollutant="pm10" loading />);
    expect(screen.getByText('—')).toBeInTheDocument();
    expect(screen.getByText('Severe')).toBeInTheDocument();
  });

  it('displays live AQI, pollutants, weather, 24h prediction summary, and triggers AI & route actions', async () => {
    const user = userEvent.setup();
    const onNavigate = vi.fn();
    const onAskAssistant = vi.fn();

    render(
      <DashboardSection
        location={MANDYA_LOCATION}
        overview={createMockOverview()}
        loading={false}
        error={null}
        locationSharingEnabled={true}
        onToggleLocationSharing={vi.fn()}
        onLocateMe={vi.fn()}
        onSelectLocation={vi.fn()}
        alertThreshold={100}
        onChangeAlertThreshold={vi.fn()}
        notificationPermission="default"
        onRequestNotifications={vi.fn()}
        onNavigate={onNavigate}
        onAskAssistant={onAskAssistant}
      />
    );

    expect(screen.getByRole('heading', { name: 'Ashok Nagar, Mandya' })).toBeInTheDocument();
    expect(screen.getByText('112')).toBeInTheDocument();
    expect(screen.getAllByText('41').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('113.1').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('24.5')).toBeInTheDocument();
    expect(screen.getByText('68')).toBeInTheDocument();
    expect(screen.getByText('9 PM – 11 PM (est. AQI ~82)')).toBeInTheDocument();
    expect(screen.getByText(/Forecast Estimates \(Not Measured Data\)/i)).toBeInTheDocument();

    // Smart alert should be active because 112 > 100 threshold
    expect(screen.getByRole('alert')).toHaveTextContent('Smart Pollution Alert · AQI 112');

    await user.click(screen.getByRole('button', { name: /Ask AI Precautions/i }));
    expect(onAskAssistant).toHaveBeenCalledWith('What precautions should I follow right now?');

    await user.click(screen.getByRole('button', { name: /Ask AI About Today/i }));
    expect(onAskAssistant).toHaveBeenCalledWith('Is it safe to go outside today?');

    await user.click(screen.getByRole('button', { name: /Find Cleaner Route/i }));
    expect(onNavigate).toHaveBeenCalledWith('routes');
  });

  it('updates Personal Pollution Exposure score dynamically when activity and traffic change', async () => {
    const user = userEvent.setup();
    const onChangeAlertThreshold = vi.fn();

    render(
      <DashboardSection
        location={MANDYA_LOCATION}
        overview={createMockOverview()}
        loading={false}
        error={null}
        locationSharingEnabled={true}
        onToggleLocationSharing={vi.fn()}
        onLocateMe={vi.fn()}
        onSelectLocation={vi.fn()}
        alertThreshold={200}
        onChangeAlertThreshold={onChangeAlertThreshold}
        notificationPermission="granted"
        onRequestNotifications={vi.fn()}
        onNavigate={vi.fn()}
        onAskAssistant={vi.fn()}
      />
    );

    // Threshold 200 > AQI 112 -> no alert banner
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();

    // Baseline walking 60 min -> ~31 µg
    expect(screen.getByText(/~31 µg est\. PM2\.5 intake/i)).toBeInTheDocument();

    // Switch to Jogging & check heavy traffic
    await user.click(screen.getByRole('button', { name: 'Jogging' }));
    await user.click(screen.getByLabelText(/Near heavy traffic/i));

    expect(screen.getByText(/~71 µg est\. PM2\.5 intake/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '> 150' }));
    expect(onChangeAlertThreshold).toHaveBeenCalledWith(150);
  });
});
