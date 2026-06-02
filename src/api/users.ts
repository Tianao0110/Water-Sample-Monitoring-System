import { supabase } from '@/lib/supabase';
import type { User, Role } from './types';

interface UserRow {
  id: string;
  email: string;
  first_name: string;
  last_name: string;
  pwd_hash: string;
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
    pwdHash: r.pwd_hash,
    role: r.role,
    isActive: r.is_active,
    createdAt: r.created_at,
  };
}

// TODO(phase 2.3): listUsers currently returns pwd_hash because the
// localStorage-era login (LoginPg in App.tsx) compares the typed password
// against this field client-side. With the anon key shipped in the bundle
// and RLS disabled on users, this leaks the plaintext seed passwords to
// anyone who opens DevTools — a serious risk once we have real users.
// Phase 2.3 replaces this login with supabase.auth.signInWithPassword(),
// at which point pwd_hash can (and should) be dropped from the SELECT,
// and ideally from the schema entirely. See PR review #6.
export async function listUsers(): Promise<User[]> {
  const { data, error } = await supabase
    .from('users')
    .select('*')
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
    .select('*')
    .eq('email', email)
    .maybeSingle();
  if (error) throw error;
  return data ? fromRow(data as UserRow) : null;
}

// Write side — translate camelCase back to snake_case row shape.
function toRow(u: User): UserRow {
  return {
    id: u.id,
    email: u.email,
    first_name: u.firstName,
    last_name: u.lastName,
    pwd_hash: u.pwdHash,
    role: u.role,
    is_active: u.isActive ?? true,
    created_at: u.createdAt,
  };
}

// Insert a brand-new user. Caller has already minted the id via gid().
export async function createUser(u: User): Promise<void> {
  const { error } = await supabase.from('users').insert(toRow(u));
  if (error) throw error;
}

// Patch a subset of fields on an existing user. Used by role changes,
// profile edits (name/email), and deactivation. Only the supplied
// camelCase fields are translated and sent; absent fields stay as-is.
export async function updateUser(
  userId: string,
  patch: Partial<Omit<User, 'id' | 'createdAt'>>,
): Promise<void> {
  const row: Record<string, unknown> = {};
  if (patch.email !== undefined) row.email = patch.email;
  if (patch.firstName !== undefined) row.first_name = patch.firstName;
  if (patch.lastName !== undefined) row.last_name = patch.lastName;
  if (patch.role !== undefined) row.role = patch.role;
  if (patch.pwdHash !== undefined) row.pwd_hash = patch.pwdHash;
  if (patch.isActive !== undefined) row.is_active = patch.isActive;
  if (Object.keys(row).length === 0) return;
  const { error } = await supabase.from('users').update(row).eq('id', userId);
  if (error) throw error;
}
