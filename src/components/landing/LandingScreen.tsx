import React from 'react';
import { Fuel, ArrowRight, ShieldCheck, Clock, Zap, QrCode, Store, ChevronRight, CheckCircle2 } from 'lucide-react';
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
    <div className="min-h-screen bg-slate-50 text-slate-800 flex flex-col justify-between">
      {/* Header */}
      <header className="bg-white border-b border-slate-200">
        <div className="max-w-6xl mx-auto px-4 py-3.5 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-blue-600 flex items-center justify-center text-white shadow-xs">
              <Fuel className="w-4 h-4" />
            </div>
            <div>
              <span className="font-extrabold text-base text-slate-900 tracking-tight">FuelSlot</span>
              <span className="text-[10px] font-bold uppercase tracking-wider bg-blue-50 text-blue-700 px-1.5 py-0.5 rounded border border-blue-200 ml-1.5">
                India
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <button
              onClick={onEnterOwner}
              className="text-xs font-semibold text-slate-600 hover:text-slate-900 px-3 py-1.5 rounded-lg transition-colors cursor-pointer hidden sm:block"
            >
              For Pump Owners
            </button>
            <Button size="sm" onClick={onEnterCustomer}>
              Book a Slot
            </Button>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <main className="max-w-6xl mx-auto px-4 py-12 sm:py-20 flex-1 space-y-16">
        <div className="max-w-3xl mx-auto text-center space-y-5">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-50 border border-blue-200 text-xs font-semibold text-blue-700">
            <span className="w-2 h-2 rounded-full bg-blue-600" />
            <span>Live across Chennai: HP, IndianOil, BPCL & Shell Stations</span>
          </div>

          <h1 className="text-4xl sm:text-5xl lg:text-6xl font-extrabold text-slate-900 tracking-tight leading-tight">
            Book your fuel. <br />
            <span className="text-blue-600">Skip the queue.</span>
          </h1>

          <p className="text-base sm:text-lg text-slate-600 max-w-2xl mx-auto leading-relaxed">
            Reserve a guaranteed express bay at your preferred petrol pump. Arrive on time, scan your digital pass, and get fueled without forecourt waiting.
          </p>

          <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
            <Button
              size="lg"
              onClick={onEnterCustomer}
              rightIcon={<ArrowRight className="w-4 h-4" />}
              className="w-full sm:w-auto shadow-sm"
            >
              Find a Petrol Pump
            </Button>

            <Button
              size="lg"
              variant="secondary"
              onClick={onRegisterPump}
              leftIcon={<Store className="w-4 h-4 text-slate-600" />}
              className="w-full sm:w-auto"
            >
              Register Your Station
            </Button>
          </div>
        </div>

        {/* Partner Oil Brands Strip */}
        <div className="pt-4 border-t border-slate-200 text-center space-y-3">
          <span className="text-xs uppercase font-bold tracking-wider text-slate-400">
            Authorized Partner Networks
          </span>
          <div className="flex flex-wrap items-center justify-center gap-8 sm:gap-14 opacity-80">
            {['Hindustan Petroleum', 'IndianOil Corporation', 'Bharat Petroleum', 'Shell India'].map(b => (
              <span key={b} className="text-sm font-bold text-slate-700 tracking-tight">
                {b}
              </span>
            ))}
          </div>
        </div>

        {/* 4-Step Process Section */}
        <div className="space-y-6">
          <div className="text-center max-w-lg mx-auto">
            <h2 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">How FuelSlot Works</h2>
            <p className="text-xs sm:text-sm text-slate-500 mt-1">Four simple steps to seamless forecourt service</p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              {
                step: '01',
                title: 'Find Station',
                desc: 'Locate partner stations near your route with open express bays.',
                icon: <Fuel className="w-5 h-5 text-blue-600" />,
              },
              {
                step: '02',
                title: 'Select Slot',
                desc: 'Choose a 15-minute time window that fits your schedule.',
                icon: <Clock className="w-5 h-5 text-blue-600" />,
              },
              {
                step: '03',
                title: 'Digital Pass',
                desc: 'Prepay securely and receive a single-use express QR boarding pass.',
                icon: <QrCode className="w-5 h-5 text-blue-600" />,
              },
              {
                step: '04',
                title: 'Fast Fueling',
                desc: 'Attendant scans your code, fuels, and unspent funds refund instantly.',
                icon: <Zap className="w-5 h-5 text-blue-600" />,
              },
            ].map(item => (
              <div key={item.step} className="bg-white p-5 rounded-xl border border-slate-200 shadow-xs space-y-3">
                <div className="flex items-center justify-between">
                  <div className="w-10 h-10 rounded-lg bg-blue-50 flex items-center justify-center">
                    {item.icon}
                  </div>
                  <span className="text-xs font-mono-nums font-bold text-slate-400">{item.step}</span>
                </div>
                <h3 className="text-sm font-bold text-slate-900">{item.title}</h3>
                <p className="text-xs text-slate-500 leading-relaxed">{item.desc}</p>
              </div>
            ))}
          </div>
        </div>

        {/* Portal Links Card for testing */}
        <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Experience FuelSlot Portals</h3>
              <p className="text-xs text-slate-500">Explore interfaces tailored for customers, attendants, owners, and admins</p>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <button
              onClick={onEnterCustomer}
              className="p-3.5 rounded-xl bg-slate-50 hover:bg-blue-50 hover:border-blue-200 border border-slate-200 text-left transition-all cursor-pointer"
            >
              <span className="text-xs font-bold text-slate-900 block">Customer App</span>
              <span className="text-[11px] text-slate-500 mt-0.5 block">Book fuel & view passes</span>
            </button>

            <button
              onClick={onEnterAttendant}
              className="p-3.5 rounded-xl bg-slate-50 hover:bg-blue-50 hover:border-blue-200 border border-slate-200 text-left transition-all cursor-pointer"
            >
              <span className="text-xs font-bold text-slate-900 block">Attendant App</span>
              <span className="text-[11px] text-slate-500 mt-0.5 block">Scan passes & dispense</span>
            </button>

            <button
              onClick={onEnterOwner}
              className="p-3.5 rounded-xl bg-slate-50 hover:bg-blue-50 hover:border-blue-200 border border-slate-200 text-left transition-all cursor-pointer"
            >
              <span className="text-xs font-bold text-slate-900 block">Pump Owner</span>
              <span className="text-[11px] text-slate-500 mt-0.5 block">Slots, staff & revenue</span>
            </button>

            <button
              onClick={onEnterAdmin}
              className="p-3.5 rounded-xl bg-slate-50 hover:bg-blue-50 hover:border-blue-200 border border-slate-200 text-left transition-all cursor-pointer"
            >
              <span className="text-xs font-bold text-slate-900 block">Platform Admin</span>
              <span className="text-[11px] text-slate-500 mt-0.5 block">Approvals & platform GMV</span>
            </button>
          </div>
        </div>
      </main>

      {/* Clean Footer */}
      <footer className="bg-white border-t border-slate-200 py-6 text-center text-xs text-slate-500">
        <div className="max-w-6xl mx-auto px-4 flex flex-col sm:flex-row items-center justify-between gap-2">
          <span>© 2026 FuelSlot Technologies Inc. All rights reserved.</span>
          <div className="flex items-center gap-4 text-slate-500">
            <span>Privacy Policy</span>
            <span>Terms of Service</span>
            <span>Support: 1800-419-SLOT</span>
          </div>
        </div>
      </footer>
    </div>
  );
};
