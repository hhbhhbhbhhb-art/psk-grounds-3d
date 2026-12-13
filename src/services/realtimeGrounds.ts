import { GroundsRemotePlayer } from '../types/career';

export interface GroundsChatMessage {
  id: string;
  senderAccountId: string;
  senderName: string;
  text: string;
  timestamp: number;
}

export interface IncomingGroundsChallenge {
  challengeId: string;
  fromAccountId: string;
  fromName: string;
  fromOvr: number;
  clubId: string;
}

export interface IncomingHouseInvite {
  inviteId: string;
  host: GroundsRemotePlayer;
}

const RTDB_URL =
  typeof import.meta !== 'undefined'
    ? (import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_FIREBASE_DATABASE_URL
    : undefined;

/**
 * Optional Firebase RTDB telemetry mirror (zero-config fallback: primary sync flows via /ws).
 * Only activates if VITE_FIREBASE_DATABASE_URL is explicitly configured.
 */
export async function syncGroundsPresenceMirror(
  accountId: string,
  payload: Record<string, unknown>
): Promise<void> {
  if (!RTDB_URL || !accountId) return;
  try {
    const cleanBase = RTDB_URL.replace(/\/+$/, '');
    await fetch(`${cleanBase}/grounds_presence/${encodeURIComponent(accountId)}.json`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...payload, updatedAt: Date.now() }),
    });
  } catch {
    // Non-blocking fallback
  }
}

export async function pushGroundsChatMirror(msg: GroundsChatMessage): Promise<void> {
  if (!RTDB_URL) return;
  try {
    const cleanBase = RTDB_URL.replace(/\/+$/, '');
    await fetch(`${cleanBase}/grounds_chat/${encodeURIComponent(msg.id)}.json`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(msg),
    });
  } catch {
    // Non-blocking fallback
  }
}
