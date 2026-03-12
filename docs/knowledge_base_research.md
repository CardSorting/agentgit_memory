# AgentGit Memory Layer: Research Documentation

## 1. Overview
AgentGit is an AI-Native version control and memory layer explicitly built for Large Language Model (LLM) agents and swarm intelligence. It utilizes **Google Cloud Firestore** as its backing store to provide a Git-style branching and commit model, but optimized for the access patterns, persistence needs, and operational paradigms of autonomous agents.

By moving version control from a local file-system into a managed cloud database (Firestore) with native MCP (Model Context Protocol) integration, it functions as a highly granular and structural **Knowledge Base / Memory Storage** system for agents.

## 2. Core Architecture

The architecture is built around a structured, hierarchical document model in Firestore:

### Workspace & Repository Scoping
- **`Workspace` (`src/core/workspace.ts`)**: Scopes everything to a specific `userId` and `projectId` (path: `users/{userId}/projects/{projectId}`). It handles repository creation, forking, cloning, pushing, and pulling.
- **`Repository` (`src/core/repository.ts`)**: The core interaction object representing a Git repository (path: `.../repos/{repoId}`). It implements standard Git directives via transactional operations on Firestore collections:
  - **Branches**: Track the active `head` (commit ID).
  - **Nodes (Commits)**: Form a DAG (Directed Acyclic Graph) via a `parentId` reference. They contain metadata, commit messages, author info, and a pointer to the file `tree`.
  - **Tags**: Snapshot references to specific Nodes.
  - **RefLog & Stashes**: Operational history and temporary state shelves.

### File Tree & Content Addressed Storage (CAS)
- **`FileTree` (`src/core/file-tree.ts`)**: Manages the blobs (files). 
  - File blobs are stored in the repo's `files` subcollection. 
  - They are keyed using **CAS** (Content Addressed Storage) using an SHA-256 hash of their content and encoding (`crypto.createHash('sha256').update(content)...`). This ensures identical files across different commits only take up a single document.
  - The `MemoryNode` (Commit) contains a `tree` map detailing `{ "path/to/file": "fileDocId" }`.

## 3. The Knowledge Base / Operations

AgentGit operates fundamentally as an agent's persistent memory and knowledge graph.

### Storage & Retrieval
- **Granular Commits**: Every write, delete, or structure change made by an agent results in a new `MemoryNode` (commit). This allows for micro-versioning.
- **Tree Maps**: The current "state" of the knowledge base is just a fast lookup in the commit's `tree` dictionary, mapping paths directly to Firestore Blob documents.
- **Time Travel & Recovery**: Since history is a permanent DAG, the platform natively supports `timeTravel` (rolling a branch back to an exact timestamp) and `recoverFile` (scanning history to resurrect dropped data).

### Agentic & Swarm Features
- **MCP Server (`src/core/mcp.ts`)**: AgentGit exposes its abilities natively to LLMs via the Model Context Protocol. Tools like `agentgit_read_file`, `agentgit_write_file`, `agentgit_diff`, and `agentgit_bisect` are directly invocable.
- **Knowledge Summarization**: The `summarize()` method enables "memory compaction". It allows agents to aggregate a long history of decisions into a single summary node, avoiding context window bloat for LLMs.
- **Swarm Mutex/File Claiming**: To prevent multi-agent collisions, the `FileTree` implements `claimFile` and `releaseFile` locking primitives. If Agent A claims a file, Agent B will receive a `FILE_LOCKED` error if they attempt to modify it.
- **Context & Blast Radius Analysis**: Tools like `agentgit_context_graph` (finding frequently co-modified files) and `agentgit_blast_radius` (measuring dependency depth of a file change) provide the agent with deep semantic insights into the repository structure.
- **Ghost Branches**: Agents can spawn ephemeral branches (`agentgit_create_ghost_branch`) to test speculative changes safely. These branches automatically self-destruct during the internal `gc()` (Garbage Collection) routine after 1 hour.

### Environment & Token Telemetry
- **`EnvironmentTracker` (`src/core/tracker.ts`)**: Every commit calculates and records the LLM API costs (via `promptTokens` and `completionTokens`) alongside system telemetry (OS, Node version). This makes the knowledge base effectively self-auditing concerning resource expenditure.

## 4. Conclusion
AgentGit transforms the traditionally human-centric Git CLI into a highly queryable, database-backed, programmatic memory engine. By natively addressing LLM context limitations (via summary compaction), collision risks (via claim locking), and cost monitoring (via telemetry), it serves as a highly advanced knowledge foundation for multi-agent enterprise systems.
