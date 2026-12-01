import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import { useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { toast } from 'sonner';
import { z } from 'zod';
import { Button, ErrorState, Field, Input, Loading, PageHeader, Panel, Select, Textarea } from '../components/ui';
import { useAuth } from '../features/auth/AuthContext';
import { api, ApiError, errorMessage } from '../services/api';
import type { EventItem, Paged, User } from '../types/api';
import { fromManilaParts, manilaToday, toManilaParts } from '../utils/format';

const time = z.string().regex(/^\d{2}:\d{2}$/, 'Enter a time.');
const schema = z
  .object({
    title: z.string().trim().min(3, 'Title must be at least 3 characters.').max(150),
    description: z.string().trim().min(1, 'Describe the event.').max(5000),
    category: z.string().min(1, 'Choose a category.'),
    eventDate: z.string().min(1, 'Choose the event date.'),
    startTime: time,
    endTime: time,
    attendanceOpenDate: z.string().min(1, 'Choose a date.'),
    attendanceOpenTime: time,
    attendanceCloseDate: z.string().min(1, 'Choose a date.'),
    attendanceCloseTime: time,
    venueName: z.string().trim().min(2, 'Enter the venue name.').max(150),
    venueAddress: z.string().trim().min(2, 'Enter the venue address.').max(255),
    posterUrl: z.union([z.literal(''), z.string().url('Enter a valid http(s) URL.').max(500)]),
    expectedAttendees: z.union([z.literal(''), z.coerce.number().int().min(1, 'Must be at least 1.').max(100000)]),
    qrTtlSeconds: z.coerce.number().int().min(10, 'At least 10 seconds.').max(300, 'At most 300 seconds.'),
    organizerId: z.string().optional(),
  })
  .superRefine((v, ctx) => {
    const start = new Date(`${v.eventDate}T${v.startTime}:00+08:00`).getTime();
    const end = new Date(`${v.eventDate}T${v.endTime}:00+08:00`).getTime();
    const open = new Date(`${v.attendanceOpenDate}T${v.attendanceOpenTime}:00+08:00`).getTime();
    const close = new Date(`${v.attendanceCloseDate}T${v.attendanceCloseTime}:00+08:00`).getTime();
    const H = 3600_000;
    if (end <= start) ctx.addIssue({ code: 'custom', path: ['endTime'], message: 'End time must be after the start time.' });
    if (close <= open) ctx.addIssue({ code: 'custom', path: ['attendanceCloseTime'], message: 'Attendance must close after it opens.' });
    if (open < start - 2 * H) ctx.addIssue({ code: 'custom', path: ['attendanceOpenTime'], message: 'Attendance can open at most 2 hours before the event starts.' });
    if (close > end + 2 * H) ctx.addIssue({ code: 'custom', path: ['attendanceCloseTime'], message: 'Attendance can close at most 2 hours after the event ends.' });
  });
type FormValues = z.input<typeof schema>;

const FIELD_MAP: Record<string, keyof FormValues> = {
  startTime: 'startTime',
  endTime: 'endTime',
  attendanceStart: 'attendanceOpenTime',
  attendanceEnd: 'attendanceCloseTime',
};

export default function EventFormPage() {
  const { id } = useParams();
  const isEdit = Boolean(id);
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { hasRole, user } = useAuth();
  const isAdmin = hasRole('ADMIN');

  const existing = useQuery({ queryKey: ['event', id], queryFn: () => api.get<{ data: EventItem }>(`/events/${id}`).then((r) => r.data), enabled: isEdit });
  const categories = useQuery({ queryKey: ['categories'], queryFn: () => api.get<{ data: string[] }>('/events/categories').then((r) => r.data), staleTime: Infinity });
  const organizers = useQuery({
    queryKey: ['users', 'organizers'],
    queryFn: () => api.get<Paged<User>>('/users', { role: 'ORGANIZER', status: 'ACTIVE', pageSize: 100, sortBy: 'fullName', sortOrder: 'asc' }).then((r) => r.data),
    enabled: isAdmin,
  });

  const today = manilaToday();
  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      title: '', description: '', category: '', eventDate: today, startTime: '08:00', endTime: '10:00',
      attendanceOpenDate: today, attendanceOpenTime: '07:30', attendanceCloseDate: today, attendanceCloseTime: '09:00',
      venueName: '', venueAddress: '', posterUrl: '', expectedAttendees: '', qrTtlSeconds: 30, organizerId: '',
    },
  });
  const { register, handleSubmit, formState, reset, setError } = form;
  const errors = formState.errors;

  useEffect(() => {
    const e = existing.data;
    if (!e) return;
    const s = toManilaParts(e.startTime);
    const en = toManilaParts(e.endTime);
    const o = toManilaParts(e.attendanceStart);
    const c = toManilaParts(e.attendanceEnd);
    reset({
      title: e.title, description: e.description, category: e.category, eventDate: s.date, startTime: s.time, endTime: en.time,
      attendanceOpenDate: o.date, attendanceOpenTime: o.time, attendanceCloseDate: c.date, attendanceCloseTime: c.time,
      venueName: e.venueName, venueAddress: e.venueAddress, posterUrl: e.posterUrl ?? '', expectedAttendees: e.expectedAttendees ?? '',
      qrTtlSeconds: e.qrTtlSeconds, organizerId: e.organizerId,
    });
  }, [existing.data, reset]);

  const save = useMutation({
    mutationFn: (v: z.output<typeof schema>) => {
      const body = {
        title: v.title,
        description: v.description,
        category: v.category,
        startTime: fromManilaParts(v.eventDate, v.startTime),
        endTime: fromManilaParts(v.eventDate, v.endTime),
        attendanceStart: fromManilaParts(v.attendanceOpenDate, v.attendanceOpenTime),
        attendanceEnd: fromManilaParts(v.attendanceCloseDate, v.attendanceCloseTime),
        venueName: v.venueName,
        venueAddress: v.venueAddress,
        posterUrl: v.posterUrl || null,
        expectedAttendees: v.expectedAttendees === '' ? null : v.expectedAttendees,
        qrTtlSeconds: v.qrTtlSeconds,
        ...(isAdmin && v.organizerId ? { organizerId: v.organizerId } : {}),
      };
      return isEdit ? api.patch<{ data: EventItem }>(`/events/${id}`, body) : api.post<{ data: EventItem }>('/events', body);
    },
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ['events'] });
      qc.invalidateQueries({ queryKey: ['event', res.data.id] });
      toast.success(isEdit ? 'Event saved' : 'Event created. Next, draw its venue boundary.');
      navigate(isEdit ? `/events/${res.data.id}` : `/events/${res.data.id}/geofence`);
    },
    onError: (err) => {
      if (err instanceof ApiError) {
        for (const [field, message] of Object.entries(err.fieldErrors())) {
          setError((FIELD_MAP[field] ?? field) as keyof FormValues, { message });
        }
      }
      toast.error(errorMessage(err));
    },
  });

  if (isEdit && existing.isLoading) return <Loading />;
  if (isEdit && existing.isError) return <ErrorState message={errorMessage(existing.error)} onRetry={() => existing.refetch()} />;

  const fieldProps = (name: keyof FormValues) => ({ id: name, 'aria-invalid': !!errors[name], ...register(name) });

  return (
    <>
      <PageHeader
        back={
          <Link to={isEdit ? `/events/${id}` : '/events'} className="mb-2 inline-flex items-center gap-1 text-sm text-campus hover:underline">
            <ArrowLeft className="size-4" aria-hidden /> {isEdit ? 'Back to event' : 'Back to events'}
          </Link>
        }
        title={isEdit ? 'Edit event' : 'Create event'}
        description="All times are Philippine time (Asia/Manila). New events start as drafts; publish them after drawing the venue boundary."
      />
      <form onSubmit={handleSubmit((v) => save.mutate(v as z.output<typeof schema>))} noValidate className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <div className="flex flex-col gap-6">
          <Panel title="Event information">
            <div className="grid gap-5">
              <Field label="Title" htmlFor="title" error={errors.title?.message} required>
                <Input {...fieldProps('title')} />
              </Field>
              <Field label="Description" htmlFor="description" error={errors.description?.message} required>
                <Textarea {...fieldProps('description')} />
              </Field>
              <div className="grid gap-5 sm:grid-cols-2">
                <Field label="Category" htmlFor="category" error={errors.category?.message} required>
                  <Select {...fieldProps('category')}>
                    <option value="">Choose a category</option>
                    {categories.data?.map((c) => (
                      <option key={c}>{c}</option>
                    ))}
                  </Select>
                </Field>
                <Field label="Poster image URL" htmlFor="posterUrl" error={errors.posterUrl?.message} hint="Optional">
                  <Input type="url" placeholder="https://" {...fieldProps('posterUrl')} />
                </Field>
              </div>
            </div>
          </Panel>

          <Panel title="Schedule">
            <div className="grid gap-5 sm:grid-cols-3">
              <Field label="Event date" htmlFor="eventDate" error={errors.eventDate?.message} required>
                <Input type="date" {...fieldProps('eventDate')} />
              </Field>
              <Field label="Starts" htmlFor="startTime" error={errors.startTime?.message} required>
                <Input type="time" {...fieldProps('startTime')} />
              </Field>
              <Field label="Ends" htmlFor="endTime" error={errors.endTime?.message} required>
                <Input type="time" {...fieldProps('endTime')} />
              </Field>
            </div>
            <h3 className="mb-3 mt-6 text-sm font-semibold text-ink">Attendance window</h3>
            <p className="-mt-2 mb-4 text-sm text-muted">Attendees can check in only between these times. QR codes are generated only inside this window.</p>
            <div className="grid gap-5 sm:grid-cols-2">
              <div className="grid grid-cols-2 gap-3">
                <Field label="Opens on" htmlFor="attendanceOpenDate" error={errors.attendanceOpenDate?.message} required>
                  <Input type="date" {...fieldProps('attendanceOpenDate')} />
                </Field>
                <Field label="at" htmlFor="attendanceOpenTime" error={errors.attendanceOpenTime?.message} required>
                  <Input type="time" {...fieldProps('attendanceOpenTime')} />
                </Field>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Closes on" htmlFor="attendanceCloseDate" error={errors.attendanceCloseDate?.message} required>
                  <Input type="date" {...fieldProps('attendanceCloseDate')} />
                </Field>
                <Field label="at" htmlFor="attendanceCloseTime" error={errors.attendanceCloseTime?.message} required>
                  <Input type="time" {...fieldProps('attendanceCloseTime')} />
                </Field>
              </div>
            </div>
          </Panel>

          <Panel title="Venue">
            <div className="grid gap-5 sm:grid-cols-2">
              <Field label="Venue name" htmlFor="venueName" error={errors.venueName?.message} required>
                <Input placeholder="e.g. University Gymnasium" {...fieldProps('venueName')} />
              </Field>
              <Field label="Venue address" htmlFor="venueAddress" error={errors.venueAddress?.message} required>
                <Input placeholder="Building, campus, city" {...fieldProps('venueAddress')} />
              </Field>
            </div>
          </Panel>
        </div>

        <div className="flex flex-col gap-6">
          <Panel title="Check-in settings">
            <div className="grid gap-5">
              <Field label="QR code validity (seconds)" htmlFor="qrTtlSeconds" error={errors.qrTtlSeconds?.message} hint="Each QR code expires after this many seconds and is replaced automatically. Default 30.">
                <Input type="number" min={10} max={300} {...fieldProps('qrTtlSeconds')} />
              </Field>
              <Field label="Expected attendees" htmlFor="expectedAttendees" error={errors.expectedAttendees?.message} hint="Optional. Used to compute the attendance percentage.">
                <Input type="number" min={1} {...fieldProps('expectedAttendees')} />
              </Field>
              {isAdmin && (
                <Field label="Assigned organizer" htmlFor="organizerId" hint="Leave as yourself or assign an organizer.">
                  <Select {...fieldProps('organizerId')}>
                    <option value="">{user?.fullName} (you)</option>
                    {organizers.data?.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.fullName}
                      </option>
                    ))}
                  </Select>
                </Field>
              )}
            </div>
          </Panel>
          <div className="flex gap-2">
            <Button type="submit" loading={save.isPending} className="flex-1">
              {isEdit ? 'Save changes' : 'Create event'}
            </Button>
            <Button variant="secondary" onClick={() => navigate(-1)}>
              Cancel
            </Button>
          </div>
        </div>
      </form>
    </>
  );
}
