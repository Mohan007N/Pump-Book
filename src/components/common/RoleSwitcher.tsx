import React from 'react';
import { UserRole } from '../../types';
import { PlayCircle, RefreshCw, UserCheck, Shield, Store, Zap, CheckCircle2 } from 'lucide-react';
import { storageService } from '../../services/storage';

interface RoleSwitcherProps {
  currentRole: UserRole;
  onRoleChange: (role: UserRole) => void;
  onRunDemoFlow?: () => void;
}

export const RoleSwitcher: React.FC<RoleSwitcherProps> = ({
  currentRole,
  onRoleChange,
  onRunDemoFlow,
}) => {
  const [isOpen, setIsOpen] = React.useState(false);
  const [isResetting, setIsResetting] = React.useState(false);

  const roles: { role: UserRole; label: string; icon: React.ReactNode; desc: string }[] = [
    {
      role: 'customer',
      label: 'Customer',
      icon: <UserCheck className="w-4 h-4 text-sky-400" />,
      desc: 'Browse pumps, book slots, pay online, view QR pass',
    },
    {
      role: 'attendant',
      label: 'Pump Attendant',
      icon: <Zap className="w-4 h-4 text-amber-400" />,
      desc: 'Forecourt staff: scan QR, validate pass, complete fueling & refund',
    },
    {
      role: 'owner',
      label: 'Pump Owner',
      icon: <Store className="w-4 h-4 text-emerald-400" />,
      desc: 'Manage station, slot timelines, staff roster & daily revenue',
    },
    {
      role: 'admin',
      label: 'Platform Admin',
      icon: <Shield className="w-4 h-4 text-purple-400" />,
      desc: 'Approve pumps, monitor platform volume, oversee commissions',
    },
  ];

  const handleReset = () => {
    setIsResetting(true);
    storageService.resetDemoData();
    setTimeout(() => {
      setIsResetting(false);
      setIsOpen(false);
    }, 600);
  };

  return (
    <div className="fixed bottom-20 right-3 md:top-14 md:bottom-auto z-50">
      {/* Trigger Toggle Pill */}
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-900/95 hover:bg-slate-850 text-slate-200 text-xs font-semibold rounded-full border border-sky-500/40 shadow-2xl backdrop-blur-md transition-all active:scale-95"
      >
        <span className="w-2 h-2 rounded-full bg-sky-400 animate-ping" />
        <span className="text-slate-400">Demo Role:</span>
        <span className="capitalize font-bold text-sky-400">
          {currentRole === 'owner' ? 'Pump Owner' : currentRole}
        </span>
      </button>

      {/* Popover Menu */}
      {isOpen && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setIsOpen(false)} />
          <div className="absolute right-0 bottom-full mb-2 md:bottom-auto md:top-full md:mt-2 w-80 bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl p-4 z-50 animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <div>
                <h4 className="text-sm font-bold text-white">FuelSlot Demo Switcher</h4>
                <p className="text-[11px] text-slate-400">Test all 4 production interfaces</p>
              </div>
              <button
                onClick={handleReset}
                disabled={isResetting}
                className="text-xs text-slate-400 hover:text-white flex items-center gap-1 px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 transition-colors"
                title="Reset mock data to factory state"
              >
                <RefreshCw className={`w-3 h-3 ${isResetting ? 'animate-spin' : ''}`} />
                <span>Reset</span>
              </button>
            </div>

            {/* Roles list */}
            <div className="space-y-1.5 py-3">
              {roles.map((item) => {
                const isCurrent = currentRole === item.role;
                return (
                  <button
                    key={item.role}
                    onClick={() => {
                      onRoleChange(item.role);
                      setIsOpen(false);
                    }}
                    className={`w-full text-left p-2.5 rounded-xl border transition-all flex items-start gap-3 ${
                      isCurrent
                        ? 'bg-sky-950/40 border-sky-500/50 text-white shadow-sm'
                        : 'bg-slate-950/40 border-slate-800/80 hover:bg-slate-800/60 text-slate-300'
                    }`}
                  >
                    <div className="p-2 rounded-lg bg-slate-900 border border-slate-800 shrink-0 mt-0.5">
                      {item.icon}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-white">{item.label}</span>
                        {isCurrent && <CheckCircle2 className="w-3.5 h-3.5 text-sky-400" />}
                      </div>
                      <p className="text-[11px] text-slate-400 mt-0.5 leading-snug">{item.desc}</p>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Quick Interactive Guided Flow */}
            {onRunDemoFlow && (
              <div className="pt-2 border-t border-slate-800">
                <button
                  onClick={() => {
                    setIsOpen(false);
                    onRunDemoFlow();
                  }}
                  className="w-full py-2 px-3 rounded-xl bg-gradient-to-r from-sky-600 to-indigo-600 hover:from-sky-500 hover:to-indigo-500 text-white font-semibold text-xs flex items-center justify-center gap-2 shadow-md"
                >
                  <PlayCircle className="w-4 h-4" />
                  <span>Interactive Flow Demonstration</span>
                </button>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
};
