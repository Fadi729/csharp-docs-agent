import { Action, ActionPanel, Form, showToast, Toast, useNavigation } from "@raycast/api";
import { useState } from "react";
import {
  resolveEffort,
  resolveFast,
  type ModelCapabilities,
  type ModelPrefs,
} from "./model-params";
import { saveStoredPrefs } from "./models";

export function ModelOptionsForm({
  modelId,
  title,
  caps,
  prefs,
  onSave,
}: {
  modelId: string;
  title: string;
  caps: ModelCapabilities | undefined;
  prefs: ModelPrefs;
  onSave: (prefs: ModelPrefs) => void;
}) {
  const { pop } = useNavigation();
  const [effort, setEffort] = useState(resolveEffort(caps, prefs.effort) ?? "");
  const [fast, setFast] = useState(resolveFast(caps, prefs.fast) ?? false);

  const submit = async () => {
    const next: ModelPrefs = {
      id: modelId,
      effort: caps?.effortParamId ? resolveEffort(caps, effort) : undefined,
      fast: caps?.supportsFast ? fast : undefined,
    };
    await saveStoredPrefs(next);
    onSave(next);
    await showToast({
      style: Toast.Style.Success,
      title: `Using ${title}`,
    });
    pop();
  };

  return (
    <Form
      navigationTitle={title}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Use Model" onSubmit={() => void submit()} />
        </ActionPanel>
      }
    >
      {caps?.effortOptions.length ? (
        <Form.Dropdown id="effort" title="Effort" value={effort} onChange={setEffort}>
          {caps.effortOptions.map((option) => (
            <Form.Dropdown.Item key={option.value} value={option.value} title={option.title} />
          ))}
        </Form.Dropdown>
      ) : null}
      {caps?.supportsFast ? (
        <Form.Checkbox
          id="fast"
          title="Fast"
          label="Use the faster variant (higher usage)"
          value={fast}
          onChange={setFast}
        />
      ) : null}
    </Form>
  );
}
