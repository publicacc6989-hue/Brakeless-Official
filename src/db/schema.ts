import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  real,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  role: text('role').notNull().default('player'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const playerSaves = pgTable('player_saves', {
  uid: text('uid').primaryKey(),
  payload: jsonb('payload').$type<Record<string, unknown>>().notNull(),
  clientUpdatedAt: text('client_updated_at').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const leaderboardEntries = pgTable(
  'leaderboard_entries',
  {
    uid: text('uid').primaryKey(),
    username: text('username').notNull(),
    betaSlot: integer('beta_slot').notNull().default(0),
    rankName: text('rank_name').notNull(),
    rankPoints: integer('rank_points').notNull().default(0),
    dsRaces: integer('ds_races').notNull().default(0),
    dsWins: integer('ds_wins').notNull().default(0),
    dsLosses: integer('ds_losses').notNull().default(0),
    dsBestTimeSec: real('ds_best_time_sec').notNull().default(0),
    isPublic: boolean('is_public').notNull().default(true),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [index('leaderboard_rank_idx').on(t.rankPoints)]
);

export const devStudioConfig = pgTable('dev_studio_config', {
  key: text('key').primaryKey(),
  ownerUid: text('owner_uid').notNull(),
  version: integer('version').notNull().default(1),
  clientUpdatedAt: text('client_updated_at').notNull(),
  publicConfig: jsonb('public_config').$type<Record<string, unknown>>().notNull(),
  catalogItemIds: jsonb('catalog_item_ids').$type<string[]>().notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const devStudioItems = pgTable(
  'dev_studio_items',
  {
    itemId: text('item_id').primaryKey(),
    ownerUid: text('owner_uid').notNull(),
    kind: text('kind').notNull(),
    itemKey: text('item_key').notNull(),
    data: jsonb('data').$type<Record<string, unknown>>().notNull(),
    chunkRefs: jsonb('chunk_refs').$type<string[]>().notNull(),
    deleted: boolean('deleted').notNull().default(false),
    clientUpdatedAt: text('client_updated_at').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [index('dev_studio_items_kind_idx').on(t.kind)]
);

export const devStudioChunks = pgTable(
  'dev_studio_chunks',
  {
    chunkId: text('chunk_id').primaryKey(),
    parentItemId: text('parent_item_id').notNull(),
    ownerUid: text('owner_uid').notNull(),
    chunkIndex: integer('chunk_index').notNull(),
    data: text('data').notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [index('dev_studio_chunks_parent_idx').on(t.parentItemId)]
);

export const devStudioBackups = pgTable('dev_studio_backups', {
  backupId: text('backup_id').primaryKey(),
  ownerUid: text('owner_uid').notNull(),
  accounts: jsonb('accounts').$type<Record<string, unknown>[]>().notNull(),
  clientUpdatedAt: text('client_updated_at').notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const feedbackReports = pgTable(
  'feedback_reports',
  {
    id: text('id').primaryKey(),
    ownerUid: text('owner_uid'),
    type: text('type').notNull(),
    status: text('status').notNull().default('open'),
    title: text('title').notNull(),
    description: text('description').notNull(),
    reporterName: text('reporter_name').notNull(),
    mapId: text('map_id').notNull().default(''),
    appVersion: text('app_version').notNull().default(''),
    deviceInfo: text('device_info').notNull().default(''),
    devNote: text('dev_note').notNull().default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [index('feedback_reports_created_idx').on(t.createdAt)]
);
