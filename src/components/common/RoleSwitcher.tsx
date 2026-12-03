import React from 'react';
import { UserRole } from '../../types';
import { ChevronDown, ShieldCheck, UserCheck } from 'lucide-react';
import { wsClient, WsConnectionState } from '../../services/websocket';

interface RoleSwitcherProps {
  currentRole: UserRole;
  onRoleChange?: (role: UserRole) => void;
  onRunDemoFlow?: () => void;
  onOpenAuth?: () => void;
  onOpenGuidedJourney?: () => void;
}

export const RoleSwitcher: React.FC<RoleSwitcherProps> = ({
  currentRole,
  onOpenAuth,
}) => {
  const [isOpen, setIsOpen] = React.useState(false);
  const [wsState, setWsState] = React.useState<WsConnectionState>(wsClient.getState());

  React.useEffect(() => {
    return wsClient.onStateChange(setWsState);
  }, []);

  return (
    <div className="fixed bottom-4 right-4 z-50 hidden sm:block">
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
        <span className="text-slate-400 font-normal">Portal:</span>
        <span className="font-bold text-blue-400 capitalize">
          {currentRole === 'owner' ? 'Station Owner' : currentRole}
        </span>
        <ChevronDown className="w-3.5 h-3.5 text-slate-400 group-hover:text-white transition-colors" />
      </button>

      {isOpen && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setIsOpen(false)} />
          <div className="absolute right-0 bottom-full mb-2 w-64 bg-white border border-slate-200 rounded-2xl shadow-2xl p-4 z-50 text-slate-800 space-y-3">
            <div className="flex items-center gap-1.5 pb-2 border-b border-slate-100">
              <ShieldCheck className="w-4 h-4 text-blue-600" />
              <span className="text-xs font-bold text-slate-900">Active Session</span>
            </div>

            <div className="text-xs text-slate-600 space-y-1">
              <div>
                Signed in as <span className="font-bold text-slate-900 capitalize">{currentRole}</span>
              </div>
              <div className="text-[11px] text-slate-500">
                Realtime sync: <span className="font-semibold">{wsState}</span>
              </div>
            </div>

            {onOpenAuth && (
              <button
                onClick={() => {
                  setIsOpen(false);
                  onOpenAuth();
                }}
                className="w-full py-2 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer transition-colors"
              >
                <UserCheck className="w-3.5 h-3.5" />
                <span>Switch Account / Portal</span>
              </button>
            )}
          </div>
        </>
      )}
    </div>
  );
};
