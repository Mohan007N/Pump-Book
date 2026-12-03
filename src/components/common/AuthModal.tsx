// src/components/common/AuthModal.tsx — 3-Portal Username/Email & Password Access Modal
import React from 'react';
import {
  X,
  User,
  Fuel,
  Building2,
  Lock,
  Mail,
  LogOut,
  CheckCircle2,
  AlertCircle,
  KeyRound,
  Eye,
  EyeOff,
} from 'lucide-react';
import { UserRole } from '../../types';
import { api } from '../../services/api';
import { Button } from './Button';

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentRole: UserRole;
  onRoleSelect: (role: UserRole) => void;
  onAuthSuccess?: (user: any) => void;
}

type PortalType = 'customer' | 'attendant' | 'owner';

interface PortalConfig {
  id: PortalType;
  title: string;
  badge: string;
  tagline: string;
  icon: React.ReactNode;
  activeColor: string;
}

const PORTALS: PortalConfig[] = [
  {
    id: 'customer',
    title: 'Customer Login',
    badge: 'Motorist / Driver',
    tagline: 'Sign in or register to book express slots, pay via Razorpay, and get single-use QR passes.',
    icon: <User className="w-4 h-4" />,
    activeColor: 'text-blue-700 bg-blue-50 border-blue-200',
  },
  {
    id: 'attendant',
    title: 'Attendant Login',
    badge: 'Forecourt Operator',
    tagline: 'Scan customer QR passes and complete fueling (owner invitation required).',
    icon: <Fuel className="w-4 h-4" />,
    activeColor: 'text-emerald-700 bg-emerald-50 border-emerald-200',
  },
  {
    id: 'owner',
    title: 'Pump Owner Login',
    badge: 'Station Manager',
    tagline: 'Register to submit pump approval applications, set fuel prices & invite attendants.',
    icon: <Building2 className="w-4 h-4" />,
    activeColor: 'text-amber-700 bg-amber-50 border-amber-200',
  },
];

export const AuthModal: React.FC<AuthModalProps> = ({
  isOpen,
  onClose,
  currentRole,
  onRoleSelect,
  onAuthSuccess,
}) => {
  const [selectedPortal, setSelectedPortal] = React.useState<PortalType>(
    currentRole === 'attendant' ? 'attendant' : currentRole === 'owner' ? 'owner' : 'customer'
  );
  const [activeTab, setActiveTab] = React.useState<'signin' | 'register' | 'reset'>('signin');
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [successMsg, setSuccessMsg] = React.useState<string | null>(null);
  const [currentUser, setCurrentUser] = React.useState<any>(() => api.getStoredUser());

  const [identifier, setIdentifier] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [showPassword, setShowPassword] = React.useState(false);

  // Registration / Attendant Activation fields
  const [name, setName] = React.useState('');
  const [email, setEmail] = React.useState('');
  const [username, setUsername] = React.useState('');
  const [phone, setPhone] = React.useState('');
  const [inviteCode, setInviteCode] = React.useState('');

  // Reset password fields
  const [resetStep, setResetStep] = React.useState<'request' | 'confirm'>('request');
  const [resetToken, setResetToken] = React.useState('');
  const [newPassword, setNewPassword] = React.useState('');
  const [devResetHint, setDevResetHint] = React.useState<string | null>(null);

  const currentConfig = PORTALS.find((p) => p.id === selectedPortal) || PORTALS[0];

  const handleSelectPortal = (portal: PortalType) => {
    setSelectedPortal(portal);
    setActiveTab('signin');
    setError(null);
    setSuccessMsg(null);
  };

  if (!isOpen) return null;

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const res = await api.login({ identifier: identifier.trim(), password, portal: selectedPortal });
      setCurrentUser(res.user);
      if (res.user?.role) onRoleSelect(res.user.role as UserRole);
      if (onAuthSuccess) onAuthSuccess(res.user);
      onClose();
    } catch (err: any) {
      setError(err.message || 'Invalid email/username or password');
    } finally {
      setLoading(false);
    }
  };

  const handleRegisterOrActivate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password.length < 8) {
      setError('Password must be at least 8 characters');
      return;
    }
    setLoading(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const res = selectedPortal === 'attendant'
        ? await api.activateAttendantInvite({
            inviteCode: inviteCode.trim(),
            email: email.trim() || undefined,
            username: username.trim() || undefined,
            phone: phone.trim() || undefined,
            password,
          })
        : await api.register({
            name: name.trim(),
            email: email.trim() || undefined,
            username: username.trim() || undefined,
            phone: phone.trim() || undefined,
            password,
            role: selectedPortal,
          });
      setCurrentUser(res.user);
      onRoleSelect((res.user?.role as UserRole) || selectedPortal);
      if (onAuthSuccess) onAuthSuccess(res.user);
      onClose();
    } catch (err: any) {
      setError(err.message || 'Could not complete registration');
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
      setError(err.message || 'Password reset request failed');
    } finally {
      setLoading(false);
    }
  };

  const handleConfirmReset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 8) {
      setError('New password must be at least 8 characters');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await api.resetPassword(resetToken.trim(), newPassword);
      setSuccessMsg(res.message);
      setActiveTab('signin');
      setResetStep('request');
      setResetToken('');
      setNewPassword('');
      setPassword('');
    } catch (err: any) {
      setError(err.message || 'Invalid or expired reset token');
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = async () => {
    await api.logout();
    setCurrentUser(null);
    onRoleSelect('customer');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/70 backdrop-blur-sm animate-in fade-in duration-150">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-lg w-full overflow-hidden flex flex-col max-h-[92vh]">
        <div className="p-4 sm:p-5 border-b border-slate-100 flex items-center justify-between bg-slate-50/70">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-blue-600 text-white flex items-center justify-center font-bold shadow-xs">
              <Lock className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">FuelSlot Account Access</h3>
              <p className="text-[11px] text-slate-500">Select your portal and sign in with email/username & password</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {currentUser && (
          <div className="bg-blue-50/80 px-4 py-2 border-b border-blue-100 flex items-center justify-between text-xs">
            <div className="flex items-center gap-2 truncate mr-2">
              <div className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse shrink-0" />
              <span className="text-slate-600 truncate">Active User:</span>
              <span className="font-bold text-blue-900 truncate">{currentUser.name}</span>
              <span className="text-[10px] uppercase font-bold px-1.5 py-0.5 bg-blue-200 text-blue-800 rounded shrink-0">
                {currentUser.role}
              </span>
            </div>
            <button
              onClick={handleLogout}
              className="text-slate-500 hover:text-red-600 flex items-center gap-1 font-semibold text-[11px] cursor-pointer shrink-0"
            >
              <LogOut className="w-3 h-3" />
              <span>Sign Out</span>
            </button>
          </div>
        )}

        <div className="p-3 bg-slate-100/70 border-b border-slate-200">
          <div className="grid grid-cols-3 gap-1.5 p-1 bg-slate-200/60 rounded-xl">
            {PORTALS.map((portal) => {
              const isSelected = selectedPortal === portal.id;
              return (
                <button
                  key={portal.id}
                  type="button"
                  onClick={() => handleSelectPortal(portal.id)}
                  className={`py-2 px-2 rounded-lg flex flex-col items-center justify-center transition-all cursor-pointer ${
                    isSelected
                      ? 'bg-white text-slate-900 shadow-xs font-bold border border-slate-200/80'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-white/40'
                  }`}
                >
                  <div className="flex items-center gap-1.5">
                    {portal.icon}
                    <span className="text-xs">{portal.title.split(' ')[0]}</span>
                  </div>
                  <span className="text-[10px] text-slate-400 font-medium line-clamp-1">{portal.badge.split('/')[0].trim()}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-2 border-b border-slate-200 bg-white text-xs font-bold text-center">
          <button
            onClick={() => { setActiveTab('signin'); setError(null); setSuccessMsg(null); }}
            className={`py-2.5 transition-colors cursor-pointer ${
              activeTab === 'signin'
                ? 'border-b-2 border-blue-600 text-blue-700 bg-blue-50/20'
                : 'text-slate-500 hover:text-slate-900'
            }`}
          >
            Sign In
          </button>
          <button
            onClick={() => { setActiveTab('register'); setError(null); setSuccessMsg(null); }}
            className={`py-2.5 transition-colors cursor-pointer ${
              activeTab === 'register'
                ? 'border-b-2 border-blue-600 text-blue-700 bg-blue-50/20'
                : 'text-slate-500 hover:text-slate-900'
            }`}
          >
            {selectedPortal === 'attendant' ? 'Activate Invite' : 'Create Account'}
          </button>
        </div>

        <div className="p-5 sm:p-6 overflow-y-auto space-y-4">
          <div className={`p-3 rounded-xl border ${currentConfig.activeColor} flex items-start gap-3`}>
            <div className="mt-0.5 shrink-0">{currentConfig.icon}</div>
            <div className="text-xs">
              <div className="font-bold flex items-center gap-2">
                <span>{currentConfig.title}</span>
                <span className="text-[10px] font-semibold px-1.5 py-0.2 rounded bg-white/70 border border-current">
                  {currentConfig.badge}
                </span>
              </div>
              <p className="mt-0.5 text-slate-600 leading-relaxed">{currentConfig.tagline}</p>
            </div>
          </div>

          {error && (
            <div className="p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded-xl flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
              <span className="font-semibold">{error}</span>
            </div>
          )}

          {successMsg && (
            <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs rounded-xl flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
              <span className="font-semibold">{successMsg}</span>
            </div>
          )}

          {activeTab === 'signin' && (
            <form onSubmit={handleSignIn} className="space-y-3.5">
              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">Email or Username</label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder="name@company.com or username"
                    className="w-full pl-9 pr-3 py-2.5 bg-slate-50 border border-slate-300 rounded-lg text-xs text-slate-900 focus:outline-blue-600 font-medium"
                    required
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-bold text-slate-700">Password</label>
                  <button
                    type="button"
                    onClick={() => { setActiveTab('reset'); setResetStep('request'); setError(null); setSuccessMsg(null); }}
                    className="text-[11px] font-semibold text-blue-600 hover:underline cursor-pointer"
                  >
                    Forgot password?
                  </button>
                </div>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full pl-9 pr-9 py-2.5 bg-slate-50 border border-slate-300 rounded-lg text-xs text-slate-900 focus:outline-blue-600"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>

              <div className="pt-2">
                <Button size="md" fullWidth type="submit" disabled={loading}>
                  {loading ? 'Authenticating...' : `Sign In to ${currentConfig.title}`}
                </Button>
              </div>
            </form>
          )}

          {activeTab === 'register' && (
            <form onSubmit={handleRegisterOrActivate} className="space-y-3">
              {selectedPortal === 'attendant' ? (
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">Owner Invitation Code</label>
                  <div className="relative">
                    <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={inviteCode}
                      onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
                      placeholder="e.g. FSI-A1B2C3D4"
                      className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-xs font-mono uppercase text-slate-900 focus:outline-blue-600"
                      required
                    />
                  </div>
                </div>
              ) : (
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">Full Name</label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Your full name"
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-xs text-slate-900 focus:outline-blue-600"
                    required
                  />
                </div>
              )}

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">Email</label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-xs text-slate-900 focus:outline-blue-600"
                    required={selectedPortal !== 'attendant'}
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">Username</label>
                  <input
                    type="text"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="username"
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-xs text-slate-900 focus:outline-blue-600"
                  />
                </div>
              </div>

              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">Phone (optional)</label>
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+91 98765 43210"
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-xs text-slate-900 font-mono focus:outline-blue-600"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">Password (min 8 chars)</label>
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Create password"
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-xs text-slate-900 focus:outline-blue-600"
                  minLength={8}
                  required
                />
              </div>

              <Button size="md" fullWidth type="submit" disabled={loading}>
                {loading
                  ? 'Please wait...'
                  : selectedPortal === 'attendant'
                  ? 'Activate Attendant Account'
                  : `Create ${selectedPortal === 'owner' ? 'Owner' : 'Customer'} Account`}
              </Button>
            </form>
          )}

          {activeTab === 'reset' && (
            <div className="space-y-3.5">
              {resetStep === 'request' ? (
                <form onSubmit={handleRequestReset} className="space-y-3">
                  <div>
                    <label className="text-xs font-bold text-slate-700 block mb-1">Email or Username</label>
                    <input
                      type="text"
                      value={identifier}
                      onChange={(e) => setIdentifier(e.target.value)}
                      placeholder="Enter registered email or username"
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-xs text-slate-900 focus:outline-blue-600"
                      required
                    />
                  </div>
                  <Button size="md" fullWidth type="submit" disabled={loading}>
                    {loading ? 'Generating...' : 'Request Password Reset'}
                  </Button>
                </form>
              ) : (
                <form onSubmit={handleConfirmReset} className="space-y-3">
                  {devResetHint && (
                    <div className="p-2 bg-amber-50 border border-amber-200 rounded-lg text-[11px] text-amber-900 flex items-center justify-between gap-2">
                      <span className="truncate">Dev Token: <strong className="font-mono">{devResetHint}</strong></span>
                      <button
                        type="button"
                        onClick={() => setResetToken(devResetHint)}
                        className="px-2 py-0.5 bg-amber-600 text-white rounded font-bold text-[10px] shrink-0 cursor-pointer"
                      >
                        Fill
                      </button>
                    </div>
                  )}
                  <div>
                    <label className="text-xs font-bold text-slate-700 block mb-1">Reset Token</label>
                    <input
                      type="text"
                      value={resetToken}
                      onChange={(e) => setResetToken(e.target.value)}
                      placeholder="Paste reset token"
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-xs font-mono text-slate-900 focus:outline-blue-600"
                      required
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-slate-700 block mb-1">New Password (min 8 chars)</label>
                    <input
                      type="password"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="Enter new password"
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-xs text-slate-900 focus:outline-blue-600"
                      minLength={8}
                      required
                    />
                  </div>
                  <Button size="md" fullWidth type="submit" disabled={loading}>
                    {loading ? 'Resetting...' : 'Update Password'}
                  </Button>
                </form>
              )}
              <button
                type="button"
                onClick={() => setActiveTab('signin')}
                className="w-full text-center text-xs font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
              >
                Back to Sign In
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
