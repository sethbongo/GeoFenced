import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { MapPinned, Plus } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Badge, ButtonLink, EmptyState, ErrorState, EventStatusBadge, Field, Input, Loading, PageHeader, Pagination, Panel, Select, Table, Td, Th, Toolbar } from '../components/ui';
import { useDebounced } from '../hooks/useDebounced';
import { api, errorMessage } from '../services/api';
import type { EventItem, EventStatus, Paged } from '../types/api';
import { fmtDateTime, fmtNumber, STATUS_LABEL } from '../utils/format';

export default function EventsPage() {
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<EventStatus | ''>('');
  const [category, setCategory] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [sort, setSort] = useState('startTime:desc');
  const [page, setPage] = useState(1);
  const q = useDebounced(search);
  const [sortBy, sortOrder] = sort.split(':');

  const categories = useQuery({ queryKey: ['categories'], queryFn: () => api.get<{ data: string[] }>('/events/categories').then((r) => r.data), staleTime: Infinity });
  const events = useQuery({
    queryKey: ['events', { q, status, category, from, to, sort, page }],
    queryFn: () => api.get<Paged<EventItem>>('/events', { search: q, status, category, from, to, sortBy, sortOrder, page, pageSize: 10 }),
    placeholderData: keepPreviousData,
  });

  const reset = (fn: () => void) => {
    fn();
    setPage(1);
  };

  return (
    <>
      <PageHeader
        title="Events"
        description="Create events, set their venue boundary, and publish them so attendees can check in."
        actions={
          <ButtonLink to="/events/new" icon={<Plus className="size-4" />}>Create event</ButtonLink>
        }
      />
      <Panel bodyClassName="p-0">
        <Toolbar>
          <div className="md:w-64">
            <Field label="Search" htmlFor="ev-search">
              <Input id="ev-search" type="search" placeholder="Title, venue or category" value={search} onChange={(e) => reset(() => setSearch(e.target.value))} />
            </Field>
          </div>
          <Field label="Status" htmlFor="ev-status">
            <Select id="ev-status" value={status} onChange={(e) => reset(() => setStatus(e.target.value as EventStatus | ''))}>
              <option value="">All statuses</option>
              {(Object.keys(STATUS_LABEL) as EventStatus[]).map((s) => (
                <option key={s} value={s}>
                  {STATUS_LABEL[s]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Category" htmlFor="ev-category">
            <Select id="ev-category" value={category} onChange={(e) => reset(() => setCategory(e.target.value))}>
              <option value="">All categories</option>
              {categories.data?.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </Select>
          </Field>
          <Field label="From" htmlFor="ev-from">
            <Input id="ev-from" type="date" value={from} onChange={(e) => reset(() => setFrom(e.target.value))} />
          </Field>
          <Field label="To" htmlFor="ev-to">
            <Input id="ev-to" type="date" value={to} onChange={(e) => reset(() => setTo(e.target.value))} />
          </Field>
          <Field label="Sort by" htmlFor="ev-sort">
            <Select id="ev-sort" value={sort} onChange={(e) => reset(() => setSort(e.target.value))}>
              <option value="startTime:desc">Newest schedule first</option>
              <option value="startTime:asc">Oldest schedule first</option>
              <option value="title:asc">Title A–Z</option>
              <option value="createdAt:desc">Recently created</option>
              <option value="status:asc">Status</option>
            </Select>
          </Field>
        </Toolbar>

        {events.isLoading ? (
          <Loading />
        ) : events.isError ? (
          <ErrorState message={errorMessage(events.error)} onRetry={() => events.refetch()} />
        ) : events.data!.data.length === 0 ? (
          <EmptyState
            title="No events match these filters"
            description="Clear the filters, or create a new event."
            action={
              <ButtonLink to="/events/new" size="sm">Create event</ButtonLink>
            }
          />
        ) : (
          <>
            <Table caption="Events" head={<><Th>Event</Th><Th>Schedule</Th><Th>Venue</Th><Th>Status</Th><Th className="text-right">Checked in</Th></>}>
              {events.data!.data.map((e) => (
                <tr key={e.id} className="hover:bg-paper/60">
                  <Td>
                    <Link to={`/events/${e.id}`} className="font-medium text-ink hover:text-campus">
                      {e.title}
                    </Link>
                    <div className="text-xs text-muted">
                      {e.category}, by {e.organizer.fullName}
                    </div>
                  </Td>
                  <Td className="whitespace-nowrap">{fmtDateTime(e.startTime)}</Td>
                  <Td>
                    <div>{e.venueName}</div>
                    {!e.hasGeofence && (
                      <Badge tone="warn">
                        <MapPinned className="size-3" aria-hidden /> No boundary yet
                      </Badge>
                    )}
                  </Td>
                  <Td>
                    <EventStatusBadge status={e.status} />
                  </Td>
                  <Td className="text-right">{fmtNumber(e.attendanceCount)}</Td>
                </tr>
              ))}
            </Table>
            <Pagination page={events.data!.meta.page} totalPages={events.data!.meta.totalPages} total={events.data!.meta.total} onPage={setPage} />
          </>
        )}
      </Panel>
    </>
  );
}
