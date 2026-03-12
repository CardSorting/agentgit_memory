export class AgentGitError extends Error {
  constructor(message: string, public code: string) {
    super(message);
    this.name = 'AgentGitError';
  }
}
