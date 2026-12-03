// src/components/auth/AttendantLoginPage.tsx — Invite-Only Forecourt Attendant Email/Username & Password Portal
import React from 'react';
import {
  QrCode,
  CheckCircle2,
  AlertCircle,
  Scan,
  Gauge,
  ArrowLeft,
  Lock,
  Mail,
  KeyRound,
  Eye,
  EyeOff,
  ShieldCheck,
} from 'lucide-react';
import { api } from '../../services/api';
import { Button } from '../common/Button';

interface AttendantLoginPageProps {
  onNavigate: (route: string) => void;
  onLoginSuccess: (user: any) => void;
}

export const AttendantLoginPage: React.FC<AttendantLoginPageProps> = ({
  onNavigate,
  onLoginSuccess,
}) => {
  const [mode, setMode] = React.useState<'login' | 'activate' | 'reset'>('login');
  const [identifier, setIdentifier] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [showPassword, setShowPassword] = React.useState(false);

  // Invite activation fields
  const [inviteCode, setInviteCode] = React.useState('');
  const [email, setEmail] = React.useState('');
  const [username, setUsername] = React.useState('');

  // Reset password fields
  const [resetStep, setResetStep] = React.useState<'request' | 'confirm'>('request');
  const [resetToken, setResetToken] = React.useState('');
  const [newPassword, setNewPassword] = React.useState('');
  const [devResetHint, setDevResetHint] = React.useState<string | null>(null);

  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [successMsg, setSuccessMsg] = React.useState<string | null>(null);

  const switchMode = (next: 'login' | 'activate' | 'reset') => {
    setMode(next);
    setError(null);
    setSuccessMsg(null);
    setResetStep('request');
    setDevResetHint(null);
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const res = await api.login({ identifier: identifier.trim(), password, portal: 'attendant' });
      onLoginSuccess(res.user);
      onNavigate('/attendant');
    } catch (err: any) {
      setError(
        err.message ||
        'Sign-in failed. Ensure your attendant account was created or invited by your station owner.'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleActivateInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await api.activateAttendantInvite({
        inviteCode: inviteCode.trim(),
        email: email.trim() || undefined,
        username: username.trim() || undefined,
        password,
      });
      onLoginSuccess(res.user);
      onNavigate('/attendant');
    } catch (err: any) {
      setError(err.message || 'Invalid or already claimed invitation code.');
    } finally {
      setLoading(false);
    }
  };

  const handleRequestReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setSuccessMsg(null);
    setDevResetHint(null);
    try {
      const res = await api.forgotPassword(identifier.trim());
      setSuccessMsg(res.message);
      if (res.resetToken) setDevResetHint(res.resetToken);
      setResetStep('confirm');
    } catch (err: any) {
      setError(err.message || 'Could not initiate password reset.');
    } finally {
      setLoading(false);
    }
  };

  const handleConfirmReset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 8) {
      setError('New password must be at least 8 characters.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await api.resetPassword(resetToken.trim(), newPassword);
      setSuccessMsg(res.message);
      setPassword('');
      setNewPassword('');
      setResetToken('');
      setDevResetHint(null);
      setMode('login');
    } catch (err: any) {
      setError(err.message || 'Invalid or expired reset token.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-900 text-slate-100 flex flex-col justify-between selection:bg-emerald-600 selection:text-white">
      <header className="border-b border-slate-800 bg-slate-950/90 backdrop-blur-md px-4 sm:px-6 py-3.5 sticky top-0 z-30">
        <div className="max-w-6xl mx-auto flex items-center justify-between">
          <button
            onClick={() => onNavigate('/')}
            className="flex items-center gap-3 text-left cursor-pointer group"
          >
            <div className="w-10 h-10 rounded-xl bg-emerald-600 flex items-center justify-center text-white shadow-sm transition-all group-hover:bg-emerald-500">
              <QrCode className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-extrabold text-lg text-white tracking-tight">FuelSlot</span>
                <span className="text-[10px] font-bold uppercase tracking-wider bg-emerald-500/20 text-emerald-400 px-2 py-0.5 rounded-full border border-emerald-500/30">
                  Attendant Terminal
                </span>
              </div>
              <p className="text-[11px] text-slate-400 hidden sm:block">Forecourt QR Pass Scanner & Meter Release POS</p>
            </div>
          </button>

          <div className="flex items-center gap-2 text-xs">
            <button
              onClick={() => onNavigate('/')}
              className="text-slate-400 hover:text-white transition-colors cursor-pointer flex items-center gap-1.5 font-medium px-3 py-1.5 rounded-lg hover:bg-slate-800"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Home</span>
            </button>
            <button
              onClick={() => onNavigate('/login')}
              className="text-slate-400 hover:text-emerald-400 transition-colors cursor-pointer font-medium px-3 py-1.5 rounded-lg hover:bg-slate-800"
            >
              Other Portals
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center p-4 sm:p-6 lg:p-10">
        <div className="max-w-4xl w-full grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
          <div className="lg:col-span-6 space-y-6 hidden lg:block">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-xs font-semibold text-emerald-400">
              <Scan className="w-3.5 h-3.5" />
              <span>Invite-Only Forecourt Staff Portal</span>
            </div>

            <h1 className="text-3xl sm:text-4xl font-extrabold text-white tracking-tight leading-tight">
              Instant QR Verification. <br />
              <span className="text-emerald-400">Assigned Pump Access.</span>
            </h1>

            <p className="text-sm text-slate-400 leading-relaxed">
              Scan customer boarding passes, verify prepaid fuel orders in real time, and record exact dispenser readings at your assigned petrol station.
            </p>

            <div className="space-y-3 pt-2">
              <div className="p-4 rounded-2xl bg-slate-800/80 border border-slate-700/80 flex items-start gap-3.5">
                <div className="w-8 h-8 rounded-xl bg-emerald-500/10 text-emerald-400 flex items-center justify-center shrink-0 mt-0.5 border border-emerald-500/20">
                  <QrCode className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-sm font-bold text-white">Single-Use Pass Redemption</div>
                  <div className="text-xs text-slate-400 mt-0.5">Atomic pass validation locked strictly to your owner-assigned station</div>
                </div>
              </div>

              <div className="p-4 rounded-2xl bg-slate-800/80 border border-slate-700/80 flex items-start gap-3.5">
                <div className="w-8 h-8 rounded-xl bg-blue-500/10 text-blue-400 flex items-center justify-center shrink-0 mt-0.5 border border-blue-500/20">
                  <Gauge className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-sm font-bold text-white">Live Meter Reconciliation</div>
                  <div className="text-xs text-slate-400 mt-0.5">Enter dispensed litres/amount to generate an invoice and trigger automatic refunds</div>
                </div>
              </div>

              <div className="p-4 rounded-2xl bg-slate-800/80 border border-slate-700/80 flex items-start gap-3.5">
                <div className="w-8 h-8 rounded-xl bg-amber-500/10 text-amber-400 flex items-center justify-center shrink-0 mt-0.5 border border-amber-500/20">
                  <ShieldCheck className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-sm font-bold text-white">Owner Invitation Required</div>
                  <div className="text-xs text-slate-400 mt-0.5">Public attendant sign-up is disabled; ask your station owner for your account or invite code</div>
                </div>
              </div>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="bg-slate-800/90 rounded-3xl border border-slate-700 p-6 sm:p-8 shadow-2xl relative overflow-hidden">
              <div className="flex items-center justify-between pb-4 border-b border-slate-700/80">
                <div>
                  <span className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-400 block">
                    Forecourt Terminal
                  </span>
                  <h2 className="text-2xl font-bold text-white mt-0.5">
                    {mode === 'login' ? 'Attendant Sign In' : mode === 'activate' ? 'Activate Invite' : 'Reset Password'}
                  </h2>
                </div>
                <div className="w-11 h-11 rounded-2xl bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 flex items-center justify-center font-bold">
                  <QrCode className="w-5 h-5" />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-1.5 bg-slate-900 p-1 rounded-xl mt-4 text-xs font-bold">
                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className={`py-2 rounded-lg transition-all cursor-pointer ${
                    mode === 'login' ? 'bg-emerald-600 text-white' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => switchMode('activate')}
                  className={`py-2 rounded-lg transition-all cursor-pointer ${
                    mode === 'activate' ? 'bg-emerald-600 text-white' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Activate Invite Code
                </button>
              </div>

              {error && (
                <div className="mt-4 p-3.5 bg-red-950/60 border border-red-800/80 text-red-300 text-xs rounded-xl flex items-start gap-2.5">
                  <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                  <span className="font-medium">{error}</span>
                </div>
              )}

              {successMsg && (
                <div className="mt-4 p-3.5 bg-emerald-950/60 border border-emerald-700/80 text-emerald-300 text-xs rounded-xl flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                  <span className="font-medium">{successMsg}</span>
                </div>
              )}

              {mode === 'login' && (
                <form onSubmit={handleLogin} className="mt-5 space-y-4">
                  <div>
                    <label className="text-xs font-bold text-slate-200 block mb-1.5">Email or Username</label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={identifier}
                        onChange={(e) => setIdentifier(e.target.value)}
                        placeholder="attendant@station.com or username"
                        className="w-full pl-10 pr-4 py-3 rounded-xl border border-slate-600 bg-slate-900 text-sm text-white focus:outline-none focus:border-emerald-500 placeholder:text-slate-500"
                        required
                        autoFocus
                      />
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="text-xs font-bold text-slate-200">Password</label>
                      <button
                        type="button"
                        onClick={() => switchMode('reset')}
                        className="text-xs font-semibold text-emerald-400 hover:underline cursor-pointer"
                      >
                        Forgot password?
                      </button>
                    </div>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type={showPassword ? 'text' : 'password'}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Enter your password"
                        className="w-full pl-10 pr-10 py-3 rounded-xl border border-slate-600 bg-slate-900 text-sm text-white focus:outline-none focus:border-emerald-500 placeholder:text-slate-500"
                        required
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword(!showPassword)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200 cursor-pointer"
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <Button variant="success" size="lg" fullWidth type="submit" disabled={loading} className="min-h-[48px] text-sm">
                    {loading ? 'Signing In...' : 'Launch Attendant Terminal'}
                  </Button>
                </form>
              )}

              {mode === 'activate' && (
                <form onSubmit={handleActivateInvite} className="mt-5 space-y-3.5">
                  <div>
                    <label className="text-xs font-bold text-slate-200 block mb-1">Owner Invitation Code</label>
                    <div className="relative">
                      <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={inviteCode}
                        onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
                        placeholder="e.g. FSI-A1B2C3D4"
                        className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-slate-600 bg-slate-900 text-sm font-mono uppercase text-white focus:outline-none focus:border-emerald-500"
                        required
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="text-xs font-bold text-slate-200 block mb-1">Email Address</label>
                      <input
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="you@station.com"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-600 bg-slate-900 text-sm text-white focus:outline-none focus:border-emerald-500"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-bold text-slate-200 block mb-1">Username</label>
                      <input
                        type="text"
                        value={username}
                        onChange={(e) => setUsername(e.target.value)}
                        placeholder="ramesh_bay1"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-600 bg-slate-900 text-sm text-white focus:outline-none focus:border-emerald-500"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="text-xs font-bold text-slate-200 block mb-1">Set Password (min 8 chars)</label>
                    <input
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Create attendant password"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-600 bg-slate-900 text-sm text-white focus:outline-none focus:border-emerald-500"
                      minLength={8}
                      required
                    />
                  </div>

                  <Button variant="success" size="lg" fullWidth type="submit" disabled={loading} className="min-h-[48px] text-sm">
                    {loading ? 'Activating Account...' : 'Activate & Sign In'}
                  </Button>
                </form>
              )}

              {mode === 'reset' && (
                <div className="mt-5 space-y-4">
                  {resetStep === 'request' ? (
                    <form onSubmit={handleRequestReset} className="space-y-4">
                      <div>
                        <label className="text-xs font-bold text-slate-200 block mb-1.5">Email or Username</label>
                        <input
                          type="text"
                          value={identifier}
                          onChange={(e) => setIdentifier(e.target.value)}
                          placeholder="Enter your attendant email or username"
                          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-600 bg-slate-900 text-sm text-white focus:outline-none focus:border-emerald-500"
                          required
                        />
                      </div>
                      <Button variant="success" size="lg" fullWidth type="submit" disabled={loading}>
                        {loading ? 'Generating Token...' : 'Request Password Reset'}
                      </Button>
                      <button
                        type="button"
                        onClick={() => switchMode('login')}
                        className="w-full text-center text-xs font-semibold text-slate-400 hover:text-white cursor-pointer"
                      >
                        Back to Sign In
                      </button>
                    </form>
                  ) : (
                    <form onSubmit={handleConfirmReset} className="space-y-3.5">
                      {devResetHint && (
                        <div className="p-2.5 bg-amber-950/60 border border-amber-500/40 rounded-xl text-xs text-amber-200 flex items-center justify-between gap-2">
                          <span className="truncate">Dev Reset Token: <strong className="font-mono text-white">{devResetHint}</strong></span>
                          <button
                            type="button"
                            onClick={() => setResetToken(devResetHint)}
                            className="px-2 py-0.5 bg-amber-500 text-slate-950 rounded font-bold text-[10px] shrink-0 cursor-pointer"
                          >
                            Fill
                          </button>
                        </div>
                      )}
                      <div>
                        <label className="text-xs font-bold text-slate-200 block mb-1">Reset Token</label>
                        <input
                          type="text"
                          value={resetToken}
                          onChange={(e) => setResetToken(e.target.value)}
                          placeholder="Paste reset token"
                          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-600 bg-slate-900 text-sm font-mono text-white focus:outline-none focus:border-emerald-500"
                          required
                        />
                      </div>
                      <div>
                        <label className="text-xs font-bold text-slate-200 block mb-1">New Password (min 8 chars)</label>
                        <input
                          type="password"
                          value={newPassword}
                          onChange={(e) => setNewPassword(e.target.value)}
                          placeholder="Enter new password"
                          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-600 bg-slate-900 text-sm text-white focus:outline-none focus:border-emerald-500"
                          minLength={8}
                          required
                        />
                      </div>
                      <Button variant="success" size="lg" fullWidth type="submit" disabled={loading}>
                        {loading ? 'Updating Password...' : 'Set New Password'}
                      </Button>
                    </form>
                  )}
                </div>
              )}

              <div className="mt-6 pt-5 border-t border-slate-700/80 text-center text-xs text-slate-400">
                <span>Not a forecourt attendant? </span>
                <button
                  type="button"
                  onClick={() => onNavigate('/login/customer')}
                  className="text-emerald-400 hover:text-emerald-300 font-bold cursor-pointer underline"
                >
                  Customer Login
                </button>
              </div>
            </div>
          </div>
        </div>
      </main>

      <footer className="border-t border-slate-800 bg-slate-950 py-4 px-6 text-center text-xs text-slate-500">
        <p>© 2026 FuelSlot Forecourt Systems. Single-session terminal security enforced.</p>
      </footer>
    </div>
  );
};
