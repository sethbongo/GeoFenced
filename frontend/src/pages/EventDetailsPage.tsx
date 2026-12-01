import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, ClipboardCheck, MapPinned, Pencil, QrCode, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { toast } from 'sonner';
import { Button, ButtonLink, ConfirmDialog, Dialog, ErrorState, EventStatusBadge, Field, Loading, PageHeader, Panel, Stat, Textarea } from '../components/ui';
import { BoundaryMap } from '../features/map/maps';
import { api, ApiError, errorMessage } from '../services/api';
import type { AttendanceSummary, EventItem, EventStatus, Geofence } from '../types/api';
import { fmtArea, fmtDateTime, fmtNumber, fmtPercent, fmtTime } from '../utils/format';

type Action = { target: EventStatus; label: string; tone: 'primary' | 'danger'; message: string };

function actionsFor(e: EventItem): Action[] {
  switch (e.status) {
    case 'DRAFT':
      return [
        { target: 'PUBLISHED', label: 'Publish', tone: 'primary', message: 'Attendees will see this event in the mobile app. Check the venue boundary first.' },
        { target: 'CANCELLED', label: 'Cancel event', tone: 'danger', message: 'Cancelled events cannot accept attendance or be reopened.' },
      ];
    case 'PUBLISHED':
      return [
        { target: 'ACTIVE', label: 'Start now', tone: 'primary', message: 'Mark the event as active before its scheduled start.' },
        { target: 'DRAFT', label: 'Unpublish', tone: 'primary', message: 'The event will be hidden from attendees until you publish it again.' },
        { target: 'CANCELLED', label: 'Cancel event', tone: 'danger', message: 'Cancelled events cannot accept attendance or be reopened. Active QR codes are revoked.' },
      ];
    case 'ACTIVE':
      return [
        { target: 'COMPLETED', label: 'Mark completed', tone: 'primary', message: 'Attendance closes and active QR codes are revoked.' },
        { target: 'CANCELLED', label: 'Cancel event', tone: 'danger', message: 'Cancelled events cannot accept attendance. Existing attendance records are kept.' },
      ];
    default:
      return [];
  }
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[150px_1fr] gap-3 py-2.5 text-sm">
      <dt className="text-muted">{label}</dt>
      <dd className="text-ink">{children}</dd>
    </div>
  );
}

export default function EventDetailsPage() {
  const { id } = useParams<{ id: string }>();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [pending, setPending] = useState<Action | null>(null);
  const [reason, setReason] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);

  const event = useQuery({ queryKey: ['event', id], queryFn: () => api.get<{ data: EventItem }>(`/events/${id}`).then((r) => r.data), refetchInterval: 30_000 });
  const geofence = useQuery({
    queryKey: ['geofence', id],
    queryFn: () => api.get<{ data: Geofence }>(`/events/${id}/geofence`).then((r) => r.data).catch((e) => (e instanceof ApiError && e.status === 404 ? null : Promise.reject(e))),
  });
  const summary = useQuery({
    queryKey: ['reports', 'summary', { eventId: id }],
    queryFn: () => api.get<{ data: AttendanceSummary }>('/reports/attendance-summary', { eventId: id }).then((r) => r.data),
    refetchInterval: 15_000,
  });

  const changeStatus = useMutation({
    mutationFn: ({ target, reason }: { target: EventStatus; reason?: string }) => api.patch<{ data: EventItem }>(`/events/${id}/status`, { status: target, reason: reason || undefined }),
    onSuccess: (res) => {
      qc.setQueryData(['event', id], res.data);
      qc.invalidateQueries({ queryKey: ['events'] });
      toast.success(`Event is now ${res.data.status.toLowerCase()}`);
      setPending(null);
      setReason('');
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  const remove = useMutation({
    mutationFn: () => api.delete(`/events/${id}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['events'] });
      toast.success('Event deleted');
      navigate('/events');
    },
    onError: (err) => {
      toast.error(errorMessage(err));
      setConfirmDelete(false);
    },
  });

  if (event.isLoading) return <Loading />;
  if (event.isError) return <ErrorState message={errorMessage(event.error)} onRetry={() => event.refetch()} />;
  const e = event.data!;
  const t = summary.data?.totals;
  const locked = e.status === 'COMPLETED' || e.status === 'CANCELLED';

  return (
    <>
      <PageHeader
        back={
          <Link to="/events" className="mb-2 inline-flex items-center gap-1 text-sm text-campus hover:underline">
            <ArrowLeft className="size-4" aria-hidden /> Back to events
          </Link>
        }
        title={e.title}
        description={
          <span className="inline-flex flex-wrap items-center gap-2">
            <EventStatusBadge status={e.status} />
            <span>
              {e.category}, organized by {e.organizer.fullName}
            </span>
          </span>
        }
        actions={
          <>
            {e.acceptingAttendance && e.hasGeofence && (
              <ButtonLink to={`/events/${e.id}/live-qr`} icon={<QrCode className="size-4" />}>
                Show live QR
              </ButtonLink>
            )}
            {!locked && (
              <ButtonLink to={`/events/${e.id}/edit`} variant="secondary" icon={<Pencil className="size-4" />}>
                Edit
              </ButtonLink>
            )}
          </>
        }
      />

      {!e.hasGeofence && !locked && (
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-panel)] border border-warn/30 bg-warn-tint px-4 py-3 text-sm text-warn">
          <span>This event has no venue boundary yet. Draw one before publishing, because check-ins are verified against it.</span>
          <ButtonLink to={`/events/${e.id}/geofence`} size="sm" variant="secondary" icon={<MapPinned className="size-4" />}>
            Draw boundary
          </ButtonLink>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Checked in" value={fmtNumber(t?.acceptedAttendance)} note={e.expectedAttendees ? `${fmtPercent(t?.attendancePercentage)} of ${fmtNumber(e.expectedAttendees)} expected` : 'No expected count set'} />
        <Stat label="GPS verified" value={fmtNumber(t?.gpsVerified)} tone="ok" />
        <Stat label="Manual overrides" value={fmtNumber(t?.manualOverride)} tone="manual" />
        <Stat label="Rejected attempts" value={fmtNumber(t?.rejectedAttempts)} tone="bad" note={`${fmtNumber(t?.duplicateAttempts)} duplicates`} />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_1fr]">
        <Panel title="Details">
          <dl className="divide-y divide-rule">
            <Row label="Starts">{fmtDateTime(e.startTime)}</Row>
            <Row label="Ends">{fmtDateTime(e.endTime)}</Row>
            <Row label="Attendance window">
              {fmtDateTime(e.attendanceStart)} to {fmtTime(e.attendanceEnd)}
              {e.acceptingAttendance ? <span className="ml-2 text-ok">(open now)</span> : null}
            </Row>
            <Row label="Venue">
              {e.venueName}
              <div className="text-muted">{e.venueAddress}</div>
            </Row>
            <Row label="QR validity">{e.qrTtlSeconds} seconds</Row>
            <Row label="Description">
              <p className="whitespace-pre-line">{e.description}</p>
            </Row>
            {e.posterUrl && (
              <Row label="Poster">
                <a href={e.posterUrl} target="_blank" rel="noreferrer noopener" className="text-campus hover:underline">
                  Open poster
                </a>
              </Row>
            )}
          </dl>
        </Panel>

        <Panel
          title="Venue boundary"
          actions={
            !locked && (
              <ButtonLink to={`/events/${e.id}/geofence`} size="sm" variant="secondary" icon={<MapPinned className="size-4" />}>
                {e.hasGeofence ? 'Edit boundary' : 'Draw boundary'}
              </ButtonLink>
            )
          }
        >
          {geofence.isLoading ? (
            <Loading />
          ) : geofence.data ? (
            <>
              <BoundaryMap polygon={geofence.data.boundary} label={`Venue boundary of ${e.venueName}`} />
              <p className="mt-3 text-sm text-muted">
                {geofence.data.boundary.coordinates[0].length - 1} points, {fmtArea(geofence.data.areaSquareMeters)}. GPS readings less accurate than{' '}
                {geofence.data.gpsAccuracyLimit} m are rejected.
              </p>
            </>
          ) : (
            <p className="text-sm text-muted">No boundary configured.</p>
          )}
        </Panel>
      </div>

      <Panel title="Manage" className="mt-6">
        <div className="flex flex-wrap gap-2">
          <ButtonLink to={`/attendance?eventId=${e.id}`} variant="secondary" icon={<ClipboardCheck className="size-4" />}>
            View attendance
          </ButtonLink>
          {actionsFor(e).map((a) => (
            <Button key={a.target} variant={a.tone === 'danger' ? 'danger' : 'secondary'} onClick={() => setPending(a)}>
              {a.label}
            </Button>
          ))}
          {(e.status === 'DRAFT' || e.status === 'CANCELLED') && e.attendanceCount === 0 && (
            <Button variant="ghost" icon={<Trash2 className="size-4" />} onClick={() => setConfirmDelete(true)}>
              Delete event
            </Button>
          )}
        </div>
        {locked && <p className="mt-3 text-sm text-muted">This event is {e.status.toLowerCase()}. Its attendance records are kept for reporting.</p>}
      </Panel>

      <Dialog
        open={!!pending}
        onClose={() => setPending(null)}
        title={pending ? `${pending.label}?` : ''}
        footer={
          <>
            <Button variant="secondary" onClick={() => setPending(null)}>
              Keep as is
            </Button>
            <Button
              variant={pending?.tone === 'danger' ? 'danger' : 'primary'}
              loading={changeStatus.isPending}
              disabled={pending?.target === 'CANCELLED' && reason.trim().length < 3}
              onClick={() => pending && changeStatus.mutate({ target: pending.target, reason })}
            >
              {pending?.label}
            </Button>
          </>
        }
      >
        <p className="text-ink-soft">{pending?.message}</p>
        {pending?.target === 'PUBLISHED' && geofence.data && (
          <div className="mt-4">
            <BoundaryMap polygon={geofence.data.boundary} height={200} label="Boundary preview before publishing" />
          </div>
        )}
        {pending?.target === 'CANCELLED' && (
          <div className="mt-4">
            <Field label="Reason for cancelling" htmlFor="cancel-reason" required>
              <Textarea id="cancel-reason" value={reason} onChange={(ev) => setReason(ev.target.value)} className="min-h-20" />
            </Field>
          </div>
        )}
      </Dialog>

      <ConfirmDialog
        open={confirmDelete}
        title="Delete this event?"
        message="The event will be removed from lists. Events with attendance records cannot be deleted."
        confirmLabel="Delete event"
        tone="danger"
        loading={remove.isPending}
        onConfirm={() => remove.mutate()}
        onClose={() => setConfirmDelete(false)}
      />
    </>
  );
}
