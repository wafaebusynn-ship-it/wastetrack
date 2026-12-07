import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, User } from 'firebase/auth';
import { auth, googleAuthProvider } from '../lib/firebase.ts';
import { AppUser } from '../types/wastetrack.ts';

interface AuthContextValue {
  firebaseUser: User | null;
  appUser: AppUser | null;
  trackdechetsConfigured: boolean;
  loading: boolean;
  authError: string | null;
  signInWithGoogle: () => Promise<void>;
  logout: () => Promise<void>;
  apiFetch: (url: string, options?: RequestInit) => Promise<Response>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [appUser, setAppUser] = useState<AppUser | null>(null);
  const [trackdechetsConfigured, setTrackdechetsConfigured] = useState(false);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const idTokenRef = useRef<string | null>(null);

  const fetchToken = useCallback(async (user: User, forceRefresh = false) => {
    const token = await user.getIdToken(forceRefresh);
    idTokenRef.current = token;
    return token;
  }, []);

  const apiFetch = useCallback(
    async (url: string, options: RequestInit = {}) => {
      const currentUser = auth.currentUser;
      if (!currentUser) {
        throw new Error('Authentication required');
      }
      const token = idTokenRef.current || (await fetchToken(currentUser));
      const headers = new Headers(options.headers);
      headers.set('Authorization', `Bearer ${token}`);
      if (!(options.body instanceof FormData) && !headers.has('Content-Type') && options.body) {
        headers.set('Content-Type', 'application/json');
      }

      let res = await fetch(url, { ...options, headers });
      if (res.status === 401) {
        const refreshed = await fetchToken(currentUser, true);
        headers.set('Authorization', `Bearer ${refreshed}`);
        res = await fetch(url, { ...options, headers });
      }
      return res;
    },
    [fetchToken]
  );

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (!user) {
        idTokenRef.current = null;
        setAppUser(null);
        setLoading(false);
        return;
      }

      try {
        await fetchToken(user);
        const res = await fetch('/api/me', {
          headers: { Authorization: `Bearer ${idTokenRef.current}` },
        });
        if (res.ok) {
          const data = await res.json();
          setAppUser(data.user);
          setTrackdechetsConfigured(Boolean(data.trackdechetsConfigured));
        } else {
          setAuthError('Unable to verify session with server.');
        }
      } catch (err) {
        console.error('Auth sync error:', err);
        setAuthError('Authentication synchronization failed.');
      } finally {
        setLoading(false);
      }
    });

    return () => unsubscribe();
  }, [fetchToken]);

  const signInWithGoogle = async () => {
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleAuthProvider);
    } catch (err) {
      console.error('Sign-in failed:', err);
      setAuthError(err instanceof Error ? err.message : 'Google Sign-In failed.');
    }
  };

  const logout = async () => {
    idTokenRef.current = null;
    setAppUser(null);
    await signOut(auth);
  };

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        appUser,
        trackdechetsConfigured,
        loading,
        authError,
        signInWithGoogle,
        logout,
        apiFetch,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
