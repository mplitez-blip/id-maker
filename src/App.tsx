import React, { useEffect, useRef, useState } from 'react';
import { Lock } from 'lucide-react';
import { api, type AuthState } from './lib/api';
import { AdminDashboard } from './components/AdminDashboard';
import { TeacherWorkspace } from './components/TeacherWorkspace';

export function App() {
  const [auth, setAuth] = useState<AuthState | null>(null);
  const [view, setView] = useState<'teacher' | 'admin'>('teacher');
  const [adminPassword, setAdminPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const loginDialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    api
      .getMe()
      .then((me) => setAuth(me))
      .catch(() => setAuth({ authenticated: false }));
  }, []);

  const handleOpenAdmin = () => {
    if (auth?.authenticated && auth.role === 'admin') {
      setView('admin');
    } else {
      setError('');
      loginDialogRef.current?.showModal();
    }
  };

  const handleAdminSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await api.adminLogin(adminPassword);
      setAuth({ authenticated: true, role: 'admin' });
      setAdminPassword('');
      loginDialogRef.current?.close();
      setView('admin');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid admin password');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAdminExit = async () => {
    await api.logout();
    setAuth({ authenticated: false });
    setView('teacher');
  };

  if (auth === null) {
    return (
      <div className="flex min-h-screen items-center justify-center text-sm text-slate-500">
        Loading...
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col">
      <main className="flex-1">
        {view === 'admin' && auth.authenticated && auth.role === 'admin' ? (
          <AdminDashboard onLogout={handleAdminExit} />
        ) : (
          <TeacherWorkspace onOpenAdmin={handleOpenAdmin} />
        )}
      </main>

      <footer className="border-t border-slate-200 bg-white py-3 text-center text-xs text-slate-500">
        &copy; 2026 School ID Generator | Sir Manny
      </footer>

      <dialog
        ref={loginDialogRef}
        aria-labelledby="admin-login-title"
        closedby="any"
        className="m-auto w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 shadow-xl"
      >
        <h2 id="admin-login-title" className="mb-1 text-base font-bold text-slate-900">
          Admin Template Designer
        </h2>
        <p className="mb-4 text-xs text-slate-500">
          Enter the Admin password to edit or publish ID templates.
        </p>

        {error && (
          <div className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
            {error}
          </div>
        )}

        <form onSubmit={handleAdminSubmit} className="flex flex-col gap-3">
          <label className="text-xs font-semibold text-slate-700">
            Admin Password
            <div className="relative mt-1">
              <Lock className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
              <input
                type="password"
                required
                autoFocus
                placeholder="Enter admin password"
                value={adminPassword}
                onChange={(e) => setAdminPassword(e.target.value)}
                className="w-full rounded-lg border border-slate-300 py-2 pr-3 pl-9 text-sm focus:border-blue-600 focus:outline-none"
              />
            </div>
          </label>
          <div className="mt-1 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => loginDialogRef.current?.close()}
              className="rounded-lg border border-slate-300 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
            >
              {submitting ? 'Signing in...' : 'Sign In'}
            </button>
          </div>
        </form>
      </dialog>
    </div>
  );
}

export default App;
