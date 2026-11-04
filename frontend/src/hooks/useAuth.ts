import { useState, useEffect, useCallback } from 'react';
import { UserSession } from '../types/auth';
import { api } from '../services/api';

const SESSION_STORAGE_KEY = 'runs_user_session';

export function useAuth() {
  const [session, setSession] = useState<UserSession | null>(() => {
    try {
      const stored = localStorage.getItem(SESSION_STORAGE_KEY);
      return stored ? JSON.parse(stored) : null;
    } catch {
      return null;
    }
  });

  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  // Validate stored session on mount
  useEffect(() => {
    let mounted = true;
    async function verify() {
      if (!session?.token) {
        if (mounted) setIsLoading(false);
        return;
      }

      try {
        const result = await api.verifySession(session.token);
        if (!result.valid && mounted) {
          localStorage.removeItem(SESSION_STORAGE_KEY);
          setSession(null);
        }
      } catch {
        if (mounted) {
          localStorage.removeItem(SESSION_STORAGE_KEY);
          setSession(null);
        }
      } finally {
        if (mounted) setIsLoading(false);
      }
    }

    verify();
    return () => {
      mounted = false;
    };
  }, []);

  const signIn = useCallback(async (name: string) => {
    setIsLoading(true);
    setError(null);
    try {
      const newSession = await api.signIn(name);
      localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(newSession));
      setSession(newSession);
      return newSession;
    } catch (err: any) {
      setError(err.message || 'Failed to sign in');
      throw err;
    } finally {
      setIsLoading(false);
    }
  }, []);

  const signOut = useCallback(async () => {
    if (session?.token) {
      await api.signOut(session.token);
    }
    localStorage.removeItem(SESSION_STORAGE_KEY);
    setSession(null);
  }, [session]);

  return {
    session,
    isAuthenticated: !!session,
    isLoading,
    error,
    signIn,
    signOut
  };
}
