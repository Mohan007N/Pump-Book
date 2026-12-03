// src/components/auth/OwnerLoginPage.tsx — Clean Petrol Station Owner & Manager Portal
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
  Smartphone,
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
  const [ownerName, setOwnerName] = React.useState('');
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
      const res = await api.verifyOtp(mobilePhone, cleanOtp, ownerName || undefined, 'owner');
      onLoginSuccess(res.user);
      onNavigate('/owner');
    } catch (err: any) {
      setError(err.message || 'Verification failed. Please check the code and try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-900 text-slate-100 flex flex-col justify-between selection:bg-amber-500 selection:text-slate-950">
      {/* Top Header */}
      <header className="border-b border-slate-800 bg-slate-950/80 backdrop-blur-md px-4 sm:px-6 py-3.5 sticky top-0 z-30">
        <div className="max-w-6xl mx-auto flex items-center justify-between">
          <button
            onClick={() => onNavigate('/')}
            className="flex items-center gap-3 text-left cursor-pointer group"
          >
            <div className="w-10 h-10 rounded-xl bg-amber-500 flex items-center justify-center text-slate-950 shadow-sm transition-all group-hover:bg-amber-400 font-bold">
              <Building2 className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-extrabold text-lg text-white tracking-tight">FuelSlot</span>
                <span className="text-[10px] font-bold uppercase tracking-wider bg-amber-500/20 text-amber-300 px-2 py-0.5 rounded-full border border-amber-500/30">
                  Station Manager
                </span>
              </div>
              <p className="text-[11px] text-slate-400 hidden sm:block">Dealer Portal: Live Pricing, Bays & Settlements</p>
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
              className="text-slate-400 hover:text-amber-300 transition-colors cursor-pointer font-medium px-3 py-1.5 rounded-lg hover:bg-slate-800"
            >
              Other Portals
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 flex items-center justify-center p-4 sm:p-6 lg:p-10">
        <div className="max-w-4xl w-full grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
          {/* Left Column: Station Management Highlights */}
          <div className="lg:col-span-6 space-y-6 hidden lg:block">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-500/10 border border-amber-500/30 text-xs font-semibold text-amber-300">
              <TrendingUp className="w-3.5 h-3.5" />
              <span>Maximize Station Forecourt Revenue</span>
            </div>

            <h1 className="text-3xl sm:text-4xl font-extrabold text-white tracking-tight leading-tight">
              Digitize your pump. <br />
              <span className="text-amber-400">Streamline daily volume.</span>
            </h1>

            <p className="text-sm text-slate-400 leading-relaxed">
              Login to manage express forecourt dispensers, broadcast verified daily fuel rates, monitor attendant shifts, and receive automated UPI settlements.
            </p>

            <div className="space-y-3 pt-2">
              <div className="p-4 rounded-2xl bg-slate-800/80 border border-slate-700/80 flex items-start gap-3.5">
                <div className="w-8 h-8 rounded-xl bg-amber-500/10 text-amber-400 flex items-center justify-center shrink-0 mt-0.5 border border-amber-500/20">
                  <Coins className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-sm font-bold text-white">Direct T+1 Bank Settlements</div>
                  <div className="text-xs text-slate-400 mt-0.5">Automated UPI reconciliation with full transaction audit logs</div>
                </div>
              </div>

              <div className="p-4 rounded-2xl bg-slate-800/80 border border-slate-700/80 flex items-start gap-3.5">
                <div className="w-8 h-8 rounded-xl bg-blue-500/10 text-blue-400 flex items-center justify-center shrink-0 mt-0.5 border border-blue-500/20">
                  <Users className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-sm font-bold text-white">Staff Roster Management</div>
                  <div className="text-xs text-slate-400 mt-0.5">Assign forecourt staff to specific bays & monitor nozzle meter tallies</div>
                </div>
              </div>

              <div className="p-4 rounded-2xl bg-slate-800/80 border border-slate-700/80 flex items-start gap-3.5">
                <div className="w-8 h-8 rounded-xl bg-emerald-500/10 text-emerald-400 flex items-center justify-center shrink-0 mt-0.5 border border-emerald-500/20">
                  <ShieldCheck className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-sm font-bold text-white">Live OMC Rate Broadcasting</div>
                  <div className="text-xs text-slate-400 mt-0.5">Update and publish verified station fuel rates for your forecourt customers</div>
                </div>
              </div>
            </div>
          </div>

          {/* Right Column: Clean Login Card */}
          <div className="lg:col-span-6">
            <div className="bg-slate-800/90 rounded-3xl border border-slate-700 p-6 sm:p-8 shadow-2xl relative overflow-hidden">
              <div className="flex items-center justify-between pb-5 border-b border-slate-700/80">
                <div>
                  <span className="text-[11px] font-extrabold uppercase tracking-wider text-amber-400 block">
                    Dealer & Manager Login
                  </span>
                  <h2 className="text-2xl font-bold text-white mt-0.5">
                    {otpStep === 'phone' ? 'Station Owner Sign In' : 'Verify Mobile OTP'}
                  </h2>
                </div>
                <div className="w-11 h-11 rounded-2xl bg-amber-500/10 text-amber-400 border border-amber-500/20 flex items-center justify-center font-bold">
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
                      Station Manager Mobile Number
                    </label>
                    <div className="flex items-center rounded-2xl border border-slate-600 bg-slate-900 focus-within:border-amber-500 focus-within:ring-2 focus-within:ring-amber-500/20 transition-all overflow-hidden">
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
                      Sign in as a registered owner or submit a petrol pump ownership application for approval.
                    </p>
                  </div>

                  <div>
                    <label className="text-xs font-semibold text-slate-400 block mb-1.5">
                      Manager / Owner Name <span className="text-slate-500 font-normal">(Optional for first sign-in)</span>
                    </label>
                    <input
                      type="text"
                      value={ownerName}
                      onChange={(e) => setOwnerName(e.target.value)}
                      placeholder="e.g. Suresh Kumar"
                      className="w-full px-4 py-3 rounded-xl border border-slate-600 bg-slate-900 text-sm text-white focus:outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20 transition-all placeholder:text-slate-500"
                    />
                  </div>

                  <Button
                    size="lg"
                    fullWidth
                    type="submit"
                    disabled={loading || mobilePhone.length !== 10}
                    className="min-h-[50px] text-base bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-600 hover:to-amber-700 text-slate-950 font-bold border-amber-500/30"
                  >
                    {loading ? 'Sending Code...' : 'Send Verification Code'}
                  </Button>
                </form>
              ) : (
                <form onSubmit={handleVerifyOtp} className="mt-6 space-y-5">
                  <div className="p-3 bg-amber-950/40 border border-amber-500/30 rounded-xl flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 text-amber-400 shrink-0" />
                      <span className="text-amber-200 font-medium">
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
                      className="text-amber-400 hover:text-amber-300 font-bold underline cursor-pointer"
                    >
                      Change
                    </button>
                  </div>

                  <div>
                    <label className="text-xs font-bold text-slate-200 block mb-2 text-center">
                      Enter 6-Digit Verification Code
                    </label>
                    {devOtpHint && (
                      <div className="mb-3 p-2.5 bg-amber-950/60 border border-amber-500/40 rounded-xl flex items-center justify-between text-xs">
                        <span className="text-amber-200 font-medium">
                          Local Dev OTP (SMS not configured): <span className="font-mono font-extrabold text-white">{devOtpHint}</span>
                        </span>
                        <button
                          type="button"
                          onClick={() => setEnteredOtp(devOtpHint)}
                          className="px-2 py-0.5 bg-amber-500 text-slate-950 rounded text-[10px] font-bold cursor-pointer"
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
                      className="w-full py-3.5 px-4 text-center tracking-[0.5em] text-2xl font-bold bg-slate-900 border border-slate-600 rounded-2xl text-white focus:outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20 font-mono shadow-inner transition-all placeholder:tracking-widest"
                      required
                      autoFocus
                    />
                    <p className="text-[12px] text-slate-400 mt-2 text-center">
                      Check your SMS inbox. Code expires in 5 minutes.
                    </p>
                  </div>

                  <Button
                    size="lg"
                    fullWidth
                    type="submit"
                    disabled={loading || enteredOtp.length !== 6}
                    className="min-h-[50px] text-base bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-600 hover:to-amber-700 text-slate-950 font-bold border-amber-500/30"
                  >
                    {loading ? 'Verifying...' : 'Verify & Launch Dashboard'}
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
                        className="font-bold text-amber-400 hover:text-amber-300 cursor-pointer underline"
                      >
                        Resend Code Now
                      </button>
                    )}
                  </div>
                </form>
              )}

              <div className="mt-6 pt-5 border-t border-slate-700/80 flex items-center justify-between text-xs text-slate-400">
                <span>Want to register a new station?</span>
                <button
                  type="button"
                  onClick={onRegisterPump}
                  className="text-amber-400 hover:text-amber-300 font-bold flex items-center gap-1 cursor-pointer"
                >
                  <PlusCircle className="w-3.5 h-3.5" />
                  <span>Register Station</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </main>

      {/* Footer */}
      <footer className="border-t border-slate-800 bg-slate-950 py-4 px-6 text-center text-xs text-slate-500">
        <p>© 2026 FuelSlot Dealer Operations. Single active device session policy enforced.</p>
      </footer>
    </div>
  );
};
