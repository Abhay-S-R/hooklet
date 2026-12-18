import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { getCurrentUser, login as loginRequest, register as registerRequest } from '../api/auth';
import { setUnauthorizedHandler } from '../api/client';

const STORAGE_KEY = 'hooklet.session';
const AuthContext = createContext(null);

function readSession() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    return saved?.token && saved?.user ? saved : null;
  } catch (_error) {
    return null;
  }
}

export function AuthProvider({ children }) {
  const [session, setSession] = useState(readSession);
  const [ready, setReady] = useState(false);

  const logout = useCallback(() => {
    localStorage.removeItem(STORAGE_KEY);
    setSession(null);
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(logout);
    return () => setUnauthorizedHandler(null);
  }, [logout]);

  useEffect(() => {
    let active = true;
    const token = session?.token;
    if (!token) {
      setReady(true);
      return () => {
        active = false;
      };
    }

    setReady(false);
    getCurrentUser(token)
      .then(({ user }) => {
        if (active) {
          const next = { token, user };
          localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
          setSession(next);
        }
      })
      .catch(() => {
        if (active) logout();
      })
      .finally(() => {
        if (active) setReady(true);
      });

    return () => {
      active = false;
    };
  }, [logout, session?.token]);

  const establishSession = useCallback((next) => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    setSession(next);
  }, []);

  const login = useCallback(
    async (credentials) => {
      const next = await loginRequest(credentials);
      establishSession(next);
      return next;
    },
    [establishSession],
  );

  const register = useCallback(
    async (credentials) => {
      const next = await registerRequest(credentials);
      establishSession(next);
      return next;
    },
    [establishSession],
  );

  const value = useMemo(
    () => ({
      user: session?.user || null,
      token: session?.token || null,
      ready,
      login,
      register,
      logout,
    }),
    [session, ready, login, register, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside AuthProvider');
  return context;
}
