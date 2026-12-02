import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { api, ApiError, refreshSession, tokenStore } from '../../services/api';
import type { Role, Session, User } from '../../types/api';

interface AuthState {
  user: User | null;
  initializing: boolean;
  login: (email: string, password: string) => Promise<User>;
  logout: () => Promise<void>;
  hasRole: (...roles: Role[]) => boolean;
  setUser: (u: User) => void;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [initializing, setInitializing] = useState(true);
  const queryClient = useQueryClient();

  useEffect(() => {
    // Restore the session from the httpOnly refresh cookie after a page reload.
    refreshSession()
      .then((session) => {
        if (session && session.user.role !== 'ATTENDEE') setUser(session.user);
      })
      .finally(() => setInitializing(false));
    tokenStore.onLost(() => {
      tokenStore.set(null);
      setUser(null);
    });
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    const res = await api.post<{ data: Session }>('/auth/login', { email, password });
    if (res.data.user.role === 'ATTENDEE') {
      await api.post('/auth/logout').catch(() => undefined);
      throw new ApiError(403, 'WEB_ROLE_NOT_ALLOWED', 'The web console is for administrators and organizers. Attendees check in with the GeoAttend mobile app.');
    }
    tokenStore.set(res.data.accessToken);
    setUser(res.data.user);
    return res.data.user;
  }, []);

  const logout = useCallback(async () => {
    await api.post('/auth/logout').catch(() => undefined);
    tokenStore.set(null);
    setUser(null);
    queryClient.clear();
  }, [queryClient]);

  const value = useMemo<AuthState>(
    () => ({ user, initializing, login, logout, hasRole: (...roles) => !!user && roles.includes(user.role), setUser }),
    [user, initializing, login, logout],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
