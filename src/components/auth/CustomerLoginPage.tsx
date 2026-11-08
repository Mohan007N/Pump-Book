// src/components/auth/CustomerLoginPage.tsx — Dedicated Motorist / Customer Login Page
import React from 'react';
import {
  Fuel,
  CheckCircle2,
  AlertCircle,
  ArrowRight,
  User,
  ShieldCheck,
  Clock,
  QrCode,
  ArrowLeft,
  Smartphone,
  ChevronRight,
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
  const [userName, setUserName] = React.useState('Mohan K.');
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
      setError(err.message || 'Unable to send OTP. Please check your network connection.');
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
      const res = await api.verifyOtp(mobilePhone, cleanOtp, userName, 'customer');
      onLoginSuccess(res.user);
      onNavigate('/customer/home');
    } catch (err: any) {
      setError(err.message || 'Invalid or expired OTP code. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const fillQuickTest = () => {
    setMobilePhone('9876543210');
    setError(null);
  };

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-900 via-slate-900 to-slate-950 text-slate-100 flex flex-col justify-between selection:bg-blue-600 selection:text-white">
      {/* Top Header */}
      <header className="border-b border-slate-800 bg-slate-950/80 backdrop-blur-md px-4 sm:px-6 py-4">
        <div className="max-w-6xl mx-auto flex items-center justify-between">
          <button
            onClick={() => onNavigate('/')}
            className="flex items-center gap-3 text-left cursor-pointer group"
          >
            <div className="w-10 h-10 rounded-xl bg-blue-600 group-hover:bg-blue-500 flex items-center justify-center text-white shadow-md shadow-blue-600/30 transition-all">
              <Fuel className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-extrabold text-lg text-white tracking-tight">FuelSlot</span>
                <span className="text-[10px] font-bold uppercase tracking-wider bg-blue-500/20 text-blue-400 px-2 py-0.5 rounded border border-blue-500/30">
                  Customer
                </span>
              </div>
              <p className="text-[11px] text-slate-400 hidden sm:block">Petrol Pump Booking & Queue Management</p>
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

      {/* Main Content Area */}
      <main className="flex-1 flex items-center justify-center p-4 sm:p-6 lg:p-12">
        <div className="max-w-4xl w-full grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
          {/* Left Column: Product Value Highlights */}
          <div className="lg:col-span-6 space-y-5 hidden sm:block">
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-blue-500/10 border border-blue-500/30 text-xs font-semibold text-blue-400">
              <span className="w-2 h-2 rounded-full bg-blue-500 animate-pulse" />
              <span>Dedicated Fast-Track Access for Drivers</span>
            </div>

            <h1 className="text-3xl sm:text-4xl font-extrabold text-white tracking-tight leading-tight">
              Book your fuel slot. <br />
              <span className="text-blue-400">Skip the petrol queue.</span>
            </h1>

            <p className="text-sm text-slate-400 leading-relaxed">
              Sign in with your mobile number to reserve guaranteed 15-minute express slots at your nearest HP, IndianOil, BPCL, and Shell petrol stations.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
              <div className="p-3.5 rounded-xl bg-slate-800/60 border border-slate-700/80 flex items-start gap-3">
                <Clock className="w-4 h-4 text-blue-400 mt-0.5 shrink-0" />
                <div>
                  <div className="text-xs font-bold text-white">Zero Wait Time</div>
                  <div className="text-[11px] text-slate-400 mt-0.5">Reserved Express Bay 1 access</div>
                </div>
              </div>
              <div className="p-3.5 rounded-xl bg-slate-800/60 border border-slate-700/80 flex items-start gap-3">
                <QrCode className="w-4 h-4 text-emerald-400 mt-0.5 shrink-0" />
                <div>
                  <div className="text-xs font-bold text-white">Digital QR Pass</div>
                  <div className="text-[11px] text-slate-400 mt-0.5">Scan at nozzle for instant fuel release</div>
                </div>
              </div>
            </div>

            <div className="text-xs text-slate-400 flex items-center gap-2 pt-1">
              <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>Automated 100% nozzle-reconciliation refunds for unpumped fuel</span>
            </div>
          </div>

          {/* Right Column: Clean Customer Login Card */}
          <div className="lg:col-span-6">
            <div className="bg-white rounded-3xl border border-slate-200 p-6 sm:p-8 text-slate-900 shadow-2xl relative overflow-hidden">
              <div className="flex items-center justify-between pb-5 border-b border-slate-100">
                <div>
                  <span className="text-[11px] font-extrabold uppercase tracking-wider text-blue-600 block">
                    Customer Portal
                  </span>
                  <h2 className="text-xl font-bold text-slate-900">
                    {otpStep === 'phone' ? 'Sign In' : 'Enter Verification Code'}
                  </h2>
                </div>
                <div className="w-10 h-10 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center font-bold">
                  <Smartphone className="w-5 h-5" />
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
                      Mobile Phone Number
                    </label>
                    <div className="flex items-center rounded-xl border border-slate-300 bg-white focus-within:border-blue-600 focus-within:ring-2 focus-within:ring-blue-100 transition-all overflow-hidden shadow-2xs">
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
                      We will send an SMS with a 6-digit one-time passcode.
                    </p>
                  </div>

                  <Button size="lg" fullWidth type="submit" disabled={loading}>
                    {loading ? 'Sending OTP Code...' : 'Send OTP Code'}
                  </Button>

                  {/* Subtle test helper */}
                  <div className="pt-2 text-center">
                    <button
                      type="button"
                      onClick={fillQuickTest}
                      className="text-[11px] text-slate-400 hover:text-blue-600 transition-colors cursor-pointer"
                    >
                      Quick test? Click to fill: <span className="font-mono font-semibold text-slate-500">98765 43210</span>
                    </button>
                  </div>
                </form>
              ) : (
                <form onSubmit={handleVerifyOtp} className="mt-6 space-y-5">
                  {/* Sent Phone Banner */}
                  <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                      <span className="text-emerald-900 font-medium">
                        Code sent to: <span className="font-bold font-mono">+91 {mobilePhone}</span>
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => { setOtpStep('phone'); setEnteredOtp(''); }}
                      className="text-blue-700 font-bold hover:underline text-[11px] cursor-pointer"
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
                      className="w-full text-center tracking-[0.5em] text-2xl font-bold py-3 bg-slate-50 border border-slate-300 rounded-xl text-slate-900 focus:outline-blue-600 focus:bg-white transition-all font-mono"
                      autoFocus
                      required
                    />
                    <p className="text-[11px] text-slate-500 mt-1.5 text-center">
                      (Development test code: <span className="font-mono font-bold text-slate-700">123456</span>)
                    </p>
                  </div>

                  {/* Name field for receipts */}
                  <div>
                    <label className="text-xs font-bold text-slate-800 block mb-1.5">
                      Your Full Name (for fuel bills & receipts)
                    </label>
                    <div className="relative">
                      <User className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={userName}
                        onChange={(e) => setUserName(e.target.value)}
                        placeholder="e.g. Mohan K."
                        className="w-full pl-9 pr-3 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs text-slate-900 focus:outline-blue-600 font-medium"
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-between text-xs text-slate-500">
                    {resendTimer > 0 ? (
                      <span>Resend code in <span className="font-bold text-slate-800">{resendTimer}s</span></span>
                    ) : (
                      <button
                        type="button"
                        onClick={handleSendOtp}
                        className="text-blue-700 font-bold hover:underline cursor-pointer"
                      >
                        Resend OTP Code
                      </button>
                    )}
                  </div>

                  <Button size="lg" fullWidth type="submit" disabled={loading}>
                    {loading ? 'Verifying...' : 'Verify & Continue'}
                  </Button>
                </form>
              )}

              {/* Stakeholder switch links */}
              <div className="mt-6 pt-5 border-t border-slate-100 space-y-2 text-xs">
                <button
                  type="button"
                  onClick={() => onNavigate('/login/attendant')}
                  className="w-full py-2 px-3 rounded-xl bg-slate-50 hover:bg-slate-100 text-slate-600 hover:text-slate-900 flex items-center justify-between transition-colors cursor-pointer text-[11px] font-medium"
                >
                  <span>Forecourt staff? Open Attendant Terminal</span>
                  <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('/login/owner')}
                  className="w-full py-2 px-3 rounded-xl bg-slate-50 hover:bg-slate-100 text-slate-600 hover:text-slate-900 flex items-center justify-between transition-colors cursor-pointer text-[11px] font-medium"
                >
                  <span>Petrol pump dealer? Open Station Owner Console</span>
                  <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
                </button>
              </div>
            </div>
          </div>
        </div>
      </main>

      {/* Footer */}
      <footer className="border-t border-slate-800 py-4 px-6 text-center text-xs text-slate-500">
        <p>FuelSlot Express India · Secure Forecourt Reservation Platform · 256-bit SSL Encrypted</p>
      </footer>
    </div>
  );
};
