import React from 'react';
import { Radio, Cpu, LogOut } from 'lucide-react';
import { UserSession } from '../../types/auth';

interface HeaderProps {
  session: UserSession | null;
  onOpenMemoryModal: () => void;
  onSignOut: () => void;
  roomCode?: string;
  myRole?: string;
}

export const Header: React.FC<HeaderProps> = ({
  session,
  onOpenMemoryModal,
  onSignOut,
  roomCode,
  myRole
}) => {
  return (
    <header className="w-full border-b border-cyan-900/40 bg-slate-950/90 backdrop-blur-md px-4 py-3 flex items-center justify-between sticky top-0 z-30">
      <div className="flex items-center gap-3">
        <div className="w-9 h-9 rounded-lg bg-cyan-950/80 border border-cyan-500/40 flex items-center justify-center text-cyan-400 shadow-[0_0_15px_rgba(0,242,254,0.3)]">
          <Radio className="w-5 h-5 animate-pulse" />
        </div>
        <div>
          <h1 className="text-base font-bold tracking-wider text-cyan-300 font-display flex items-center gap-2">
            RUNS <span className="text-[10px] uppercase font-mono px-1.5 py-0.5 rounded bg-cyan-950 text-cyan-400 border border-cyan-800/60">GPS MANHUNT</span>
          </h1>
          {roomCode && (
            <p className="text-xs font-mono text-slate-400 flex items-center gap-1">
              ROOM: <span className="text-cyan-400 font-bold">{roomCode}</span>
              {myRole && (
                <span className={`ml-2 text-[10px] uppercase px-1.5 py-0.2 rounded font-bold ${myRole === 'hunter' ? 'bg-rose-950/80 text-rose-400 border border-rose-800/50' : 'bg-emerald-950/80 text-emerald-400 border border-emerald-800/50'}`}>
                  {myRole}
                </span>
              )}
            </p>
          )}
        </div>
      </div>

      <div className="flex items-center gap-2">
        {/* Backend Memory Telemetry Button */}
        <button
          onClick={onOpenMemoryModal}
          title="Server In-Memory Diagnostics"
          className="p-2 rounded-lg bg-slate-900/80 border border-slate-700/60 hover:border-cyan-500/50 text-slate-300 hover:text-cyan-300 transition-colors flex items-center gap-1.5 text-xs font-mono"
        >
          <Cpu className="w-4 h-4 text-cyan-400" />
          <span className="hidden sm:inline">Memory</span>
        </button>

        {session && (
          <div className="flex items-center gap-2">
            <div className="px-2.5 py-1 rounded-lg bg-slate-900/90 border border-cyan-900/60 text-xs font-mono text-cyan-200 hidden md:block">
              {session.name}
            </div>
            <button
              onClick={onSignOut}
              title="Sign Out"
              className="p-2 rounded-lg bg-slate-900/80 border border-slate-700/60 hover:border-rose-500/50 text-slate-400 hover:text-rose-400 transition-colors"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>
    </header>
  );
};
