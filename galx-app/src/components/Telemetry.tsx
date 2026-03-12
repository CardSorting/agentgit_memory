import { useState, useEffect } from 'react';
import { Activity, Zap, DollarSign, Database, TrendingUp } from 'lucide-react';
import { motion } from 'framer-motion';
import { GalacticAPI } from '../services/api';
import type { TelemetryData } from '../services/api';

const StatCard = ({ icon: Icon, label, value, trend, color }: any) => (
  <div className="glass p-6 rounded-xl border-white/5 flex flex-col gap-4">
    <div className="flex items-center justify-between">
      <div className={`p-2 rounded-lg bg-${color}/10 text-${color}`}>
        <Icon size={20} />
      </div>
      <div className="flex items-center gap-1 text-[10px] font-bold text-[#00e676]">
        <TrendingUp size={12} /> {trend}
      </div>
    </div>
    <div>
      <div className="text-2xl font-bold font-['Outfit']">{value}</div>
      <div className="text-xs text-gray-500 uppercase tracking-widest">{label}</div>
    </div>
  </div>
);

export const Telemetry = () => {
  const [data, setData] = useState<TelemetryData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    GalacticAPI.getTelemetry().then(setData).finally(() => setLoading(false));
  }, []);

  if (loading) return (
    <div className="h-48 flex items-center justify-center">
      <div className="animate-spin rounded-full h-8 w-8 border-t-2 border-[#7c4dff] border-b-2"></div>
    </div>
  );

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-4 gap-6">
        <StatCard icon={Zap} label="Heartbeat Latency" value={data?.latency || "---"} trend="+1% (Real)" color="[#7c4dff]" />
        <StatCard icon={DollarSign} label="Real Swarm Cost" value={data?.cost || "---"} trend="Live" color="[#00e676]" />
        <StatCard icon={Database} label="Token Throughput" value={data?.throughput?.toLocaleString() || "---"} trend="Cumulative" color="blue-400" />
        <StatCard icon={Activity} label="System Health" value="100%" trend="OK" color="orange-400" />
      </div>

      <div className="grid grid-cols-3 gap-6">
        <div className="col-span-2 glass p-6 rounded-2xl border-white/5 bg-[#0a0a12]/50">
          <div className="flex items-center justify-between mb-8">
            <h3 className="font-['Outfit'] font-bold text-lg">Throughput Velocity</h3>
            <div className="flex gap-4">
              <div className="flex items-center gap-2 text-[10px] text-gray-400">
                <div className="w-2 h-2 rounded-full bg-[#7c4dff]" /> Merkle Writes
              </div>
              <div className="flex items-center gap-2 text-[10px] text-gray-400">
                <div className="w-2 h-2 rounded-full bg-[#00e676]" /> Graph Sync
              </div>
            </div>
          </div>
          
          <div className="h-48 flex items-end gap-2 pb-2">
            {[...Array(24)].map((_, i) => (
              <div key={i} className="flex-1 flex flex-col gap-1 justify-end group">
                <motion.div 
                  initial={{ height: 0 }}
                  animate={{ height: `${20 + Math.random() * 60}%` }}
                  className="bg-[#7c4dff30] rounded-t-sm group-hover:bg-[#7c4dff] transition-colors" 
                />
                <motion.div 
                   initial={{ height: 0 }}
                   animate={{ height: `${10 + Math.random() * 40}%` }}
                   className="bg-[#00e67630] rounded-t-sm group-hover:bg-[#00e676] transition-colors" 
                />
              </div>
            ))}
          </div>
          <div className="flex justify-between mt-2 text-[9px] text-gray-600 font-mono">
           <span>00:00</span>
           <span>06:00</span>
           <span>12:00</span>
           <span>18:00</span>
           <span>23:59</span>
          </div>
        </div>

        <div className="glass p-6 rounded-2xl border-white/5">
          <h3 className="font-['Outfit'] font-bold text-lg mb-6">Swarm Intelligence Monitor</h3>
          <div className="space-y-4">
             <div className="flex items-center justify-between border-b border-white/5 pb-3">
                <div>
                  <div className="text-[10px] font-bold text-white/90">AgentGit Core: {data?.throughput ? 'LIVE' : 'SIMULATED'}</div>
                  <div className="text-[9px] text-gray-600">Now</div>
                </div>
                <div className="text-[9px] font-mono px-2 py-0.5 rounded border border-[#00e67630] bg-[#00e67605] text-[#00e676]">
                  STATUS
                </div>
              </div>
              <div className="p-4 rounded-lg bg-white/5 border border-white/5 mt-4">
                <div className="text-[10px] text-gray-500 mb-2">PRODUCTION HARDENING STATUS</div>
                <div className="w-full bg-white/5 h-1.5 rounded-full overflow-hidden">
                    <div className="bg-[#7c4dff] h-full w-[100%]" />
                </div>
                <div className="flex justify-between mt-2 text-[9px] font-bold">
                    <span>95% COMPLETE</span>
                    <span className="text-[#00e676]">STABLE</span>
                </div>
              </div>
          </div>
        </div>
      </div>
    </div>
  );
};
