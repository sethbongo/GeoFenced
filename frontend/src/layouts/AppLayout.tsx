import clsx from 'clsx';
import { BarChart3, CalendarDays, ClipboardCheck, LayoutDashboard, LogOut, Menu, ScrollText, Settings, UserCircle, Users, X } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../features/auth/AuthContext';
import type { Role } from '../types/api';
import { ROLE_LABEL } from '../utils/format';

interface NavItem {
  to: string;
  label: string;
  icon: ReactNode;
  roles: Role[];
}

const NAV: NavItem[] = [
  { to: '/dashboard', label: 'Dashboard', icon: <LayoutDashboard className="size-[18px]" />, roles: ['ADMIN', 'ORGANIZER'] },
  { to: '/events', label: 'Events', icon: <CalendarDays className="size-[18px]" />, roles: ['ADMIN', 'ORGANIZER'] },
  { to: '/attendance', label: 'Attendance', icon: <ClipboardCheck className="size-[18px]" />, roles: ['ADMIN', 'ORGANIZER'] },
  { to: '/reports', label: 'Reports', icon: <BarChart3 className="size-[18px]" />, roles: ['ADMIN', 'ORGANIZER'] },
  { to: '/users', label: 'Users', icon: <Users className="size-[18px]" />, roles: ['ADMIN'] },
  { to: '/audit-logs', label: 'Audit logs', icon: <ScrollText className="size-[18px]" />, roles: ['ADMIN'] },
  { to: '/settings', label: 'System settings', icon: <Settings className="size-[18px]" />, roles: ['ADMIN'] },
];

export function BrandMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden>
      <path d="M8 11 L16 6 L25 10 L24 22 L13 26 L7 20 Z" fill="none" stroke="#8DB4F0" strokeWidth="2" strokeDasharray="3 2.2" strokeLinejoin="round" />
      <circle cx="16" cy="16" r="3.2" fill="#FFFFFF" />
    </svg>
  );
}

function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  const { user } = useAuth();
  const items = NAV.filter((n) => user && n.roles.includes(user.role));
  return (
    <div className="flex h-full flex-col bg-ink text-white">
      <div className="flex items-center gap-2.5 px-5 py-5">
        <BrandMark className="size-8" />
        <div className="leading-tight">
          <p className="text-[17px] font-semibold">GeoAttend</p>
          <p className="text-xs text-white/60">Event attendance console</p>
        </div>
      </div>
      <nav className="flex-1 px-3" aria-label="Main navigation">
        <ul className="flex flex-col gap-0.5">
          {items.map((item) => (
            <li key={item.to}>
              <NavLink
                to={item.to}
                onClick={onNavigate}
                className={({ isActive }) =>
                  clsx(
                    'flex items-center gap-3 rounded-[var(--radius-control)] px-3 py-2 text-[15px] transition-colors',
                    isActive ? 'bg-white/12 font-medium text-white shadow-[inset_3px_0_0_#8DB4F0]' : 'text-white/75 hover:bg-white/8 hover:text-white',
                  )
                }
              >
                {item.icon}
                {item.label}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
      <p className="px-5 py-4 text-xs text-white/45">Times shown in Asia/Manila (UTC+08:00)</p>
    </div>
  );
}

export function AppLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);

  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[248px_1fr]">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded focus:bg-white focus:px-3 focus:py-2">
        Skip to content
      </a>
      <aside className="sticky top-0 hidden h-screen lg:block">
        <Sidebar />
      </aside>
      {open && (
        <div className="fixed inset-0 z-[1100] lg:hidden" role="dialog" aria-modal="true" aria-label="Navigation">
          <div className="absolute inset-0 bg-ink/50" onClick={() => setOpen(false)} />
          <div className="absolute inset-y-0 left-0 w-[260px]">
            <button className="absolute right-2 top-4 z-10 rounded p-1 text-white/80" onClick={() => setOpen(false)} aria-label="Close navigation">
              <X className="size-5" />
            </button>
            <Sidebar onNavigate={() => setOpen(false)} />
          </div>
        </div>
      )}
      <div className="flex min-w-0 flex-col">
        <header className="sticky top-0 z-[900] flex h-14 items-center justify-between gap-3 border-b border-rule bg-white px-4 sm:px-6">
          <button className="rounded p-1.5 text-ink lg:hidden" onClick={() => setOpen(true)} aria-label="Open navigation">
            <Menu className="size-5" />
          </button>
          <div className="hidden text-sm text-muted lg:block">University event attendance with geofenced QR verification</div>
          <div className="flex items-center gap-2">
            <NavLink to="/account" className="flex items-center gap-2 rounded-[var(--radius-control)] px-2 py-1 hover:bg-paper" aria-label="My account">
              <UserCircle className="size-6 text-ink-soft" aria-hidden />
              <span className="hidden text-right leading-tight sm:block">
                <span className="block text-sm font-medium text-ink">{user?.fullName}</span>
                <span className="block text-xs text-muted">{user ? ROLE_LABEL[user.role] : ''}</span>
              </span>
            </NavLink>
            <button
              onClick={async () => {
                await logout();
                navigate('/login');
              }}
              className="flex items-center gap-1.5 rounded-[var(--radius-control)] px-2.5 py-1.5 text-sm text-ink-soft hover:bg-paper"
            >
              <LogOut className="size-4" aria-hidden />
              <span className="hidden sm:inline">Log out</span>
            </button>
          </div>
        </header>
        <main id="main" className="mx-auto w-full max-w-[1200px] flex-1 px-4 py-6 sm:px-6 lg:py-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
