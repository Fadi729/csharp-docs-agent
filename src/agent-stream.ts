export type AgentEvent = {
  type?: string;
  subtype?: string;
  is_error?: boolean;
  result?: string;
  session_id?: string;
  sessionId?: string;
  timestamp_ms?: number;
  model_call_id?: string;
  message?: { content?: Array<{ type?: string; text?: string }> };
  tool_call?: Record<string, { args?: { path?: string } } | { name?: string }>;
};

export type StreamState = {
  text: string;
  pendingNewTurn: boolean;
};

/**
 * Shorter repeats are more likely to be genuine text (a closing brace, a blank
 * line) than a re-sent tail of the stream.
 */
const MIN_DUPLICATE_TAIL = 24;

export function parseAgentEvent(line: string): AgentEvent | null {
  const trimmed = line.trim();
  if (!trimmed) return null;
  try {
    return JSON.parse(trimmed) as AgentEvent;
  } catch {
    return null;
  }
}

/**
 * Streamed chunks carry `timestamp_ms`; the full message some CLIs replay
 * afterwards carries `model_call_id`. Both checks must hold or the answer
 * renders twice. If the CLI changes this event shape the answer silently comes
 * out blank, so start here when a run produces no text.
 */
export function assistantDelta(event: AgentEvent): string | null {
  if (event.type !== "assistant") return null;
  if (!Object.prototype.hasOwnProperty.call(event, "timestamp_ms") || event.timestamp_ms == null) {
    return null;
  }
  if (Object.prototype.hasOwnProperty.call(event, "model_call_id")) return null;
  const parts = (event.message?.content ?? [])
    .filter((block) => block.type === "text" && block.text)
    .map((block) => block.text ?? "");
  return parts.join("") || null;
}

/**
 * Cursor CLI `--stream-partial-output` repeats the whole message so far, so
 * `incoming.startsWith(existing)` is the common case. Grok agent-host emits
 * token deltas for one turn, then a full-turn replay, then (after tools) a
 * new turn that does not extend the previous text. Glue those turns with a
 * paragraph break so "accurate.The" does not appear.
 */
export function mergeAssistantText(existing: string, incoming: string, newTurn = false): string {
  if (!incoming) return existing;
  if (!existing) return incoming;
  if (incoming === existing) return existing;
  // Growing Cursor-style events, or a full-turn replay that already includes
  // earlier text. Check this before newTurn so a later cumulative event does
  // not duplicate.
  if (incoming.startsWith(existing)) return incoming;
  if (newTurn) {
    const sep = existing.endsWith("\n") || incoming.startsWith("\n") ? "" : "\n\n";
    return existing + sep + incoming;
  }
  // Same-turn shrink: Cursor sometimes resends a shorter prefix. Do not apply
  // this across turns — Grok's next turn often starts with "I", which is also
  // a prefix of "I'll look up…".
  if (existing.startsWith(incoming)) return existing;
  if (incoming.length >= MIN_DUPLICATE_TAIL && existing.endsWith(incoming)) return existing;
  return existing + incoming;
}

export function toolLabel(event: AgentEvent): string | null {
  if (event.type !== "tool_call" || event.subtype !== "started") return null;
  const tc = event.tool_call ?? {};
  const read = tc.readToolCall as { args?: { path?: string } } | undefined;
  if (read?.args?.path) return `Reading ${read.args.path}`;
  const write = tc.writeToolCall as { args?: { path?: string } } | undefined;
  if (write?.args?.path) return `Writing ${write.args.path}`;
  const fn = tc.function as { name?: string } | undefined;
  if (fn?.name) return fn.name;
  return Object.keys(tc)[0] ?? "tool";
}

export function eventSessionId(event: AgentEvent): string | undefined {
  return event.session_id || event.sessionId;
}

export function applyAgentEvent(
  state: StreamState,
  event: AgentEvent,
): StreamState & { activity: string | null; error: string | null } {
  if (event.type === "tool_call") {
    return {
      text: state.text,
      pendingNewTurn: state.text.length > 0,
      activity: toolLabel(event),
      error: null,
    };
  }

  if (event.type === "result" && event.is_error) {
    return { ...state, activity: null, error: event.result || "Agent failed" };
  }

  const delta = assistantDelta(event);
  if (!delta) return { ...state, activity: null, error: null };

  return {
    text: mergeAssistantText(state.text, delta, state.pendingNewTurn),
    pendingNewTurn: false,
    activity: null,
    error: null,
  };
}

export function transcriptFromNdjson(ndjson: string): string {
  let state: StreamState = { text: "", pendingNewTurn: false };
  for (const line of ndjson.split(/\r?\n/)) {
    const event = parseAgentEvent(line);
    if (!event) continue;
    state = applyAgentEvent(state, event);
  }
  return state.text;
}

/** Headless Grok/Cursor denied a tool and stopped instead of answering. */
export function permissionDeniedMessage(stderr: string): string | null {
  const lines = stderr
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(
      (line) =>
        /headless run cannot ask for approval/i.test(line) || /permission required:/i.test(line),
    );
  return lines.length > 0 ? lines.join("\n") : null;
}
