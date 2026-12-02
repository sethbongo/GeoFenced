import { useQuery } from '@tanstack/react-query';
import { Plus, QrCode } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Badge, ButtonLink, EmptyState, ErrorState, EventStatusBadge, Loading, PageHeader, Panel, Stat } from '../components/ui';
import { useAuth } from '../features/auth/AuthContext';
import { api, errorMessage } from '../services/api';
import type { AttendanceAttempt, AttendanceSummary, AuditLog, EventItem, Paged } from '../types/api';
import { fmtDateTime, fmtNumber, fmtPercent, fmtTime, plural, REASON_LABEL } from '../utils/format';

export default function DashboardPage() {
  const { user, hasRole } = useAuth();
  const isAdmin = hasRole('ADMIN');

  const summary = useQuery({
    queryKey: ['reports', 'summary', {}],
    queryFn: () => api.get<{ data: AttendanceSummary }>('/reports/attendance-summary').then((r) => r.data),
    refetchInterval: 30_000,
  });
  const live = useQuery({
    queryKey: ['events', 'dashboard-live'],
    queryFn: () => api.get<Paged<EventItem>>('/events', { status: 'ACTIVE', pageSize: 5, sortBy: 'startTime', sortOrder: 'asc' }),
    refetchInterval: 30_000,
  });
  const upcoming = useQuery({
    queryKey: ['events', 'dashboard-upcoming'],
    queryFn: () => api.get<Paged<EventItem>>('/events', { status: 'PUBLISHED', pageSize: 5, sortBy: 'startTime', sortOrder: 'asc' }),
  });
  const activity = useQuery({
    queryKey: ['dashboard-activity', isAdmin],
    queryFn: async () =>
      isAdmin
        ? { kind: 'audit' as const, items: (await api.get<Paged<AuditLog>>('/audit-logs', { pageSize: 8 })).data }
        : { kind: 'attempts' as const, items: (await api.get<Paged<AttendanceAttempt>>('/attendance/attempts', { pageSize: 8 })).data },
    refetchInterval: 15_000,
  });

  const t = summary.data?.totals;

  return (
    <>
      <PageHeader
        title={`Good day, ${user?.fullName.split(' ')[0] ?? ''}`}
        description={isAdmin ? 'System-wide attendance across all events.' : 'Attendance across the events you organize.'}
        actions={
          <ButtonLink to="/events/new" icon={<Plus className="size-4" />}>Create event</ButtonLink>
        }
      />

      {summary.isLoading ? (
        <Loading />
      ) : summary.isError ? (
        <ErrorState message={errorMessage(summary.error)} onRetry={() => summary.refetch()} />
      ) : (
        t && (
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label="Accepted attendance" value={fmtNumber(t.acceptedAttendance)} note={plural(t.uniqueAttendees, 'unique attendee')} />
            <Stat label="GPS verified" value={fmtNumber(t.gpsVerified)} tone="ok" note={`${fmtNumber(t.manualOverride)} manual overrides`} />
            <Stat label="Rejected check-ins" value={fmtNumber(t.rejectedAttempts)} tone="bad" note={`${fmtNumber(t.duplicateAttempts)} duplicate scans`} />
            <Stat
              label="Attendance rate"
              value={fmtPercent(t.attendancePercentage)}
              note={t.expectedAttendees ? `of ${fmtNumber(t.expectedAttendees)} expected` : 'Set expected attendees on events'}
            />
          </div>
        )
      )}

      <div className="mt-6 grid gap-6 xl:grid-cols-[1.4fr_1fr]">
        <div className="flex flex-col gap-6">
          <Panel title="Happening now" bodyClassName="p-0">
            {live.isLoading ? (
              <Loading />
            ) : live.isError ? (
              <ErrorState message={errorMessage(live.error)} onRetry={() => live.refetch()} />
            ) : live.data!.data.length === 0 ? (
              <EmptyState title="No event is accepting attendance right now" description="Published events become active automatically when their schedule starts." />
            ) : (
              <ul className="divide-y divide-rule">
                {live.data!.data.map((e) => (
                  <li key={e.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5">
                    <div className="min-w-0">
                      <Link to={`/events/${e.id}`} className="font-medium text-ink hover:text-campus">
                        {e.title}
                      </Link>
                      <p className="text-sm text-muted">
                        {e.venueName}, attendance until {fmtTime(e.attendanceEnd)}
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="text-sm text-ink-soft">{fmtNumber(e.attendanceCount)} checked in</span>
                      {e.acceptingAttendance && (
                        <ButtonLink to={`/events/${e.id}/live-qr`} size="sm" icon={<QrCode className="size-4" />}>
                            Show QR</ButtonLink>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          <Panel title="Upcoming published events" bodyClassName="p-0" actions={<Link className="text-sm text-campus hover:underline" to="/events">All events</Link>}>
            {upcoming.isLoading ? (
              <Loading />
            ) : upcoming.isError ? (
              <ErrorState message={errorMessage(upcoming.error)} />
            ) : upcoming.data!.data.length === 0 ? (
              <EmptyState title="No upcoming events" description="Create an event, draw its venue boundary, and publish it." />
            ) : (
              <ul className="divide-y divide-rule">
                {upcoming.data!.data.map((e) => (
                  <li key={e.id} className="flex items-center justify-between gap-3 px-5 py-3">
                    <div className="min-w-0">
                      <Link to={`/events/${e.id}`} className="font-medium hover:text-campus">
                        {e.title}
                      </Link>
                      <p className="text-sm text-muted">{fmtDateTime(e.startTime)}</p>
                    </div>
                    <EventStatusBadge status={e.status} />
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>

        <Panel title={isAdmin ? 'Recent activity' : 'Latest check-in attempts'} bodyClassName="p-0">
          {activity.isLoading ? (
            <Loading />
          ) : activity.isError ? (
            <ErrorState message={errorMessage(activity.error)} />
          ) : activity.data!.items.length === 0 ? (
            <EmptyState title="Nothing yet" description="Activity appears here as people use the system." />
          ) : activity.data!.kind === 'audit' ? (
            <ul className="divide-y divide-rule">
              {(activity.data!.items as AuditLog[]).map((log) => (
                <li key={log.id} className="px-5 py-3">
                  <p className="text-sm text-ink">{log.description}</p>
                  <p className="mt-0.5 text-xs text-muted">
                    {log.user?.fullName ?? 'System'}, {fmtDateTime(log.createdAt)}
                  </p>
                </li>
              ))}
            </ul>
          ) : (
            <ul className="divide-y divide-rule">
              {(activity.data!.items as AttendanceAttempt[]).map((a) => (
                <li key={a.id} className="flex items-start justify-between gap-3 px-5 py-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium">{a.attendee.fullName}</p>
                    <p className="text-xs text-muted">
                      {a.event?.title ?? 'Unknown event'}, {fmtDateTime(a.attemptedAt)}
                    </p>
                  </div>
                  {a.result === 'ACCEPTED' ? <Badge tone="ok">Accepted</Badge> : <Badge tone="bad">{a.rejectionReason ? REASON_LABEL[a.rejectionReason] : 'Rejected'}</Badge>}
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </>
  );
}
