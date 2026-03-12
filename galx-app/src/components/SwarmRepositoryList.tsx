import { useState, useEffect } from 'react';
import { Users, Activity, ExternalLink, Star } from 'lucide-react';
import { GalacticAPI } from '../services/api';
import type { Repo } from '../services/api';

const RepoCard = ({ name, description, agents, updates, stars }: any) => (
  // ... (RepoCard code remains same)
  <div className="glass p-6 rounded-2xl border-white/5 hover:border-[#7c4dff50] transition-all group relative overflow-hidden">
    <div className="absolute top-0 right-0 p-4 opacity-20 group-hover:opacity-100 transition-opacity">
      <Star size={18} className="text-[#00e676]" />
    </div>
    
    <div className="flex items-center gap-3 mb-4">
      <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#7c4dff] to-[#4a148c] flex items-center justify-center font-bold text-lg">
        {name[0].toUpperCase()}
      </div>
      <div>
        <h3 className="font-['Outfit'] font-bold text-white group-hover:text-[#7c4dff] transition-colors flex items-center gap-2">
          {name} <ExternalLink size={12} className="opacity-40" />
        </h3>
        <p className="text-[10px] text-gray-500 font-mono tracking-tighter">SWARM_ID: {Math.random().toString(36).substring(7).toUpperCase()}</p>
      </div>
    </div>

    <p className="text-sm text-gray-400 mb-6 line-clamp-2 leading-relaxed">
      {description}
    </p>

    <div className="flex items-center justify-between pt-4 border-t border-white/5">
      <div className="flex items-center gap-4">
        <div className="flex items-center gap-1.5 text-[10px] text-gray-500 uppercase font-bold tracking-widest">
          <Users size={12} className="text-[#00e676]" /> {agents} Agents
        </div>
        <div className="flex items-center gap-1.5 text-[10px] text-gray-500 uppercase font-bold tracking-widest">
          <Activity size={12} className="text-[#7c4dff]" /> {updates}m ago
        </div>
      </div>
      <div className="text-[10px] font-mono text-gray-600">
        {stars} nodes
      </div>
    </div>
  </div>
);

export const SwarmRepositoryList = () => {
  const [repos, setRepos] = useState<Repo[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    GalacticAPI.getRepos().then(data => {
      setRepos(data || []);
      setLoading(false);
    }).catch(err => {
      console.error('Failed to fetch repos:', err);
      setLoading(false);
    });
  }, []);

  if (loading) return (
    <div className="h-full flex items-center justify-center">
      <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-[#7c4dff]"></div>
    </div>
  );

  return (
    <div className="space-y-8">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold font-['Outfit'] mb-1">Context Repositories</h2>
          <p className="text-gray-500 text-sm italic">"GitHub for Agents: Where swarms build collective intelligence."</p>
        </div>
        <button className="btn-primary px-6">Initialize New Swarm</button>
      </div>

      <div className="grid grid-cols-3 gap-6">
        {repos.map((repo, i) => (
          <RepoCard key={repo.id || i} {...repo} />
        ))}
      </div>
    </div>
  );
};
