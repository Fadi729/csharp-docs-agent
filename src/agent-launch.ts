import { closeSync, existsSync, openSync, readSync, realpathSync } from "fs";
import { dirname, join } from "path";

export type AgentLaunch = { command: string; prefixArgs: string[] };

function startsWithShebang(path: string): boolean {
  let fd: number | undefined;
  try {
    fd = openSync(path, "r");
    const buf = Buffer.alloc(2);
    const n = readSync(fd, buf, 0, 2, 0);
    return n >= 2 && buf[0] === 0x23 && buf[1] === 0x21;
  } catch {
    return false;
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
}

/**
 * How to spawn an `agent` path. Cursor CLI used to be a bash wrapper next to a
 * bundled Node; it is now often a native binary. Running that binary as
 * `bash <path>` yields `<path>: <path>: cannot execute binary file`.
 */
export function launchForAgentPath(agentPath: string): AgentLaunch {
  try {
    const scriptDir = dirname(realpathSync(agentPath));
    const nodeBin = join(scriptDir, "node");
    const indexJs = join(scriptDir, "index.js");
    if (existsSync(nodeBin) && existsSync(indexJs)) {
      return { command: nodeBin, prefixArgs: ["--use-system-ca", indexJs] };
    }
  } catch {
    // Fall through to shebang vs binary.
  }

  if (startsWithShebang(agentPath)) {
    return { command: "/bin/bash", prefixArgs: [agentPath] };
  }

  return { command: agentPath, prefixArgs: [] };
}
