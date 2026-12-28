import { LocalStorage } from "@raycast/api";
import { runAgent } from "./cli";
import {
  capabilitiesFor,
  loadModelCapabilities,
  prefsForModel,
  type ModelCapabilities,
  type ModelPrefs,
} from "./model-params";
import { DEFAULT_MODEL, isAllowedModel, parseListModels, type CursorModel } from "./parse-models";

export { DEFAULT_MODEL, isAllowedModel, type CursorModel };
export type { ModelCapabilities, ModelPrefs };

const MODEL_STORAGE_KEY = "cursor-cli-model";
const EFFORT_STORAGE_KEY = "cursor-cli-effort";
const FAST_STORAGE_KEY = "cursor-cli-fast";

export async function loadStoredPrefs(): Promise<ModelPrefs> {
  const [id, effort, fast] = await Promise.all([
    LocalStorage.getItem(MODEL_STORAGE_KEY),
    LocalStorage.getItem(EFFORT_STORAGE_KEY),
    LocalStorage.getItem(FAST_STORAGE_KEY),
  ]);
  return {
    id: typeof id === "string" && id.trim() ? id.trim() : DEFAULT_MODEL,
    effort: typeof effort === "string" && effort.trim() ? effort.trim() : undefined,
    fast: fast === "true" ? true : fast === "false" ? false : undefined,
  };
}

export async function loadStoredModel(): Promise<string> {
  return (await loadStoredPrefs()).id;
}

export async function saveStoredPrefs(prefs: ModelPrefs): Promise<void> {
  await LocalStorage.setItem(MODEL_STORAGE_KEY, prefs.id);
  if (prefs.effort) await LocalStorage.setItem(EFFORT_STORAGE_KEY, prefs.effort);
  else await LocalStorage.removeItem(EFFORT_STORAGE_KEY);
  if (typeof prefs.fast === "boolean") {
    await LocalStorage.setItem(FAST_STORAGE_KEY, prefs.fast ? "true" : "false");
  } else {
    await LocalStorage.removeItem(FAST_STORAGE_KEY);
  }
}

export async function saveStoredModel(id: string): Promise<void> {
  await saveStoredPrefs({ id });
}

export function enrichStoredPrefs(prefs: ModelPrefs): {
  prefs: ModelPrefs;
  caps: Record<string, ModelCapabilities>;
} {
  const caps = loadModelCapabilities();
  return { prefs: prefsForModel(prefs.id, capabilitiesFor(caps, prefs.id), prefs), caps };
}

function modelsOrEmpty(stdout: string): CursorModel[] {
  return parseListModels(stdout);
}

/**
 * Models the signed-in Cursor CLI account is allowed to use. `--list-models`
 * is the non-interactive path; `models` is the fallback subcommand.
 */
export async function fetchAllowedModels(): Promise<CursorModel[]> {
  const listed = await runAgent(["--list-models"]);
  const fromFlag = listed.code === 0 ? modelsOrEmpty(listed.stdout) : [];
  if (fromFlag.length > 0) return fromFlag;

  const subcommand = await runAgent(["models"]);
  const fromSubcommand = subcommand.code === 0 ? modelsOrEmpty(subcommand.stdout) : [];
  if (fromSubcommand.length > 0) return fromSubcommand;

  const detail =
    (subcommand.stderr || listed.stderr || subcommand.stdout || listed.stdout).trim() ||
    "Cursor CLI returned no models. Sign in with `agent login` and try again.";
  throw new Error(detail);
}
