import { supabase, inviteSupabase } from '@/lib/supabase';
import type { User, Role } from './types';

// PROFILE_COLUMNS deliberately excludes pwd_hash. With Phase 2.3 Supabase
// Auth owning passwords, the client has no legitimate use for that column
// and pulling it down on every list/lookup re-introduces a credential leak
// (PR review #1, wave 3). The column is slated for removal entirely in
// Phase 2.3.e; until then, this constant is the chokepoint that keeps it
// out of the browser.
const PROFILE_COLUMNS = 'id, email, first_name, last_name, role, is_active, created_at' as const;

interface UserRow {
  id: string;
  email: string;
  first_name: string;
  last_name: string;
  role: Role;
  is_active: boolean;
  created_at: string;
}

function fromRow(r: UserRow): User {
  return {
    id: r.id,
    email: r.email,
    firstName: r.first_name,
    lastName: r.last_name,
    role: r.role,
    isActive: r.is_active,
    createdAt: r.created_at,
  };
}

// Returns the profile fields of every user. pwd_hash is NOT selected —
// since Phase 2.3.b login goes through supabase.auth.signInWithPassword,
// the client has no reason to see that column, and selecting it would
// leak plaintext credentials to any browser the anon key reaches. The
// column will be dropped from the schema entirely in Phase 2.3.e.
export async function listUsers(): Promise<User[]> {
  const { data, error } = await supabase
    .from('users')
    .select(PROFILE_COLUMNS)
    .order('created_at', { ascending: true });
  if (error) throw error;
  return (data as UserRow[] | null ?? []).map(fromRow);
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
    is_active: u.isActive ?? true,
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
  if (patch.isActive !== undefined) row.is_active = patch.isActive;
  if (Object.keys(row).length === 0) return;
  const { error } = await supabase.from('users').update(row).eq('id', userId);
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
//   2. If the caller asked for ADMIN or SUPER_ADMIN, the main client
//      (admin's authenticated session) follows up with updateUser to
//      promote. The trigger DELIBERATELY ignores any role in metadata
//      because the anon key is in the browser bundle — anyone could
//      otherwise self-promote via signUp({ data: { role: 'SUPER_ADMIN' }}).
//      Promotion is gated by the users_update RLS policy (ADMIN+).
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
  if (role !== 'STAFF') {
    try {
      await updateUser(newId, { role });
    } catch (err) {
      // Auth user exists, public.users row exists at default role STAFF —
      // surface the partial state instead of silently succeeding so the
      // admin knows to finish the promotion via the role dropdown.
      throw new Error(
        `Account created as STAFF, but promotion to ${role} failed: ${(err as Error).message}. ` +
          `Use the role dropdown to finish.`,
      );
    }
  }
  return newId;
}
