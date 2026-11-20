import { supabase, inviteSupabase } from '@/lib/supabase';
import { fetchAllPages } from './paginate';
import type { User, Role, AccountStatus } from './types';

// PROFILE_COLUMNS deliberately excludes pwd_hash. With Phase 2.3 Supabase
// Auth owning passwords, the client has no legitimate use for that column
// and pulling it down on every list/lookup re-introduces a credential leak
// (PR review #1, wave 3). The column is slated for removal entirely in
// Phase 2.3.e; until then, this constant is the chokepoint that keeps it
// out of the browser.
const PROFILE_COLUMNS = 'id, email, first_name, last_name, role, account_status, created_at' as const;

interface UserRow {
  id: string;
  email: string;
  first_name: string;
  last_name: string;
  role: Role;
  account_status: AccountStatus;
  created_at: string;
}

function fromRow(r: UserRow): User {
  return {
    id: r.id,
    email: r.email,
    firstName: r.first_name,
    lastName: r.last_name,
    role: r.role,
    accountStatus: r.account_status,
    createdAt: r.created_at,
  };
}

// Returns the profile fields of every user. pwd_hash is NOT selected —
// since Phase 2.3.b login goes through supabase.auth.signInWithPassword,
// the client has no reason to see that column, and selecting it would
// leak plaintext credentials to any browser the anon key reaches. The
// column will be dropped from the schema entirely in Phase 2.3.e.
export async function listUsers(): Promise<User[]> {
  const rows = await fetchAllPages<UserRow>((from, to) =>
    supabase
      .from('users')
      .select(PROFILE_COLUMNS)
      .order('created_at', { ascending: true })
      .order('id', { ascending: true })
      .range(from, to),
  );
  return rows.map(fromRow);
}

// Look up the profile row for a freshly-authenticated session, keyed by
// the email from Supabase's auth.users (which is what the user typed at
// the login form). Returns null if there is no matching public.users
// row — Phase 2.3.b's auth subscription treats that as "profile missing,
// sign the session back out" rather than dropping the user into a half-
// configured app. Uses maybeSingle() so the call distinguishes "no row"
// (return null) from "two rows" (throw — should never happen because
// email is UNIQUE in the schema).
export async function findUserByEmail(email: string): Promise<User | null> {
  const { data, error } = await supabase
    .from('users')
    .select(PROFILE_COLUMNS)
    .eq('email', email)
    .maybeSingle();
  if (error) throw error;
  return data ? fromRow(data as UserRow) : null;
}

// Write side — translate camelCase back to snake_case row shape. After
// Phase 2.3.e the schema has no pwd_hash column at all (Supabase Auth
// owns credentials in auth.users.encrypted_password), so toRow emits
// only the profile fields that public.users still carries.
function toRow(u: User): UserRow {
  return {
    id: u.id,
    email: u.email,
    first_name: u.firstName,
    last_name: u.lastName,
    role: u.role,
    account_status: u.accountStatus ?? 'PENDING',
    created_at: u.createdAt,
  };
}

// Insert a brand-new public.users row directly. After Phase 2.3.d the
// users RLS policy blocks this path for any client (authenticated or
// not) — the only legitimate way to land a row in public.users is the
// on_auth_user_created trigger fired by an auth.users insert. This
// helper is kept for future use by a service-role context (e.g. the
// Phase 2.3.c2 Edge Function invite flow); the in-app UserPg no longer
// calls it. Calling from a browser session will return a Postgres
// 42501 (permission denied) error.
export async function createUser(u: User): Promise<void> {
  const { error } = await supabase.from('users').insert(toRow(u));
  if (error) throw error;
}

// Patch a subset of profile fields on an existing user. Used by role
// changes, name/email edits, and deactivation. Password changes go
// through Supabase Auth directly (admin uses dashboard, or a future
// supabase.auth.resetPasswordForEmail flow) — they no longer touch
// this row.
export async function updateUser(
  userId: string,
  patch: Partial<Omit<User, 'id' | 'createdAt'>>,
): Promise<void> {
  const row: Record<string, unknown> = {};
  if (patch.email !== undefined) row.email = patch.email;
  if (patch.firstName !== undefined) row.first_name = patch.firstName;
  if (patch.lastName !== undefined) row.last_name = patch.lastName;
  if (patch.role !== undefined) row.role = patch.role;
  if (patch.accountStatus !== undefined) row.account_status = patch.accountStatus;
  if (Object.keys(row).length === 0) return;
  const { error } = await supabase.from('users').update(row).eq('id', userId);
  if (error) throw error;
}

// Phase 2.3.f — per-email cooldown for password reset emails. Mirrors
// Supabase's server-side default (60s per email) so the user gets a
// clear local "wait Xs" message instead of a cryptic Supabase rate-limit
// error after a wasted round-trip. Both the LoginPg Forgot dialog and
// the UserPg admin Reset button share this localStorage-backed lock,
// so abusing one path doesn't free up the other for the same target.
export const RESET_COOLDOWN_SECONDS = 60;
const RESET_KEY = (email: string) => `lims_reset_sent_${email.toLowerCase().trim()}`;

export function getResetCooldownRemaining(email: string): number {
  if (!email.trim()) return 0;
  try {
    const stored = localStorage.getItem(RESET_KEY(email));
    if (!stored) return 0;
    const lastMs = parseInt(stored, 10);
    if (!isFinite(lastMs)) return 0;
    const elapsed = Math.floor((Date.now() - lastMs) / 1000);
    return Math.max(0, RESET_COOLDOWN_SECONDS - elapsed);
  } catch {
    return 0;
  }
}

export function markResetSent(email: string): void {
  try {
    localStorage.setItem(RESET_KEY(email), String(Date.now()));
  } catch {
    /* localStorage blocked / full — non-fatal, cooldown just won't engage */
  }
}

// Phase 2.3.f — password reset. Wraps supabase.auth.resetPasswordForEmail.
// Supabase sends a magic link to the email; clicking it lands the user back
// on `redirectTo` (defaults to the current origin) with a fragment that
// supabase-js converts into a PASSWORD_RECOVERY event. App.tsx listens for
// that event and routes the user to the RecoveryPg "set new password" form.
//
// The redirectTo URL must be on the Supabase project's allowed list:
//   Dashboard → Authentication → URL Configuration
//     Site URL: production origin (e.g. https://your-app.vercel.app)
//     Additional Redirect URLs: http://localhost:5173 for dev
// A mis-configured Site URL silently breaks the email link.
export async function sendPasswordReset(
  email: string,
  redirectTo?: string,
): Promise<void> {
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: redirectTo ?? window.location.origin,
  });
  if (error) throw error;
}

// Phase 2.3.c2 — admin-driven account creation.
//
// Two-step flow:
//   1. inviteSupabase (a persistSession:false client) signs up the new
//      user. auth.users INSERT fires on_auth_user_created, which writes
//      the public.users row with first_name / last_name lifted from the
//      signUp metadata. The throwaway client keeps the admin's session
//      intact — without it, signUp would swap the admin out for the
//      brand-new user.
//   2. The main client (admin's authenticated session) follows up with
//      updateUser to flip the account to ACTIVE (Phase 2.3.g: the trigger
//      now lands it PENDING) and, if ADMIN/SUPER_ADMIN was requested, to
//      promote in the same call. The trigger DELIBERATELY ignores any
//      role in metadata because the anon key is in the browser bundle —
//      anyone could otherwise self-promote via
//      signUp({ data: { role: 'SUPER_ADMIN' }}). Both the activation and
//      the promotion are gated by the users_update RLS policy (ADMIN+).
//
// Returns the new user's id. Throws on duplicate email, weak password
// (Supabase default min is 6 chars), or RLS denial on the promotion step.
export async function inviteUser(
  email: string,
  password: string,
  firstName: string,
  lastName: string,
  role: Role,
): Promise<string> {
  const { data, error } = await inviteSupabase.auth.signUp({
    email,
    password,
    options: { data: { first_name: firstName, last_name: lastName } },
  });
  if (error) throw error;
  const newId = data.user?.id;
  if (!newId) throw new Error('signUp returned no user id');
  // Phase 2.3.g — the trigger lands every new auth user at
  // account_status='PENDING', role='STAFF'. An admin invite is an
  // explicit, trusted action, so activate the account immediately (and
  // promote in the same call if a higher role was requested). Without
  // this, an invited user would be stuck in the Pending Reviews queue.
  const patch: Partial<Omit<User, 'id' | 'createdAt'>> = { accountStatus: 'ACTIVE' };
  if (role !== 'STAFF') patch.role = role;
  try {
    await updateUser(newId, patch);
  } catch (err) {
    // Auth user + public.users row exist, but the row is still PENDING
    // (and at role STAFF). Surface the partial state so the admin can
    // finish from the Pending Reviews tab (approve) and the role dropdown
    // (promote), rather than the account silently never going active.
    throw new Error(
      `Account created but could not be activated${role !== 'STAFF' ? `/promoted to ${role}` : ''}: ` +
        `${(err as Error).message}. Approve it in Pending Reviews` +
        `${role !== 'STAFF' ? ' and set the role via the dropdown' : ''}.`,
    );
  }
  return newId;
}
