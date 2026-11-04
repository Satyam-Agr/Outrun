import React from 'react';
import { Trophy, Skull, RotateCcw } from 'lucide-react';

interface GameOverModalProps {
  winner: string;
  reason: string;
  myRole: string;
  onReturnToLobby: () => void;
}

export const GameOverModal: React.FC<GameOverModalProps> = ({
  winner,
  reason,
  myRole,
  onReturnToLobby
}) => {
  const isWinner = (winner.toLowerCase() === 'runners' && myRole === 'runner') ||
                   (winner.toLowerCase() === 'hunters' && myRole === 'hunter');

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/90 backdrop-blur-lg">
      <div className="w-full max-w-sm p-6 rounded-2xl glass-panel border border-cyan-500/40 text-center shadow-[0_0_60px_rgba(0,242,254,0.3)]">
        <div
          className={`w-20 h-20 mx-auto mb-4 rounded-3xl flex items-center justify-center border-2 ${
            isWinner
              ? 'bg-amber-950/80 border-amber-400 text-amber-300 shadow-[0_0_30px_rgba(251,191,36,0.6)]'
              : 'bg-rose-950/80 border-rose-500 text-rose-400 shadow-[0_0_30px_rgba(244,63,94,0.6)]'
          }`}
        >
          {isWinner ? <Trophy className="w-10 h-10 animate-bounce" /> : <Skull className="w-10 h-10" />}
        </div>

        <h2 className="text-2xl font-bold font-display tracking-widest text-slate-100 uppercase">
          {isWinner ? 'MISSION ACCOMPLISHED' : 'MISSION FAILED'}
        </h2>

        <p className="text-sm font-mono text-cyan-400 mt-1 uppercase font-bold">
          VICTORY: {winner}
        </p>

        <p className="text-xs font-mono text-slate-400 mt-2">
          {reason === 'ALL_RUNNERS_TAGGED'
            ? 'All runners were hunted down within the perimeter.'
            : 'Runners successfully evaded capture until time expired.'}
        </p>

        <button
          onClick={onReturnToLobby}
          className="w-full mt-6 py-3.5 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-slate-950 font-bold font-display tracking-wider flex items-center justify-center gap-2 cursor-pointer shadow-lg"
        >
          <RotateCcw className="w-5 h-5" />
          <span>RETURN TO LOBBY</span>
        </button>
      </div>
    </div>
  );
};
