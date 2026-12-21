import type { BikeConfig } from './types.ts';
import type { CategoryBikeBuilds } from './bikeBuilds.ts';
import type { PlayerProgression } from './playerStats.ts';

export const BETA_MAX_ACCOUNTS = 0;
export const USERNAME_MIN_LEN = 3;
export const USERNAME_MAX_LEN = 20;
export const PASSWORD_MIN_LEN = 4;
export const PASSWORD_MAX_LEN = 64;
export const CUSTOM_CODE_MIN_LEN = 4;
export const CUSTOM_CODE_MAX_LEN = 24;

export interface BetaStatusSnapshot {
  totalAccounts: number;
  maxAccounts: number;
  spotsRemaining: number;
  betaFull: boolean;
  devAccountClaimed?: boolean;
  devEnvConfigured?: boolean;
}

export interface PlayerAccountPublic {
  id: string;
  username: string;
  betaSlot: number;
  betaCode: string;
  createdAt: string;
  updatedAt: string;
  bestScore: number;
  progression: PlayerProgression;
  bikeConfig?: BikeConfig;
  categoryBuilds?: CategoryBikeBuilds;
  banned?: boolean;
  bannedReason?: string | null;
  bannedAt?: string | null;
}

export interface AccountBackupPayload {
  version: number;
  id: string;
  username: string;
  betaSlot: number;
  betaCode: string;
  passwordSalt: string;
  passwordHash: string;
  createdAt: string;
  updatedAt: string;
  bestScore: number;
  progression: PlayerProgression;
  bikeConfig?: BikeConfig;
  categoryBuilds?: CategoryBikeBuilds;
  banned?: boolean;
  bannedReason?: string | null;
  bannedAt?: string | null;
}

export interface AdminPlayerSummary {
  account: PlayerAccountPublic;
  online: boolean;
  activeSessions: number;
}

export interface DsLeaderboardEntry {
  betaSlot: number;
  username: string;
  rankName: string;
  rankPoints: number;
  dsRaces: number;
  dsWins: number;
  dsLosses: number;
  dsBestTimeSec: number | null;
}

export function normalizeLoginUsername(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().replace(/^@+/, '');
}

export function validateUsername(
  raw: unknown
): { ok: true; username: string } | { ok: false; error: string } {
  if (typeof raw !== 'string') {
    return { ok: false, error: 'Username is required.' };
  }
  const trimmed = normalizeLoginUsername(raw);
  if (trimmed.length < USERNAME_MIN_LEN) {
    return {
      ok: false,
      error: `Username must be at least ${USERNAME_MIN_LEN} characters.`,
    };
  }
  if (trimmed.length > USERNAME_MAX_LEN) {
    return {
      ok: false,
      error: `Username must be ${USERNAME_MAX_LEN} characters or fewer.`,
    };
  }
  if (!/^[a-zA-Z0-9_.-]+$/.test(trimmed)) {
    return {
      ok: false,
      error: 'Username may only use letters, numbers, underscores, dots, or hyphens.',
    };
  }
  return { ok: true, username: trimmed };
}

export function validatePassword(
  raw: unknown
): { ok: true; password: string } | { ok: false; error: string } {
  if (typeof raw !== 'string' || raw.length === 0) {
    return { ok: false, error: 'Password is required.' };
  }
  if (raw.length < PASSWORD_MIN_LEN) {
    return {
      ok: false,
      error: `Password must be at least ${PASSWORD_MIN_LEN} characters.`,
    };
  }
  if (raw.length > PASSWORD_MAX_LEN) {
    return {
      ok: false,
      error: `Password must be ${PASSWORD_MAX_LEN} characters or fewer.`,
    };
  }
  return { ok: true, password: raw };
}

export function normalizeBetaCode(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .trim()
    .replace(/[\u2010-\u2015\u2212\uFE58\uFE63\uFF0D]/g, '-')
    .toUpperCase()
    .replace(/\s+/g, '');
}

/**
 * Strips whitespace, hyphens, underscores, and punctuation so codes match reliably
 * even if typed without dashes, with spaces, or with mobile keyboard Unicode dashes.
 */
export function canonicalizeBetaCodeKey(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
}

export function validateCustomBetaCode(
  raw: unknown
): { ok: true; betaCode: string } | { ok: false; error: string } {
  if (typeof raw !== 'string') {
    return { ok: false, error: 'Custom code must be text.' };
  }
  const formatted = raw
    .trim()
    .replace(/[\u2010-\u2015\u2212\uFE58\uFE63\uFF0D_]+/g, '-')
    .replace(/\s+/g, '-')
    .toUpperCase()
    .replace(/-{2,}/g, '-')
    .replace(/^-+|-+$/g, '');

  const alnumOnly = canonicalizeBetaCodeKey(formatted);
  if (alnumOnly.length < CUSTOM_CODE_MIN_LEN) {
    return {
      ok: false,
      error: `Custom code must have at least ${CUSTOM_CODE_MIN_LEN} letters or numbers.`,
    };
  }
  if (formatted.length > CUSTOM_CODE_MAX_LEN) {
    return {
      ok: false,
      error: `Custom code must be ${CUSTOM_CODE_MAX_LEN} characters or fewer.`,
    };
  }
  if (!/^[A-Z0-9-]+$/.test(formatted)) {
    return {
      ok: false,
      error: 'Custom code may only use letters, numbers, and hyphens.',
    };
  }
  return { ok: true, betaCode: formatted };
}

const BETA_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function formatBetaCodeFromBytes(slotNumber: number, randomBytes: Uint8Array): string {
  const slotStr = String(Math.max(1, Math.floor(slotNumber))).padStart(3, '0');
  let suffix = '';
  for (let i = 0; i < 4; i++) {
    const byte = randomBytes[i % Math.max(1, randomBytes.length)] ?? 0;
    suffix += BETA_CODE_ALPHABET[byte % BETA_CODE_ALPHABET.length];
  }
  return `BRK-${slotStr}-${suffix}`;
}
