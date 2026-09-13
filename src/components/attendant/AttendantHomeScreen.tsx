import React from 'react';
import { QrCode, CheckCircle2, AlertCircle, ChevronRight } from 'lucide-react';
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
      setSearchError('Booking ID not found. Verify characters or scan QR code.');
    }
  };

  const arrivingBookings = bookings.filter(b => b.bookingStatus === 'ARRIVING' || b.bookingStatus === 'CONFIRMED');
  const completedBookings = bookings.filter(b => b.bookingStatus === 'COMPLETED');

  return (
    <div className="space-y-5 pb-28 max-w-lg mx-auto px-4 pt-5">
      {/* Station Forecourt Header */}
      <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-blue-50 text-blue-700 font-bold text-sm flex items-center justify-center border border-blue-200">
            RB
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-bold text-slate-900">Ramesh Babu</h2>
              <span className="w-2 h-2 rounded-full bg-emerald-500" />
            </div>
            <p className="text-xs text-slate-500">HP Fuel Station · Bay 1 Express Lane</p>
          </div>
        </div>

        <span className="text-xs bg-slate-100 text-slate-700 px-2.5 py-1 rounded font-mono-nums font-semibold border border-slate-200">
          Shift A
        </span>
      </div>

      {/* Metrics Row */}
      <div className="grid grid-cols-4 gap-2 text-center text-xs">
        <div className="bg-white p-2.5 rounded-xl border border-slate-200 shadow-xs">
          <span className="text-[10px] uppercase font-semibold text-slate-400 block">Total</span>
          <span className="text-lg font-bold text-slate-900 font-mono-nums mt-0.5 block">{stats.total}</span>
        </div>
        <div className="bg-white p-2.5 rounded-xl border border-slate-200 shadow-xs">
          <span className="text-[10px] uppercase font-semibold text-amber-600 block">Arriving</span>
          <span className="text-lg font-bold text-amber-600 font-mono-nums mt-0.5 block">{stats.arriving}</span>
        </div>
        <div className="bg-white p-2.5 rounded-xl border border-slate-200 shadow-xs">
          <span className="text-[10px] uppercase font-semibold text-blue-600 block">Upcoming</span>
          <span className="text-lg font-bold text-blue-600 font-mono-nums mt-0.5 block">{stats.upcoming}</span>
        </div>
        <div className="bg-white p-2.5 rounded-xl border border-slate-200 shadow-xs">
          <span className="text-[10px] uppercase font-semibold text-emerald-600 block">Done</span>
          <span className="text-lg font-bold text-emerald-600 font-mono-nums mt-0.5 block">{stats.completed}</span>
        </div>
      </div>

      {/* Prominent Action: Scan QR */}
      <button
        onClick={onOpenScanner}
        className="w-full py-4 px-5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-base flex items-center justify-center gap-3 shadow-md active:scale-[0.99] transition-all cursor-pointer"
      >
        <div className="w-8 h-8 rounded-lg bg-white/20 flex items-center justify-center">
          <QrCode className="w-5 h-5" />
        </div>
        <span>Scan Customer QR Pass</span>
      </button>

      {/* Manual Booking ID Lookup */}
      <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs">
        <form onSubmit={handleManualSearch} className="space-y-2">
          <div className="flex items-center justify-between text-xs">
            <label className="font-semibold text-slate-700">Manual Booking Lookup</label>
            <span className="text-slate-400 text-[11px]">If QR pass is unreadable</span>
          </div>

          <div className="flex gap-2">
            <input
              type="text"
              value={manualIdInput}
              onChange={(e) => setManualIdInput(e.target.value)}
              placeholder="e.g. FS-20260913-4821"
              className="flex-1 bg-slate-50 border border-slate-300 rounded-lg px-3 py-2 text-xs font-mono-nums font-semibold uppercase text-slate-900 focus:outline-none focus:border-blue-600 focus:bg-white"
            />
            <Button size="sm" type="submit">Verify</Button>
          </div>

          {searchError && (
            <p className="text-xs text-red-600 flex items-center gap-1 mt-1">
              <AlertCircle className="w-3.5 h-3.5" />
              <span>{searchError}</span>
            </p>
          )}
        </form>
      </div>

      {/* Queue */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-xs uppercase font-bold tracking-wider text-slate-600">
            Vehicles Expected in Bay ({arrivingBookings.length})
          </h3>
          <span className="text-xs text-slate-500 font-mono-nums">Bay 1</span>
        </div>

        <div className="space-y-2">
          {arrivingBookings.map(b => (
            <div
              key={b.id}
              onClick={() => onOpenFueling(b)}
              className="bg-white p-3.5 rounded-xl border border-slate-200 hover:border-blue-500 shadow-xs cursor-pointer flex items-center justify-between gap-3 group transition-all"
            >
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-lg bg-blue-50 border border-blue-200 text-blue-700 flex items-center justify-center font-bold text-xs font-mono-nums">
                  {b.fuelType === 'petrol' ? 'MS' : b.fuelType === 'diesel' ? 'HSD' : 'XP'}
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-slate-900 font-mono-nums uppercase">{b.vehicleNumber}</span>
                    <StatusBadge status={b.bookingStatus} size="sm" />
                  </div>
                  <div className="text-xs text-slate-500 flex items-center gap-2 mt-0.5">
                    <span>{b.customerName}</span>
                    <span>·</span>
                    <span className="font-mono-nums text-slate-700 font-medium">{b.timeSlot}</span>
                  </div>
                </div>
              </div>

              <div className="text-right">
                <div className="text-xs font-bold text-slate-900 font-mono-nums">₹{b.estimatedAmount}</div>
                <span className="text-[11px] text-blue-700 font-semibold flex items-center gap-0.5 justify-end mt-0.5 group-hover:translate-x-0.5 transition-transform">
                  Process <ChevronRight className="w-3 h-3" />
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Completed Today Feed */}
      <div className="space-y-2 pt-3 border-t border-slate-200">
        <h3 className="text-xs uppercase font-bold tracking-wider text-slate-500">
          Recently Completed ({completedBookings.length})
        </h3>
        <div className="space-y-1.5">
          {completedBookings.slice(0, 3).map(b => (
            <div key={b.id} className="p-2.5 rounded-lg bg-white border border-slate-200 flex items-center justify-between text-xs shadow-2xs">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                <div>
                  <span className="font-mono-nums text-slate-900 font-bold uppercase">{b.vehicleNumber}</span>
                  <span className="text-slate-400 text-[10px] ml-2">{b.completedAt || 'Today'}</span>
                </div>
              </div>
              <div className="text-right font-mono-nums">
                <span className="font-bold text-slate-900">₹{b.actualAmount || b.estimatedAmount}</span>
                {b.refundAmount && b.refundAmount > 0 && (
                  <span className="text-[10px] text-emerald-700 block">₹{b.refundAmount} ref</span>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
