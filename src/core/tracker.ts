import * as os from 'os';

export interface EnvironmentMetadata {
  osName: string;
  osVersion: string;
  osArch: string;
  hostName: string;
  nodeVersion: string;
  timestamp: string;
}

export class EnvironmentTracker {
  /**
   * Captures the current system and process environment metadata.
   * This is stored with every commit to provide rich context about
   * where and when the agent action occurred, inspired by Cline's context tracking.
   */
  static capture(): EnvironmentMetadata {
    return {
      osName: os.platform(),
      osVersion: os.release(),
      osArch: os.arch(),
      hostName: os.hostname(),
      nodeVersion: process.version,
      timestamp: new Date().toISOString(),
    };
  }
}
