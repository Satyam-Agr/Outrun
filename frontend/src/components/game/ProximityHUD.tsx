import React from 'react';
import { Crosshair, AlertTriangle, Zap } from 'lucide-react';
import { Player } from '../../types/game';
import { calculateDistanceMeters } from '../../services/geolocation';

interface ProximityHUDProps {
  myPlayer?: Player;
  roster: Player[];
  onAttemptTag: (targetRunnerId: string) => void;
}

export const ProximityHUD: React.FC<ProximityHUDProps> = ({
  myPlayer,
  roster,
  onAttemptTag
}) => {
  if (!myPlayer?.lastPos) {
    return (
      <div className="w-full py-3 px-4 rounded-xl bg-slate-900/60 border border-slate-800 text-center text-xs font-mono text-slate-500">
        Acquiring satellite constellation fix...
      </div>
    );
  }

  const isHunter = myPlayer.role === 'hunter';
  const myPos = myPlayer.lastPos;

  // Find nearest opposing player
  const opponents = roster.filter((p) => p.playerId !== myPlayer.playerId && p.role !== myPlayer.role && p.lastPos);
  
  let nearestOpponent: { player: Player; distance: number } | null = null;
  let minDistance = Infinity;

  for (const opp of opponents) {
    const dist = calculateDistanceMeters(myPos.lat, myPos.lng, opp.lastPos!.lat, opp.lastPos!.lng);
    if (dist < minDistance) {
      minDistance = dist;
      nearestOpponent = { player: opp, distance: dist };
    }
  }

  // Hunter interface: Catch Button
  if (isHunter) {
    const canTag = nearestOpponent !== null && nearestOpponent.distance <= 10.0;
    return (
      <div className="w-full flex flex-col gap-2">
        <div className="flex items-center justify-between px-3 text-xs font-mono text-slate-400">
          <span>NEAREST TARGET:</span>
          <span className="text-cyan-400 font-bold">
            {nearestOpponent
              ? `${nearestOpponent.player.callsign} (${Math.round(nearestOpponent.distance)}m)`
              : 'Scanning...'}
          </span>
        </div>

        <button
          onClick={() => nearestOpponent && onAttemptTag(nearestOpponent.player.playerId)}
          disabled={!canTag}
          className={`w-full py-4 rounded-xl font-bold font-display tracking-widest text-lg flex items-center justify-center gap-2 transition-all cursor-pointer ${
            canTag
              ? 'bg-gradient-to-r from-rose-500 to-red-600 text-white shadow-[0_0_35px_rgba(244,63,94,0.8)] animate-pulse'
              : 'bg-slate-900 border border-slate-800 text-slate-600 cursor-not-allowed'
          }`}
        >
          <Crosshair className="w-6 h-6" />
          <span>{canTag ? 'EXECUTE PHYSICAL TAG (<10M)' : 'APPROACH TO UNLOCK TAG (<10M)'}</span>
        </button>
      </div>
    );
  }

  // Runner interface: Threat Warning Meter
  const isThreatClose = nearestOpponent !== null && nearestOpponent.distance < 55.0;

  return (
    <div
      className={`w-full p-3 rounded-xl border transition-all ${
        isThreatClose
          ? 'bg-rose-950/60 border-rose-500/80 shadow-[0_0_20px_rgba(244,63,94,0.4)] threat-pulse'
          : 'bg-slate-900/60 border-cyan-900/40'
      }`}
    >
      <div className="flex items-center justify-between text-xs font-mono">
        <div className="flex items-center gap-2">
          {isThreatClose ? (
            <AlertTriangle className="w-4 h-4 text-rose-400 animate-bounce" />
          ) : (
            <Zap className="w-4 h-4 text-cyan-400" />
          )}
          <span className={isThreatClose ? 'text-rose-300 font-bold' : 'text-slate-400'}>
            {isThreatClose ? 'THREAT PROXIMITY ALERT' : 'NEAREST PURSUER'}
          </span>
        </div>
        <span className={`font-bold ${isThreatClose ? 'text-rose-400 text-sm' : 'text-cyan-400'}`}>
          {nearestOpponent ? `${Math.round(nearestOpponent.distance)}m` : 'Radar Clear'}
        </span>
      </div>
    </div>
  );
};
