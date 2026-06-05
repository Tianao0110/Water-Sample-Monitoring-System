import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

if (!url || !key) {
  console.warn(
    '[supabase] env vars missing — set VITE_SUPABASE_URL and ' +
      'VITE_SUPABASE_ANON_KEY in .env.local (and in Vercel for deploys). ' +
      'The app will fall back to localStorage-only mode.',
  );
}

// Use placeholder so the module loads even when env is missing.
// Any real query will fail with a clear network error in that case.
export const supabase = createClient(
  url || 'http://placeholder.invalid',
  key || 'placeholder',
);

// Phase 2.3.c2 — throwaway client used by the admin invite flow.
// supabase.auth.signUp() in supabase-js has the side effect of swapping
// the active session to the newly-created user; that would silently sign
// the admin out mid-form. Giving the invite path its own auth instance
// with persistSession:false keeps the signUp's session in memory only
// (no localStorage write), leaving the main `supabase` singleton's
// admin session untouched.
export const inviteSupabase = createClient(
  url || 'http://placeholder.invalid',
  key || 'placeholder',
  {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  },
);

export const isSupabaseConfigured = Boolean(url && key);
