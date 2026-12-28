import { closeSync, existsSync, openSync, readSync, realpathSync } from "fs";
import { dirname, join } from "path";

export type AgentLaunch = {
  command: string;
  prefixArgs: string[];
  /**
   * Headless WebFetch/shell otherwise stops for approval. Cursor CLI wants
   * `--force`; Grok agent-host wants `--always-approve` and rejects the other.
   */
  autoApproveArgs: string[];
};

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
      return {
        command: nodeBin,
        prefixArgs: ["--use-system-ca", indexJs],
        autoApproveArgs: ["--force"],
      };
    }
  } catch {
    // Fall through to shebang vs binary.
  }

  if (startsWithShebang(agentPath)) {
    return { command: "/bin/bash", prefixArgs: [agentPath], autoApproveArgs: ["--force"] };
  }

  return { command: agentPath, prefixArgs: [], autoApproveArgs: ["--always-approve"] };
}

export function agentPrintArgs(
  launch: AgentLaunch,
  options: { model: string; resumeId?: string; prompt: string },
): string[] {
  const args = [
    ...launch.prefixArgs,
    "-p",
    ...launch.autoApproveArgs,
    "--trust",
    "--mode",
    "ask",
    "--model",
    options.model,
    "--output-format",
    "stream-json",
    "--stream-partial-output",
  ];
  if (options.resumeId) args.push("--resume", options.resumeId);
  args.push("--", options.prompt);
  return args;
}
