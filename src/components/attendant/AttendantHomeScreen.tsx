import React from 'react';
import { QrCode, AlertCircle, RefreshCw, AlertTriangle, ChevronRight, CheckCircle2 } from 'lucide-react';
import { Booking, PumpStation } from '../../types';
import { api } from '../../services/api';
import { wsClient } from '../../services/websocket';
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
  const user = api.getStoredUser();
  const assignedPumpId: string | undefined = user?.pumpId || undefined;
  const attendantName = user?.name || 'Forecourt Attendant';
  const attendantInitials = attendantName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w: string) => w[0].toUpperCase())
    .join('') || 'AT';

  const [station, setStation] = React.useState<PumpStation | null>(null);
  const [bookings, setBookings] = React.useState<Booking[]>([]);
  const [manualIdInput, setManualIdInput] = React.useState('');
  const [searchError, setSearchError] = React.useState('');
  const [fetchError, setFetchError] = React.useState<string | null>(null);
  const [isRefreshing, setIsRefreshing] = React.useState(false);
  const [isSearching, setIsSearching] = React.useState(false);

  // Fetch live queue from backend database
  const fetchLiveQueue = React.useCallback(async (showSpin = false) => {
    if (!assignedPumpId) {
      setBookings([]);
      return;
    }
    if (showSpin) setIsRefreshing(true);
    try {
      const [queueData, allData] = await Promise.allSettled([
        api.getForecourtQueue(assignedPumpId),
        api.getBookings(),
      ]);

      const mergedMap = new Map<string, Booking>();
      if (allData.status === 'fulfilled' && Array.isArray(allData.value)) {
        for (const b of allData.value) {
          if (b.pumpId === assignedPumpId) mergedMap.set(b.id, b);
        }
      }
      if (queueData.status === 'fulfilled' && Array.isArray(queueData.value)) {
        for (const b of queueData.value) {
          mergedMap.set(b.id, b);
        }
      }
      setBookings(Array.from(mergedMap.values()));

      if (queueData.status === 'rejected' && allData.status === 'rejected') {
        const reason = queueData.reason instanceof Error ? queueData.reason.message : 'Unable to sync forecourt queue.';
        setFetchError(reason);
      } else {
        setFetchError(null);
      }
    } catch (err) {
      setFetchError(err instanceof Error ? err.message : 'Unable to sync forecourt queue.');
    } finally {
      if (showSpin) {
        setTimeout(() => setIsRefreshing(false), 400);
      }
    }
  }, [assignedPumpId]);

  React.useEffect(() => {
    if (!assignedPumpId) return;
    api.getPumpById(assignedPumpId)
      .then(p => setStation(p))
      .catch(() => {});
  }, [assignedPumpId]);

  React.useEffect(() => {
    fetchLiveQueue();
    if (!assignedPumpId) return;

    const unsubForecourt = wsClient.subscribe(`forecourt:${assignedPumpId}`, () => {
      fetchLiveQueue();
    });
    const unsubQueue = wsClient.subscribe(`queue:${assignedPumpId}`, () => {
      fetchLiveQueue();
    });

    const interval = setInterval(() => {
      fetchLiveQueue();
    }, 8000);

    return () => {
      unsubForecourt();
      unsubQueue();
      clearInterval(interval);
    };
  }, [assignedPumpId, fetchLiveQueue]);

  const handleManualSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const id = manualIdInput.trim();
    if (!id) return;
    setSearchError('');
    setIsSearching(true);

    try {
      const foundRemote = await api.getBookingById(id);
      if (foundRemote) {
        onOpenFueling(foundRemote);
        return;
      }
      setSearchError('Booking ID not found.');
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : 'Booking ID not found or belongs to another station.');
    } finally {
      setIsSearching(false);
    }
  };

  if (!assignedPumpId) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="bg-white p-8 rounded-2xl border border-slate-200 max-w-md w-full text-center space-y-3 shadow-xs">
          <AlertTriangle className="w-10 h-10 text-amber-500 mx-auto" />
          <h2 className="text-lg font-bold text-slate-900">Station Assignment Required</h2>
          <p className="text-xs text-slate-500 leading-relaxed">
            Your attendant account is not currently linked to an approved petrol station. Ask your station owner to invite your phone number under Forecourt Staff.
          </p>
        </div>
      </div>
    );
  }

  const stats = {
    total: bookings.length,
    upcoming: bookings.filter(b => b.bookingStatus === 'CONFIRMED').length,
    arriving: bookings.filter(b => ['ARRIVING', 'ARRIVED', 'QR_VALIDATED', 'FUELING'].includes(b.bookingStatus)).length,
    completed: bookings.filter(b => b.bookingStatus === 'COMPLETED').length,
  };

  const stationLabel = station?.name || assignedPumpId;
  const arrivingBookings = bookings.filter(b =>
    ['ARRIVING', 'ARRIVED', 'QR_VALIDATED', 'FUELING', 'CONFIRMED'].includes(b.bookingStatus)
  );
  const completedBookings = bookings.filter(b => b.bookingStatus === 'COMPLETED');

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col lg:flex-row text-slate-800">
      {/* Desktop Sidebar (Visible on >= 1024px) */}
      <aside className="hidden lg:flex w-64 bg-white border-r border-slate-200 p-6 shrink-0 flex-col justify-between">
        <div className="space-y-6">
          {/* Attendant Profile Card */}
          <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 space-y-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-blue-600 text-white font-bold text-sm flex items-center justify-center shadow-xs">
                {attendantInitials}
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <h3 className="text-sm font-bold text-slate-900 truncate">{attendantName}</h3>
                  <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
                </div>
                <span className="text-[11px] text-slate-500 block truncate">{stationLabel}</span>
              </div>
            </div>
            <div className="pt-2 border-t border-slate-200 flex items-center justify-between text-xs">
              <span className="text-slate-500 font-medium">Station ID:</span>
              <strong className="text-blue-700 font-semibold font-mono-nums truncate max-w-[120px]">{assignedPumpId}</strong>
            </div>
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-500 font-medium">Shift:</span>
              <span className="bg-slate-200 text-slate-700 px-2 py-0.5 rounded text-[10px] font-bold">Shift A</span>
            </div>
          </div>

          {/* Navigation Links */}
          <nav className="space-y-1">
            <div className="px-3 py-2 text-xs font-bold uppercase tracking-wider text-slate-400">Forecourt Actions</div>
            <button
              onClick={onOpenScanner}
              className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-xs font-bold bg-blue-600 text-white shadow-xs hover:bg-blue-700 transition-all cursor-pointer"
            >
              <QrCode className="w-4 h-4" />
              <span>Launch QR Scanner</span>
            </button>

            <div className="pt-3 space-y-1">
              <button className="w-full flex items-center gap-3 px-3.5 py-2 rounded-xl text-xs font-semibold bg-blue-50 text-blue-700">
                <span>Active Queue</span>
                <span className="ml-auto bg-blue-200 text-blue-900 text-[10px] font-bold px-1.5 py-0.2 rounded-full">
                  {arrivingBookings.length}
                </span>
              </button>
              <button className="w-full flex items-center gap-3 px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:text-slate-900 hover:bg-slate-100">
                <span>Completed Shift</span>
                <span className="ml-auto text-slate-400 text-xs font-mono-nums">{stats.completed}</span>
              </button>
            </div>
          </nav>
        </div>

        <div className="pt-4 border-t border-slate-200 text-xs text-slate-500">
          <div className="flex items-center justify-between">
            <span>Terminal Status</span>
            <span className="text-emerald-700 font-bold flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-emerald-500" /> Online
            </span>
          </div>
          <div className="text-[11px] text-slate-400 mt-1">Dispenser Meter Sync Active</div>
        </div>
      </aside>

      {/* Main Forecourt Area (Expands naturally across desktop) */}
      <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full space-y-6 pb-28 lg:pb-12">
        {/* Mobile Forecourt Header (Visible only on < 1024px) */}
        <div className="lg:hidden bg-white p-4 rounded-2xl border border-slate-200 shadow-xs flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-700 font-bold text-sm flex items-center justify-center border border-blue-200">
              {attendantInitials}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-bold text-slate-900">{attendantName}</h2>
                <span className="w-2 h-2 rounded-full bg-emerald-500" />
              </div>
              <p className="text-xs text-slate-500">{stationLabel}</p>
            </div>
          </div>
          <span className="text-xs bg-slate-100 text-slate-700 px-2.5 py-1 rounded-md font-semibold border border-slate-200 font-mono-nums">
            {assignedPumpId}
          </span>
        </div>

        {fetchError && (
          <div className="bg-red-50 border border-red-200 text-red-800 px-4 py-3 rounded-xl flex items-center justify-between text-xs">
            <span>{fetchError}</span>
            <Button size="sm" variant="secondary" onClick={() => fetchLiveQueue(true)}>Retry</Button>
          </div>
        )}

        {/* Desktop Top Title */}
        <div className="hidden lg:flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Today's Forecourt Service Terminal</h1>
            <p className="text-sm text-slate-500 mt-0.5">Live queue dispatcher, vehicle slot verification, and dispenser completion</p>
          </div>
          <div className="flex items-center gap-2.5">
            <button
              onClick={() => fetchLiveQueue(true)}
              disabled={isRefreshing}
              className="px-3 py-2 rounded-xl bg-white border border-slate-200 text-slate-600 hover:text-slate-900 shadow-2xs text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-all"
              title="Sync forecourt queue from database"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-blue-600 ${isRefreshing ? 'animate-spin' : ''}`} />
              <span>{isRefreshing ? 'Syncing...' : 'Sync Queue'}</span>
            </button>
            <Button size="md" onClick={onOpenScanner} leftIcon={<QrCode className="w-4 h-4" />}>
              Scan Customer QR Pass
            </Button>
          </div>
        </div>

        {/* 4 KPI Metric Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-xs">
            <span className="text-[11px] uppercase font-bold text-slate-400 block">Total Bookings Today</span>
            <span className="text-2xl sm:text-3xl font-extrabold text-slate-900 font-mono-nums mt-1 block">{stats.total}</span>
            <span className="text-xs text-slate-500 mt-1 block">Scheduled for Bay 1</span>
          </div>

          <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-xs">
            <span className="text-[11px] uppercase font-bold text-amber-600 block">Arriving at Bay</span>
            <span className="text-2xl sm:text-3xl font-extrabold text-amber-600 font-mono-nums mt-1 block">{stats.arriving}</span>
            <span className="text-xs text-amber-700 font-medium mt-1 block">Next within 15 mins</span>
          </div>

          <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-xs">
            <span className="text-[11px] uppercase font-bold text-blue-600 block">Upcoming Slots</span>
            <span className="text-2xl sm:text-3xl font-extrabold text-blue-600 font-mono-nums mt-1 block">{stats.upcoming}</span>
            <span className="text-xs text-slate-500 mt-1 block">Evening peak reservations</span>
          </div>

          <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-xs">
            <span className="text-[11px] uppercase font-bold text-emerald-600 block">Completed</span>
            <span className="text-2xl sm:text-3xl font-extrabold text-emerald-600 font-mono-nums mt-1 block">{stats.completed}</span>
            <span className="text-xs text-emerald-700 font-medium mt-1 block">Avg 5.8 mins turnaround</span>
          </div>
        </div>

        {/* Action Row on Desktop: Left Scanner Card, Right Manual Lookup */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          {/* Large Scanner Trigger Card */}
          <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-6 shadow-xs flex flex-col justify-between">
            <div>
              <span className="text-[10px] font-bold uppercase tracking-wider text-blue-700 bg-blue-50 px-2.5 py-1 rounded-full border border-blue-200 inline-block mb-2">
                Primary Action
              </span>
              <h3 className="text-lg font-bold text-slate-900">Arrived Vehicle Pass Verification</h3>
              <p className="text-xs sm:text-sm text-slate-500 mt-1 max-w-md">
                Point camera at customer's digital boarding pass to validate time window, fuel allocation, and authorize nozzle.
              </p>
            </div>

            <div className="pt-4">
              <button
                onClick={onOpenScanner}
                className="w-full sm:w-auto px-6 py-3.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-sm flex items-center justify-center gap-3 shadow-sm active:scale-[0.99] transition-all cursor-pointer"
              >
                <QrCode className="w-5 h-5" />
                <span>Launch Camera Scanner</span>
              </button>
            </div>
          </div>

          {/* Manual Lookup Card */}
          <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-6 shadow-xs flex flex-col justify-between space-y-4">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Manual Booking Lookup</h3>
              <p className="text-xs text-slate-500 mt-0.5">Use if customer screen is cracked or camera cannot focus</p>
            </div>

            <form onSubmit={handleManualSearch} className="space-y-3">
              <div className="flex gap-2">
                <input
                  type="text"
                  value={manualIdInput}
                  onChange={(e) => setManualIdInput(e.target.value)}
                  placeholder="e.g. FS-20260913-4821"
                  className="flex-1 bg-slate-50 border border-slate-300 rounded-xl px-3.5 py-2.5 text-xs font-mono-nums font-bold uppercase text-slate-900 focus:outline-none focus:border-blue-600 focus:bg-white"
                />
                <Button size="md" type="submit" isLoading={isSearching}>Verify Pass</Button>
              </div>

              {searchError && (
                <p className="text-xs text-red-600 flex items-center gap-1.5">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  <span>{searchError}</span>
                </p>
              )}
            </form>
          </div>
        </div>

        {/* Live Arriving Vehicles Queue (Desktop Table / Mobile Cards) */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-slate-900">Forecourt Queue — {stationLabel} ({arrivingBookings.length})</h2>
              <p className="text-xs text-slate-500">Verified bookings ready for QR scan & fueling</p>
            </div>
            <span className="text-xs font-semibold text-blue-700 bg-blue-50 px-2.5 py-1 rounded-md border border-blue-200">
              Live Forecourt Sync
            </span>
          </div>

          {/* Desktop Table for Queue */}
          <div className="hidden md:block bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase font-bold tracking-wider text-[11px]">
                  <th className="py-3.5 px-5">Vehicle Number</th>
                  <th className="py-3.5 px-5">Customer</th>
                  <th className="py-3.5 px-5">Time Slot</th>
                  <th className="py-3.5 px-5">Product</th>
                  <th className="py-3.5 px-5">Prepaid Amount</th>
                  <th className="py-3.5 px-5">Status</th>
                  <th className="py-3.5 px-5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {arrivingBookings.map((b) => (
                  <tr
                    key={b.id}
                    onClick={() => onOpenFueling(b)}
                    className="hover:bg-slate-50/80 cursor-pointer transition-colors group"
                  >
                    <td className="py-3.5 px-5 font-mono-nums">
                      <span className="text-sm font-bold text-slate-900 uppercase block group-hover:text-blue-600 transition-colors">
                        {b.vehicleNumber}
                      </span>
                      <span className="text-[11px] text-slate-400">{b.id}</span>
                    </td>
                    <td className="py-3.5 px-5 font-medium text-slate-700">
                      {b.customerName}
                    </td>
                    <td className="py-3.5 px-5 font-mono-nums font-semibold text-blue-700">
                      {b.timeSlot}
                    </td>
                    <td className="py-3.5 px-5">
                      <span className="capitalize font-bold text-slate-800 block">{b.fuelType}</span>
                      <span className="text-[11px] text-slate-400 font-mono-nums">~{b.estimatedLitres} L</span>
                    </td>
                    <td className="py-3.5 px-5 font-mono-nums font-bold text-slate-900 text-sm">
                      ₹{b.estimatedAmount}
                    </td>
                    <td className="py-3.5 px-5">
                      <StatusBadge status={b.bookingStatus} size="sm" />
                    </td>
                    <td className="py-3.5 px-5 text-right">
                      <Button size="sm" rightIcon={<ChevronRight className="w-3.5 h-3.5" />}>
                        Start Fueling
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile Cards for Queue (< 768px) */}
          <div className="md:hidden space-y-2.5">
            {arrivingBookings.map((b) => (
              <div
                key={b.id}
                onClick={() => onOpenFueling(b)}
                className="bg-white p-4 rounded-xl border border-slate-200 hover:border-blue-500 shadow-xs cursor-pointer flex items-center justify-between gap-3 group transition-all"
              >
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-blue-50 border border-blue-200 text-blue-700 flex items-center justify-center font-bold text-xs font-mono-nums">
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
                  <span className="text-[11px] text-blue-700 font-bold flex items-center gap-0.5 justify-end mt-0.5">
                    Start <ChevronRight className="w-3 h-3" />
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Recently Completed Feed */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs uppercase font-bold tracking-wider text-slate-500">
              Completed Fueling Visits ({completedBookings.length})
            </h3>
            <span className="text-xs text-slate-400">Shift Log</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {completedBookings.slice(0, 6).map((b) => (
              <div key={b.id} className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between text-xs">
                <div className="flex items-center gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <div>
                    <span className="font-mono-nums text-slate-900 font-bold uppercase block">{b.vehicleNumber}</span>
                    <span className="text-slate-400 text-[10px]">{b.completedAt || 'Today'} · {b.fuelType}</span>
                  </div>
                </div>
                <div className="text-right font-mono-nums">
                  <span className="font-bold text-slate-900 block">₹{b.actualAmount || b.estimatedAmount}</span>
                  {b.refundAmount && b.refundAmount > 0 && (
                    <span className="text-[10px] text-emerald-700 font-semibold block">₹{b.refundAmount} ref</span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      </main>
    </div>
  );
};
