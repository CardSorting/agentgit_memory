import { useState, useEffect } from 'react';
import { ChevronRight, FileText, Folder, HardDrive, Hash, Shield } from 'lucide-react';
import { GalacticAPI } from '../services/api';

const TreeItem = ({ name, type, hash, children, depth = 0 }: any) => {
  const [isOpen, setIsOpen] = useState(depth === 0);

  return (
    <div className="select-none">
      <div 
        onClick={() => setIsOpen(!isOpen)}
        className={`flex items-center gap-3 px-3 py-2 cursor-pointer hover:bg-white/5 transition-colors rounded-lg group ${depth === 0 ? 'bg-white/5 mb-1' : ''}`}
        style={{ marginLeft: `${depth * 12}px` }}
      >
        <div className="flex items-center gap-2">
          {type === 'folder' && (
            <ChevronRight 
              size={14} 
              className={`text-gray-500 transition-transform ${isOpen ? 'rotate-90' : ''}`} 
            />
          )}
          {type === 'folder' ? (
            <Folder size={16} className="text-[#7c4dff]" />
          ) : (
            <FileText size={16} className="text-gray-400" />
          )}
        </div>
        <span className="text-sm font-medium text-white/80">{name}</span>
        <div className="ml-auto flex items-center gap-3 opacity-0 group-hover:opacity-100 transition-opacity">
          <span className="font-mono text-[9px] text-[#00e676] bg-[#00e67610] px-1.5 py-0.5 rounded border border-[#00e67620]">
            {(hash || '').substring(0, 8)}
          </span>
          <Shield size={12} className="text-gray-600" />
        </div>
      </div>
      
      {isOpen && children && (
        <div className="mt-0.5">
          {children.map((child: any, i: number) => (
            <TreeItem key={i} {...child} depth={depth + 1} />
          ))}
        </div>
      )}
    </div>
  );
};

export const MerkleExplorer = () => {
  const [treeData, setTreeData] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    GalacticAPI.getMerkleTree().then(setTreeData).finally(() => setLoading(false));
  }, []);

  if (loading) return (
    <div className="h-full flex items-center justify-center glass rounded-2xl">
      <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-[#7c4dff]"></div>
    </div>
  );

  return (
    <div className="glass-card flex flex-col h-full bg-[#0a0a12]/50">
      <div className="flex items-center justify-between mb-6 pb-4 border-b border-white/5">
        <div className="flex items-center gap-3">
          <HardDrive size={20} className="text-[#7c4dff]" />
          <div>
            <h3 className="font-['Outfit'] font-bold text-lg">Merkle Snapshot</h3>
            <p className="text-[10px] text-gray-500 font-mono">ID: snap_2026_03_12_v1</p>
          </div>
        </div>
        <div className="flex items-center gap-2 text-[10px] font-mono text-gray-500">
          <Hash size={12} />
          MERKLE_ROOT_CONSENSUS
        </div>
      </div>
      
      <div className="flex-1 overflow-y-auto pr-2 custom-scrollbar">
        {treeData.map((item, i) => (
          <TreeItem key={i} {...item} />
        ))}
        {treeData.length === 0 && (
          <p className="text-gray-500 text-center italic mt-10">No Merkle snapshot data available.</p>
        )}
      </div>

      <div className="mt-6 pt-4 border-t border-white/5 flex gap-4">
        <div className="flex-1 glass p-3 rounded-lg flex items-center justify-between">
          <span className="text-[10px] text-gray-500 uppercase tracking-widest font-bold">CAS Deduplication</span>
          <span className="text-[#00e676] text-xs font-bold font-mono">84% SAVINGS</span>
        </div>
        <div className="flex-1 glass p-3 rounded-lg flex items-center justify-between">
          <span className="text-[10px] text-gray-500 uppercase tracking-widest font-bold">Tree Depth</span>
          <span className="text-[#7c4dff] text-xs font-bold font-mono">12 LAYERS</span>
        </div>
      </div>
    </div>
  );
};
