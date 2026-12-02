import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Button, ErrorState, Field, Input, Loading, PageHeader, Panel } from '../components/ui';
import { api, ApiError, errorMessage } from '../services/api';
import type { Settings } from '../types/api';
import { fmtDateTime } from '../utils/format';

type NumKey = 'defaultQrTtlSeconds' | 'defaultGpsAccuracyLimit' | 'maxLocationAgeSeconds' | 'maxClockSkewSeconds' | 'attendanceRetentionDays';

const FIELDS: { key: NumKey; label: string; hint: string; min: number; max: number }[] = [
  { key: 'defaultQrTtlSeconds', label: 'Default QR code validity (seconds)', hint: 'Applied to new events. 10–300.', min: 10, max: 300 },
  { key: 'defaultGpsAccuracyLimit', label: 'Default GPS accuracy limit (meters)', hint: 'Applied to new venue boundaries. 5–200.', min: 5, max: 200 },
  { key: 'maxLocationAgeSeconds', label: 'Maximum location age (seconds)', hint: 'Readings older than this are rejected as outdated. 10–600.', min: 10, max: 600 },
  { key: 'maxClockSkewSeconds', label: 'Allowed phone clock difference (seconds)', hint: 'Tolerance for readings dated in the future. 0–300.', min: 0, max: 300 },
  { key: 'attendanceRetentionDays', label: 'Keep precise coordinates for (days)', hint: 'After this, latitude and longitude are erased; attendance outcomes are kept. 30–3650.', min: 30, max: 3650 },
];

export default function SettingsPage() {
  const qc = useQueryClient();
  const settings = useQuery({ queryKey: ['settings'], queryFn: () => api.get<{ data: Settings }>('/settings').then((r) => r.data) });
  const [form, setForm] = useState<Settings | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  useEffect(() => {
    if (settings.data) setForm(settings.data);
  }, [settings.data]);

  const save = useMutation({
    mutationFn: (s: Settings) => {
      const { updatedAt: _u, ...rest } = s as Settings & { id?: number };
      delete (rest as { id?: number }).id;
      return api.patch<{ data: Settings }>('/settings', rest);
    },
    onSuccess: (res) => {
      qc.setQueryData(['settings'], res.data);
      setErrors({});
      toast.success('Settings saved');
    },
    onError: (err) => {
      setErrors(err instanceof ApiError ? err.fieldErrors() : {});
      toast.error(errorMessage(err));
    },
  });

  const retention = useMutation({
    mutationFn: () => api.post<{ data: { records: number; attempts: number } }>('/settings/retention/run'),
    onSuccess: (res) => toast.success(`Coordinates erased from ${res.data.records} records and ${res.data.attempts} attempts`),
    onError: (err) => toast.error(errorMessage(err)),
  });

  if (settings.isLoading || !form) return <Loading />;
  if (settings.isError) return <ErrorState message={errorMessage(settings.error)} onRetry={() => settings.refetch()} />;

  return (
    <>
      <PageHeader title="System settings" description={`Verification rules used for every check-in. Last changed ${fmtDateTime(settings.data!.updatedAt)}.`} />
      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <Panel title="Check-in verification">
          <form className="grid gap-5 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); save.mutate(form); }} noValidate>
            {FIELDS.map((f) => (
              <Field key={f.key} label={f.label} htmlFor={f.key} hint={f.hint} error={errors[f.key]}>
                <Input id={f.key} type="number" min={f.min} max={f.max} value={form[f.key]} onChange={(e) => setForm({ ...form, [f.key]: Number(e.target.value) })} />
              </Field>
            ))}
            <div className="flex items-start gap-3 sm:col-span-2">
              <input id="mock" type="checkbox" className="mt-1 size-4 accent-campus" checked={form.rejectMockLocations} onChange={(e) => setForm({ ...form, rejectMockLocations: e.target.checked })} />
              <label htmlFor="mock" className="text-sm">
                <span className="font-medium">Reject check-ins when the phone reports a mock location</span>
                <span className="block text-muted">Android reports when a location comes from a mock-location app. When off, such check-ins are accepted but flagged for review.</span>
              </label>
            </div>
            <div className="sm:col-span-2">
              <Button type="submit" loading={save.isPending}>Save settings</Button>
            </div>
          </form>
        </Panel>
        <Panel title="Data retention">
          <p className="text-sm text-muted">Precise check-in coordinates older than {form.attendanceRetentionDays} days are erased automatically every day (Data Privacy Act of 2012). You can also run it now.</p>
          <Button className="mt-4" variant="secondary" loading={retention.isPending} onClick={() => retention.mutate()}>Run retention now</Button>
        </Panel>
      </div>
    </>
  );
}
