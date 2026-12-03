// src/components/common/GuidedJourneyModal.tsx — Interactive End-to-End Guided Journey Simulator
import React from 'react';
import {
  X,
  Play,
  RotateCcw,
  Zap,
  Check,
} from 'lucide-react';
import { storageService } from '../../services/storage';
import { Booking } from '../../types';
import { Button } from './Button';

interface GuidedJourneyModalProps {
  isOpen: boolean;
  onClose: () => void;
  onNavigateToBooking: (bookingId: string) => void;
  onNavigateToAttendant: (booking: Booking) => void;
}

const STEPS = [
  {
    step: 1,
    title: '1. Reserve Express Bay Slot',
    actor: 'Customer / Motorist',
    desc: 'Select HP Anna Nagar, 10:00 AM – 10:15 AM slot, and authorize ₹2,000 Petrol prepayment.',
    badge: 'CONFIRMED',
  },
  {
    step: 2,
    title: '2. Check-In & Arrive at Forecourt',
    actor: 'Customer / GPS Geofence',
    desc: 'Motorist arrives at Station Bay 1 and signals arrival to attendant.',
    badge: 'ARRIVING',
  },
  {
    step: 3,
    title: '3. Scan QR Boarding Pass',
    actor: 'Forecourt Attendant (Bay 1)',
    desc: 'Attendant Ramesh Babu scans customer QR code with the high-contrast POS scanner.',
    badge: 'FUELING',
  },
  {
    step: 4,
    title: '4. Reconcile Dispenser Meter',
    actor: 'Nozzle Dispenser',
    desc: 'Vehicle tank fills up to ₹1,850 (17.98L). Unspent prepaid balance is ₹150.',
    badge: 'COMPLETED',
  },
  {
    step: 5,
    title: '5. Instant Auto-Refund & Receipt',
    actor: 'FuelSlot Escrow Engine',
    desc: '₹150 is refunded back to source instantly. Digital tax invoice generated.',
    badge: 'REFUNDED',
  },
];

export const GuidedJourneyModal: React.FC<GuidedJourneyModalProps> = ({
  isOpen,
  onClose,
  onNavigateToBooking,
  onNavigateToAttendant,
}) => {
  const [currentStep, setCurrentStep] = React.useState<number>(1);
  const [activeBooking, setActiveBooking] = React.useState<Booking | null>(() => storageService.getBookings()[0] || null);
  const [isSimulating, setIsSimulating] = React.useState(false);

  if (!isOpen) return null;

  // Execute single step
  const executeStep = async (stepNumber: number) => {
    const pump = storageService.getPumps()[0];
    let b = activeBooking;

    if (stepNumber === 1) {
      if (!pump) return;
      // Create new fresh booking
      b = await storageService.createBooking({
        pump,
        date: new Date().toISOString().slice(0, 10),
        timeSlot: '10:00 AM – 10:15 AM',
        fuelType: 'petrol',
        estimatedAmount: 2000,
        customerName: 'Guest Customer',
        vehicleNumber: '',
        paymentMethod: 'UPI',
      });
      setActiveBooking(b);
      setCurrentStep(2);
    } else if (stepNumber === 2 && b) {
      await storageService.updateBookingStatus(b.id, 'ARRIVING');
      b = storageService.getBookingById(b.id) || b;
      setActiveBooking(b);
      setCurrentStep(3);
    } else if (stepNumber === 3 && b) {
      await storageService.updateBookingStatus(b.id, 'FUELING');
      b = storageService.getBookingById(b.id) || b;
      setActiveBooking(b);
      setCurrentStep(4);
    } else if (stepNumber === 4 && b) {
      b = (await storageService.completeFueling(b.id, 1850, 'Ramesh Babu (Bay 1)')) || b;
      setActiveBooking(b);
      setCurrentStep(5);
    } else if (stepNumber === 5 && b) {
      onNavigateToBooking(b.id);
      onClose();
    }
  };

  // Run full automated walkthrough
  const handleRunFullSimulation = async () => {
    setIsSimulating(true);
    const pump = storageService.getPumps()[0];
    if (!pump) {
      setIsSimulating(false);
      return;
    }

    // Step 1: Create
    setCurrentStep(1);
    const b = await storageService.createBooking({
      pump,
      date: new Date().toISOString().slice(0, 10),
      timeSlot: '10:00 AM – 10:15 AM',
      fuelType: 'petrol',
      estimatedAmount: 2000,
      customerName: 'Guest Customer',
      vehicleNumber: '',
      paymentMethod: 'UPI',
    });
    setActiveBooking(b);

    await new Promise(r => setTimeout(r, 1200));

    // Step 2: Arriving
    setCurrentStep(2);
    await storageService.updateBookingStatus(b.id, 'ARRIVING');

    await new Promise(r => setTimeout(r, 1200));

    // Step 3: Fueling
    setCurrentStep(3);
    await storageService.updateBookingStatus(b.id, 'FUELING');

    await new Promise(r => setTimeout(r, 1200));

    // Step 4: Dispensed
    setCurrentStep(4);
    const completed = await storageService.completeFueling(b.id, 1850, 'Ramesh Babu (Bay 1 Express)');
    if (completed) setActiveBooking(completed);

    await new Promise(r => setTimeout(r, 1200));

    // Step 5: Completed
    setCurrentStep(5);
    setIsSimulating(false);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-xl w-full overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="p-5 border-b border-slate-100 flex items-center justify-between bg-gradient-to-r from-blue-900 to-slate-900 text-white">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-blue-600/30 border border-blue-400/30 flex items-center justify-center text-blue-300">
              <Zap className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold">End-to-End Forecourt Journey Simulator</h3>
              <p className="text-[11px] text-blue-200">Automated lifecycle test: Booking → Attendant POS → Auto-Refund</p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 text-blue-200 hover:text-white rounded-lg hover:bg-white/10 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Steps Visual Progress */}
        <div className="p-5 sm:p-6 overflow-y-auto space-y-4">
          <div className="flex items-center justify-between bg-slate-50 p-3 rounded-xl border border-slate-200 text-xs">
            <span className="text-slate-600 font-semibold">Simulation Mode:</span>
            <div className="flex items-center gap-2">
              <button
                disabled={isSimulating}
                onClick={handleRunFullSimulation}
                className="px-3 py-1.5 rounded-lg bg-blue-600 text-white font-bold flex items-center gap-1.5 hover:bg-blue-700 transition-colors cursor-pointer disabled:opacity-50 text-[11px] shadow-xs"
              >
                <Play className="w-3.5 h-3.5 fill-white" />
                <span>{isSimulating ? 'Simulating...' : '1-Click Auto Run'}</span>
              </button>
              <button
                onClick={() => {
                  storageService.resetDemoData();
                  setCurrentStep(1);
                  setActiveBooking(null);
                }}
                className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer text-[11px] font-semibold"
                title="Reset simulation data"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Stepper Cards */}
          <div className="space-y-2.5">
            {STEPS.map((step) => {
              const isPassed = currentStep > step.step;
              const isCurrent = currentStep === step.step;

              return (
                <div
                  key={step.step}
                  className={`p-3.5 rounded-xl border transition-all flex items-start justify-between gap-3 ${
                    isPassed
                      ? 'bg-emerald-50/50 border-emerald-200 text-slate-800'
                      : isCurrent
                      ? 'bg-blue-50/60 border-blue-300 ring-1 ring-blue-400/40 text-slate-900'
                      : 'bg-white border-slate-200 opacity-60'
                  }`}
                >
                  <div className="flex items-start gap-3">
                    <div
                      className={`w-7 h-7 rounded-lg flex items-center justify-center font-bold text-xs shrink-0 mt-0.5 ${
                        isPassed
                          ? 'bg-emerald-600 text-white'
                          : isCurrent
                          ? 'bg-blue-600 text-white animate-pulse'
                          : 'bg-slate-100 text-slate-500'
                      }`}
                    >
                      {isPassed ? <Check className="w-4 h-4" /> : step.step}
                    </div>

                    <div>
                      <div className="flex items-center gap-2">
                        <h4 className="text-xs font-bold text-slate-900">{step.title}</h4>
                        <span className="text-[9px] uppercase font-bold px-1.5 py-0.2 rounded bg-slate-200 text-slate-700">
                          {step.actor}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 mt-0.5 leading-relaxed">{step.desc}</p>
                    </div>
                  </div>

                  {isCurrent && !isSimulating && (
                    <Button
                      size="sm"
                      onClick={() => executeStep(step.step)}
                      className="shrink-0 text-[11px] py-1 px-3"
                    >
                      {step.step === 5 ? 'View Receipt' : 'Step Next'}
                    </Button>
                  )}
                </div>
              );
            })}
          </div>

          {/* Active Booking Summary Badge */}
          {activeBooking && (
            <div className="p-3 bg-slate-900 text-white rounded-xl text-xs space-y-1 font-mono-nums">
              <div className="flex items-center justify-between">
                <span className="text-blue-400 font-bold">{activeBooking.id}</span>
                <span className="text-emerald-400 font-bold">{activeBooking.bookingStatus}</span>
              </div>
              <div className="text-slate-300 text-[11px]">
                {activeBooking.pumpName} · {activeBooking.vehicleNumber} · Prepaid ₹{activeBooking.totalPaid}
                {activeBooking.refundAmount ? ` (Refund ₹${activeBooking.refundAmount})` : ''}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="p-4 bg-slate-50 border-t border-slate-200 flex items-center justify-between text-xs">
          <span className="text-slate-500">Step {currentStep} of 5</span>
          <div className="flex items-center gap-2">
            {activeBooking && (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  onNavigateToAttendant(activeBooking);
                  onClose();
                }}
              >
                Open in Attendant POS
              </Button>
            )}
            <Button
              size="sm"
              onClick={() => {
                if (activeBooking) onNavigateToBooking(activeBooking.id);
                onClose();
              }}
            >
              Done / Close
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
};
