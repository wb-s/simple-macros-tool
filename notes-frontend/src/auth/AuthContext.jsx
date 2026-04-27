import { createContext, useContext, useEffect, useState } from 'react';
import { supabase } from './supabaseClient.js';
import { api } from '../api.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(undefined); // undefined = loading, null = not logged in
  const [session, setSession] = useState(null);
  const [recoveryMode, setRecoveryMode] = useState(false);

  useEffect(() => {
    if (!supabase) {
      // Dev bypass: set a fake user so the app loads without Supabase
      if (import.meta.env.VITE_DEV_BYPASS_AUTH === 'true') {
        setUser({ id: '00000000-0000-0000-0000-000000000001', email: 'dev@local' });
      } else {
        setUser(null);
      }
      return;
    }

    // onAuthStateChange fires INITIAL_SESSION on subscribe with the current
    // session (or null), covering the initial load without a separate getSession()
    // call. Using both was a race condition: getSession() could resolve with null
    // before URL-based tokens were processed, briefly setting user=null and
    // unmounting AppShell, then SIGNED_IN would remount it — causing loadAll
    // and onboarding_setup to run twice concurrently.
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      setSession(session);
      setUser(session?.user ?? null);
      if (event === 'PASSWORD_RECOVERY') setRecoveryMode(true);
    });

    return () => subscription.unsubscribe();
  }, []);

  function getToken() {
    return session?.access_token ?? null;
  }

  async function signIn(email, password) {
    if (!supabase) throw new Error('Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in your .env file.');
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) throw error;
  }

  async function signUp(email, password) {
    if (!supabase) throw new Error('Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in your .env file.');
    const { error } = await supabase.auth.signUp({ email, password });
    if (error) throw error;
  }

  async function signInWithGitHub() {
    if (!supabase) throw new Error('Supabase is not configured.');
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'github',
      options: { redirectTo: import.meta.env.VITE_FRONTEND_URL ?? window.location.origin },
    });
    if (error) throw error;
  }

  async function updatePassword(newPassword) {
    if (!supabase) throw new Error('Supabase is not configured.');
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    if (error) throw error;
    setRecoveryMode(false);
  }

  async function resetPassword(email) {
    if (!supabase) throw new Error('Supabase is not configured.');
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${import.meta.env.VITE_FRONTEND_URL ?? window.location.origin}/reset-password`,
    });
    if (error) throw error;
  }

  async function deleteAccount() {
    await api.deleteAccount();
    // Sign out locally to clear the JWT from memory and localStorage.
    // The token is still technically valid until expiry, so this must
    // happen immediately after deletion.
    if (supabase) await supabase.auth.signOut();
  }

  async function signOut() {
    if (!supabase) return;
    const { error } = await supabase.auth.signOut();
    if (error) throw error;
  }

  return (
    <AuthContext.Provider value={{ user, session, recoveryMode, getToken, signIn, signUp, signInWithGitHub, resetPassword, updatePassword, deleteAccount, signOut }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
