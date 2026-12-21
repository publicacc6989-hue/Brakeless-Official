import React, { useEffect, useState } from 'react';
import {
  type AccountBackupPayload,
  type BetaStatusSnapshot,
  type PlayerAccountPublic,
} from '../game/accountTypes';
import {
  type SavedDeviceAccountEntry,
  findSavedDeviceBackupForUsername,
  loadSavedDeviceAccounts,
  removeSavedDeviceAccount,
  upsertSavedDeviceAccount,
} from '../game/deviceAccountStorage';

interface AccountAuthModalProps {
  betaStatus: BetaStatusSnapshot;
  initialUsername?: string;
  statusBanner?: string | null;
  cloudUserEmail?: string | null;
  cloudRestoreBusy?: boolean;
  cloudSyncStatus?: 'idle' | 'syncing' | 'synced' | 'error' | 'quota';
  cloudSyncMessage?: string | null;
  onConnectGoogleCloud?: () => void;
  onSwitchGoogleCloud?: () => void;
  onAuthenticated: (payload: {
    token: string;
    account: PlayerAccountPublic;
    accountBackup?: AccountBackupPayload;
    betaStatus: BetaStatusSnapshot;
    isNewSignup: boolean;
    rememberOnDevice: boolean;
  }) => void;
}

export const AccountAuthModal: React.FC<AccountAuthModalProps> = ({
  betaStatus,
  initialUsername = '',
  statusBanner = null,
  cloudUserEmail = null,
  cloudRestoreBusy = false,
  cloudSyncStatus = 'idle',
  cloudSyncMessage = null,
  onConnectGoogleCloud,
  onSwitchGoogleCloud,
  onAuthenticated,
}) => {
  const [savedAccounts, setSavedAccounts] = useState<SavedDeviceAccountEntry[]>(() =>
    loadSavedDeviceAccounts()
  );
  const [mode, setMode] = useState<'register' | 'login' | 'claim-dev'>(() =>
    loadSavedDeviceAccounts().length > 0 ? 'login' : 'register'
  );
  const [username, setUsername] = useState(() => {
    if (initialUsername) return initialUsername;
    const list = loadSavedDeviceAccounts();
    return list[0]?.username ?? '';
  });
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [betaCode, setBetaCode] = useState(() => {
    const list = loadSavedDeviceAccounts();
    return list[0]?.betaCode ?? '';
  });
  const [rememberOnDevice, setRememberOnDevice] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [resumingId, setResumingId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [claimPromptBanner, setClaimPromptBanner] = useState<string | null>(null);

  const devClaimAvailable = betaStatus.devAccountClaimed === false;
  const isKaitoLogin =
    mode === 'login' && username.trim().replace(/^@+/, '').toLowerCase() === 'kaito';

  useEffect(() => {
    if (betaStatus.devAccountClaimed === true && mode === 'claim-dev') {
      setMode('login');
      setClaimPromptBanner(null);
    }
  }, [betaStatus.devAccountClaimed, mode]);

  const enterDevClaimMode = (prefillFromCurrent = false) => {
    setErrorMsg(null);
    setClaimPromptBanner(
      prefillFromCurrent
        ? 'Developer account (@Kaito) is not claimed yet on this server. Confirm your password below and click Claim Developer Account.'
        : null
    );
    setMode('claim-dev');
    if (!prefillFromCurrent || !username.trim()) {
      setUsername('Kaito');
    }
    if (!prefillFromCurrent || !betaCode.trim()) {
      setBetaCode('CHUCKWRKS');
    }
    setConfirmPassword('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setErrorMsg(null);

    if (mode === 'claim-dev' && password !== confirmPassword) {
      setErrorMsg('Passwords do not match.');
      return;
    }

    setSubmitting(true);

    try {
      const endpoint =
        mode === 'register'
          ? '/api/auth/register'
          : mode === 'claim-dev'
          ? '/api/auth/claim-dev'
          : '/api/auth/login';
      const deviceBackup =
        mode === 'login' ? findSavedDeviceBackupForUsername(username) : undefined;
      const payload =
        mode === 'register'
          ? {
              username,
              password,
            }
          : mode === 'claim-dev'
          ? {
              username,
              betaCode,
              password,
              confirmPassword,
            }
          : {
              username,
              password,
              ...(isKaitoLogin && betaCode.trim() ? { betaCode } : {}),
              ...(deviceBackup ? { deviceBackup } : {}),
            };

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        if (data?.needsDevClaim && mode !== 'claim-dev') {
          enterDevClaimMode(mode === 'login');
          return;
        }
        setErrorMsg(
          typeof data?.error === 'string'
            ? data.error
            : mode === 'register'
            ? 'Could not create account.'
            : mode === 'claim-dev'
            ? 'Could not claim developer account.'
            : 'Sign in failed.'
        );
        return;
      }

      const authedAccount = data.account as PlayerAccountPublic;
      const authedBackup = data.accountBackup as AccountBackupPayload | undefined;
      const authedToken = String(data.token);
      const nextStatus = (data.betaStatus as BetaStatusSnapshot) ?? betaStatus;

      if (rememberOnDevice) {
        upsertSavedDeviceAccount({
          id: authedAccount.id,
          username: authedAccount.username,
          betaSlot: authedAccount.betaSlot,
          betaCode: authedAccount.betaCode,
          token: authedToken,
          account: authedAccount,
          ...(authedBackup ? { accountBackup: authedBackup } : {}),
          savedAt: new Date().toISOString(),
        });
        setSavedAccounts(loadSavedDeviceAccounts());
      }

      onAuthenticated({
        token: authedToken,
        account: authedAccount,
        accountBackup: authedBackup,
        betaStatus: nextStatus,
        isNewSignup: mode === 'register',
        rememberOnDevice,
      });
    } catch {
      setErrorMsg('Cannot reach the account server. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleResumeSavedAccount = async (entry: SavedDeviceAccountEntry) => {
    if (resumingId || submitting) return;
    setErrorMsg(null);
    setResumingId(entry.id);
    try {
      if (entry.accountBackup) {
        const res = await fetch('/api/auth/restore', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            accountBackup: entry.accountBackup,
            localProgression: entry.account.progression,
            localBestScore: entry.account.bestScore,
            bikeConfig: entry.account.bikeConfig,
            categoryBuilds: entry.account.categoryBuilds,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (res.ok && data?.account) {
          onAuthenticated({
            token: String(data.token),
            account: data.account as PlayerAccountPublic,
            accountBackup: (data.accountBackup as AccountBackupPayload) ?? entry.accountBackup,
            betaStatus: (data.betaStatus as BetaStatusSnapshot) ?? betaStatus,
            isNewSignup: false,
            rememberOnDevice: true,
          });
          return;
        }
      }

      if (entry.token) {
        const meRes = await fetch('/api/auth/me', {
          headers: { Authorization: `Bearer ${entry.token}` },
        });
        const meData = await meRes.json().catch(() => ({}));
        if (meRes.ok && meData?.account) {
          onAuthenticated({
            token: String(meData.token || entry.token),
            account: meData.account as PlayerAccountPublic,
            accountBackup: (meData.accountBackup as AccountBackupPayload) ?? entry.accountBackup,
            betaStatus: (meData.betaStatus as BetaStatusSnapshot) ?? betaStatus,
            isNewSignup: false,
            rememberOnDevice: true,
          });
          return;
        }
      }

      // If restore wasn't possible on server, fill credentials so player can re-verify
      setUsername(entry.username);
      setBetaCode(entry.betaCode);
      setErrorMsg('Please confirm your Password below to sign back in.');
    } catch {
      // Offline graceful sign-in using saved phone pass
      onAuthenticated({
        token: entry.token,
        account: entry.account,
        accountBackup: entry.accountBackup,
        betaStatus,
        isNewSignup: false,
        rememberOnDevice: true,
      });
    } finally {
      setResumingId(null);
    }
  };

  const handleRemoveSavedAccount = (entry: SavedDeviceAccountEntry) => {
    const updated = removeSavedDeviceAccount(entry.id);
    setSavedAccounts(updated);
    if (username.trim().toLowerCase() === entry.username.toLowerCase()) {
      setUsername(updated[0]?.username ?? '');
      setBetaCode(updated[0]?.betaCode ?? '');
    }
  };

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center p-3 sm:p-6 bg-black/75">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="auth-modal-title"
        className="w-full max-w-md bg-stone-950 border border-stone-800 rounded-2xl p-5 sm:p-6 shadow-2xl max-h-[94dvh] overflow-y-auto"
      >
        <div className="flex items-center justify-between gap-2 mb-2">
          <div className="flex items-center gap-2">
            <span className="px-2 py-0.5 rounded bg-amber-400 text-stone-950 font-display text-[11px] font-bold tracking-wider uppercase">
              Rider Accounts
            </span>
            <span className="text-xs font-semibold text-stone-400">Open Registration</span>
          </div>
          <span
            data-testid="beta-cap-badge"
            className="text-xs font-mono-num font-bold px-2.5 py-0.5 rounded-md border bg-stone-900 border-stone-700 text-emerald-300"
          >
            {betaStatus.totalAccounts} {betaStatus.totalAccounts === 1 ? 'Rider' : 'Riders'}
          </span>
        </div>

        <h1
          id="auth-modal-title"
          className="font-display text-2xl sm:text-3xl font-bold text-stone-100 tracking-tight"
        >
          BRAKELESS Account
        </h1>
        <p className="text-xs text-stone-400 mt-1 mb-4 leading-relaxed">
          Create an account or sign in with your username and password. Account info saves on your
          device automatically so you stay logged in.
        </p>

        {statusBanner && (
          <div
            data-testid="auth-status-banner"
            role="alert"
            className="mb-4 text-xs font-semibold text-rose-200 bg-rose-950/80 border border-rose-500/70 rounded-xl px-3.5 py-2.5"
          >
            {statusBanner}
          </div>
        )}

        {/* Mode Switcher */}
        <div className="grid grid-cols-2 gap-1.5 p-1 bg-stone-900 border border-stone-800 rounded-xl mb-3">
          <button
            type="button"
            onClick={() => {
              setMode('register');
              setErrorMsg(null);
              setClaimPromptBanner(null);
            }}
            className={`py-2 min-h-[38px] text-xs font-bold rounded-lg transition-colors cursor-pointer ${
              mode === 'register'
                ? 'bg-amber-400 text-stone-950'
                : 'text-stone-300 hover:text-white'
            }`}
          >
            Create Account
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setErrorMsg(null);
              setClaimPromptBanner(null);
            }}
            className={`py-2 min-h-[38px] text-xs font-bold rounded-lg transition-colors cursor-pointer ${
              mode === 'login'
                ? 'bg-amber-400 text-stone-950'
                : 'text-stone-300 hover:text-white'
            }`}
          >
            Sign In
          </button>
        </div>

        {/* First-Run Developer Setup Callout (only shown before @Kaito password is claimed) */}
        {devClaimAvailable && mode !== 'claim-dev' && (
          <div
            data-testid="dev-claim-banner"
            className="mb-4 flex items-center justify-between gap-2.5 p-2.5 rounded-xl bg-amber-950/35 border border-amber-500/45"
          >
            <div className="min-w-0">
              <div className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
                First-Run Developer Setup
              </div>
              <p className="text-[11px] text-stone-300 leading-snug">
                @Kaito has not claimed a password on this server yet.
              </p>
            </div>
            <button
              type="button"
              data-testid="open-dev-claim-btn"
              onClick={() => enterDevClaimMode(false)}
              className="shrink-0 px-3 py-2 min-h-[36px] text-[11px] font-bold rounded-lg bg-amber-400 hover:bg-amber-300 text-stone-950 transition-colors cursor-pointer"
            >
              Claim Dev Account
            </button>
          </div>
        )}

        {mode === 'claim-dev' && (
          <div
            data-testid="dev-claim-header"
            className="mb-4 p-3 rounded-xl bg-amber-950/35 border border-amber-500/50 space-y-1.5"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-amber-300">
                Claim Developer Slot #1 (@Kaito)
              </span>
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setErrorMsg(null);
                  setClaimPromptBanner(null);
                }}
                className="text-[11px] font-semibold text-stone-300 hover:text-amber-300 cursor-pointer"
              >
                ← Back to Sign In
              </button>
            </div>
            <p className="text-[11px] text-stone-300 leading-relaxed">
              {claimPromptBanner ||
                'Choose your permanent developer password to lock Slot #1. Once claimed, this setup form disables automatically.'}
            </p>
          </div>
        )}

        {/* Saved Accounts on This Device (1-tap resume) */}
        {mode === 'login' && savedAccounts.length > 0 && (
          <div className="mb-4 p-3 rounded-xl bg-stone-900/90 border border-emerald-500/40 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-300">
                Saved On This Device
              </span>
              <span className="text-[10px] text-stone-400">1-tap sign in</span>
            </div>
            <div className="space-y-1.5">
              {savedAccounts.slice(0, 3).map((entry) => (
                <div
                  key={entry.id}
                  className="flex items-center justify-between gap-2 p-2 rounded-lg bg-stone-950/80 border border-stone-800"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-amber-300 truncate">
                      @{entry.username}
                      <span className="ml-1.5 text-[10px] font-mono-num text-stone-400">
                        Rider #{entry.betaSlot}
                      </span>
                    </div>
                    <div className="text-[10px] font-mono-num text-stone-400 truncate">
                      Best {entry.account.bestScore.toLocaleString()}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      disabled={resumingId !== null}
                      onClick={() => void handleResumeSavedAccount(entry)}
                      className="px-2.5 py-1.5 text-[11px] font-bold text-stone-950 bg-emerald-400 hover:bg-emerald-300 rounded-md cursor-pointer disabled:opacity-60"
                    >
                      {resumingId === entry.id ? 'Loading…' : 'Continue'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setUsername(entry.username);
                        setBetaCode(entry.betaCode);
                        setErrorMsg(null);
                      }}
                      className="px-2 py-1.5 text-[11px] font-semibold text-stone-200 bg-stone-800 hover:bg-stone-700 border border-stone-700 rounded-md cursor-pointer"
                    >
                      Fill
                    </button>
                    <button
                      type="button"
                      aria-label={`Forget ${entry.username} from device`}
                      onClick={() => handleRemoveSavedAccount(entry)}
                      className="px-2 py-1.5 text-[11px] font-semibold text-stone-400 hover:text-rose-300 bg-stone-900 hover:bg-stone-800 border border-stone-800 rounded-md cursor-pointer"
                    >
                      ×
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3">
          <div>
            <label
              htmlFor="auth-username"
              className="block text-xs font-semibold text-stone-300 mb-1"
            >
              Username
            </label>
            <input
              id="auth-username"
              type="text"
              autoComplete="username"
              required
              minLength={3}
              maxLength={24}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="e.g. KiyoshiTrack"
              className="w-full h-11 px-3 bg-stone-900 border border-stone-700 rounded-xl text-sm text-stone-100 placeholder:text-stone-500 focus:outline-none focus:border-amber-400"
            />
          </div>

          {(mode === 'claim-dev' || isKaitoLogin) && (
            <div>
              <label
                htmlFor="auth-beta-code"
                className="block text-xs font-semibold text-amber-300 mb-1"
              >
                Developer Code
              </label>
              <input
                id="auth-beta-code"
                type="text"
                required
                value={betaCode}
                onChange={(e) => setBetaCode(e.target.value.toUpperCase())}
                placeholder="CHUCKWRKS"
                className="w-full h-11 px-3 bg-stone-900 border border-amber-500/60 rounded-xl text-sm font-mono-num tracking-wider text-amber-300 placeholder:text-stone-500 focus:outline-none focus:border-amber-400"
              />
            </div>
          )}

          <div>
            <label
              htmlFor="auth-password"
              className="block text-xs font-semibold text-stone-300 mb-1"
            >
              {mode === 'claim-dev' ? 'Set Developer Password' : 'Password'}
            </label>
            <div className="relative">
              <input
                id="auth-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                required
                minLength={4}
                maxLength={64}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="At least 4 characters"
                className="w-full h-11 pl-3 pr-16 bg-stone-900 border border-stone-700 rounded-xl text-sm text-stone-100 placeholder:text-stone-500 focus:outline-none focus:border-amber-400"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                className="absolute right-2 top-1/2 -translate-y-1/2 px-2 py-1 text-[11px] font-semibold text-stone-400 hover:text-stone-100 cursor-pointer"
              >
                {showPassword ? 'Hide' : 'Show'}
              </button>
            </div>
          </div>

          {mode === 'claim-dev' && (
            <div>
              <label
                htmlFor="auth-confirm-password"
                className="block text-xs font-semibold text-stone-300 mb-1"
              >
                Confirm Developer Password
              </label>
              <input
                id="auth-confirm-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                required
                minLength={4}
                maxLength={64}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter your developer password"
                className="w-full h-11 px-3 bg-stone-900 border border-stone-700 rounded-xl text-sm text-stone-100 placeholder:text-stone-500 focus:outline-none focus:border-amber-400"
              />
            </div>
          )}

          <label className="flex items-center gap-2 text-xs text-stone-200 bg-stone-900/70 border border-stone-800 rounded-xl px-3 py-2 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={rememberOnDevice}
              onChange={(e) => setRememberOnDevice(e.target.checked)}
              className="w-4 h-4 accent-amber-400 shrink-0 cursor-pointer"
            />
            <span>Save account info &amp; keep me signed in on this device</span>
          </label>

          {errorMsg && (
            <div
              role="alert"
              className="text-xs font-medium text-rose-200 bg-rose-950/70 border border-rose-500/70 rounded-lg px-3 py-2"
            >
              {errorMsg}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-3 min-h-[46px] font-display font-bold text-base text-stone-950 bg-amber-400 hover:bg-amber-300 active:bg-amber-500 disabled:bg-stone-800 disabled:text-stone-500 rounded-xl shadow-lg transition-colors cursor-pointer"
          >
            {submitting
              ? mode === 'register'
                ? 'Creating Account…'
                : mode === 'claim-dev'
                ? 'Claiming Dev Account…'
                : 'Signing In…'
              : mode === 'register'
              ? 'Create Account'
              : mode === 'claim-dev'
              ? 'Claim Developer Account'
              : 'Sign In & Load Stats'}
          </button>
        </form>
      </div>
    </div>
  );
};
