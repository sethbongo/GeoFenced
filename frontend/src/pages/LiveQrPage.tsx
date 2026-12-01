import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Ban, Maximize2 } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { toast } from 'sonner';
import { Badge, Button, ConfirmDialog, EmptyState, ErrorState, Loading, Panel } from '../components/ui';
import { api, errorMessage } from '../services/api';
import type { AttendanceRecord, EventItem, Paged, QrIssued } from '../types/api';
import { fmtNumber, fmtTime, fmtTimeSec } from '../utils/format';
import { secondsLeft } from '../utils/geo';

const PREFETCH_SECONDS = 2;

export default function LiveQrPage() {
  const { id } = useParams<{ id: string }>();
  const qc = useQueryClient();
  const [qr, setQr] = useState<QrIssued | null>(null);
  const [offset, setOffset] = useState(0);
  const [remaining, setRemaining] = useState(0);
  const [stopped, setStopped] = useState<string | null>(null);
  const [confirmRevoke, setConfirmRevoke] = useState(false);
  const fetching = useRef(false);
  const stageRef = useRef<HTMLDivElement>(null);

  const event = useQuery({ queryKey: ['event', id], queryFn: () => api.get<{ data: EventItem }>(`/events/${id}`).then((r) => r.data), refetchInterval: 20_000 });
  const recent = useQuery({
    queryKey: ['attendance', 'live', id],
    queryFn: () => api.get<Paged<AttendanceRecord>>('/attendance', { eventId: id, pageSize: 8, sortBy: 'checkInTime', sortOrder: 'desc' }),
    refetchInterval: 4_000,
  });

  const issue = useCallback(async () => {
    if (fetching.current) return;
    fetching.current = true;
    try {
      const res = await api.post<{ data: QrIssued }>(`/events/${id}/qr-tokens`);
      // Countdown follows the server clock, not the browser clock.
      setOffset(new Date(res.data.serverTime).getTime() - Date.now());
      setQr(res.data);
      setStopped(null);
    } catch (err) {
      setQr(null);
      setStopped(errorMessage(err));
    } finally {
      fetching.current = false;
    }
  }, [id]);

  useEffect(() => {
    void issue();
  }, [issue]);

  useEffect(() => {
    if (!qr) return;
    const tick = () => {
      const left = secondsLeft(qr.expiresAt, offset);
      setRemaining(left);
      if (left <= PREFETCH_SECONDS && !stopped) void issue();
    };
    tick();
    const t = setInterval(tick, 250);
    return () => clearInterval(t);
  }, [qr, offset, issue, stopped]);

  const revoke = useMutation({
    mutationFn: () => api.post<{ data: { revoked: number } }>(`/events/${id}/qr-tokens/revoke`),
    onSuccess: (res) => {
      toast.success(`Revoked ${res.data.revoked} QR code(s). A new code is shown now.`);
      setConfirmRevoke(false);
      void issue();
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  const fullscreen = () => stageRef.current?.requestFullscreen?.().catch(() => undefined);

  if (event.isLoading) return <Loading />;
  if (event.isError) return <ErrorState message={errorMessage(event.error)} />;
  const e = event.data!;
  const ttl = qr?.ttlSeconds ?? e.qrTtlSeconds;
  const pct = qr ? Math.max(0, Math.min(1, remaining / ttl)) : 0;

  return (
    <>
      <Link to={`/events/${id}`} className="mb-3 inline-flex items-center gap-1 text-sm text-campus hover:underline">
        <ArrowLeft className="size-4" aria-hidden /> Back to event
      </Link>
      <div className="grid gap-6 xl:grid-cols-[1fr_360px]">
        <div ref={stageRef} className="flex flex-col items-center rounded-[var(--radius-panel)] border border-rule bg-white px-6 py-8 text-center [&:fullscreen]:justify-center">
          <h1 className="text-2xl font-semibold text-ink sm:text-3xl">{e.title}</h1>
          <p className="mt-1 text-muted">
            {e.venueName}. Open the GeoAttend app, choose this event and scan the code.
          </p>

          {qr ? (
            <>
              <div className="perimeter mt-8 p-6">
                <div className="bg-white p-3" aria-live="off">
                  <QRCodeSVG value={qr.qrData} size={320} level="M" marginSize={2} title="Attendance QR code" className="h-auto w-[min(320px,70vw)]" />
                </div>
              </div>
              <div className="mt-6 w-full max-w-sm">
                <div className="flex items-baseline justify-between text-sm">
                  <span className="text-muted">New code in</span>
                  <span className="text-2xl font-semibold tabular-nums text-ink" aria-live="polite" aria-atomic="true">
                    {remaining}s
                  </span>
                </div>
                <div className="mt-2 h-2 overflow-hidden rounded-full bg-paper" role="progressbar" aria-label="Time left on this QR code" aria-valuemin={0} aria-valuemax={ttl} aria-valuenow={remaining}>
                  <div className="h-full rounded-full bg-campus transition-[width] duration-200 ease-linear" style={{ width: `${pct * 100}%` }} />
                </div>
                <p className="mt-3 text-xs text-muted">
                  Expires {fmtTimeSec(qr.expiresAt)}. Screenshots stop working after expiry. Attendance closes {fmtTime(e.attendanceEnd)}.
                </p>
              </div>
            </>
          ) : (
            <div className="mt-10 max-w-md">
              {stopped ? (
                <>
                  <Badge tone="warn">QR display stopped</Badge>
                  <p className="mt-3 text-ink">{stopped}</p>
                  <Button className="mt-4" variant="secondary" onClick={() => void issue()}>
                    Try again
                  </Button>
                </>
              ) : (
                <Loading label="Generating QR code…" />
              )}
            </div>
          )}

          <div className="mt-8 flex flex-wrap justify-center gap-2">
            <Button variant="secondary" icon={<Maximize2 className="size-4" />} onClick={fullscreen}>
              Full screen
            </Button>
            <Button variant="ghost" icon={<Ban className="size-4" />} onClick={() => setConfirmRevoke(true)} disabled={!qr}>
              Revoke current codes
            </Button>
          </div>
        </div>

        <Panel title="Live check-ins" bodyClassName="p-0" actions={<span className="text-sm text-muted">{fmtNumber(recent.data?.meta.total)} total</span>}>
          {recent.isLoading ? (
            <Loading />
          ) : recent.isError ? (
            <ErrorState message={errorMessage(recent.error)} onRetry={() => qc.invalidateQueries({ queryKey: ['attendance', 'live', id] })} />
          ) : recent.data!.data.length === 0 ? (
            <EmptyState title="No check-ins yet" description="Accepted check-ins appear here within a few seconds." />
          ) : (
            <ul className="divide-y divide-rule">
              {recent.data!.data.map((r) => (
                <li key={r.id} className="flex items-center justify-between gap-3 px-5 py-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{r.attendee.fullName}</p>
                    <p className="text-xs text-muted">{r.attendee.studentNumber ?? r.attendee.email}</p>
                  </div>
                  <span className="text-xs text-muted">{fmtTimeSec(r.checkInTime)}</span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
      <ConfirmDialog
        open={confirmRevoke}
        title="Revoke the current QR codes?"
        message="Use this if a code was shared outside the venue. Codes already scanned but not yet submitted will be rejected, and a fresh code is shown."
        confirmLabel="Revoke codes"
        tone="danger"
        loading={revoke.isPending}
        onConfirm={() => revoke.mutate()}
        onClose={() => setConfirmRevoke(false)}
      />
    </>
  );
}
