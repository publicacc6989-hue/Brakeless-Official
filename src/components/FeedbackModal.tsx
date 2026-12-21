import React, { useEffect, useState } from 'react';
import { Bug, CheckCircle2, Lightbulb, Send, X } from 'lucide-react';
import {
  FEEDBACK_LIMITS,
  buildDeviceSummary,
  createClientFeedbackId,
  validateAndNormalizeFeedbackInput,
  type FeedbackType,
} from '../game/feedbackTypes';
import { submitFeedbackToFirestore } from '../game/feedbackSync';
import type { CloudUser } from '../firebase';
import type { PlayerAccountPublic } from '../game/accountTypes';
import { MAPS, type MapId } from '../game/types';

interface FeedbackModalProps {
  account: PlayerAccountPublic | null;
  authToken: string | null;
  cloudUser: CloudUser | null;
  activeMapId: MapId;
  appVersion: string;
  onClose: () => void;
}

export const FeedbackModal: React.FC<FeedbackModalProps> = ({
  account,
  authToken,
  cloudUser,
  activeMapId,
  appVersion,
  onClose,
}) => {
  const [type, setType] = useState<FeedbackType>('bug');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [mapId, setMapId] = useState<string>(activeMapId || '');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submittedId, setSubmittedId] = useState<string | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [onClose, submitting]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const reporterName = account ? `@${account.username}` : 'Guest';
    const deviceInfo = buildDeviceSummary();
    const validation = validateAndNormalizeFeedbackInput({
      type,
      title,
      description,
      reporterName,
      mapId,
      appVersion,
      deviceInfo,
    });
    if (!validation.ok) {
      setErrorMsg(validation.error);
      return;
    }

    setSubmitting(true);
    const reportId = createClientFeedbackId();
    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (authToken) {
        headers.Authorization = `Bearer ${authToken}`;
      }

      const res = await fetch('/api/feedback', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          id: reportId,
          ownerUid: cloudUser?.uid || undefined,
          ...validation.input,
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setErrorMsg(data?.error || `Could not send report (HTTP ${res.status}).`);
        return;
      }

      if (cloudUser?.uid) {
        void submitFeedbackToFirestore(cloudUser, reportId, validation.input);
      }

      setSubmittedId(reportId);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Network error while sending report.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 w-screen h-[100dvh] flex items-center justify-center bg-black/75 backdrop-blur-sm p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Send Bug Report or Suggestion"
      data-testid="feedback-modal"
      data-no-fullscreen-trigger="true"
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) {
          onClose();
        }
      }}
    >
      <div className="w-full max-w-lg max-h-full flex flex-col rounded-2xl border border-slate-200/18 bg-[#071118] text-slate-100 shadow-2xl overflow-hidden">
        <div className="shrink-0 flex items-center justify-between gap-3 px-4 sm:px-5 py-3.5 sm:py-4 border-b border-slate-200/12 bg-[#091620]">
          <div className="min-w-0">
            <h2 className="font-display text-lg sm:text-xl font-bold text-slate-50 leading-tight truncate">
              Bugs &amp; Suggestions
            </h2>
            <p className="text-xs text-slate-400 mt-0.5 truncate">
              Reports go straight to the Dev Studio inbox.
            </p>
          </div>
          <button
            type="button"
            data-testid="feedback-close-btn"
            onClick={onClose}
            aria-label="Close feedback dialog"
            className="shrink-0 flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-800/80 hover:bg-slate-700 border border-slate-700/80 text-slate-200 hover:text-white text-xs font-semibold transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
            <span>Close</span>
          </button>
        </div>

        {submittedId ? (
          <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-5 sm:p-6 text-center space-y-4">
            <div className="w-12 h-12 rounded-full bg-emerald-500/15 border border-emerald-400/40 text-emerald-300 flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <div className="space-y-1">
              <h3 className="font-display text-lg font-bold text-slate-50">
                Thanks for the report!
              </h3>
              <p className="text-xs text-slate-300 max-w-sm mx-auto leading-relaxed">
                Your {type === 'bug' ? 'bug report' : 'suggestion'} has been received and is now visible in Dev Studio.
              </p>
              <p className="text-[11px] font-mono tabular-nums text-slate-500 pt-1">
                Ref: {submittedId}
              </p>
            </div>
            <div className="flex items-center justify-center gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  setSubmittedId(null);
                  setTitle('');
                  setDescription('');
                  setErrorMsg(null);
                }}
                className="px-4 py-2 text-xs font-semibold rounded-lg border border-slate-700 bg-slate-900 hover:bg-slate-800 text-slate-200 cursor-pointer"
              >
                Send Another
              </button>
              <button
                type="button"
                onClick={onClose}
                className="px-5 py-2 text-xs font-bold rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        ) : (
          <form
            onSubmit={(e) => void handleSubmit(e)}
            className="flex-1 min-h-0 flex flex-col overflow-hidden"
          >
            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 sm:p-5 space-y-4">
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  data-testid="feedback-type-bug"
                  onClick={() => setType('bug')}
                  className={`flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg border text-xs font-bold transition-colors cursor-pointer ${
                    type === 'bug'
                      ? 'bg-rose-500/20 border-rose-400 text-rose-200'
                      : 'bg-[#0a151e] border-slate-700/80 text-slate-300 hover:border-slate-500'
                  }`}
                >
                  <Bug className="w-4 h-4" />
                  Bug Report
                </button>
                <button
                  type="button"
                  data-testid="feedback-type-suggestion"
                  onClick={() => setType('suggestion')}
                  className={`flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg border text-xs font-bold transition-colors cursor-pointer ${
                    type === 'suggestion'
                      ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                      : 'bg-[#0a151e] border-slate-700/80 text-slate-300 hover:border-slate-500'
                  }`}
                >
                  <Lightbulb className="w-4 h-4" />
                  Suggestion
                </button>
              </div>

              {errorMsg && (
                <div className="px-3 py-2 rounded-lg text-xs font-medium bg-rose-950/60 border border-rose-500/40 text-rose-200">
                  {errorMsg}
                </div>
              )}

              <label className="block space-y-1.5">
                <span className="text-xs font-semibold text-slate-200">
                  Title
                </span>
                <input
                  type="text"
                  required
                  maxLength={FEEDBACK_LIMITS.maxTitleLen}
                  data-testid="feedback-title-input"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={
                    type === 'bug'
                      ? 'e.g. Rear wheel clips on Alpine Pass curb'
                      : 'e.g. Add night rain race mode'
                  }
                  className="w-full px-3 py-2 text-xs rounded-lg bg-[#050c12] border border-slate-700 focus:border-emerald-400 text-slate-100 outline-none"
                />
              </label>

              <label className="block space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-200">
                    {type === 'bug' ? 'What happened & how to reproduce' : 'Details'}
                  </span>
                  <span className="text-[10px] font-mono tabular-nums text-slate-500">
                    {description.length}/{FEEDBACK_LIMITS.maxDescriptionLen}
                  </span>
                </div>
                <textarea
                  rows={4}
                  required
                  maxLength={FEEDBACK_LIMITS.maxDescriptionLen}
                  data-testid="feedback-description-input"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder={
                    type === 'bug'
                      ? 'Describe the bug, what bike or map you were on, and what you expected to happen.'
                      : 'Share your idea for bikes, maps, mechanics, or quality-of-life improvements.'
                  }
                  className="w-full px-3 py-2 text-xs rounded-lg bg-[#050c12] border border-slate-700 focus:border-emerald-400 text-slate-100 outline-none resize-y leading-relaxed"
                />
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block space-y-1">
                  <span className="text-[11px] font-semibold text-slate-400">
                    Related Map (optional)
                  </span>
                  <select
                    value={mapId}
                    onChange={(e) => setMapId(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-lg bg-[#050c12] border border-slate-700 focus:border-emerald-400 text-slate-100 outline-none"
                  >
                    <option value="">General / Menu</option>
                    {MAPS.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                </label>
                <div className="space-y-1">
                  <span className="text-[11px] font-semibold text-slate-400">Submitting As</span>
                  <div className="px-3 py-2 text-xs rounded-lg bg-[#0a151e] border border-slate-800 text-slate-300 truncate">
                    {account ? `@${account.username}` : 'Guest'} · v{appVersion}
                  </div>
                </div>
              </div>
            </div>

            <div className="shrink-0 flex items-center justify-end gap-2 px-4 sm:px-5 py-3 border-t border-slate-200/12 bg-[#091620]">
              <button
                type="button"
                data-testid="feedback-cancel-btn"
                onClick={onClose}
                className="px-4 py-2 text-xs font-semibold rounded-lg border border-slate-700 bg-slate-900 hover:bg-slate-800 text-slate-200 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                data-testid="feedback-submit-btn"
                disabled={submitting}
                className="px-4 py-2 text-xs font-bold rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Send className="w-3.5 h-3.5" />
                {submitting ? 'Sending…' : 'Send Report'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
