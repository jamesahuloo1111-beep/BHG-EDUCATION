import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { auth, googleProvider, isFirebaseConfigured } from '../firebase';
import { ensureFirestoreUserProfile } from '../lib/firestoreSync';
import { useAuth } from './AuthContext';

interface FirebaseContextValue {
  firebaseUser: User | null;
  isAuthReady: boolean;
  isFirebaseConfigured: boolean;
  syncError: string;
  connectGoogleSync: () => Promise<void>;
  disconnectGoogleSync: () => Promise<void>;
}

const FirebaseContext = createContext<FirebaseContextValue>({
  firebaseUser: null,
  isAuthReady: true,
  isFirebaseConfigured: false,
  syncError: '',
  connectGoogleSync: async () => {},
  disconnectGoogleSync: async () => {},
});

export const FirebaseProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user: bhgUser } = useAuth();
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [isAuthReady, setIsAuthReady] = useState<boolean>(!isFirebaseConfigured);
  const [syncError, setSyncError] = useState<string>('');

  useEffect(() => {
    if (!auth) {
      setFirebaseUser(null);
      setIsAuthReady(true);
      return;
    }

    const unsubscribe = onAuthStateChanged(
      auth,
      (fbUser) => {
        setFirebaseUser(fbUser);
        setIsAuthReady(true);
      },
      (err) => {
        setSyncError(err.message || 'Unable to verify Firebase authentication status.');
        setIsAuthReady(true);
      }
    );

    return unsubscribe;
  }, []);

  useEffect(() => {
    if (!firebaseUser || !firebaseUser.emailVerified || !bhgUser) return;
    ensureFirestoreUserProfile(bhgUser).catch((err) => {
      console.warn('Firestore profile sync skipped:', err instanceof Error ? err.message : String(err));
    });
  }, [firebaseUser, bhgUser]);

  const connectGoogleSync = useCallback(async () => {
    if (!isFirebaseConfigured || !auth || !googleProvider) {
      setSyncError(
        'Firestore Cloud Sync is currently inactive because Firebase configuration has not been added to this environment.'
      );
      return;
    }

    setSyncError('');
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const code = typeof err === 'object' && err && 'code' in err ? String((err as { code?: unknown }).code) : '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        return;
      }
      if (code === 'auth/popup-blocked') {
        setSyncError('Pop-up was blocked by your browser. Please allow pop-ups for this site and try again.');
        return;
      }
      setSyncError(err instanceof Error ? err.message : 'Unable to enable Firestore Cloud Sync.');
    }
  }, []);

  const disconnectGoogleSync = useCallback(async () => {
    if (!auth) {
      setFirebaseUser(null);
      setSyncError('');
      return;
    }
    setSyncError('');
    try {
      await signOut(auth);
    } catch (err) {
      setSyncError(err instanceof Error ? err.message : 'Unable to disconnect Firestore Cloud Sync.');
    }
  }, []);

  return (
    <FirebaseContext.Provider
      value={{
        firebaseUser,
        isAuthReady,
        isFirebaseConfigured,
        syncError,
        connectGoogleSync,
        disconnectGoogleSync,
      }}
    >
      {children}
    </FirebaseContext.Provider>
  );
};

export function useFirebase(): FirebaseContextValue {
  return useContext(FirebaseContext);
}
