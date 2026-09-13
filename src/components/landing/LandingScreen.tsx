import React from 'react';
import {
  Fuel,
  ArrowRight,
  ShieldCheck,
  Clock,
  Zap,
  QrCode,
  Store,
  ChevronRight,
  CheckCircle2,
  MapPin,
  Sparkles,
  Users,
  Building2,
  Shield,
  CreditCard,
  RotateCcw,
} from 'lucide-react';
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
  const [activeArea, setActiveArea] = React.useState('Anna Nagar, Chennai');
  const [selectedBrand, setSelectedBrand] = React.useState<string>('All');

  return (
    <div className="min-h-screen bg-slate-50 text-slate-800 flex flex-col justify-between selection:bg-blue-600 selection:text-white">
      {/* Header */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-30">
        <div className="max-w-[1440px] mx-auto px-6 sm:px-8 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-blue-600 flex items-center justify-center text-white shadow-xs">
              <Fuel className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-extrabold text-lg text-slate-900 tracking-tight">FuelSlot</span>
                <span className="text-[10px] font-bold uppercase tracking-wider bg-blue-50 text-blue-700 px-2 py-0.5 rounded border border-blue-200">
                  Express
                </span>
              </div>
              <p className="text-[11px] text-slate-400 hidden sm:block">Digital Petrol Pump Booking & Queue Management</p>
            </div>
          </div>

          <nav className="hidden md:flex items-center gap-6 text-xs font-semibold text-slate-600">
            <button onClick={onEnterCustomer} className="hover:text-blue-600 transition-colors cursor-pointer">
              Find Fuel
            </button>
            <button onClick={onEnterOwner} className="hover:text-blue-600 transition-colors cursor-pointer">
              Partner Stations
            </button>
            <button onClick={onEnterAttendant} className="hover:text-blue-600 transition-colors cursor-pointer">
              Attendant Portal
            </button>
            <button onClick={onEnterAdmin} className="hover:text-blue-600 transition-colors cursor-pointer">
              Network Console
            </button>
          </nav>

          <div className="flex items-center gap-3">
            <button
              onClick={onEnterOwner}
              className="text-xs font-semibold text-slate-600 hover:text-slate-900 px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 transition-colors cursor-pointer hidden sm:block"
            >
              For Pump Owners
            </button>
            <Button size="sm" onClick={onEnterCustomer} rightIcon={<ArrowRight className="w-3.5 h-3.5" />}>
              Book a Slot
            </Button>
          </div>
        </div>
      </header>

      {/* Main Hero & Content */}
      <main className="max-w-[1440px] w-full mx-auto px-6 sm:px-8 py-10 sm:py-16 flex-1 space-y-20">
        {/* Split Hero Section */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
          {/* Left Column (7/12): Core Value & Search Teaser */}
          <div className="lg:col-span-7 space-y-6">
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-blue-50 border border-blue-200 text-xs font-semibold text-blue-700">
              <span className="w-2 h-2 rounded-full bg-blue-600 animate-pulse" />
              <span>Live in Chennai: HP, IndianOil, BPCL & Shell Express Bays</span>
            </div>

            <h1 className="text-4xl sm:text-5xl lg:text-6xl font-extrabold text-slate-900 tracking-tight leading-[1.12]">
              Book your fuel slot. <br />
              <span className="text-blue-600">Skip the forecourt queue.</span>
            </h1>

            <p className="text-base sm:text-lg text-slate-600 max-w-xl leading-relaxed">
              Reserve guaranteed forecourt access at your preferred petrol pump. Arrive in your 15-minute window, show your digital QR pass at Bay 1, and get refueled without waiting behind 15 idling cars.
            </p>

            {/* Quick Filter & Search Bar Box */}
            <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-sm space-y-4 max-w-xl">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-slate-900 flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-blue-600" />
                  Select Operating Area
                </span>
                <span className="text-slate-400 font-mono-nums">18 partner stations active</span>
              </div>

              <div className="flex flex-wrap gap-2">
                {['Anna Nagar, Chennai', 'Guindy, Chennai', 'T. Nagar, Chennai', 'OMR Corridor', 'Adyar, Chennai'].map(loc => (
                  <button
                    key={loc}
                    onClick={() => setActiveArea(loc)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all cursor-pointer ${
                      activeArea === loc
                        ? 'bg-blue-600 text-white border-blue-700 shadow-xs'
                        : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {loc.split(',')[0]}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2 pt-1 border-t border-slate-100">
                <Button
                  size="lg"
                  fullWidth
                  onClick={onEnterCustomer}
                  rightIcon={<ArrowRight className="w-4 h-4" />}
                >
                  View Available Slots in {activeArea.split(',')[0]}
                </Button>
              </div>
            </div>

            {/* Trust Metrics Bar */}
            <div className="grid grid-cols-3 gap-4 pt-2 max-w-xl border-t border-slate-200 text-xs">
              <div>
                <div className="font-extrabold text-xl font-mono-nums text-slate-900">18,400+</div>
                <div className="text-slate-500 font-medium mt-0.5">Queues Skipped</div>
              </div>
              <div>
                <div className="font-extrabold text-xl font-mono-nums text-emerald-700">6.2 Mins</div>
                <div className="text-slate-500 font-medium mt-0.5">Avg Forecourt Turnaround</div>
              </div>
              <div>
                <div className="font-extrabold text-xl font-mono-nums text-blue-700">100%</div>
                <div className="text-slate-500 font-medium mt-0.5">Instant Unspent Refunds</div>
              </div>
            </div>
          </div>

          {/* Right Column (5/12): Live Boarding Pass Interactive Showcase */}
          <div className="lg:col-span-5">
            <div className="bg-white rounded-3xl border border-slate-200 shadow-xl overflow-hidden relative">
              {/* Header Ribbon */}
              <div className="bg-gradient-to-r from-blue-700 to-indigo-700 p-6 text-white space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <div className="w-7 h-7 rounded-lg bg-white/20 backdrop-blur-md flex items-center justify-center font-bold text-xs">
                      HP
                    </div>
                    <span className="font-bold text-sm">FuelSlot Express Pass</span>
                  </div>
                  <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-200 border border-emerald-400/30 text-[11px] font-bold flex items-center gap-1.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                    Forecourt Bay Reserved
                  </span>
                </div>

                <div>
                  <h3 className="text-lg font-bold">HP Fuel Station — Anna Nagar West</h3>
                  <p className="text-xs text-blue-100 mt-0.5">Plot 1204, 2nd Avenue, Chennai</p>
                </div>
              </div>

              {/* Ticket Body */}
              <div className="p-6 space-y-5 bg-white">
                <div className="grid grid-cols-2 gap-4 pb-4 border-b border-slate-100 text-xs">
                  <div>
                    <span className="text-[10px] uppercase font-bold text-slate-400 block">Slot Window</span>
                    <strong className="text-slate-900 font-mono-nums text-sm block mt-0.5">07:30 PM – 07:45 PM</strong>
                    <span className="text-[11px] text-blue-700 font-medium">Today, 13 Sep 2026</span>
                  </div>
                  <div>
                    <span className="text-[10px] uppercase font-bold text-slate-400 block">Dedicated Lane</span>
                    <strong className="text-emerald-700 font-bold text-sm block mt-0.5">Bay 1 (Express Dispenser)</strong>
                    <span className="text-[11px] text-slate-500">Zero wait guarantee</span>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4 pb-4 border-b border-slate-100 text-xs">
                  <div>
                    <span className="text-[10px] uppercase font-bold text-slate-400 block">Fuel Product</span>
                    <strong className="text-slate-900 font-semibold block mt-0.5">Petrol (MS) · 9.93 Litres</strong>
                    <span className="text-[11px] text-slate-500 font-mono-nums">Rate: ₹100.75 / Litre</span>
                  </div>
                  <div>
                    <span className="text-[10px] uppercase font-bold text-slate-400 block">Vehicle Registered</span>
                    <strong className="text-slate-900 font-mono-nums uppercase text-sm block mt-0.5">TN 09 BX 4589</strong>
                    <span className="text-[11px] text-slate-500">Mohan K.</span>
                  </div>
                </div>

                {/* Simulated QR Pass */}
                <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 flex items-center justify-between gap-4">
                  <div className="w-20 h-20 bg-white p-2 rounded-xl border border-slate-200 shadow-2xs flex items-center justify-center shrink-0">
                    <QrCode className="w-16 h-16 text-slate-900" />
                  </div>
                  <div className="min-w-0 flex-1 space-y-1">
                    <span className="text-[10px] uppercase font-bold text-blue-700 block">Single-Use Attendant QR</span>
                    <div className="text-xs font-mono-nums font-bold text-slate-900">FS-20260913-6963</div>
                    <p className="text-[11px] text-slate-500 leading-tight">
                      Scan at forecourt nozzle. Unpumped fuel balance automatically refunds to UPI.
                    </p>
                  </div>
                </div>

                <div className="pt-2 flex items-center gap-3">
                  <Button
                    size="md"
                    fullWidth
                    onClick={onEnterCustomer}
                    rightIcon={<ArrowRight className="w-4 h-4" />}
                  >
                    Test Live Booking Journey
                  </Button>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Partner Oil Marketing Companies Strip */}
        <div className="pt-6 pb-6 border-y border-slate-200 text-center space-y-4">
          <span className="text-xs uppercase font-bold tracking-widest text-slate-400 block">
            Integrated With Major Oil Marketing Companies
          </span>
          <div className="flex flex-wrap items-center justify-center gap-8 sm:gap-16">
            {[
              { name: 'Hindustan Petroleum (HPCL)', code: 'HP' },
              { name: 'IndianOil Corporation (IOCL)', code: 'IOC' },
              { name: 'Bharat Petroleum (BPCL)', code: 'BP' },
              { name: 'Shell India Mobility', code: 'SH' },
            ].map(b => (
              <div key={b.name} className="flex items-center gap-2.5 text-slate-700 font-bold text-sm">
                <span className="w-7 h-7 rounded-lg bg-blue-50 text-blue-700 flex items-center justify-center text-xs font-extrabold border border-blue-200">
                  {b.code}
                </span>
                <span>{b.name}</span>
              </div>
            ))}
          </div>
        </div>

        {/* How FuelSlot Works (4 Steps) */}
        <div className="space-y-8">
          <div className="text-center max-w-xl mx-auto space-y-2">
            <span className="text-xs font-bold uppercase tracking-wider text-blue-700">Forecourt Orchestration</span>
            <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">How FuelSlot Works</h2>
            <p className="text-xs sm:text-sm text-slate-500">
              Four frictionless steps connecting motorists, petrol pump forecourts, and attendants
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {[
              {
                step: '01',
                title: 'Locate Station & Bay',
                desc: 'View nearby pumps with real-time express slot availability and live OMC benchmark pricing.',
                icon: <Fuel className="w-5 h-5 text-blue-600" />,
              },
              {
                step: '02',
                title: 'Reserve 15-Min Window',
                desc: 'Pick your arrival time slot. Each window guarantees a dedicated dispenser bay without contention.',
                icon: <Clock className="w-5 h-5 text-blue-600" />,
              },
              {
                step: '03',
                title: 'Prepay & Get QR Pass',
                desc: 'Pay estimated amount via UPI or Card. Receive a high-security encrypted digital boarding pass.',
                icon: <QrCode className="w-5 h-5 text-blue-600" />,
              },
              {
                step: '04',
                title: 'Express Fuel & Auto-Refund',
                desc: 'Attendant scans QR, dispenses fuel immediately. Any unspent balance refunds to your account in seconds.',
                icon: <Zap className="w-5 h-5 text-blue-600" />,
              },
            ].map(item => (
              <div
                key={item.step}
                className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-4 hover:border-slate-300 hover:shadow-md transition-all"
              >
                <div className="flex items-center justify-between">
                  <div className="w-11 h-11 rounded-xl bg-blue-50 border border-blue-100 flex items-center justify-center">
                    {item.icon}
                  </div>
                  <span className="text-xs font-mono-nums font-bold text-slate-400 bg-slate-50 px-2.5 py-1 rounded-md border border-slate-100">
                    STEP {item.step}
                  </span>
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">{item.title}</h3>
                  <p className="text-xs text-slate-500 leading-relaxed mt-1.5">{item.desc}</p>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Traditional vs FuelSlot Express Comparison */}
        <div className="bg-white p-6 sm:p-8 rounded-3xl border border-slate-200 shadow-sm space-y-6">
          <div className="max-w-xl">
            <span className="text-xs font-bold uppercase tracking-wider text-blue-700">Forecourt Modernization</span>
            <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900 mt-1">
              Traditional Queueing vs. FuelSlot Express Lane
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              Why motorists and station owners choose digital slot reservations over physical bottlenecks
            </p>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-400 uppercase text-[10px]">
                  <th className="pb-3 w-1/3">Refueling Parameter</th>
                  <th className="pb-3 w-1/3 text-slate-500">Traditional Petrol Pump</th>
                  <th className="pb-3 w-1/3 text-blue-700 font-bold">FuelSlot Express Lane</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {[
                  {
                    param: 'Forecourt Wait Time',
                    old: '15 to 25 minutes in vehicle queue',
                    modern: '0 to 2 minutes (Dedicated Bay 1 access)',
                  },
                  {
                    param: 'Arrival Guarantee',
                    old: 'Unpredictable rush; queue blocking traffic',
                    modern: 'Guaranteed 15-minute scheduled window',
                  },
                  {
                    param: 'Payment Flow',
                    old: 'Cash/card machine search post-refuel',
                    modern: 'Prepaid 1-click UPI; instant QR scan verification',
                  },
                  {
                    param: 'Unpumped Tank Balance',
                    old: 'Cash change dispute or rounded bills',
                    modern: 'Automated 100% nozzle reconciliation refund to source',
                  },
                  {
                    param: 'Station Owner Throughput',
                    old: 'Congestion, idle bays during off-peak',
                    modern: 'Predictable hourly capacity; +38% forecourt volume',
                  },
                ].map((row, i) => (
                  <tr key={i} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3.5 font-bold text-slate-900">{row.param}</td>
                    <td className="py-3.5 text-slate-500">{row.old}</td>
                    <td className="py-3.5 text-blue-700 font-semibold flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                      <span>{row.modern}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* 4 User Portal Switcher Strip */}
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <span className="text-xs font-bold uppercase tracking-wider text-blue-700">All-in-One Platform</span>
              <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900 mt-0.5">Explore Tailored User Portals</h2>
              <p className="text-xs text-slate-500">Every stakeholder has a purpose-built high-performance console</p>
            </div>
            <span className="text-xs text-slate-400 font-mono-nums">Role-based simulation enabled</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            <div
              onClick={onEnterCustomer}
              className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-4 hover:border-blue-300 hover:shadow-md transition-all cursor-pointer group"
            >
              <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-700 flex items-center justify-center font-bold">
                <Users className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900 group-hover:text-blue-700 transition-colors">
                  Customer Experience
                </h3>
                <p className="text-xs text-slate-500 mt-1">
                  Discover nearby pumps, select 15-minute service windows, pay via UPI, and receive pass QR.
                </p>
              </div>
              <div className="pt-2 text-xs font-bold text-blue-700 flex items-center gap-1">
                <span>Open Customer App</span>
                <ChevronRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
              </div>
            </div>

            <div
              onClick={onEnterAttendant}
              className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-4 hover:border-blue-300 hover:shadow-md transition-all cursor-pointer group"
            >
              <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center font-bold">
                <QrCode className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900 group-hover:text-blue-700 transition-colors">
                  Forecourt Attendant
                </h3>
                <p className="text-xs text-slate-500 mt-1">
                  Camera QR ticket scanner, customer vehicle verification, bay assignment, and fueling fulfillment.
                </p>
              </div>
              <div className="pt-2 text-xs font-bold text-blue-700 flex items-center gap-1">
                <span>Open Attendant App</span>
                <ChevronRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
              </div>
            </div>

            <div
              onClick={onEnterOwner}
              className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-4 hover:border-blue-300 hover:shadow-md transition-all cursor-pointer group"
            >
              <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center font-bold">
                <Building2 className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900 group-hover:text-blue-700 transition-colors">
                  Pump Station Owner
                </h3>
                <p className="text-xs text-slate-500 mt-1">
                  Configure slot durations (10m–30m), manage staff, block maintenance intervals, and view T+1 settlements.
                </p>
              </div>
              <div className="pt-2 text-xs font-bold text-blue-700 flex items-center gap-1">
                <span>Open Station Portal</span>
                <ChevronRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
              </div>
            </div>

            <div
              onClick={onEnterAdmin}
              className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-4 hover:border-blue-300 hover:shadow-md transition-all cursor-pointer group"
            >
              <div className="w-10 h-10 rounded-xl bg-purple-50 text-purple-700 flex items-center justify-center font-bold">
                <Shield className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900 group-hover:text-blue-700 transition-colors">
                  Platform Network Admin
                </h3>
                <p className="text-xs text-slate-500 mt-1">
                  Partner station KYC onboarding approvals, network GMV analytics, and master transaction ledger audit.
                </p>
              </div>
              <div className="pt-2 text-xs font-bold text-blue-700 flex items-center gap-1">
                <span>Open Admin Console</span>
                <ChevronRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
              </div>
            </div>
          </div>
        </div>

        {/* Station Partner Onboarding Callout Banner */}
        <div className="bg-gradient-to-r from-blue-700 via-blue-800 to-indigo-800 rounded-3xl p-8 sm:p-10 text-white flex flex-col md:flex-row items-center justify-between gap-6 shadow-lg">
          <div className="space-y-2 max-w-xl">
            <span className="px-3 py-1 rounded-full bg-white/15 text-blue-100 text-xs font-semibold backdrop-blur-md inline-block">
              For Petrol Pump Dealers & Franchisees
            </span>
            <h3 className="text-2xl sm:text-3xl font-bold">Maximize your forecourt throughput</h3>
            <p className="text-sm text-blue-100 leading-relaxed">
              Join FuelSlot Express Lane network. Eliminate congestion, unlock guaranteed prepaid demand, and get automated daily bank payouts.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-center gap-3 shrink-0 w-full md:w-auto">
            <Button
              size="lg"
              variant="secondary"
              onClick={onRegisterPump}
              leftIcon={<Store className="w-4 h-4" />}
              className="w-full sm:w-auto bg-white text-blue-900 hover:bg-slate-100 font-bold"
            >
              Register Station (KYC)
            </Button>
            <Button
              size="lg"
              variant="ghost"
              onClick={onEnterOwner}
              className="w-full sm:w-auto text-white hover:bg-white/10"
            >
              Owner Demo
            </Button>
          </div>
        </div>
      </main>

      {/* Modern Enterprise Footer */}
      <footer className="bg-white border-t border-slate-200 py-10 text-xs text-slate-500">
        <div className="max-w-[1440px] mx-auto px-6 sm:px-8 space-y-8">
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-5 gap-8">
            <div className="col-span-2 space-y-3">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-blue-600 flex items-center justify-center text-white">
                  <Fuel className="w-4 h-4" />
                </div>
                <span className="font-bold text-base text-slate-900">FuelSlot</span>
              </div>
              <p className="text-xs text-slate-500 max-w-sm leading-relaxed">
                Next-generation digital queue orchestration and prepaid express bay booking platform for petroleum forecourts across India.
              </p>
              <div className="text-[11px] text-slate-400 font-mono-nums">
                Emergency Forecourt Hotline: 1800-419-SLOT (24x7)
              </div>
            </div>

            <div className="space-y-2.5">
              <span className="font-bold text-slate-900 uppercase text-[10px] tracking-wider block">Motorists</span>
              <ul className="space-y-2">
                <li><button onClick={onEnterCustomer} className="hover:text-blue-600 cursor-pointer">Find Petrol Pumps</button></li>
                <li><button onClick={onEnterCustomer} className="hover:text-blue-600 cursor-pointer">Live Fuel Rates</button></li>
                <li><button onClick={onEnterCustomer} className="hover:text-blue-600 cursor-pointer">Unspent Refunds Policy</button></li>
                <li><button onClick={onEnterCustomer} className="hover:text-blue-600 cursor-pointer">Express Lane FAQs</button></li>
              </ul>
            </div>

            <div className="space-y-2.5">
              <span className="font-bold text-slate-900 uppercase text-[10px] tracking-wider block">Dealers</span>
              <ul className="space-y-2">
                <li><button onClick={onRegisterPump} className="hover:text-blue-600 cursor-pointer">Onboard Pump</button></li>
                <li><button onClick={onEnterOwner} className="hover:text-blue-600 cursor-pointer">Station Portal</button></li>
                <li><button onClick={onEnterAttendant} className="hover:text-blue-600 cursor-pointer">Attendant Scanner</button></li>
                <li><button onClick={onEnterOwner} className="hover:text-blue-600 cursor-pointer">T+1 Bank Settlements</button></li>
              </ul>
            </div>

            <div className="space-y-2.5">
              <span className="font-bold text-slate-900 uppercase text-[10px] tracking-wider block">Coverage</span>
              <ul className="space-y-2">
                <li><span>Chennai Metropolitan</span></li>
                <li><span>Bengaluru (Coming Soon)</span></li>
                <li><span>Hyderabad (Coming Soon)</span></li>
                <li><span>Mumbai (Coming Soon)</span></li>
              </ul>
            </div>
          </div>

          <div className="pt-6 border-t border-slate-100 flex flex-col sm:flex-row items-center justify-between gap-4 text-[11px] text-slate-400">
            <span>© 2026 FuelSlot Technologies India Private Limited. All rights reserved.</span>
            <div className="flex items-center gap-6">
              <span className="hover:text-slate-600 cursor-pointer">Privacy Policy</span>
              <span className="hover:text-slate-600 cursor-pointer">Terms of Service</span>
              <span className="hover:text-slate-600 cursor-pointer">Security & Encryption</span>
              <span className="hover:text-slate-600 cursor-pointer">OMC Compliance</span>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
};
