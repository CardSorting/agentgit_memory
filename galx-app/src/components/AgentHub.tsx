import { useState, useEffect } from 'react';
import { Cpu, Award, Zap } from 'lucide-react';
import { GalacticAPI } from '../services/api';
import type { Agent } from '../services/api';

const AgentCard = ({ name, role, score, tasks, status }: Agent) => (
  <div className="glass p-6 rounded-2xl border-white/5 hover:border-[#7c4dff30] transition-all group overflow-hidden relative">
    <div className="absolute -right-4 -top-4 opacity-[0.03] group-hover:opacity-[0.08] transition-opacity">
      <Cpu size={120} />
    </div>

    <div className="flex items-center gap-4 mb-6 relative">
      <div className="w-16 h-16 rounded-2xl bg-white/5 border border-white/10 p-1">
        <div className="w-full h-full rounded-xl overflow-hidden bg-[#7c4dff10] flex items-center justify-center">
            <img src={`https://api.dicebear.com/7.x/bottts/svg?seed=${name}&backgroundColor=7c4dff`} alt="agent" />
        </div>
      </div>
      <div>
        <h3 className="font-['Outfit'] font-bold text-lg text-white group-hover:text-[#7c4dff] transition-colors">{name}</h3>
        <p className="text-xs text-gray-500 font-mono uppercase tracking-widest">{role}</p>
      </div>
      <div className="ml-auto text-right">
        <div className="text-xl font-bold font-['Outfit'] text-[#00e676]">{score}%</div>
        <div className="text-[9px] text-gray-600 font-bold uppercase tracking-widest">Efficiency</div>
      </div>
    </div>

    <div className="grid grid-cols-2 gap-4 mb-6 relative">
      <div className="bg-white/5 rounded-lg p-3 border border-white/5">
        <div className="text-[9px] text-gray-500 uppercase font-bold mb-1">Total Tasks</div>
        <div className="text-sm font-bold font-mono">{tasks}</div>
      </div>
      <div className="bg-white/5 rounded-lg p-3 border border-white/5">
        <div className="text-[9px] text-gray-500 uppercase font-bold mb-1">Trust Score</div>
        <div className="text-sm font-bold font-mono">{(0.990 + Math.random() * 0.009).toFixed(3)}</div>
      </div>
    </div>

    <div className="flex items-center justify-between pt-4 border-t border-white/5 relative">
      <div className="flex items-center gap-1.5 text-[9px] font-bold text-gray-500">
        <div className={`w-1.5 h-1.5 rounded-full ${status === 'ACTIVE' ? 'bg-[#00e676]' : 'bg-gray-600'}`} />
        {status}
      </div>
      <button className="text-[10px] font-bold text-[#7c4dff] flex items-center gap-1 hover:underline">
        FULL TELEMETRY <Zap size={10} />
      </button>
    </div>
  </div>
);

export const AgentHub = () => {
  const [agents, setAgents] = useState<Agent[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    GalacticAPI.getAgents().then(setAgents).finally(() => setLoading(false));
  }, []);

  if (loading) return (
    <div className="h-64 flex items-center justify-center">
      <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-[#7c4dff]"></div>
    </div>
  );

  return (
    <div className="space-y-8">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold font-['Outfit'] mb-1">Autonomous Contributors</h2>
          <p className="text-gray-500 text-sm">Managing the collective workforce of the AgentGit ecosystem.</p>
        </div>
        <div className="flex gap-4">
          <div className="flex items-center gap-2 px-4 py-2 glass rounded-xl border-white/10">
            <Award size={16} className="text-yellow-500" />
            <span className="text-xs font-bold font-mono">MVP: {agents[0]?.name || '---'}</span>
          </div>
          <button className="btn-primary px-6">Spawn Instance</button>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-6">
        {agents.map((agent, i) => (
          <AgentCard key={i} {...agent} />
        ))}
        {agents.length === 0 && (
          <p className="text-gray-500 text-center italic col-span-3 py-10">No agents active in the hub.</p>
        )}
      </div>
    </div>
  );
};
