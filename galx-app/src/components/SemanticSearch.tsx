import { useState } from 'react';
import { Search, Sparkles, Command, ArrowRight } from 'lucide-react';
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
    <div className="space-y-6 max-w-4xl mx-auto pt-12">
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

      <div className="grid grid-cols-2 gap-4 mt-12">
        {(results.length > 0 ? results : [
          { title: 'Impact Radius', desc: 'Forecast blast radius of refactors' },
          { title: 'Agent Bundles', desc: 'Retrieve intent-specific context' },
          { title: 'Semantic Diffs', desc: 'Analyze structural changes' },
          { title: 'Hub Discovery', desc: 'Identify critical codebase neurons' },
        ]).map((item, i) => (
          <div key={i} className="glass p-4 rounded-xl border-white/5 hover:border-[#7c4dff30] transition-colors cursor-pointer group">
            <h4 className="text-sm font-bold font-['Outfit'] mb-1 group-hover:text-[#7c4dff] transition-colors">{item.title}</h4>
            <div className="flex items-center justify-between">
              <span className="text-xs text-gray-500">{item.desc}</span>
              <ArrowRight size={12} className="text-gray-700 group-hover:text-[#7c4dff]" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
