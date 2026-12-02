import React, { useEffect, useState } from 'react';
import { IdCard, KeyRound, Lock, ShieldCheck } from 'lucide-react';
import { api, type AuthState } from './lib/api';
import { AdminDashboard } from './components/AdminDashboard';
import { TeacherWorkspace } from './components/TeacherWorkspace';

export function App() {
  const [auth, setAuth] = useState<AuthState | null>(null);
  const [tab, setTab] = useState<'teacher' | 'admin'>('teacher');
  const [sessionCode, setSessionCode] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const refreshAuth = async () => {
    try {
      const me = await api.getMe();
      setAuth(me);
    } catch {
      setAuth({ authenticated: false });
    }
  };

  useEffect(() => {
    void refreshAuth();
  }, []);

  const handleTeacherSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const res = await api.teacherSession(sessionCode);
      setAuth({
        authenticated: true,
        role: 'teacher',
        sessionCode: res.sessionCode,
        schoolYear: res.schoolYear,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid session code');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAdminSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await api.adminLogin(adminPassword);
      setAuth({ authenticated: true, role: 'admin' });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid admin password');
    } finally {
      setSubmitting(false);
    }
  };

  const handleLogout = async () => {
    await api.logout();
    setAuth({ authenticated: false });
    setAdminPassword('');
    setSessionCode('');
  };

  if (auth === null) {
    return (
      <div className="flex min-h-screen items-center justify-center text-sm text-slate-500">
        Loading...
      </div>
    );
  }

  if (auth.authenticated && auth.role === 'admin') {
    return <AdminDashboard onLogout={handleLogout} />;
  }

  if (auth.authenticated && auth.role === 'teacher') {
    return (
      <TeacherWorkspace
        sessionCode={auth.sessionCode || 'SESSION'}
        schoolYear={auth.schoolYear || '2026-2027'}
        onExit={handleLogout}
      />
    );
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-gradient-to-br from-blue-50 via-slate-50 to-amber-50 p-4">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-lg">
        <div className="mb-6 flex flex-col items-center text-center">
          <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-blue-700 text-white shadow-sm">
            <IdCard className="h-6 w-6" />
          </div>
          <h1 className="text-xl font-bold text-slate-900">DepEd Student ID Maker</h1>
          <p className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
            <ShieldCheck className="h-3.5 w-3.5" />
            Zero-Retention • Student data never leaves your browser
          </p>
        </div>

        <div className="mb-5 grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1">
          <button
            type="button"
            onClick={() => {
              setTab('teacher');
              setError('');
            }}
            className={`rounded-md py-1.5 text-xs font-bold transition ${
              tab === 'teacher' ? 'bg-white text-blue-700 shadow-xs' : 'text-slate-600'
            }`}
          >
            Teacher Session
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('admin');
              setError('');
            }}
            className={`rounded-md py-1.5 text-xs font-bold transition ${
              tab === 'admin' ? 'bg-white text-blue-700 shadow-xs' : 'text-slate-600'
            }`}
          >
            Admin Designer
          </button>
        </div>

        {error && (
          <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
            {error}
          </div>
        )}

        {tab === 'teacher' ? (
          <form onSubmit={handleTeacherSubmit} className="flex flex-col gap-3">
            <label className="text-xs font-semibold text-slate-700">
              Session Code (provided by School Admin)
              <div className="relative mt-1">
                <KeyRound className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
                <input
                  type="text"
                  required
                  placeholder="e.g. DEPED2026"
                  value={sessionCode}
                  onChange={(e) => setSessionCode(e.target.value.toUpperCase())}
                  className="w-full rounded-lg border border-slate-300 py-2 pr-3 pl-9 text-sm font-semibold uppercase focus:border-blue-600 focus:outline-none"
                />
              </div>
            </label>
            <button
              type="submit"
              disabled={submitting}
              className="mt-1 rounded-lg bg-blue-700 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-50"
            >
              {submitting ? 'Verifying...' : 'Start Teacher Session'}
            </button>
          </form>
        ) : (
          <form onSubmit={handleAdminSubmit} className="flex flex-col gap-3">
            <label className="text-xs font-semibold text-slate-700">
              Admin Password
              <div className="relative mt-1">
                <Lock className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
                <input
                  type="password"
                  required
                  placeholder="Enter admin password"
                  value={adminPassword}
                  onChange={(e) => setAdminPassword(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 py-2 pr-3 pl-9 text-sm focus:border-blue-600 focus:outline-none"
                />
              </div>
            </label>
            <button
              type="submit"
              disabled={submitting}
              className="mt-1 rounded-lg bg-slate-900 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
            >
              {submitting ? 'Signing in...' : 'Sign In as Admin'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}

export default App;
