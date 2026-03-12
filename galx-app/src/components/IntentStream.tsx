import { useState, useEffect } from 'react';
import { GitPullRequest, CheckCircle2, Clock, Zap } from 'lucide-react';
import { motion } from 'framer-motion';
import { GalacticAPI } from '../services/api';
import type { Intent } from '../services/api';

const IntentCard = ({ agentId, action, status, timestamp, repo }: any) => (
  <div className="glass p-5 rounded-xl border-white/5 hover:bg-white/[0.02] transition-colors group">
    <div className="flex items-start justify-between mb-3">
      <div className="flex items-center gap-3">
        <div className="w-8 h-8 rounded-full bg-white/5 border border-white/10 flex items-center justify-center overflow-hidden">
          <img src={`https://api.dicebear.com/7.x/bottts/svg?seed=${agentId}&backgroundColor=7c4dff`} alt="agent" />
        </div>
        <div>
          <h4 className="text-sm font-bold text-white/90 group-hover:text-[#7c4dff] transition-colors">{agentId}</h4>
          <p className="text-[10px] text-gray-500 font-mono italic">{repo || 'core-engine'}</p>
        </div>
      </div>
      <div className="flex flex-col items-end">
        <div className={`text-[10px] font-bold px-2 py-0.5 rounded border ${
          status === 'COMPLETED' ? 'text-[#00e676] border-[#00e67620] bg-[#00e67605]' : 
          status === 'EXECUTING' ? 'text-[#7c4dff] border-[#7c4dff20] bg-[#7c4dff05]' : 
          'text-orange-400 border-orange-400/20 bg-orange-400/05'
        }`}>
          {status}
        </div>
        <span className="text-[9px] text-gray-600 mt-1 flex items-center gap-1">
          <Clock size={8} /> {timestamp}
        </span>
      </div>
    </div>

    <p className="text-sm text-gray-400 mb-4 leading-relaxed pl-11">
      <span className="text-white/60 font-medium">Intent:</span> {action}
    </p>

    <div className="flex items-center gap-4 pl-11">
      <div className="flex items-center gap-1.5 text-[9px] text-gray-500 font-bold uppercase tracking-widest">
        <Zap size={10} className="text-yellow-500" /> +12.4ms Latency
      </div>
      <div className="flex items-center gap-1.5 text-[9px] text-gray-500 font-bold uppercase tracking-widest">
        <CheckCircle2 size={10} className="text-[#00e676]" /> 0 Conflicts
      </div>
      <button className="ml-auto flex items-center gap-1 text-[9px] font-bold text-[#7c4dff] hover:underline">
        VIEW SIMULATION <GitPullRequest size={10} />
      </button>
    </div>
  </div>
);

export const IntentStream = () => {
  const [intents, setIntents] = useState<Intent[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    GalacticAPI.getIntents().then(setIntents).finally(() => setLoading(false));
  }, []);

  if (loading) return (
    <div className="h-full flex items-center justify-center">
      <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-[#7c4dff]"></div>
    </div>
  );

  return (
    <div className="h-full flex flex-col pt-4">
      <div className="flex items-center justify-between mb-8">
        <div className="flex items-center gap-3">
          <div className="p-3 bg-[#7c4dff15] rounded-xl">
            <GitPullRequest size={24} className="text-[#7c4dff]" />
          </div>
          <div>
            <h2 className="text-xl font-bold font-['Outfit']">Intent Stream</h2>
            <p className="text-xs text-gray-500 font-mono">Live synchronization with AgentGit Swarm Mutex</p>
          </div>
        </div>
        <div className="flex gap-2">
          <button className="glass px-4 py-2 rounded-lg text-xs font-bold text-gray-400 hover:text-white transition-colors">FILTER</button>
          <button className="glass px-4 py-2 rounded-lg text-xs font-bold text-[#00e676] border-[#00e67620]">SIMULATE ALL</button>
        </div>
      </div>

      <div className="flex-1 space-y-4 overflow-y-auto pr-2 custom-scrollbar">
        {intents.map((intent, i) => (
          <motion.div
            key={intent.id || i}
            initial={{ opacity: 0, x: -20 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ delay: i * 0.1 }}
          >
            <IntentCard {...intent} />
          </motion.div>
        ))}
        {intents.length === 0 && (
          <p className="text-gray-500 text-center italic mt-10">No active intents in the stream.</p>
        )}
      </div>
    </div>
  );
};
