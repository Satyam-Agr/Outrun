import React, { useState } from 'react';
import { Users, Copy, Check, Play, ShieldAlert, Crosshair, PlusCircle, ArrowRight } from 'lucide-react';
import { Player, PlayerRole, RoomDetail } from '../../types/game';

interface RoomLobbyProps {
  currentRoom: RoomDetail | null;
  roster: Player[];
  myPlayer?: Player;
  isHost: boolean;
  onCreateRoom: (initialRadius?: number) => Promise<any>;
  onJoinRoom: (roomCode: string, role?: PlayerRole) => Promise<void>;
  onSetRole: (role: PlayerRole) => void;
  onStartMatch: () => void;
  isLoading?: boolean;
}

export const RoomLobby: React.FC<RoomLobbyProps> = ({
  currentRoom,
  roster,
  myPlayer,
  isHost,
  onCreateRoom,
  onJoinRoom,
  onSetRole,
  onStartMatch,
  isLoading
}) => {
  const [joinCode, setJoinCode] = useState('');
  const [copied, setCopied] = useState(false);
  const [joinRole, setJoinRole] = useState<PlayerRole>('runner');
  const [radiusMeters, setRadiusMeters] = useState(500);

  const handleCopyCode = () => {
    if (currentRoom?.room_code) {
      navigator.clipboard.writeText(currentRoom.room_code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  // If not currently in a room: Show Create / Join options
  if (!currentRoom) {
    return (
      <div className="w-full max-w-xl mx-auto p-4 flex flex-col gap-6">
        {/* Create Room Card */}
        <div className="glass-panel p-6 border border-cyan-500/30">
          <div className="flex items-center gap-3 mb-4">
            <div className="w-10 h-10 rounded-xl bg-cyan-950/80 border border-cyan-500/40 flex items-center justify-center text-cyan-400">
              <PlusCircle className="w-6 h-6" />
            </div>
            <div>
              <h3 className="text-lg font-bold text-slate-100 font-display">CREATE MATCH ROOM</h3>
              <p className="text-xs font-mono text-slate-400">Host an urban GPS manhunt operation</p>
            </div>
          </div>

          <div className="space-y-4">
            <div>
              <div className="flex justify-between text-xs font-mono mb-1.5">
                <span className="text-slate-400">Initial Geofence Radius:</span>
                <span className="text-cyan-400 font-bold">{radiusMeters}m</span>
              </div>
              <input
                type="range"
                min="100"
                max="1500"
                step="50"
                value={radiusMeters}
                onChange={(e) => setRadiusMeters(Number(e.target.value))}
                className="w-full accent-cyan-400 cursor-pointer"
              />
              <div className="flex justify-between text-[10px] font-mono text-slate-500 mt-1">
                <span>100m (Compact)</span>
                <span>500m (Park)</span>
                <span>1500m (District)</span>
              </div>
            </div>

            <button
              onClick={() => onCreateRoom(radiusMeters)}
              disabled={isLoading}
              className="w-full py-3 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-slate-950 font-bold font-display tracking-wider flex items-center justify-center gap-2 cursor-pointer shadow-[0_0_20px_rgba(0,242,254,0.3)]"
            >
              <PlusCircle className="w-5 h-5" />
              <span>INITIALIZE ROOM</span>
            </button>
          </div>
        </div>

        {/* Join Room Card */}
        <div className="glass-panel p-6 border border-slate-700/60">
          <div className="flex items-center gap-3 mb-4">
            <div className="w-10 h-10 rounded-xl bg-slate-900 border border-slate-700 flex items-center justify-center text-slate-300">
              <Users className="w-6 h-6" />
            </div>
            <div>
              <h3 className="text-lg font-bold text-slate-100 font-display">JOIN EXISTING ROOM</h3>
              <p className="text-xs font-mono text-slate-400">Enter a 4-letter room dispatch code</p>
            </div>
          </div>

          <div className="space-y-4">
            <div>
              <input
                type="text"
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                placeholder="TAG-XXXX"
                maxLength={8}
                className="w-full px-4 py-3 bg-slate-900/90 border border-slate-700/80 rounded-xl text-slate-100 font-mono text-center tracking-widest text-lg uppercase focus:outline-none focus:border-cyan-400"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setJoinRole('runner')}
                className={`py-2.5 rounded-xl border text-xs font-mono font-bold flex items-center justify-center gap-2 transition-all cursor-pointer ${
                  joinRole === 'runner'
                    ? 'bg-emerald-950/80 border-emerald-500 text-emerald-300 shadow-[0_0_15px_rgba(16,185,129,0.3)]'
                    : 'bg-slate-900/60 border-slate-700/80 text-slate-400'
                }`}
              >
                <ShieldAlert className="w-4 h-4" />
                <span>JOIN AS RUNNER</span>
              </button>
              <button
                type="button"
                onClick={() => setJoinRole('hunter')}
                className={`py-2.5 rounded-xl border text-xs font-mono font-bold flex items-center justify-center gap-2 transition-all cursor-pointer ${
                  joinRole === 'hunter'
                    ? 'bg-rose-950/80 border-rose-500 text-rose-300 shadow-[0_0_15px_rgba(244,63,94,0.3)]'
                    : 'bg-slate-900/60 border-slate-700/80 text-slate-400'
                }`}
              >
                <Crosshair className="w-4 h-4" />
                <span>JOIN AS HUNTER</span>
              </button>
            </div>

            <button
              onClick={() => onJoinRoom(joinCode, joinRole)}
              disabled={!joinCode.trim() || isLoading}
              className="w-full py-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-cyan-300 border border-cyan-800/60 font-bold font-display tracking-wider flex items-center justify-center gap-2 cursor-pointer disabled:opacity-40"
            >
              <span>CONNECT TO ROOM</span>
              <ArrowRight className="w-5 h-5" />
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Inside Room: Show Team Picker & Roster
  const runners = roster.filter((p) => p.role === 'runner');
  const hunters = roster.filter((p) => p.role === 'hunter');

  return (
    <div className="w-full max-w-2xl mx-auto p-4 flex flex-col gap-5">
      {/* Room Header & Code Banner */}
      <div className="glass-panel p-5 border border-cyan-500/40 relative overflow-hidden">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div>
            <span className="text-[11px] font-mono uppercase tracking-widest text-cyan-400">
              DISPATCH ROOM CODE
            </span>
            <div className="text-3xl font-mono font-bold tracking-widest text-slate-100 flex items-center gap-3 mt-0.5">
              <span>{currentRoom.room_code}</span>
              <button
                onClick={handleCopyCode}
                title="Copy Room Code"
                className="p-1.5 rounded-lg bg-slate-900 border border-slate-700 hover:border-cyan-400 text-slate-300 hover:text-cyan-300 transition-colors"
              >
                {copied ? <Check className="w-5 h-5 text-emerald-400" /> : <Copy className="w-5 h-5" />}
              </button>
            </div>
            <p className="text-xs font-mono text-slate-400 mt-1">
              Share code with nearby players to join this match.
            </p>
          </div>

          {/* Role Toggle */}
          <div className="flex items-center gap-2 bg-slate-900/90 p-1.5 rounded-xl border border-slate-700">
            <button
              onClick={() => onSetRole('runner')}
              className={`px-3 py-1.5 rounded-lg text-xs font-mono font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
                myPlayer?.role === 'runner'
                  ? 'bg-emerald-900/80 border border-emerald-500/60 text-emerald-300 shadow-[0_0_10px_rgba(16,185,129,0.4)]'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <ShieldAlert className="w-3.5 h-3.5" />
              RUNNER
            </button>
            <button
              onClick={() => onSetRole('hunter')}
              className={`px-3 py-1.5 rounded-lg text-xs font-mono font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
                myPlayer?.role === 'hunter'
                  ? 'bg-rose-900/80 border border-rose-500/60 text-rose-300 shadow-[0_0_10px_rgba(244,63,94,0.4)]'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Crosshair className="w-3.5 h-3.5" />
              HUNTER
            </button>
          </div>
        </div>
      </div>

      {/* Roster Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Runners Team */}
        <div className="glass-panel p-4 border border-emerald-900/40">
          <div className="flex items-center justify-between pb-3 border-b border-emerald-900/40 mb-3">
            <div className="flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-emerald-400" />
              <h4 className="text-sm font-bold font-display text-emerald-300 uppercase">
                RUNNERS ({runners.length})
              </h4>
            </div>
            <span className="text-[10px] font-mono text-emerald-400/80">BURST & STEALTH</span>
          </div>

          <div className="space-y-2 max-h-48 overflow-y-auto">
            {runners.map((p) => (
              <div
                key={p.playerId}
                className="px-3 py-2 rounded-lg bg-slate-900/70 border border-emerald-900/30 flex items-center justify-between"
              >
                <div className="flex items-center gap-2">
                  <div className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                  <span className="text-xs font-mono text-slate-200 font-bold">{p.callsign}</span>
                  {p.playerId === currentRoom.host_id && (
                    <span className="text-[9px] font-mono bg-cyan-950 text-cyan-400 px-1 py-0.2 rounded border border-cyan-800">
                      HOST
                    </span>
                  )}
                </div>
                <span className="text-[10px] font-mono text-slate-500">
                  {p.isConnected ? 'ONLINE' : 'AWAY'}
                </span>
              </div>
            ))}
            {runners.length === 0 && (
              <p className="text-xs font-mono text-slate-500 py-3 text-center">No runners joined yet</p>
            )}
          </div>
        </div>

        {/* Hunters Team */}
        <div className="glass-panel p-4 border border-rose-900/40">
          <div className="flex items-center justify-between pb-3 border-b border-rose-900/40 mb-3">
            <div className="flex items-center gap-2">
              <Crosshair className="w-4 h-4 text-rose-400" />
              <h4 className="text-sm font-bold font-display text-rose-300 uppercase">
                HUNTERS ({hunters.length})
              </h4>
            </div>
            <span className="text-[10px] font-mono text-rose-400/80">RADAR & TAG</span>
          </div>

          <div className="space-y-2 max-h-48 overflow-y-auto">
            {hunters.map((p) => (
              <div
                key={p.playerId}
                className="px-3 py-2 rounded-lg bg-slate-900/70 border border-rose-900/30 flex items-center justify-between"
              >
                <div className="flex items-center gap-2">
                  <div className="w-2 h-2 rounded-full bg-rose-400 animate-pulse" />
                  <span className="text-xs font-mono text-slate-200 font-bold">{p.callsign}</span>
                  {p.playerId === currentRoom.host_id && (
                    <span className="text-[9px] font-mono bg-cyan-950 text-cyan-400 px-1 py-0.2 rounded border border-cyan-800">
                      HOST
                    </span>
                  )}
                </div>
                <span className="text-[10px] font-mono text-slate-500">
                  {p.isConnected ? 'ONLINE' : 'AWAY'}
                </span>
              </div>
            ))}
            {hunters.length === 0 && (
              <p className="text-xs font-mono text-slate-500 py-3 text-center">No hunters joined yet</p>
            )}
          </div>
        </div>
      </div>

      {/* Start Button */}
      {isHost ? (
        <button
          onClick={onStartMatch}
          className="w-full py-4 rounded-xl bg-gradient-to-r from-emerald-500 via-teal-500 to-cyan-500 hover:opacity-90 text-slate-950 font-bold font-display tracking-widest text-lg flex items-center justify-center gap-2 cursor-pointer shadow-[0_0_30px_rgba(16,185,129,0.4)]"
        >
          <Play className="w-6 h-6 fill-current" />
          <span>START OPERATION (LAUNCH MATCH)</span>
        </button>
      ) : (
        <div className="w-full py-3.5 rounded-xl bg-slate-900/80 border border-slate-700/80 text-center text-xs font-mono text-slate-400 flex items-center justify-center gap-2">
          <div className="w-2 h-2 rounded-full bg-amber-400 animate-ping" />
          <span>Waiting for Host to start the manhunt operation...</span>
        </div>
      )}
    </div>
  );
};
