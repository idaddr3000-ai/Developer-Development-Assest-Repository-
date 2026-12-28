import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut as firebaseSignOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { auth, db, googleProvider } from '../lib/firebase';
import { clampStr, LIMITS } from '../lib/validation';

interface AuthContextValue {
  user: User | null;
  authReady: boolean;
  signingIn: boolean;
  authError: string | null;
  authNotice: string | null;
  clearAuthMessages: () => void;
  signInWithGoogle: () => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  signUpWithEmail: (displayName: string, email: string, password: string) => Promise<void>;
  sendPasswordReset: (email: string) => Promise<void>;
  resendVerificationEmail: () => Promise<void>;
  refreshVerificationStatus: () => Promise<boolean>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function formatAuthError(error: unknown): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code)
      : '';
  const raw = error instanceof Error ? error.message : 'Authentication failed.';

  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Incorrect email or password. Try again or reset your password.';
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Switch to Sign In instead.';
    case 'auth/weak-password':
      return 'Password must be at least 6 characters long.';
    case 'auth/invalid-email':
      return 'Enter a valid email address.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a moment and try again.';
    case 'auth/operation-not-allowed':
      return 'Email/Password sign-in is not enabled yet. In Firebase Console → Authentication → Sign-in method, turn on Email/Password (or use Continue with Google).';
    case 'auth/popup-blocked':
      return 'Sign-in popup was blocked by the browser. Allow popups or use email sign-in.';
    case 'auth/network-request-failed':
      return 'Network error while signing in. Check your connection and try again.';
    default:
      return raw.replace(/^Firebase:\s*/i, '').replace(/\s*\(auth\/[^)]+\)\.?$/i, '');
  }
}

async function syncUserDocuments(user: User) {
  // Firestore write rules require email_verified == true; skip silently until verified.
  if (!user.emailVerified) return;

  const displayName = clampStr(
    user.displayName?.trim() || user.email?.split('@')[0] || 'Unity Developer',
    LIMITS.DISPLAY_NAME_MAX
  );
  const photoURL = clampStr(user.photoURL || '', 500);
  const email = user.email || '';

  const privateRef = doc(db, 'users', user.uid);
  const publicRef = doc(db, 'profiles', user.uid);

  try {
    const privateSnap = await getDoc(privateRef);
    if (!privateSnap.exists()) {
      await setDoc(privateRef, {
        uid: user.uid,
        email,
        displayName,
        photoURL,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(
        privateRef,
        {
          displayName,
          photoURL,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
    }
  } catch (error) {
    console.warn('Could not sync private user profile:', error);
  }

  try {
    const publicSnap = await getDoc(publicRef);
    if (!publicSnap.exists()) {
      await setDoc(publicRef, {
        uid: user.uid,
        displayName,
        photoURL,
        unityVersion: 'Unity 6 (6000.0)',
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    console.warn('Could not sync public developer profile:', error);
  }
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (nextUser) {
        void syncUserDocuments(nextUser);
      }
    });
    return unsubscribe;
  }, []);

  const clearAuthMessages = () => {
    setAuthError(null);
    setAuthNotice(null);
  };

  const signInWithGoogle = async () => {
    setSigningIn(true);
    clearAuthMessages();
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Sign-in failed.';
      if (!msg.includes('popup-closed-by-user') && !msg.includes('cancelled-popup-request')) {
        setAuthError(formatAuthError(error));
      }
    } finally {
      setSigningIn(false);
    }
  };

  const signInWithEmail = async (email: string, password: string) => {
    setSigningIn(true);
    clearAuthMessages();
    try {
      const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
      if (!cred.user.emailVerified) {
        setAuthNotice('Check your inbox to verify your email before creating or editing shared projects.');
      }
    } catch (error) {
      setAuthError(formatAuthError(error));
    } finally {
      setSigningIn(false);
    }
  };

  const signUpWithEmail = async (displayName: string, email: string, password: string) => {
    setSigningIn(true);
    clearAuthMessages();
    try {
      const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
      const safeName = clampStr(displayName.trim() || email.split('@')[0] || 'Unity Developer', LIMITS.DISPLAY_NAME_MAX);
      await updateProfile(cred.user, { displayName: safeName });
      try {
        await sendEmailVerification(cred.user);
        setAuthNotice('Account created! Verify the link sent to your email so you can create and share projects.');
      } catch {
        setAuthNotice('Account created! Tap Resend Verification inside the app to verify your email.');
      }
    } catch (error) {
      setAuthError(formatAuthError(error));
    } finally {
      setSigningIn(false);
    }
  };

  const sendPasswordReset = async (email: string) => {
    const trimmed = email.trim();
    if (!trimmed) {
      setAuthError('Enter your email address first so we can send a reset link.');
      return;
    }
    setSigningIn(true);
    clearAuthMessages();
    try {
      await sendPasswordResetEmail(auth, trimmed);
      setAuthNotice(`Password reset link sent to ${trimmed}. Check your inbox and spam folder.`);
    } catch (error) {
      setAuthError(formatAuthError(error));
    } finally {
      setSigningIn(false);
    }
  };

  const resendVerificationEmail = async () => {
    if (!auth.currentUser) return;
    await sendEmailVerification(auth.currentUser);
  };

  const refreshVerificationStatus = async (): Promise<boolean> => {
    if (!auth.currentUser) return false;
    await auth.currentUser.reload();
    await auth.currentUser.getIdToken(true);
    const refreshed = auth.currentUser;
    setUser(refreshed ? ({ ...refreshed } as User) : null);
    if (refreshed?.emailVerified) {
      await syncUserDocuments(refreshed);
      return true;
    }
    return false;
  };

  const signOut = async () => {
    clearAuthMessages();
    await firebaseSignOut(auth);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        authReady,
        signingIn,
        authError,
        authNotice,
        clearAuthMessages,
        signInWithGoogle,
        signInWithEmail,
        signUpWithEmail,
        sendPasswordReset,
        resendVerificationEmail,
        refreshVerificationStatus,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider.');
  return ctx;
}
