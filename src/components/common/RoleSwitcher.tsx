import React from 'react';
import { UserRole } from '../../types';
import { PlayCircle, RefreshCw, ChevronDown, Check, Sparkles, UserCheck } from 'lucide-react';
import { storageService } from '../../services/storage';
import { wsClient, WsConnectionState } from '../../services/websocket';

interface RoleSwitcherProps {
  currentRole: UserRole;
  onRoleChange: (role: UserRole) => void;
  onRunDemoFlow?: () => void;
  onOpenAuth?: () => void;
  onOpenGuidedJourney?: () => void;
}

export const RoleSwitcher: React.FC<RoleSwitcherProps> = ({
  currentRole,
  onRoleChange,
  onRunDemoFlow,
  onOpenAuth,
  onOpenGuidedJourney,
}) => {
  const [isOpen, setIsOpen] = React.useState(false);
  const [wsState, setWsState] = React.useState<WsConnectionState>(wsClient.getState());

  React.useEffect(() => {
    return wsClient.onStateChange(setWsState);
  }, []);

  const handleReset = () => {
    storageService.resetDemoData();
    setIsOpen(false);
  };

  return (
    <div className="fixed bottom-4 right-4 z-50 hidden sm:block">
      {/* Discreet pill button */}
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="flex items-center gap-2 px-3.5 py-2 bg-slate-900 text-white text-xs font-semibold rounded-full shadow-xl border border-slate-700 hover:bg-slate-800 transition-all cursor-pointer group"
      >
        <div
          className={`w-2 h-2 rounded-full ${
            wsState === 'CONNECTED'
              ? 'bg-emerald-400 animate-pulse'
              : wsState === 'RECONNECTING'
              ? 'bg-amber-400'
              : 'bg-slate-500'
          }`}
        />
        <span className="text-slate-400 font-normal">Role:</span>
        <span className="font-bold text-blue-400 capitalize">
          {currentRole === 'owner' ? 'Station Owner' : currentRole}
        </span>
        <ChevronDown className="w-3.5 h-3.5 text-slate-400 group-hover:text-white transition-colors" />
      </button>

      {/* Popover */}
      {isOpen && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setIsOpen(false)} />
          <div className="absolute right-0 bottom-full mb-2 w-72 bg-white border border-slate-200 rounded-2xl shadow-2xl p-4 z-50 text-slate-800 animate-in fade-in zoom-in-95 duration-150 space-y-3">
            <div className="flex items-center justify-between pb-2.5 border-b border-slate-100">
              <div className="flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-blue-600" />
                <span className="text-xs font-bold text-slate-900">Experience Switcher</span>
              </div>
              <button
                onClick={handleReset}
                className="text-[11px] text-slate-500 hover:text-red-600 flex items-center gap-1 cursor-pointer font-medium"
                title="Reset local state to seed data"
              >
                <RefreshCw className="w-3 h-3" />
                <span>Reset Data</span>
              </button>
            </div>

            <div className="space-y-1">
              {[
                { role: 'customer' as UserRole, label: 'Customer App', desc: 'Reserve slots & boarding pass' },
                { role: 'attendant' as UserRole, label: 'Station Attendant', desc: 'Camera scanner & meter POS' },
                { role: 'owner' as UserRole, label: 'Pump Owner', desc: 'Bay capacity & settlements' },
                { role: 'admin' as UserRole, label: 'Platform Admin', desc: 'Station KYC & GMV analytics' },
              ].map((item) => (
                <button
                  key={item.role}
                  onClick={() => {
                    onRoleChange(item.role);
                    setIsOpen(false);
                  }}
                  className={`w-full text-left p-2 rounded-xl text-xs flex items-center justify-between cursor-pointer transition-colors ${
                    currentRole === item.role
                      ? 'bg-blue-50 text-blue-800 font-bold border border-blue-200'
                      : 'hover:bg-slate-50 text-slate-700'
                  }`}
                >
                  <div>
                    <div className="font-semibold">{item.label}</div>
                    <div className="text-[10px] text-slate-400 font-normal">{item.desc}</div>
                  </div>
                  {currentRole === item.role && <Check className="w-4 h-4 text-blue-600 shrink-0" />}
                </button>
              ))}
            </div>

            {/* Quick Actions */}
            <div className="pt-2 border-t border-slate-100 space-y-1.5">
              {(onOpenGuidedJourney || onRunDemoFlow) && (
                <button
                  onClick={() => {
                    setIsOpen(false);
                    if (onOpenGuidedJourney) onOpenGuidedJourney();
                    else if (onRunDemoFlow) onRunDemoFlow();
                  }}
                  className="w-full py-2 px-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center justify-center gap-2 shadow-xs cursor-pointer transition-colors"
                >
                  <PlayCircle className="w-4 h-4" />
                  <span>Guided Journey Simulator</span>
                </button>
              )}

              {onOpenAuth && (
                <button
                  onClick={() => {
                    setIsOpen(false);
                    onOpenAuth();
                  }}
                  className="w-full py-1.5 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer transition-colors"
                >
                  <UserCheck className="w-3.5 h-3.5" />
                  <span>Switch Auth Persona</span>
                </button>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
};
