import { supabase } from '@/lib/supabase';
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
    // Local state still types this field as required for backward compat
    // with the localStorage-era User shape; the empty string is a marker
    // that the value is no longer authoritative anywhere.
    pwdHash: '',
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

// Write side — translate camelCase back to snake_case row shape. Note
// pwd_hash is set to '' here, NOT to whatever the caller's User object
// carries: Supabase Auth owns the credential, and echoing a UI-typed
// password into public.users would be the bug Copilot review wave 3 #1
// was about. The column itself is NOT NULL in the schema today (Phase
// 2.3.e drops it), so we still need to send the field — just with an
// empty value.
function toRow(u: User): UserRow & { pwd_hash: string } {
  return {
    id: u.id,
    email: u.email,
    first_name: u.firstName,
    last_name: u.lastName,
    pwd_hash: '',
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
