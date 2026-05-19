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
