import React, { useEffect, useRef, useState } from 'react';
import { useMapsLibrary } from '@vis.gl/react-google-maps';
import { MapPin, Search, X, Loader2 } from 'lucide-react';

export interface SelectedLocationPayload {
  lat: number;
  lng: number;
  name: string;
  formattedAddress: string;
}

interface LocationSearchBoxProps {
  placeholder?: string;
  initialValue?: string;
  onSelectLocation: (loc: SelectedLocationPayload) => void;
  className?: string;
}

interface FallbackSuggestion {
  id: string;
  name: string;
  formattedAddress: string;
  lat: number;
  lng: number;
}

export const LocationSearchBox: React.FC<LocationSearchBoxProps> = ({
  placeholder = 'Search city, neighborhood, street, or landmark...',
  initialValue = '',
  onSelectLocation,
  className = '',
}) => {
  const placesLib = useMapsLibrary('places');
  const [query, setQuery] = useState(initialValue);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [gmpSuggestions, setGmpSuggestions] = useState<
    google.maps.places.AutocompleteSuggestion[]
  >([]);
  const [fallbackResults, setFallbackResults] = useState<FallbackSuggestion[]>([]);

  const sessionTokenRef = useRef<google.maps.places.AutocompleteSessionToken | null>(
    null
  );
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setQuery(initialValue);
  }, [initialValue]);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setGmpSuggestions([]);
      setFallbackResults([]);
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        if (placesLib?.AutocompleteSuggestion && placesLib?.AutocompleteSessionToken) {
          if (!sessionTokenRef.current) {
            sessionTokenRef.current = new placesLib.AutocompleteSessionToken();
          }
          const res = await placesLib.AutocompleteSuggestion.fetchAutocompleteSuggestions({
            input: trimmed,
            sessionToken: sessionTokenRef.current,
          });
          if (controller.signal.aborted) return;
          if (res?.suggestions?.length) {
            setGmpSuggestions(res.suggestions);
            setFallbackResults([]);
            setOpen(true);
            setLoading(false);
            return;
          }
        }
      } catch (err: unknown) {
        const msg = String(err);
        if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('OVER_QUERY_LIMIT')) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
      }

      // Server geocoding fallback (Google Places Text Search / Open-Meteo Geocoding)
      try {
        const resp = await fetch(`/api/geocode/search?q=${encodeURIComponent(trimmed)}`, {
          signal: controller.signal,
        });
        if (resp.status === 429) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        const data = await resp.json();
        if (controller.signal.aborted) return;
        if (data?.quotaExceeded) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        setFallbackResults(Array.isArray(data?.results) ? data.results : []);
        setGmpSuggestions([]);
        setOpen(true);
      } catch {
        if (!controller.signal.aborted) {
          setFallbackResults([]);
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }, 260);

    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [query, placesLib]);

  const handleSelectGmp = async (
    suggestion: google.maps.places.AutocompleteSuggestion
  ) => {
    if (!suggestion.placePrediction) return;
    const fallbackLabel =
      suggestion.placePrediction.mainText?.text ||
      suggestion.placePrediction.text?.text ||
      '';
    const fullText = suggestion.placePrediction.text?.text || fallbackLabel;

    setLoading(true);
    try {
      const place = suggestion.placePrediction.toPlace();
      await place.fetchFields({
        fields: ['displayName', 'formattedAddress', 'location'],
      });
      const loc = place.location;
      if (loc) {
        const rawDisplay = place.displayName as unknown;
        const displayStr =
          typeof rawDisplay === 'string'
            ? rawDisplay
            : (rawDisplay as { text?: string } | null)?.text;
        const name = displayStr || fallbackLabel || fullText;
        const formattedAddress = place.formattedAddress || fullText;
        setQuery(name);
        setOpen(false);
        sessionTokenRef.current = null;
        setGmpSuggestions([]);
        onSelectLocation({
          lat: loc.lat(),
          lng: loc.lng(),
          name,
          formattedAddress,
        });
        return;
      }
    } catch (err: unknown) {
      const msg = String(err);
      if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('OVER_QUERY_LIMIT')) {
        window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
      }
    }

    // Fallback: resolve selected suggestion text via backend geocoder
    if (fullText) {
      try {
        const resp = await fetch(`/api/geocode/search?q=${encodeURIComponent(fullText)}`);
        const data = await resp.json();
        const first = data?.results?.[0];
        if (first) {
          setQuery(first.name || fallbackLabel);
          setOpen(false);
          sessionTokenRef.current = null;
          setGmpSuggestions([]);
          onSelectLocation({
            lat: first.lat,
            lng: first.lng,
            name: first.name || fallbackLabel,
            formattedAddress: first.formattedAddress || fullText,
          });
        }
      } catch {
        // Keep current state cleanly
      }
    }
    setLoading(false);
  };

  const handleSelectFallback = (item: FallbackSuggestion) => {
    setQuery(item.name);
    setOpen(false);
    setFallbackResults([]);
    onSelectLocation({
      lat: item.lat,
      lng: item.lng,
      name: item.name,
      formattedAddress: item.formattedAddress,
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (gmpSuggestions.length > 0) {
      await handleSelectGmp(gmpSuggestions[0]);
      return;
    }
    if (fallbackResults.length > 0) {
      handleSelectFallback(fallbackResults[0]);
      return;
    }
    const trimmed = query.trim();
    if (trimmed.length < 2) return;
    setLoading(true);
    try {
      const resp = await fetch(`/api/geocode/search?q=${encodeURIComponent(trimmed)}`);
      const data = await resp.json();
      const first = data?.results?.[0];
      if (first) {
        handleSelectFallback(first);
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      <form onSubmit={handleSubmit} className="relative flex items-center">
        <Search className="w-4 h-4 text-slate-400 absolute left-3.5 pointer-events-none" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onFocus={() => {
            if (gmpSuggestions.length > 0 || fallbackResults.length > 0) setOpen(true);
          }}
          placeholder={placeholder}
          aria-label={placeholder}
          className="w-full h-10 pl-10 pr-9 text-sm bg-white border border-slate-200 rounded-xl text-[#0B1F3A] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-cyan-500/30 focus:border-cyan-600 transition-colors"
        />
        {loading ? (
          <Loader2 className="w-4 h-4 text-cyan-600 animate-spin absolute right-3" />
        ) : (
          query && (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setGmpSuggestions([]);
                setFallbackResults([]);
                setOpen(false);
              }}
              aria-label="Clear search"
              className="absolute right-2.5 p-1 text-slate-400 hover:text-slate-700 rounded-md"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )
        )}
      </form>

      {open && (gmpSuggestions.length > 0 || fallbackResults.length > 0) && (
        <ul
          role="listbox"
          className="absolute left-0 right-0 mt-1.5 bg-white border border-slate-200 rounded-xl shadow-lg z-40 max-h-72 overflow-y-auto divide-y divide-slate-100"
        >
          {gmpSuggestions.map((s, idx) => (
            <li key={s.placePrediction?.placeId || idx}>
              <button
                type="button"
                onClick={() => void handleSelectGmp(s)}
                className="w-full px-3.5 py-2.5 text-left hover:bg-sky-50/70 flex items-start gap-2.5 transition-colors"
              >
                <MapPin className="w-4 h-4 text-cyan-600 shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <div className="text-sm font-medium text-[#0B1F3A] truncate">
                    {s.placePrediction?.mainText?.text || s.placePrediction?.text.text}
                  </div>
                  {s.placePrediction?.secondaryText?.text && (
                    <div className="text-xs text-slate-500 truncate">
                      {s.placePrediction.secondaryText.text}
                    </div>
                  )}
                </div>
              </button>
            </li>
          ))}

          {fallbackResults.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                onClick={() => handleSelectFallback(item)}
                className="w-full px-3.5 py-2.5 text-left hover:bg-sky-50/70 flex items-start gap-2.5 transition-colors"
              >
                <MapPin className="w-4 h-4 text-cyan-600 shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <div className="text-sm font-medium text-[#0B1F3A] truncate">
                    {item.name}
                  </div>
                  <div className="text-xs text-slate-500 truncate">
                    {item.formattedAddress}
                  </div>
                </div>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};
