import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { EmptyState, ErrorState, Field, Input, Loading, PageHeader, Pagination, Panel, Select, Table, Td, Th, Toolbar } from '../components/ui';
import { useDebounced } from '../hooks/useDebounced';
import { api, errorMessage } from '../services/api';
import type { AuditLog, Paged } from '../types/api';
import { fmtDateTime, ROLE_LABEL } from '../utils/format';

const humanize = (action: string) => action.charAt(0) + action.slice(1).toLowerCase().replace(/_/g, ' ');

export default function AuditLogsPage() {
  const [search, setSearch] = useState('');
  const [action, setAction] = useState('');
  const [entityType, setEntityType] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);
  const q = useDebounced(search);

  const actions = useQuery({ queryKey: ['audit-actions'], queryFn: () => api.get<{ data: string[] }>('/audit-logs/actions').then((r) => r.data) });
  const logs = useQuery({
    queryKey: ['audit-logs', { q, action, entityType, from, to, page }],
    queryFn: () => api.get<Paged<AuditLog>>('/audit-logs', { search: q, action, entityType, from, to, page, pageSize: 20 }),
    placeholderData: keepPreviousData,
  });
  const reset = <T,>(fn: (v: T) => void) => (v: T) => { fn(v); setPage(1); };

  return (
    <>
      <PageHeader title="Audit logs" description="A permanent record of sign-ins, account changes, event changes, overrides and exports." />
      <Panel bodyClassName="p-0">
        <Toolbar>
          <div className="md:w-64">
            <Field label="Search" htmlFor="a-search">
              <Input id="a-search" type="search" placeholder="Description or user" value={search} onChange={(e) => reset(setSearch)(e.target.value)} />
            </Field>
          </div>
          <Field label="Action" htmlFor="a-action">
            <Select id="a-action" value={action} onChange={(e) => reset(setAction)(e.target.value)}>
              <option value="">All actions</option>
              {actions.data?.map((a) => <option key={a} value={a}>{humanize(a)}</option>)}
            </Select>
          </Field>
          <Field label="Record type" htmlFor="a-entity">
            <Select id="a-entity" value={entityType} onChange={(e) => reset(setEntityType)(e.target.value)}>
              <option value="">All types</option>
              <option value="USER">Users</option>
              <option value="EVENT">Events</option>
              <option value="ATTENDANCE">Attendance</option>
              <option value="REPORT">Reports</option>
              <option value="SYSTEM">System</option>
            </Select>
          </Field>
          <Field label="From" htmlFor="a-from"><Input id="a-from" type="date" value={from} onChange={(e) => reset(setFrom)(e.target.value)} /></Field>
          <Field label="To" htmlFor="a-to"><Input id="a-to" type="date" value={to} onChange={(e) => reset(setTo)(e.target.value)} /></Field>
        </Toolbar>
        {logs.isLoading ? (
          <Loading />
        ) : logs.isError ? (
          <ErrorState message={errorMessage(logs.error)} onRetry={() => logs.refetch()} />
        ) : logs.data!.data.length === 0 ? (
          <EmptyState title="No log entries match" />
        ) : (
          <>
            <Table caption="Audit log" head={<><Th>When</Th><Th>Who</Th><Th>Action</Th><Th>Details</Th></>}>
              {logs.data!.data.map((l) => (
                <tr key={l.id}>
                  <Td className="whitespace-nowrap">{fmtDateTime(l.createdAt)}</Td>
                  <Td>
                    {l.user ? (
                      <>
                        <div className="font-medium">{l.user.fullName}</div>
                        <div className="text-xs text-muted">{ROLE_LABEL[l.user.role]}</div>
                      </>
                    ) : (
                      <span className="text-muted">System</span>
                    )}
                  </Td>
                  <Td className="whitespace-nowrap">{humanize(l.action)}</Td>
                  <Td className="max-w-[48ch]">{l.description}</Td>
                </tr>
              ))}
            </Table>
            <Pagination page={logs.data!.meta.page} totalPages={logs.data!.meta.totalPages} total={logs.data!.meta.total} onPage={setPage} />
          </>
        )}
      </Panel>
    </>
  );
}
