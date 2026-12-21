import {
  type AccountBackupPayload,
  type PlayerAccountPublic,
  normalizeLoginUsername,
} from './accountTypes';
import { normalizeBikeConfig, normalizeCategoryBuilds } from './bikeBuilds';
import { normalizePlayerProgression } from './playerStats';

export const STORAGE_DEVICE_ACTIVE_KEY = 'apex_fixed_device_account_v2';
export const STORAGE_DEVICE_SAVED_LIST_KEY = 'apex_fixed_saved_accounts_v2';
export const STORAGE_LEGACY_TOKEN_KEY = 'apex_fixed_session_token_v1';
export const STORAGE_LEGACY_USERNAME_KEY = 'apex_fixed_last_username_v1';

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface SavedDeviceAccountEntry {
  id: string;
  username: string;
  betaSlot: number;
  betaCode: string;
  token: string;
  account: PlayerAccountPublic;
  accountBackup?: AccountBackupPayload;
  savedAt: string;
}

export interface ActiveDeviceSession {
  autoLogin: boolean;
  token: string;
  account: PlayerAccountPublic;
  accountBackup?: AccountBackupPayload;
  savedAt: string;
}

function resolveStorage(customStorage?: StorageLike | null): StorageLike | null {
  if (customStorage) return customStorage;
  if (typeof window !== 'undefined' && window.localStorage) {
    return window.localStorage;
  }
  return null;
}

function normalizeStoredPublicAccount(raw: unknown): PlayerAccountPublic | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const id = typeof obj.id === 'string' ? obj.id.trim() : '';
  const username = normalizeLoginUsername(obj.username);
  const betaCode = typeof obj.betaCode === 'string' ? obj.betaCode.trim() : '';
  if (!id || !username) return null;

  const betaSlot =
    typeof obj.betaSlot === 'number' && Number.isFinite(obj.betaSlot) && obj.betaSlot >= 1
      ? Math.floor(obj.betaSlot)
      : 1;
  const bestScore =
    typeof obj.bestScore === 'number' && Number.isFinite(obj.bestScore)
      ? Math.max(0, Math.floor(obj.bestScore))
      : 0;
  const createdAt =
    typeof obj.createdAt === 'string' && obj.createdAt ? obj.createdAt : new Date().toISOString();
  const updatedAt =
    typeof obj.updatedAt === 'string' && obj.updatedAt ? obj.updatedAt : createdAt;

  return {
    id,
    username,
    betaSlot,
    betaCode,
    createdAt,
    updatedAt,
    bestScore,
    progression: normalizePlayerProgression(
      obj.progression && typeof obj.progression === 'object'
        ? (obj.progression as PlayerAccountPublic['progression'])
        : undefined
    ),
    ...(obj.bikeConfig && typeof obj.bikeConfig === 'object'
      ? { bikeConfig: normalizeBikeConfig(obj.bikeConfig) }
      : {}),
    ...(obj.categoryBuilds && typeof obj.categoryBuilds === 'object'
      ? { categoryBuilds: normalizeCategoryBuilds(obj.categoryBuilds) }
      : {}),
  };
}

function normalizeAccountBackup(raw: unknown): AccountBackupPayload | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const obj = raw as Record<string, unknown>;
  const pub = normalizeStoredPublicAccount(obj);
  const passwordSalt = typeof obj.passwordSalt === 'string' ? obj.passwordSalt : '';
  const passwordHash = typeof obj.passwordHash === 'string' ? obj.passwordHash : '';
  if (!pub || !passwordSalt || !passwordHash) return undefined;
  return {
    version: 1,
    ...pub,
    passwordSalt,
    passwordHash,
  };
}

export function loadActiveDeviceSession(
  customStorage?: StorageLike | null
): ActiveDeviceSession | null {
  const storage = resolveStorage(customStorage);
  if (!storage) return null;
  try {
    const raw = storage.getItem(STORAGE_DEVICE_ACTIVE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const account = normalizeStoredPublicAccount(parsed.account);
    const token = typeof parsed.token === 'string' ? parsed.token.trim() : '';
    if (!account) return null;
    return {
      autoLogin: parsed.autoLogin !== false,
      token,
      account,
      accountBackup: normalizeAccountBackup(parsed.accountBackup),
      savedAt:
        typeof parsed.savedAt === 'string' && parsed.savedAt
          ? parsed.savedAt
          : account.updatedAt,
    };
  } catch {
    return null;
  }
}

export function loadSavedDeviceAccounts(
  customStorage?: StorageLike | null
): SavedDeviceAccountEntry[] {
  const storage = resolveStorage(customStorage);
  if (!storage) return [];
  try {
    const raw = storage.getItem(STORAGE_DEVICE_SAVED_LIST_KEY);
    const list: SavedDeviceAccountEntry[] = [];
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          if (!item || typeof item !== 'object') continue;
          const obj = item as Record<string, unknown>;
          const account = normalizeStoredPublicAccount(obj.account ?? obj);
          if (!account) continue;
          list.push({
            id: account.id,
            username: account.username,
            betaSlot: account.betaSlot,
            betaCode: account.betaCode,
            token: typeof obj.token === 'string' ? obj.token : '',
            account,
            accountBackup: normalizeAccountBackup(obj.accountBackup),
            savedAt:
              typeof obj.savedAt === 'string' && obj.savedAt
                ? obj.savedAt
                : account.updatedAt,
          });
        }
      }
    }
    list.sort((a, b) => b.savedAt.localeCompare(a.savedAt));
    return list;
  } catch {
    return [];
  }
}

export function upsertSavedDeviceAccount(
  entry: SavedDeviceAccountEntry,
  customStorage?: StorageLike | null
): SavedDeviceAccountEntry[] {
  const storage = resolveStorage(customStorage);
  const existing = loadSavedDeviceAccounts(storage);
  const filtered = existing.filter(
    (item) =>
      item.id !== entry.id &&
      item.username.toLowerCase() !== entry.username.toLowerCase()
  );
  const next = [entry, ...filtered].slice(0, 10);
  if (storage) {
    try {
      storage.setItem(STORAGE_DEVICE_SAVED_LIST_KEY, JSON.stringify(next));
    } catch {
      // ignore storage quota errors
    }
  }
  return next;
}

export function saveActiveDeviceSession(
  params: {
    token: string;
    account: PlayerAccountPublic;
    accountBackup?: AccountBackupPayload;
    rememberOnDevice?: boolean;
  },
  customStorage?: StorageLike | null
): ActiveDeviceSession {
  const storage = resolveStorage(customStorage);
  const nowIso = new Date().toISOString();
  const remember = params.rememberOnDevice !== false;
  const existingActive = loadActiveDeviceSession(storage);
  const rawBackup =
    params.accountBackup ??
    (existingActive?.account.id === params.account.id
      ? existingActive.accountBackup
      : findSavedDeviceBackupForUsername(params.account.username, storage));

  const syncedBackup: AccountBackupPayload | undefined = rawBackup
    ? {
        ...rawBackup,
        username: params.account.username,
        betaSlot: params.account.betaSlot,
        betaCode: params.account.betaCode,
        updatedAt: params.account.updatedAt || nowIso,
        bestScore: Math.max(rawBackup.bestScore, params.account.bestScore),
        progression: params.account.progression,
        ...(params.account.bikeConfig
          ? { bikeConfig: params.account.bikeConfig }
          : rawBackup.bikeConfig
          ? { bikeConfig: rawBackup.bikeConfig }
          : {}),
        ...(params.account.categoryBuilds
          ? { categoryBuilds: params.account.categoryBuilds }
          : rawBackup.categoryBuilds
          ? { categoryBuilds: rawBackup.categoryBuilds }
          : {}),
      }
    : undefined;

  const session: ActiveDeviceSession = {
    autoLogin: remember,
    token: params.token,
    account: params.account,
    ...(syncedBackup ? { accountBackup: syncedBackup } : {}),
    savedAt: nowIso,
  };

  if (storage) {
    try {
      storage.setItem(STORAGE_LEGACY_USERNAME_KEY, params.account.username);
      if (remember) {
        storage.setItem(STORAGE_LEGACY_TOKEN_KEY, params.token);
        storage.setItem(STORAGE_DEVICE_ACTIVE_KEY, JSON.stringify(session));
        upsertSavedDeviceAccount(
          {
            id: params.account.id,
            username: params.account.username,
            betaSlot: params.account.betaSlot,
            betaCode: params.account.betaCode,
            token: params.token,
            account: params.account,
            ...(syncedBackup ? { accountBackup: syncedBackup } : {}),
            savedAt: nowIso,
          },
          storage
        );
      } else {
        storage.removeItem(STORAGE_LEGACY_TOKEN_KEY);
        storage.removeItem(STORAGE_DEVICE_ACTIVE_KEY);
      }
    } catch {
      // ignore storage quota errors
    }
  }

  return session;
}

export function markDeviceSessionSignedOut(customStorage?: StorageLike | null): void {
  const storage = resolveStorage(customStorage);
  if (!storage) return;
  try {
    storage.removeItem(STORAGE_LEGACY_TOKEN_KEY);
    storage.removeItem(STORAGE_DEVICE_ACTIVE_KEY);
  } catch {
    // ignore storage errors
  }
}

export function removeSavedDeviceAccount(
  accountIdOrUsername: string,
  customStorage?: StorageLike | null
): SavedDeviceAccountEntry[] {
  const storage = resolveStorage(customStorage);
  const needle = normalizeLoginUsername(accountIdOrUsername).toLowerCase();
  const existing = loadSavedDeviceAccounts(storage);
  const next = existing.filter(
    (item) =>
      item.id !== accountIdOrUsername &&
      item.username.toLowerCase() !== needle
  );
  if (storage) {
    try {
      storage.setItem(STORAGE_DEVICE_SAVED_LIST_KEY, JSON.stringify(next));
      const active = loadActiveDeviceSession(storage);
      if (
        active &&
        (active.account.id === accountIdOrUsername ||
          active.account.username.toLowerCase() === needle)
      ) {
        storage.removeItem(STORAGE_DEVICE_ACTIVE_KEY);
        storage.removeItem(STORAGE_LEGACY_TOKEN_KEY);
      }
    } catch {
      // ignore storage errors
    }
  }
  return next;
}

export function findSavedDeviceBackupForUsername(
  usernameRaw: string,
  customStorage?: StorageLike | null
): AccountBackupPayload | undefined {
  const needle = normalizeLoginUsername(usernameRaw).toLowerCase();
  if (!needle) return undefined;
  const storage = resolveStorage(customStorage);
  const active = loadActiveDeviceSession(storage);
  if (active?.account.username.toLowerCase() === needle && active.accountBackup) {
    return active.accountBackup;
  }
  const list = loadSavedDeviceAccounts(storage);
  const match = list.find((item) => item.username.toLowerCase() === needle);
  return match?.accountBackup;
}
