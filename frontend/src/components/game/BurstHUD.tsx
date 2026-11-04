import React from 'react';
import { Radio, EyeOff, ShieldCheck } from 'lucide-react';
import { BurstPhase } from '../../types/game';

interface BurstHUDProps {
  phase: BurstPhase;
  secondsRemaining: number;
  accuracy: number | null;
  isSimulated?: boolean;
}

export const BurstHUD: React.FC<BurstHUDProps> = ({
  phase,
  secondsRemaining,
  accuracy
}) => {
  const isBurst = phase === 'BURSTING';

  return (
    <div className="w-full glass-panel p-3.5 border border-cyan-900/50 flex items-center justify-between">
      {/* Phase Status */}
      <div className="flex items-center gap-3">
        <div
          className={`w-10 h-10 rounded-xl flex items-center justify-center transition-all ${
            isBurst
              ? 'bg-rose-950/80 border border-rose-500 text-rose-400 shadow-[0_0_15px_rgba(244,63,94,0.5)]'
              : 'bg-emerald-950/80 border border-emerald-500/50 text-emerald-400 shadow-[0_0_15px_rgba(16,185,129,0.2)]'
          }`}
        >
          {isBurst ? <Radio className="w-5 h-5 animate-spin" /> : <EyeOff className="w-5 h-5" />}
        </div>

        <div>
          <div className="flex items-center gap-2">
            <span
              className={`text-xs font-mono font-bold uppercase tracking-wider ${
                isBurst ? 'text-rose-400' : 'text-emerald-400'
              }`}
            >
              {isBurst ? 'ACTIVE RADAR BURST' : 'STEALTH SILENCE'}
            </span>
          </div>
          <p className="text-[11px] font-mono text-slate-400">
            {isBurst ? 'Broadcasting high-res fix' : 'GPS Chip Asleep (0% Drain)'}
          </p>
        </div>
      </div>

      {/* Countdown & Accuracy */}
      <div className="text-right flex flex-col items-end">
        <div className="text-xl font-mono font-bold text-slate-100 flex items-baseline gap-1">
          <span>{secondsRemaining}</span>
          <span className="text-xs text-slate-500">sec</span>
        </div>
        <div className="flex items-center gap-1 text-[10px] font-mono text-slate-400">
          <ShieldCheck className="w-3 h-3 text-cyan-400" />
          <span>ACC: {accuracy ? `±${Math.round(accuracy)}m` : 'LOCKING'}</span>
        </div>
      </div>
    </div>
  );
};
