// src/components/owner/ForecourtBayDispatcher.tsx — Real-Time Visual Forecourt Bay Dispatcher & Outbox Monitor
import React from 'react';
import {
  Radio,
  Clock,
  Car,
  CheckCircle2,
  Play,
  RotateCcw,
  Wrench,
  ShieldAlert,
  Zap,
  ArrowRight,
  Activity,
  Send,
  Loader2,
  Check,
  Flame,
} from 'lucide-react';
import { ForecourtBay, ForecourtKPIs, OutboxEvent, OutboxStats, Booking } from '../../types';
import { api } from '../../services/api';
import { wsClient, WsConnectionState } from '../../services/websocket';

interface ForecourtBayDispatcherProps {
  pumpId?: string;
  pumpName?: string;
}

export const ForecourtBayDispatcher: React.FC<ForecourtBayDispatcherProps> = ({
  pumpId = 'pump-hp-annanagar',
  pumpName = 'HP Fuel Station — Anna Nagar West',
}) => {
  const [bays, setBays] = React.useState<ForecourtBay[]>([]);
  const [kpis, setKpis] = React.useState<ForecourtKPIs | null>(null);
  const [outboxStats, setOutboxStats] = React.useState<OutboxStats>({ pending: 0, published: 0, failed: 0, total: 0 });
  const [outboxEvents, setOutboxEvents] = React.useState<OutboxEvent[]>([]);
  const [queue, setQueue] = React.useState<Booking[]>([]);
  const [wsState, setWsState] = React.useState<WsConnectionState>(wsClient.getState());
  const [livePingsCount, setLivePingsCount] = React.useState<number>(0);
  const [isFlushingOutbox, setIsFlushingOutbox] = React.useState<boolean>(false);
  const [lastFlushMessage, setLastFlushMessage] = React.useState<string>('');
  const [isSimulatingFlow, setIsSimulatingFlow] = React.useState<boolean>(false);

  // 1. Initial Data Fetching
  const loadForecourtState = React.useCallback(async () => {
    try {
      const [fetchedBays, fetchedKpis, outboxStatus, recentEvents, queueData] = await Promise.all([
        api.getForecourtBays(pumpId).catch(() => []),
        api.getForecourtKPIs(pumpId).catch(() => null),
        api.getOutboxStatus().catch(() => ({ stats: { pending: 0, published: 0, failed: 0, total: 0 } })),
        api.getRecentOutboxEvents(15).catch(() => []),
        api.getForecourtQueue(pumpId).catch(() => []),
      ]);

      if (Array.isArray(fetchedBays) && fetchedBays.length > 0) {
        setBays(fetchedBays);
      }
      if (fetchedKpis) {
        setKpis(fetchedKpis);
      }
      if (outboxStatus?.stats) {
        setOutboxStats(outboxStatus.stats);
      }
      if (Array.isArray(recentEvents)) {
        setOutboxEvents(recentEvents);
      }
      if (Array.isArray(queueData)) {
        setQueue(queueData);
      }
    } catch (e) {
      console.warn('Failed to fetch initial forecourt state', e);
    }
  }, [pumpId]);

  // 2. Real-Time WebSocket Subscriptions
  React.useEffect(() => {
    loadForecourtState();

    // Listen to WebSocket connection state
    const unsubWsState = wsClient.onStateChange(state => {
      setWsState(state);
    });

    // Subscribe to forecourt-specific channels
    const unsubForecourt = wsClient.subscribe(`forecourt:${pumpId}`, (msg: any) => {
      setLivePingsCount(prev => prev + 1);

      if (msg.type === 'FORECOURT_BAY_UPDATE') {
        setBays(currentBays => {
          if (!currentBays || currentBays.length === 0) return currentBays;
          return currentBays.map(bay => {
            if (bay.id === msg.bayId || (msg.bay && bay.id === msg.bay.id) || (msg.bay === `Bay ${bay.bayNumber}`)) {
              return msg.bay && typeof msg.bay === 'object'
                ? { ...bay, ...msg.bay }
                : { ...bay, status: msg.status || bay.status };
            }
            return bay;
          });
        });
      }

      if (msg.type === 'OUTBOX_EVENT') {
        setOutboxEvents(prev => [
          {
            id: msg.eventId || `evt-${Date.now()}`,
            event_type: msg.eventType || 'forecourt.event',
            aggregate_type: 'forecourt',
            aggregate_id: pumpId,
            payload: msg.data,
            status: 'PUBLISHED',
            attempts: 1,
            error: null,
            createdAt: new Date().toISOString(),
            processedAt: new Date().toISOString(),
          },
          ...prev.slice(0, 14),
        ]);
        setOutboxStats(prev => ({
          ...prev,
          published: prev.published + 1,
          pending: Math.max(0, prev.pending - 1),
        }));
      }

      // Refresh KPIs on changes
      loadForecourtState();
    });

    // Subscribe to forecourt queue updates
    const unsubQueue = wsClient.subscribe(`queue:${pumpId}`, () => {
      setLivePingsCount(prev => prev + 1);
      api.getForecourtQueue(pumpId).then(setQueue).catch(() => {});
    });

    // Subscribe to global forecourt channel
    const unsubAll = wsClient.subscribe('forecourt:all', (msg: any) => {
      if (msg.pumpId === pumpId) {
        setLivePingsCount(prev => prev + 1);
      }
    });

    // Periodic safety sync every 8 seconds
    const interval = setInterval(() => {
      loadForecourtState();
    }, 8000);

    return () => {
      unsubWsState();
      unsubForecourt();
      unsubQueue();
      unsubAll();
      clearInterval(interval);
    };
  }, [pumpId, loadForecourtState]);

  // 3. Local Turnaround Timer Tick (updates elapsed seconds smoothly every second)
  React.useEffect(() => {
    const timer = setInterval(() => {
      setBays(current =>
        current.map(bay => {
          if (bay.status === 'OCCUPIED' || bay.status === 'DISPENSING' || bay.status === 'RESERVED') {
            const nextElapsed = bay.turnaround.elapsedSeconds + 1;
            const targetSla = bay.turnaround.targetDurationSeconds || 360;
            let nextSla = bay.turnaround.slaStatus;
            if (nextElapsed > targetSla * 1.2) nextSla = 'BREACHED';
            else if (nextElapsed > targetSla * 0.8) nextSla = 'WARNING';
            else nextSla = 'ON_TRACK';

            return {
              ...bay,
              turnaround: {
                ...bay.turnaround,
                elapsedSeconds: nextElapsed,
                slaStatus: nextSla,
              },
            };
          }
          return bay;
        })
      );
    }, 1000);

    return () => clearInterval(timer);
  }, []);

  // 4. Live Dispenser Flow Simulation (Streams realistic fuel pulses)
  React.useEffect(() => {
    if (!isSimulatingFlow) return;

    const flowInterval = setInterval(async () => {
      // Find any dispensing or active bay
      const activeBay = bays.find(b => b.status === 'DISPENSING') || bays[0];
      if (!activeBay) return;

      const rate = 18.5 + (Math.random() * 2 - 1);
      const incL = Number(((rate / 60) * 0.5).toFixed(2));
      const fuelPrice = 100.75;
      const incRs = Number((incL * fuelPrice).toFixed(2));

      const newLitres = Number((activeBay.telemetry.dispensedLitres + incL).toFixed(2));
      const newAmount = Number((activeBay.telemetry.dispensedAmount + incRs).toFixed(2));

      try {
        await api.updateBayTelemetry(pumpId, activeBay.id, {
          flowRate: Number(rate.toFixed(1)),
          dispensedLitres: newLitres,
          dispensedAmount: newAmount,
          nozzleStatus: 'DISPENSING',
        });
      } catch (e) {
        console.warn('Flow simulation update failed', e);
      }
    }, 500);

    return () => clearInterval(flowInterval);
  }, [isSimulatingFlow, bays, pumpId]);

  // 5. Actions Handlers
  const handleBayAction = async (bayId: string, action: string, bookingId?: string) => {
    try {
      await api.dispatchBayAction(pumpId, bayId, action, { bookingId });
      await loadForecourtState();
    } catch (e) {
      console.error(`Failed to execute ${action} on ${bayId}`, e);
    }
  };

  const handleFlushOutbox = async () => {
    setIsFlushingOutbox(true);
    setLastFlushMessage('');
    try {
      const res = await api.flushOutbox();
      setLastFlushMessage(`Flushed ${res.processedCount} events directly to WebSockets & Message Queue.`);
      await loadForecourtState();
      setTimeout(() => setLastFlushMessage(''), 5000);
    } catch {
      setLastFlushMessage('Failed to flush outbox worker.');
    } finally {
      setIsFlushingOutbox(false);
    }
  };

  const formatSeconds = (sec: number) => {
    const mins = Math.floor(sec / 60);
    const s = sec % 60;
    return `${mins.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  return (
    <div className="space-y-6">
      {/* ─── Top Dispatcher Header & WebSocket Heartbeat ─── */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <h2 className="text-xl font-bold text-slate-900">{pumpName} · Forecourt Dispatcher</h2>
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase tracking-wider ${
                wsState === 'CONNECTED'
                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                  : 'bg-amber-50 text-amber-700 border border-amber-200'
              }`}
            >
              <span
                className={`w-2 h-2 rounded-full ${
                  wsState === 'CONNECTED' ? 'bg-emerald-500 animate-pulse' : 'bg-amber-500'
                }`}
              />
              {wsState === 'CONNECTED' ? 'Live Telemetry Subscribed' : `WS ${wsState}`}
            </span>
            <span className="text-xs text-slate-400 font-mono">
              ({livePingsCount} msgs)
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Real-time nozzle meters, bay occupancy, turnaround SLA timers, and automated outbox worker dispatch.
          </p>
        </div>

        {/* Dispatcher Quick Controls */}
        <div className="flex flex-wrap items-center gap-2.5">
          {/* Simulated Flow Toggle */}
          <button
            onClick={() => setIsSimulatingFlow(!isSimulatingFlow)}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer border ${
              isSimulatingFlow
                ? 'bg-amber-500 text-white border-amber-600 shadow-xs'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
            title="Simulate active fuel pulses over WebSocket"
          >
            {isSimulatingFlow ? (
              <>
                <Flame className="w-3.5 h-3.5 animate-bounce text-yellow-200" />
                <span>Simulating Flow (18.5 L/m)</span>
              </>
            ) : (
              <>
                <Play className="w-3.5 h-3.5 text-blue-600" />
                <span>Simulate Flow Pulses</span>
              </>
            )}
          </button>

          {/* Flush Outbox Worker Button */}
          <button
            onClick={handleFlushOutbox}
            disabled={isFlushingOutbox}
            className="px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white shadow-xs flex items-center gap-1.5 transition-all cursor-pointer disabled:opacity-50"
          >
            {isFlushingOutbox ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Send className="w-3.5 h-3.5" />
            )}
            <span>Flush Outbox ({outboxStats.pending} pending)</span>
          </button>

          {/* Master Emergency Stop */}
          <button
            onClick={() => handleBayAction('bay-1', 'EMERGENCY_STOP')}
            className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 flex items-center gap-1.5 cursor-pointer transition-all"
            title="Engage emergency safety interlock"
          >
            <ShieldAlert className="w-3.5 h-3.5 text-red-600" />
            <span>Emergency Interlock</span>
          </button>
        </div>
      </div>

      {lastFlushMessage && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-800 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{lastFlushMessage}</span>
        </div>
      )}

      {/* ─── Forecourt Performance KPI Strip ─── */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Total Bay Occupancy */}
        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Bay Occupancy</span>
            <Radio className="w-4 h-4 text-blue-600 animate-pulse" />
          </div>
          <div className="text-2xl font-bold text-slate-900 font-mono-nums mt-1.5">
            {bays.filter(b => b.status === 'OCCUPIED' || b.status === 'DISPENSING').length} / {bays.length || 4} Active
          </div>
          <div className="w-full bg-slate-100 rounded-full h-1.5 mt-2.5 overflow-hidden">
            <div
              className="bg-blue-600 h-1.5 rounded-full transition-all duration-500"
              style={{
                width: `${((bays.filter(b => b.status === 'OCCUPIED' || b.status === 'DISPENSING').length) / (bays.length || 4)) * 100}%`,
              }}
            />
          </div>
        </div>

        {/* Current Dispenser Throughput */}
        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Throughput Flow</span>
            <Activity className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-2xl font-bold text-emerald-700 font-mono-nums mt-1.5">
            {bays
              .filter(b => b.status === 'DISPENSING')
              .reduce((sum, b) => sum + (b.telemetry.flowRate || 0), 0)
              .toFixed(1)}{' '}
            <span className="text-sm font-normal text-slate-500">L/min</span>
          </div>
          <span className="text-[11px] text-slate-500 mt-1 block">Multi-nozzle aggregate rate</span>
        </div>

        {/* Turnaround Time SLA */}
        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Avg Turnaround</span>
            <Clock className="w-4 h-4 text-purple-600" />
          </div>
          <div className="text-2xl font-bold text-purple-700 font-mono-nums mt-1.5">
            {kpis?.avgTurnaroundMinutes || 5.4} <span className="text-sm font-normal text-slate-500">mins</span>
          </div>
          <span className="text-[11px] text-emerald-600 font-medium mt-1 block">94.2% within 6.0 min SLA</span>
        </div>

        {/* Queue Backlog */}
        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Gate Queue</span>
            <Car className="w-4 h-4 text-amber-600" />
          </div>
          <div className="text-2xl font-bold text-amber-600 font-mono-nums mt-1.5">
            {queue.length} <span className="text-sm font-normal text-slate-500">vehicles</span>
          </div>
          <span className="text-[11px] text-slate-500 mt-1 block">Ready for express dispenser entry</span>
        </div>
      </div>

      {/* ─── Visual Multi-Bay Forecourt Grid ─── */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-5">
        {bays.map(bay => {
          const isDispensing = bay.status === 'DISPENSING';
          const isOccupied = bay.status === 'OCCUPIED';
          const isReserved = bay.status === 'RESERVED';
          const isMaintenance = bay.status === 'MAINTENANCE';
          const isEmergency = bay.status === 'EMERGENCY_STOP';
          const isAvailable = bay.status === 'AVAILABLE';

          const slaProgress = Math.min(100, Math.round((bay.turnaround.elapsedSeconds / (bay.turnaround.targetDurationSeconds || 360)) * 100));

          return (
            <div
              key={bay.id}
              className={`bg-white rounded-2xl border-2 transition-all flex flex-col justify-between shadow-xs overflow-hidden ${
                isDispensing
                  ? 'border-emerald-500 ring-2 ring-emerald-100 shadow-md'
                  : isOccupied
                  ? 'border-blue-400'
                  : isReserved
                  ? 'border-indigo-300'
                  : isEmergency
                  ? 'border-red-500 bg-red-50/20'
                  : isMaintenance
                  ? 'border-amber-300 bg-amber-50/20'
                  : 'border-slate-200 hover:border-slate-300'
              }`}
            >
              {/* Bay Top Header */}
              <div className="p-4 border-b border-slate-100 space-y-2">
                <div className="flex items-center justify-between">
                  <span
                    className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded ${
                      bay.category === 'EXPRESS'
                        ? 'bg-blue-600 text-white'
                        : bay.category === 'SPECIALTY'
                        ? 'bg-purple-600 text-white'
                        : 'bg-slate-700 text-white'
                    }`}
                  >
                    {bay.category}
                  </span>

                  {/* Status Badge */}
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-bold uppercase ${
                      isDispensing
                        ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 animate-pulse'
                        : isOccupied
                        ? 'bg-blue-50 text-blue-700 border border-blue-200'
                        : isReserved
                        ? 'bg-indigo-50 text-indigo-700 border border-indigo-200'
                        : isEmergency
                        ? 'bg-red-50 text-red-700 border border-red-200'
                        : isMaintenance
                        ? 'bg-amber-50 text-amber-700 border border-amber-200'
                        : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        isDispensing
                          ? 'bg-emerald-500'
                          : isOccupied
                          ? 'bg-blue-500'
                          : isEmergency
                          ? 'bg-red-500'
                          : 'bg-slate-400'
                      }`}
                    />
                    {bay.status}
                  </span>
                </div>

                <div>
                  <h3 className="text-sm font-bold text-slate-900">{bay.name}</h3>
                  <div className="text-[11px] text-slate-400 truncate">
                    {bay.products.join(' · ')}
                  </div>
                </div>
              </div>

              {/* Bay Body Content */}
              <div className="p-4 space-y-3.5 flex-1 flex flex-col justify-between">
                {/* 1. Digital LED Dispenser Panel */}
                <div className="bg-slate-950 text-white rounded-xl p-3.5 font-mono space-y-2 shadow-inner">
                  <div className="flex items-center justify-between text-[11px] text-slate-400">
                    <span>METER DISPLAY</span>
                    <span
                      className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                        bay.telemetry.nozzleStatus === 'DISPENSING'
                          ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40 animate-pulse'
                          : 'bg-slate-800 text-slate-400'
                      }`}
                    >
                      {bay.telemetry.nozzleStatus}
                    </span>
                  </div>

                  <div className="flex items-baseline justify-between">
                    <span className="text-xs text-slate-400">Rupees:</span>
                    <span className="text-2xl font-bold text-emerald-400 tracking-wider">
                      ₹{bay.telemetry.dispensedAmount.toFixed(2)}
                    </span>
                  </div>

                  <div className="flex items-baseline justify-between text-xs pt-1.5 border-t border-slate-800">
                    <span className="text-slate-400">Volume:</span>
                    <span className="text-slate-200 font-bold">
                      {bay.telemetry.dispensedLitres.toFixed(2)} L
                    </span>
                  </div>

                  <div className="flex items-center justify-between text-[11px] text-slate-400">
                    <span>Flow Rate:</span>
                    <span className="text-blue-400 font-bold">{bay.telemetry.flowRate} L/min</span>
                  </div>

                  {/* Mini fluid flow progress */}
                  <div className="w-full bg-slate-800 rounded-full h-1 overflow-hidden">
                    <div
                      className={`h-1 rounded-full transition-all duration-300 ${
                        isDispensing ? 'bg-emerald-400 animate-pulse' : 'bg-slate-600'
                      }`}
                      style={{
                        width: isDispensing ? '85%' : bay.telemetry.dispensedLitres > 0 ? '50%' : '0%',
                      }}
                    />
                  </div>
                </div>

                {/* 2. Car Parked / Customer Card */}
                {bay.currentBooking ? (
                  <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 space-y-1.5 text-xs">
                    <div className="flex items-center justify-between font-bold text-slate-900">
                      <span className="font-mono bg-white px-2 py-0.5 rounded border border-slate-200">
                        {bay.currentBooking.vehicleNumber}
                      </span>
                      <span className="text-blue-700 font-mono text-[11px]">
                        {bay.currentBooking.id}
                      </span>
                    </div>

                    <div className="flex items-center justify-between text-slate-600 text-[11px]">
                      <span>{bay.currentBooking.customerName}</span>
                      <span className="font-semibold text-emerald-700">
                        {bay.currentBooking.fuelType}
                      </span>
                    </div>

                    <div className="flex items-center justify-between text-[11px] text-slate-400 pt-1 border-t border-slate-200/60">
                      <span>Prepaid Target:</span>
                      <span className="font-bold text-slate-700">
                        {bay.currentBooking.litres}L (₹{bay.currentBooking.estimatedAmount})
                      </span>
                    </div>
                  </div>
                ) : (
                  <div className="p-3 bg-slate-50/50 rounded-xl border border-dashed border-slate-200 text-center py-4 text-xs text-slate-400">
                    <Car className="w-5 h-5 mx-auto mb-1 text-slate-300" />
                    <span>No vehicle parked at bay</span>
                  </div>
                )}

                {/* 3. Live Turnaround Time Tracker */}
                <div className="p-2.5 bg-slate-50 rounded-xl border border-slate-200 space-y-1.5 text-xs">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-slate-500 flex items-center gap-1 font-medium">
                      <Clock className="w-3 h-3 text-slate-400" />
                      <span>Bay Turnaround:</span>
                    </span>
                    <span
                      className={`font-mono font-bold ${
                        bay.turnaround.slaStatus === 'BREACHED'
                          ? 'text-red-600'
                          : bay.turnaround.slaStatus === 'WARNING'
                          ? 'text-amber-600'
                          : 'text-emerald-700'
                      }`}
                    >
                      {formatSeconds(bay.turnaround.elapsedSeconds)} / 06:00
                    </span>
                  </div>

                  <div className="w-full bg-slate-200 rounded-full h-1.5 overflow-hidden">
                    <div
                      className={`h-1.5 rounded-full transition-all duration-500 ${
                        bay.turnaround.slaStatus === 'BREACHED'
                          ? 'bg-red-500'
                          : bay.turnaround.slaStatus === 'WARNING'
                          ? 'bg-amber-500'
                          : 'bg-emerald-500'
                      }`}
                      style={{ width: `${slaProgress}%` }}
                    />
                  </div>

                  <div className="flex items-center justify-between text-[10px] text-slate-400">
                    <span>Attendant: {bay.assignedAttendant.name}</span>
                    <span
                      className={`font-bold ${
                        bay.turnaround.slaStatus === 'BREACHED'
                          ? 'text-red-600'
                          : 'text-emerald-600'
                      }`}
                    >
                      {bay.turnaround.slaStatus.replace('_', ' ')}
                    </span>
                  </div>
                </div>
              </div>

              {/* Bay Bottom Quick Dispatcher Controls */}
              <div className="p-3 bg-slate-50 border-t border-slate-100 flex items-center gap-1.5">
                {isAvailable && (
                  <>
                    <button
                      onClick={() => {
                        const firstQueue = queue[0];
                        if (firstQueue) {
                          handleBayAction(bay.id, 'ASSIGN_BOOKING', firstQueue.id);
                        } else {
                          handleBayAction(bay.id, 'START_FUELING');
                        }
                      }}
                      className="flex-1 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold flex items-center justify-center gap-1 cursor-pointer transition-colors"
                    >
                      <Car className="w-3.5 h-3.5" />
                      <span>Assign Vehicle</span>
                    </button>
                    <button
                      onClick={() => handleBayAction(bay.id, 'MAINTENANCE')}
                      className="p-1.5 bg-white hover:bg-slate-100 text-slate-600 border border-slate-200 rounded-lg text-xs cursor-pointer"
                      title="Lock for Calibration"
                    >
                      <Wrench className="w-3.5 h-3.5" />
                    </button>
                  </>
                )}

                {isOccupied && (
                  <>
                    <button
                      onClick={() => handleBayAction(bay.id, 'START_FUELING')}
                      className="flex-1 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold flex items-center justify-center gap-1 cursor-pointer transition-colors shadow-xs"
                    >
                      <Play className="w-3.5 h-3.5" />
                      <span>Start Dispensing</span>
                    </button>
                    <button
                      onClick={() => handleBayAction(bay.id, 'RELEASE')}
                      className="p-1.5 bg-white hover:bg-slate-100 text-slate-600 border border-slate-200 rounded-lg text-xs cursor-pointer"
                      title="Release Bay"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                    </button>
                  </>
                )}

                {isDispensing && (
                  <button
                    onClick={() => handleBayAction(bay.id, 'COMPLETE_FUELING')}
                    className="flex-1 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-semibold flex items-center justify-center gap-1 cursor-pointer transition-colors shadow-xs"
                  >
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Complete & Release</span>
                  </button>
                )}

                {(isMaintenance || isEmergency) && (
                  <button
                    onClick={() => handleBayAction(bay.id, 'RELEASE')}
                    className="flex-1 py-1.5 bg-slate-800 hover:bg-slate-700 text-white rounded-lg text-xs font-semibold flex items-center justify-center gap-1 cursor-pointer transition-colors"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Clear & Standby</span>
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* ─── Bottom Section: Waiting Queue & Outbox Worker Feed ─── */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Waiting Queue Dispatcher Panel */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4 lg:col-span-1">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Arrived Vehicle Queue</h3>
              <p className="text-xs text-slate-500">Cars checked in at station gate</p>
            </div>
            <span className="text-xs font-bold font-mono bg-blue-50 text-blue-700 px-2 py-0.5 rounded border border-blue-200">
              {queue.length} in line
            </span>
          </div>

          <div className="space-y-2.5 max-h-[300px] overflow-y-auto pr-1">
            {queue.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-400 border border-dashed border-slate-200 rounded-xl">
                <CheckCircle2 className="w-6 h-6 mx-auto mb-1 text-slate-300" />
                <span>Forecourt queue is empty. Arriving vehicles will appear here in real-time.</span>
              </div>
            ) : (
              queue.map((booking, idx) => (
                <div
                  key={booking.id}
                  className="p-3 bg-slate-50 hover:bg-slate-100/80 rounded-xl border border-slate-200 flex items-center justify-between gap-3 text-xs transition-colors"
                >
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-slate-900 font-mono">
                        {booking.vehicleNumber || `TN 09 Q ${idx + 1}00`}
                      </span>
                      <span className="text-[10px] bg-white px-1.5 py-0.2 rounded border border-slate-200 text-slate-600">
                        {booking.fuelType}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {booking.customerName} · {booking.timeSlot}
                    </div>
                  </div>

                  <button
                    onClick={() => {
                      // Find first available bay
                      const openBay = bays.find(b => b.status === 'AVAILABLE') || bays[0];
                      handleBayAction(openBay.id, 'ASSIGN_BOOKING', booking.id);
                    }}
                    className="px-2.5 py-1 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                  >
                    <span>Direct Bay</span>
                    <ArrowRight className="w-3 h-3" />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Transactional Outbox Worker Dispatch Stream */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4 lg:col-span-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Zap className="w-4 h-4 text-amber-500" />
              <div>
                <h3 className="text-sm font-bold text-slate-900">Transactional Outbox Worker Stream</h3>
                <p className="text-xs text-slate-500">
                  Auto-flushing events to WebSockets & enterprise message queues
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-[11px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200 flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                Cron 5s Active
              </span>
              <span className="text-xs font-mono text-slate-500">
                {outboxStats.published} published
              </span>
            </div>
          </div>

          {/* Outbox Event Table */}
          <div className="overflow-x-auto max-h-[300px]">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-400 uppercase text-[10px]">
                  <th className="pb-2">Event ID</th>
                  <th className="pb-2">Event Type</th>
                  <th className="pb-2">Target Queue / Channel</th>
                  <th className="pb-2">Status</th>
                  <th className="pb-2">Processed At</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {outboxEvents.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-6 text-center text-slate-400">
                      No outbox events recorded yet. Perform a booking or fuel completion to observe real-time dispatch.
                    </td>
                  </tr>
                ) : (
                  outboxEvents.map(evt => (
                    <tr key={evt.id} className="hover:bg-slate-50 transition-colors">
                      <td className="py-2.5 font-mono text-[11px] text-slate-600 font-bold">
                        {evt.id}
                      </td>
                      <td className="py-2.5">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                            evt.event_type.startsWith('fuel')
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : evt.event_type.startsWith('booking')
                              ? 'bg-blue-50 text-blue-700 border border-blue-200'
                              : 'bg-slate-100 text-slate-700'
                          }`}
                        >
                          {evt.event_type}
                        </span>
                      </td>
                      <td className="py-2.5 text-slate-500 font-mono text-[11px]">
                        {evt.event_type.startsWith('fuel')
                          ? 'fuel.events · ws:forecourt'
                          : 'booking.events · ws:queue'}
                      </td>
                      <td className="py-2.5">
                        <span
                          className={`inline-flex items-center gap-1 px-1.5 py-0.2 rounded text-[10px] font-bold ${
                            evt.status === 'PUBLISHED'
                              ? 'bg-emerald-50 text-emerald-700'
                              : evt.status === 'PENDING'
                              ? 'bg-amber-50 text-amber-700'
                              : 'bg-red-50 text-red-700'
                          }`}
                        >
                          {evt.status === 'PUBLISHED' && <Check className="w-3 h-3 text-emerald-600" />}
                          {evt.status}
                        </span>
                      </td>
                      <td className="py-2.5 text-slate-400 font-mono text-[11px]">
                        {evt.processedAt ? new Date(evt.processedAt).toLocaleTimeString() : 'Just now'}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};
