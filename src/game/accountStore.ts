import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  BETA_MAX_ACCOUNTS,
  type AccountBackupPayload,
  type BetaStatusSnapshot,
  type DsLeaderboardEntry,
  type PlayerAccountPublic,
  canonicalizeBetaCodeKey,
  formatBetaCodeFromBytes,
  normalizeBetaCode,
  normalizeLoginUsername,
  validateCustomBetaCode,
  validatePassword,
  validateUsername,
} from './accountTypes.ts';
import {
  type CategoryBikeBuilds,
  normalizeBikeConfig,
  normalizeCategoryBuilds,
} from './bikeBuilds.ts';
import {
  DEFAULT_PLAYER_PROGRESSION,
  type PlayerProgression,
  adminGrantCash,
  adminGrantItem,
  adminGrantRankPoints,
  adminGrantSkillPoints,
  findDuplicateLimitedBikes,
  getRankTier,
  normalizePlayerProgression,
} from './playerStats.ts';
import { DEV_ACCOUNT_CODE, DEV_ACCOUNT_USERNAME } from './devStudioTypes.ts';
import type { BikeConfig } from './types.ts';

interface StoredAccountRecord {
  id: string;
  username: string;
  usernameLower: string;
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

interface StoredAccountFile {
  version: number;
  maxAccounts: number;
  sessionSecret?: string;
  devSecondCodeSalt?: string;
  devSecondCodeHash?: string;
  accounts: StoredAccountRecord[];
}

export interface SessionTokenClaims {
  accountId: string;
  username: string;
  betaSlot: number;
  iat: number;
  exp: number;
}

export type AccountAuthResult =
  | {
      ok: true;
      token: string;
      account: PlayerAccountPublic;
      accountBackup: AccountBackupPayload;
      betaStatus: BetaStatusSnapshot;
    }
  | {
      ok: false;
      status: number;
      error: string;
      betaStatus: BetaStatusSnapshot;
      banned?: boolean;
      bannedReason?: string | null;
      needsDevClaim?: boolean;
    };

const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 365; // 365 days, auto-refreshed on /api/auth/me
const FALLBACK_SESSION_SECRET = crypto.randomBytes(32).toString('hex');

function getEnvDevPassword(): string {
  return (process.env.DEV_ACCOUNT_PASSWORD ?? '').trim();
}

function getEnvDevSecondPasscode(): string {
  return (process.env.DEV_SECOND_PASSCODE ?? '').trim();
}

function getEnvSessionSecret(): string {
  const secret = (process.env.SESSION_SECRET ?? '').trim();
  return secret.length >= 32 ? secret : '';
}

function isDevAccountClaimedRecord(
  rec?: Pick<StoredAccountRecord, 'passwordSalt' | 'passwordHash'> | null
): boolean {
  return Boolean(rec && rec.passwordSalt.trim().length > 0 && rec.passwordHash.trim().length > 0);
}

function hashPasswordScrypt(password: string, saltHex: string): string {
  return crypto.scryptSync(password, saltHex, 64).toString('hex');
}

function timingSafeEqualUtf8(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function timingSafeEqualSha256(a: string, b: string): boolean {
  const digA = crypto.createHash('sha256').update(a, 'utf8').digest();
  const digB = crypto.createHash('sha256').update(b, 'utf8').digest();
  return crypto.timingSafeEqual(digA, digB);
}

function toPublicAccount(rec: StoredAccountRecord): PlayerAccountPublic {
  return {
    id: rec.id,
    username: rec.username,
    betaSlot: rec.betaSlot,
    betaCode: rec.betaCode,
    createdAt: rec.createdAt,
    updatedAt: rec.updatedAt,
    bestScore: rec.bestScore,
    progression: normalizePlayerProgression(rec.progression),
    ...(rec.bikeConfig ? { bikeConfig: rec.bikeConfig } : {}),
    ...(rec.categoryBuilds ? { categoryBuilds: rec.categoryBuilds } : {}),
    ...(rec.banned ? { banned: true, bannedReason: rec.bannedReason ?? null, bannedAt: rec.bannedAt ?? null } : {}),
  };
}

function toAccountBackup(rec: StoredAccountRecord): AccountBackupPayload {
  return {
    version: 1,
    id: rec.id,
    username: rec.username,
    betaSlot: rec.betaSlot,
    betaCode: rec.betaCode,
    passwordSalt: rec.passwordSalt,
    passwordHash: rec.passwordHash,
    createdAt: rec.createdAt,
    updatedAt: rec.updatedAt,
    bestScore: rec.bestScore,
    progression: normalizePlayerProgression(rec.progression),
    ...(rec.bikeConfig ? { bikeConfig: rec.bikeConfig } : {}),
    ...(rec.categoryBuilds ? { categoryBuilds: rec.categoryBuilds } : {}),
    ...(rec.banned ? { banned: true, bannedReason: rec.bannedReason ?? null, bannedAt: rec.bannedAt ?? null } : {}),
  };
}

export function parseAccountBackup(raw: unknown): AccountBackupPayload | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const id = typeof obj.id === 'string' ? obj.id.trim() : '';
  const usernameCheck = validateUsername(obj.username);
  if (!id || id.length > 128 || !usernameCheck.ok) return null;

  const betaCode = typeof obj.betaCode === 'string' ? normalizeBetaCode(obj.betaCode) : '';
  if (betaCode.length > 32) return null;

  const passwordSalt = typeof obj.passwordSalt === 'string' ? obj.passwordSalt.trim() : '';
  const passwordHash = typeof obj.passwordHash === 'string' ? obj.passwordHash.trim() : '';
  if (!/^[0-9a-f]{16,128}$/i.test(passwordSalt)) return null;
  if (!/^[0-9a-f]{64,256}$/i.test(passwordHash)) return null;

  const betaSlot =
    typeof obj.betaSlot === 'number' && Number.isFinite(obj.betaSlot) && obj.betaSlot >= 1
      ? Math.floor(obj.betaSlot)
      : 1;
  const bestScore =
    typeof obj.bestScore === 'number' && Number.isFinite(obj.bestScore)
      ? Math.max(0, Math.floor(obj.bestScore))
      : 0;
  const createdAt =
    typeof obj.createdAt === 'string' && obj.createdAt.trim()
      ? obj.createdAt
      : new Date().toISOString();
  const updatedAt =
    typeof obj.updatedAt === 'string' && obj.updatedAt.trim()
      ? obj.updatedAt
      : createdAt;
  const banned = Boolean(obj.banned);
  const bannedReason =
    typeof obj.bannedReason === 'string' && obj.bannedReason.trim()
      ? obj.bannedReason.trim().slice(0, 200)
      : null;
  const bannedAt =
    typeof obj.bannedAt === 'string' && obj.bannedAt.trim()
      ? obj.bannedAt.trim()
      : null;

  return {
    version: 1,
    id,
    username: usernameCheck.username,
    betaSlot,
    betaCode,
    passwordSalt,
    passwordHash,
    createdAt,
    updatedAt,
    bestScore,
    progression: normalizePlayerProgression(
      obj.progression && typeof obj.progression === 'object'
        ? (obj.progression as Partial<PlayerProgression>)
        : undefined
    ),
    ...(obj.bikeConfig && typeof obj.bikeConfig === 'object'
      ? { bikeConfig: normalizeBikeConfig(obj.bikeConfig as Partial<BikeConfig>) }
      : {}),
    ...(obj.categoryBuilds && typeof obj.categoryBuilds === 'object'
      ? { categoryBuilds: normalizeCategoryBuilds(obj.categoryBuilds as Partial<CategoryBikeBuilds>) }
      : {}),
    ...(banned ? { banned: true, bannedReason, bannedAt } : {}),
  };
}

function mergeAccountProgressions(
  baseRaw: Partial<PlayerProgression> | undefined,
  incomingRaw: Partial<PlayerProgression> | undefined
): PlayerProgression {
  const base = normalizePlayerProgression(baseRaw);
  const incoming = normalizePlayerProgression(incomingRaw);
  const baseActivity =
    base.rankPoints + base.racesCompleted * 10 + base.dsRaces * 10 + base.totalSkillPointsEarned;
  const incomingActivity =
    incoming.rankPoints +
    incoming.racesCompleted * 10 +
    incoming.dsRaces * 10 +
    incoming.totalSkillPointsEarned;
  const preferred = incomingActivity >= baseActivity ? incoming : base;

  const bestRaceRank =
    base.bestRaceRank !== null && incoming.bestRaceRank !== null
      ? Math.min(base.bestRaceRank, incoming.bestRaceRank)
      : base.bestRaceRank ?? incoming.bestRaceRank;
  const dsBestTimeSec =
    base.dsBestTimeSec !== null && incoming.dsBestTimeSec !== null
      ? Math.min(base.dsBestTimeSec, incoming.dsBestTimeSec)
      : base.dsBestTimeSec ?? incoming.dsBestTimeSec;

  const mergedOwnedItems = Array.from(
    new Set([...(base.ownedItems ?? []), ...(incoming.ownedItems ?? [])])
  ).slice(0, 500);

  return normalizePlayerProgression({
    ...preferred,
    rankPoints: Math.max(base.rankPoints, incoming.rankPoints),
    totalSkillPointsEarned: Math.max(
      base.totalSkillPointsEarned,
      incoming.totalSkillPointsEarned
    ),
    ownedItems: mergedOwnedItems,
    racesCompleted: Math.max(base.racesCompleted, incoming.racesCompleted),
    raceWins: Math.max(base.raceWins, incoming.raceWins),
    dsRaces: Math.max(base.dsRaces, incoming.dsRaces),
    dsWins: Math.max(base.dsWins, incoming.dsWins),
    dsLosses: Math.max(base.dsLosses, incoming.dsLosses),
    bestRaceRank,
    dsBestTimeSec,
  });
}

function isFreshDefaultAccount(rec: {
  bestScore: number;
  progression: PlayerProgression;
  bikeConfig?: BikeConfig;
  categoryBuilds?: CategoryBikeBuilds;
}): boolean {
  const prog = normalizePlayerProgression(rec.progression);
  return (
    rec.bestScore === 0 &&
    prog.rankPoints === 0 &&
    prog.racesCompleted === 0 &&
    prog.dsRaces === 0 &&
    prog.totalSkillPointsEarned === 0 &&
    prog.ownedItems.length === 0 &&
    prog.cash === DEFAULT_PLAYER_PROGRESSION.cash &&
    !rec.bikeConfig &&
    !rec.categoryBuilds
  );
}

function mergeAccountBackupRecords(
  base: AccountBackupPayload,
  incoming: AccountBackupPayload,
  mode: 'snapshot' | 'import'
): AccountBackupPayload {
  const baseFresh = isFreshDefaultAccount(base);
  const incomingFresh = isFreshDefaultAccount(incoming);

  // In snapshot mode (mirroring active server state over past saved studio accounts),
  // avoid letting an empty fresh container default overwrite previously saved progress.
  if (mode === 'snapshot' && !baseFresh && incomingFresh) {
    return base;
  }

  const baseProg = normalizePlayerProgression(base.progression);
  const incomingProg = normalizePlayerProgression(incoming.progression);
  const baseTime = Date.parse(base.updatedAt) || 0;
  const incomingTime = Date.parse(incoming.updatedAt) || 0;
  const preferIncoming =
    mode === 'snapshot' ? !incomingFresh || baseFresh : baseFresh || incomingTime >= baseTime;

  const mergedBaseProg = mergeAccountProgressions(baseProg, incomingProg);
  const mergedOwnedItems = Array.from(
    new Set([...(baseProg.ownedItems ?? []), ...(incomingProg.ownedItems ?? [])])
  ).slice(0, 500);

  const mergedCash =
    mode === 'snapshot'
      ? incomingProg.cash
      : baseFresh
      ? incomingProg.cash
      : Math.max(baseProg.cash, incomingProg.cash);

  const mergedProg = normalizePlayerProgression({
    ...mergedBaseProg,
    cash: mergedCash,
    ownedItems: mergedOwnedItems,
    ...(baseFresh && mode === 'import'
      ? {
          skillPoints: incomingProg.skillPoints,
          stats: incomingProg.stats,
        }
      : {}),
  });

  const credSource = preferIncoming ? incoming : base;
  const mergedBikeConfig = preferIncoming
    ? incoming.bikeConfig ?? base.bikeConfig
    : base.bikeConfig ?? incoming.bikeConfig;
  const mergedCategoryBuilds = preferIncoming
    ? incoming.categoryBuilds ?? base.categoryBuilds
    : base.categoryBuilds ?? incoming.categoryBuilds;

  const banned =
    mode === 'snapshot'
      ? Boolean(incoming.banned ?? base.banned)
      : Boolean(base.banned || incoming.banned);
  const bannedReason = banned
    ? (preferIncoming ? incoming.bannedReason ?? base.bannedReason : base.bannedReason ?? incoming.bannedReason) ?? null
    : null;
  const bannedAt = banned
    ? (preferIncoming ? incoming.bannedAt ?? base.bannedAt : base.bannedAt ?? incoming.bannedAt) ?? null
    : null;

  return {
    version: 1,
    id: base.id,
    username: credSource.username,
    betaSlot: base.betaSlot,
    betaCode: credSource.betaCode,
    passwordSalt: credSource.passwordSalt,
    passwordHash: credSource.passwordHash,
    createdAt: base.createdAt < incoming.createdAt ? base.createdAt : incoming.createdAt,
    updatedAt:
      incomingTime > baseTime
        ? incoming.updatedAt
        : mode === 'snapshot'
        ? incoming.updatedAt
        : base.updatedAt,
    bestScore: Math.max(base.bestScore, incoming.bestScore),
    progression: mergedProg,
    ...(mergedBikeConfig ? { bikeConfig: mergedBikeConfig } : {}),
    ...(mergedCategoryBuilds ? { categoryBuilds: mergedCategoryBuilds } : {}),
    ...(banned ? { banned: true, bannedReason, bannedAt } : {}),
  };
}

export function mergeAccountBackupArrays(
  baseAccountsRaw: unknown,
  incomingAccountsRaw: unknown,
  mode: 'snapshot' | 'import' = 'snapshot'
): AccountBackupPayload[] {
  const result: AccountBackupPayload[] = [];

  const upsert = (rawItem: unknown, isIncomingPhase: boolean) => {
    const parsed = parseAccountBackup(rawItem);
    if (!parsed) return;
    const unameLower = parsed.username.toLowerCase();
    const existingIdx = result.findIndex(
      (item) => item.id === parsed.id || item.username.toLowerCase() === unameLower
    );
    if (existingIdx === -1) {
      result.push(parsed);
    } else if (isIncomingPhase) {
      result[existingIdx] = mergeAccountBackupRecords(result[existingIdx], parsed, mode);
    } else {
      result[existingIdx] = mergeAccountBackupRecords(result[existingIdx], parsed, 'import');
    }
  };

  if (Array.isArray(baseAccountsRaw)) {
    for (const item of baseAccountsRaw) {
      upsert(item, false);
    }
  }
  if (Array.isArray(incomingAccountsRaw)) {
    for (const item of incomingAccountsRaw) {
      upsert(item, true);
    }
  }

  result.sort((a, b) => a.betaSlot - b.betaSlot || a.username.localeCompare(b.username));
  return result;
}

export class LocalAccountStore {
  private readonly filePath: string;
  private readonly maxAccounts: number;
  private writeQueue: Promise<unknown> = Promise.resolve();
  private cachedSessionSecret: string | null = null;

  constructor(
    filePath = path.resolve(process.cwd(), 'data', 'accounts.json'),
    maxAccounts = BETA_MAX_ACCOUNTS
  ) {
    this.filePath = path.resolve(filePath);
    this.maxAccounts = maxAccounts > 0 ? Math.floor(maxAccounts) : 0;
    this.ensureStoreInitialized();
  }

  private ensureStoreInitialized(): void {
    const dir = path.dirname(this.filePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    if (!fs.existsSync(this.filePath)) {
      const secret = crypto.randomBytes(32).toString('hex');
      const initial: StoredAccountFile = {
        version: 1,
        maxAccounts: this.maxAccounts,
        sessionSecret: secret,
        accounts: [],
      };
      this.cachedSessionSecret = secret;
      this.writeFileAtomic(initial);
    }
  }

  private readStore(): StoredAccountFile {
    this.ensureStoreInitialized();
    try {
      const raw = fs.readFileSync(this.filePath, 'utf8');
      const parsed = JSON.parse(raw) as Partial<StoredAccountFile>;
      const accounts = Array.isArray(parsed.accounts) ? parsed.accounts : [];
      if (!accounts.some((a) => a.usernameLower === DEV_ACCOUNT_USERNAME.toLowerCase())) {
        const nowIso = new Date().toISOString();
        accounts.push({
          id: 'dev-account-kaito',
          username: DEV_ACCOUNT_USERNAME,
          usernameLower: DEV_ACCOUNT_USERNAME.toLowerCase(),
          betaSlot: 1,
          betaCode: DEV_ACCOUNT_CODE,
          passwordSalt: '',
          passwordHash: '',
          createdAt: nowIso,
          updatedAt: nowIso,
          bestScore: 0,
          progression: { ...DEFAULT_PLAYER_PROGRESSION, stats: { ...DEFAULT_PLAYER_PROGRESSION.stats } },
        });
      }
      const devSecondCodeSalt =
        typeof parsed.devSecondCodeSalt === 'string' && parsed.devSecondCodeSalt.trim().length > 0
          ? parsed.devSecondCodeSalt.trim()
          : undefined;
      const devSecondCodeHash =
        typeof parsed.devSecondCodeHash === 'string' && parsed.devSecondCodeHash.trim().length > 0
          ? parsed.devSecondCodeHash.trim()
          : undefined;
      let sessionSecret =
        typeof parsed.sessionSecret === 'string' && parsed.sessionSecret.trim().length >= 32
          ? parsed.sessionSecret.trim()
          : '';
      if (!sessionSecret) {
        sessionSecret = this.cachedSessionSecret || crypto.randomBytes(32).toString('hex');
        const upgraded: StoredAccountFile = {
          version: 1,
          maxAccounts: this.maxAccounts,
          sessionSecret,
          ...(devSecondCodeSalt && devSecondCodeHash
            ? { devSecondCodeSalt, devSecondCodeHash }
            : {}),
          accounts,
        };
        try {
          this.writeFileAtomic(upgraded);
        } catch {
          // ignore read-only persistence error
        }
      }
      this.cachedSessionSecret = sessionSecret;
      return {
        version: 1,
        maxAccounts: this.maxAccounts,
        sessionSecret,
        ...(devSecondCodeSalt && devSecondCodeHash
          ? { devSecondCodeSalt, devSecondCodeHash }
          : {}),
        accounts,
      };
    } catch {
      const fallbackSecret = this.cachedSessionSecret || FALLBACK_SESSION_SECRET;
      return {
        version: 1,
        maxAccounts: this.maxAccounts,
        sessionSecret: fallbackSecret,
        accounts: [],
      };
    }
  }

  private getSessionSecret(store?: StoredAccountFile): string {
    const envSecret = getEnvSessionSecret();
    if (envSecret) return envSecret;
    const data = store ?? this.readStore();
    return data.sessionSecret || this.cachedSessionSecret || FALLBACK_SESSION_SECRET;
  }

  private writeFileAtomic(data: StoredAccountFile): void {
    const dir = path.dirname(this.filePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const payload: StoredAccountFile = {
      version: 1,
      maxAccounts: this.maxAccounts,
      sessionSecret: data.sessionSecret || this.cachedSessionSecret || FALLBACK_SESSION_SECRET,
      ...(data.devSecondCodeSalt && data.devSecondCodeHash
        ? {
            devSecondCodeSalt: data.devSecondCodeSalt,
            devSecondCodeHash: data.devSecondCodeHash,
          }
        : {}),
      accounts: data.accounts,
    };
    const tmpPath = `${this.filePath}.${process.pid}.${Date.now()}.${Math.random()
      .toString(36)
      .slice(2, 8)}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(payload, null, 2) + '\n', 'utf8');
    fs.renameSync(tmpPath, this.filePath);
  }

  private runSerialized<T>(fn: () => T): Promise<T> {
    const next = this.writeQueue.then(() => fn());
    this.writeQueue = next.then(
      () => undefined,
      () => undefined
    );
    return next;
  }

  private allocateBetaSlot(accounts: StoredAccountRecord[], preferredSlot?: number): number {
    const usedSlots = new Set(accounts.map((a) => a.betaSlot));
    if (
      typeof preferredSlot === 'number' &&
      Number.isFinite(preferredSlot) &&
      preferredSlot >= 1 &&
      (this.maxAccounts <= 0 || preferredSlot <= this.maxAccounts) &&
      !usedSlots.has(Math.floor(preferredSlot))
    ) {
      return Math.floor(preferredSlot);
    }
    let betaSlot = 1;
    while (usedSlots.has(betaSlot)) {
      betaSlot += 1;
    }
    return betaSlot;
  }

  public getBetaStatus(store?: StoredAccountFile): BetaStatusSnapshot {
    const data = store ?? this.readStore();
    const totalAccounts = data.accounts.length;
    const hasCap = this.maxAccounts > 0;
    const spotsRemaining = hasCap ? Math.max(0, this.maxAccounts - totalAccounts) : 0;
    const devEnvConfigured = getEnvDevPassword().length > 0;
    const devRecord = data.accounts.find(
      (a) => a.usernameLower === DEV_ACCOUNT_USERNAME.toLowerCase()
    );
    const devAccountClaimed =
      devEnvConfigured || isDevAccountClaimedRecord(devRecord);
    return {
      totalAccounts,
      maxAccounts: this.maxAccounts,
      spotsRemaining,
      betaFull: hasCap ? totalAccounts >= this.maxAccounts : false,
      devAccountClaimed,
      devEnvConfigured,
    };
  }

  public createSessionToken(account: PlayerAccountPublic): string {
    const now = Date.now();
    const claims: SessionTokenClaims = {
      accountId: account.id,
      username: account.username,
      betaSlot: account.betaSlot,
      iat: now,
      exp: now + SESSION_TTL_MS,
    };
    const payload = Buffer.from(JSON.stringify(claims), 'utf8').toString('base64url');
    const sig = crypto
      .createHmac('sha256', this.getSessionSecret())
      .update(payload)
      .digest('base64url');
    return `${payload}.${sig}`;
  }

  public verifySessionToken(token: unknown): SessionTokenClaims | null {
    if (typeof token !== 'string') return null;
    const parts = token.trim().split('.');
    if (parts.length !== 2) return null;
    const [payload, sig] = parts;
    if (!payload || !sig) return null;

    const expectedSig = crypto
      .createHmac('sha256', this.getSessionSecret())
      .update(payload)
      .digest('base64url');
    if (!timingSafeEqualUtf8(sig, expectedSig)) return null;

    try {
      const claims = JSON.parse(
        Buffer.from(payload, 'base64url').toString('utf8')
      ) as Partial<SessionTokenClaims>;
      if (
        typeof claims.accountId !== 'string' ||
        typeof claims.username !== 'string' ||
        typeof claims.betaSlot !== 'number' ||
        typeof claims.exp !== 'number'
      ) {
        return null;
      }
      if (Date.now() > claims.exp) return null;
      return claims as SessionTokenClaims;
    } catch {
      return null;
    }
  }

  public async registerAccount(input: {
    username: unknown;
    password: unknown;
    customBetaCode?: unknown;
  }): Promise<AccountAuthResult> {
    return this.runSerialized(() => {
      const store = this.readStore();
      const statusBefore = this.getBetaStatus(store);

      if (this.maxAccounts > 0 && statusBefore.betaFull) {
        return {
          ok: false,
          status: 403,
          error: `Account cap reached (${this.maxAccounts}/${this.maxAccounts} accounts claimed). Sign in with your existing account.`,
          betaStatus: statusBefore,
        };
      }

      const usernameCheck = validateUsername(input.username);
      if (!usernameCheck.ok) {
        return {
          ok: false,
          status: 400,
          error: usernameCheck.error,
          betaStatus: statusBefore,
        };
      }

      const passwordCheck = validatePassword(input.password);
      if (!passwordCheck.ok) {
        return {
          ok: false,
          status: 400,
          error: passwordCheck.error,
          betaStatus: statusBefore,
        };
      }

      const usernameLower = usernameCheck.username.toLowerCase();
      if (usernameLower === DEV_ACCOUNT_USERNAME.toLowerCase()) {
        return {
          ok: false,
          status: 409,
          needsDevClaim: !statusBefore.devAccountClaimed,
          error: statusBefore.devAccountClaimed
            ? 'The developer username (@Kaito) is reserved for Slot #1. Switch to Sign In and enter your Developer Password & Code.'
            : 'The developer username (@Kaito) is reserved for Slot #1. Use Claim Developer Account to set your initial password.',
          betaStatus: statusBefore,
        };
      }
      if (store.accounts.some((acc) => acc.usernameLower === usernameLower)) {
        return {
          ok: false,
          status: 409,
          error: 'That username is already claimed. Switch to Sign In and enter your Password.',
          betaStatus: statusBefore,
        };
      }

      const betaSlot = this.allocateBetaSlot(store.accounts);
      const betaCode = '';

      const passwordSalt = crypto.randomBytes(16).toString('hex');
      const passwordHash = hashPasswordScrypt(passwordCheck.password, passwordSalt);
      const nowIso = new Date().toISOString();

      const record: StoredAccountRecord = {
        id: crypto.randomUUID(),
        username: usernameCheck.username,
        usernameLower,
        betaSlot,
        betaCode,
        passwordSalt,
        passwordHash,
        createdAt: nowIso,
        updatedAt: nowIso,
        bestScore: 0,
        progression: {
          ...DEFAULT_PLAYER_PROGRESSION,
          stats: { ...DEFAULT_PLAYER_PROGRESSION.stats },
        },
      };

      store.accounts.push(record);
      this.writeFileAtomic(store);

      const publicAccount = toPublicAccount(record);
      const token = this.createSessionToken(publicAccount);
      return {
        ok: true,
        token,
        account: publicAccount,
        accountBackup: toAccountBackup(record),
        betaStatus: this.getBetaStatus(store),
      };
    });
  }

  public async claimDevAccount(input: {
    username: unknown;
    betaCode: unknown;
    password: unknown;
    confirmPassword?: unknown;
  }): Promise<AccountAuthResult> {
    return this.runSerialized(() => {
      const store = this.readStore();
      const statusBefore = this.getBetaStatus(store);

      const devLower = DEV_ACCOUNT_USERNAME.toLowerCase();
      const existingIdx = store.accounts.findIndex((acc) => acc.usernameLower === devLower);
      const existing = existingIdx !== -1 ? store.accounts[existingIdx] : undefined;

      if (getEnvDevPassword().length > 0 || isDevAccountClaimedRecord(existing)) {
        return {
          ok: false,
          status: 409,
          error: 'Developer account (@Kaito) is already claimed. Use Sign In instead.',
          betaStatus: statusBefore,
        };
      }

      const usernameStr = normalizeLoginUsername(input.username);
      const betaCodeKey = canonicalizeBetaCodeKey(input.betaCode);
      if (
        !usernameStr ||
        usernameStr.toLowerCase() !== devLower ||
        !timingSafeEqualUtf8(betaCodeKey, DEV_ACCOUNT_CODE)
      ) {
        return {
          ok: false,
          status: 403,
          error: 'Valid developer username (@Kaito) and code (CHUCKWRKS) are required to claim Developer Slot #1.',
          betaStatus: statusBefore,
        };
      }

      const passwordCheck = validatePassword(input.password);
      if (!passwordCheck.ok) {
        return {
          ok: false,
          status: 400,
          error: passwordCheck.error,
          betaStatus: statusBefore,
        };
      }

      if (
        input.confirmPassword !== undefined &&
        (typeof input.confirmPassword !== 'string' ||
          input.confirmPassword !== passwordCheck.password)
      ) {
        return {
          ok: false,
          status: 400,
          error: 'Passwords do not match.',
          betaStatus: statusBefore,
        };
      }

      const passwordSalt = crypto.randomBytes(16).toString('hex');
      const passwordHash = hashPasswordScrypt(passwordCheck.password, passwordSalt);
      const nowIso = new Date().toISOString();

      const updatedRecord: StoredAccountRecord = existing
        ? {
            ...existing,
            username: DEV_ACCOUNT_USERNAME,
            usernameLower: devLower,
            betaSlot: 1,
            betaCode: DEV_ACCOUNT_CODE,
            passwordSalt,
            passwordHash,
            updatedAt: nowIso,
          }
        : {
            id: 'dev-account-kaito',
            username: DEV_ACCOUNT_USERNAME,
            usernameLower: devLower,
            betaSlot: 1,
            betaCode: DEV_ACCOUNT_CODE,
            passwordSalt,
            passwordHash,
            createdAt: nowIso,
            updatedAt: nowIso,
            bestScore: 0,
            progression: {
              ...DEFAULT_PLAYER_PROGRESSION,
              stats: { ...DEFAULT_PLAYER_PROGRESSION.stats },
            },
          };

      if (existingIdx !== -1) {
        store.accounts[existingIdx] = updatedRecord;
      } else {
        store.accounts.unshift(updatedRecord);
      }
      this.writeFileAtomic(store);

      const publicAccount = toPublicAccount(updatedRecord);
      const token = this.createSessionToken(publicAccount);
      return {
        ok: true,
        token,
        account: publicAccount,
        accountBackup: toAccountBackup(updatedRecord),
        betaStatus: this.getBetaStatus(store),
      };
    });
  }

  public getDevSecondCodeStatus(store?: StoredAccountFile): {
    configured: boolean;
    envConfigured: boolean;
  } {
    const envConfigured = getEnvDevSecondPasscode().length > 0;
    const data = store ?? this.readStore();
    const claimed = Boolean(
      data.devSecondCodeSalt &&
        data.devSecondCodeSalt.length > 0 &&
        data.devSecondCodeHash &&
        data.devSecondCodeHash.length > 0
    );
    return {
      configured: envConfigured || claimed,
      envConfigured,
    };
  }

  public verifyDevSecondCode(rawCode: unknown): boolean {
    if (typeof rawCode !== 'string') return false;
    const candidate = rawCode.trim();
    if (!candidate) return false;
    const envCode = getEnvDevSecondPasscode();
    if (envCode.length > 0) {
      return timingSafeEqualSha256(candidate, envCode);
    }
    const store = this.readStore();
    if (!store.devSecondCodeSalt || !store.devSecondCodeHash) {
      return false;
    }
    const candidateHash = hashPasswordScrypt(candidate, store.devSecondCodeSalt);
    return timingSafeEqualUtf8(candidateHash, store.devSecondCodeHash);
  }

  public async claimDevSecondCode(input: {
    secondCode: unknown;
    confirmSecondCode?: unknown;
  }): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
    return this.runSerialized(() => {
      const store = this.readStore();
      if (this.getDevSecondCodeStatus(store).configured) {
        return {
          ok: false,
          status: 409,
          error: 'Secondary Developer Studio passcode is already configured.',
        };
      }
      const trimmed = typeof input.secondCode === 'string' ? input.secondCode.trim() : '';
      const check = validatePassword(trimmed);
      if (!check.ok) {
        return {
          ok: false,
          status: 400,
          error: check.error.replace(/^Password/, 'Passcode'),
        };
      }
      if (
        input.confirmSecondCode !== undefined &&
        (typeof input.confirmSecondCode !== 'string' ||
          input.confirmSecondCode.trim() !== trimmed)
      ) {
        return {
          ok: false,
          status: 400,
          error: 'Passcodes do not match.',
        };
      }
      const salt = crypto.randomBytes(16).toString('hex');
      const hash = hashPasswordScrypt(trimmed, salt);
      this.writeFileAtomic({
        ...store,
        devSecondCodeSalt: salt,
        devSecondCodeHash: hash,
      });
      return { ok: true };
    });
  }

  public loginAccount(input: {
    username: unknown;
    password: unknown;
    betaCode?: unknown;
    deviceBackup?: unknown;
  }): AccountAuthResult {
    const store = this.readStore();
    const betaStatus = this.getBetaStatus(store);

    const usernameStr = normalizeLoginUsername(input.username);
    const passwordStr = typeof input.password === 'string' ? input.password : '';
    const betaCodeKey = canonicalizeBetaCodeKey(input.betaCode);
    const isDevAttempt = usernameStr.toLowerCase() === DEV_ACCOUNT_USERNAME.toLowerCase();

    if (!usernameStr) {
      return { ok: false, status: 400, error: 'Username is required.', betaStatus };
    }
    if (isDevAttempt && !betaCodeKey) {
      return {
        ok: false,
        status: 400,
        error: 'Developer Code is required to sign in as @Kaito.',
        betaStatus,
      };
    }
    if (!passwordStr) {
      return { ok: false, status: 400, error: 'Password is required.', betaStatus };
    }

    const existing = store.accounts.find((acc) => acc.usernameLower === usernameStr.toLowerCase());
    if (existing) {
      const isDevRec = existing.usernameLower === DEV_ACCOUNT_USERNAME.toLowerCase();
      const codeOk = isDevRec
        ? timingSafeEqualUtf8(betaCodeKey, canonicalizeBetaCodeKey(existing.betaCode))
        : true;
      let passwordOk = false;

      if (isDevRec) {
        const envDevPw = getEnvDevPassword();
        if (envDevPw.length > 0) {
          passwordOk = timingSafeEqualSha256(passwordStr, envDevPw);
        } else if (!isDevAccountClaimedRecord(existing)) {
          if (!codeOk) {
            return {
              ok: false,
              status: 401,
              error: 'Invalid username, password, or Developer Code.',
              betaStatus,
            };
          }
          const backup = parseAccountBackup(input.deviceBackup);
          if (backup && backup.username.toLowerCase() === DEV_ACCOUNT_USERNAME.toLowerCase()) {
            const backupPassOk = timingSafeEqualUtf8(
              hashPasswordScrypt(passwordStr, backup.passwordSalt),
              backup.passwordHash
            );
            const backupCodeOk = timingSafeEqualUtf8(
              betaCodeKey,
              canonicalizeBetaCodeKey(backup.betaCode)
            );
            if (backupPassOk && backupCodeOk) {
              const existingIdx = store.accounts.findIndex((a) => a.id === existing.id);
              const restoredDev: StoredAccountRecord = {
                ...existing,
                betaCode: backup.betaCode,
                passwordSalt: backup.passwordSalt,
                passwordHash: backup.passwordHash,
                createdAt: backup.createdAt || existing.createdAt,
                updatedAt: new Date().toISOString(),
                bestScore: Math.max(existing.bestScore, backup.bestScore),
                progression: mergeAccountProgressions(existing.progression, backup.progression),
                ...(backup.bikeConfig ? { bikeConfig: backup.bikeConfig } : {}),
                ...(backup.categoryBuilds ? { categoryBuilds: backup.categoryBuilds } : {}),
              };
              if (existingIdx !== -1) {
                store.accounts[existingIdx] = restoredDev;
              }
              this.writeFileAtomic(store);
              const publicAccount = toPublicAccount(restoredDev);
              const token = this.createSessionToken(publicAccount);
              return {
                ok: true,
                token,
                account: publicAccount,
                accountBackup: toAccountBackup(restoredDev),
                betaStatus: this.getBetaStatus(store),
              };
            }
          }
          return {
            ok: false,
            status: 409,
            needsDevClaim: true,
            error:
              'Developer account (@Kaito) is not claimed yet on this server. Confirm your password below to claim Developer Slot #1.',
            betaStatus,
          };
        } else {
          const candidateHash = hashPasswordScrypt(passwordStr, existing.passwordSalt);
          passwordOk = timingSafeEqualUtf8(candidateHash, existing.passwordHash);
        }
      } else {
        const candidateHash = hashPasswordScrypt(passwordStr, existing.passwordSalt);
        passwordOk = timingSafeEqualUtf8(candidateHash, existing.passwordHash);
      }

      if (!passwordOk || !codeOk) {
        return {
          ok: false,
          status: 401,
          error: isDevRec
            ? 'Invalid username, password, or Developer Code.'
            : 'Invalid username or password.',
          betaStatus,
        };
      }

      if (existing.banned && existing.usernameLower !== DEV_ACCOUNT_USERNAME.toLowerCase()) {
        const reason = existing.bannedReason || 'Account banned by administrator.';
        return {
          ok: false,
          status: 403,
          banned: true,
          bannedReason: reason,
          error: `Account banned: ${reason}`,
          betaStatus,
        };
      }

      const publicAccount = toPublicAccount(existing);
      const token = this.createSessionToken(publicAccount);
      return {
        ok: true,
        token,
        account: publicAccount,
        accountBackup: toAccountBackup(existing),
        betaStatus,
      };
    }

    // Account missing from local server file (e.g. after Cloud Run ephemeral container restart).
    // If the device provided its saved AccountBackupPayload and typed matching password,
    // verify it cryptographically and seamlessly restore the account.
    const backup = parseAccountBackup(input.deviceBackup);
    if (backup && backup.username.toLowerCase() === usernameStr.toLowerCase()) {
      const isDevBackup = backup.username.toLowerCase() === DEV_ACCOUNT_USERNAME.toLowerCase();
      const candidateHash = hashPasswordScrypt(passwordStr, backup.passwordSalt);
      const passwordOk = timingSafeEqualUtf8(candidateHash, backup.passwordHash);
      const codeOk = isDevBackup
        ? timingSafeEqualUtf8(betaCodeKey, canonicalizeBetaCodeKey(backup.betaCode))
        : true;
      const capBlocked = this.maxAccounts > 0 && betaStatus.betaFull;
      if (passwordOk && codeOk && !capBlocked) {
        if (backup.banned && !isDevBackup) {
          const reason = backup.bannedReason || 'Account banned by administrator.';
          return {
            ok: false,
            status: 403,
            banned: true,
            bannedReason: reason,
            error: `Account banned: ${reason}`,
            betaStatus,
          };
        }
        const restoredBetaSlot = this.allocateBetaSlot(store.accounts, backup.betaSlot);
        const restoredBetaCode = isDevBackup ? backup.betaCode : backup.betaCode || '';

        const restoredRecord: StoredAccountRecord = {
          id: store.accounts.some((a) => a.id === backup.id) ? crypto.randomUUID() : backup.id,
          username: backup.username,
          usernameLower: backup.username.toLowerCase(),
          betaSlot: restoredBetaSlot,
          betaCode: restoredBetaCode,
          passwordSalt: backup.passwordSalt,
          passwordHash: backup.passwordHash,
          createdAt: backup.createdAt,
          updatedAt: new Date().toISOString(),
          bestScore: backup.bestScore,
          progression: normalizePlayerProgression(backup.progression),
          ...(backup.bikeConfig ? { bikeConfig: backup.bikeConfig } : {}),
          ...(backup.categoryBuilds ? { categoryBuilds: backup.categoryBuilds } : {}),
        };
        store.accounts.push(restoredRecord);
        this.writeFileAtomic(store);

        const publicAccount = toPublicAccount(restoredRecord);
        const token = this.createSessionToken(publicAccount);
        return {
          ok: true,
          token,
          account: publicAccount,
          accountBackup: toAccountBackup(restoredRecord),
          betaStatus: this.getBetaStatus(store),
        };
      }
    }

    return {
      ok: false,
      status: 401,
      error: isDevAttempt
        ? 'Invalid username, password, or Developer Code.'
        : 'Invalid username or password.',
      betaStatus,
    };
  }

  public async restoreFromDeviceBackup(input: {
    accountBackup: unknown;
    localProgression?: unknown;
    localBestScore?: unknown;
    bikeConfig?: unknown;
    categoryBuilds?: unknown;
    stockLimits?: Record<string, number>;
  }): Promise<AccountAuthResult> {
    return this.runSerialized(() => {
      const store = this.readStore();
      const statusBefore = this.getBetaStatus(store);
      const backup = parseAccountBackup(input.accountBackup);
      if (!backup) {
        return {
          ok: false,
          status: 400,
          error: 'Saved device account backup is invalid or incomplete.',
          betaStatus: statusBefore,
        };
      }

      const rawBackupObj =
        input.accountBackup && typeof input.accountBackup === 'object'
          ? (input.accountBackup as Record<string, unknown>)
          : null;
      const rawBackupProg =
        rawBackupObj?.progression && typeof rawBackupObj.progression === 'object'
          ? (rawBackupObj.progression as Record<string, unknown>)
          : null;
      const rawLocalProg =
        input.localProgression && typeof input.localProgression === 'object'
          ? (input.localProgression as Record<string, unknown>)
          : null;
      const isDev = backup.username.toLowerCase() === DEV_ACCOUNT_USERNAME.toLowerCase();
      const dupLimited = isDev
        ? []
        : Array.from(
            new Set([
              ...findDuplicateLimitedBikes(
                rawBackupProg?.ownedItems,
                input.stockLimits,
                rawBackupProg?.itemCounts
              ),
              ...findDuplicateLimitedBikes(
                rawLocalProg?.ownedItems,
                input.stockLimits,
                rawLocalProg?.itemCounts
              ),
            ])
          );

      const incomingBest =
        typeof input.localBestScore === 'number' && Number.isFinite(input.localBestScore)
          ? Math.max(0, Math.floor(input.localBestScore))
          : 0;
      const incomingProg =
        input.localProgression && typeof input.localProgression === 'object'
          ? (input.localProgression as Partial<PlayerProgression>)
          : undefined;
      const incomingBike =
        input.bikeConfig && typeof input.bikeConfig === 'object'
          ? normalizeBikeConfig(input.bikeConfig as Partial<BikeConfig>)
          : undefined;
      const incomingBuilds =
        input.categoryBuilds && typeof input.categoryBuilds === 'object'
          ? normalizeCategoryBuilds(input.categoryBuilds as Partial<CategoryBikeBuilds>)
          : undefined;

      const idx = store.accounts.findIndex(
        (acc) => acc.id === backup.id || acc.usernameLower === backup.username.toLowerCase()
      );

      if (idx !== -1) {
        const existing = store.accounts[idx];
        const codeMatches = timingSafeEqualUtf8(
          canonicalizeBetaCodeKey(existing.betaCode),
          canonicalizeBetaCodeKey(backup.betaCode)
        );
        if (
          existing.usernameLower === DEV_ACCOUNT_USERNAME.toLowerCase() &&
          !isDevAccountClaimedRecord(existing)
        ) {
          const hasValidScryptBackup =
            existing.id === backup.id &&
            /^[0-9a-f]{32,128}$/i.test(backup.passwordSalt) &&
            /^[0-9a-f]{128}$/i.test(backup.passwordHash);
          if (getEnvDevPassword().length > 0 || !codeMatches || !hasValidScryptBackup) {
            return {
              ok: false,
              status: 409,
              needsDevClaim: getEnvDevPassword().length === 0,
              error:
                'Developer account (@Kaito) is not claimed yet on this server. Sign in or claim the developer password first.',
              betaStatus: statusBefore,
            };
          }
          const mergedProg = mergeAccountProgressions(
            existing.progression,
            mergeAccountProgressions(backup.progression, incomingProg)
          );
          const mergedBest = Math.max(existing.bestScore, backup.bestScore, incomingBest);
          const restoredDev: StoredAccountRecord = {
            ...existing,
            betaCode: backup.betaCode,
            passwordSalt: backup.passwordSalt,
            passwordHash: backup.passwordHash,
            createdAt: backup.createdAt || existing.createdAt,
            updatedAt: new Date().toISOString(),
            bestScore: mergedBest,
            progression: mergedProg,
            ...(incomingBike || existing.bikeConfig || backup.bikeConfig
              ? { bikeConfig: incomingBike ?? existing.bikeConfig ?? backup.bikeConfig }
              : {}),
            ...(incomingBuilds || existing.categoryBuilds || backup.categoryBuilds
              ? { categoryBuilds: incomingBuilds ?? existing.categoryBuilds ?? backup.categoryBuilds }
              : {}),
          };
          store.accounts[idx] = restoredDev;
          this.writeFileAtomic(store);
          const publicAccount = toPublicAccount(restoredDev);
          const token = this.createSessionToken(publicAccount);
          return {
            ok: true,
            token,
            account: publicAccount,
            accountBackup: toAccountBackup(restoredDev),
            betaStatus: this.getBetaStatus(store),
          };
        }
        const idMatches = existing.id === backup.id;
        const hashMatches = timingSafeEqualUtf8(existing.passwordHash, backup.passwordHash);
        const isExistingDev = existing.usernameLower === DEV_ACCOUNT_USERNAME.toLowerCase();
        if (!idMatches || !hashMatches || (isExistingDev && !codeMatches)) {
          return {
            ok: false,
            status: 401,
            error: 'Saved device credentials did not match the existing account.',
            betaStatus: statusBefore,
          };
        }

        if (dupLimited.length > 0 && existing.usernameLower !== DEV_ACCOUNT_USERNAME.toLowerCase()) {
          const reason = `Auto-banned: possessed more than 1 of limited bike (${dupLimited.join(', ')}).`;
          store.accounts[idx] = {
            ...existing,
            banned: true,
            bannedReason: reason,
            bannedAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          };
          this.writeFileAtomic(store);
          return {
            ok: false,
            status: 403,
            banned: true,
            bannedReason: reason,
            error: `Account banned: ${reason}`,
            betaStatus: this.getBetaStatus(store),
          };
        }

        if (existing.banned && existing.usernameLower !== DEV_ACCOUNT_USERNAME.toLowerCase()) {
          const reason = existing.bannedReason || 'Account banned by administrator.';
          return {
            ok: false,
            status: 403,
            banned: true,
            bannedReason: reason,
            error: `Account banned: ${reason}`,
            betaStatus: statusBefore,
          };
        }

        const mergedProg = mergeAccountProgressions(
          existing.progression,
          mergeAccountProgressions(backup.progression, incomingProg)
        );
        const mergedBest = Math.max(existing.bestScore, backup.bestScore, incomingBest);
        const updated: StoredAccountRecord = {
          ...existing,
          updatedAt: new Date().toISOString(),
          bestScore: mergedBest,
          progression: mergedProg,
          ...(incomingBike || existing.bikeConfig || backup.bikeConfig
            ? { bikeConfig: incomingBike ?? existing.bikeConfig ?? backup.bikeConfig }
            : {}),
          ...(incomingBuilds || existing.categoryBuilds || backup.categoryBuilds
            ? { categoryBuilds: incomingBuilds ?? existing.categoryBuilds ?? backup.categoryBuilds }
            : {}),
        };
        store.accounts[idx] = updated;
        this.writeFileAtomic(store);

        const publicAccount = toPublicAccount(updated);
        const token = this.createSessionToken(publicAccount);
        return {
          ok: true,
          token,
          account: publicAccount,
          accountBackup: toAccountBackup(updated),
          betaStatus: this.getBetaStatus(store),
        };
      }

      if (backup.banned && !isDev) {
        const reason = backup.bannedReason || 'Account banned by administrator.';
        return {
          ok: false,
          status: 403,
          banned: true,
          bannedReason: reason,
          error: `Account banned: ${reason}`,
          betaStatus: statusBefore,
        };
      }

      if (this.maxAccounts > 0 && statusBefore.betaFull) {
        return {
          ok: false,
          status: 403,
          error: `Account cap reached (${this.maxAccounts}/${this.maxAccounts} accounts claimed).`,
          betaStatus: statusBefore,
        };
      }

      const restoredSlot = this.allocateBetaSlot(store.accounts, backup.betaSlot);
      const restoredCode = isDev ? backup.betaCode : backup.betaCode || '';

      const restored: StoredAccountRecord = {
        id: backup.id,
        username: backup.username,
        usernameLower: backup.username.toLowerCase(),
        betaSlot: restoredSlot,
        betaCode: restoredCode,
        passwordSalt: backup.passwordSalt,
        passwordHash: backup.passwordHash,
        createdAt: backup.createdAt,
        updatedAt: new Date().toISOString(),
        bestScore: Math.max(backup.bestScore, incomingBest),
        progression: mergeAccountProgressions(backup.progression, incomingProg),
        ...(incomingBike || backup.bikeConfig
          ? { bikeConfig: incomingBike ?? backup.bikeConfig }
          : {}),
        ...(incomingBuilds || backup.categoryBuilds
          ? { categoryBuilds: incomingBuilds ?? backup.categoryBuilds }
          : {}),
        ...(dupLimited.length > 0 && !isDev
          ? {
              banned: true,
              bannedReason: `Auto-banned: possessed more than 1 of limited bike (${dupLimited.join(', ')}).`,
              bannedAt: new Date().toISOString(),
            }
          : {}),
      };

      store.accounts.push(restored);
      this.writeFileAtomic(store);

      if (restored.banned && !isDev) {
        const reason = restored.bannedReason || 'Account banned by administrator.';
        return {
          ok: false,
          status: 403,
          banned: true,
          bannedReason: reason,
          error: `Account banned: ${reason}`,
          betaStatus: this.getBetaStatus(store),
        };
      }

      const publicAccount = toPublicAccount(restored);
      const token = this.createSessionToken(publicAccount);
      return {
        ok: true,
        token,
        account: publicAccount,
        accountBackup: toAccountBackup(restored),
        betaStatus: this.getBetaStatus(store),
      };
    });
  }

  public async updateBetaCode(
    accountId: string,
    customBetaCode: unknown
  ): Promise<AccountAuthResult> {
    return this.runSerialized(() => {
      const store = this.readStore();
      const betaStatus = this.getBetaStatus(store);
      const idx = store.accounts.findIndex((a) => a.id === accountId);
      if (idx === -1) {
        return {
          ok: false,
          status: 404,
          error: 'Account not found.',
          betaStatus,
        };
      }

      const customCheck = validateCustomBetaCode(customBetaCode);
      if (!customCheck.ok) {
        return {
          ok: false,
          status: 400,
          error: customCheck.error,
          betaStatus,
        };
      }

      const newKey = canonicalizeBetaCodeKey(customCheck.betaCode);
      const conflict = store.accounts.some(
        (a) => a.id !== accountId && canonicalizeBetaCodeKey(a.betaCode) === newKey
      );
      if (conflict) {
        return {
          ok: false,
          status: 409,
          error: 'That custom Beta Code is already claimed by another player.',
          betaStatus,
        };
      }

      const updated: StoredAccountRecord = {
        ...store.accounts[idx],
        betaCode: customCheck.betaCode,
        updatedAt: new Date().toISOString(),
      };
      store.accounts[idx] = updated;
      this.writeFileAtomic(store);

      const publicAccount = toPublicAccount(updated);
      const token = this.createSessionToken(publicAccount);
      return {
        ok: true,
        token,
        account: publicAccount,
        accountBackup: toAccountBackup(updated),
        betaStatus,
      };
    });
  }

  public getAccountById(accountId: string): PlayerAccountPublic | null {
    const store = this.readStore();
    const found = store.accounts.find((a) => a.id === accountId);
    return found ? toPublicAccount(found) : null;
  }

  public getAccountWithBackupById(accountId: string): {
    account: PlayerAccountPublic;
    accountBackup: AccountBackupPayload;
  } | null {
    const store = this.readStore();
    const found = store.accounts.find((a) => a.id === accountId);
    if (!found) return null;
    return {
      account: toPublicAccount(found),
      accountBackup: toAccountBackup(found),
    };
  }

  public listAllAccounts(): PlayerAccountPublic[] {
    const store = this.readStore();
    return [...store.accounts]
      .sort((a, b) => a.betaSlot - b.betaSlot || a.username.localeCompare(b.username))
      .map(toPublicAccount);
  }

  public async setAccountBan(
    idOrUsername: string,
    banned: boolean,
    reasonRaw?: string
  ): Promise<
    | { ok: true; account: PlayerAccountPublic; accountBackup: AccountBackupPayload }
    | { ok: false; status: number; error: string }
  > {
    const key = idOrUsername.trim();
    if (!key) {
      return { ok: false, status: 400, error: 'Missing target player identifier.' };
    }
    return this.runSerialized(() => {
      const store = this.readStore();
      const idx = store.accounts.findIndex(
        (a) => a.id === key || a.usernameLower === key.toLowerCase()
      );
      if (idx === -1) {
        return { ok: false, status: 404, error: `Player "${key}" not found.` };
      }
      const existing = store.accounts[idx];
      if (banned && existing.usernameLower === DEV_ACCOUNT_USERNAME.toLowerCase()) {
        return {
          ok: false,
          status: 400,
          error: 'The developer account cannot be banned.',
        };
      }
      const cleanReason = banned
        ? (typeof reasonRaw === 'string' && reasonRaw.trim()
            ? reasonRaw.trim().slice(0, 200)
            : 'Banned by Developer Admin.')
        : null;
      const nowIso = new Date().toISOString();
      const updated: StoredAccountRecord = {
        ...existing,
        updatedAt: nowIso,
        banned: banned ? true : undefined,
        bannedReason: banned ? cleanReason : undefined,
        bannedAt: banned ? existing.bannedAt || nowIso : undefined,
      };
      if (!banned) {
        delete updated.banned;
        delete updated.bannedReason;
        delete updated.bannedAt;
      }
      store.accounts[idx] = updated;
      this.writeFileAtomic(store);
      return {
        ok: true,
        account: toPublicAccount(updated),
        accountBackup: toAccountBackup(updated),
      };
    });
  }

  public async autoBanForDuplicateLimitedBikes(
    accountId: string,
    duplicateItemIds: string[]
  ): Promise<{
    account: PlayerAccountPublic;
    accountBackup: AccountBackupPayload;
    reason: string;
  } | null> {
    if (!duplicateItemIds.length) return null;
    return this.runSerialized(() => {
      const store = this.readStore();
      const idx = store.accounts.findIndex((a) => a.id === accountId);
      if (idx === -1) return null;
      const existing = store.accounts[idx];
      if (existing.usernameLower === DEV_ACCOUNT_USERNAME.toLowerCase()) {
        return null;
      }
      const reason = `Auto-banned: possessed more than 1 of limited bike (${duplicateItemIds.join(', ')}).`;
      const nowIso = new Date().toISOString();
      const updated: StoredAccountRecord = {
        ...existing,
        banned: true,
        bannedReason: reason,
        bannedAt: existing.bannedAt || nowIso,
        updatedAt: nowIso,
      };
      store.accounts[idx] = updated;
      this.writeFileAtomic(store);
      return {
        account: toPublicAccount(updated),
        accountBackup: toAccountBackup(updated),
        reason,
      };
    });
  }

  public async adminGrantToAccount(
    idOrUsername: string,
    input: {
      cashDelta?: number;
      spDelta?: number;
      rpDelta?: number;
      grantItemIds?: string[];
      removeItemIds?: string[];
      resetProgression?: boolean;
    }
  ): Promise<
    | { ok: true; account: PlayerAccountPublic; accountBackup: AccountBackupPayload }
    | { ok: false; status: number; error: string }
  > {
    const key = idOrUsername.trim();
    if (!key) {
      return { ok: false, status: 400, error: 'Missing target player identifier.' };
    }
    return this.runSerialized(() => {
      const store = this.readStore();
      const idx = store.accounts.findIndex(
        (a) => a.id === key || a.usernameLower === key.toLowerCase()
      );
      if (idx === -1) {
        return { ok: false, status: 404, error: `Player "${key}" not found.` };
      }
      const existing = store.accounts[idx];
      let nextProg = input.resetProgression
        ? { ...DEFAULT_PLAYER_PROGRESSION }
        : normalizePlayerProgression(existing.progression);

      if (typeof input.cashDelta === 'number' && Number.isFinite(input.cashDelta) && input.cashDelta !== 0) {
        nextProg = adminGrantCash(nextProg, Math.trunc(input.cashDelta));
      }
      if (typeof input.spDelta === 'number' && Number.isFinite(input.spDelta) && input.spDelta !== 0) {
        nextProg = adminGrantSkillPoints(nextProg, Math.trunc(input.spDelta));
      }
      if (typeof input.rpDelta === 'number' && Number.isFinite(input.rpDelta) && input.rpDelta !== 0) {
        nextProg = adminGrantRankPoints(nextProg, Math.trunc(input.rpDelta));
      }
      if (Array.isArray(input.grantItemIds)) {
        for (const rawItemId of input.grantItemIds) {
          if (typeof rawItemId === 'string' && rawItemId.trim()) {
            nextProg = adminGrantItem(nextProg, rawItemId);
          }
        }
      }
      if (Array.isArray(input.removeItemIds) && input.removeItemIds.length > 0) {
        const removeSet = new Set(
          input.removeItemIds
            .filter((s): s is string => typeof s === 'string')
            .map((s) => s.trim())
        );
        nextProg = {
          ...nextProg,
          ownedItems: nextProg.ownedItems.filter((id) => !removeSet.has(id)),
        };
      }

      const updated: StoredAccountRecord = {
        ...existing,
        updatedAt: new Date().toISOString(),
        progression: normalizePlayerProgression(nextProg),
      };
      store.accounts[idx] = updated;
      this.writeFileAtomic(store);
      return {
        ok: true,
        account: toPublicAccount(updated),
        accountBackup: toAccountBackup(updated),
      };
    });
  }

  public async saveAccountProgress(
    accountId: string,
    patch: {
      progression?: Partial<PlayerProgression>;
      bestScore?: number;
      bikeConfig?: Partial<BikeConfig>;
      categoryBuilds?: Partial<CategoryBikeBuilds>;
    }
  ): Promise<PlayerAccountPublic | null> {
    return this.runSerialized(() => {
      const store = this.readStore();
      const idx = store.accounts.findIndex((a) => a.id === accountId);
      if (idx === -1) return null;

      const existing = store.accounts[idx];
      if (existing.banned && existing.usernameLower !== DEV_ACCOUNT_USERNAME.toLowerCase()) {
        return toPublicAccount(existing);
      }
      const nextProgression = patch.progression
        ? normalizePlayerProgression(patch.progression)
        : normalizePlayerProgression(existing.progression);
      const incomingBest =
        typeof patch.bestScore === 'number' && Number.isFinite(patch.bestScore)
          ? Math.max(0, Math.floor(patch.bestScore))
          : existing.bestScore;
      const nextBestScore = Math.max(existing.bestScore, incomingBest);

      const nextBikeConfig = patch.bikeConfig
        ? normalizeBikeConfig(patch.bikeConfig)
        : existing.bikeConfig;
      const nextCategoryBuilds = patch.categoryBuilds
        ? normalizeCategoryBuilds(patch.categoryBuilds)
        : existing.categoryBuilds;

      const updated: StoredAccountRecord = {
        ...existing,
        updatedAt: new Date().toISOString(),
        bestScore: nextBestScore,
        progression: nextProgression,
        ...(nextBikeConfig ? { bikeConfig: nextBikeConfig } : {}),
        ...(nextCategoryBuilds ? { categoryBuilds: nextCategoryBuilds } : {}),
      };
      store.accounts[idx] = updated;
      this.writeFileAtomic(store);
      return toPublicAccount(updated);
    });
  }

  public getDsLeaderboard(limit = 25): DsLeaderboardEntry[] {
    const store = this.readStore();
    const entries: DsLeaderboardEntry[] = store.accounts.map((acc) => {
      const prog = normalizePlayerProgression(acc.progression);
      const rank = getRankTier(prog.rankPoints);
      return {
        betaSlot: acc.betaSlot,
        username: acc.username,
        rankName: rank.name,
        rankPoints: prog.rankPoints,
        dsRaces: prog.dsRaces,
        dsWins: prog.dsWins,
        dsLosses: prog.dsLosses,
        dsBestTimeSec: prog.dsBestTimeSec,
      };
    });

    entries.sort((a, b) => {
      if (b.dsWins !== a.dsWins) return b.dsWins - a.dsWins;
      if (b.rankPoints !== a.rankPoints) return b.rankPoints - a.rankPoints;
      if (a.dsBestTimeSec !== null && b.dsBestTimeSec !== null) {
        return a.dsBestTimeSec - b.dsBestTimeSec;
      }
      if (a.dsBestTimeSec !== null) return -1;
      if (b.dsBestTimeSec !== null) return 1;
      return a.betaSlot - b.betaSlot;
    });

    return entries.slice(0, Math.max(1, limit));
  }

  public exportAllAccountBackups(): AccountBackupPayload[] {
    const store = this.readStore();
    return store.accounts.filter(isDevAccountClaimedRecord).map(toAccountBackup);
  }

  public async importAccountBackups(
    rawAccounts: unknown,
    options: { onlyInsertMissingOrEmptyExisting?: boolean } = {}
  ): Promise<{
    importedCount: number;
    createdCount: number;
    updatedCount: number;
    accounts: AccountBackupPayload[];
  }> {
    return this.runSerialized(() => {
      const store = this.readStore();
      if (!Array.isArray(rawAccounts) || rawAccounts.length === 0) {
        return {
          importedCount: 0,
          createdCount: 0,
          updatedCount: 0,
          accounts: store.accounts.map(toAccountBackup),
        };
      }

      const usedCodeKeys = new Map<string, string>();
      for (const acc of store.accounts) {
        usedCodeKeys.set(canonicalizeBetaCodeKey(acc.betaCode), acc.id);
      }

      let createdCount = 0;
      let updatedCount = 0;

      for (const rawItem of rawAccounts) {
        const backup = parseAccountBackup(rawItem);
        if (!backup) continue;

        const usernameLower = backup.username.toLowerCase();
        const idx = store.accounts.findIndex(
          (a) => a.id === backup.id || a.usernameLower === usernameLower
        );

        if (idx !== -1) {
          const existing = store.accounts[idx];
          const existingFresh = isFreshDefaultAccount(existing);
          if (options.onlyInsertMissingOrEmptyExisting && !existingFresh) {
            continue;
          }

          const existingBackup = toAccountBackup(existing);
          const merged = mergeAccountBackupRecords(existingBackup, backup, 'import');

          const desiredCodeKey = canonicalizeBetaCodeKey(merged.betaCode);
          const ownerOfCode = usedCodeKeys.get(desiredCodeKey);
          const safeBetaCode =
            ownerOfCode && ownerOfCode !== existing.id ? existing.betaCode : merged.betaCode;
          if (safeBetaCode !== existing.betaCode) {
            usedCodeKeys.delete(canonicalizeBetaCodeKey(existing.betaCode));
            usedCodeKeys.set(canonicalizeBetaCodeKey(safeBetaCode), existing.id);
          }

          const updatedRecord: StoredAccountRecord = {
            id: existing.id,
            username: existing.username,
            usernameLower: existing.usernameLower,
            betaSlot: existing.betaSlot,
            betaCode: safeBetaCode,
            passwordSalt: merged.passwordSalt,
            passwordHash: merged.passwordHash,
            createdAt: merged.createdAt,
            updatedAt: merged.updatedAt,
            bestScore: merged.bestScore,
            progression: normalizePlayerProgression(merged.progression),
            ...(merged.bikeConfig ? { bikeConfig: merged.bikeConfig } : {}),
            ...(merged.categoryBuilds ? { categoryBuilds: merged.categoryBuilds } : {}),
            ...(merged.banned
              ? {
                  banned: true,
                  bannedReason: merged.bannedReason ?? null,
                  bannedAt: merged.bannedAt ?? null,
                }
              : {}),
          };
          store.accounts[idx] = updatedRecord;
          updatedCount += 1;
        } else {
          if (this.maxAccounts > 0 && store.accounts.length >= this.maxAccounts) {
            continue;
          }
          const restoredId = store.accounts.some((a) => a.id === backup.id)
            ? crypto.randomUUID()
            : backup.id;
          const restoredSlot = this.allocateBetaSlot(store.accounts, backup.betaSlot);
          const restoredCode =
            usernameLower === DEV_ACCOUNT_USERNAME.toLowerCase()
              ? backup.betaCode
              : backup.betaCode || '';
          if (restoredCode) {
            usedCodeKeys.set(canonicalizeBetaCodeKey(restoredCode), restoredId);
          }

          const restoredRecord: StoredAccountRecord = {
            id: restoredId,
            username: backup.username,
            usernameLower,
            betaSlot: restoredSlot,
            betaCode: restoredCode,
            passwordSalt: backup.passwordSalt,
            passwordHash: backup.passwordHash,
            createdAt: backup.createdAt,
            updatedAt: backup.updatedAt,
            bestScore: backup.bestScore,
            progression: normalizePlayerProgression(backup.progression),
            ...(backup.bikeConfig ? { bikeConfig: backup.bikeConfig } : {}),
            ...(backup.categoryBuilds ? { categoryBuilds: backup.categoryBuilds } : {}),
            ...(backup.banned
              ? {
                  banned: true,
                  bannedReason: backup.bannedReason ?? null,
                  bannedAt: backup.bannedAt ?? null,
                }
              : {}),
          };
          store.accounts.push(restoredRecord);
          createdCount += 1;
        }
      }

      if (createdCount > 0 || updatedCount > 0) {
        this.writeFileAtomic(store);
      }

      return {
        importedCount: createdCount + updatedCount,
        createdCount,
        updatedCount,
        accounts: store.accounts.map(toAccountBackup),
      };
    });
  }

  public async wipeAllNonDevPlayerData(): Promise<{
    deletedCount: number;
    accounts: AccountBackupPayload[];
  }> {
    return this.runSerialized(() => {
      const store = this.readStore();
      const devLower = DEV_ACCOUNT_USERNAME.toLowerCase();
      const kept: StoredAccountRecord[] = [];
      let deletedCount = 0;
      for (const acc of store.accounts) {
        if (acc.usernameLower === devLower) {
          kept.push(acc);
        } else {
          deletedCount += 1;
        }
      }
      store.accounts = kept;
      this.writeFileAtomic(store);
      return {
        deletedCount,
        accounts: store.accounts.filter(isDevAccountClaimedRecord).map(toAccountBackup),
      };
    });
  }
}
