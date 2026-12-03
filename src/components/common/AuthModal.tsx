// src/components/common/AuthModal.tsx — 3-Portal Phone OTP Login & Role Selector
import React from 'react';
import {
  X,
  User,
  Fuel,
  Building2,
  Lock,
  Mail,
  LogOut,
  Smartphone,
  CheckCircle2,
  RotateCw,
  AlertCircle,
} from 'lucide-react';
import { UserRole } from '../../types';
import { api } from '../../services/api';
import { useTranslation } from '../../services/i18n';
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
  borderColor: string;
  lightBg: string;
}

const PORTALS: PortalConfig[] = [
  {
    id: 'customer',
    title: 'Customer Login',
    badge: 'Motorist / Driver',
    tagline: 'Book express slots, pay via UPI, get live QR passes & skip queues.',
    icon: <User className="w-4 h-4" />,
    activeColor: 'text-blue-700 bg-blue-50 border-blue-200',
    borderColor: 'border-blue-500',
    lightBg: 'bg-blue-50/50',
  },
  {
    id: 'attendant',
    title: 'Attendant Login',
    badge: 'Forecourt Operator',
    tagline: 'Scan customer QR passes and log dispenser delivery (owner invitation required).',
    icon: <Fuel className="w-4 h-4" />,
    activeColor: 'text-emerald-700 bg-emerald-50 border-emerald-200',
    borderColor: 'border-emerald-500',
    lightBg: 'bg-emerald-50/50',
  },
  {
    id: 'owner',
    title: 'Pump Owner Login',
    badge: 'Station Manager',
    tagline: 'Apply to list your station, manage express bays, fuel prices & staff rosters.',
    icon: <Building2 className="w-4 h-4" />,
    activeColor: 'text-amber-700 bg-amber-50 border-amber-200',
    borderColor: 'border-amber-500',
    lightBg: 'bg-amber-50/50',
  },
];

export const AuthModal: React.FC<AuthModalProps> = ({
  isOpen,
  onClose,
  currentRole,
  onRoleSelect,
  onAuthSuccess,
}) => {
  const { t } = useTranslation();
  const [selectedPortal, setSelectedPortal] = React.useState<PortalType>(
    currentRole === 'attendant' ? 'attendant' : currentRole === 'owner' ? 'owner' : 'customer'
  );

  const [activeTab, setActiveTab] = React.useState<'otp' | 'signin'>('otp');
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [currentUser, setCurrentUser] = React.useState<any>(() => api.getStoredUser());

  // Mobile OTP state
  const currentConfig = PORTALS.find((p) => p.id === selectedPortal) || PORTALS[0];
  const [mobilePhone, setMobilePhone] = React.useState('');
  const [otpStep, setOtpStep] = React.useState<'phone' | 'code'>('phone');
  const [enteredOtp, setEnteredOtp] = React.useState('');
  const [userName, setUserName] = React.useState('');
  const [devOtpHint, setDevOtpHint] = React.useState<string | null>(null);
  const [resendTimer, setResendTimer] = React.useState(30);

  // Reset form values when portal switches
  const handleSelectPortal = (portal: PortalType) => {
    setSelectedPortal(portal);
    setOtpStep('phone');
    setEnteredOtp('');
    setDevOtpHint(null);
    setError(null);
  };

  // Email/Password form states
  const [email, setEmail] = React.useState('');
  const [password, setPassword] = React.useState('');

  // Countdown timer for OTP resend
  React.useEffect(() => {
    let interval: any = null;
    if (otpStep === 'code' && resendTimer > 0) {
      interval = setInterval(() => {
        setResendTimer((prev) => prev - 1);
      }, 1000);
    }
    return () => clearInterval(interval);
  }, [otpStep, resendTimer]);

  if (!isOpen) return null;

  // ─── Mobile OTP Handlers ─────────────────────────────────────
  const handleSendOtp = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const clean = mobilePhone.trim().replace(/\s/g, '');
    if (clean.length < 10) {
      setError(t('enterMobile', 'Please enter a valid 10-digit mobile number'));
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await api.sendOtp(clean);
      setDevOtpHint(res.smsConfigured === false && res.demoOtp ? res.demoOtp : null);
      setOtpStep('code');
      setResendTimer(30);
    } catch (err: any) {
      setError(err.message || 'Failed to send OTP code');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!enteredOtp || enteredOtp.trim().length < 6) {
      setError('Please enter the 6-digit verification code');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await api.verifyOtp(mobilePhone, enteredOtp, userName || undefined, selectedPortal);
      setCurrentUser(res.user);
      onRoleSelect((res.user?.role as UserRole) || selectedPortal);
      if (onAuthSuccess) onAuthSuccess(res.user);
      onClose();
    } catch (err: any) {
      setError(err.message || 'Invalid or expired verification code');
    } finally {
      setLoading(false);
    }
  };

  // ─── Email Sign In ──────────────────────────────────────────
  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await api.login({ email, password });
      setCurrentUser(res.user);
      if (res.user?.role) onRoleSelect(res.user.role as UserRole);
      if (onAuthSuccess) onAuthSuccess(res.user);
      onClose();
    } catch (err: any) {
      setError(err.message || 'Invalid email or password');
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
        {/* Header */}
        <div className="p-4 sm:p-5 border-b border-slate-100 flex items-center justify-between bg-slate-50/70">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-blue-600 text-white flex items-center justify-center font-bold shadow-xs">
              <Smartphone className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">FuelSlot Access Portal</h3>
              <p className="text-[11px] text-slate-500">{t('anyDeviceLogin', 'Select your portal and sign in via instant OTP')}</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Active Session Pill */}
        {currentUser && (
          <div className="bg-blue-50/80 px-4 py-2 border-b border-blue-100 flex items-center justify-between text-xs">
            <div className="flex items-center gap-2 truncate mr-2">
              <div className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse shrink-0" />
              <span className="text-slate-600 truncate">{t('activeUser', 'Active User')}:</span>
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
              <span>{t('signOut', 'Sign Out')}</span>
            </button>
          </div>
        )}

        {/* 3 Portal Selection Segmented Control */}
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

        {/* Tab Switcher */}
        <div className="grid grid-cols-2 border-b border-slate-200 bg-white text-xs font-bold text-center">
          <button
            onClick={() => { setActiveTab('otp'); setError(null); }}
            className={`py-2.5 transition-colors cursor-pointer flex items-center justify-center gap-1.5 ${
              activeTab === 'otp'
                ? 'border-b-2 border-blue-600 text-blue-700 bg-blue-50/20'
                : 'text-slate-500 hover:text-slate-900'
            }`}
          >
            <Smartphone className="w-3.5 h-3.5 text-blue-600" />
            <span>Mobile OTP</span>
          </button>
          <button
            onClick={() => { setActiveTab('signin'); setError(null); }}
            className={`py-2.5 transition-colors cursor-pointer ${
              activeTab === 'signin'
                ? 'border-b-2 border-blue-600 text-blue-700 bg-blue-50/20'
                : 'text-slate-500 hover:text-slate-900'
            }`}
          >
            Password
          </button>
        </div>

        {/* Body Area */}
        <div className="p-5 sm:p-6 overflow-y-auto space-y-4">
          {/* Selected Portal Banner */}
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
            <div className="p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded-xl flex items-start gap-2 animate-in fade-in">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
              <div className="flex-1">
                <p className="font-semibold">{error}</p>
                {selectedPortal === 'attendant' && error.toLowerCase().includes('not registered') && (
                  <p className="text-[11px] text-red-600 mt-1">
                    Ask your petrol station owner to add your phone number to their approved station staff roster.
                  </p>
                )}
              </div>
            </div>
          )}

          {/* ─── TAB 1: MOBILE OTP (PRIMARY) ────────────────────── */}
          {activeTab === 'otp' && (
            <div className="space-y-4">
              {otpStep === 'phone' ? (
                <form onSubmit={handleSendOtp} className="space-y-4">
                  <div>
                    <label className="text-xs font-bold text-slate-800 block mb-1">
                      {t('enterMobile', 'Enter Mobile Number')}
                    </label>
                    <div className="flex items-center rounded-xl border border-slate-300 bg-white focus-within:border-blue-600 focus-within:ring-2 focus-within:ring-blue-100 transition-all overflow-hidden">
                      <div className="px-3 py-2.5 bg-slate-50 border-r border-slate-200 text-xs font-bold text-slate-700 flex items-center gap-1.5 shrink-0">
                        <span>🇮🇳</span>
                        <span>+91</span>
                      </div>
                      <input
                        type="tel"
                        maxLength={10}
                        value={mobilePhone}
                        onChange={(e) => setMobilePhone(e.target.value.replace(/\D/g, ''))}
                        placeholder="Enter 10-digit mobile number"
                        className="w-full px-3 py-2.5 text-sm font-semibold text-slate-900 focus:outline-none tracking-wider font-mono-nums"
                        required
                        autoFocus
                      />
                    </div>
                    <p className="text-[11px] text-slate-500 mt-1.5">
                      {t('mobileDesc', 'We will send a 6-digit verification code to your phone.')}
                    </p>
                  </div>

                  <Button size="lg" fullWidth type="submit" disabled={loading || mobilePhone.length !== 10}>
                    {loading ? 'Sending Code...' : t('sendOtp', 'Send Verification Code')}
                  </Button>
                </form>
              ) : (
                <form onSubmit={handleVerifyOtp} className="space-y-4">
                  {/* Sent Phone Banner */}
                  <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                      <span className="text-emerald-900 font-medium">
                        Code sent for {currentConfig.title}: <span className="font-bold font-mono">+91 {mobilePhone}</span>
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => { setOtpStep('phone'); setEnteredOtp(''); }}
                      className="text-blue-700 font-bold hover:underline text-[11px] cursor-pointer shrink-0 ml-2"
                    >
                      Change
                    </button>
                  </div>

                  {/* Dev Code Callout ONLY when non-production local mode omits SMS gateway */}
                  {devOtpHint && (
                    <div className="p-2.5 bg-amber-50 border border-amber-200 rounded-xl flex items-center justify-between text-xs">
                      <span className="text-amber-900 font-medium">
                        Local Dev OTP (SMS gateway not configured): <span className="font-mono font-extrabold text-amber-950 text-sm tracking-wider">{devOtpHint}</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => setEnteredOtp(devOtpHint)}
                        className="px-2 py-0.5 bg-amber-600 hover:bg-amber-700 text-white rounded text-[10px] font-bold cursor-pointer"
                      >
                        Auto-Fill
                      </button>
                    </div>
                  )}

                  {/* OTP Input */}
                  <div>
                    <label className="text-xs font-bold text-slate-800 block mb-1">
                      {t('enterOtp', 'Enter 6-Digit OTP')}
                    </label>
                    <input
                      type="text"
                      maxLength={6}
                      value={enteredOtp}
                      onChange={(e) => setEnteredOtp(e.target.value.replace(/\D/g, ''))}
                      placeholder="• • • • • •"
                      className="w-full text-center tracking-[0.6em] text-xl font-bold py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-slate-900 focus:outline-blue-600 focus:bg-white transition-all font-mono"
                      autoFocus
                      required
                    />
                  </div>

                  {/* Name field (for registering profile details) */}
                  <div>
                    <label className="text-xs font-bold text-slate-800 block mb-1">
                      Full Name
                    </label>
                    <div className="relative">
                      <User className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={userName}
                        onChange={(e) => setUserName(e.target.value)}
                        placeholder="Your full name"
                        className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs text-slate-900 focus:outline-blue-600 font-medium"
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-between text-xs text-slate-500 pt-1">
                    {resendTimer > 0 ? (
                      <span>Resend in <span className="font-bold text-slate-800">{resendTimer}s</span></span>
                    ) : (
                      <button
                        type="button"
                        onClick={handleSendOtp}
                        className="text-blue-700 font-bold hover:underline flex items-center gap-1 cursor-pointer"
                      >
                        <RotateCw className="w-3 h-3" />
                        <span>{t('resendOtp', 'Resend Code')}</span>
                      </button>
                    )}
                  </div>

                  <Button size="lg" fullWidth type="submit" disabled={loading}>
                    {loading ? 'Verifying...' : `Verify & Access ${currentConfig.title.replace(' Login', '')}`}
                  </Button>
                </form>
              )}
            </div>
          )}

          {/* ─── PASSWORD LOGIN ─────────────────────────────────── */}
          {activeTab === 'signin' && (
            <form onSubmit={handleSignIn} className="space-y-3.5">
              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">Email Address</label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@company.com"
                    className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-xs text-slate-900 focus:outline-blue-600 font-medium"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">Password</label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-xs text-slate-900 focus:outline-blue-600"
                    required
                  />
                </div>
              </div>

              <div className="pt-2">
                <Button size="md" fullWidth type="submit" disabled={loading}>
                  {loading ? 'Authenticating...' : `Sign In to ${currentConfig.title}`}
                </Button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
