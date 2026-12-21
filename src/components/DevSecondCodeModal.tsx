import React, { useEffect, useState } from 'react';
import type { DevPublicState, DevStudioState } from '../game/devStudioTypes';

interface DevSecondCodeModalProps {
  authToken: string | null;
  onVerified: (payload: {
    secondCode: string;
    studioState: DevStudioState;
    publicState: DevPublicState;
  }) => void;
  onClose: () => void;
}

export const DevSecondCodeModal: React.FC<DevSecondCodeModalProps> = ({
  authToken,
  onVerified,
  onClose,
}) => {
  const [mode, setMode] = useState<'loading' | 'verify' | 'claim'>('loading');
  const [code, setCode] = useState('');
  const [confirmCode, setConfirmCode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/api/dev/passcode-status', {
          headers: authToken ? { Authorization: `Bearer ${authToken}` } : {},
        });
        const data = await res.json().catch(() => ({}));
        if (cancelled) return;
        if (res.ok && data?.ok) {
          setMode(data.configured ? 'verify' : 'claim');
        } else {
          setMode('verify');
        }
      } catch {
        if (!cancelled) setMode('verify');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [authToken]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = code.trim();
    if (!trimmed || submitting || mode === 'loading') return;

    if (mode === 'claim') {
      if (trimmed.length < 4) {
        setError('Passcode must be at least 4 characters.');
        return;
      }
      if (trimmed !== confirmCode.trim()) {
        setError('Passcodes do not match.');
        return;
      }
    }

    setSubmitting(true);
    setError(null);
    try {
      const endpoint = mode === 'claim' ? '/api/dev/claim-passcode' : '/api/dev/verify';
      const payload =
        mode === 'claim'
          ? { secondCode: trimmed, confirmSecondCode: confirmCode.trim() }
          : { secondCode: trimmed };
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
        },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.ok || !data?.studioState) {
        if (data?.needsSecondCodeClaim) {
          setMode('claim');
          setConfirmCode('');
        } else if (mode === 'claim' && res.status === 409) {
          setMode('verify');
          setConfirmCode('');
        }
        setError(
          typeof data?.error === 'string'
            ? data.error
            : mode === 'claim'
            ? 'Unable to save secondary code.'
            : 'Invalid secondary code. Access denied.'
        );
        setSubmitting(false);
        return;
      }
      onVerified({
        secondCode: trimmed,
        studioState: data.studioState as DevStudioState,
        publicState: data.publicState as DevPublicState,
      });
    } catch {
      setError('Server connection failed. Unable to verify Developer Studio code.');
      setSubmitting(false);
    }
  };

  const isClaim = mode === 'claim';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Developer Studio Passcode"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-stone-950/88"
    >
      <div className="w-full max-w-sm bg-stone-900 border border-amber-500/50 rounded-2xl p-5 shadow-2xl">
        <div className="flex items-center justify-between gap-2 mb-3">
          <div>
            <p className="text-[10px] font-mono-num uppercase tracking-widest text-amber-400">
              {isClaim ? 'First-Run Setup' : '\\\\Developement////'}
            </p>
            <h2 className="font-display text-lg font-bold text-stone-100 leading-tight">
              {isClaim ? 'Set Studio Passcode' : 'Developer Studio Gate'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-2.5 py-1 text-xs font-semibold text-stone-300 hover:text-white bg-stone-800 hover:bg-stone-700 border border-stone-700 rounded-lg cursor-pointer"
          >
            Cancel
          </button>
        </div>

        <p className="text-xs text-stone-300 mb-3">
          {mode === 'loading'
            ? 'Checking Developer Studio passcode status…'
            : isClaim
            ? 'Choose a secondary passcode to protect Developer Studio tools on this server. Once set, this form locks automatically.'
            : 'Enter secondary developer verification code to open Studio tools.'}
        </p>

        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <label
              htmlFor="dev-second-code-input"
              className="block text-[11px] font-semibold text-stone-400 mb-1"
            >
              {isClaim ? 'New Secondary Studio Code' : 'Secondary Studio Code'}
            </label>
            <input
              id="dev-second-code-input"
              data-testid="dev-second-code-input"
              type="password"
              autoFocus
              disabled={mode === 'loading' || submitting}
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder={isClaim ? 'At least 4 characters…' : 'Enter second code…'}
              className="w-full px-3 py-2 text-sm bg-stone-950 border border-stone-700 focus:border-amber-400 focus:outline-none rounded-lg text-stone-100 placeholder:text-stone-600 disabled:opacity-60"
            />
          </div>

          {isClaim && (
            <div>
              <label
                htmlFor="dev-second-code-confirm"
                className="block text-[11px] font-semibold text-stone-400 mb-1"
              >
                Confirm Secondary Studio Code
              </label>
              <input
                id="dev-second-code-confirm"
                data-testid="dev-second-code-confirm"
                type="password"
                disabled={submitting}
                value={confirmCode}
                onChange={(e) => setConfirmCode(e.target.value)}
                placeholder="Re-enter second code…"
                className="w-full px-3 py-2 text-sm bg-stone-950 border border-stone-700 focus:border-amber-400 focus:outline-none rounded-lg text-stone-100 placeholder:text-stone-600 disabled:opacity-60"
              />
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="text-xs text-rose-300 bg-rose-950/70 border border-rose-500/50 rounded-lg px-3 py-2"
            >
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={
              mode === 'loading' ||
              submitting ||
              !code.trim() ||
              (isClaim && !confirmCode.trim())
            }
            data-testid="dev-second-code-submit"
            className="w-full py-2.5 text-sm font-display font-bold bg-amber-400 hover:bg-amber-300 disabled:bg-stone-800 disabled:text-stone-500 text-stone-950 rounded-lg transition-colors cursor-pointer"
          >
            {mode === 'loading'
              ? 'Loading…'
              : submitting
              ? isClaim
                ? 'Saving…'
                : 'Verifying…'
              : isClaim
              ? 'Save & Open Studio'
              : 'Continue to Studio'}
          </button>
        </form>
      </div>
    </div>
  );
};
