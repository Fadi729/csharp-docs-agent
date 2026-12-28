import {
  Action,
  ActionPanel,
  Color,
  Icon,
  List,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { useEffect, useState } from "react";
import { ModelOptionsForm } from "./model-options";
import {
  capabilitiesFor,
  loadModelCapabilities,
  prefsForModel,
  type ModelCapabilities,
  type ModelPrefs,
} from "./model-params";
import { fetchAllowedModels, saveStoredPrefs, type CursorModel } from "./models";

export function ModelPicker({
  selected,
  prefs,
  onSelect,
}: {
  selected: string;
  prefs: ModelPrefs;
  onSelect: (prefs: ModelPrefs) => void;
}) {
  const { pop, push } = useNavigation();
  const [models, setModels] = useState<CursorModel[]>([]);
  const [caps, setCaps] = useState<Record<string, ModelCapabilities>>({});
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setCaps(loadModelCapabilities());
    fetchAllowedModels()
      .then((list) => {
        if (!cancelled) setModels(list);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : String(err));
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const select = async (model: CursorModel) => {
    const modelCaps = capabilitiesFor(caps, model.id);
    if (modelCaps?.effortOptions.length || modelCaps?.supportsFast) {
      push(
        <ModelOptionsForm
          modelId={model.id}
          title={model.title}
          caps={modelCaps}
          prefs={prefs}
          onSave={(next) => {
            onSelect(next);
            pop();
          }}
        />,
      );
      return;
    }

    const next = prefsForModel(model.id, modelCaps);
    await saveStoredPrefs(next);
    onSelect(next);
    await showToast({ style: Toast.Style.Success, title: `Using ${model.id}` });
    pop();
  };

  return (
    <List
      isLoading={isLoading}
      navigationTitle="Select Model"
      searchBarPlaceholder="Search models allowed by the Cursor CLI"
      selectedItemId={models.some((model) => model.id === selected) ? selected : undefined}
    >
      {error ? (
        <List.EmptyView icon={Icon.Warning} title="Couldn't load models" description={error} />
      ) : (
        models.map((model) => {
          const accessories: List.Item.Accessory[] = [];
          if (model.id === selected) {
            accessories.push({ tag: { value: "Selected", color: Color.Green } });
          }
          if (model.isDefault) accessories.push({ tag: { value: "Default" } });
          if (model.isCurrent) accessories.push({ text: "CLI current" });
          const modelCaps = capabilitiesFor(caps, model.id);
          if (modelCaps?.effortOptions.length) accessories.push({ text: "Effort" });
          if (modelCaps?.supportsFast) accessories.push({ text: "Fast" });
          return (
            <List.Item
              key={model.id}
              id={model.id}
              title={model.title}
              subtitle={model.title === model.id ? undefined : model.id}
              icon={model.id === selected ? Icon.CheckCircle : Icon.Stars}
              keywords={[model.id, model.title]}
              accessories={accessories}
              actions={
                <ActionPanel>
                  <Action title="Use Model" icon={Icon.Check} onAction={() => select(model)} />
                </ActionPanel>
              }
            />
          );
        })
      )}
    </List>
  );
}
