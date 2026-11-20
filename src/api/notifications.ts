import { supabase } from '@/lib/supabase';
import { fetchAllPages } from './paginate';
import type { Notification, NotificationType } from './types';

interface NotificationRow {
  id: string;
  type: NotificationType;
  title: string;
  message: string;
  recipient_id: string | null;
  sender_id: string;
  is_read: boolean;
  link_to: string | null;
  created_at: string;
}

function fromRow(r: NotificationRow): Notification {
  return {
    id: r.id,
    type: r.type,
    title: r.title,
    message: r.message,
    recipientId: r.recipient_id,
    senderId: r.sender_id,
    isRead: r.is_read,
    linkTo: r.link_to ?? undefined,
    createdAt: r.created_at,
  };
}

function toRow(n: Notification): Omit<NotificationRow, 'created_at'> & { created_at?: string } {
  return {
    id: n.id,
    type: n.type,
    title: n.title,
    message: n.message,
    recipient_id: n.recipientId,
    sender_id: n.senderId,
    is_read: n.isRead,
    link_to: n.linkTo ?? null,
    ...(n.createdAt ? { created_at: n.createdAt } : {}),
  };
}

export async function listNotifications(): Promise<Notification[]> {
  const rows = await fetchAllPages<NotificationRow>((from, to) =>
    supabase
      .from('notification')
      .select('*')
      .order('created_at', { ascending: false })
      .order('id', { ascending: true })
      .range(from, to),
  );
  return rows.map(fromRow);
}

// Fire-and-forget single notification insert. Used by App.tsx's
// addNotif() helper; we deliberately do NOT await this in the helper
// (caller does .catch(console.error)) because notifications are
// informational — a missed "test completed" toast on the cloud copy
// is never a data-integrity issue, and we don't want to slow down
// the main operation waiting for one.
export async function insertNotification(notif: Notification): Promise<void> {
  const { error } = await supabase.from('notification').insert(toRow(notif));
  if (error) throw error;
}

// Mark a single notification read. Called when the user clicks a
// notification in the bell dropdown. Optimistic UX: local state
// flips immediately, this updates the DB in the background.
export async function markNotificationRead(notifId: string): Promise<void> {
  const { error } = await supabase
    .from('notification')
    .update({ is_read: true })
    .eq('id', notifId);
  if (error) throw error;
}

// Mark all of a user's relevant notifications as read. "Relevant"
// means: (recipient_id = me) OR (recipient_id IS NULL, broadcast).
// Matches the local-state behaviour in App.tsx.
export async function markAllNotificationsRead(userId: string): Promise<void> {
  const { error } = await supabase
    .from('notification')
    .update({ is_read: true })
    .or(`recipient_id.eq.${userId},recipient_id.is.null`)
    .eq('is_read', false);
  if (error) throw error;
}
