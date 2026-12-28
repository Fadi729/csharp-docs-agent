import assert from "node:assert/strict";
import { test } from "node:test";
import {
  cliModelFlag,
  modelLabel,
  parseModelCapabilities,
  prefsForModel,
  resolveEffort,
  resolveFast,
} from "./model-params.ts";

const cache = {
  models: {
    "0000": {
      name: "default",
      serverModelName: "default",
      idAliases: ["auto"],
      variants: [{ variantStringRepresentation: "default[]" }],
    },
    "0001": {
      name: "grok-4.7",
      serverModelName: "grok-4.7",
      parameterDefinitions: [
        {
          id: "context",
          parameterType: { enumParameter: { values: [{ value: "256k", displayName: "256K" }] } },
        },
        {
          id: "reasoning_effort",
          parameterType: {
            enumParameter: {
              values: [
                { value: "low", displayName: "Low" },
                { value: "high", displayName: "High" },
              ],
            },
          },
        },
        {
          id: "fast",
          parameterType: {
            booleanParameter: {
              values: [{ value: "false" }, { value: "true", displayName: "Fast" }],
            },
          },
        },
      ],
      variants: [
        {
          isDefaultNonMaxConfig: true,
          parameterValues: [
            { id: "context", value: "256k" },
            { id: "reasoning_effort", value: "high" },
            { id: "fast", value: "true" },
          ],
        },
      ],
    },
    "0002": {
      name: "composer-2.5",
      parameterDefinitions: [
        {
          id: "fast",
          parameterType: {
            booleanParameter: { values: [{ value: "false" }, { value: "true" }] },
          },
        },
      ],
      variants: [
        {
          isDefaultNonMaxConfig: true,
          parameterValues: [{ id: "fast", value: "true" }],
        },
      ],
    },
    "0003": {
      name: "gpt-5.5",
      parameterDefinitions: [
        {
          id: "reasoning",
          parameterType: {
            enumParameter: { values: [{ value: "low", displayName: "Low" }] },
          },
        },
        {
          id: "fast",
          parameterType: {
            booleanParameter: { values: [{ value: "false" }, { value: "true" }] },
          },
        },
      ],
      variants: [
        {
          isDefaultNonMaxConfig: true,
          parameterValues: [
            { id: "reasoning", value: "low" },
            { id: "fast", value: "false" },
          ],
        },
      ],
    },
  },
};

test("reads effort and fast only when the model defines them", () => {
  const caps = parseModelCapabilities(cache);
  assert.equal(caps["grok-4.7"]?.effortParamId, "reasoning_effort");
  assert.deepEqual(
    caps["grok-4.7"]?.effortOptions.map((option) => option.value),
    ["low", "high"],
  );
  assert.equal(caps["grok-4.7"]?.defaultEffort, "high");
  assert.equal(caps["grok-4.7"]?.supportsFast, true);
  assert.equal(caps["grok-4.7"]?.defaultFast, true);
  assert.equal(caps.auto?.id, "default");
  assert.equal(caps.auto?.supportsFast, false);
  assert.equal(caps["composer-2.5"]?.effortParamId, undefined);
  assert.equal(caps["composer-2.5"]?.supportsFast, true);
  assert.equal(caps["gpt-5.5"]?.effortParamId, "reasoning");
});

test("cliModelFlag stays bare until effort or fast is overridden", () => {
  const caps = parseModelCapabilities(cache)["grok-4.7"];
  assert.equal(cliModelFlag({ id: "grok-4.7" }, caps), "grok-4.7");
  assert.equal(
    cliModelFlag({ id: "grok-4.7", effort: "low", fast: false }, caps),
    "grok-4.7[reasoning_effort=low,fast=false]",
  );
  assert.equal(
    cliModelFlag({ id: "gpt-5.5", effort: "low" }, parseModelCapabilities(cache)["gpt-5.5"]),
    "gpt-5.5[reasoning=low]",
  );
  assert.equal(
    cliModelFlag(
      { id: "composer-2.5", fast: false },
      parseModelCapabilities(cache)["composer-2.5"],
    ),
    "composer-2.5[fast=false]",
  );
});

test("unsupported effort or fast is dropped when switching models", () => {
  const caps = parseModelCapabilities(cache);
  assert.equal(resolveEffort(caps.auto, "high"), undefined);
  assert.equal(resolveFast(caps.auto, true), undefined);
  assert.deepEqual(
    prefsForModel("composer-2.5", caps["composer-2.5"], {
      id: "grok-4.7",
      effort: "low",
      fast: false,
    }),
    {
      id: "composer-2.5",
      effort: undefined,
      fast: false,
    },
  );
  assert.equal(
    modelLabel({ id: "grok-4.7", effort: "low", fast: true }, caps["grok-4.7"]),
    "grok-4.7 · low · fast",
  );
});
