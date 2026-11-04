import React, { useState } from 'react';
import { User, Zap, Shield, ArrowRight } from 'lucide-react';

interface InstantSignInProps {
  onSignIn: (name: string) => Promise<void>;
  isLoading: boolean;
  error?: string | null;
}

export const InstantSignIn: React.FC<InstantSignInProps> = ({
  onSignIn,
  isLoading,
  error
}) => {
  const [callsign, setCallsign] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = callsign.trim();
    if (!clean) {
      setLocalError('Please enter a callsign to continue');
      return;
    }
    setLocalError(null);
    try {
      await onSignIn(clean);
    } catch {
      // Handled by parent error prop
    }
  };

  const sampleNames = ['ShadowGhost', 'ApexRaptor', 'Viper99', 'NeonSpectre'];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md">
      <div className="w-full max-w-md p-6 rounded-2xl glass-panel border border-cyan-500/30 shadow-[0_0_50px_rgba(0,242,254,0.15)] relative overflow-hidden">
        {/* Top Glow Stripe */}
        <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-cyan-500 via-sky-400 to-indigo-500" />

        <div className="text-center mb-6">
          <div className="w-14 h-14 mx-auto mb-3 rounded-2xl bg-cyan-950/80 border border-cyan-400/50 flex items-center justify-center text-cyan-300 shadow-[0_0_20px_rgba(0,242,254,0.4)]">
            <Zap className="w-7 h-7" />
          </div>
          <h2 className="text-2xl font-bold tracking-wider text-slate-100 font-display">
            INSTANT SIGN-IN
          </h2>
          <p className="text-sm font-mono text-slate-400 mt-1">
            Zero passwords. Zero database. In-memory session.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-mono uppercase tracking-wider text-cyan-400 mb-2">
              Operator Callsign / Name
            </label>
            <div className="relative">
              <input
                type="text"
                value={callsign}
                onChange={(e) => setCallsign(e.target.value)}
                placeholder="e.g. ShadowRunner"
                maxLength={24}
                autoFocus
                disabled={isLoading}
                className="w-full px-4 py-3 bg-slate-900/90 border border-slate-700/80 rounded-xl text-slate-100 font-mono text-base placeholder:text-slate-600 focus:outline-none focus:border-cyan-400 focus:ring-1 focus:ring-cyan-400/50 transition-all"
              />
              <User className="w-5 h-5 text-slate-500 absolute right-3.5 top-3.5 pointer-events-none" />
            </div>
            {(localError || error) && (
              <p className="text-rose-400 text-xs font-mono mt-1.5 flex items-center gap-1">
                ⚠️ {localError || error}
              </p>
            )}
          </div>

          {/* Quick randomizer tags */}
          <div className="flex flex-wrap items-center gap-1.5 pt-1">
            <span className="text-[11px] font-mono text-slate-500">Suggestions:</span>
            {sampleNames.map((name) => (
              <button
                key={name}
                type="button"
                onClick={() => setCallsign(name)}
                className="text-[11px] font-mono px-2 py-0.5 rounded-md bg-slate-800/60 border border-slate-700/50 text-slate-300 hover:text-cyan-300 hover:border-cyan-700 transition-colors"
              >
                {name}
              </button>
            ))}
          </div>

          <button
            type="submit"
            disabled={isLoading}
            className="w-full mt-4 py-3.5 px-6 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-slate-950 font-bold font-display tracking-wider text-base flex items-center justify-center gap-2 shadow-[0_0_25px_rgba(0,242,254,0.4)] disabled:opacity-50 transition-all cursor-pointer"
          >
            {isLoading ? (
              <span>GENERATING SESSION...</span>
            ) : (
              <>
                <span>ENTER RUNS GRID</span>
                <ArrowRight className="w-5 h-5" />
              </>
            )}
          </button>
        </form>

        <div className="mt-6 pt-4 border-t border-slate-800/80 text-center">
          <p className="text-[11px] font-mono text-slate-500 flex items-center justify-center gap-1.5">
            <Shield className="w-3.5 h-3.5 text-cyan-500" />
            Stateless HMAC cryptographic token stored in RAM
          </p>
        </div>
      </div>
    </div>
  );
};
