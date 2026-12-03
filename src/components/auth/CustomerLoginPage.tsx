// src/components/auth/CustomerLoginPage.tsx — Clean, Accessible Motorist & Customer Login Portal
import React from 'react';
import {
  Fuel,
  CheckCircle2,
  AlertCircle,
  ArrowRight,
  ShieldCheck,
  Clock,
  QrCode,
  ArrowLeft,
  Smartphone,
  Sparkles,
} from 'lucide-react';
import { api } from '../../services/api';
import { Button } from '../common/Button';

interface CustomerLoginPageProps {
  onNavigate: (route: string) => void;
  onLoginSuccess: (user: any) => void;
}

export const CustomerLoginPage: React.FC<CustomerLoginPageProps> = ({
  onNavigate,
  onLoginSuccess,
}) => {
  const [mobilePhone, setMobilePhone] = React.useState('');
  const [otpStep, setOtpStep] = React.useState<'phone' | 'code'>('phone');
  const [enteredOtp, setEnteredOtp] = React.useState('');
  const [userName, setUserName] = React.useState('');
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
      setError(err.message || 'Unable to send OTP. Please check your mobile network connection.');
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
      const res = await api.verifyOtp(mobilePhone, cleanOtp, userName || undefined, 'customer');
      onLoginSuccess(res.user);
      onNavigate('/customer/home');
    } catch (err: any) {
      setError(err.message || 'Invalid or expired verification code. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col justify-between selection:bg-blue-600 selection:text-white">
      {/* Top Header */}
      <header className="border-b border-slate-200 bg-white/90 backdrop-blur-md px-4 sm:px-6 py-3.5 sticky top-0 z-30">
        <div className="max-w-6xl mx-auto flex items-center justify-between">
          <button
            onClick={() => onNavigate('/')}
            className="flex items-center gap-3 text-left cursor-pointer group"
          >
            <div className="w-10 h-10 rounded-xl bg-blue-600 flex items-center justify-center text-white shadow-sm transition-all group-hover:bg-blue-700">
              <Fuel className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-extrabold text-lg text-slate-900 tracking-tight">FuelSlot</span>
                <span className="text-[10px] font-bold uppercase tracking-wider bg-blue-100 text-blue-700 px-2 py-0.5 rounded-full border border-blue-200">
                  Motorist Portal
                </span>
              </div>
              <p className="text-[11px] text-slate-500 hidden sm:block">Instant Petrol Station Booking & Digital QR Pass</p>
            </div>
          </button>

          <div className="flex items-center gap-2 text-xs">
            <button
              onClick={() => onNavigate('/')}
              className="text-slate-600 hover:text-slate-900 transition-colors cursor-pointer flex items-center gap-1.5 font-medium px-3 py-1.5 rounded-lg hover:bg-slate-100"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Home</span>
            </button>
            <button
              onClick={() => onNavigate('/login')}
              className="text-slate-600 hover:text-blue-600 transition-colors cursor-pointer font-medium px-3 py-1.5 rounded-lg hover:bg-slate-100"
            >
              Other Portals
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 flex items-center justify-center p-4 sm:p-6 lg:p-10">
        <div className="max-w-4xl w-full grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
          {/* Left Column: Visual Highlights */}
          <div className="lg:col-span-6 space-y-6 hidden lg:block">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-100 border border-blue-200 text-xs font-semibold text-blue-700">
              <Sparkles className="w-3.5 h-3.5 text-blue-600" />
              <span>Skip Petrol Station Queues Guaranteed</span>
            </div>

            <h1 className="text-3xl sm:text-4xl font-extrabold text-slate-900 tracking-tight leading-tight">
              Reserve your fuel slot. <br />
              <span className="text-blue-600">Arrive & fuel instantly.</span>
            </h1>

            <p className="text-sm text-slate-600 leading-relaxed">
              Login with your mobile number to discover verified live petrol rates, book dedicated express forecourt bays, and pay securely via UPI.
            </p>

            <div className="space-y-3 pt-2">
              <div className="p-4 rounded-2xl bg-white border border-slate-200 shadow-xs flex items-start gap-3.5">
                <div className="w-8 h-8 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0 mt-0.5">
                  <Clock className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-sm font-bold text-slate-900">Zero Wait Time</div>
                  <div className="text-xs text-slate-500 mt-0.5">Guaranteed 15-minute express service windows at partner pumps</div>
                </div>
              </div>

              <div className="p-4 rounded-2xl bg-white border border-slate-200 shadow-xs flex items-start gap-3.5">
                <div className="w-8 h-8 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0 mt-0.5">
                  <QrCode className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-sm font-bold text-slate-900">Single-Use QR Boarding Pass</div>
                  <div className="text-xs text-slate-500 mt-0.5">Attendant scans your pass directly at the nozzle dispenser</div>
                </div>
              </div>

              <div className="p-4 rounded-2xl bg-white border border-slate-200 shadow-xs flex items-start gap-3.5">
                <div className="w-8 h-8 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0 mt-0.5">
                  <ShieldCheck className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-sm font-bold text-slate-900">100% Secure & Automated Refunds</div>
                  <div className="text-xs text-slate-500 mt-0.5">Any unpumped fuel amount is refunded automatically to your bank</div>
                </div>
              </div>
            </div>
          </div>

          {/* Right Column: Clean Login Card */}
          <div className="lg:col-span-6">
            <div className="bg-white rounded-3xl border border-slate-200 p-6 sm:p-8 shadow-xl relative overflow-hidden">
              <div className="flex items-center justify-between pb-5 border-b border-slate-100">
                <div>
                  <span className="text-[11px] font-extrabold uppercase tracking-wider text-blue-600 block">
                    Motorist Sign In
                  </span>
                  <h2 className="text-2xl font-bold text-slate-900 mt-0.5">
                    {otpStep === 'phone' ? 'Enter Mobile Number' : 'Verify Mobile OTP'}
                  </h2>
                </div>
                <div className="w-11 h-11 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center font-bold">
                  <Smartphone className="w-5 h-5" />
                </div>
              </div>

              {error && (
                <div className="mt-4 p-3.5 bg-red-50 border border-red-200 text-red-700 text-xs rounded-xl flex items-start gap-2.5 animate-in fade-in">
                  <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                  <span className="font-medium">{error}</span>
                </div>
              )}

              {otpStep === 'phone' ? (
                <form onSubmit={handleSendOtp} className="mt-6 space-y-5">
                  <div>
                    <label className="text-xs font-bold text-slate-800 block mb-1.5">
                      10-Digit Mobile Number
                    </label>
                    <div className="flex items-center rounded-2xl border border-slate-300 bg-white focus-within:border-blue-600 focus-within:ring-3 focus-within:ring-blue-100 transition-all overflow-hidden shadow-2xs">
                      <div className="px-4 py-3 bg-slate-100/70 border-r border-slate-200 text-sm font-bold text-slate-700 flex items-center gap-1.5 shrink-0">
                        <span>🇮🇳</span>
                        <span>+91</span>
                      </div>
                      <input
                        type="tel"
                        inputMode="numeric"
                        maxLength={10}
                        value={mobilePhone}
                        onChange={(e) => setMobilePhone(e.target.value.replace(/\D/g, ''))}
                        placeholder="98765 43210"
                        className="w-full px-4 py-3.5 text-base font-semibold text-slate-900 focus:outline-none tracking-wider font-mono placeholder:text-slate-400 placeholder:font-normal placeholder:tracking-normal"
                        required
                        autoFocus
                      />
                    </div>
                    <p className="text-[12px] text-slate-500 mt-2">
                      We will send a 6-digit verification code via SMS to your mobile phone.
                    </p>
                  </div>

                  <div>
                    <label className="text-xs font-semibold text-slate-600 block mb-1.5">
                      Your Name <span className="text-slate-400 font-normal">(Optional for first-time sign-in)</span>
                    </label>
                    <input
                      type="text"
                      value={userName}
                      onChange={(e) => setUserName(e.target.value)}
                      placeholder="e.g. Anand Kumar"
                      className="w-full px-4 py-3 rounded-xl border border-slate-300 text-sm text-slate-900 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100 transition-all placeholder:text-slate-400"
                    />
                  </div>

                  <Button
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
                  <div className="p-3 bg-blue-50 border border-blue-200 rounded-xl flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 text-blue-600 shrink-0" />
                      <span className="text-blue-900 font-medium">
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
                      className="text-blue-700 hover:text-blue-900 font-bold underline cursor-pointer"
                    >
                      Change
                    </button>
                  </div>

                  <div>
                    <label className="text-xs font-bold text-slate-800 block mb-2 text-center">
                      Enter 6-Digit Verification Code
                    </label>
                    {devOtpHint && (
                      <div className="mb-3 p-2.5 bg-amber-50 border border-amber-200 rounded-xl flex items-center justify-between text-xs">
                        <span className="text-amber-900 font-medium">
                          Local Dev OTP (SMS gateway not configured): <span className="font-mono font-extrabold">{devOtpHint}</span>
                        </span>
                        <button
                          type="button"
                          onClick={() => setEnteredOtp(devOtpHint)}
                          className="px-2 py-0.5 bg-amber-600 text-white rounded text-[10px] font-bold cursor-pointer"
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
                      onChange={(e) => {
                        const val = e.target.value.replace(/\D/g, '');
                        setEnteredOtp(val);
                        if (val.length === 6) {
                          // Auto trigger verification
                          setError(null);
                        }
                      }}
                      placeholder="••••••"
                      className="w-full py-3.5 px-4 text-center tracking-[0.5em] text-2xl font-bold bg-slate-50 border border-slate-300 rounded-2xl text-slate-900 focus:outline-none focus:border-blue-600 focus:ring-3 focus:ring-blue-100 font-mono shadow-inner transition-all placeholder:tracking-widest"
                      required
                      autoFocus
                    />
                    <p className="text-[12px] text-slate-500 mt-2 text-center">
                      Code valid for 5 minutes. Never share your OTP with anyone.
                    </p>
                  </div>

                  <Button
                    size="lg"
                    fullWidth
                    type="submit"
                    disabled={loading || enteredOtp.length !== 6}
                    className="min-h-[50px] text-base"
                  >
                    {loading ? 'Verifying...' : 'Verify & Continue'}
                  </Button>

                  <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-xs">
                    <span className="text-slate-500">Didn't receive the SMS?</span>
                    {resendTimer > 0 ? (
                      <span className="font-semibold text-slate-400 font-mono">
                        Resend in {resendTimer}s
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={handleSendOtp}
                        className="font-bold text-blue-600 hover:text-blue-700 cursor-pointer underline"
                      >
                        Resend Code Now
                      </button>
                    )}
                  </div>
                </form>
              )}

              <div className="mt-6 pt-5 border-t border-slate-100 text-center text-xs text-slate-500">
                <span>Station Owner or Attendant? </span>
                <button
                  type="button"
                  onClick={() => onNavigate('/login')}
                  className="text-blue-600 hover:text-blue-800 font-bold cursor-pointer underline"
                >
                  Switch Login Portal
                </button>
              </div>
            </div>
          </div>
        </div>
      </main>

      {/* Footer */}
      <footer className="border-t border-slate-200 bg-white py-4 px-6 text-center text-xs text-slate-500">
        <p>© 2026 FuelSlot Cloud Infrastructure. Protected by single-device hardware session validation.</p>
      </footer>
    </div>
  );
};
