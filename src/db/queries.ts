import { desc, eq, inArray, sql } from 'drizzle-orm';
import { db } from './index.ts';
import {
  devStudioBackups,
  devStudioChunks,
  devStudioConfig,
  devStudioItems,
  feedbackReports,
  leaderboardEntries,
  playerSaves,
  users,
} from './schema.ts';
import type { FeedbackReport, FeedbackStatus, FeedbackType } from '../game/feedbackTypes.ts';

const PUBLIC_CONFIG_KEY = 'public';

function wrapDbError(action: string, error: unknown): Error {
  console.error(`[CloudSQL] Error ${action}:`, error);
  return new Error(`Database error while ${action}.`, { cause: error });
}

// ---------------------------------------------------------------------------
// Users & Admin Role
// ---------------------------------------------------------------------------

export async function upsertUserRecord(params: {
  uid: string;
  email: string;
  role: 'admin' | 'player';
}) {
  try {
    const now = new Date();
    const [row] = await db
      .insert(users)
      .values({
        uid: params.uid,
        email: params.email.slice(0, 320),
        role: params.role,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email: params.email.slice(0, 320),
          role: params.role,
          updatedAt: now,
        },
      })
      .returning();
    return row ?? null;
  } catch (error) {
    throw wrapDbError('saving user account', error);
  }
}

export async function getUserRoleByUid(uid: string): Promise<string | null> {
  try {
    const [row] = await db
      .select({ role: users.role })
      .from(users)
      .where(eq(users.uid, uid))
      .limit(1);
    return row?.role ?? null;
  } catch (error) {
    throw wrapDbError('reading user role', error);
  }
}

// ---------------------------------------------------------------------------
// Player Saves (strictly scoped by authenticated uid)
// ---------------------------------------------------------------------------

export async function getPlayerSaveByUid(uid: string) {
  try {
    const [row] = await db
      .select()
      .from(playerSaves)
      .where(eq(playerSaves.uid, uid))
      .limit(1);
    return row ?? null;
  } catch (error) {
    throw wrapDbError('loading player save', error);
  }
}

export async function upsertPlayerSaveByUid(params: {
  uid: string;
  payload: Record<string, unknown>;
  clientUpdatedAt: string;
}) {
  try {
    const now = new Date();
    const [row] = await db
      .insert(playerSaves)
      .values({
        uid: params.uid,
        payload: params.payload,
        clientUpdatedAt: params.clientUpdatedAt.slice(0, 64),
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: playerSaves.uid,
        set: {
          payload: params.payload,
          clientUpdatedAt: params.clientUpdatedAt.slice(0, 64),
          updatedAt: now,
        },
      })
      .returning();
    return row ?? null;
  } catch (error) {
    throw wrapDbError('saving player progress', error);
  }
}

// ---------------------------------------------------------------------------
// Public Leaderboard
// ---------------------------------------------------------------------------

export interface LeaderboardEntryInput {
  uid: string;
  username: string;
  betaSlot: number;
  rankName: string;
  rankPoints: number;
  dsRaces: number;
  dsWins: number;
  dsLosses: number;
  dsBestTimeSec: number;
  isPublic: boolean;
}

export async function upsertLeaderboardEntrySql(entry: LeaderboardEntryInput) {
  try {
    const now = new Date();
    const [row] = await db
      .insert(leaderboardEntries)
      .values({
        uid: entry.uid,
        username: entry.username.slice(0, 32),
        betaSlot: Math.max(0, Math.round(entry.betaSlot || 0)),
        rankName: entry.rankName.slice(0, 48),
        rankPoints: Math.max(0, Math.round(entry.rankPoints || 0)),
        dsRaces: Math.max(0, Math.round(entry.dsRaces || 0)),
        dsWins: Math.max(0, Math.round(entry.dsWins || 0)),
        dsLosses: Math.max(0, Math.round(entry.dsLosses || 0)),
        dsBestTimeSec: Number.isFinite(entry.dsBestTimeSec) ? entry.dsBestTimeSec : 0,
        isPublic: Boolean(entry.isPublic),
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: leaderboardEntries.uid,
        set: {
          username: entry.username.slice(0, 32),
          betaSlot: Math.max(0, Math.round(entry.betaSlot || 0)),
          rankName: entry.rankName.slice(0, 48),
          rankPoints: Math.max(0, Math.round(entry.rankPoints || 0)),
          dsRaces: Math.max(0, Math.round(entry.dsRaces || 0)),
          dsWins: Math.max(0, Math.round(entry.dsWins || 0)),
          dsLosses: Math.max(0, Math.round(entry.dsLosses || 0)),
          dsBestTimeSec: Number.isFinite(entry.dsBestTimeSec) ? entry.dsBestTimeSec : 0,
          isPublic: Boolean(entry.isPublic),
          updatedAt: now,
        },
      })
      .returning();
    return row ?? null;
  } catch (error) {
    throw wrapDbError('updating leaderboard entry', error);
  }
}

export async function listPublicLeaderboardSql(maxItems = 50) {
  try {
    const bounded = Math.max(1, Math.min(200, Math.round(maxItems || 50)));
    return await db
      .select({
        uid: leaderboardEntries.uid,
        username: leaderboardEntries.username,
        betaSlot: leaderboardEntries.betaSlot,
        rankName: leaderboardEntries.rankName,
        rankPoints: leaderboardEntries.rankPoints,
        dsRaces: leaderboardEntries.dsRaces,
        dsWins: leaderboardEntries.dsWins,
        dsLosses: leaderboardEntries.dsLosses,
        dsBestTimeSec: leaderboardEntries.dsBestTimeSec,
        isPublic: leaderboardEntries.isPublic,
        updatedAt: leaderboardEntries.updatedAt,
      })
      .from(leaderboardEntries)
      .where(eq(leaderboardEntries.isPublic, true))
      .orderBy(desc(leaderboardEntries.rankPoints))
      .limit(bounded);
  } catch (error) {
    throw wrapDbError('loading leaderboard', error);
  }
}

// ---------------------------------------------------------------------------
// Dev Studio Public Config
// ---------------------------------------------------------------------------

export async function getDevStudioPublicConfigSql() {
  try {
    const [row] = await db
      .select()
      .from(devStudioConfig)
      .where(eq(devStudioConfig.key, PUBLIC_CONFIG_KEY))
      .limit(1);
    return row ?? null;
  } catch (error) {
    throw wrapDbError('loading dev studio config', error);
  }
}

export async function upsertDevStudioPublicConfigSql(params: {
  ownerUid: string;
  version: number;
  clientUpdatedAt: string;
  publicConfig: Record<string, unknown>;
  catalogItemIds: string[];
}) {
  try {
    const now = new Date();
    const [row] = await db
      .insert(devStudioConfig)
      .values({
        key: PUBLIC_CONFIG_KEY,
        ownerUid: params.ownerUid,
        version: Math.max(1, Math.min(1000, Math.round(params.version || 1))),
        clientUpdatedAt: params.clientUpdatedAt.slice(0, 64),
        publicConfig: params.publicConfig,
        catalogItemIds: params.catalogItemIds.slice(0, 250),
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: devStudioConfig.key,
        set: {
          ownerUid: params.ownerUid,
          version: Math.max(1, Math.min(1000, Math.round(params.version || 1))),
          clientUpdatedAt: params.clientUpdatedAt.slice(0, 64),
          publicConfig: params.publicConfig,
          catalogItemIds: params.catalogItemIds.slice(0, 250),
          updatedAt: now,
        },
      })
      .returning();
    return row ?? null;
  } catch (error) {
    throw wrapDbError('saving dev studio config', error);
  }
}

// ---------------------------------------------------------------------------
// Dev Studio Items & Chunks
// ---------------------------------------------------------------------------

export async function getDevStudioItemSql(itemId: string) {
  try {
    const [row] = await db
      .select()
      .from(devStudioItems)
      .where(eq(devStudioItems.itemId, itemId))
      .limit(1);
    return row ?? null;
  } catch (error) {
    throw wrapDbError('loading studio item', error);
  }
}

export async function getDevStudioItemsByIdsSql(ids: string[]) {
  if (ids.length === 0) return [];
  try {
    return await db
      .select()
      .from(devStudioItems)
      .where(inArray(devStudioItems.itemId, ids.slice(0, 250)));
  } catch (error) {
    throw wrapDbError('loading studio items', error);
  }
}

export async function listDevStudioItemsSql() {
  try {
    return await db.select().from(devStudioItems).limit(500);
  } catch (error) {
    throw wrapDbError('listing studio items', error);
  }
}

export async function upsertDevStudioItemSql(params: {
  itemId: string;
  ownerUid: string;
  kind: string;
  itemKey: string;
  data: Record<string, unknown>;
  chunkRefs: string[];
  deleted?: boolean;
  clientUpdatedAt: string;
}) {
  try {
    const now = new Date();
    const [row] = await db
      .insert(devStudioItems)
      .values({
        itemId: params.itemId.slice(0, 128),
        ownerUid: params.ownerUid,
        kind: params.kind.slice(0, 64),
        itemKey: params.itemKey.slice(0, 128),
        data: params.data,
        chunkRefs: params.chunkRefs.slice(0, 128),
        deleted: Boolean(params.deleted),
        clientUpdatedAt: params.clientUpdatedAt.slice(0, 64),
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: devStudioItems.itemId,
        set: {
          kind: params.kind.slice(0, 64),
          itemKey: params.itemKey.slice(0, 128),
          data: params.data,
          chunkRefs: params.chunkRefs.slice(0, 128),
          deleted: Boolean(params.deleted),
          clientUpdatedAt: params.clientUpdatedAt.slice(0, 64),
          updatedAt: now,
        },
      })
      .returning();
    return row ?? null;
  } catch (error) {
    throw wrapDbError('saving studio item', error);
  }
}

export async function deleteDevStudioItemSql(itemId: string): Promise<boolean> {
  try {
    await db.delete(devStudioChunks).where(eq(devStudioChunks.parentItemId, itemId));
    const deleted = await db
      .delete(devStudioItems)
      .where(eq(devStudioItems.itemId, itemId))
      .returning({ itemId: devStudioItems.itemId });
    return deleted.length > 0;
  } catch (error) {
    throw wrapDbError('deleting studio item', error);
  }
}

export async function getDevStudioChunkSql(chunkId: string) {
  try {
    const [row] = await db
      .select()
      .from(devStudioChunks)
      .where(eq(devStudioChunks.chunkId, chunkId))
      .limit(1);
    return row ?? null;
  } catch (error) {
    throw wrapDbError('loading studio chunk', error);
  }
}

export async function getDevStudioChunksByParentSql(parentItemId: string) {
  try {
    return await db
      .select()
      .from(devStudioChunks)
      .where(eq(devStudioChunks.parentItemId, parentItemId))
      .orderBy(devStudioChunks.chunkIndex);
  } catch (error) {
    throw wrapDbError('loading studio chunks for item', error);
  }
}

export async function getDevStudioChunksByParentIdsSql(parentItemIds: string[]) {
  if (parentItemIds.length === 0) return [];
  try {
    const out: Array<typeof devStudioChunks.$inferSelect> = [];
    for (let i = 0; i < parentItemIds.length; i += 50) {
      const batch = parentItemIds.slice(i, i + 50);
      const rows = await db
        .select()
        .from(devStudioChunks)
        .where(inArray(devStudioChunks.parentItemId, batch))
        .orderBy(devStudioChunks.chunkIndex);
      out.push(...rows);
    }
    return out;
  } catch (error) {
    throw wrapDbError('loading studio chunks for items', error);
  }
}

export async function upsertDevStudioChunkSql(params: {
  chunkId: string;
  parentItemId: string;
  ownerUid: string;
  chunkIndex: number;
  data: string;
}) {
  try {
    const now = new Date();
    const [row] = await db
      .insert(devStudioChunks)
      .values({
        chunkId: params.chunkId.slice(0, 128),
        parentItemId: params.parentItemId.slice(0, 128),
        ownerUid: params.ownerUid,
        chunkIndex: Math.max(0, Math.round(params.chunkIndex || 0)),
        data: params.data,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: devStudioChunks.chunkId,
        set: {
          parentItemId: params.parentItemId.slice(0, 128),
          chunkIndex: Math.max(0, Math.round(params.chunkIndex || 0)),
          data: params.data,
          updatedAt: now,
        },
      })
      .returning({ chunkId: devStudioChunks.chunkId });
    return row ?? null;
  } catch (error) {
    throw wrapDbError('saving studio chunk', error);
  }
}

export async function upsertDevStudioChunksBatchSql(
  chunks: Array<{
    chunkId: string;
    parentItemId: string;
    ownerUid: string;
    chunkIndex: number;
    data: string;
  }>
): Promise<number> {
  if (chunks.length === 0) return 0;
  try {
    const now = new Date();
    let written = 0;
    for (let i = 0; i < chunks.length; i += 6) {
      const slice = chunks.slice(i, i + 6).map((ch) => ({
        chunkId: ch.chunkId.slice(0, 128),
        parentItemId: ch.parentItemId.slice(0, 128),
        ownerUid: ch.ownerUid,
        chunkIndex: Math.max(0, Math.round(ch.chunkIndex || 0)),
        data: ch.data,
        updatedAt: now,
      }));
      await db
        .insert(devStudioChunks)
        .values(slice)
        .onConflictDoUpdate({
          target: devStudioChunks.chunkId,
          set: {
            parentItemId: sql`excluded.parent_item_id`,
            chunkIndex: sql`excluded.chunk_index`,
            data: sql`excluded.data`,
            updatedAt: now,
          },
        });
      written += slice.length;
    }
    return written;
  } catch (error) {
    throw wrapDbError('batch saving studio chunks', error);
  }
}

export async function deleteDevStudioChunkSql(chunkId: string): Promise<boolean> {
  try {
    const deleted = await db
      .delete(devStudioChunks)
      .where(eq(devStudioChunks.chunkId, chunkId))
      .returning({ chunkId: devStudioChunks.chunkId });
    return deleted.length > 0;
  } catch (error) {
    throw wrapDbError('deleting studio chunk', error);
  }
}

export async function wipeDevStudioMeshesSql(): Promise<{ deletedItems: number }> {
  try {
    const allItems = await db
      .select({ itemId: devStudioItems.itemId })
      .from(devStudioItems);
    await db.delete(devStudioChunks);
    await db.delete(devStudioItems);
    const existingCfg = await getDevStudioPublicConfigSql();
    if (existingCfg) {
      await db
        .update(devStudioConfig)
        .set({
          catalogItemIds: [],
          clientUpdatedAt: new Date().toISOString().slice(0, 64),
          updatedAt: new Date(),
        })
        .where(eq(devStudioConfig.key, PUBLIC_CONFIG_KEY));
    }
    return { deletedItems: allItems.length };
  } catch (error) {
    throw wrapDbError('wiping uploaded meshes', error);
  }
}

// ---------------------------------------------------------------------------
// Dev Studio Admin Backups
// ---------------------------------------------------------------------------

export async function getDevStudioBackupSql(backupId: string) {
  try {
    const [row] = await db
      .select()
      .from(devStudioBackups)
      .where(eq(devStudioBackups.backupId, backupId))
      .limit(1);
    return row ?? null;
  } catch (error) {
    throw wrapDbError('loading studio backup', error);
  }
}

export async function upsertDevStudioBackupSql(params: {
  backupId: string;
  ownerUid: string;
  accounts: Record<string, unknown>[];
  clientUpdatedAt: string;
}) {
  try {
    const now = new Date();
    const [row] = await db
      .insert(devStudioBackups)
      .values({
        backupId: params.backupId.slice(0, 64),
        ownerUid: params.ownerUid,
        accounts: params.accounts.slice(0, 1000),
        clientUpdatedAt: params.clientUpdatedAt.slice(0, 64),
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: devStudioBackups.backupId,
        set: {
          ownerUid: params.ownerUid,
          accounts: params.accounts.slice(0, 1000),
          clientUpdatedAt: params.clientUpdatedAt.slice(0, 64),
          updatedAt: now,
        },
      })
      .returning();
    return row ?? null;
  } catch (error) {
    throw wrapDbError('saving studio backup', error);
  }
}

// ---------------------------------------------------------------------------
// Player Feedback Reports (Bugs & Suggestions)
// ---------------------------------------------------------------------------

function rowToFeedbackReport(row: typeof feedbackReports.$inferSelect): FeedbackReport {
  return {
    id: row.id,
    ownerUid: row.ownerUid ?? undefined,
    type: (row.type === 'suggestion' ? 'suggestion' : 'bug') as FeedbackType,
    status: (['open', 'in_progress', 'resolved', 'dismissed'].includes(row.status)
      ? row.status
      : 'open') as FeedbackStatus,
    title: row.title,
    description: row.description,
    reporterName: row.reporterName,
    mapId: row.mapId,
    appVersion: row.appVersion,
    deviceInfo: row.deviceInfo,
    devNote: row.devNote,
    source: 'cloud',
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function createFeedbackReportSql(report: FeedbackReport): Promise<FeedbackReport> {
  try {
    const now = new Date();
    const [row] = await db
      .insert(feedbackReports)
      .values({
        id: report.id,
        ownerUid: report.ownerUid ?? null,
        type: report.type,
        status: 'open',
        title: report.title,
        description: report.description,
        reporterName: report.reporterName,
        mapId: report.mapId || '',
        appVersion: report.appVersion || '',
        deviceInfo: report.deviceInfo || '',
        devNote: '',
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoNothing({ target: feedbackReports.id })
      .returning();
    if (row) return rowToFeedbackReport(row);
    const [existing] = await db
      .select()
      .from(feedbackReports)
      .where(eq(feedbackReports.id, report.id))
      .limit(1);
    return existing ? rowToFeedbackReport(existing) : { ...report, source: 'cloud' };
  } catch (error) {
    throw wrapDbError('saving feedback report', error);
  }
}

export async function listFeedbackReportsSql(maxItems = 150): Promise<FeedbackReport[]> {
  try {
    const bounded = Math.max(1, Math.min(200, Math.round(maxItems || 150)));
    const rows = await db
      .select()
      .from(feedbackReports)
      .orderBy(desc(feedbackReports.createdAt))
      .limit(bounded);
    return rows.map(rowToFeedbackReport);
  } catch (error) {
    throw wrapDbError('loading feedback reports', error);
  }
}

export async function updateFeedbackReportSql(
  id: string,
  patch: { status?: FeedbackStatus; devNote?: string }
): Promise<FeedbackReport | null> {
  try {
    const setValues: Partial<typeof feedbackReports.$inferInsert> = {
      updatedAt: new Date(),
    };
    if (patch.status !== undefined) setValues.status = patch.status;
    if (patch.devNote !== undefined) setValues.devNote = patch.devNote;
    const [row] = await db
      .update(feedbackReports)
      .set(setValues)
      .where(eq(feedbackReports.id, id))
      .returning();
    return row ? rowToFeedbackReport(row) : null;
  } catch (error) {
    throw wrapDbError('updating feedback report', error);
  }
}

export async function deleteFeedbackReportSql(id: string): Promise<boolean> {
  try {
    const deleted = await db
      .delete(feedbackReports)
      .where(eq(feedbackReports.id, id))
      .returning({ id: feedbackReports.id });
    return deleted.length > 0;
  } catch (error) {
    throw wrapDbError('deleting feedback report', error);
  }
}
