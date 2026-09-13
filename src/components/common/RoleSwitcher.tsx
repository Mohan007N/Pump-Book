import React from 'react';
import { UserRole } from '../../types';
import { PlayCircle, RefreshCw, ChevronDown, Check } from 'lucide-react';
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

  const handleReset = () => {
    storageService.resetDemoData();
    setIsOpen(false);
  };

  return (
    <div className="fixed bottom-4 right-4 z-50 hidden sm:block">
      {/* Discreet pill button */}
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="flex items-center gap-2 px-3 py-1.5 bg-white text-slate-800 text-xs font-medium rounded-full shadow-md border border-slate-300 hover:border-slate-400 hover:bg-slate-50 transition-all cursor-pointer"
      >
        <span className="text-slate-500 font-normal">Role:</span>
        <span className="font-semibold text-blue-700 capitalize">
          {currentRole === 'owner' ? 'Pump Owner' : currentRole}
        </span>
        <ChevronDown className="w-3 h-3 text-slate-500" />
      </button>

      {/* Popover */}
      {isOpen && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setIsOpen(false)} />
          <div className="absolute right-0 bottom-full mb-2 w-64 bg-white border border-slate-200 rounded-xl shadow-xl p-3 z-50 text-slate-800 animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <span className="text-xs font-bold text-slate-900">Switch Experience</span>
              <button
                onClick={handleReset}
                className="text-[11px] text-slate-500 hover:text-slate-800 flex items-center gap-1 cursor-pointer"
                title="Reset mock database"
              >
                <RefreshCw className="w-3 h-3" />
                <span>Reset</span>
              </button>
            </div>

            <div className="space-y-1 py-2">
              {[
                { role: 'customer' as UserRole, label: 'Customer App' },
                { role: 'attendant' as UserRole, label: 'Station Attendant' },
                { role: 'owner' as UserRole, label: 'Pump Owner Dashboard' },
                { role: 'admin' as UserRole, label: 'Platform Admin' },
              ].map((item) => (
                <button
                  key={item.role}
                  onClick={() => {
                    onRoleChange(item.role);
                    setIsOpen(false);
                  }}
                  className={`w-full text-left px-2.5 py-1.5 rounded-lg text-xs flex items-center justify-between cursor-pointer ${
                    currentRole === item.role
                      ? 'bg-blue-50 text-blue-700 font-semibold'
                      : 'hover:bg-slate-50 text-slate-700'
                  }`}
                >
                  <span>{item.label}</span>
                  {currentRole === item.role && <Check className="w-3.5 h-3.5 text-blue-600" />}
                </button>
              ))}
            </div>

            {onRunDemoFlow && (
              <div className="pt-2 border-t border-slate-100">
                <button
                  onClick={() => {
                    setIsOpen(false);
                    onRunDemoFlow();
                  }}
                  className="w-full py-1.5 px-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold flex items-center justify-center gap-1.5 shadow-xs cursor-pointer"
                >
                  <PlayCircle className="w-3.5 h-3.5" />
                  <span>Run Guided Flow Demo</span>
                </button>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
};
