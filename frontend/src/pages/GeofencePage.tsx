import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Crosshair, Search } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { toast } from 'sonner';
import { Button, ConfirmDialog, ErrorState, Field, Input, Loading, PageHeader, Panel } from '../components/ui';
import { GeofenceEditor } from '../features/map/maps';
import { api, ApiError, errorMessage } from '../services/api';
import type { EventItem, GeoJsonPolygon, Geofence } from '../types/api';
import { distinctPointCount } from '../utils/geo';

interface Place {
  display_name: string;
  lat: string;
  lon: string;
}

export default function GeofencePage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [polygon, setPolygon] = useState<GeoJsonPolygon | null>(null);
  const [initialised, setInitialised] = useState(false);
  const [accuracy, setAccuracy] = useState(30);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Place[]>([]);
  const [searching, setSearching] = useState(false);
  const [flyTo, setFlyTo] = useState<{ lat: number; lng: number; zoom?: number } | null>(null);
  const [serverErrors, setServerErrors] = useState<string[]>([]);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const lastSearch = useRef(0);

  const event = useQuery({ queryKey: ['event', id], queryFn: () => api.get<{ data: EventItem }>(`/events/${id}`).then((r) => r.data) });
  const geofence = useQuery({
    queryKey: ['geofence', id],
    queryFn: () => api.get<{ data: Geofence }>(`/events/${id}/geofence`).then((r) => r.data).catch((e) => (e instanceof ApiError && e.status === 404 ? null : Promise.reject(e))),
  });

  useEffect(() => {
    if (geofence.isSuccess && !initialised) {
      if (geofence.data) {
        setPolygon(geofence.data.boundary);
        setAccuracy(geofence.data.gpsAccuracyLimit);
      }
      setInitialised(true);
    }
  }, [geofence.isSuccess, geofence.data, initialised]);

  const save = useMutation({
    mutationFn: () => api.put<{ data: Geofence }>(`/events/${id}/geofence`, { boundary: polygon, gpsAccuracyLimit: accuracy }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['geofence', id] });
      qc.invalidateQueries({ queryKey: ['event', id] });
      qc.invalidateQueries({ queryKey: ['events'] });
      toast.success('Venue boundary saved');
      navigate(`/events/${id}`);
    },
    onError: (err) => {
      setServerErrors(err instanceof ApiError ? [err.message, ...err.details.map((d) => d.message)] : [errorMessage(err)]);
    },
  });

  const remove = useMutation({
    mutationFn: () => api.delete(`/events/${id}/geofence`),
    onSuccess: () => {
      setPolygon(null);
      setConfirmRemove(false);
      qc.invalidateQueries({ queryKey: ['geofence', id] });
      qc.invalidateQueries({ queryKey: ['event', id] });
      toast.success('Venue boundary removed');
    },
    onError: (err) => {
      setConfirmRemove(false);
      toast.error(errorMessage(err));
    },
  });

  // Nominatim usage policy: at most one request per second, only on explicit search.
  const search = async (e: FormEvent) => {
    e.preventDefault();
    const q = query.trim();
    if (q.length < 3 || Date.now() - lastSearch.current < 1100) return;
    lastSearch.current = Date.now();
    setSearching(true);
    try {
      const res = await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=5&countrycodes=ph&q=${encodeURIComponent(q)}`, { headers: { Accept: 'application/json' } });
      const places = (await res.json()) as Place[];
      setResults(places);
      if (!places.length) toast.info('No places found. Try a different name, or pan the map manually.');
    } catch {
      toast.error('Place search is unavailable. Pan and zoom the map manually.');
    } finally {
      setSearching(false);
    }
  };

  const useMyLocation = () => {
    if (!navigator.geolocation) return toast.error('This browser cannot share its location.');
    navigator.geolocation.getCurrentPosition(
      (pos) => setFlyTo({ lat: pos.coords.latitude, lng: pos.coords.longitude, zoom: 18 }),
      () => toast.error('Location permission was denied.'),
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };

  if (event.isLoading || geofence.isLoading || !initialised) return <Loading />;
  if (event.isError) return <ErrorState message={errorMessage(event.error)} />;
  if (geofence.isError) return <ErrorState message={errorMessage(geofence.error)} onRetry={() => geofence.refetch()} />;
  const e = event.data!;
  const points = polygon ? distinctPointCount(polygon) : 0;
  const clientError = polygon && points < 3 ? 'The boundary needs at least three distinct points.' : null;

  return (
    <>
      <PageHeader
        back={
          <Link to={`/events/${id}`} className="mb-2 inline-flex items-center gap-1 text-sm text-campus hover:underline">
            <ArrowLeft className="size-4" aria-hidden /> Back to event
          </Link>
        }
        title="Venue boundary"
        description={`Draw the area attendees must be inside to check in to “${e.title}”. Use the polygon or rectangle tool on the map, then drag the corners to adjust.`}
      />
      <div className="grid gap-6 xl:grid-cols-[1fr_320px]">
        <div className="flex flex-col gap-3">
          <form onSubmit={search} className="flex flex-col gap-2 sm:flex-row" role="search">
            <label htmlFor="place-search" className="sr-only">
              Search for a place
            </label>
            <Input id="place-search" placeholder={`Search a place, e.g. ${e.venueName}`} value={query} onChange={(ev) => setQuery(ev.target.value)} />
            <div className="flex gap-2">
              <Button type="submit" variant="secondary" loading={searching} icon={<Search className="size-4" />}>
                Search
              </Button>
              <Button variant="secondary" onClick={useMyLocation} icon={<Crosshair className="size-4" />}>
                My location
              </Button>
            </div>
          </form>
          {results.length > 0 && (
            <ul className="rounded-[var(--radius-panel)] border border-rule bg-white text-sm" aria-label="Search results">
              {results.map((r) => (
                <li key={`${r.lat},${r.lon}`}>
                  <button
                    type="button"
                    className="w-full px-3 py-2 text-left hover:bg-campus-tint"
                    onClick={() => {
                      setFlyTo({ lat: Number(r.lat), lng: Number(r.lon), zoom: 18 });
                      setResults([]);
                    }}
                  >
                    {r.display_name}
                  </button>
                </li>
              ))}
            </ul>
          )}
          <GeofenceEditor value={polygon} onChange={(p) => { setPolygon(p); setServerErrors([]); }} flyTo={flyTo} />
          <p className="text-xs text-muted">Place search by Nominatim. Map data © OpenStreetMap contributors.</p>
        </div>

        <div className="flex flex-col gap-6">
          <Panel title="Boundary">
            {polygon ? (
              <p className="text-sm text-ink">{points} corner points drawn.</p>
            ) : (
              <p className="text-sm text-muted">Nothing drawn yet. Choose the pentagon (polygon) or square (rectangle) tool at the top left of the map.</p>
            )}
            {(clientError || serverErrors.length > 0) && (
              <div className="mt-3 rounded-[var(--radius-control)] border border-bad/30 bg-bad-tint px-3 py-2 text-sm text-bad" role="alert">
                {clientError ?? serverErrors.map((m) => <p key={m}>{m}</p>)}
              </div>
            )}
            <div className="mt-5">
              <Field label="GPS accuracy limit (meters)" htmlFor="accuracy" hint="Check-ins with a less precise GPS reading are rejected. 30 m is a good starting point; test at the venue.">
                <Input id="accuracy" type="number" min={5} max={200} value={accuracy} onChange={(ev) => setAccuracy(Number(ev.target.value))} />
              </Field>
            </div>
          </Panel>
          <div className="flex flex-col gap-2">
            <Button onClick={() => save.mutate()} loading={save.isPending} disabled={!polygon || !!clientError || accuracy < 5 || accuracy > 200}>
              Save boundary
            </Button>
            {geofence.data && e.status === 'DRAFT' && (
              <Button variant="ghost" onClick={() => setConfirmRemove(true)}>
                Remove saved boundary
              </Button>
            )}
          </div>
        </div>
      </div>
      <ConfirmDialog
        open={confirmRemove}
        title="Remove the saved boundary?"
        message="The event cannot be published until a new boundary is saved."
        confirmLabel="Remove boundary"
        tone="danger"
        loading={remove.isPending}
        onConfirm={() => remove.mutate()}
        onClose={() => setConfirmRemove(false)}
      />
    </>
  );
}
