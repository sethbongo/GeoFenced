import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { z } from 'zod';
import { Button, Field, Input } from '../components/ui';
import { useAuth } from '../features/auth/AuthContext';
import { BrandMark } from '../layouts/AppLayout';
import { errorMessage } from '../services/api';

const schema = z.object({
  email: z.string().trim().min(1, 'Enter your email address.').email('Enter a valid email address.'),
  password: z.string().min(1, 'Enter your password.'),
});
type FormValues = z.infer<typeof schema>;

export function LoginPage() {
  const { user, login, initializing } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [error, setError] = useState<string | null>(null);
  const { register, handleSubmit, formState } = useForm<FormValues>({ resolver: zodResolver(schema), defaultValues: { email: '', password: '' } });

  if (!initializing && user) return <Navigate to="/dashboard" replace />;

  const onSubmit = handleSubmit(async ({ email, password }) => {
    setError(null);
    try {
      await login(email, password);
      const from = (location.state as { from?: string } | null)?.from;
      navigate(from && from !== '/login' ? from : '/dashboard', { replace: true });
    } catch (err) {
      setError(errorMessage(err));
    }
  });

  return (
    <div className="grid min-h-screen lg:grid-cols-[1.1fr_1fr]">
      <section className="relative hidden overflow-hidden bg-ink px-12 py-14 text-white lg:flex lg:flex-col lg:justify-between">
        <div className="flex items-center gap-3">
          <BrandMark className="size-10" />
          <span className="text-xl font-semibold">GeoAttend</span>
        </div>
        <svg viewBox="0 0 400 300" className="absolute -right-10 top-24 w-[560px] opacity-90" aria-hidden>
          <path d="M60 90 L190 30 L340 80 L320 230 L150 270 L50 200 Z" fill="rgba(141,180,240,0.08)" stroke="#8DB4F0" strokeWidth="2.5" strokeDasharray="10 8" strokeLinejoin="round" />
          <circle cx="200" cy="150" r="9" fill="#fff" />
          <circle cx="200" cy="150" r="26" fill="none" stroke="#fff" strokeOpacity="0.35" strokeWidth="2" />
          <circle cx="372" cy="250" r="6" fill="#F28B82" />
        </svg>
        <div className="relative max-w-md">
          <h1 className="text-[34px] font-semibold leading-tight">Attendance that counts only when people are really there.</h1>
          <p className="mt-4 text-white/75">
            Organizers draw the venue boundary and display a QR code that changes every 30 seconds. Attendees scan it in the GeoAttend app, and the
            server confirms their location is inside the venue before recording attendance.
          </p>
        </div>
      </section>

      <section className="flex items-center justify-center px-5 py-12">
        <div className="w-full max-w-sm">
          <div className="mb-8 flex items-center gap-3 lg:hidden">
            <span className="grid size-10 place-items-center rounded-lg bg-ink">
              <BrandMark className="size-8" />
            </span>
            <span className="text-xl font-semibold">GeoAttend</span>
          </div>
          <h2 className="text-2xl font-semibold">Sign in to the console</h2>
          <p className="mt-1 text-muted">For administrators and event organizers.</p>

          <form className="mt-8 flex flex-col gap-5" onSubmit={onSubmit} noValidate>
            {error && (
              <div className="rounded-[var(--radius-control)] border border-bad/30 bg-bad-tint px-3 py-2.5 text-sm text-bad" role="alert">
                {error}
              </div>
            )}
            <Field label="Email address" htmlFor="email" error={formState.errors.email?.message}>
              <Input id="email" type="email" autoComplete="username" aria-invalid={!!formState.errors.email} {...register('email')} />
            </Field>
            <Field label="Password" htmlFor="password" error={formState.errors.password?.message}>
              <Input id="password" type="password" autoComplete="current-password" aria-invalid={!!formState.errors.password} {...register('password')} />
            </Field>
            <Button type="submit" loading={formState.isSubmitting} className="mt-1 w-full">
              Sign in
            </Button>
          </form>
          <p className="mt-8 text-sm text-muted">Attendees: use the GeoAttend mobile app to check in to events.</p>
        </div>
      </section>
    </div>
  );
}
