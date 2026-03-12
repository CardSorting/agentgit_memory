export interface Repo {
  name: string;
  head: string;
}

export interface NexusData {
  nodes: Array<{ id: string; label: string; type: string }>;
  edges: Array<{ sourceId: string; targetId: string; type: string }>;
}

export interface TelemetryData {
  throughput: number;
  latency: string;
  cost: string;
}

const BASE_URL = 'http://localhost:3001/api';

export interface Intent {
  agent: string;
  intent: string;
  status: string;
  time: string;
  repo: string;
}

export interface Agent {
  name: string;
  role: string;
  score: number;
  tasks: number;
  status: string;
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

  async getAgents(): Promise<Agent[]> {
    const res = await fetch(`${BASE_URL}/agents`);
    return res.json();
  },

  async getMerkleTree(): Promise<any[]> {
    const res = await fetch(`${BASE_URL}/merkle`);
    return res.json();
  }
};
