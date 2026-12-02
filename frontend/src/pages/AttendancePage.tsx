import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, UserPlus } from 'lucide-react';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import clsx from 'clsx';
import { AttendanceBadge, Badge, Button, Dialog, EmptyState, ErrorState, Field, GeofenceBadge, Input, Loading, MethodBadge, PageHeader, Pagination, Panel, Select, Table, Td, Textarea, Th, Toolbar } from '../components/ui';
import { useDebounced } from '../hooks/useDebounced';
import { api, ApiError, errorMessage } from '../services/api';
import type { AttendanceAttempt, AttendanceRecord, EventItem, Paged, RejectionReason } from '../types/api';
import { fmtDateTime, REASON_LABEL } from '../utils/format';

type Tab = 'records' | 'attempts';

export default function AttendancePage() {
  const [params, setParams] = useSearchParams();
  const tab = (params.get('tab') as Tab) ?? 'records';
  const eventId = params.get('eventId') ?? '';
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [method, setMethod] = useState('');
  const [result, setResult] = useState('');
  const [reason, setReason] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);
  const [manualOpen, setManualOpen] = useState(false);
  const [exporting, setExporting] = useState(false);
  const q = useDebounced(search);

  const setParam = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: true });
    setPage(1);
  };

  const events = useQuery({
    queryKey: ['events', 'options'],
    queryFn: () => api.get<Paged<EventItem>>('/events', { pageSize: 100, sortBy: 'startTime', sortOrder: 'desc' }).then((r) => r.data),
  });

  const records = useQuery({
    queryKey: ['attendance', 'list', { eventId, q, status, method, from, to, page }],
    queryFn: () => api.get<Paged<AttendanceRecord>>('/attendance', { eventId, search: q, status, method, from, to, page, pageSize: 15 }),
    enabled: tab === 'records',
    placeholderData: keepPreviousData,
    refetchInterval: 10_000,
  });
  const attempts = useQuery({
    queryKey: ['attendance', 'attempts', { eventId, q, result, reason, from, to, page }],
    queryFn: () => api.get<Paged<AttendanceAttempt>>('/attendance/attempts', { eventId, search: q, result, reason, from, to, page, pageSize: 15 }),
    enabled: tab === 'attempts',
    placeholderData: keepPreviousData,
    refetchInterval: 10_000,
  });

  const exportCsv = async () => {
    setExporting(true);
    try {
      const name = await api.download(
        '/reports/attendance-export',
        tab === 'records' ? { type: 'attendance', eventId, status, method, from, to } : { type: 'attempts', eventId, from, to },
        'geoattend-export.csv',
      );
      toast.success(`Downloaded ${name}`);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setExporting(false);
    }
  };

  const active = tab === 'records' ? records : attempts;

  return (
    <>
      <PageHeader
        title="Attendance"
        description="Every accepted check-in, plus every rejected attempt with its reason."
        actions={
          <>
            <Button variant="secondary" icon={<Download className="size-4" />} loading={exporting} onClick={exportCsv}>
              Export CSV
            </Button>
            <Button icon={<UserPlus className="size-4" />} onClick={() => setManualOpen(true)}>
              Record manually
            </Button>
          </>
        }
      />

      <div className="mb-4 flex gap-1 border-b border-rule" role="tablist" aria-label="Attendance views">
        {(['records', 'attempts'] as Tab[]).map((t) => (
          <button
            key={t}
            role="tab"
            aria-selected={tab === t}
            onClick={() => setParam('tab', t === 'records' ? '' : t)}
            className={clsx('-mb-px border-b-2 px-4 py-2 text-sm font-medium', tab === t ? 'border-campus text-campus' : 'border-transparent text-muted hover:text-ink')}
          >
            {t === 'records' ? 'Attendance records' : 'Check-in attempts'}
          </button>
        ))}
      </div>

      <Panel bodyClassName="p-0">
        <Toolbar>
          <Field label="Event" htmlFor="att-event">
            <Select id="att-event" value={eventId} onChange={(e) => setParam('eventId', e.target.value)} className="md:w-64">
              <option value="">All events</option>
              {events.data?.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.title}
                </option>
              ))}
            </Select>
          </Field>
          <div className="md:w-56">
            <Field label="Attendee" htmlFor="att-search">
              <Input id="att-search" type="search" placeholder="Name, email or student no." value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
            </Field>
          </div>
          {tab === 'records' ? (
            <>
              <Field label="Status" htmlFor="att-status">
                <Select id="att-status" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
                  <option value="">Any status</option>
                  <option value="PRESENT">Present</option>
                  <option value="REVOKED">Revoked</option>
                </Select>
              </Field>
              <Field label="Verification" htmlFor="att-method">
                <Select id="att-method" value={method} onChange={(e) => { setMethod(e.target.value); setPage(1); }}>
                  <option value="">Any method</option>
                  <option value="GPS_VERIFIED">GPS verified</option>
                  <option value="MANUAL_OVERRIDE">Manual override</option>
                </Select>
              </Field>
            </>
          ) : (
            <>
              <Field label="Result" htmlFor="att-result">
                <Select id="att-result" value={result} onChange={(e) => { setResult(e.target.value); setPage(1); }}>
                  <option value="">Any result</option>
                  <option value="ACCEPTED">Accepted</option>
                  <option value="REJECTED">Rejected</option>
                </Select>
              </Field>
              <Field label="Reason" htmlFor="att-reason">
                <Select id="att-reason" value={reason} onChange={(e) => { setReason(e.target.value); setPage(1); }}>
                  <option value="">Any reason</option>
                  {(Object.keys(REASON_LABEL) as RejectionReason[]).map((r) => (
                    <option key={r} value={r}>
                      {REASON_LABEL[r]}
                    </option>
                  ))}
                </Select>
              </Field>
            </>
          )}
          <Field label="From" htmlFor="att-from">
            <Input id="att-from" type="date" value={from} onChange={(e) => { setFrom(e.target.value); setPage(1); }} />
          </Field>
          <Field label="To" htmlFor="att-to">
            <Input id="att-to" type="date" value={to} onChange={(e) => { setTo(e.target.value); setPage(1); }} />
          </Field>
        </Toolbar>

        {active.isLoading ? (
          <Loading />
        ) : active.isError ? (
          <ErrorState message={errorMessage(active.error)} onRetry={() => active.refetch()} />
        ) : tab === 'records' ? (
          records.data!.data.length === 0 ? (
            <EmptyState title="No attendance records match" description="Records appear here when attendees check in or an organizer records attendance manually." />
          ) : (
            <>
              <Table caption="Attendance records" head={<><Th>Attendee</Th><Th>Event</Th><Th>Checked in</Th><Th>Verification</Th><Th>Location</Th><Th>Status</Th></>}>
                {records.data!.data.map((r) => (
                  <tr key={r.id} className="hover:bg-paper/60">
                    <Td>
                      <Link to={`/attendance/${r.id}`} className="font-medium hover:text-campus">
                        {r.attendee.fullName}
                      </Link>
                      <div className="text-xs text-muted">{r.attendee.studentNumber ?? r.attendee.email}</div>
                    </Td>
                    <Td>{r.event.title}</Td>
                    <Td className="whitespace-nowrap">{fmtDateTime(r.checkInTime)}</Td>
                    <Td>
                      <MethodBadge method={r.verificationMethod} />
                    </Td>
                    <Td>
                      <GeofenceBadge result={r.geofenceResult} />
                      {r.gpsAccuracy !== null && <div className="mt-0.5 text-xs text-muted">±{Math.round(r.gpsAccuracy)} m</div>}
                    </Td>
                    <Td>
                      <AttendanceBadge status={r.status} />
                    </Td>
                  </tr>
                ))}
              </Table>
              <Pagination page={records.data!.meta.page} totalPages={records.data!.meta.totalPages} total={records.data!.meta.total} onPage={setPage} />
            </>
          )
        ) : attempts.data!.data.length === 0 ? (
          <EmptyState title="No check-in attempts match" description="Every scan submitted from the mobile app is logged here, accepted or not." />
        ) : (
          <>
            <Table caption="Check-in attempts" head={<><Th>Attendee</Th><Th>Event</Th><Th>Attempted</Th><Th>Result</Th><Th>Location</Th><Th className="text-right">Server time</Th></>}>
              {attempts.data!.data.map((a) => (
                <tr key={a.id}>
                  <Td>
                    <div className="font-medium">{a.attendee.fullName}</div>
                    <div className="text-xs text-muted">{a.attendee.studentNumber ?? a.attendee.email}</div>
                  </Td>
                  <Td>{a.event?.title ?? <span className="text-muted">Unknown (invalid QR)</span>}</Td>
                  <Td className="whitespace-nowrap">{fmtDateTime(a.attemptedAt)}</Td>
                  <Td>{a.result === 'ACCEPTED' ? <Badge tone="ok">Accepted</Badge> : <Badge tone="bad">{a.rejectionReason ? REASON_LABEL[a.rejectionReason] : 'Rejected'}</Badge>}</Td>
                  <Td>
                    <GeofenceBadge result={a.geofenceResult} />
                    {a.gpsAccuracy !== null && <div className="mt-0.5 text-xs text-muted">±{Math.round(a.gpsAccuracy)} m{a.mockLocation ? ', mock location reported' : ''}</div>}
                  </Td>
                  <Td className="text-right text-muted">{a.responseTimeMs !== null ? `${a.responseTimeMs} ms` : '—'}</Td>
                </tr>
              ))}
            </Table>
            <Pagination page={attempts.data!.meta.page} totalPages={attempts.data!.meta.totalPages} total={attempts.data!.meta.total} onPage={setPage} />
          </>
        )}
      </Panel>

      <ManualDialog open={manualOpen} onClose={() => setManualOpen(false)} events={events.data ?? []} defaultEventId={eventId} />
    </>
  );
}

function ManualDialog({ open, onClose, events, defaultEventId }: { open: boolean; onClose: () => void; events: EventItem[]; defaultEventId: string }) {
  const qc = useQueryClient();
  const [eventId, setEventId] = useState(defaultEventId);
  const [identifier, setIdentifier] = useState('');
  const [reason, setReason] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const eligible = events.filter((e) => e.status === 'PUBLISHED' || e.status === 'ACTIVE' || e.status === 'COMPLETED');

  const save = useMutation({
    mutationFn: () => api.post('/attendance/manual', { eventId, attendeeIdentifier: identifier.trim(), reason: reason.trim() }),
    onSuccess: () => {
      toast.success('Attendance recorded as a manual override');
      qc.invalidateQueries({ queryKey: ['attendance'] });
      setIdentifier('');
      setReason('');
      onClose();
    },
    onError: (err) => {
      setErrors(err instanceof ApiError ? { ...err.fieldErrors(), form: err.message } : { form: errorMessage(err) });
    },
  });

  const submit = () => {
    const errs: Record<string, string> = {};
    if (!eventId) errs.eventId = 'Choose an event.';
    if (!identifier.trim()) errs.attendeeIdentifier = 'Enter the attendee’s email or student number.';
    if (reason.trim().length < 5) errs.reason = 'Explain why (at least 5 characters).';
    setErrors(errs);
    if (!Object.keys(errs).length) save.mutate();
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Record attendance manually"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={save.isPending} onClick={submit}>
            Record attendance
          </Button>
        </>
      }
    >
      <p className="mb-4 text-sm text-muted">Use this only when an attendee was verified in person but could not check in with the app. It is labelled as a manual override, not GPS verified, and is audited.</p>
      {errors.form && (
        <p className="mb-3 rounded-[var(--radius-control)] bg-bad-tint px-3 py-2 text-sm text-bad" role="alert">
          {errors.form}
        </p>
      )}
      <div className="grid gap-4">
        <Field label="Event" htmlFor="m-event" error={errors.eventId} required>
          <Select id="m-event" value={eventId} onChange={(e) => setEventId(e.target.value)}>
            <option value="">Choose an event</option>
            {eligible.map((e) => (
              <option key={e.id} value={e.id}>
                {e.title}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Attendee email or student number" htmlFor="m-identifier" error={errors.attendeeIdentifier} required>
          <Input id="m-identifier" value={identifier} onChange={(e) => setIdentifier(e.target.value)} />
        </Field>
        <Field label="Reason" htmlFor="m-reason" error={errors.reason} required>
          <Textarea id="m-reason" className="min-h-20" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Phone battery died; identity checked at the registration desk" />
        </Field>
      </div>
    </Dialog>
  );
}
