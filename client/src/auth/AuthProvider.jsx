import { useCallback, useEffect, useMemo, useState } from 'react';
import { api, refreshSession, setAccessToken, setSessionEndedHandler } from '@/lib/api';
import { AuthContext } from './context';

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [status, setStatus] = useState('loading'); // loading | authenticated | anonymous

  const startSession = useCallback(({ accessToken, user: u }) => {
    setAccessToken(accessToken);
    setUser(u);
    setStatus('authenticated');
  }, []);

  const endSession = useCallback(() => {
    setAccessToken(null);
    setUser(null);
    setStatus('anonymous');
  }, []);

  // Restore the session from the refresh cookie when the app loads.
  useEffect(() => {
    setSessionEndedHandler(endSession);
    refreshSession().then((data) => (data ? startSession(data) : endSession()));
  }, [startSession, endSession]);

  const logout = useCallback(async () => {
    try {
      await api('/auth/logout', { method: 'POST', auth: false });
    } finally {
      endSession();
    }
  }, [endSession]);

  const value = useMemo(
    () => ({
      user,
      status,
      isAuthenticated: status === 'authenticated',
      hasRole: (role) => Boolean(user?.roles?.includes(role)),
      startSession,
      updateUser: setUser,
      logout,
    }),
    [user, status, startSession, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
