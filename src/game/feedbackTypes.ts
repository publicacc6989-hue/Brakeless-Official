export type FeedbackType = 'bug' | 'suggestion';
export type FeedbackStatus = 'open' | 'in_progress' | 'resolved' | 'dismissed';
export type FeedbackSource = 'server' | 'cloud' | 'both';

export const FEEDBACK_LIMITS = {
  maxIdLen: 128,
  maxTitleLen: 120,
  maxDescriptionLen: 1500,
  maxReporterNameLen: 48,
  maxMapIdLen: 64,
  maxAppVersionLen: 32,
  maxDeviceInfoLen: 180,
  maxDevNoteLen: 600,
  maxStoredReports: 500,
} as const;

export const FEEDBACK_TYPES: readonly FeedbackType[] = ['bug', 'suggestion'];
export const FEEDBACK_STATUSES: readonly FeedbackStatus[] = [
  'open',
  'in_progress',
  'resolved',
  'dismissed',
];

export const FEEDBACK_STATUS_LABELS: Record<FeedbackStatus, string> = {
  open: 'Open',
  in_progress: 'In Progress',
  resolved: 'Resolved',
  dismissed: 'Dismissed',
};

export interface FeedbackReportInput {
  type: FeedbackType;
  title: string;
  description: string;
  reporterName?: string;
  mapId?: string;
  appVersion?: string;
  deviceInfo?: string;
}

export interface FeedbackReport {
  id: string;
  ownerUid?: string;
  type: FeedbackType;
  status: FeedbackStatus;
  title: string;
  description: string;
  reporterName: string;
  mapId: string;
  appVersion: string;
  deviceInfo: string;
  devNote: string;
  source: FeedbackSource;
  createdAt: string;
  updatedAt: string;
}

export interface FeedbackSummaryStats {
  total: number;
  open: number;
  inProgress: number;
  resolved: number;
  dismissed: number;
  bugs: number;
  suggestions: number;
}

const VALID_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;

export function isValidFeedbackId(id: string): boolean {
  return VALID_ID_RE.test(id);
}

export function sanitizeFeedbackText(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.replace(/\r\n/g, '\n').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim().slice(0, maxLen);
}

export function normalizeFeedbackType(value: unknown): FeedbackType {
  return value === 'bug' ? 'bug' : 'suggestion';
}

export function normalizeFeedbackStatus(value: unknown): FeedbackStatus {
  if (value === 'in_progress' || value === 'resolved' || value === 'dismissed') return value;
  return 'open';
}

export function validateAndNormalizeFeedbackInput(raw: unknown): {
  ok: true;
  input: Required<FeedbackReportInput>;
} | {
  ok: false;
  error: string;
} {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, error: 'Invalid feedback payload.' };
  }
  const obj = raw as Record<string, unknown>;
  const type = obj.type === 'bug' || obj.type === 'suggestion' ? obj.type : null;
  if (!type) {
    return { ok: false, error: 'Please select Bug Report or Suggestion.' };
  }
  const title = sanitizeFeedbackText(obj.title, FEEDBACK_LIMITS.maxTitleLen);
  if (title.length < 3) {
    return { ok: false, error: 'Title must be at least 3 characters.' };
  }
  const description = sanitizeFeedbackText(obj.description, FEEDBACK_LIMITS.maxDescriptionLen);
  if (description.length < 6) {
    return { ok: false, error: 'Please include a short description (at least 6 characters).' };
  }
  const reporterName =
    sanitizeFeedbackText(obj.reporterName, FEEDBACK_LIMITS.maxReporterNameLen) || 'Guest';
  const mapId = sanitizeFeedbackText(obj.mapId, FEEDBACK_LIMITS.maxMapIdLen);
  const appVersion = sanitizeFeedbackText(obj.appVersion, FEEDBACK_LIMITS.maxAppVersionLen);
  const deviceInfo = sanitizeFeedbackText(obj.deviceInfo, FEEDBACK_LIMITS.maxDeviceInfoLen);

  return {
    ok: true,
    input: {
      type,
      title,
      description,
      reporterName,
      mapId,
      appVersion,
      deviceInfo,
    },
  };
}

export function normalizeFeedbackReport(
  raw: unknown,
  fallbackSource: FeedbackSource = 'server'
): FeedbackReport | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const id = typeof obj.id === 'string' && isValidFeedbackId(obj.id) ? obj.id : '';
  if (!id) return null;
  const title = sanitizeFeedbackText(obj.title, FEEDBACK_LIMITS.maxTitleLen);
  const description = sanitizeFeedbackText(obj.description, FEEDBACK_LIMITS.maxDescriptionLen);
  if (!title || !description) return null;
  const now = new Date().toISOString();
  const createdAt =
    typeof obj.createdAt === 'string' && obj.createdAt ? obj.createdAt : now;
  const updatedAt =
    typeof obj.updatedAt === 'string' && obj.updatedAt ? obj.updatedAt : createdAt;
  const source: FeedbackSource =
    obj.source === 'server' || obj.source === 'cloud' || obj.source === 'both'
      ? obj.source
      : fallbackSource;
  return {
    id,
    ...(typeof obj.ownerUid === 'string' && isValidFeedbackId(obj.ownerUid)
      ? { ownerUid: obj.ownerUid }
      : {}),
    type: normalizeFeedbackType(obj.type),
    status: normalizeFeedbackStatus(obj.status),
    title,
    description,
    reporterName:
      sanitizeFeedbackText(obj.reporterName, FEEDBACK_LIMITS.maxReporterNameLen) || 'Guest',
    mapId: sanitizeFeedbackText(obj.mapId, FEEDBACK_LIMITS.maxMapIdLen),
    appVersion: sanitizeFeedbackText(obj.appVersion, FEEDBACK_LIMITS.maxAppVersionLen),
    deviceInfo: sanitizeFeedbackText(obj.deviceInfo, FEEDBACK_LIMITS.maxDeviceInfoLen),
    devNote: sanitizeFeedbackText(obj.devNote, FEEDBACK_LIMITS.maxDevNoteLen),
    source,
    createdAt,
    updatedAt,
  };
}

export function mergeFeedbackReports(
  serverReports: FeedbackReport[],
  cloudReports: FeedbackReport[]
): FeedbackReport[] {
  const map = new Map<string, FeedbackReport>();
  for (const r of serverReports) {
    map.set(r.id, { ...r, source: 'server' });
  }
  for (const c of cloudReports) {
    const existing = map.get(c.id);
    if (!existing) {
      map.set(c.id, { ...c, source: 'cloud' });
      continue;
    }
    const existingTs = Date.parse(existing.updatedAt) || 0;
    const cloudTs = Date.parse(c.updatedAt) || 0;
    const winner = cloudTs >= existingTs ? c : existing;
    map.set(c.id, {
      ...winner,
      ownerUid: winner.ownerUid ?? c.ownerUid ?? existing.ownerUid,
      source: 'both',
    });
  }
  return Array.from(map.values()).sort(
    (a, b) => (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0)
  );
}

export function summarizeFeedbackReports(reports: FeedbackReport[]): FeedbackSummaryStats {
  const stats: FeedbackSummaryStats = {
    total: reports.length,
    open: 0,
    inProgress: 0,
    resolved: 0,
    dismissed: 0,
    bugs: 0,
    suggestions: 0,
  };
  for (const r of reports) {
    if (r.type === 'bug') stats.bugs += 1;
    else stats.suggestions += 1;
    if (r.status === 'open') stats.open += 1;
    else if (r.status === 'in_progress') stats.inProgress += 1;
    else if (r.status === 'resolved') stats.resolved += 1;
    else if (r.status === 'dismissed') stats.dismissed += 1;
  }
  return stats;
}

export function filterFeedbackReports(
  reports: FeedbackReport[],
  opts: {
    typeFilter?: 'all' | FeedbackType;
    statusFilter?: 'all' | FeedbackStatus;
    search?: string;
  }
): FeedbackReport[] {
  const q = (opts.search || '').trim().toLowerCase();
  return reports.filter((r) => {
    if (opts.typeFilter && opts.typeFilter !== 'all' && r.type !== opts.typeFilter) return false;
    if (opts.statusFilter && opts.statusFilter !== 'all' && r.status !== opts.statusFilter) {
      return false;
    }
    if (!q) return true;
    const haystack = `${r.title} ${r.description} ${r.reporterName} ${r.mapId} ${r.devNote} ${r.appVersion}`.toLowerCase();
    return haystack.includes(q);
  });
}

export function createClientFeedbackId(): string {
  const ts = Date.now().toString(36);
  const rand = Math.random().toString(36).slice(2, 10);
  return `fb_${ts}_${rand}`;
}

export function buildDeviceSummary(): string {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return '';
  const w = Math.round(window.innerWidth || 0);
  const h = Math.round(window.innerHeight || 0);
  const ua = navigator.userAgent || '';
  let os = 'Web';
  if (/Android/i.test(ua)) os = 'Android';
  else if (/iPhone|iPad|iPod/i.test(ua)) os = 'iOS';
  else if (/Windows/i.test(ua)) os = 'Windows';
  else if (/Mac OS X/i.test(ua)) os = 'macOS';
  else if (/Linux/i.test(ua)) os = 'Linux';
  const touch = navigator.maxTouchPoints > 0 ? 'touch' : 'desktop';
  return `${os} · ${touch} · ${w}×${h}`.slice(0, FEEDBACK_LIMITS.maxDeviceInfoLen);
}
