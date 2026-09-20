// src/components/common/AuthModal.tsx — Mobile Number + OTP + Name Anytime Login & Persona Switcher
import React from 'react';
import {
  X,
  User,
  Fuel,
  Building2,
  Shield,
  ArrowRight,
  Lock,
  Mail,
  LogOut,
  Sparkles,
  Smartphone,
  CheckCircle2,
  RotateCw,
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

export const AuthModal: React.FC<AuthModalProps> = ({
  isOpen,
  onClose,
  currentRole: _currentRole,
  onRoleSelect,
  onAuthSuccess,
}) => {
  const { t } = useTranslation();
  const [activeTab, setActiveTab] = React.useState<'otp' | 'demo' | 'signin' | 'signup'>('otp');
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [currentUser, setCurrentUser] = React.useState<any>(() => api.getStoredUser());

  // Mobile OTP state
  const [mobilePhone, setMobilePhone] = React.useState('9876543210');
  const [otpStep, setOtpStep] = React.useState<'phone' | 'code'>('phone');
  const [enteredOtp, setEnteredOtp] = React.useState('');
  const [userName, setUserName] = React.useState('Mohan K.');
  const [demoOtpHint, setDemoOtpHint] = React.useState('123456');
  const [resendTimer, setResendTimer] = React.useState(30);

  // Email/Password form states
  const [email, setEmail] = React.useState('');
  const [password, setPassword] = React.useState('');

  // Countdown timer for OTP resend
  React.useEffect(() => {
    let interval: any = null;
    if (otpStep === 'code' && resendTimer > 0) {
      interval = setInterval(() => {
        setResendTimer(prev => prev - 1);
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
      setDemoOtpHint(res.demoOtp || '123456');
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
    if (!enteredOtp || enteredOtp.trim().length < 4) {
      setError('Please enter the verification code');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await api.verifyOtp(mobilePhone, enteredOtp, userName);
      setCurrentUser(res.user);
      onRoleSelect((res.user?.role as UserRole) || 'customer');
      if (onAuthSuccess) onAuthSuccess(res.user);
      onClose();
    } catch (err: any) {
      setError(err.message || 'Invalid or expired verification code');
    } finally {
      setLoading(false);
    }
  };

  // ─── Persona Quick Switch ────────────────────────────────────
  const handleDemoLogin = async (role: UserRole) => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.demoLogin(role);
      setCurrentUser(res.user);
      onRoleSelect(role);
      if (onAuthSuccess) onAuthSuccess(res.user);
      onClose();
    } catch {
      const fallbackUser = {
        name: role === 'customer' ? 'Mohan K.' : role === 'attendant' ? 'Ramesh Babu' : role === 'owner' ? 'Suresh Kumar' : 'FuelSlot Admin',
        role,
        email: `${role}@fuelslot.in`,
      };
      localStorage.setItem('fuelslot_user', JSON.stringify(fallbackUser));
      setCurrentUser(fallbackUser);
      onRoleSelect(role);
      onClose();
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

  const handleLogout = () => {
    api.logout();
    setCurrentUser(null);
    onRoleSelect('customer');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/65 backdrop-blur-sm animate-in fade-in duration-150">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-md w-full overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="p-4 sm:p-5 border-b border-slate-100 flex items-center justify-between bg-slate-50/70">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-blue-600 text-white flex items-center justify-center font-bold shadow-xs">
              <Smartphone className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">FuelSlot Fast Access</h3>
              <p className="text-[11px] text-slate-500">{t('anyDeviceLogin', 'Log in anytime from any device')}</p>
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

        {/* Tab Switcher */}
        <div className="grid grid-cols-3 border-b border-slate-200 bg-slate-50/50 text-xs font-bold text-center">
          <button
            onClick={() => { setActiveTab('otp'); setError(null); }}
            className={`py-3 transition-colors cursor-pointer flex items-center justify-center gap-1.5 ${
              activeTab === 'otp'
                ? 'border-b-2 border-blue-600 text-blue-700 bg-white shadow-2xs'
                : 'text-slate-500 hover:text-slate-900'
            }`}
          >
            <Smartphone className="w-3.5 h-3.5 text-blue-600" />
            <span>{t('mobileLogin', 'Mobile OTP')}</span>
          </button>
          <button
            onClick={() => { setActiveTab('demo'); setError(null); }}
            className={`py-3 transition-colors cursor-pointer flex items-center justify-center gap-1.5 ${
              activeTab === 'demo'
                ? 'border-b-2 border-blue-600 text-blue-700 bg-white shadow-2xs'
                : 'text-slate-500 hover:text-slate-900'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5 text-amber-500" />
            <span>Demo Roles</span>
          </button>
          <button
            onClick={() => { setActiveTab('signin'); setError(null); }}
            className={`py-3 transition-colors cursor-pointer ${
              activeTab === 'signin'
                ? 'border-b-2 border-blue-600 text-blue-700 bg-white shadow-2xs'
                : 'text-slate-500 hover:text-slate-900'
            }`}
          >
            Password
          </button>
        </div>

        {/* Body Area */}
        <div className="p-5 sm:p-6 overflow-y-auto space-y-4">
          {error && (
            <div className="p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded-xl flex items-center gap-2">
              <X className="w-4 h-4 shrink-0" />
              <span>{error}</span>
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
                        placeholder={t('mobilePlaceholder', '98765 43210')}
                        className="w-full px-3 py-2.5 text-sm font-semibold text-slate-900 focus:outline-none tracking-wider"
                        required
                        autoFocus
                      />
                    </div>
                    <p className="text-[11px] text-slate-500 mt-1.5">
                      {t('mobileDesc', 'We will send a 6-digit verification code to your phone.')}
                    </p>
                  </div>

                  {/* Quick Demo Pre-Fill helper */}
                  <div className="p-3 bg-blue-50/60 rounded-xl border border-blue-100 flex items-center justify-between gap-2">
                    <div className="text-[11px] text-blue-900 font-medium">
                      ⚡ Demo Number: <span className="font-bold font-mono">98765 43210</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setMobilePhone('9876543210')}
                      className="px-2 py-1 bg-blue-600 hover:bg-blue-700 text-white rounded text-[10px] font-bold cursor-pointer"
                    >
                      Fill
                    </button>
                  </div>

                  <Button size="lg" fullWidth type="submit" disabled={loading}>
                    {loading ? 'Sending OTP...' : t('sendOtp', 'Send Verification Code')}
                  </Button>
                </form>
              ) : (
                <form onSubmit={handleVerifyOtp} className="space-y-4">
                  {/* Sent Phone Banner */}
                  <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                      <span className="text-emerald-900 font-medium">Code sent to: <span className="font-bold">+91 {mobilePhone}</span></span>
                    </div>
                    <button
                      type="button"
                      onClick={() => { setOtpStep('phone'); setEnteredOtp(''); }}
                      className="text-blue-700 font-bold hover:underline text-[11px] cursor-pointer"
                    >
                      Change
                    </button>
                  </div>

                  {/* Live Demo Code Callout */}
                  <div className="p-2.5 bg-amber-50 border border-amber-200 rounded-xl flex items-center justify-between text-xs">
                    <span className="text-amber-900 font-medium">
                      🔑 {t('demoHelper', 'Demo Verification Code')}: <span className="font-mono font-extrabold text-amber-950 text-sm tracking-wider">{demoOtpHint}</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => setEnteredOtp(demoOtpHint)}
                      className="px-2 py-0.5 bg-amber-600 hover:bg-amber-700 text-white rounded text-[10px] font-bold cursor-pointer"
                    >
                      {t('instantFill', 'Auto-Fill')}
                    </button>
                  </div>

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

                  {/* Name field (for new or existing motorists) */}
                  <div>
                    <label className="text-xs font-bold text-slate-800 block mb-1">
                      {t('fullName', 'Your Full Name (for fuel receipts)')}
                    </label>
                    <div className="relative">
                      <User className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={userName}
                        onChange={(e) => setUserName(e.target.value)}
                        placeholder={t('fullNamePlaceholder', 'e.g. Arun Prakash')}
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
                    {loading ? 'Verifying...' : t('verifyOtp', 'Verify & Start Fueling')}
                  </Button>
                </form>
              )}
            </div>
          )}

          {/* ─── TAB 2: DEMO PERSONAS ──────────────────────────── */}
          {activeTab === 'demo' && (
            <div className="space-y-3">
              <p className="text-xs text-slate-500">
                Instantly switch roles to test end-to-end booking, attendant meter scanner, station management, and platform analytics:
              </p>

              <div className="space-y-2">
                {[
                  {
                    role: 'customer' as UserRole,
                    title: 'Mohan K. (Motorist / Driver)',
                    desc: 'Express slot booking, live QR boarding pass, wallet',
                    icon: <User className="w-4 h-4" />,
                    color: 'text-blue-600 bg-blue-50 border-blue-200',
                  },
                  {
                    role: 'attendant' as UserRole,
                    title: 'Ramesh Babu (Station Attendant)',
                    desc: 'Camera scanner, queue lookup, dispenser meter input',
                    icon: <Fuel className="w-4 h-4" />,
                    color: 'text-amber-600 bg-amber-50 border-amber-200',
                  },
                  {
                    role: 'owner' as UserRole,
                    title: 'Suresh Kumar (Station Owner — HP)',
                    desc: 'Bay management, staff roster, daily T+1 settlements',
                    icon: <Building2 className="w-4 h-4" />,
                    color: 'text-emerald-600 bg-emerald-50 border-emerald-200',
                  },
                  {
                    role: 'admin' as UserRole,
                    title: 'FuelSlot Platform Admin',
                    desc: 'Station KYC verification, network GMV metrics, audit',
                    icon: <Shield className="w-4 h-4" />,
                    color: 'text-purple-600 bg-purple-50 border-purple-200',
                  },
                ].map(persona => (
                  <button
                    key={persona.role}
                    disabled={loading}
                    onClick={() => handleDemoLogin(persona.role)}
                    className="w-full p-3 rounded-xl border border-slate-200 bg-white hover:border-blue-300 hover:bg-blue-50/30 transition-all text-left flex items-center justify-between gap-3 group cursor-pointer shadow-2xs"
                  >
                    <div className="flex items-center gap-3">
                      <div className={`w-8 h-8 rounded-lg flex items-center justify-center font-bold border shrink-0 ${persona.color}`}>
                        {persona.icon}
                      </div>
                      <div>
                        <div className="text-xs font-bold text-slate-900 group-hover:text-blue-700 transition-colors">
                          {persona.title}
                        </div>
                        <div className="text-[11px] text-slate-500 line-clamp-1">{persona.desc}</div>
                      </div>
                    </div>
                    <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-blue-600 group-hover:translate-x-0.5 transition-all shrink-0" />
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* ─── TAB 3: PASSWORD LOGIN ─────────────────────────── */}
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
                    placeholder="customer@fuelslot.in"
                    className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-xs text-slate-900 focus:outline-blue-600"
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
                  {loading ? 'Authenticating...' : 'Sign In'}
                </Button>
              </div>

              <div className="text-center text-[11px] text-slate-500">
                Demo accounts password is <span className="font-mono font-bold text-slate-700">Demo@123</span>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
