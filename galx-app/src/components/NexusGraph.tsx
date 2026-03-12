import { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import { Network, Share2, GitBranch } from 'lucide-react';
import { GalacticAPI } from '../services/api';
import type { NexusData } from '../services/api';

const GraphNode = ({ x, y, label, type }: any) => (
  <motion.div 
    initial={{ scale: 0, opacity: 0 }}
    animate={{ scale: 1, opacity: 1 }}
    transition={{ delay: Math.random() * 0.5 }}
    style={{ left: `${x}%`, top: `${y}%` }}
    className="absolute -translate-x-1/2 -translate-y-1/2 group cursor-pointer"
  >
    <div className={`w-12 h-12 rounded-full glass flex items-center justify-center border-2 ${
      type === 'core' ? 'border-[#7c4dff] shadow-[0_0_20px_rgba(124,77,255,0.4)]' : 'border-white/10'
    } transition-all duration-300 group-hover:scale-110 group-hover:border-[#00e676]`}>
      {type === 'core' ? <Share2 size={20} className="text-[#7c4dff]" /> : <GitBranch size={18} className="text-gray-400" />}
    </div>
    <div className="mt-2 text-[10px] font-bold tracking-wider text-center bg-black/50 px-2 py-0.5 rounded backdrop-blur-sm opacity-0 group-hover:opacity-100 transition-opacity whitespace-nowrap">
      {label}
    </div>
  </motion.div>
);

export const NexusGraph = () => {
  const [data, setData] = useState<NexusData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    GalacticAPI.getNexusData('galx-default').then(setData).finally(() => setLoading(false));
  }, []);

  if (loading) return (
    <div className="h-[600px] flex items-center justify-center glass rounded-2xl">
      <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-[#7c4dff]"></div>
    </div>
  );

  // Simple layout logic for mock-to-real nodes
  const nodes = (data?.nodes || []).map((n, i) => {
    const angle = (i / (data?.nodes.length || 1)) * 2 * Math.PI;
    const radius = n.type === 'core' ? 0 : 35;
    return {
      ...n,
      x: 50 + Math.cos(angle) * radius,
      y: 50 + Math.sin(angle) * radius
    };
  });

  return (
    <div className="relative w-full h-[600px] bg-[#050508] rounded-2xl overflow-hidden border border-white/5">
      {/* Starfield background */}
      <div className="absolute inset-0 opacity-20 pointer-events-none">
        {[...Array(50)].map((_, i) => (
          <div 
            key={i} 
            className="absolute bg-white rounded-full" 
            style={{ 
              width: Math.random() * 2 + 'px', 
              height: Math.random() * 2 + 'px',
              left: Math.random() * 100 + '%',
              top: Math.random() * 100 + '%',
              opacity: Math.random()
            }} 
          />
        ))}
      </div>

      {/* Grid Lines */}
      <div className="absolute inset-0" style={{ backgroundImage: 'radial-gradient(circle, rgba(255,255,255,0.05) 1px, transparent 1px)', backgroundSize: '40px 40px' }} />

      <div className="absolute top-6 left-6 z-10">
        <div className="flex items-center gap-2 mb-1">
          <Network size={16} className="text-[#7c4dff]" />
          <h4 className="font-['Outfit'] font-bold text-white/80 uppercase tracking-widest text-xs">Knowledge Graph v2.4</h4>
        </div>
        <p className="text-[10px] text-gray-500 font-mono">Status: Bidirectional Sync Active • {nodes.length} Nodes</p>
      </div>

      {/* Swarm Activity Overlay */}
      <div className="absolute top-6 right-6 z-10 glass border-white/5 p-3 rounded-xl flex flex-col gap-2">
        <div className="flex items-center gap-2">
           <div className="w-1.5 h-1.5 rounded-full bg-[#00e676] animate-ping" />
           <span className="text-[9px] font-bold text-gray-400 uppercase tracking-widest">Active Swarm Activity</span>
        </div>
        <div className="space-y-1">
           <div className="text-[10px] text-white/60 flex justify-between gap-4">
              <span>Alpha-7</span>
              <span className="text-[#7c4dff]">WRITING...</span>
           </div>
           <div className="text-[10px] text-white/60 flex justify-between gap-4">
              <span>Delta-9</span>
              <span className="text-[#00e676]">SYNCED</span>
           </div>
        </div>
      </div>

      {/* Connecting Lines */}
      <svg className="absolute inset-0 w-full h-full pointer-events-none opacity-20">
        {(data?.edges || []).map((edge, i) => {
          const source = nodes.find(n => n.id === edge.sourceId);
          const target = nodes.find(n => n.id === edge.targetId);
          if (!source || !target) return null;
          return (
            <line 
              key={i}
              x1={`${source.x}%`} 
              y1={`${source.y}%`} 
              x2={`${target.x}%`} 
              y2={`${target.y}%`} 
              stroke="white" 
              strokeWidth="1" 
            />
          );
        })}
      </svg>

      {nodes.map((node, i) => (
        <GraphNode key={i} {...node} />
      ))}

      <div className="absolute bottom-6 right-6 flex gap-3">
        <button className="glass px-3 py-1.5 rounded text-[10px] font-bold text-white/60 hover:text-white transition-colors">TRAVERSE</button>
        <button className="glass px-3 py-1.5 rounded text-[10px] font-bold text-[#7c4dff] border-[#7c4dff40]">EXTRACT SUBGRAPH</button>
      </div>
    </div>
  );
};
