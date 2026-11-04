import React, { useEffect, useState } from 'react';
import { AlertCircle, Check, X } from 'lucide-react';
import { TagChallengeAlert } from '../../types/game';

interface TagChallengeModalProps {
  challenge: TagChallengeAlert;
  onRespond: (challengeId: string, accepted: boolean) => void;
}

export const TagChallengeModal: React.FC<TagChallengeModalProps> = ({
  challenge,
  onRespond
}) => {
  const [countdown, setCountdown] = useState(challenge.countdownSeconds);

  useEffect(() => {
    const timer = setInterval(() => {
      setCountdown((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          onRespond(challenge.challengeId, true); // Auto-confirm on timeout
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [challenge, onRespond]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-rose-950/80 backdrop-blur-md">
      <div className="w-full max-w-sm p-6 rounded-2xl bg-slate-950 border-2 border-rose-500 shadow-[0_0_50px_rgba(244,63,94,0.7)] text-center animate-bounce">
        <div className="w-16 h-16 mx-auto mb-3 rounded-full bg-rose-950 flex items-center justify-center border-2 border-rose-500 text-rose-400">
          <AlertCircle className="w-8 h-8 animate-pulse" />
        </div>

        <h3 className="text-xl font-bold font-display text-rose-400 tracking-wider">
          YOU ARE BEING TAGGED!
        </h3>
        <p className="text-xs font-mono text-slate-400 mt-1">
          A Hunter within 10 meters executed a catch on your position.
        </p>

        <div className="my-5 text-4xl font-mono font-bold text-rose-300">
          {countdown}s
        </div>

        <div className="grid grid-cols-2 gap-3">
          <button
            onClick={() => onRespond(challenge.challengeId, true)}
            className="py-3 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-mono font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer shadow-lg"
          >
            <Check className="w-4 h-4" />
            <span>CONFIRM CATCH</span>
          </button>
          <button
            onClick={() => onRespond(challenge.challengeId, false)}
            className="py-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 font-mono font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <X className="w-4 h-4" />
            <span>CONTEST TAG</span>
          </button>
        </div>
      </div>
    </div>
  );
};
