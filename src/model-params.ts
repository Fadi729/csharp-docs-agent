import { existsSync, readFileSync } from "fs";
import { homedir } from "os";
import { join } from "path";

export type EffortOption = {
  value: string;
  title: string;
};

export type ModelCapabilities = {
  id: string;
  aliases: string[];
  effortParamId?: string;
  effortOptions: EffortOption[];
  defaultEffort?: string;
  supportsFast: boolean;
  defaultFast?: boolean;
};

export type ModelPrefs = {
  id: string;
  effort?: string;
  fast?: boolean;
};

const EFFORT_PARAM_IDS = ["reasoning_effort", "effort", "reasoning"];

const MODELS_CACHE_PATH = join(homedir(), ".grok/agent-host/models_cache.json");

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function asString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

function enumValues(parameterType: unknown): EffortOption[] {
  if (!isRecord(parameterType) || !isRecord(parameterType.enumParameter)) return [];
  const values = parameterType.enumParameter.values;
  if (!Array.isArray(values)) return [];
  const options: EffortOption[] = [];
  for (const item of values) {
    if (!isRecord(item)) continue;
    const value = asString(item.value);
    if (!value) continue;
    options.push({ value, title: asString(item.displayName) || value });
  }
  return options;
}

function defaultParams(model: Record<string, unknown>): Record<string, string> {
  const variants = Array.isArray(model.variants) ? model.variants : [];
  const preferred =
    variants.find(
      (variant) =>
        isRecord(variant) &&
        (variant.isDefaultNonMaxConfig === true || variant.isDefaultMaxConfig === true),
    ) ?? variants.find((variant) => isRecord(variant));
  if (!isRecord(preferred) || !Array.isArray(preferred.parameterValues)) return {};
  const params: Record<string, string> = {};
  for (const item of preferred.parameterValues) {
    if (!isRecord(item)) continue;
    const id = asString(item.id);
    const value = asString(item.value);
    if (id && value) params[id] = value;
  }
  return params;
}

function capabilitiesFromModel(model: Record<string, unknown>): ModelCapabilities | null {
  const id = asString(model.name) ?? asString(model.serverModelName);
  if (!id) return null;
  const aliases = [id];
  const server = asString(model.serverModelName);
  if (server && !aliases.includes(server)) aliases.push(server);
  if (Array.isArray(model.idAliases)) {
    for (const alias of model.idAliases) {
      const value = asString(alias);
      if (value && !aliases.includes(value)) aliases.push(value);
    }
  }

  const definitions = Array.isArray(model.parameterDefinitions) ? model.parameterDefinitions : [];
  let effortParamId: string | undefined;
  let effortOptions: EffortOption[] = [];
  let supportsFast = false;
  for (const definition of definitions) {
    if (!isRecord(definition)) continue;
    const paramId = asString(definition.id);
    if (!paramId) continue;
    if (!effortParamId && EFFORT_PARAM_IDS.includes(paramId)) {
      const options = enumValues(definition.parameterType);
      if (options.length > 0) {
        effortParamId = paramId;
        effortOptions = options;
      }
    }
    if (paramId === "fast") supportsFast = true;
  }

  const defaults = defaultParams(model);
  const defaultEffort = effortParamId ? defaults[effortParamId] : undefined;
  const defaultFast = supportsFast ? defaults.fast === "true" : undefined;

  return {
    id,
    aliases,
    effortParamId,
    effortOptions,
    defaultEffort,
    supportsFast,
    defaultFast,
  };
}

export function parseModelCapabilities(raw: unknown): Record<string, ModelCapabilities> {
  const models = isRecord(raw) && isRecord(raw.models) ? raw.models : isRecord(raw) ? raw : null;
  if (!models) return {};
  const byId: Record<string, ModelCapabilities> = {};
  for (const value of Object.values(models)) {
    if (!isRecord(value)) continue;
    const caps = capabilitiesFromModel(value);
    if (!caps) continue;
    for (const alias of caps.aliases) byId[alias] = caps;
  }
  return byId;
}

export function loadModelCapabilities(): Record<string, ModelCapabilities> {
  try {
    if (!existsSync(MODELS_CACHE_PATH)) return {};
    return parseModelCapabilities(JSON.parse(readFileSync(MODELS_CACHE_PATH, "utf8")));
  } catch {
    return {};
  }
}

export function capabilitiesFor(
  caps: Record<string, ModelCapabilities>,
  modelId: string,
): ModelCapabilities | undefined {
  return caps[modelId];
}

export function resolveEffort(
  caps: ModelCapabilities | undefined,
  effort: string | undefined,
): string | undefined {
  if (!caps?.effortParamId || caps.effortOptions.length === 0) return undefined;
  if (effort && caps.effortOptions.some((option) => option.value === effort)) return effort;
  return caps.defaultEffort;
}

export function resolveFast(
  caps: ModelCapabilities | undefined,
  fast: boolean | undefined,
): boolean | undefined {
  if (!caps?.supportsFast) return undefined;
  if (typeof fast === "boolean") return fast;
  return caps.defaultFast;
}

/**
 * Bare ids stay bare until the user overrides effort or fast. After that,
 * Grok/Cursor accept `model[param=value,...]` on `--model`.
 */
export function cliModelFlag(prefs: ModelPrefs, caps: ModelCapabilities | undefined): string {
  const parts: string[] = [];
  if (caps?.effortParamId && prefs.effort) {
    const effort = resolveEffort(caps, prefs.effort);
    if (effort) parts.push(`${caps.effortParamId}=${effort}`);
  }
  if (caps?.supportsFast && typeof prefs.fast === "boolean") {
    parts.push(`fast=${prefs.fast ? "true" : "false"}`);
  }
  if (parts.length === 0) return prefs.id;
  return `${prefs.id}[${parts.join(",")}]`;
}

export function modelLabel(prefs: ModelPrefs, caps: ModelCapabilities | undefined): string {
  const parts = [prefs.id];
  const effort = resolveEffort(caps, prefs.effort);
  if (prefs.effort && effort) parts.push(effort);
  if (typeof prefs.fast === "boolean" && caps?.supportsFast) {
    parts.push(prefs.fast ? "fast" : "standard");
  }
  return parts.join(" · ");
}

export function prefsForModel(
  modelId: string,
  caps: ModelCapabilities | undefined,
  previous?: ModelPrefs,
): ModelPrefs {
  const effort =
    previous?.effort && caps?.effortOptions.some((option) => option.value === previous.effort)
      ? previous.effort
      : undefined;
  const fast =
    caps?.supportsFast && typeof previous?.fast === "boolean" ? previous.fast : undefined;
  return { id: modelId, effort, fast };
}
