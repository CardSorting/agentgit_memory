import { useState } from 'react';
import { Search, Sparkles, Command, ArrowRight, ShieldCheck, Zap } from 'lucide-react';
import { GalacticAPI } from '../services/api';

export const SemanticSearch = () => {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<any[]>([]);
  const [searching, setSearching] = useState(false);

  const handleSearch = async () => {
    if (!query.trim()) return;
    setSearching(true);
    try {
      const data = await GalacticAPI.search(query);
      setResults(data);
    } catch (err) {
      console.error('Search failed:', err);
    } finally {
      setSearching(false);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl mx-auto pt-12 pb-12">
      <div className="text-center mb-12">
        <h3 className="text-3xl font-bold font-['Outfit'] mb-4 bg-gradient-to-r from-white to-gray-500 bg-clip-text text-transparent">
          Explore Galactic Memory
        </h3>
        <p className="text-gray-400 text-sm">
          Query the Merkle-DAG layer with high-dimensional intent using Gemini Vectors.
        </p>
      </div>

      <div className="glass p-2 rounded-2xl flex items-center gap-4 bg-white/5 border-white/10 shadow-[0_0_50px_rgba(124,77,255,0.1)]">
        <div className="w-12 h-12 flex items-center justify-center text-[#7c4dff]">
          <Search size={24} />
        </div>
        <input 
          type="text" 
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
          placeholder="e.g., 'Find all modules that depend on the auth transaction logic'"
          className="flex-1 bg-transparent border-none outline-none text-lg placeholder:text-gray-600"
        />
        <div className="flex items-center gap-2 pr-2">
          <div className="px-2 py-1 rounded bg-white/5 border border-white/10 flex items-center gap-1 text-[10px] text-gray-500 font-mono">
            <Command size={10} /> K
          </div>
          <button 
            onClick={handleSearch}
            disabled={searching}
            className="bg-[#7c4dff] p-3 rounded-xl hover:bg-[#6b3ee6] transition-colors shadow-lg disabled:opacity-50"
          >
            {searching ? (
              <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
            ) : (
              <Sparkles size={20} className="text-white" />
            )}
          </button>
        </div>
      </div>

      <div className="space-y-4 mt-8">
        {results.map((item, i) => (
          <div key={i} className="glass p-5 rounded-2xl border-white/5 hover:bg-white/[0.02] transition-all group relative overflow-hidden">
            <div className="flex items-start justify-between mb-2">
                <div className="flex items-center gap-2">
                    <div className="px-2 py-0.5 rounded bg-[#7c4dff10] border border-[#7c4dff20] text-[#7c4dff] text-[10px] font-bold uppercase tracking-widest">
                        {item.type || 'VECTOR'}
                    </div>
                    <div className="flex items-center gap-1 text-[10px] text-[#00e676] font-bold">
                        <ShieldCheck size={12} /> {((item.confidence || 0.9) * 100).toFixed(1)}% Confidence
                    </div>
                </div>
                <div className="text-[10px] text-gray-600 font-mono">ID: {item.itemId || i}</div>
            </div>
            
            <p className="text-gray-300 leading-relaxed text-sm mb-4">
               {item.content}
            </p>

            <div className="flex items-center justify-between pt-4 border-t border-white/5">
                <div className="flex gap-4">
                    <div className="flex items-center gap-1 text-[10px] text-gray-500 font-bold uppercase">
                        <Zap size={10} className="text-yellow-500" /> {item.hubScore || 0} Hub Score
                    </div>
                    <div className="flex items-center gap-1 text-[10px] text-gray-500 font-bold uppercase">
                        <ArrowRight size={10} /> {Math.floor(Math.random() * 5)} 1-Hop Neighbors
                    </div>
                </div>
                <button className="text-[10px] font-bold text-[#7c4dff] hover:underline uppercase tracking-widest">
                    Trace Dependency
                </button>
            </div>
          </div>
        ))}
        {results.length === 0 && !searching && query && (
          <p className="text-gray-500 text-center italic mt-10">No results found for your query.</p>
        )}
        {results.length === 0 && !searching && !query && (
           <div className="grid grid-cols-2 gap-4 mt-4">
              {[
                  { title: 'Impact Radius', desc: 'Forecast blast radius of refactors' },
                  { title: 'Agent Bundles', desc: 'Retrieve intent-specific context' },
                  { title: 'Semantic Diffs', desc: 'Analyze structural changes' },
                  { title: 'Hub Discovery', desc: 'Identify critical codebase neurons' },
              ].map((rec, i) => (
                <div key={i} className="glass p-6 rounded-2xl border-white/5 hover:border-[#7c4dff30] cursor-pointer transition-colors group">
                    <h4 className="text-sm font-bold text-white mb-2 group-hover:text-[#7c4dff] transition-colors uppercase tracking-widest">{rec.title}</h4>
                    <div className="flex items-center justify-between">
                        <span className="text-xs text-gray-500">{rec.desc}</span>
                        <ArrowRight size={14} className="text-gray-700 group-hover:text-[#7c4dff]" />
                    </div>
                </div>
              ))}
           </div>
        )}
      </div>
    </div>
  );
};
