import React from 'react';
import { Fuel, ArrowRight, ShieldCheck, Clock, Zap, QrCode, Store, ChevronRight, CheckCircle2, PlayCircle } from 'lucide-react';
import { Button } from '../common/Button';

interface LandingScreenProps {
  onEnterCustomer: () => void;
  onEnterAttendant: () => void;
  onEnterOwner: () => void;
  onEnterAdmin: () => void;
  onRegisterPump: () => void;
}

export const LandingScreen: React.FC<LandingScreenProps> = ({
  onEnterCustomer,
  onEnterAttendant,
  onEnterOwner,
  onEnterAdmin,
  onRegisterPump,
}) => {
  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col justify-between">
      {/* Top Brand Header */}
      <header className="max-w-6xl mx-auto w-full px-4 py-4 flex items-center justify-between border-b border-slate-800/80">
        <div className="flex items-center gap-2.5">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-sky-500 to-sky-700 flex items-center justify-center text-white shadow-lg shadow-sky-500/20">
            <Fuel className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-1">
              <span className="font-extrabold text-lg tracking-tight text-white font-mono-nums">Fuel</span>
              <span className="font-extrabold text-lg tracking-tight text-sky-400 font-mono-nums">Slot</span>
              <span className="text-[9px] font-bold uppercase tracking-wider bg-sky-950 text-sky-400 border border-sky-800/60 px-1.5 py-0.2 rounded ml-1">
                India
              </span>
            </div>
            <p className="text-[10px] text-slate-400 -mt-0.5">Express Forecourt Queue Management</p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={onEnterOwner}
            className="hidden sm:inline-flex text-xs font-semibold text-slate-300 hover:text-white px-3 py-1.5 rounded-lg hover:bg-slate-900 transition-colors"
          >
            Pump Owner Portal
          </button>
          <Button size="sm" onClick={onEnterCustomer}>
            Launch Customer App
          </Button>
        </div>
      </header>

      {/* Main Hero Container */}
      <main className="max-w-4xl mx-auto px-4 py-10 sm:py-16 text-center space-y-8 flex-1 flex flex-col justify-center">
        {/* Badge Pill */}
        <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-slate-900 border border-slate-800 text-xs text-sky-400 font-semibold mx-auto shadow-md">
          <span className="w-2 h-2 rounded-full bg-sky-400 animate-ping" />
          <span>Live in Chennai: HP, IndianOil, BPCL & Shell Stations</span>
        </div>

        {/* Primary Headline & Emotional Message */}
        <div className="space-y-4 max-w-2xl mx-auto">
          <h1 className="text-4xl sm:text-6xl font-black text-white tracking-tight leading-[1.1]">
            Book your fuel. <br />
            <span className="bg-gradient-to-r from-sky-400 via-sky-300 to-amber-400 bg-clip-text text-transparent">
              Skip the queue.
            </span>
          </h1>
          <p className="text-sm sm:text-base text-slate-300 leading-relaxed font-normal">
            Reserve a convenient time at your preferred fuel station and get served without the wait.
            Your time matters.
          </p>
        </div>

        {/* Primary Action Row */}
        <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
          <Button
            size="lg"
            onClick={onEnterCustomer}
            rightIcon={<ArrowRight className="w-5 h-5" />}
            className="w-full sm:w-auto shadow-xl shadow-sky-500/20"
          >
            Find a Fuel Station
          </Button>

          <Button
            size="lg"
            variant="secondary"
            onClick={onRegisterPump}
            leftIcon={<Store className="w-5 h-5 text-amber-400" />}
            className="w-full sm:w-auto"
          >
            Register Petrol Pump
          </Button>
        </div>

        {/* Interactive 4-Step Product Visualizer */}
        <div className="pt-8">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-left">
            {[
              {
                step: '01',
                title: 'Find Station',
                desc: 'Locate nearby HP, BPCL, IOCL or Shell forecourts with open express bays.',
                icon: <Fuel className="w-5 h-5 text-sky-400" />,
              },
              {
                step: '02',
                title: 'Book Time Slot',
                desc: 'Choose a 15-min window and lock your guaranteed dispenser slot.',
                icon: <Clock className="w-5 h-5 text-amber-400" />,
              },
              {
                step: '03',
                title: 'Digital QR Pass',
                desc: 'Receive an express boarding pass with single-use security token.',
                icon: <QrCode className="w-5 h-5 text-purple-400" />,
              },
              {
                step: '04',
                title: 'Express Fueling',
                desc: 'Attendant scans QR, dispenses fuel, and unspent funds refund instantly.',
                icon: <Zap className="w-5 h-5 text-emerald-400" />,
              },
            ].map(item => (
              <div key={item.step} className="surface-card p-4 rounded-2xl border-slate-800 space-y-2 relative overflow-hidden">
                <div className="flex items-center justify-between">
                  <div className="w-9 h-9 rounded-xl bg-slate-900 border border-slate-800 flex items-center justify-center">
                    {item.icon}
                  </div>
                  <span className="text-[10px] font-mono-nums font-bold text-slate-500">{item.step}</span>
                </div>
                <h3 className="text-sm font-bold text-white">{item.title}</h3>
                <p className="text-xs text-slate-400 leading-snug">{item.desc}</p>
              </div>
            ))}
          </div>
        </div>

        {/* Role Quick Launcher for Prototype Reviewers */}
        <div className="surface-card p-4 rounded-2xl border-slate-800/90 max-w-xl mx-auto w-full text-left space-y-3">
          <div className="flex items-center justify-between border-b border-slate-800 pb-2">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
              Direct Role Entry (Demo Mode)
            </span>
            <span className="text-[11px] text-sky-400 font-medium">All 4 Roles Ready</span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <button
              onClick={onEnterCustomer}
              className="p-2.5 rounded-xl bg-slate-900/90 hover:bg-slate-850 border border-slate-800 text-center transition-all group"
            >
              <span className="text-xs font-bold text-sky-400 group-hover:text-sky-300 block">Customer</span>
              <span className="text-[10px] text-slate-400">Book & QR</span>
            </button>

            <button
              onClick={onEnterAttendant}
              className="p-2.5 rounded-xl bg-slate-900/90 hover:bg-slate-850 border border-slate-800 text-center transition-all group"
            >
              <span className="text-xs font-bold text-amber-400 group-hover:text-amber-300 block">Attendant</span>
              <span className="text-[10px] text-slate-400">Scanner UI</span>
            </button>

            <button
              onClick={onEnterOwner}
              className="p-2.5 rounded-xl bg-slate-900/90 hover:bg-slate-850 border border-slate-800 text-center transition-all group"
            >
              <span className="text-xs font-bold text-emerald-400 group-hover:text-emerald-300 block">Pump Owner</span>
              <span className="text-[10px] text-slate-400">Slots & Staff</span>
            </button>

            <button
              onClick={onEnterAdmin}
              className="p-2.5 rounded-xl bg-slate-900/90 hover:bg-slate-850 border border-slate-800 text-center transition-all group"
            >
              <span className="text-xs font-bold text-purple-400 group-hover:text-purple-300 block">Platform Admin</span>
              <span className="text-[10px] text-slate-400">Approvals & GMV</span>
            </button>
          </div>
        </div>
      </main>

      {/* Footer */}
      <footer className="max-w-6xl mx-auto w-full px-4 py-4 text-center text-xs text-slate-500 border-t border-slate-800/80">
        <p>© 2026 FuelSlot Technologies Inc. · Next-Generation Mobility Infrastructure</p>
      </footer>
    </div>
  );
};
