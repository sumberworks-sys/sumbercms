import { AlertCircle, ArrowLeft, KeyRound, Lock, ShieldCheck } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import type { AdminSessionInfo } from '../types/cms.ts';

interface AdminAuthProps {
  onAuthenticated: (session: AdminSessionInfo & { token: string }) => void;
  onReturnPublic: () => void;
}

export function AdminAuth({ onAuthenticated, onReturnPublic }: AdminAuthProps) {
  const [loadingStatus, setLoadingStatus] = useState(true);
  const [initialized, setInitialized] = useState(true);
  const [envOverride, setEnvOverride] = useState(false);

  const [username, setUsername] = useState('admin');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/admin/auth/status')
      .then((res) => res.json())
      .then((data: { initialized?: boolean; envOverride?: boolean; adminUsername?: string | null }) => {
        if (!active) return;
        setInitialized(Boolean(data.initialized));
        setEnvOverride(Boolean(data.envOverride));
        if (data.adminUsername) {
          setUsername(data.adminUsername);
        }
      })
      .catch(() => {
        if (active) setErrorMsg('Unable to connect to authentication service.');
      })
      .finally(() => {
        if (active) setLoadingStatus(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!initialized && password !== confirmPassword) {
      setErrorMsg('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      const endpoint = initialized ? '/api/admin/auth/login' : '/api/admin/auth/setup';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
      });

      const data = (await res.json()) as {
        error?: string;
        token?: string;
        csrfToken?: string;
        username?: string;
        role?: string;
      };

      if (!res.ok || !data.token || !data.csrfToken || !data.username) {
        setErrorMsg(data.error || 'Authentication failed.');
        return;
      }

      onAuthenticated({
        token: data.token,
        csrfToken: data.csrfToken,
        username: data.username,
        role: data.role || 'administrator',
      });
    } catch {
      setErrorMsg('Network error during authentication.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col justify-center bg-slate-100 px-6 py-12">
      <div className="mx-auto w-full max-w-md">
        <button
          type="button"
          onClick={onReturnPublic}
          className="mb-6 inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-slate-900 transition-colors cursor-pointer"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Return to Public Website</span>
        </button>

        <div className="rounded-xl border border-slate-200 bg-white p-8">
          <div className="flex items-center gap-3 mb-6">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-slate-900 text-white">
              {initialized ? <Lock className="h-5 w-5" /> : <ShieldCheck className="h-5 w-5" />}
            </div>
            <div>
              <h1 className="font-display text-xl font-bold text-slate-900">
                {loadingStatus
                  ? 'Checking Admin Access...'
                  : initialized
                    ? 'Admin Panel Login'
                    : 'Initialize Admin Account'}
              </h1>
              <p className="text-xs text-slate-500">
                {initialized
                  ? 'Credentials verified against hashed XML storage'
                  : 'First-run setup: create your administrator account in admin.xml'}
              </p>
            </div>
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="mb-5 flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-3.5 py-3 text-sm text-red-800"
            >
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-red-600" />
              <span>{errorMsg}</span>
            </div>
          )}

          {loadingStatus ? (
            <div className="space-y-4 py-4">
              <div className="h-10 rounded-lg bg-slate-100 animate-pulse" />
              <div className="h-10 rounded-lg bg-slate-100 animate-pulse" />
              <div className="h-10 rounded-lg bg-slate-100 animate-pulse" />
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label htmlFor="admin-user" className="block text-sm font-medium text-slate-800 mb-1.5">
                  Username
                </label>
                <input
                  id="admin-user"
                  type="text"
                  required
                  autoComplete="username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
                />
              </div>

              <div>
                <label htmlFor="admin-pass" className="block text-sm font-medium text-slate-800 mb-1.5">
                  Password
                </label>
                <input
                  id="admin-pass"
                  type="password"
                  required
                  minLength={initialized ? 1 : 8}
                  autoComplete={initialized ? 'current-password' : 'new-password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={initialized ? 'Enter password' : 'Minimum 8 characters'}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
                />
              </div>

              {!initialized && (
                <div>
                  <label
                    htmlFor="admin-pass-confirm"
                    className="block text-sm font-medium text-slate-800 mb-1.5"
                  >
                    Confirm Password
                  </label>
                  <input
                    id="admin-pass-confirm"
                    type="password"
                    required
                    minLength={8}
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter password"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
                  />
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="mt-2 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60 transition-colors cursor-pointer"
              >
                <KeyRound className="h-4 w-4" />
                <span>
                  {submitting
                    ? 'Verifying...'
                    : initialized
                      ? 'Login to Dashboard'
                      : 'Create Admin & Enter Dashboard'}
                </span>
              </button>

              {envOverride && (
                <p className="text-xs text-slate-500 text-center pt-2">
                  Server environment password configuration is active.
                </p>
              )}
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
