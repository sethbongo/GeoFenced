import { useQuery } from '@tanstack/react-query';
import { Download } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { toast } from 'sonner';
import { Button, EmptyState, ErrorState, EventStatusBadge, Field, Input, Loading, PageHeader, Panel, Select, Stat, Table, Td, Th } from '../components/ui';
import { api, errorMessage } from '../services/api';
import type { AttendanceSummary, EventItem, Paged } from '../types/api';
import { fmtDate, fmtNumber, fmtPercent, plural, REASON_LABEL } from '../utils/format';

// Validated pairs (dataviz validator, light surface): accepted/rejected and GPS/manual both pass CVD and contrast checks.
const C = { accepted: '#1F5FBF', rejected: '#B42318', gps: '#1E7A4C', manual: '#5B4BB7', grid: '#E6EAF0', axis: '#5A6779' };
const axisProps = { tick: { fill: C.axis, fontSize: 12 }, axisLine: false, tickLine: false } as const;

function ChartTooltip({ active, payload, label }: { active?: boolean; payload?: { name: string; value: number; color: string }[]; label?: string }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-[var(--radius-control)] border border-rule bg-white px-3 py-2 text-sm shadow-sm">
      <p className="mb-1 font-medium text-ink">{label}</p>
      {payload.map((p) => (
        <p key={p.name} className="flex items-center gap-2 text-ink-soft">
          <span className="inline-block size-2.5 rounded-sm" style={{ background: p.color }} aria-hidden />
          {p.name}: <span className="font-medium text-ink">{fmtNumber(p.value)}</span>
        </p>
      ))}
    </div>
  );
}

export default function ReportsPage() {
  const [eventId, setEventId] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [exporting, setExporting] = useState<string | null>(null);

  const events = useQuery({ queryKey: ['events', 'options'], queryFn: () => api.get<Paged<EventItem>>('/events', { pageSize: 100, sortBy: 'startTime', sortOrder: 'desc' }).then((r) => r.data) });
  const summary = useQuery({
    queryKey: ['reports', 'summary', { eventId, from, to }],
    queryFn: () => api.get<{ data: AttendanceSummary }>('/reports/attendance-summary', { eventId, from, to }).then((r) => r.data),
  });

  const download = async (type: 'attendance' | 'attempts') => {
    setExporting(type);
    try {
      const name = await api.download('/reports/attendance-export', { type, eventId, from, to }, `geoattend-${type}.csv`);
      toast.success(`Downloaded ${name}`);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setExporting(null);
    }
  };

  const s = summary.data;
  const t = s?.totals;
  const byDate = s?.byDate.map((d) => ({ ...d, label: fmtDate(`${d.date}T00:00:00+08:00`) })) ?? [];
  const reasons = s?.rejectionReasons.map((r) => ({ name: r.reason ? REASON_LABEL[r.reason] : 'Unknown', count: r.count })) ?? [];
  const methodTotal = (t?.gpsVerified ?? 0) + (t?.manualOverride ?? 0);
  const gpsShare = methodTotal ? (t!.gpsVerified / methodTotal) * 100 : 0;

  return (
    <>
      <PageHeader
        title="Reports and analytics"
        description="Attendance summaries for the selected event and period. Exports exclude precise coordinates."
        actions={
          <>
            <Button variant="secondary" icon={<Download className="size-4" />} loading={exporting === 'attempts'} onClick={() => download('attempts')}>
              Export attempts
            </Button>
            <Button icon={<Download className="size-4" />} loading={exporting === 'attendance'} onClick={() => download('attendance')}>
              Export attendance
            </Button>
          </>
        }
      />

      <div className="mb-6 flex flex-col gap-3 rounded-[var(--radius-panel)] border border-rule bg-white p-4 md:flex-row md:items-end">
        <Field label="Event" htmlFor="r-event">
          <Select id="r-event" value={eventId} onChange={(e) => setEventId(e.target.value)} className="md:w-72">
            <option value="">All events</option>
            {events.data?.map((e) => (
              <option key={e.id} value={e.id}>
                {e.title}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="From" htmlFor="r-from">
          <Input id="r-from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        </Field>
        <Field label="To" htmlFor="r-to">
          <Input id="r-to" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        </Field>
        {(eventId || from || to) && (
          <Button variant="ghost" onClick={() => { setEventId(''); setFrom(''); setTo(''); }}>
            Clear filters
          </Button>
        )}
      </div>

      {summary.isLoading ? (
        <Loading />
      ) : summary.isError ? (
        <ErrorState message={errorMessage(summary.error)} onRetry={() => summary.refetch()} />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label="Accepted attendance" value={fmtNumber(t!.acceptedAttendance)} note={`${plural(t!.events, 'event')}, ${plural(t!.uniqueAttendees, 'unique attendee')}`} />
            <Stat label="Attendance rate" value={fmtPercent(t!.attendancePercentage)} note={t!.expectedAttendees ? `of ${fmtNumber(t!.expectedAttendees)} expected` : 'No expected counts set'} />
            <Stat label="Accepted vs rejected attempts" value={`${fmtNumber(t!.acceptedAttempts)} / ${fmtNumber(t!.rejectedAttempts)}`} note={`${fmtPercent(t!.acceptanceRate)} of attempts accepted`} />
            <Stat label="Duplicate scans blocked" value={fmtNumber(t!.duplicateAttempts)} note={`${fmtNumber(t!.registeredAttendees)} active attendee accounts`} />
          </div>

          <div className="mt-6 grid gap-6 xl:grid-cols-[1.5fr_1fr]">
            <Panel title="Check-ins by date">
              {byDate.length === 0 ? (
                <EmptyState title="No check-ins in this period" />
              ) : (
                <>
                  <div className="h-72" role="img" aria-label="Bar chart of accepted and rejected check-ins per day. The same data is in the table below.">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={byDate} barGap={2} barCategoryGap="28%" margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                        <CartesianGrid vertical={false} stroke={C.grid} />
                        <XAxis dataKey="label" {...axisProps} />
                        <YAxis allowDecimals={false} {...axisProps} />
                        <Tooltip content={<ChartTooltip />} cursor={{ fill: 'rgba(31,95,191,0.06)' }} />
                        <Legend iconType="square" iconSize={10} wrapperStyle={{ fontSize: 13, color: C.axis }} />
                        <Bar dataKey="accepted" name="Accepted" fill={C.accepted} radius={[4, 4, 0, 0]} maxBarSize={28} isAnimationActive={false} />
                        <Bar dataKey="rejected" name="Rejected" fill={C.rejected} radius={[4, 4, 0, 0]} maxBarSize={28} isAnimationActive={false} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                  <details className="mt-3 text-sm">
                    <summary className="cursor-pointer text-campus">Show as table</summary>
                    <table className="mt-2 w-full text-left">
                      <thead className="text-muted"><tr><th className="py-1 font-medium">Date</th><th className="py-1 text-right font-medium">Accepted</th><th className="py-1 text-right font-medium">Rejected</th></tr></thead>
                      <tbody>
                        {byDate.map((d) => (
                          <tr key={d.date} className="border-t border-rule"><td className="py-1">{d.label}</td><td className="py-1 text-right">{d.accepted}</td><td className="py-1 text-right">{d.rejected}</td></tr>
                        ))}
                      </tbody>
                    </table>
                  </details>
                </>
              )}
            </Panel>

            <div className="flex flex-col gap-6">
              <Panel title="GPS verified vs manually corrected">
                {methodTotal === 0 ? (
                  <EmptyState title="No attendance yet" />
                ) : (
                  <>
                    <div className="flex h-9 overflow-hidden rounded-[4px] bg-paper" role="img" aria-label={`${t!.gpsVerified} GPS verified and ${t!.manualOverride} manual override records`}>
                      {t!.gpsVerified > 0 && <div style={{ width: `${gpsShare}%`, background: C.gps }} className="h-full" />}
                      {t!.manualOverride > 0 && <div style={{ width: `${100 - gpsShare}%`, background: C.manual }} className="h-full border-l-2 border-white" />}
                    </div>
                    <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
                      <div>
                        <dt className="flex items-center gap-2 text-muted"><span className="size-2.5 rounded-sm" style={{ background: C.gps }} aria-hidden />GPS verified</dt>
                        <dd className="mt-0.5 text-lg font-semibold">{fmtNumber(t!.gpsVerified)} <span className="text-sm font-normal text-muted">({fmtPercent(Math.round(gpsShare * 10) / 10)})</span></dd>
                      </div>
                      <div>
                        <dt className="flex items-center gap-2 text-muted"><span className="size-2.5 rounded-sm" style={{ background: C.manual }} aria-hidden />Manual override</dt>
                        <dd className="mt-0.5 text-lg font-semibold">{fmtNumber(t!.manualOverride)} <span className="text-sm font-normal text-muted">({fmtPercent(Math.round((100 - gpsShare) * 10) / 10)})</span></dd>
                      </div>
                    </dl>
                    {t!.revoked > 0 && <p className="mt-3 text-xs text-muted">{fmtNumber(t!.revoked)} revoked records are excluded.</p>}
                  </>
                )}
              </Panel>

              <Panel title="Why check-ins were rejected">
                {reasons.length === 0 ? (
                  <EmptyState title="No rejected attempts" />
                ) : (
                  <div style={{ height: Math.max(120, reasons.length * 36) }} role="img" aria-label={`Rejection reasons: ${reasons.map((r) => `${r.name} ${r.count}`).join(', ')}`}>
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={reasons} layout="vertical" margin={{ top: 0, right: 28, left: 0, bottom: 0 }} barCategoryGap={8}>
                        <XAxis type="number" hide allowDecimals={false} />
                        <YAxis type="category" dataKey="name" width={170} {...axisProps} />
                        <Tooltip content={<ChartTooltip />} cursor={{ fill: 'rgba(180,35,24,0.06)' }} />
                        <Bar dataKey="count" name="Attempts" fill={C.rejected} radius={[0, 4, 4, 0]} maxBarSize={20} isAnimationActive={false} label={{ position: 'right', fill: '#2A4166', fontSize: 12 }} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </Panel>
            </div>
          </div>

          <Panel title="Attendance by event" className="mt-6" bodyClassName="p-0">
            {s!.byEvent.length === 0 ? (
              <EmptyState title="No events in scope" />
            ) : (
              <Table caption="Attendance by event" head={<><Th>Event</Th><Th>Status</Th><Th className="text-right">Accepted</Th><Th className="text-right">GPS</Th><Th className="text-right">Manual</Th><Th className="text-right">Rejected</Th><Th className="text-right">Duplicates</Th><Th className="text-right">Rate</Th></>}>
                {s!.byEvent.map((e) => (
                  <tr key={e.eventId}>
                    <Td>
                      <Link to={`/events/${e.eventId}`} className="font-medium hover:text-campus">{e.title}</Link>
                      <div className="text-xs text-muted">{fmtDate(e.startTime)}, {e.venueName}</div>
                    </Td>
                    <Td><EventStatusBadge status={e.status} /></Td>
                    <Td className="text-right font-medium">{fmtNumber(e.accepted)}</Td>
                    <Td className="text-right">{fmtNumber(e.gpsVerified)}</Td>
                    <Td className="text-right">{fmtNumber(e.manualOverride)}</Td>
                    <Td className="text-right">{fmtNumber(e.rejectedAttempts)}</Td>
                    <Td className="text-right">{fmtNumber(e.duplicateAttempts)}</Td>
                    <Td className="text-right">{fmtPercent(e.attendancePercentage)}</Td>
                  </tr>
                ))}
              </Table>
            )}
          </Panel>
        </>
      )}
    </>
  );
}
