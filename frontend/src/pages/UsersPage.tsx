import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { UserPlus } from 'lucide-react';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Badge, Button, ConfirmDialog, Dialog, EmptyState, ErrorState, Field, Input, Loading, PageHeader, Pagination, Panel, Select, Table, Td, Th, Toolbar } from '../components/ui';
import { useAuth } from '../features/auth/AuthContext';
import { useDebounced } from '../hooks/useDebounced';
import { api, ApiError, errorMessage } from '../services/api';
import type { Paged, Role, User } from '../types/api';
import { fmtDateTime, ROLE_LABEL } from '../utils/format';

interface FormState {
  fullName: string;
  email: string;
  password: string;
  role: Role;
  studentNumber: string;
  status: 'ACTIVE' | 'INACTIVE';
}
const EMPTY: FormState = { fullName: '', email: '', password: '', role: 'ORGANIZER', studentNumber: '', status: 'ACTIVE' };

export default function UsersPage() {
  const { user: me } = useAuth();
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [role, setRole] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<User | 'new' | null>(null);
  const [deactivating, setDeactivating] = useState<User | null>(null);
  const q = useDebounced(search);

  const users = useQuery({
    queryKey: ['users', { q, role, status, page }],
    queryFn: () => api.get<Paged<User>>('/users', { search: q, role, status, page, pageSize: 15, sortBy: 'createdAt', sortOrder: 'desc' }),
    placeholderData: keepPreviousData,
  });

  const deactivate = useMutation({
    mutationFn: (u: User) => api.delete(`/users/${u.id}`),
    onSuccess: () => {
      toast.success('Account deactivated');
      setDeactivating(null);
      qc.invalidateQueries({ queryKey: ['users'] });
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  return (
    <>
      <PageHeader
        title="Users"
        description="Create organizer and administrator accounts, assign roles, and deactivate accounts. Attendees register in the mobile app."
        actions={<Button icon={<UserPlus className="size-4" />} onClick={() => setEditing('new')}>Add user</Button>}
      />
      <Panel bodyClassName="p-0">
        <Toolbar>
          <div className="md:w-64">
            <Field label="Search" htmlFor="u-search">
              <Input id="u-search" type="search" placeholder="Name, email or student no." value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
            </Field>
          </div>
          <Field label="Role" htmlFor="u-role">
            <Select id="u-role" value={role} onChange={(e) => { setRole(e.target.value); setPage(1); }}>
              <option value="">All roles</option>
              <option value="ADMIN">Administrator</option>
              <option value="ORGANIZER">Organizer</option>
              <option value="ATTENDEE">Attendee</option>
            </Select>
          </Field>
          <Field label="Status" htmlFor="u-status">
            <Select id="u-status" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
              <option value="">Any status</option>
              <option value="ACTIVE">Active</option>
              <option value="INACTIVE">Inactive</option>
            </Select>
          </Field>
        </Toolbar>
        {users.isLoading ? (
          <Loading />
        ) : users.isError ? (
          <ErrorState message={errorMessage(users.error)} onRetry={() => users.refetch()} />
        ) : users.data!.data.length === 0 ? (
          <EmptyState title="No users match" />
        ) : (
          <>
            <Table caption="Users" head={<><Th>Name</Th><Th>Role</Th><Th>Status</Th><Th>Last login</Th><Th className="text-right">Actions</Th></>}>
              {users.data!.data.map((u) => (
                <tr key={u.id}>
                  <Td>
                    <div className="font-medium">{u.fullName}{u.id === me?.id && <span className="ml-1 text-xs text-muted">(you)</span>}</div>
                    <div className="text-xs text-muted">{u.email}{u.studentNumber ? `, ${u.studentNumber}` : ''}</div>
                  </Td>
                  <Td>{ROLE_LABEL[u.role]}</Td>
                  <Td>{u.status === 'ACTIVE' ? <Badge tone="ok" dot>Active</Badge> : <Badge tone="neutral" dot>Inactive</Badge>}</Td>
                  <Td className="whitespace-nowrap">{fmtDateTime(u.lastLoginAt)}</Td>
                  <Td className="text-right">
                    <div className="flex justify-end gap-1">
                      <Button size="sm" variant="secondary" onClick={() => setEditing(u)}>Edit</Button>
                      {u.status === 'ACTIVE' && u.id !== me?.id && (
                        <Button size="sm" variant="ghost" onClick={() => setDeactivating(u)}>Deactivate</Button>
                      )}
                    </div>
                  </Td>
                </tr>
              ))}
            </Table>
            <Pagination page={users.data!.meta.page} totalPages={users.data!.meta.totalPages} total={users.data!.meta.total} onPage={setPage} />
          </>
        )}
      </Panel>

      <UserDialog target={editing} onClose={() => setEditing(null)} isSelf={editing !== 'new' && editing?.id === me?.id} />
      <ConfirmDialog
        open={!!deactivating}
        title={`Deactivate ${deactivating?.fullName}?`}
        message="They will be signed out and unable to log in. Their attendance history is kept. You can reactivate the account later."
        confirmLabel="Deactivate"
        tone="danger"
        loading={deactivate.isPending}
        onConfirm={() => deactivating && deactivate.mutate(deactivating)}
        onClose={() => setDeactivating(null)}
      />
    </>
  );
}

function UserDialog({ target, onClose, isSelf }: { target: User | 'new' | null; onClose: () => void; isSelf: boolean }) {
  const qc = useQueryClient();
  const isNew = target === 'new';
  const [form, setForm] = useState<FormState>(EMPTY);
  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    setErrors({});
    if (target && target !== 'new') {
      setForm({ fullName: target.fullName, email: target.email, password: '', role: target.role, studentNumber: target.studentNumber ?? '', status: target.status });
    } else setForm(EMPTY);
  }, [target]);

  const save = useMutation({
    mutationFn: () => {
      if (isNew) return api.post('/users', { fullName: form.fullName, email: form.email, password: form.password, role: form.role, studentNumber: form.studentNumber || null });
      const u = target as User;
      const body: Record<string, unknown> = {};
      if (form.fullName !== u.fullName) body.fullName = form.fullName;
      if (form.email !== u.email) body.email = form.email;
      if (form.role !== u.role) body.role = form.role;
      if (form.status !== u.status) body.status = form.status;
      if ((form.studentNumber || null) !== u.studentNumber) body.studentNumber = form.studentNumber || null;
      if (form.password) body.password = form.password;
      if (!Object.keys(body).length) return Promise.resolve(null);
      return api.patch(`/users/${u.id}`, body);
    },
    onSuccess: () => {
      toast.success(isNew ? 'User created' : 'User updated');
      qc.invalidateQueries({ queryKey: ['users'] });
      onClose();
    },
    onError: (err) => setErrors(err instanceof ApiError ? { ...err.fieldErrors(), form: err.message } : { form: errorMessage(err) }),
  });

  const set = (k: keyof FormState) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));

  return (
    <Dialog
      open={!!target}
      onClose={onClose}
      title={isNew ? 'Add user' : 'Edit user'}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button loading={save.isPending} onClick={() => save.mutate()}>{isNew ? 'Create user' : 'Save changes'}</Button>
        </>
      }
    >
      {errors.form && <p className="mb-3 rounded-[var(--radius-control)] bg-bad-tint px-3 py-2 text-sm text-bad" role="alert">{errors.form}</p>}
      <div className="grid gap-4">
        <Field label="Full name" htmlFor="uf-name" error={errors.fullName} required>
          <Input id="uf-name" value={form.fullName} onChange={set('fullName')} />
        </Field>
        <Field label="Email" htmlFor="uf-email" error={errors.email} required>
          <Input id="uf-email" type="email" value={form.email} onChange={set('email')} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Role" htmlFor="uf-role" error={errors.role} required>
            <Select id="uf-role" value={form.role} onChange={set('role')} disabled={isSelf}>
              <option value="ORGANIZER">Organizer</option>
              <option value="ADMIN">Administrator</option>
              <option value="ATTENDEE">Attendee</option>
            </Select>
          </Field>
          {!isNew && (
            <Field label="Status" htmlFor="uf-status" error={errors.status}>
              <Select id="uf-status" value={form.status} onChange={set('status')} disabled={isSelf}>
                <option value="ACTIVE">Active</option>
                <option value="INACTIVE">Inactive</option>
              </Select>
            </Field>
          )}
        </div>
        <Field label="Student number" htmlFor="uf-sn" error={errors.studentNumber} hint="Optional, for attendees">
          <Input id="uf-sn" value={form.studentNumber} onChange={set('studentNumber')} />
        </Field>
        <Field label={isNew ? 'Temporary password' : 'Reset password'} htmlFor="uf-pw" error={errors.password} required={isNew} hint={isNew ? 'At least 8 characters with a letter and a number.' : 'Leave blank to keep the current password.'}>
          <Input id="uf-pw" type="password" autoComplete="new-password" value={form.password} onChange={set('password')} />
        </Field>
      </div>
    </Dialog>
  );
}
