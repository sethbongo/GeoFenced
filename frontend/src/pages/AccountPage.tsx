import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { Button, Field, Input, PageHeader, Panel } from '../components/ui';
import { useAuth } from '../features/auth/AuthContext';
import { api, ApiError, errorMessage } from '../services/api';
import type { User } from '../types/api';
import { fmtDateTime, ROLE_LABEL } from '../utils/format';

export default function AccountPage() {
  const { user, setUser, logout } = useAuth();
  const navigate = useNavigate();
  const [fullName, setFullName] = useState(user?.fullName ?? '');
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [pwError, setPwError] = useState<string | null>(null);

  const saveProfile = useMutation({
    mutationFn: () => api.patch<{ data: User }>('/auth/me', { fullName }),
    onSuccess: (res) => {
      setUser(res.data);
      toast.success('Profile saved');
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  const changePassword = useMutation({
    mutationFn: () => api.post('/auth/change-password', { currentPassword: current, newPassword: next }),
    onSuccess: async () => {
      toast.success('Password changed. Sign in again with your new password.');
      await logout();
      navigate('/login');
    },
    onError: (err) => setPwError(err instanceof ApiError ? (err.details[0]?.message ?? err.message) : errorMessage(err)),
  });

  return (
    <>
      <PageHeader title="My account" description={user ? `${ROLE_LABEL[user.role]}, last sign-in ${fmtDateTime(user.lastLoginAt)}` : undefined} />
      <div className="grid gap-6 lg:grid-cols-2">
        <Panel title="Profile">
          <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); saveProfile.mutate(); }}>
            <Field label="Full name" htmlFor="me-name"><Input id="me-name" value={fullName} onChange={(e) => setFullName(e.target.value)} /></Field>
            <Field label="Email" htmlFor="me-email" hint="Ask an administrator to change your email."><Input id="me-email" value={user?.email ?? ''} disabled /></Field>
            <div><Button type="submit" loading={saveProfile.isPending} disabled={fullName.trim().length < 2}>Save profile</Button></div>
          </form>
        </Panel>
        <Panel title="Change password">
          <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); setPwError(null); changePassword.mutate(); }}>
            {pwError && <p className="rounded-[var(--radius-control)] bg-bad-tint px-3 py-2 text-sm text-bad" role="alert">{pwError}</p>}
            <Field label="Current password" htmlFor="pw-current"><Input id="pw-current" type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} /></Field>
            <Field label="New password" htmlFor="pw-new" hint="At least 8 characters with a letter and a number. You will be signed out everywhere."><Input id="pw-new" type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} /></Field>
            <div><Button type="submit" loading={changePassword.isPending} disabled={!current || next.length < 8}>Change password</Button></div>
          </form>
        </Panel>
      </div>
    </>
  );
}
