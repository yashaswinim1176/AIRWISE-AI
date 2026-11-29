import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AssistantSection } from './AssistantSection';
import { LocationSearchBox } from './LocationSearchBox';
import { MANDYA_LOCATION } from '../test/fixtures';

const useMapsLibraryMock = vi.fn();

vi.mock('@vis.gl/react-google-maps', () => ({
  useMapsLibrary: (...args: unknown[]) => useMapsLibraryMock(...args),
}));

describe('AssistantSection and LocationSearchBox', () => {
  beforeEach(() => {
    useMapsLibraryMock.mockReturnValue(null);
  });

  it('displays live location context, sends suggested & custom questions, and clears chat', async () => {
    const user = userEvent.setup();
    const onSendMessage = vi.fn();
    const onClearChat = vi.fn();

    render(
      <AssistantSection
        location={MANDYA_LOCATION}
        currentAqi={112}
        messages={[
          {
            id: '1',
            role: 'assistant',
            content: 'Hello! Ask me about local air quality.',
            timestamp: '3:00 PM',
            provider: 'rule-based-fallback',
          },
        ]}
        isSending={false}
        onSendMessage={onSendMessage}
        onClearChat={onClearChat}
      />
    );

    expect(screen.getByText('Ashok Nagar, Mandya')).toBeInTheDocument();
    expect(screen.getByText('Live context: AQI 112')).toBeInTheDocument();
    expect(screen.getByText(/Offline rule-based guidance/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Can I go jogging now?' }));
    expect(onSendMessage).toHaveBeenCalledWith('Can I go jogging now?');

    const input = screen.getByLabelText('Ask AIRWISE AI Assistant');
    await user.type(input, 'Should kids play outside?');
    await user.click(screen.getByRole('button', { name: /Send/i }));
    expect(onSendMessage).toHaveBeenCalledWith('Should kids play outside?');

    await user.click(screen.getByRole('button', { name: /Clear Chat/i }));
    expect(onClearChat).toHaveBeenCalled();
  });

  it('searches via Google Places AutocompleteSuggestion and falls back to /api/geocode/search on fetchFields failure', async () => {
    const user = userEvent.setup();
    const onSelectLocation = vi.fn();

    const fetchFieldsMock = vi.fn().mockRejectedValueOnce(new Error('Places API detail unavailable'));
    useMapsLibraryMock.mockReturnValue({
      AutocompleteSessionToken: class {},
      AutocompleteSuggestion: {
        fetchAutocompleteSuggestions: vi.fn().mockResolvedValue({
          suggestions: [
            {
              placePrediction: {
                placeId: 'p-maddur',
                text: { text: 'Maddur, Karnataka, India' },
                mainText: { text: 'Maddur' },
                secondaryText: { text: 'Karnataka, India' },
                toPlace: () => ({
                  fetchFields: fetchFieldsMock,
                }),
              },
            },
          ],
        }),
      },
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
        return new Response('{}', { status: 404 });
      })
    );

    render(<LocationSearchBox onSelectLocation={onSelectLocation} />);

    const input = screen.getByRole('textbox');
    await user.type(input, 'Maddur');

    const suggestionBtn = await screen.findByText('Maddur');
    await user.click(suggestionBtn);

    await waitFor(() => {
      expect(fetchFieldsMock).toHaveBeenCalled();
      expect(onSelectLocation).toHaveBeenCalledWith({
        lat: 12.5847,
        lng: 77.0439,
        name: 'Maddur',
        formattedAddress: 'Maddur, Karnataka, India',
      });
    });
  });
});
