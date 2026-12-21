import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  FEEDBACK_LIMITS,
  isValidFeedbackId,
  normalizeFeedbackReport,
  normalizeFeedbackStatus,
  sanitizeFeedbackText,
  validateAndNormalizeFeedbackInput,
  type FeedbackReport,
  type FeedbackStatus,
} from './feedbackTypes.ts';

export class FeedbackStore {
  private readonly filePath: string;
  private writeQueue: Promise<unknown> = Promise.resolve();

  constructor(filePath = path.resolve(process.cwd(), 'data', 'feedback.json')) {
    this.filePath = path.resolve(filePath);
    this.ensureStoreInitialized();
  }

  private ensureStoreInitialized(): void {
    const dir = path.dirname(this.filePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    if (!fs.existsSync(this.filePath)) {
      this.writeFileAtomic([]);
    }
  }

  private writeFileAtomic(reports: FeedbackReport[]): void {
    const dir = path.dirname(this.filePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const tmpPath = `${this.filePath}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(reports, null, 2), 'utf8');
    fs.renameSync(tmpPath, this.filePath);
  }

  private readReports(): FeedbackReport[] {
    try {
      if (!fs.existsSync(this.filePath)) return [];
      const raw = fs.readFileSync(this.filePath, 'utf8');
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      const out: FeedbackReport[] = [];
      for (const item of parsed) {
        const clean = normalizeFeedbackReport(item, 'server');
        if (clean) out.push(clean);
      }
      return out.sort(
        (a, b) => (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0)
      );
    } catch {
      return [];
    }
  }

  private enqueue<T>(fn: () => T): Promise<T> {
    const next = this.writeQueue.then(fn, fn);
    this.writeQueue = next.catch(() => undefined);
    return next;
  }

  public listReports(): FeedbackReport[] {
    return this.readReports();
  }

  public async createReport(
    rawInput: unknown,
    options: { id?: string; ownerUid?: string } = {}
  ): Promise<{ ok: true; report: FeedbackReport } | { ok: false; error: string }> {
    const validated = validateAndNormalizeFeedbackInput(rawInput);
    if (!validated.ok) return validated;

    return this.enqueue(() => {
      const current = this.readReports();
      const now = new Date().toISOString();
      const id =
        options.id && isValidFeedbackId(options.id)
          ? options.id
          : `fb_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}`;
      const report: FeedbackReport = {
        id,
        ...(options.ownerUid && isValidFeedbackId(options.ownerUid)
          ? { ownerUid: options.ownerUid }
          : {}),
        type: validated.input.type,
        status: 'open',
        title: validated.input.title,
        description: validated.input.description,
        reporterName: validated.input.reporterName,
        mapId: validated.input.mapId,
        appVersion: validated.input.appVersion,
        deviceInfo: validated.input.deviceInfo,
        devNote: '',
        source: 'server',
        createdAt: now,
        updatedAt: now,
      };
      const next = [report, ...current.filter((r) => r.id !== report.id)];
      if (next.length > FEEDBACK_LIMITS.maxStoredReports) {
        // Trim oldest dismissed/resolved first before dropping open reports
        const keep = next.slice(0);
        while (keep.length > FEEDBACK_LIMITS.maxStoredReports) {
          let dropIdx = -1;
          for (let i = keep.length - 1; i >= 0; i--) {
            if (keep[i].status === 'dismissed' || keep[i].status === 'resolved') {
              dropIdx = i;
              break;
            }
          }
          keep.splice(dropIdx >= 0 ? dropIdx : keep.length - 1, 1);
        }
        this.writeFileAtomic(keep);
      } else {
        this.writeFileAtomic(next);
      }
      return { ok: true as const, report };
    });
  }

  public async updateReport(
    id: string,
    patch: { status?: FeedbackStatus; devNote?: string }
  ): Promise<FeedbackReport | null> {
    if (!isValidFeedbackId(id)) return null;
    return this.enqueue(() => {
      const current = this.readReports();
      const idx = current.findIndex((r) => r.id === id);
      if (idx < 0) return null;
      const existing = current[idx];
      const next: FeedbackReport = {
        ...existing,
        status:
          patch.status !== undefined ? normalizeFeedbackStatus(patch.status) : existing.status,
        devNote:
          patch.devNote !== undefined
            ? sanitizeFeedbackText(patch.devNote, FEEDBACK_LIMITS.maxDevNoteLen)
            : existing.devNote,
        updatedAt: new Date().toISOString(),
      };
      current[idx] = next;
      this.writeFileAtomic(current);
      return next;
    });
  }

  public async deleteReport(id: string): Promise<boolean> {
    if (!isValidFeedbackId(id)) return false;
    return this.enqueue(() => {
      const current = this.readReports();
      const next = current.filter((r) => r.id !== id);
      if (next.length === current.length) return false;
      this.writeFileAtomic(next);
      return true;
    });
  }
}
