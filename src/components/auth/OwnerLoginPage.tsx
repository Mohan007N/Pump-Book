// src/components/auth/OwnerLoginPage.tsx — Dedicated Petrol Pump Station Owner Login Page
import React from 'react';
import {
  Building2,
  CheckCircle2,
  AlertCircle,
  TrendingUp,
  Users,
  Coins,
  ArrowLeft,
  PlusCircle,
  ChevronRight,
  ShieldCheck,
} from 'lucide-react';
import { api } from '../../services/api';
import { Button } from '../common/Button';

interface OwnerLoginPageProps {
  onNavigate: (route: string) => void;
  onLoginSuccess: (user: any) => void;
  onRegisterPump: () => void;
}

export const OwnerLoginPage: React.FC<OwnerLoginPageProps> = ({
  onNavigate,
  onLoginSuccess,
  onRegisterPump,
}) => {
  const [mobilePhone, setMobilePhone] = React.useState('');
  const [otpStep, setOtpStep] = React.useState<'phone' | 'code'>('phone');
  const [enteredOtp, setEnteredOtp] = React.useState('');
  const [userName] = React.useState('Suresh Kumar');
  const [resendTimer, setResendTimer] = React.useState(30);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    let interval: any = null;
    if (otpStep === 'code' && resendTimer > 0) {
      interval = setInterval(() => {
        setResendTimer((prev) => prev - 1);
      }, 1000);
    }
    return () => clearInterval(interval);
  }, [otpStep, resendTimer]);

  const handleSendOtp = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const clean = mobilePhone.trim().replace(/\D/g, '');
    if (clean.length < 10) {
      setError('Please enter a valid 10-digit mobile phone number');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      await api.sendOtp(clean);
      setOtpStep('code');
      setResendTimer(30);
    } catch (err: any) {
      setError(err.message || 'Unable to send OTP. Please check connection.');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const cleanOtp = enteredOtp.trim().replace(/\D/g, '');
    if (!cleanOtp || cleanOtp.length < 4) {
      setError('Please enter the 6-digit OTP code sent to your phone');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await api.verifyOtp(mobilePhone, cleanOtp, userName, 'owner');
      onLoginSuccess(res.user);
      onNavigate('/owner');
    } catch (err: any) {
      setError(err.message || 'Invalid or expired OTP code. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const fillQuickTest = () => {
    setMobilePhone('9900011223');
    setError(null);
  };

  return (
    <div className="min-h-screen bg-slate-900 text-slate-100 flex flex-col justify-between selection:bg-amber-500 selection:text-slate-900">
      {/* Top Header */}
      <header className="border-b border-slate-800 bg-slate-950/80 backdrop-blur-md px-4 sm:px-6 py-4">
        <div className="max-w-6xl mx-auto flex items-center justify-between">
          <button
            onClick={() => onNavigate('/')}
            className="flex items-center gap-3 text-left cursor-pointer group"
          >
            <div className="w-10 h-10 rounded-xl bg-amber-500 group-hover:bg-amber-400 flex items-center justify-center text-slate-950 shadow-md shadow-amber-500/20 transition-all font-bold">
              <Building2 className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-extrabold text-lg text-white tracking-tight">FuelSlot</span>
                <span className="text-[10px] font-bold uppercase tracking-wider bg-amber-400/20 text-amber-300 px-2 py-0.5 rounded border border-amber-400/30">
                  Station Owner
                </span>
              </div>
              <p className="text-[11px] text-slate-400 hidden sm:block">Petrol Pump Dealer Operations Console</p>
            </div>
          </button>

          <div className="flex items-center gap-3 text-xs">
            <button
              onClick={() => onNavigate('/')}
              className="text-slate-400 hover:text-white transition-colors cursor-pointer flex items-center gap-1.5 font-medium px-3 py-1.5 rounded-lg hover:bg-slate-800/60"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Home</span>
            </button>
            <button
              onClick={() => onNavigate('/login')}
              className="text-slate-400 hover:text-white transition-colors cursor-pointer font-medium px-3 py-1.5 rounded-lg hover:bg-slate-800/60"
            >
              All Portals
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 flex items-center justify-center p-4 sm:p-6 lg:p-12">
        <div className="max-w-4xl w-full grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
          {/* Left Column: Owner Value Highlights */}
          <div className="lg:col-span-6 space-y-5 hidden sm:block">
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-amber-400/10 border border-amber-400/30 text-xs font-semibold text-amber-300">
              <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse" />
              <span>Authorized Petrol Pump Dealers & Managers</span>
            </div>

            <h1 className="text-3xl sm:text-4xl font-extrabold text-white tracking-tight leading-tight">
              Grow forecourt revenue. <br />
              <span className="text-amber-400">Eliminate pump congestion.</span>
            </h1>

            <p className="text-sm text-slate-400 leading-relaxed">
              Login with your dealer-registered phone number to configure bay slots, manage forecourt staff rosters, and audit T+1 daily settlement reconciliations.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
              <div className="p-3.5 rounded-xl bg-slate-800/60 border border-slate-700/80 flex items-start gap-3">
                <TrendingUp className="w-4 h-4 text-emerald-400 mt-0.5 shrink-0" />
                <div>
                  <div className="text-xs font-bold text-white">+38% Throughput</div>
                  <div className="text-[11px] text-slate-400 mt-0.5">Optimized slot capacity across 10m–30m windows</div>
                </div>
              </div>
              <div className="p-3.5 rounded-xl bg-slate-800/60 border border-slate-700/80 flex items-start gap-3">
                <Coins className="w-4 h-4 text-amber-400 mt-0.5 shrink-0" />
                <div>
                  <div className="text-xs font-bold text-white">T+1 Direct Payouts</div>
                  <div className="text-[11px] text-slate-400 mt-0.5">Automated UPI bank settlement reconciliation</div>
                </div>
              </div>
            </div>

            <div className="text-xs text-slate-400 flex items-center gap-2 pt-1">
              <ShieldCheck className="w-4 h-4 text-amber-400 shrink-0" />
              <span>Role-gated forecourt staff management and bay emergency maintenance locks</span>
            </div>
          </div>

          {/* Right Column: Owner Login Card */}
          <div className="lg:col-span-6">
            <div className="bg-white rounded-3xl border border-slate-200 p-6 sm:p-8 text-slate-900 shadow-2xl relative overflow-hidden">
              <div className="flex items-center justify-between pb-5 border-b border-slate-100">
                <div>
                  <span className="text-[11px] font-extrabold uppercase tracking-wider text-amber-600 block">
                    Dealer Console
                  </span>
                  <h2 className="text-xl font-bold text-slate-900">
                    {otpStep === 'phone' ? 'Station Owner Login' : 'Enter Verification Code'}
                  </h2>
                </div>
                <div className="w-10 h-10 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center font-bold">
                  <Building2 className="w-5 h-5" />
                </div>
              </div>

              {error && (
                <div className="mt-4 p-3.5 bg-red-50 border border-red-200 text-red-700 text-xs rounded-xl flex items-start gap-2.5 animate-in fade-in">
                  <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              {otpStep === 'phone' ? (
                <form onSubmit={handleSendOtp} className="mt-6 space-y-5">
                  <div>
                    <label className="text-xs font-bold text-slate-800 block mb-2">
                      Registered Owner Mobile Number
                    </label>
                    <div className="flex items-center rounded-xl border border-slate-300 bg-white focus-within:border-amber-500 focus-within:ring-2 focus-within:ring-amber-100 transition-all overflow-hidden shadow-2xs">
                      <div className="px-3.5 py-3 bg-slate-50 border-r border-slate-200 text-xs font-bold text-slate-700 flex items-center gap-1.5 shrink-0">
                        <span>🇮🇳</span>
                        <span>+91</span>
                      </div>
                      <input
                        type="tel"
                        maxLength={10}
                        value={mobilePhone}
                        onChange={(e) => setMobilePhone(e.target.value.replace(/\D/g, ''))}
                        placeholder="Enter 10-digit mobile number"
                        className="w-full px-3.5 py-3 text-sm font-semibold text-slate-900 focus:outline-none tracking-wider font-mono-nums placeholder:text-slate-400 placeholder:font-normal placeholder:tracking-normal"
                        required
                        autoFocus
                      />
                    </div>
                    <p className="text-[11px] text-slate-500 mt-2">
                      Enter the phone number linked to your petrol station dealership.
                    </p>
                  </div>

                  <Button
                    size="lg"
                    fullWidth
                    type="submit"
                    disabled={loading}
                    className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold"
                  >
                    {loading ? 'Sending OTP Code...' : 'Send OTP Code'}
                  </Button>

                  {/* Subtle test helper */}
                  <div className="pt-2 text-center">
                    <button
                      type="button"
                      onClick={fillQuickTest}
                      className="text-[11px] text-slate-400 hover:text-amber-600 transition-colors cursor-pointer"
                    >
                      Quick test? Click to fill: <span className="font-mono font-semibold text-slate-500">99000 11223</span>
                    </button>
                  </div>

                  <div className="relative py-2">
                    <div className="absolute inset-0 flex items-center">
                      <div className="w-full border-t border-slate-200" />
                    </div>
                    <div className="relative flex justify-center text-xs uppercase">
                      <span className="bg-white px-2 text-slate-400 font-bold text-[10px]">New Petrol Station?</span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={onRegisterPump}
                    className="w-full py-2.5 px-4 rounded-xl border border-dashed border-amber-300 hover:border-amber-500 bg-amber-50/60 hover:bg-amber-50 text-xs font-bold text-amber-900 transition-all cursor-pointer flex items-center justify-center gap-2"
                  >
                    <PlusCircle className="w-4 h-4 text-amber-600" />
                    <span>Register a New Petrol Pump Station</span>
                  </button>
                </form>
              ) : (
                <form onSubmit={handleVerifyOtp} className="mt-6 space-y-5">
                  {/* Sent Phone Banner */}
                  <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 text-amber-600 shrink-0" />
                      <span className="text-amber-950 font-medium">
                        OTP sent to: <span className="font-bold font-mono">+91 {mobilePhone}</span>
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => { setOtpStep('phone'); setEnteredOtp(''); }}
                      className="text-amber-700 font-bold hover:underline text-[11px] cursor-pointer"
                    >
                      Change
                    </button>
                  </div>

                  {/* OTP Input */}
                  <div>
                    <label className="text-xs font-bold text-slate-800 block mb-2">
                      Enter 6-Digit OTP Code
                    </label>
                    <input
                      type="text"
                      maxLength={6}
                      value={enteredOtp}
                      onChange={(e) => setEnteredOtp(e.target.value.replace(/\D/g, ''))}
                      placeholder="123456"
                      className="w-full text-center tracking-[0.5em] text-2xl font-bold py-3 bg-slate-50 border border-slate-300 rounded-xl text-slate-900 focus:outline-amber-500 transition-all font-mono"
                      autoFocus
                      required
                    />
                    <p className="text-[11px] text-slate-500 mt-1.5 text-center">
                      (Development test code: <span className="font-mono font-bold text-slate-700">123456</span>)
                    </p>
                  </div>

                  <div className="flex items-center justify-between text-xs text-slate-500">
                    {resendTimer > 0 ? (
                      <span>Resend code in <span className="font-bold text-slate-800">{resendTimer}s</span></span>
                    ) : (
                      <button
                        type="button"
                        onClick={handleSendOtp}
                        className="text-amber-700 font-bold hover:underline cursor-pointer"
                      >
                        Resend OTP Code
                      </button>
                    )}
                  </div>

                  <Button
                    size="lg"
                    fullWidth
                    type="submit"
                    disabled={loading}
                    className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold"
                  >
                    {loading ? 'Verifying...' : 'Verify & Open Console'}
                  </Button>
                </form>
              )}

              {/* Stakeholder switch links */}
              <div className="mt-6 pt-5 border-t border-slate-100 space-y-2 text-xs">
                <button
                  type="button"
                  onClick={() => onNavigate('/login/customer')}
                  className="w-full py-2 px-3 rounded-xl bg-slate-50 hover:bg-slate-100 text-slate-600 hover:text-slate-900 flex items-center justify-between transition-colors cursor-pointer text-[11px] font-medium"
                >
                  <span>Customer / Motorist Booking</span>
                  <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('/login/attendant')}
                  className="w-full py-2 px-3 rounded-xl bg-slate-50 hover:bg-slate-100 text-slate-600 hover:text-slate-900 flex items-center justify-between transition-colors cursor-pointer text-[11px] font-medium"
                >
                  <span>Forecourt Attendant Terminal</span>
                  <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
                </button>
              </div>
            </div>
          </div>
        </div>
      </main>

      {/* Footer */}
      <footer className="border-t border-slate-800 py-4 px-6 text-center text-xs text-slate-500">
        <p>FuelSlot Station Management Platform · Partner Oil Marketing Companies Integration</p>
      </footer>
    </div>
  );
};
