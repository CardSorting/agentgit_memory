export interface Repo {
  id: string;
  name: string;
  description: string;
  agents: number;
  updates: number;
  stars: string;
}

export interface NexusData {
  nodes: Array<{ id: string; label: string; type: string }>;
  edges: Array<{ source: string; target: string; type: string }>;
}

export interface TelemetryData {
  metrics: {
    latency: string;
    cost: string;
    deduplication: string;
    mutexes: number;
  };
  events: string[];
}

const BASE_URL = 'http://localhost:3001/api';

export interface Intent {
  id: string;
  agentId: string;
  action: string;
  timestamp: string;
  status: 'PENDING' | 'EXECUTING' | 'COMPLETED';
}

export const GalacticAPI = {
  async getRepos(): Promise<Repo[]> {
    const res = await fetch(`${BASE_URL}/repos`);
    return res.json();
  },

  async getNexusData(repoId: string): Promise<NexusData> {
    const res = await fetch(`${BASE_URL}/repos/${repoId}/nexus`);
    return res.json();
  },

  async getTelemetry(): Promise<TelemetryData> {
    const res = await fetch(`${BASE_URL}/telemetry`);
    return res.json();
  },

  async search(query: string): Promise<any[]> {
    const res = await fetch(`${BASE_URL}/search?q=${encodeURIComponent(query)}`);
    return res.json();
  },

  async getIntents(): Promise<Intent[]> {
    const res = await fetch(`${BASE_URL}/intents`);
    return res.json();
  },

  async getAgents(): Promise<any[]> {
    const res = await fetch(`${BASE_URL}/agents`);
    return res.json();
  },

  async getMerkleTree(): Promise<any[]> {
    const res = await fetch(`${BASE_URL}/merkle`);
    return res.json();
  }
};
