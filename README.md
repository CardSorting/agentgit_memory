# AgentGit

An AI-native version control and memory layer for agents using Firebase/Firestore. Full git-style capabilities — zero permission setup. Agents get **complete repo scope** immediately.

## Architecture

```
users/{userId}/projects/{projectId}/repos/{repoId}/
  branches/  nodes/  tags/  files/  stashes/
```

## Features

| Capability | Method | Description |
|---|---|---|
| **Commit** | `commit()` | Atomic Firestore transaction |
| **Branch** | `createBranch()` / `deleteBranch()` | Full branching, no gates |
| **Checkout** | `checkout()` | Resolve branch, tag, or node ID |
| **Merge** | `merge()` | Combine branches |
| **Tag** | `tag()` / `listTags()` | Immutable snapshots |
| **History** | `history()` | Walk the commit tree |
| **Diff** | `diff()` | Compare file trees between refs |
| **Stash** | `stash()` / `stashPop()` | Temp save without committing |
| **Reset** | `reset()` | Move branch head backward |
| **Revert** | `revert()` | Create inverse commit |
| **Cherry-pick** | `cherryPick()` | Apply commit to another branch |
| **Status** | `status()` | Branch overview (head, files, depth) |
| **Blame** | `blame()` | Find who last changed a file |
| **Fork** | `Workspace.fork()` | Deep-copy a repo |
| **Files** | `files().writeFile()` / `readFile()` / etc. | Virtual file tree on branches |

## Quick Start

```typescript
import { Connection, Workspace } from 'agentgit';

const conn = new Connection({ projectId: 'your-gcp-project' });
const ws = new Workspace(conn, 'agent-alice', 'my-project');
await ws.init();

const repo = await ws.createRepo('code-v1');
const ft = repo.files();

// Write files
await ft.writeFile('main', 'src/app.ts', 'console.log("hello")', 'Agent1');

// Branch, experiment, merge
await repo.createBranch('exp', 'main');
await ft.writeFile('exp', 'src/app.ts', '/* new logic */', 'Agent1');
await repo.merge('exp', 'main', 'Agent1');

// Diff, blame, stash, cherry-pick, reset, revert, fork — all zero-setup
const diff = await repo.diff('main', 'exp');
const blame = await repo.blame('main', 'src/app.ts');
const stashId = await repo.stash('main');
const forked = await ws.fork('code-v1', 'code-v1-fork');
```

## Zero-Permission Philosophy

Agents are the primary operators. There are no ACLs, role checks, or approval flows within a repo scope. The agent connects, gets a workspace, and has **full authority** over its repos. Isolation is achieved through the Firestore path hierarchy (`userId/projectId`), not through permission gates.
