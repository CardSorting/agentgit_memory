import { useState } from 'react';
import {
  Network,
  Search,
  Activity,
  Layers,
  Settings,
  ShieldCheck,
  Cpu,
  ArrowRight,
  GitPullRequest,
  Database,
  Users
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { NexusGraph } from './components/NexusGraph';
import { MerkleExplorer } from './components/MerkleExplorer';
import { SemanticSearch } from './components/SemanticSearch';
import { Telemetry } from './components/Telemetry';
import { SwarmRepositoryList } from './components/SwarmRepositoryList';
import { IntentStream } from './components/IntentStream';
import { AgentHub } from './components/AgentHub';

const SidebarItem = ({ icon: Icon, label, active, onClick, badge }: any) => (
  <div
    onClick={onClick}
    className={`flex items-center gap-3 px-4 py-2.5 cursor-pointer transition-all duration-300 rounded-lg group ${active ? 'bg-[#7c4dff20] text-[#7c4dff]' : 'text-gray-400 hover:text-white hover:bg-white/5'
      }`}
  >
    <Icon size={18} className={active ? 'text-[#7c4dff]' : 'group-hover:text-white'} />
    <span className="font-medium text-sm">{label}</span>
    {badge && (
      <span className="ml-auto text-[10px] bg-[#7c4dff] text-white px-1.5 py-0.5 rounded-full font-bold">
        {badge}
      </span>
    )}
    {!badge && active && <motion.div layoutId="active" className="ml-auto w-1 h-3 bg-[#7c4dff] rounded-full" />}
  </div>
);

function App() {
  const [activeTab, setActiveTab] = useState('Repositories');

  const renderContent = () => {
    switch (activeTab) {
      case 'Repositories':
        return <SwarmRepositoryList />;
      case 'Intents':
        return <IntentStream />;
      case 'Nexus':
        return <NexusGraph />;
      case 'Merkle':
        return <MerkleExplorer />;
      case 'Search':
        return <SemanticSearch />;
      case 'Telemetry':
        return <Telemetry />;
      case 'Agents':
        return <AgentHub />;
      default:
        return (
          <div className="glass-card h-full min-h-[500px] flex items-center justify-center border-dashed border-white/20">
            <div className="text-center">
              <Activity size={48} className="mx-auto mb-4 text-[#7c4dff] opacity-50" />
              <h3 className="text-xl font-bold font-['Outfit'] mb-2">Initializing {activeTab} Engine</h3>
              <p className="text-gray-500 text-sm max-w-sm">
                Connecting to AgentGit Merkle-DAG layer... Establishing unidirectional context streams.
              </p>
            </div>
          </div>
        );
    }
  };

  return (
    <div className="galx-layout overflow-hidden flex font-['Inter'] text-white">
      {/* Sidebar */}
      <aside className="w-68 glass border-r border-white/10 flex flex-col p-6 z-10">
        <div className="flex items-center gap-3 mb-10 px-2">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#7c4dff] to-[#4a148c] flex items-center justify-center font-bold text-white shadow-[0_0_20px_rgba(124,77,255,0.4)]">
            X
          </div>
          <span className="font-['Outfit'] text-2xl font-bold tracking-tight">galx.ai</span>
        </div>

        <div className="mb-6">
          <p className="px-4 text-[10px] font-bold text-gray-500 uppercase tracking-widest mb-3">Discovery</p>
          <nav className="space-y-1">
            <SidebarItem icon={Layers} label="Repositories" active={activeTab === 'Repositories'} onClick={() => setActiveTab('Repositories')} />
            <SidebarItem icon={GitPullRequest} label="Intent Stream" active={activeTab === 'Intents'} onClick={() => setActiveTab('Intents')} badge="12" />
            <SidebarItem icon={Search} label="Global Search" active={activeTab === 'Search'} onClick={() => setActiveTab('Search')} />
          </nav>
        </div>

        <div className="mb-6">
          <p className="px-4 text-[10px] font-bold text-gray-500 uppercase tracking-widest mb-3">Memory Layer</p>
          <nav className="space-y-1">
            <SidebarItem icon={Network} label="Nexus Graph" active={activeTab === 'Nexus'} onClick={() => setActiveTab('Nexus')} />
            <SidebarItem icon={Database} label="Merkle Explorer" active={activeTab === 'Merkle'} onClick={() => setActiveTab('Merkle')} />
          </nav>
        </div>

        <div className="mb-6">
          <p className="px-4 text-[10px] font-bold text-gray-500 uppercase tracking-widest mb-3">Swarm Ops</p>
          <nav className="space-y-1">
            <SidebarItem icon={Users} label="Agent Hub" active={activeTab === 'Agents'} onClick={() => setActiveTab('Agents')} />
            <SidebarItem icon={Activity} label="Telemetry" active={activeTab === 'Telemetry'} onClick={() => setActiveTab('Telemetry')} />
            <SidebarItem icon={ShieldCheck} label="Mutex Status" active={activeTab === 'Swarm'} onClick={() => setActiveTab('Swarm')} />
          </nav>
        </div>

        <div className="mt-auto pt-6 border-t border-white/10 space-y-1">
          <SidebarItem 
            icon={Database} 
            label="Bootstrap Env" 
            onClick={async () => {
              if (confirm('Seeding real knowledge nodes into AgentGit Core?')) {
                const res = await fetch('http://localhost:3001/api/bootstrap', { method: 'POST' });
                const data = await res.json();
                alert(data.message || 'Bootstrap complete');
              }
            }}
          />
          <SidebarItem icon={Cpu} label="System Config" />
          <SidebarItem icon={Settings} label="Settings" />
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 flex flex-col relative overflow-hidden bg-black/10">
        {/* Top Navbar */}
        <header className="h-20 flex items-center justify-between px-10 border-b border-white/5 glass z-10 backdrop-blur-xl">
          <div className="flex items-center gap-6">
            <div>
              <h2 className="text-xl font-bold font-['Outfit'] text-white">{activeTab}</h2>
              <p className="text-[10px] text-gray-500 font-mono tracking-widest uppercase mt-0.5">galx-swarm-01 // PRODUCTION</p>
            </div>
            <div className="h-8 w-[1px] bg-white/10 mx-2" />
            <div className="flex items-center gap-4">
              <div className="px-2.5 py-1 rounded bg-[#00e67610] border border-[#00e67630] text-[#00e676] text-[10px] font-bold tracking-widest uppercase">
                99.9% Uptime
              </div>
              <div className="px-2.5 py-1 rounded bg-[#7c4dff10] border border-[#7c4dff30] text-[#7c4dff] text-[10px] font-bold tracking-widest uppercase">
                L1 Cache Active
              </div>
            </div>
          </div>

          <div className="flex items-center gap-8">
            <div className="flex flex-col items-end gap-1">
              <div className="flex items-center gap-2 text-xs text-gray-400 font-medium">
                <span className="w-2 h-2 rounded-full bg-[#00e676] animate-pulse" />
                8 Autonomous Workers Active
              </div>
              <div className="text-[9px] text-[#00e676] font-mono tracking-tighter opacity-70">
                MERKLE_ROOT_SYNC: 0x7f83...b12a
              </div>
            </div>
            <button className="btn-primary flex items-center gap-2 text-sm px-5 py-2.5 h-auto">
              Deploy Swarm <ArrowRight size={16} />
            </button>
          </div>
        </header>

        {/* Dynamic Viewport */}
        <div className="flex-1 p-10 overflow-y-auto">
          <div className="max-w-[1400px] mx-auto min-h-full">
            <AnimatePresence mode="wait">
              <motion.div
                key={activeTab}
                initial={{ opacity: 0, y: 30 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -20 }}
                transition={{ duration: 0.4, ease: [0.23, 1, 0.32, 1] }}
                className="h-full"
              >
                {renderContent()}
              </motion.div>
            </AnimatePresence>
          </div>
        </div>
      </main>
    </div>
  );
}

export default App;
