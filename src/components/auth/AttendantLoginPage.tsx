// src/components/auth/AttendantLoginPage.tsx — Dedicated Forecourt Attendant Terminal Login Page
import React from 'react';
import {
  Fuel,
  CheckCircle2,
  AlertCircle,
  ShieldAlert,
  QrCode,
  Scan,
  Gauge,
  ArrowLeft,
  ChevronRight,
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
  const [userName] = React.useState('Ramesh Babu');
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
      const res = await api.verifyOtp(mobilePhone, cleanOtp, userName, 'attendant');
      onLoginSuccess(res.user);
      onNavigate('/attendant');
    } catch (err: any) {
      setError(err.message || 'Verification failed. This mobile number is not registered on any petrol station roster.');
    } finally {
      setLoading(false);
    }
  };

  const fillQuickTest = () => {
    setMobilePhone('9840012001');
    setError(null);
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col justify-between selection:bg-emerald-600 selection:text-white">
      {/* Top Header */}
      <header className="border-b border-slate-800 bg-slate-900/90 backdrop-blur-md px-4 sm:px-6 py-4">
        <div className="max-w-6xl mx-auto flex items-center justify-between">
          <button
            onClick={() => onNavigate('/')}
            className="flex items-center gap-3 text-left cursor-pointer group"
          >
            <div className="w-10 h-10 rounded-xl bg-emerald-600 group-hover:bg-emerald-500 flex items-center justify-center text-white shadow-md shadow-emerald-600/30 transition-all">
              <QrCode className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-extrabold text-lg text-white tracking-tight">FuelSlot</span>
                <span className="text-[10px] font-bold uppercase tracking-wider bg-emerald-500/20 text-emerald-400 px-2 py-0.5 rounded border border-emerald-500/30">
                  Attendant Terminal
                </span>
              </div>
              <p className="text-[11px] text-slate-400 hidden sm:block">Forecourt Scanner & Dispenser POS</p>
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
          {/* Left Column: Attendant Workflow Highlights */}
          <div className="lg:col-span-6 space-y-5 hidden sm:block">
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-xs font-semibold text-emerald-400">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              <span>Authorized Station Personnel Only</span>
            </div>

            <h1 className="text-3xl sm:text-4xl font-extrabold text-white tracking-tight leading-tight">
              Forecourt Attendant <br />
              <span className="text-emerald-400">Express Terminal</span>
            </h1>

            <p className="text-sm text-slate-400 leading-relaxed">
              Login with your station-registered phone number to verify customer QR passes, allocate fueling bays, and record meter dispense totals.
            </p>

            <div className="space-y-3 pt-2">
              <div className="p-3.5 rounded-xl bg-slate-900 border border-slate-800 flex items-start gap-3">
                <Scan className="w-4 h-4 text-emerald-400 mt-0.5 shrink-0" />
                <div>
                  <div className="text-xs font-bold text-white">Camera QR Scanner</div>
                  <div className="text-[11px] text-slate-400 mt-0.5">Instant booking validation & vehicle plate match</div>
                </div>
              </div>
              <div className="p-3.5 rounded-xl bg-slate-900 border border-slate-800 flex items-start gap-3">
                <Gauge className="w-4 h-4 text-blue-400 mt-0.5 shrink-0" />
                <div>
                  <div className="text-xs font-bold text-white">Nozzle Meter Logs</div>
                  <div className="text-[11px] text-slate-400 mt-0.5">Automated reconciliation & unpumped fuel refund</div>
                </div>
              </div>
            </div>

            <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-300 text-xs flex items-start gap-2.5">
              <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <span>Your phone must be added to the station staff roster by your petrol pump owner.</span>
            </div>
          </div>

          {/* Right Column: Attendant Login Card */}
          <div className="lg:col-span-6">
            <div className="bg-slate-900 rounded-3xl border border-slate-800 p-6 sm:p-8 text-slate-100 shadow-2xl relative overflow-hidden">
              <div className="flex items-center justify-between pb-5 border-b border-slate-800">
                <div>
                  <span className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-400 block">
                    Forecourt Terminal
                  </span>
                  <h2 className="text-xl font-bold text-white">
                    {otpStep === 'phone' ? 'Staff Login' : 'Verify Staff OTP'}
                  </h2>
                </div>
                <div className="w-10 h-10 rounded-2xl bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 flex items-center justify-center font-bold">
                  <Scan className="w-5 h-5" />
                </div>
              </div>

              {error && (
                <div className="mt-4 p-3.5 bg-red-950/60 border border-red-800/80 text-red-200 text-xs rounded-xl flex items-start gap-2.5 animate-in fade-in">
                  <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                  <span className="leading-relaxed">{error}</span>
                </div>
              )}

              {otpStep === 'phone' ? (
                <form onSubmit={handleSendOtp} className="mt-6 space-y-5">
                  <div>
                    <label className="text-xs font-bold text-slate-300 block mb-2">
                      Registered Attendant Mobile Number
                    </label>
                    <div className="flex items-center rounded-xl border border-slate-700 bg-slate-950 focus-within:border-emerald-500 focus-within:ring-2 focus-within:ring-emerald-500/20 transition-all overflow-hidden shadow-2xs">
                      <div className="px-3.5 py-3 bg-slate-800/70 border-r border-slate-700 text-xs font-bold text-slate-300 flex items-center gap-1.5 shrink-0">
                        <span>🇮🇳</span>
                        <span>+91</span>
                      </div>
                      <input
                        type="tel"
                        maxLength={10}
                        value={mobilePhone}
                        onChange={(e) => setMobilePhone(e.target.value.replace(/\D/g, ''))}
                        placeholder="Enter 10-digit mobile number"
                        className="w-full px-3.5 py-3 text-sm font-semibold text-white focus:outline-none tracking-wider font-mono-nums placeholder:text-slate-500 placeholder:font-normal placeholder:tracking-normal bg-transparent"
                        required
                        autoFocus
                      />
                    </div>
                    <p className="text-[11px] text-slate-400 mt-2">
                      Only phone numbers invited by an authorized petrol station owner can log in.
                    </p>
                  </div>

                  <Button
                    size="lg"
                    fullWidth
                    type="submit"
                    disabled={loading}
                    className="bg-emerald-600 hover:bg-emerald-500 text-white font-bold"
                  >
                    {loading ? 'Sending OTP Code...' : 'Send OTP Code'}
                  </Button>

                  {/* Subtle test helper */}
                  <div className="pt-2 text-center">
                    <button
                      type="button"
                      onClick={fillQuickTest}
                      className="text-[11px] text-slate-500 hover:text-emerald-400 transition-colors cursor-pointer"
                    >
                      Quick test? Click to fill: <span className="font-mono font-semibold text-slate-400">98400 12001</span>
                    </button>
                  </div>
                </form>
              ) : (
                <form onSubmit={handleVerifyOtp} className="mt-6 space-y-5">
                  {/* Sent Phone Banner */}
                  <div className="p-3 bg-emerald-950/40 border border-emerald-800/60 rounded-xl flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                      <span className="text-emerald-300 font-medium">
                        OTP sent to: <span className="font-bold font-mono">+91 {mobilePhone}</span>
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => { setOtpStep('phone'); setEnteredOtp(''); }}
                      className="text-emerald-400 font-bold hover:underline text-[11px] cursor-pointer"
                    >
                      Change
                    </button>
                  </div>

                  {/* OTP Input */}
                  <div>
                    <label className="text-xs font-bold text-slate-300 block mb-2">
                      Enter 6-Digit OTP Code
                    </label>
                    <input
                      type="text"
                      maxLength={6}
                      value={enteredOtp}
                      onChange={(e) => setEnteredOtp(e.target.value.replace(/\D/g, ''))}
                      placeholder="123456"
                      className="w-full text-center tracking-[0.5em] text-2xl font-bold py-3 bg-slate-950 border border-slate-700 rounded-xl text-white focus:outline-emerald-500 transition-all font-mono"
                      autoFocus
                      required
                    />
                    <p className="text-[11px] text-slate-400 mt-1.5 text-center">
                      (Development test code: <span className="font-mono font-bold text-emerald-400">123456</span>)
                    </p>
                  </div>

                  <div className="flex items-center justify-between text-xs text-slate-400">
                    {resendTimer > 0 ? (
                      <span>Resend code in <span className="font-bold text-white">{resendTimer}s</span></span>
                    ) : (
                      <button
                        type="button"
                        onClick={handleSendOtp}
                        className="text-emerald-400 font-bold hover:underline cursor-pointer"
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
                    className="bg-emerald-600 hover:bg-emerald-500 text-white font-bold"
                  >
                    {loading ? 'Verifying...' : 'Verify & Open Terminal'}
                  </Button>
                </form>
              )}

              {/* Stakeholder switch links */}
              <div className="mt-6 pt-5 border-t border-slate-800 space-y-2 text-xs">
                <button
                  type="button"
                  onClick={() => onNavigate('/login/customer')}
                  className="w-full py-2 px-3 rounded-xl bg-slate-800/40 hover:bg-slate-800 text-slate-400 hover:text-white flex items-center justify-between transition-colors cursor-pointer text-[11px] font-medium"
                >
                  <span>Customer / Motorist? Book Fuel Slot</span>
                  <ChevronRight className="w-3.5 h-3.5 text-slate-500" />
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('/login/owner')}
                  className="w-full py-2 px-3 rounded-xl bg-slate-800/40 hover:bg-slate-800 text-slate-400 hover:text-white flex items-center justify-between transition-colors cursor-pointer text-[11px] font-medium"
                >
                  <span>Petrol Station Dealer / Owner Console</span>
                  <ChevronRight className="w-3.5 h-3.5 text-slate-500" />
                </button>
              </div>
            </div>
          </div>
        </div>
      </main>

      {/* Footer */}
      <footer className="border-t border-slate-800 py-4 px-6 text-center text-xs text-slate-500">
        <p>FuelSlot Forecourt Operations Terminal · Authorized Dispenser Verification</p>
      </footer>
    </div>
  );
};
