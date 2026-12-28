import assert from "node:assert/strict";
import { chmodSync, mkdtempSync, realpathSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { agentPrintArgs, launchForAgentPath } from "./agent-launch.ts";

function tempDir(): string {
  return mkdtempSync(join(tmpdir(), "agent-launch-"));
}

function writeExecutable(path: string, contents: string | Buffer) {
  writeFileSync(path, contents);
  chmodSync(path, 0o755);
}

test("uses bundled Node when node and index.js sit next to the agent", () => {
  const dir = tempDir();
  const agent = join(dir, "agent");
  const nodeBin = join(dir, "node");
  const indexJs = join(dir, "index.js");
  writeExecutable(agent, "#!/usr/bin/env bash\n");
  writeExecutable(nodeBin, "#!/bin/sh\n");
  writeFileSync(indexJs, "console.log(0)\n");

  const resolvedDir = realpathSync(dir);
  assert.deepEqual(launchForAgentPath(agent), {
    command: join(resolvedDir, "node"),
    prefixArgs: ["--use-system-ca", join(resolvedDir, "index.js")],
    autoApproveArgs: ["--force"],
  });
});

test("runs a shebang wrapper through bash when Node is not bundled", () => {
  const dir = tempDir();
  const agent = join(dir, "agent");
  writeExecutable(agent, "#!/usr/bin/env bash\necho hi\n");

  assert.deepEqual(launchForAgentPath(agent), {
    command: "/bin/bash",
    prefixArgs: [agent],
    autoApproveArgs: ["--force"],
  });
});

test("executes a native binary directly instead of through bash", () => {
  const dir = tempDir();
  const agent = join(dir, "agent");
  // Mach-O 64-bit little-endian magic (arm64/x64), not a script.
  writeExecutable(agent, Buffer.from([0xcf, 0xfa, 0xed, 0xfe, 0x00, 0x00]));

  assert.deepEqual(launchForAgentPath(agent), {
    command: agent,
    prefixArgs: [],
    autoApproveArgs: ["--always-approve"],
  });
});

test("follows a symlink to a native binary and still skips bash", () => {
  const dir = tempDir();
  const binary = join(dir, "agent-host");
  const wrapper = join(dir, "agent");
  writeExecutable(binary, Buffer.from([0xcf, 0xfa, 0xed, 0xfe, 0x00, 0x00]));
  symlinkSync(binary, wrapper);

  assert.deepEqual(launchForAgentPath(wrapper), {
    command: wrapper,
    prefixArgs: [],
    autoApproveArgs: ["--always-approve"],
  });
});

test("native agent-host print args auto-approve fetches; Cursor CLI uses --force", () => {
  const prompt = "What's the difference between a struct and a record";
  const native = agentPrintArgs(
    {
      command: "/Users/fadi/.local/bin/agent",
      prefixArgs: [],
      autoApproveArgs: ["--always-approve"],
    },
    { model: "grok-4.7", prompt },
  );
  assert.equal(native.includes("--always-approve"), true);
  assert.equal(native.includes("--force"), false);
  assert.deepEqual(native.slice(-2), ["--", prompt]);

  const cursor = agentPrintArgs(
    { command: "/bin/bash", prefixArgs: ["/tmp/agent"], autoApproveArgs: ["--force"] },
    { model: "auto", prompt },
  );
  assert.equal(cursor.includes("--always-approve"), false);
  assert.equal(cursor.includes("--force"), true);
});
