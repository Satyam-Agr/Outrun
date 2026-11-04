import React, { useEffect, useState } from 'react';
import { Cpu, X, RefreshCw, Trash2, CheckCircle2 } from 'lucide-react';
import { api } from '../../services/api';

interface MemoryModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const MemoryModal: React.FC<MemoryModalProps> = ({ isOpen, onClose }) => {
  const [telemetry, setTelemetry] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [pruningStatus, setPruningStatus] = useState<string | null>(null);

  const fetchHealth = async () => {
    setLoading(true);
    try {
      const data = await api.getHealth();
      setTelemetry(data);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  };

  const handlePrune = async () => {
    setLoading(true);
    setPruningStatus(null);
    try {
      const res = await fetch('/api/v1/health/prune', { method: 'POST' });
      const data = await res.json();
      setPruningStatus(`Pruned ${data.pruned.pruned_sessions} sessions & ${data.pruned.pruned_rooms} rooms!`);
      await fetchHealth();
    } catch {
      setPruningStatus('Failed to execute prune.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      fetchHealth();
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const mem = telemetry?.memory;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md">
      <div className="w-full max-w-md p-6 rounded-2xl glass-panel border border-cyan-500/40 shadow-[0_0_50px_rgba(0,242,254,0.2)]">
        <div className="flex items-center justify-between pb-4 border-b border-cyan-900/40 mb-4">
          <div className="flex items-center gap-2">
            <Cpu className="w-5 h-5 text-cyan-400" />
            <h3 className="text-base font-bold font-display text-slate-100">
              BACKEND MEMORY TELEMETRY
            </h3>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-slate-100 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {mem ? (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div className="p-3 rounded-xl bg-slate-900/80 border border-slate-800">
                <span className="text-[10px] font-mono text-slate-400 uppercase">Process RSS (RAM)</span>
                <p className="text-xl font-mono font-bold text-cyan-300 mt-0.5">
                  {mem.process_memory_rss_mb} MB
                </p>
              </div>

              <div className="p-3 rounded-xl bg-slate-900/80 border border-slate-800">
                <span className="text-[10px] font-mono text-slate-400 uppercase">Virtual Mem (VMS)</span>
                <p className="text-xl font-mono font-bold text-slate-200 mt-0.5">
                  {mem.process_memory_vms_mb} MB
                </p>
              </div>

              <div className="p-3 rounded-xl bg-slate-900/80 border border-slate-800">
                <span className="text-[10px] font-mono text-slate-400 uppercase">Active Rooms</span>
                <p className="text-lg font-mono font-bold text-emerald-400 mt-0.5">
                  {mem.active_rooms}
                </p>
              </div>

              <div className="p-3 rounded-xl bg-slate-900/80 border border-slate-800">
                <span className="text-[10px] font-mono text-slate-400 uppercase">Tracked Breadcrumbs</span>
                <p className="text-lg font-mono font-bold text-cyan-400 mt-0.5">
                  {mem.tracked_positions_count}
                </p>
              </div>
            </div>

            <div className="p-3 rounded-xl bg-slate-900/60 border border-cyan-950 text-xs font-mono text-slate-400 space-y-1">
              <div className="flex justify-between">
                <span>Active Sessions (No DB):</span>
                <span className="text-slate-200 font-bold">{mem.active_sessions}</span>
              </div>
              <div className="flex justify-between">
                <span>Server Uptime:</span>
                <span className="text-slate-200 font-bold">{Math.round(mem.uptime_seconds)}s</span>
              </div>
              <div className="flex justify-between">
                <span>Memory Optimization:</span>
                <span className="text-emerald-400 font-bold">__slots__ & Bounded Deques</span>
              </div>
            </div>

            {pruningStatus && (
              <p className="text-xs font-mono text-emerald-400 flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4" />
                <span>{pruningStatus}</span>
              </p>
            )}

            <div className="flex gap-2 pt-2">
              <button
                onClick={handlePrune}
                disabled={loading}
                className="flex-1 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-cyan-300 border border-cyan-800/60 font-mono text-xs font-bold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                <Trash2 className="w-4 h-4 text-cyan-400" />
                <span>TRIGGER GC PRUNE</span>
              </button>

              <button
                onClick={fetchHealth}
                disabled={loading}
                className="p-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 cursor-pointer"
                title="Refresh"
              >
                <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>
        ) : (
          <div className="py-8 text-center text-xs font-mono text-slate-400">
            Connecting to FastAPI memory telemetry...
          </div>
        )}
      </div>
    </div>
  );
};
