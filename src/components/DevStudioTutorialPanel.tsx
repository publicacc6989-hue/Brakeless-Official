import React, { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Eye,
  Lightbulb,
  Pencil,
  Plus,
  RotateCcw,
  Save,
  Trash2,
} from 'lucide-react';
import {
  createDefaultDevTutorialConfig,
  normalizeDevTutorialConfig,
} from '../game/devStudioMath';
import type {
  DevPublicState,
  DevStudioState,
  DevTutorialConfig,
  DevTutorialSection,
} from '../game/devStudioTypes';

interface DevStudioTutorialPanelProps {
  studioState: DevStudioState;
  authHeaders: () => Record<string, string>;
  onStudioStateSync: (nextStudio: DevStudioState, nextPublic: DevPublicState) => void;
}

export const DevStudioTutorialPanel: React.FC<DevStudioTutorialPanelProps> = ({
  studioState,
  authHeaders,
  onStudioStateSync,
}) => {
  const [draft, setDraft] = useState<DevTutorialConfig>(() =>
    normalizeDevTutorialConfig(studioState.tutorial)
  );
  const [mode, setMode] = useState<'edit' | 'preview'>('edit');
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const updateSection = (idx: number, patch: Partial<DevTutorialSection>) => {
    setDraft((prev) => ({
      ...prev,
      sections: prev.sections.map((s, i) => (i === idx ? { ...s, ...patch } : s)),
    }));
  };

  const addSection = () => {
    setDraft((prev) => ({
      ...prev,
      sections: [
        ...prev.sections,
        {
          id: `tut-${Date.now()}`,
          title: 'New Earning Method',
          rewardLabel: '₱500 Bonus',
          summary: 'Explain how players can earn cash here.',
          tips: ['Add a quick tip here.'],
        },
      ],
    }));
  };

  const removeSection = (idx: number) => {
    setDraft((prev) => ({
      ...prev,
      sections: prev.sections.filter((_, i) => i !== idx),
    }));
  };

  const moveSection = (idx: number, delta: -1 | 1) => {
    setDraft((prev) => {
      const target = idx + delta;
      if (target < 0 || target >= prev.sections.length) return prev;
      const next = [...prev.sections];
      const [item] = next.splice(idx, 1);
      next.splice(target, 0, item);
      return { ...prev, sections: next };
    });
  };

  const handleReset = () => {
    setDraft(createDefaultDevTutorialConfig());
    setStatusMsg('Loaded default guide — click Save & Publish to apply.');
    setErrorMsg(null);
  };

  const handleSave = async () => {
    setSaving(true);
    setStatusMsg(null);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/dev/tutorial', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          ...authHeaders(),
        },
        body: JSON.stringify({ tutorial: draft }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error || `Save failed (HTTP ${res.status}).`);
      }
      if (data.studioState && data.publicState) {
        onStudioStateSync(data.studioState, data.publicState);
      }
      if (data.tutorial) {
        setDraft(normalizeDevTutorialConfig(data.tutorial));
      }
      setStatusMsg('Tutorial guide saved and published to all players!');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed saving tutorial guide.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      data-testid="dev-tutorial-panel"
      className="flex-1 min-h-0 overflow-y-auto p-4 md:p-6 bg-stone-950 text-stone-100"
    >
      <div className="max-w-5xl mx-auto space-y-5">
        {/* Header Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-display font-bold text-stone-100">
              Tutorial · How to Earn Money
            </h2>
            <p className="text-xs text-stone-400">
              Edit the title, earning method cards, reward badges, and tips shown in the main menu Tutorial tab.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-md border border-stone-700 overflow-hidden">
              <button
                type="button"
                onClick={() => setMode('edit')}
                className={`px-3 py-1.5 text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
                  mode === 'edit'
                    ? 'bg-amber-400 text-stone-950'
                    : 'bg-stone-900 text-stone-300 hover:bg-stone-800'
                }`}
              >
                <Pencil className="w-3.5 h-3.5" />
                Edit
              </button>
              <button
                type="button"
                onClick={() => setMode('preview')}
                className={`px-3 py-1.5 text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
                  mode === 'preview'
                    ? 'bg-amber-400 text-stone-950'
                    : 'bg-stone-900 text-stone-300 hover:bg-stone-800'
                }`}
              >
                <Eye className="w-3.5 h-3.5" />
                Preview
              </button>
            </div>
            <button
              type="button"
              onClick={handleReset}
              className="px-3 py-1.5 text-xs font-semibold bg-stone-800 hover:bg-stone-700 border border-stone-700 text-stone-200 rounded-md flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset
            </button>
            <button
              type="button"
              data-testid="dev-tutorial-save-btn"
              disabled={saving}
              onClick={() => void handleSave()}
              className="px-4 py-1.5 text-xs font-bold bg-emerald-500 hover:bg-emerald-400 text-stone-950 rounded-md flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              {saving ? 'Saving…' : 'Save & Publish'}
            </button>
          </div>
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

        {mode === 'preview' ? (
          <div className="rounded-2xl border border-slate-700/70 bg-[#071118] p-5 space-y-4">
            <div>
              <h3 className="font-display text-xl font-bold text-slate-50">
                {draft.title || 'How to Earn Cash (₱)'}
              </h3>
              {draft.subtitle && (
                <p className="text-xs text-slate-400 mt-1">{draft.subtitle}</p>
              )}
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {draft.sections.map((section, idx) => (
                <div
                  key={section.id || idx}
                  className="p-4 rounded-xl bg-[#0a151e] border border-slate-200/12 space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="font-display text-base font-bold text-slate-50">
                      {section.title}
                    </div>
                    {section.rewardLabel && (
                      <span className="text-[11px] font-semibold text-emerald-300 bg-emerald-500/12 border border-emerald-400/30 rounded-md px-2 py-0.5 shrink-0">
                        {section.rewardLabel}
                      </span>
                    )}
                  </div>
                  {section.summary && (
                    <p className="text-xs text-slate-300 leading-relaxed">{section.summary}</p>
                  )}
                  {section.tips.length > 0 && (
                    <ul className="space-y-1 pt-1 border-t border-slate-200/10">
                      {section.tips.map((tip, tIdx) => (
                        <li key={tIdx} className="flex items-start gap-2 text-xs text-slate-300">
                          <CheckCircle2 className="w-3.5 h-3.5 text-teal-400 shrink-0 mt-0.5" />
                          <span>{tip}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              ))}
            </div>
            {draft.footerTip && (
              <div className="flex items-start gap-2.5 p-3 rounded-xl bg-emerald-950/35 border border-emerald-400/25 text-xs text-emerald-100">
                <Lightbulb className="w-4 h-4 text-emerald-300 shrink-0 mt-0.5" />
                <span>{draft.footerTip}</span>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-5">
            {/* General Header Fields */}
            <div className="p-4 rounded-xl bg-stone-900/75 border border-stone-800 space-y-3">
              <div className="text-xs font-bold text-amber-300 uppercase tracking-wider">
                Tab Header &amp; Footer
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <label className="block space-y-1">
                  <span className="text-[11px] font-semibold text-stone-300">Heading Title</span>
                  <input
                    type="text"
                    maxLength={80}
                    data-testid="dev-tutorial-title-input"
                    value={draft.title}
                    onChange={(e) => setDraft((prev) => ({ ...prev, title: e.target.value }))}
                    className="w-full px-3 py-2 text-xs bg-stone-950 border border-stone-700 focus:border-amber-400 rounded-lg text-stone-100 outline-none"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[11px] font-semibold text-stone-300">Subtitle</span>
                  <input
                    type="text"
                    maxLength={220}
                    value={draft.subtitle}
                    onChange={(e) => setDraft((prev) => ({ ...prev, subtitle: e.target.value }))}
                    className="w-full px-3 py-2 text-xs bg-stone-950 border border-stone-700 focus:border-amber-400 rounded-lg text-stone-100 outline-none"
                  />
                </label>
              </div>
              <label className="block space-y-1">
                <span className="text-[11px] font-semibold text-stone-300">Footer Tip Banner</span>
                <textarea
                  rows={2}
                  maxLength={280}
                  value={draft.footerTip}
                  onChange={(e) => setDraft((prev) => ({ ...prev, footerTip: e.target.value }))}
                  className="w-full px-3 py-2 text-xs bg-stone-950 border border-stone-700 focus:border-amber-400 rounded-lg text-stone-100 outline-none resize-y"
                />
              </label>
            </div>

            {/* Guide Cards */}
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-bold text-amber-300 uppercase tracking-wider">
                  Earning Guide Cards ({draft.sections.length}/20)
                </div>
                <button
                  type="button"
                  data-testid="dev-tutorial-add-section"
                  disabled={draft.sections.length >= 20}
                  onClick={addSection}
                  className="px-3 py-1.5 text-xs font-bold bg-amber-400 hover:bg-amber-300 text-stone-950 rounded-md flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Card
                </button>
              </div>

              {draft.sections.length === 0 ? (
                <div className="p-6 text-center text-xs text-stone-400 rounded-xl bg-stone-900/50 border border-stone-800">
                  No cards yet. Click &ldquo;Add Card&rdquo; to create a guide section.
                </div>
              ) : (
                <div className="space-y-3">
                  {draft.sections.map((section, idx) => (
                    <div
                      key={section.id || `edit-${idx}`}
                      className="p-4 rounded-xl bg-stone-900/75 border border-stone-800 space-y-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-bold text-stone-400">
                          Card #{idx + 1}
                        </span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => moveSection(idx, -1)}
                            title="Move up"
                            className="p-1.5 rounded bg-stone-800 hover:bg-stone-700 text-stone-200 disabled:opacity-40 cursor-pointer"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === draft.sections.length - 1}
                            onClick={() => moveSection(idx, 1)}
                            title="Move down"
                            className="p-1.5 rounded bg-stone-800 hover:bg-stone-700 text-stone-200 disabled:opacity-40 cursor-pointer"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => removeSection(idx)}
                            title="Delete card"
                            className="p-1.5 rounded bg-rose-950/70 hover:bg-rose-900 border border-rose-500/40 text-rose-200 cursor-pointer ml-1"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        <label className="block space-y-1">
                          <span className="text-[11px] font-semibold text-stone-300">Card Title</span>
                          <input
                            type="text"
                            maxLength={80}
                            value={section.title}
                            onChange={(e) => updateSection(idx, { title: e.target.value })}
                            className="w-full px-3 py-2 text-xs bg-stone-950 border border-stone-700 focus:border-amber-400 rounded-lg text-stone-100 outline-none"
                          />
                        </label>
                        <label className="block space-y-1">
                          <span className="text-[11px] font-semibold text-stone-300">
                            Reward Badge (e.g. ₱1,200 Win Bonus)
                          </span>
                          <input
                            type="text"
                            maxLength={48}
                            value={section.rewardLabel}
                            onChange={(e) => updateSection(idx, { rewardLabel: e.target.value })}
                            className="w-full px-3 py-2 text-xs bg-stone-950 border border-stone-700 focus:border-amber-400 rounded-lg text-emerald-300 outline-none"
                          />
                        </label>
                      </div>

                      <label className="block space-y-1">
                        <span className="text-[11px] font-semibold text-stone-300">Summary</span>
                        <textarea
                          rows={2}
                          maxLength={280}
                          value={section.summary}
                          onChange={(e) => updateSection(idx, { summary: e.target.value })}
                          className="w-full px-3 py-2 text-xs bg-stone-950 border border-stone-700 focus:border-amber-400 rounded-lg text-stone-100 outline-none resize-y"
                        />
                      </label>

                      <label className="block space-y-1">
                        <span className="text-[11px] font-semibold text-stone-300">
                          Bullet Tips (one per line)
                        </span>
                        <textarea
                          rows={3}
                          value={section.tips.join('\n')}
                          onChange={(e) =>
                            updateSection(idx, {
                              tips: e.target.value.split('\n').slice(0, 12),
                            })
                          }
                          placeholder="One tip per line…"
                          className="w-full px-3 py-2 text-xs bg-stone-950 border border-stone-700 focus:border-amber-400 rounded-lg text-stone-100 outline-none resize-y leading-relaxed"
                        />
                      </label>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
