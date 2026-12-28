import assert from "node:assert/strict";
import { test } from "node:test";
import {
  assistantDelta,
  mergeAssistantText,
  permissionDeniedMessage,
  transcriptFromNdjson,
  type AgentEvent,
} from "./agent-stream.ts";

function assistant(text: string, extra: Partial<AgentEvent> = {}): string {
  return JSON.stringify({
    type: "assistant",
    timestamp_ms: 1,
    message: { content: [{ type: "text", text }] },
    ...extra,
  });
}

function toolStarted(name: string): string {
  return JSON.stringify({
    type: "tool_call",
    subtype: "started",
    tool_call: { function: { name } },
  });
}

test("token deltas plus a full-turn replay do not duplicate", () => {
  const ndjson = [
    assistant("I'll"),
    assistant(" look"),
    assistant(" up"),
    assistant("I'll look up"),
  ].join("\n");
  assert.equal(transcriptFromNdjson(ndjson), "I'll look up");
});

test("separates assistant turns after a tool call instead of gluing sentences", () => {
  // Real Grok agent-host shape from the struct/record repro: token deltas,
  // a full-turn replay that still has timestamp_ms, tools, then a new turn.
  const first =
    "I'll look up the current Microsoft Learn docs on C# structs and records so the comparison matches official terminology.";
  const second =
    "The search results already distinguish struct, record, and record struct. Next I'll pull the official pages so the comparison uses current compiler behavior.";
  const ndjson = [
    assistant(
      "I'll look up the current Microsoft Learn docs on C# structs and records so the comparison matches official terminology",
    ),
    assistant("."),
    assistant(first),
    toolStarted("web_search"),
    JSON.stringify({
      type: "tool_call",
      subtype: "completed",
      tool_call: { function: { name: "web_search" } },
    }),
    assistant("The"),
    assistant(
      " search results already distinguish struct, record, and record struct. Next I'll pull the official pages so the comparison uses current compiler behavior.",
    ),
    assistant(second),
  ].join("\n");

  const text = transcriptFromNdjson(ndjson);
  assert.equal(text.includes("terminology.The"), false);
  assert.equal(text, `${first}\n\n${second}`);
});

test("cumulative Cursor-style events after a tool call do not duplicate", () => {
  const first = "Looking up docs.";
  const full = `${first}\n\nStructs are value types.`;
  const ndjson = [assistant(first), toolStarted("web_search"), assistant(full)].join("\n");
  assert.equal(transcriptFromNdjson(ndjson), full);
});

test("assistantDelta ignores replays without timestamp_ms or with model_call_id", () => {
  assert.equal(
    assistantDelta({
      type: "assistant",
      message: { content: [{ type: "text", text: "full replay" }] },
    }),
    null,
  );
  assert.equal(
    assistantDelta({
      type: "assistant",
      timestamp_ms: 1,
      model_call_id: "abc",
      message: { content: [{ type: "text", text: "full replay" }] },
    }),
    null,
  );
  assert.equal(
    assistantDelta({
      type: "assistant",
      timestamp_ms: 1,
      message: { content: [{ type: "text", text: "hi" }] },
    }),
    "hi",
  );
});

test("mergeAssistantText keeps Cursor growing messages and Grok token deltas", () => {
  assert.equal(mergeAssistantText("I'll look", "I'll look up"), "I'll look up");
  assert.equal(mergeAssistantText("I'll", " look"), "I'll look");
  assert.equal(mergeAssistantText("Done.", "The next", true), "Done.\n\nThe next");
});

test("a new turn starting with I is not dropped as a prefix of I'll", () => {
  const first =
    "I'll look up the official C# docs on structs and records so the comparison matches current language behavior.";
  const ndjson = [
    assistant(first),
    toolStarted("web_fetch"),
    assistant("I"),
    assistant(" have the official pages."),
  ].join("\n");
  assert.equal(transcriptFromNdjson(ndjson), `${first}\n\nI have the official pages.`);
});

test("permissionDeniedMessage matches the headless Fetch rejection", () => {
  const denied =
    "permission required: Fetch: https://learn.microsoft.com/en-us/dotnet/csharp/fundamentals/types/ was not run, as a headless run cannot ask for approval";
  assert.equal(permissionDeniedMessage(`Hooks loaded with 1 error.\n${denied}\n`), denied);
  assert.equal(permissionDeniedMessage(""), null);
  assert.equal(permissionDeniedMessage("Hooks loaded with 1 error."), null);
});
