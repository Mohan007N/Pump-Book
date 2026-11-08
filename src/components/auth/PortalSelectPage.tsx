// src/components/auth/PortalSelectPage.tsx — Dedicated Gateway to the 3 Portals
import React from 'react';
import {
  Fuel,
  User,
  Building2,
  QrCode,
  ArrowRight,
  ArrowLeft,
  CheckCircle2,
  Smartphone,
} from 'lucide-react';

interface PortalSelectPageProps {
  onNavigate: (route: string) => void;
}

export const PortalSelectPage: React.FC<PortalSelectPageProps> = ({ onNavigate }) => {
  return (
    <div className="min-h-screen bg-slate-900 text-slate-100 flex flex-col justify-between selection:bg-blue-600 selection:text-white">
      {/* Top Bar */}
      <header className="border-b border-slate-800 bg-slate-950/70 backdrop-blur-md px-6 py-4">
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
                  Access Gateway
                </span>
              </div>
              <p className="text-[11px] text-slate-400 hidden sm:block">Digital Petrol Pump Booking & Queue Management</p>
            </div>
          </button>

          <button
            onClick={() => onNavigate('/')}
            className="text-slate-400 hover:text-white transition-colors cursor-pointer flex items-center gap-1.5 text-xs font-medium"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Home</span>
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-5xl w-full mx-auto px-6 py-12 flex flex-col justify-center space-y-10">
        <div className="text-center max-w-xl mx-auto space-y-3">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-500/10 border border-blue-500/30 text-xs font-semibold text-blue-400">
            <Smartphone className="w-3.5 h-3.5" />
            <span>Select Your FuelSlot Workspace</span>
          </div>
          <h1 className="text-3xl sm:text-4xl font-extrabold text-white tracking-tight">
            Choose Your Access Portal
          </h1>
          <p className="text-sm text-slate-400">
            Each role has a dedicated login page with phone OTP verification and purpose-built toolsets.
          </p>
        </div>

        {/* 3 Portal Selection Cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {/* 1. Customer */}
          <div
            onClick={() => onNavigate('/login/customer')}
            className="bg-white rounded-3xl p-6 sm:p-7 border border-slate-200 shadow-xl hover:shadow-2xl hover:border-blue-400 transition-all text-slate-900 flex flex-col justify-between space-y-6 group cursor-pointer"
          >
            <div className="space-y-4">
              <div className="w-12 h-12 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center font-bold shadow-xs group-hover:scale-105 transition-transform">
                <User className="w-6 h-6" />
              </div>

              <div>
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-blue-600 bg-blue-50 px-2 py-0.5 rounded border border-blue-200">
                  Motorist / Driver
                </span>
                <h3 className="text-xl font-bold text-slate-900 mt-2 group-hover:text-blue-600 transition-colors">
                  Customer Login
                </h3>
                <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                  Reserve 15-minute express fuel slots, pay via 1-click UPI, receive instant QR boarding passes, and bypass petrol station queues.
                </p>
              </div>

              <div className="space-y-1.5 pt-2 border-t border-slate-100 text-xs text-slate-600">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                  <span>Interactive station radar map</span>
                </div>
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                  <span>Live booking pass & refund tracking</span>
                </div>
              </div>
            </div>

            <button
              type="button"
              className="w-full py-3 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center justify-center gap-2 shadow-sm transition-all cursor-pointer group-hover:bg-blue-700"
            >
              <span>Go to Customer Login</span>
              <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
            </button>
          </div>

          {/* 2. Attendant */}
          <div
            onClick={() => onNavigate('/login/attendant')}
            className="bg-white rounded-3xl p-6 sm:p-7 border border-slate-200 shadow-xl hover:shadow-2xl hover:border-emerald-400 transition-all text-slate-900 flex flex-col justify-between space-y-6 group cursor-pointer"
          >
            <div className="space-y-4">
              <div className="w-12 h-12 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center font-bold shadow-xs group-hover:scale-105 transition-transform">
                <QrCode className="w-6 h-6" />
              </div>

              <div>
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                  Forecourt Staff
                </span>
                <h3 className="text-xl font-bold text-slate-900 mt-2 group-hover:text-emerald-700 transition-colors">
                  Attendant Login
                </h3>
                <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                  Terminal for authorized station staff. Fast camera QR scanner, queue management, and dispenser delivery meter reconciliation.
                </p>
              </div>

              <div className="space-y-1.5 pt-2 border-t border-slate-100 text-xs text-slate-600">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  <span>Camera QR ticket scanner</span>
                </div>
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  <span>Station roster invitation verified</span>
                </div>
              </div>
            </div>

            <button
              type="button"
              className="w-full py-3 px-4 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold flex items-center justify-center gap-2 shadow-sm transition-all cursor-pointer group-hover:bg-emerald-800"
            >
              <span>Go to Attendant Login</span>
              <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
            </button>
          </div>

          {/* 3. Pump Owner */}
          <div
            onClick={() => onNavigate('/login/owner')}
            className="bg-white rounded-3xl p-6 sm:p-7 border border-slate-200 shadow-xl hover:shadow-2xl hover:border-amber-400 transition-all text-slate-900 flex flex-col justify-between space-y-6 group cursor-pointer"
          >
            <div className="space-y-4">
              <div className="w-12 h-12 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center font-bold shadow-xs group-hover:scale-105 transition-transform">
                <Building2 className="w-6 h-6" />
              </div>

              <div>
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-amber-700 bg-amber-50 px-2 py-0.5 rounded border border-amber-200">
                  Station Manager
                </span>
                <h3 className="text-xl font-bold text-slate-900 mt-2 group-hover:text-amber-700 transition-colors">
                  Pump Owner Login
                </h3>
                <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                  Forecourt operations console. Configure slot capacity, update live fuel rates, manage attendant rosters, and monitor daily T+1 bank payouts.
                </p>
              </div>

              <div className="space-y-1.5 pt-2 border-t border-slate-100 text-xs text-slate-600">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                  <span>Live bay status & fuel price overrides</span>
                </div>
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                  <span>T+1 settlement reports with UTR</span>
                </div>
              </div>
            </div>

            <button
              type="button"
              className="w-full py-3 px-4 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold flex items-center justify-center gap-2 shadow-sm transition-all cursor-pointer group-hover:bg-amber-700"
            >
              <span>Go to Owner Login</span>
              <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
            </button>
          </div>
        </div>
      </main>

      {/* Footer */}
      <footer className="border-t border-slate-800 bg-slate-950/40 text-center py-4 text-xs text-slate-500">
        FuelSlot · Secure Role-Based Access Architecture · 3 Distinct Portals
      </footer>
    </div>
  );
};
