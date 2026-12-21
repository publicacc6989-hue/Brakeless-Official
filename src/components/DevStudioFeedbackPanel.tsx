import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bug,
  Lightbulb,
  MessageSquareText,
  RefreshCw,
  Save,
  Search,
  Trash2,
} from 'lucide-react';
import {
  FEEDBACK_LIMITS,
  FEEDBACK_STATUSES,
  FEEDBACK_STATUS_LABELS,
  filterFeedbackReports,
  mergeFeedbackReports,
  summarizeFeedbackReports,
  type FeedbackReport,
  type FeedbackStatus,
  type FeedbackType,
} from '../game/feedbackTypes';
import {
  deleteFeedbackInFirestore,
  loadFeedbackFromFirestore,
  updateFeedbackInFirestore,
} from '../game/feedbackSync';
import { MAPS } from '../game/types';

interface DevStudioFeedbackPanelProps {
  authHeaders: () => Record<string, string>;
  cloudAdminConnected?: boolean;
  onOpenCountChange?: (openCount: number) => void;
}

const MAP_NAME_BY_ID = new Map<string, string>(MAPS.map((m) => [m.id, m.name]));

const STATUS_STYLE: Record<FeedbackStatus, string> = {
  open: 'bg-amber-500/15 border-amber-400/45 text-amber-200',
  in_progress: 'bg-sky-500/15 border-sky-400/45 text-sky-200',
  resolved: 'bg-emerald-500/15 border-emerald-400/45 text-emerald-200',
  dismissed: 'bg-stone-700/40 border-stone-600/60 text-stone-300',
};

function formatDateTime(iso: string): string {
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return iso;
  return new Date(ts).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const DevStudioFeedbackPanel: React.FC<DevStudioFeedbackPanelProps> = ({
  authHeaders,
  cloudAdminConnected = false,
  onOpenCountChange,
}) => {
  const [reports, setReports] = useState<FeedbackReport[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const [typeFilter, setTypeFilter] = useState<'all' | FeedbackType>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | FeedbackStatus>('all');
  const [search, setSearch] = useState('');

  const [draftNotes, setDraftNotes] = useState<Record<string, string>>({});
  const [busyIds, setBusyIds] = useState<Set<string>>(() => new Set());
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const loadReports = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const serverPromise = fetch('/api/dev/feedback', {
        headers: authHeaders(),
      });
      const cloudPromise = cloudAdminConnected
        ? loadFeedbackFromFirestore(120).catch(() => [])
        : Promise.resolve<FeedbackReport[]>([]);

      const [res, cloudItems] = await Promise.all([serverPromise, cloudPromise]);
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data?.error || `Failed to load reports (HTTP ${res.status})`);
      }
      const data = (await res.json().catch(() => ({}))) as { reports?: FeedbackReport[] };
      const serverItems = Array.isArray(data.reports) ? data.reports : [];
      const items = mergeFeedbackReports(serverItems, cloudItems);
      setReports(items);
      setDraftNotes((prev) => {
        const next: Record<string, string> = {};
        for (const r of items) {
          next[r.id] = prev[r.id] !== undefined ? prev[r.id] : r.devNote;
        }
        return next;
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed loading player reports.');
    } finally {
      setLoading(false);
    }
  }, [authHeaders, cloudAdminConnected]);

  useEffect(() => {
    void loadReports();
  }, [loadReports]);

  const stats = useMemo(() => summarizeFeedbackReports(reports), [reports]);

  useEffect(() => {
    onOpenCountChange?.(stats.open);
  }, [onOpenCountChange, stats.open]);

  const filtered = useMemo(
    () => filterFeedbackReports(reports, { typeFilter, statusFilter, search }),
    [reports, typeFilter, statusFilter, search]
  );

  const setBusy = (id: string, busy: boolean) => {
    setBusyIds((prev) => {
      const next = new Set(prev);
      if (busy) next.add(id);
      else next.delete(id);
      return next;
    });
  };

  const handleSaveUpdate = async (
    report: FeedbackReport,
    nextStatus: FeedbackStatus,
    nextNote: string
  ) => {
    setBusy(report.id, true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await fetch(`/api/dev/feedback/${encodeURIComponent(report.id)}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          ...authHeaders(),
        },
        body: JSON.stringify({ status: nextStatus, devNote: nextNote }),
      });

      const cloudUpdated = cloudAdminConnected
        ? await updateFeedbackInFirestore(report.id, { status: nextStatus, devNote: nextNote })
        : false;

      if (!res.ok && !(res.status === 404 && cloudUpdated)) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data?.error || `Update failed (${res.status})`);
      }

      const nowIso = new Date().toISOString();
      setReports((prev) =>
        prev.map((r) =>
          r.id === report.id
            ? { ...r, status: nextStatus, devNote: nextNote, updatedAt: nowIso }
            : r
        )
      );
      setStatusMsg(`Updated "${report.title}" → ${FEEDBACK_STATUS_LABELS[nextStatus]}.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update report.');
    } finally {
      setBusy(report.id, false);
    }
  };

  const handleDelete = async (report: FeedbackReport) => {
    setBusy(report.id, true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await fetch(`/api/dev/feedback/${encodeURIComponent(report.id)}`, {
        method: 'DELETE',
        headers: authHeaders(),
      });
      if (cloudAdminConnected) {
        await deleteFeedbackInFirestore(report.id);
      }
      if (!res.ok && res.status !== 404) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data?.error || `Delete failed (${res.status})`);
      }
      setReports((prev) => prev.filter((r) => r.id !== report.id));
      setConfirmDeleteId(null);
      setStatusMsg(`Deleted "${report.title}".`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to delete report.');
    } finally {
      setBusy(report.id, false);
    }
  };

  return (
    <div
      data-testid="dev-feedback-panel"
      className="flex-1 min-h-0 overflow-y-auto p-4 md:p-6 bg-stone-950 text-stone-100"
    >
      <div className="max-w-5xl mx-auto space-y-5">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-display font-bold text-stone-100">
              Bugs &amp; Suggestions Inbox
            </h2>
            <p className="text-xs text-stone-400">
              Review bug reports and ideas sent by players
              {cloudAdminConnected ? ' (Cloud synced).' : '.'}
            </p>
          </div>
          <button
            type="button"
            data-testid="dev-feedback-refresh-btn"
            disabled={loading}
            onClick={() => void loadReports()}
            className="px-3.5 py-1.5 text-xs font-semibold bg-stone-800 hover:bg-stone-700 border border-stone-700 text-stone-100 rounded-md flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>

        {/* Summary Counters */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
          {[
            { label: 'Total', value: stats.total, cls: 'text-stone-100' },
            { label: 'Open', value: stats.open, cls: 'text-amber-300' },
            { label: 'Bugs', value: stats.bugs, cls: 'text-rose-300' },
            { label: 'Suggestions', value: stats.suggestions, cls: 'text-sky-300' },
            { label: 'Resolved', value: stats.resolved, cls: 'text-emerald-300' },
          ].map((stat) => (
            <div
              key={stat.label}
              className="rounded-lg border border-stone-800 bg-stone-900/75 px-3.5 py-2.5"
            >
              <div className="text-[10px] font-semibold uppercase tracking-wider text-stone-400">
                {stat.label}
              </div>
              <div className={`text-xl font-mono-num font-bold mt-0.5 ${stat.cls}`}>
                {stat.value}
              </div>
            </div>
          ))}
        </div>

        {/* Filters */}
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex rounded-md border border-stone-700 overflow-hidden">
            {(['all', 'bug', 'suggestion'] as const).map((t) => (
              <button
                key={t}
                type="button"
                data-testid={`dev-feedback-filter-${t}`}
                onClick={() => setTypeFilter(t)}
                className={`px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                  typeFilter === t
                    ? 'bg-amber-400 text-stone-950 font-bold'
                    : 'bg-stone-900 text-stone-300 hover:bg-stone-800'
                }`}
              >
                {t === 'all' ? 'All' : t === 'bug' ? 'Bugs' : 'Suggestions'}
              </button>
            ))}
          </div>

          <select
            value={statusFilter}
            data-testid="dev-feedback-status-filter"
            onChange={(e) => setStatusFilter(e.target.value as 'all' | FeedbackStatus)}
            className="px-3 py-1.5 text-xs rounded-md bg-stone-900 border border-stone-700 text-stone-200 outline-none focus:border-amber-400"
          >
            <option value="all">All Statuses</option>
            {FEEDBACK_STATUSES.map((s) => (
              <option key={s} value={s}>
                {FEEDBACK_STATUS_LABELS[s]}
              </option>
            ))}
          </select>

          <label className="relative flex-1 min-w-[200px]">
            <Search className="w-3.5 h-3.5 text-stone-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              data-testid="dev-feedback-search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search title, player, map, note…"
              className="w-full pl-8 pr-3 py-1.5 text-xs rounded-md bg-stone-900 border border-stone-700 focus:border-amber-400 text-stone-100 outline-none"
            />
          </label>
        </div>

        {statusMsg && (
          <div className="px-3 py-2 text-xs font-medium rounded-lg bg-emerald-950/60 border border-emerald-500/40 text-emerald-200">
            {statusMsg}
          </div>
        )}
        {errorMsg && (
          <div className="px-3 py-2 text-xs font-medium rounded-lg bg-rose-950/60 border border-rose-500/40 text-rose-200">
            {errorMsg}
          </div>
        )}

        {/* List */}
        {loading && reports.length === 0 ? (
          <div className="p-10 text-center text-xs text-stone-400 rounded-xl bg-stone-900/50 border border-stone-800">
            Loading player reports…
          </div>
        ) : filtered.length === 0 ? (
          <div
            data-testid="dev-feedback-empty"
            className="p-10 text-center rounded-xl bg-stone-900/50 border border-stone-800 space-y-2"
          >
            <MessageSquareText className="w-7 h-7 text-stone-600 mx-auto" />
            <div className="text-sm font-semibold text-stone-300">
              {reports.length === 0
                ? 'No player reports yet'
                : 'No reports match your current filters'}
            </div>
            <p className="text-xs text-stone-500">
              {reports.length === 0
                ? 'When players send a bug report or suggestion from the main menu, it will appear here.'
                : 'Try switching filters or clearing the search box.'}
            </p>
          </div>
        ) : (
          <div className="space-y-3" data-testid="dev-feedback-list">
            {filtered.map((report) => {
              const busy = busyIds.has(report.id);
              const draftNote = draftNotes[report.id] ?? report.devNote;
              const noteDirty = draftNote.trim() !== report.devNote.trim();
              const mapLabel = report.mapId ? MAP_NAME_BY_ID.get(report.mapId) ?? report.mapId : '';
              return (
                <article
                  key={report.id}
                  data-testid={`feedback-item-${report.id}`}
                  className="p-4 rounded-xl bg-stone-900/75 border border-stone-800 space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide rounded border ${
                            report.type === 'bug'
                              ? 'bg-rose-500/15 border-rose-400/45 text-rose-200'
                              : 'bg-sky-500/15 border-sky-400/45 text-sky-200'
                          }`}
                        >
                          {report.type === 'bug' ? (
                            <Bug className="w-3 h-3" />
                          ) : (
                            <Lightbulb className="w-3 h-3" />
                          )}
                          {report.type === 'bug' ? 'Bug' : 'Suggestion'}
                        </span>
                        <span
                          className={`px-2 py-0.5 text-[10px] font-semibold rounded border ${STATUS_STYLE[report.status]}`}
                        >
                          {FEEDBACK_STATUS_LABELS[report.status]}
                        </span>
                        <span className="text-[10px] text-stone-500 font-mono">
                          {report.source === 'both'
                            ? 'Cloud + Server'
                            : report.source === 'cloud'
                            ? 'Cloud'
                            : 'Server'}
                        </span>
                      </div>
                      <h3 className="text-sm font-display font-bold text-stone-100 break-words">
                        {report.title}
                      </h3>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <select
                        disabled={busy}
                        value={report.status}
                        onChange={(e) =>
                          void handleSaveUpdate(
                            report,
                            e.target.value as FeedbackStatus,
                            draftNote
                          )
                        }
                        className="px-2.5 py-1 text-[11px] font-semibold rounded bg-stone-950 border border-stone-700 text-stone-200 outline-none focus:border-amber-400 disabled:opacity-50"
                      >
                        {FEEDBACK_STATUSES.map((s) => (
                          <option key={s} value={s}>
                            {FEEDBACK_STATUS_LABELS[s]}
                          </option>
                        ))}
                      </select>

                      {confirmDeleteId === report.id ? (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleDelete(report)}
                            className="px-2 py-1 text-[10px] font-bold rounded bg-rose-600 hover:bg-rose-500 text-white cursor-pointer disabled:opacity-50"
                          >
                            Confirm
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-2 py-1 text-[10px] font-semibold rounded bg-stone-800 hover:bg-stone-700 text-stone-200 cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => setConfirmDeleteId(report.id)}
                          title="Delete report"
                          className="p-1.5 rounded bg-rose-950/60 hover:bg-rose-900 border border-rose-500/40 text-rose-200 cursor-pointer disabled:opacity-50"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  <p className="text-xs text-stone-200 whitespace-pre-wrap leading-relaxed break-words">
                    {report.description}
                  </p>

                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-stone-400 border-t border-stone-800 pt-2">
                    <span className="font-semibold text-stone-300">{report.reporterName}</span>
                    <span>{formatDateTime(report.createdAt)}</span>
                    {mapLabel && <span>Map: {mapLabel}</span>}
                    {report.appVersion && <span className="font-mono">v{report.appVersion}</span>}
                    {report.deviceInfo && <span className="text-stone-500">{report.deviceInfo}</span>}
                  </div>

                  <div className="flex flex-col sm:flex-row gap-2 pt-1">
                    <input
                      type="text"
                      maxLength={FEEDBACK_LIMITS.maxDevNoteLen}
                      value={draftNote}
                      onChange={(e) =>
                        setDraftNotes((prev) => ({ ...prev, [report.id]: e.target.value }))
                      }
                      placeholder="Add a dev note (e.g. Fixed in next patch)…"
                      className="flex-1 px-3 py-1.5 text-xs rounded-md bg-stone-950 border border-stone-700 focus:border-amber-400 text-stone-100 outline-none"
                    />
                    <button
                      type="button"
                      disabled={busy || !noteDirty}
                      onClick={() => void handleSaveUpdate(report, report.status, draftNote)}
                      className="px-3 py-1.5 text-xs font-bold rounded-md bg-amber-400 hover:bg-amber-300 text-stone-950 flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40"
                    >
                      <Save className="w-3.5 h-3.5" />
                      Save Note
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
