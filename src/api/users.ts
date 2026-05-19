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

export async function listUsers(): Promise<User[]> {
  const { data, error } = await supabase
    .from('users')
    .select('*')
    .order('created_at', { ascending: true });
  if (error) throw error;
  return (data as UserRow[] | null ?? []).map(fromRow);
}
