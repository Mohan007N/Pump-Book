// src/components/common/AuthModal.tsx — Authentication & Multi-Persona Session Manager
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
  Phone,
  LogOut,
  Sparkles,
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

export const AuthModal: React.FC<AuthModalProps> = ({
  isOpen,
  onClose,
  currentRole: _currentRole,
  onRoleSelect,
  onAuthSuccess,
}) => {
  const [activeTab, setActiveTab] = React.useState<'demo' | 'signin' | 'signup'>('demo');
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [currentUser, setCurrentUser] = React.useState<any>(() => api.getStoredUser());

  // Form states
  const [email, setEmail] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [name, setName] = React.useState('');
  const [phone, setPhone] = React.useState('');
  const [signupRole, setSignupRole] = React.useState<UserRole>('customer');

  if (!isOpen) return null;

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
      // Fallback in case offline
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

  const handleSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await api.register({
        name,
        email,
        phone,
        password,
        role: signupRole,
      });
      setCurrentUser(res.user);
      onRoleSelect(signupRole);
      if (onAuthSuccess) onAuthSuccess(res.user);
      onClose();
    } catch (err: any) {
      setError(err.message || 'Registration failed');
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
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-md w-full overflow-hidden flex flex-col max-h-[90vh]">
        {/* Modal Header */}
        <div className="p-5 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-blue-600 text-white flex items-center justify-center font-bold">
              <Sparkles className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">FuelSlot Identity & Access</h3>
              <p className="text-[11px] text-slate-500">Express Forecourt Authentication</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Current Active Session Pill if Logged In */}
        {currentUser && (
          <div className="bg-blue-50 px-5 py-2.5 border-b border-blue-100 flex items-center justify-between text-xs">
            <div className="flex items-center gap-2">
              <div className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              <span className="text-slate-600">Active User:</span>
              <span className="font-bold text-blue-900">{currentUser.name}</span>
              <span className="text-[10px] uppercase font-bold px-1.5 py-0.2 bg-blue-200 text-blue-800 rounded">
                {currentUser.role}
              </span>
            </div>
            <button
              onClick={handleLogout}
              className="text-slate-500 hover:text-red-600 flex items-center gap-1 font-semibold text-[11px] cursor-pointer"
            >
              <LogOut className="w-3 h-3" />
              <span>Sign Out</span>
            </button>
          </div>
        )}

        {/* Tabs */}
        <div className="grid grid-cols-3 border-b border-slate-200 bg-slate-50/50 text-xs font-bold text-center">
          <button
            onClick={() => { setActiveTab('demo'); setError(null); }}
            className={`py-3 transition-colors cursor-pointer ${
              activeTab === 'demo'
                ? 'border-b-2 border-blue-600 text-blue-700 bg-white'
                : 'text-slate-500 hover:text-slate-900'
            }`}
          >
            ⚡ Demo Personas
          </button>
          <button
            onClick={() => { setActiveTab('signin'); setError(null); }}
            className={`py-3 transition-colors cursor-pointer ${
              activeTab === 'signin'
                ? 'border-b-2 border-blue-600 text-blue-700 bg-white'
                : 'text-slate-500 hover:text-slate-900'
            }`}
          >
            Sign In
          </button>
          <button
            onClick={() => { setActiveTab('signup'); setError(null); }}
            className={`py-3 transition-colors cursor-pointer ${
              activeTab === 'signup'
                ? 'border-b-2 border-blue-600 text-blue-700 bg-white'
                : 'text-slate-500 hover:text-slate-900'
            }`}
          >
            Register
          </button>
        </div>

        {/* Content Area */}
        <div className="p-5 sm:p-6 overflow-y-auto space-y-4">
          {error && (
            <div className="p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded-xl flex items-center gap-2">
              <X className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* TAB 1: DEMO PERSONAS */}
          {activeTab === 'demo' && (
            <div className="space-y-3">
              <p className="text-xs text-slate-500">
                Instantly switch roles to test end-to-end booking, forecourt attendant POS scanning, station management, and platform KYC:
              </p>

              <div className="space-y-2.5">
                {[
                  {
                    role: 'customer' as UserRole,
                    title: 'Mohan K. (Motorist / Customer)',
                    desc: 'Express slot booking, live QR boarding pass, wallet top-up, fleet manager',
                    icon: <User className="w-4 h-4" />,
                    color: 'text-blue-600 bg-blue-50 border-blue-200',
                  },
                  {
                    role: 'attendant' as UserRole,
                    title: 'Ramesh Babu (Senior Attendant)',
                    desc: 'Forecourt camera scanner, live queue lookup, dispenser meter input, auto-refund',
                    icon: <Fuel className="w-4 h-4" />,
                    color: 'text-amber-600 bg-amber-50 border-amber-200',
                  },
                  {
                    role: 'owner' as UserRole,
                    title: 'Suresh Kumar (Station Owner — HP)',
                    desc: 'Bay configuration, slot block/unblock, staff roster, daily T+1 settlements',
                    icon: <Building2 className="w-4 h-4" />,
                    color: 'text-emerald-600 bg-emerald-50 border-emerald-200',
                  },
                  {
                    role: 'admin' as UserRole,
                    title: 'FuelSlot Platform Admin',
                    desc: 'Station KYC verification, network GMV metrics, audit trail',
                    icon: <Shield className="w-4 h-4" />,
                    color: 'text-purple-600 bg-purple-50 border-purple-200',
                  },
                ].map(persona => (
                  <button
                    key={persona.role}
                    disabled={loading}
                    onClick={() => handleDemoLogin(persona.role)}
                    className="w-full p-3.5 rounded-xl border border-slate-200 bg-white hover:border-blue-300 hover:bg-blue-50/30 transition-all text-left flex items-center justify-between gap-3 group cursor-pointer shadow-xs"
                  >
                    <div className="flex items-center gap-3">
                      <div className={`w-9 h-9 rounded-lg flex items-center justify-center font-bold border shrink-0 ${persona.color}`}>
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

          {/* TAB 2: SIGN IN */}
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

          {/* TAB 3: SIGN UP */}
          {activeTab === 'signup' && (
            <form onSubmit={handleSignUp} className="space-y-3">
              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">Full Name</label>
                <div className="relative">
                  <User className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Arun Prakash"
                    className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-xs text-slate-900 focus:outline-blue-600"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">Phone</label>
                  <div className="relative">
                    <Phone className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+91 98400 00000"
                      className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-xs text-slate-900 font-mono-nums"
                      required
                    />
                  </div>
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">Account Role</label>
                  <select
                    value={signupRole}
                    onChange={(e) => setSignupRole(e.target.value as UserRole)}
                    className="w-full py-2 px-2.5 bg-slate-50 border border-slate-300 rounded-lg text-xs text-slate-900 font-medium"
                  >
                    <option value="customer">Motorist</option>
                    <option value="attendant">Forecourt Staff</option>
                    <option value="owner">Station Owner</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">Email</label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="arun@example.com"
                    className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-xs text-slate-900"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">Create Password</label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Min 6 characters"
                    className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-xs text-slate-900"
                    required
                  />
                </div>
              </div>

              <div className="pt-2">
                <Button size="md" fullWidth type="submit" disabled={loading}>
                  {loading ? 'Creating Account...' : 'Create Account & Sign In'}
                </Button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
