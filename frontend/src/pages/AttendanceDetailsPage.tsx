import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import { toast } from 'sonner';
import { AttendanceBadge, Badge, Button, ErrorState, Field, GeofenceBadge, Loading, MethodBadge, PageHeader, Panel, Table, Td, Textarea, Th } from '../components/ui';
import { BoundaryMap } from '../features/map/maps';
import { api, errorMessage } from '../services/api';
import type { AttendanceRecord } from '../types/api';
import { fmtDateTime, fmtTimeSec, REASON_LABEL } from '../utils/format';

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[170px_1fr] gap-3 py-2.5 text-sm">
      <dt className="text-muted">{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

export default function AttendanceDetailsPage() {
  const { id } = useParams<{ id: string }>();
  const qc = useQueryClient();
  const [reason, setReason] = useState('');

  const record = useQuery({ queryKey: ['attendance', 'detail', id], queryFn: () => api.get<{ data: AttendanceRecord }>(`/attendance/${id}`).then((r) => r.data) });

  const override = useMutation({
    mutationFn: (status: 'PRESENT' | 'REVOKED') => api.patch<{ data: AttendanceRecord }>(`/attendance/${id}/manual-override`, { status, reason: reason.trim() }),
    onSuccess: (_res, status) => {
      toast.success(status === 'REVOKED' ? 'Attendance revoked' : 'Attendance restored');
      setReason('');
      qc.invalidateQueries({ queryKey: ['attendance'] });
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  if (record.isLoading) return <Loading />;
  if (record.isError) return <ErrorState message={errorMessage(record.error)} onRetry={() => record.refetch()} />;
  const r = record.data!;
  const point: [number, number] | null = r.latitude !== null && r.longitude !== null ? [r.latitude, r.longitude] : null;
  const target = r.status === 'PRESENT' ? 'REVOKED' : 'PRESENT';

  return (
    <>
      <PageHeader
        back={
          <Link to={`/attendance?eventId=${r.eventId}`} className="mb-2 inline-flex items-center gap-1 text-sm text-campus hover:underline">
            <ArrowLeft className="size-4" aria-hidden /> Back to attendance
          </Link>
        }
        title={r.attendee.fullName}
        description={
          <span className="inline-flex flex-wrap items-center gap-2">
            <AttendanceBadge status={r.status} /> <MethodBadge method={r.verificationMethod} />
            <span>
              at <Link to={`/events/${r.eventId}`} className="text-campus hover:underline">{r.event.title}</Link>
            </span>
          </span>
        }
      />
      <div className="grid gap-6 lg:grid-cols-2">
        <Panel title="Check-in">
          <dl className="divide-y divide-rule">
            <Row label="Attendance ID"><code className="text-xs">{r.id}</code></Row>
            <Row label="Attendee">
              {r.attendee.fullName}
              <div className="text-muted">{r.attendee.studentNumber ?? 'No student number'}, {r.attendee.email}</div>
            </Row>
            <Row label="Attendance date">{r.attendanceDate}</Row>
            <Row label="Check-in time">{fmtDateTime(r.checkInTime)}</Row>
            <Row label="Verification method"><MethodBadge method={r.verificationMethod} /></Row>
            <Row label="Status"><AttendanceBadge status={r.status} /></Row>
            <Row label="Geofence result"><GeofenceBadge result={r.geofenceResult} /></Row>
            <Row label="GPS accuracy">{r.gpsAccuracy !== null ? `±${r.gpsAccuracy.toFixed(1)} m (limit ${r.event.geofence?.gpsAccuracyLimit ?? '—'} m)` : 'Not applicable'}</Row>
            <Row label="Location reading time">{r.locationTimestamp ? fmtDateTime(r.locationTimestamp) : '—'}</Row>
            <Row label="Mock location reported">{r.mockLocation ? <Badge tone="warn">Yes</Badge> : 'No'}</Row>
            <Row label="QR code used">{r.qrToken ? `Issued ${fmtTimeSec(r.qrToken.createdAt)}, expired ${fmtTimeSec(r.qrToken.expiresAt)}` : 'None (manual entry)'}</Row>
            <Row label="Source">{r.source === 'MOBILE_APP' ? 'Mobile app' : 'Web console (manual)'}</Row>
            {r.overriddenBy && (
              <Row label="Last override">
                {r.overriddenBy.fullName}, {fmtDateTime(r.overriddenAt)}
                <div className="text-muted">“{r.overrideReason}”</div>
              </Row>
            )}
            <Row label="Record created">{fmtDateTime(r.createdAt)}</Row>
          </dl>
        </Panel>

        <div className="flex flex-col gap-6">
          <Panel title="Location at check-in">
            {r.event.geofence ? (
              <BoundaryMap
                polygon={r.event.geofence.boundary}
                point={point}
                accuracy={r.gpsAccuracy}
                inside={r.geofenceResult === 'INSIDE'}
                label={point ? 'Map of the venue boundary with the check-in location' : 'Map of the venue boundary'}
              />
            ) : (
              <p className="text-sm text-muted">The event has no boundary on record.</p>
            )}
            {!point && <p className="mt-3 text-sm text-muted">No coordinates stored (manual entry, or removed by the retention policy).</p>}
          </Panel>

          <Panel title={r.status === 'PRESENT' ? 'Revoke attendance' : 'Restore attendance'}>
            <p className="mb-3 text-sm text-muted">
              Overrides change only the status. The verification method stays as recorded. Your name, the time and the reason are saved in the audit log.
            </p>
            <Field label="Reason" htmlFor="override-reason" required hint="At least 5 characters.">
              <Textarea id="override-reason" className="min-h-20" value={reason} onChange={(e) => setReason(e.target.value)} />
            </Field>
            <Button className="mt-3" variant={target === 'REVOKED' ? 'danger' : 'primary'} loading={override.isPending} disabled={reason.trim().length < 5} onClick={() => override.mutate(target)}>
              {target === 'REVOKED' ? 'Revoke attendance' : 'Restore attendance'}
            </Button>
          </Panel>
        </div>
      </div>

      {r.attempts && (
        <Panel title="All attempts by this attendee for the event" className="mt-6" bodyClassName="p-0">
          <Table caption="Attempts" head={<><Th>Time</Th><Th>Result</Th><Th>Location</Th><Th className="text-right">Server time</Th></>}>
            {r.attempts.map((a) => (
              <tr key={a.id}>
                <Td>{fmtDateTime(a.attemptedAt)}</Td>
                <Td>{a.result === 'ACCEPTED' ? <Badge tone="ok">Accepted</Badge> : <Badge tone="bad">{a.rejectionReason ? REASON_LABEL[a.rejectionReason] : 'Rejected'}</Badge>}</Td>
                <Td>
                  <GeofenceBadge result={a.geofenceResult} /> {a.gpsAccuracy !== null && <span className="text-xs text-muted">±{Math.round(a.gpsAccuracy)} m</span>}
                </Td>
                <Td className="text-right text-muted">{a.responseTimeMs ?? '—'} ms</Td>
              </tr>
            ))}
          </Table>
        </Panel>
      )}
    </>
  );
}
