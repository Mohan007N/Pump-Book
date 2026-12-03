// src/components/auth/AttendantLoginPage.tsx — Clean Forecourt Attendant Terminal Login Portal
import React from 'react';
import {
  QrCode,
  CheckCircle2,
  AlertCircle,
  Scan,
  Gauge,
  ArrowLeft,
  Smartphone,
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
  const [mobilePhone, setMobilePhone] = React.useState('');
  const [otpStep, setOtpStep] = React.useState<'phone' | 'code'>('phone');
  const [enteredOtp, setEnteredOtp] = React.useState('');
  const [resendTimer, setResendTimer] = React.useState(30);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [devOtpHint, setDevOtpHint] = React.useState<string | null>(null);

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
    if (clean.length !== 10) {
      setError('Please enter a valid 10-digit mobile number');
      return;
    }
    setLoading(true);
    setError(null);
    setDevOtpHint(null);
    try {
      const res = await api.sendOtp(clean);
      if (res.smsConfigured === false && res.demoOtp) {
        setDevOtpHint(res.demoOtp);
      }
      setOtpStep('code');
      setResendTimer(30);
    } catch (err: any) {
      setError(err.message || 'Unable to send OTP. Please check your mobile connection.');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const cleanOtp = enteredOtp.trim().replace(/\D/g, '');
    if (!cleanOtp || cleanOtp.length < 6) {
      setError('Please enter the complete 6-digit verification code');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await api.verifyOtp(mobilePhone, cleanOtp, undefined, 'attendant');
      onLoginSuccess(res.user);
      onNavigate('/attendant');
    } catch (err: any) {
      setError(
        err.message ||
        'Verification failed. Ensure your mobile number is registered on your station staff roster.'
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-900 text-slate-100 flex flex-col justify-between selection:bg-emerald-600 selection:text-white">
      {/* Top Header */}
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

      {/* Main Content Area */}
      <main className="flex-1 flex items-center justify-center p-4 sm:p-6 lg:p-10">
        <div className="max-w-4xl w-full grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
          {/* Left Column: Attendant Workflow Highlights */}
          <div className="lg:col-span-6 space-y-6 hidden lg:block">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-xs font-semibold text-emerald-400">
              <Scan className="w-3.5 h-3.5" />
              <span>Forecourt Staff Operating Terminal</span>
            </div>

            <h1 className="text-3xl sm:text-4xl font-extrabold text-white tracking-tight leading-tight">
              Instant QR Verification. <br />
              <span className="text-emerald-400">Zero Line Delays.</span>
            </h1>

            <p className="text-sm text-slate-400 leading-relaxed">
              Scan customer boarding passes, verify prepaid litres in real time, record nozzle meter readings, and manage queue flow at your assigned dispenser.
            </p>

            <div className="space-y-3 pt-2">
              <div className="p-4 rounded-2xl bg-slate-800/80 border border-slate-700/80 flex items-start gap-3.5">
                <div className="w-8 h-8 rounded-xl bg-emerald-500/10 text-emerald-400 flex items-center justify-center shrink-0 mt-0.5 border border-emerald-500/20">
                  <Scan className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-sm font-bold text-white">One-Time QR Pass Scanner</div>
                  <div className="text-xs text-slate-400 mt-0.5">Camera & barcode verification with automatic single-use lockout</div>
                </div>
              </div>

              <div className="p-4 rounded-2xl bg-slate-800/80 border border-slate-700/80 flex items-start gap-3.5">
                <div className="w-8 h-8 rounded-xl bg-teal-500/10 text-teal-400 flex items-center justify-center shrink-0 mt-0.5 border border-teal-500/20">
                  <Gauge className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-sm font-bold text-white">Dispenser Bay Meter Log</div>
                  <div className="text-xs text-slate-400 mt-0.5">Accurate dispensed litres log with automated customer refund ledger</div>
                </div>
              </div>

              <div className="p-4 rounded-2xl bg-slate-800/80 border border-slate-700/80 flex items-start gap-3.5">
                <div className="w-8 h-8 rounded-xl bg-indigo-500/10 text-indigo-400 flex items-center justify-center shrink-0 mt-0.5 border border-indigo-500/20">
                  <ShieldCheck className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-sm font-bold text-white">Station Personnel Security</div>
                  <div className="text-xs text-slate-400 mt-0.5">Authorized attendant access linked to your petrol pump roster</div>
                </div>
              </div>
            </div>
          </div>

          {/* Right Column: Clean Login Card */}
          <div className="lg:col-span-6">
            <div className="bg-slate-800/90 rounded-3xl border border-slate-700 p-6 sm:p-8 shadow-2xl relative overflow-hidden">
              <div className="flex items-center justify-between pb-5 border-b border-slate-700/80">
                <div>
                  <span className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-400 block">
                    Staff Terminal Access
                  </span>
                  <h2 className="text-2xl font-bold text-white mt-0.5">
                    {otpStep === 'phone' ? 'Attendant Sign In' : 'Verify Mobile OTP'}
                  </h2>
                </div>
                <div className="w-11 h-11 rounded-2xl bg-emerald-950 text-emerald-400 border border-emerald-500/30 flex items-center justify-center font-bold">
                  <Smartphone className="w-5 h-5" />
                </div>
              </div>

              {error && (
                <div className="mt-4 p-3.5 bg-red-950/60 border border-red-800/80 text-red-300 text-xs rounded-xl flex items-start gap-2.5 animate-in fade-in">
                  <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                  <span className="font-medium">{error}</span>
                </div>
              )}

              {otpStep === 'phone' ? (
                <form onSubmit={handleSendOtp} className="mt-6 space-y-5">
                  <div>
                    <label className="text-xs font-bold text-slate-200 block mb-1.5">
                      Registered Attendant Mobile Number
                    </label>
                    <div className="flex items-center rounded-2xl border border-slate-600 bg-slate-900 focus-within:border-emerald-500 focus-within:ring-2 focus-within:ring-emerald-500/20 transition-all overflow-hidden">
                      <div className="px-4 py-3 bg-slate-800 border-r border-slate-700 text-sm font-bold text-slate-300 flex items-center gap-1.5 shrink-0">
                        <span>🇮🇳</span>
                        <span>+91</span>
                      </div>
                      <input
                        type="tel"
                        inputMode="numeric"
                        maxLength={10}
                        value={mobilePhone}
                        onChange={(e) => setMobilePhone(e.target.value.replace(/\D/g, ''))}
                        placeholder="Enter 10-digit mobile"
                        className="w-full px-4 py-3.5 text-base font-semibold text-white focus:outline-none tracking-wider font-mono placeholder:text-slate-500 placeholder:font-normal placeholder:tracking-normal"
                        required
                        autoFocus
                      />
                    </div>
                    <p className="text-[12px] text-slate-400 mt-2">
                      Enter the mobile phone number registered on your pump station staff roster.
                    </p>
                  </div>

                  <Button
                    variant="success"
                    size="lg"
                    fullWidth
                    type="submit"
                    disabled={loading || mobilePhone.length !== 10}
                    className="min-h-[50px] text-base"
                  >
                    {loading ? 'Sending Code...' : 'Send Verification Code'}
                  </Button>
                </form>
              ) : (
                <form onSubmit={handleVerifyOtp} className="mt-6 space-y-5">
                  <div className="p-3 bg-emerald-950/50 border border-emerald-500/30 rounded-xl flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                      <span className="text-emerald-200 font-medium">
                        Code sent to: <span className="font-bold font-mono">+91 {mobilePhone}</span>
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setOtpStep('phone');
                        setEnteredOtp('');
                        setError(null);
                      }}
                      className="text-emerald-400 hover:text-emerald-300 font-bold underline cursor-pointer"
                    >
                      Change
                    </button>
                  </div>

                  <div>
                    <label className="text-xs font-bold text-slate-200 block mb-2 text-center">
                      Enter 6-Digit Verification Code
                    </label>
                    {devOtpHint && (
                      <div className="mb-3 p-2.5 bg-emerald-950/70 border border-emerald-500/40 rounded-xl flex items-center justify-between text-xs">
                        <span className="text-emerald-200 font-medium">
                          Local Dev OTP (SMS not configured): <span className="font-mono font-extrabold text-white">{devOtpHint}</span>
                        </span>
                        <button
                          type="button"
                          onClick={() => setEnteredOtp(devOtpHint)}
                          className="px-2 py-0.5 bg-emerald-500 text-slate-950 rounded text-[10px] font-bold cursor-pointer"
                        >
                          Fill
                        </button>
                      </div>
                    )}
                    <input
                      type="tel"
                      inputMode="numeric"
                      maxLength={6}
                      value={enteredOtp}
                      onChange={(e) => setEnteredOtp(e.target.value.replace(/\D/g, ''))}
                      placeholder="••••••"
                      className="w-full py-3.5 px-4 text-center tracking-[0.5em] text-2xl font-bold bg-slate-900 border border-slate-600 rounded-2xl text-white focus:outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 font-mono shadow-inner transition-all placeholder:tracking-widest"
                      required
                      autoFocus
                    />
                    <p className="text-[12px] text-slate-400 mt-2 text-center">
                      Check your SMS inbox. Code expires in 5 minutes.
                    </p>
                  </div>

                  <Button
                    variant="success"
                    size="lg"
                    fullWidth
                    type="submit"
                    disabled={loading || enteredOtp.length !== 6}
                    className="min-h-[50px] text-base"
                  >
                    {loading ? 'Verifying Terminal...' : 'Verify & Launch Scanner'}
                  </Button>

                  <div className="flex items-center justify-between pt-2 border-t border-slate-700/80 text-xs">
                    <span className="text-slate-400">Didn't receive code?</span>
                    {resendTimer > 0 ? (
                      <span className="font-semibold text-slate-500 font-mono">
                        Resend in {resendTimer}s
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={handleSendOtp}
                        className="font-bold text-emerald-400 hover:text-emerald-300 cursor-pointer underline"
                      >
                        Resend Code Now
                      </button>
                    )}
                  </div>
                </form>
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

      {/* Footer */}
      <footer className="border-t border-slate-800 bg-slate-950 py-4 px-6 text-center text-xs text-slate-500">
        <p>© 2026 FuelSlot Forecourt Systems. Single-session terminal security enforced.</p>
      </footer>
    </div>
  );
};
