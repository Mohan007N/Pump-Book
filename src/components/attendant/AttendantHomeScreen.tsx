import React from 'react';
import { QrCode, Search, Clock, Fuel, CheckCircle2, AlertCircle, ArrowRight, UserCheck, ShieldCheck, ChevronRight } from 'lucide-react';
import { Booking } from '../../types';
import { storageService } from '../../services/storage';
import { StatusBadge } from '../common/StatusBadge';
import { Button } from '../common/Button';

interface AttendantHomeScreenProps {
  onOpenScanner: () => void;
  onOpenFueling: (booking: Booking) => void;
}

export const AttendantHomeScreen: React.FC<AttendantHomeScreenProps> = ({
  onOpenScanner,
  onOpenFueling,
}) => {
  const [stats, setStats] = React.useState({ total: 0, upcoming: 0, arriving: 0, completed: 0 });
  const [bookings, setBookings] = React.useState<Booking[]>([]);
  const [manualIdInput, setManualIdInput] = React.useState('');
  const [searchError, setSearchError] = React.useState('');

  React.useEffect(() => {
    const load = () => {
      setBookings(storageService.getBookings());
      setStats(storageService.getAttendantStats());
    };
    load();
    return storageService.subscribe(load);
  }, []);

  const handleManualSearch = (e: React.FormEvent) => {
    e.preventDefault();
    setSearchError('');
    const found = storageService.getBookingById(manualIdInput.trim());
    if (found) {
      onOpenFueling(found);
    } else {
      setSearchError('Booking ID not found. Check digits or scan QR code.');
    }
  };

  const arrivingBookings = bookings.filter(b => b.bookingStatus === 'ARRIVING' || b.bookingStatus === 'CONFIRMED');
  const completedBookings = bookings.filter(b => b.bookingStatus === 'COMPLETED');

  return (
    <div className="space-y-5 pb-28 max-w-lg mx-auto px-4 pt-3">
      {/* Top Attendant Badge */}
      <div className="bg-gradient-to-r from-slate-900 to-slate-850 p-4 rounded-2xl border border-slate-800 shadow-xl flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-amber-500/20 border border-amber-500/40 flex items-center justify-center text-amber-400 font-bold text-lg">
            RB
          </div>
          <div>
            <div className="flex items-center gap-1.5">
              <span className="text-xs uppercase font-bold text-amber-400">Forecourt Master</span>
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            </div>
            <h2 className="text-base font-bold text-white">Ramesh Babu</h2>
            <p className="text-xs text-slate-400">HP Fuel Station · Bay 1 (Express Slot)</p>
          </div>
        </div>

        <span className="text-xs bg-slate-950 px-2.5 py-1 rounded-lg border border-slate-800 font-mono-nums font-bold text-slate-300">
          Shift A
        </span>
      </div>

      {/* Today's Service Metrics Bar */}
      <div className="grid grid-cols-4 gap-2 text-center text-xs">
        <div className="surface-card p-2.5 rounded-xl border-slate-800">
          <span className="text-[10px] uppercase font-bold text-slate-400 block">Total</span>
          <span className="text-lg font-bold text-white font-mono-nums mt-0.5 block">{stats.total}</span>
        </div>
        <div className="surface-card p-2.5 rounded-xl border-slate-800">
          <span className="text-[10px] uppercase font-bold text-amber-400 block">Arriving</span>
          <span className="text-lg font-bold text-amber-400 font-mono-nums mt-0.5 block">{stats.arriving}</span>
        </div>
        <div className="surface-card p-2.5 rounded-xl border-slate-800">
          <span className="text-[10px] uppercase font-bold text-sky-400 block">Upcoming</span>
          <span className="text-lg font-bold text-sky-400 font-mono-nums mt-0.5 block">{stats.upcoming}</span>
        </div>
        <div className="surface-card p-2.5 rounded-xl border-slate-800">
          <span className="text-[10px] uppercase font-bold text-emerald-400 block">Done</span>
          <span className="text-lg font-bold text-emerald-400 font-mono-nums mt-0.5 block">{stats.completed}</span>
        </div>
      </div>

      {/* HUGE PRIMARY ACTION: SCAN QR PASS */}
      <button
        onClick={onOpenScanner}
        className="w-full py-5 px-6 rounded-2xl bg-gradient-to-r from-sky-600 via-sky-500 to-sky-600 hover:from-sky-500 hover:to-sky-400 text-white font-extrabold text-base sm:text-lg flex items-center justify-center gap-3 shadow-2xl shadow-sky-600/30 border border-sky-400/40 active:scale-[0.98] transition-all"
      >
        <div className="w-10 h-10 rounded-xl bg-white/20 flex items-center justify-center">
          <QrCode className="w-6 h-6" />
        </div>
        <div className="text-left">
          <div className="leading-tight">Scan Customer QR</div>
          <div className="text-xs font-normal text-sky-100">Validate booking & start dispenser</div>
        </div>
      </button>

      {/* Manual Booking Lookup Fallback */}
      <div className="surface-card p-3.5 rounded-xl border-slate-800">
        <form onSubmit={handleManualSearch} className="space-y-2">
          <div className="flex items-center justify-between">
            <label className="text-xs font-bold text-slate-400 uppercase tracking-wider">
              Manual Booking ID Entry
            </label>
            <span className="text-[10px] text-slate-500">If QR cannot be scanned</span>
          </div>

          <div className="flex gap-2">
            <input
              type="text"
              value={manualIdInput}
              onChange={(e) => setManualIdInput(e.target.value)}
              placeholder="e.g. FS-20260913-4821"
              className="flex-1 bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs font-mono-nums font-semibold uppercase text-white placeholder-slate-600 focus:outline-none focus:border-sky-500"
            />
            <Button size="sm" type="submit">Verify</Button>
          </div>

          {searchError && (
            <p className="text-xs text-red-400 flex items-center gap-1 mt-1">
              <AlertCircle className="w-3.5 h-3.5" />
              <span>{searchError}</span>
            </p>
          )}
        </form>
      </div>

      {/* Arriving Now Forecourt Queue */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between">
          <h3 className="text-xs uppercase font-bold tracking-wider text-slate-400">
            Active Vehicles in Queue ({arrivingBookings.length})
          </h3>
          <span className="text-[11px] text-amber-400 font-semibold animate-pulse">Live</span>
        </div>

        <div className="space-y-2">
          {arrivingBookings.map(b => (
            <div
              key={b.id}
              onClick={() => onOpenFueling(b)}
              className="surface-card surface-card-hover p-3.5 rounded-xl cursor-pointer border-slate-800 flex items-center justify-between gap-3 group transition-all"
            >
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-lg bg-sky-500/10 border border-sky-500/30 flex items-center justify-center text-sky-400 font-mono-nums font-bold text-xs">
                  {b.fuelType === 'petrol' ? 'MS' : b.fuelType === 'diesel' ? 'HSD' : 'XP'}
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-white font-mono-nums uppercase">{b.vehicleNumber}</span>
                    <StatusBadge status={b.bookingStatus} size="sm" />
                  </div>
                  <div className="text-xs text-slate-400 flex items-center gap-2 mt-0.5">
                    <span>{b.customerName}</span>
                    <span>·</span>
                    <span className="font-mono-nums text-amber-400">{b.timeSlot}</span>
                  </div>
                </div>
              </div>

              <div className="text-right">
                <div className="text-xs font-bold text-white font-mono-nums">₹{b.estimatedAmount}</div>
                <span className="text-[10px] text-sky-400 font-semibold flex items-center gap-0.5 justify-end mt-0.5 group-hover:translate-x-0.5 transition-transform">
                  Process <ChevronRight className="w-3 h-3" />
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Completed Today Feed */}
      <div className="space-y-2 pt-2 border-t border-slate-800">
        <h3 className="text-xs uppercase font-bold tracking-wider text-slate-400">
          Recently Completed ({completedBookings.length})
        </h3>
        <div className="space-y-1.5">
          {completedBookings.slice(0, 3).map(b => (
            <div key={b.id} className="p-2.5 rounded-xl bg-slate-950/50 border border-slate-800 flex items-center justify-between text-xs">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                <div>
                  <span className="font-mono-nums text-slate-300 font-bold uppercase">{b.vehicleNumber}</span>
                  <span className="text-slate-500 text-[10px] ml-2">{b.completedAt || 'Today'}</span>
                </div>
              </div>
              <div className="text-right font-mono-nums">
                <span className="font-bold text-white">₹{b.actualAmount || b.estimatedAmount}</span>
                {b.refundAmount && b.refundAmount > 0 && (
                  <span className="text-[10px] text-emerald-400 block">-₹{b.refundAmount} ref</span>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
