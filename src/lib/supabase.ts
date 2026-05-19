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

export const isSupabaseConfigured = Boolean(url && key);
