import { List } from "@raycast/api";
import { useEffect, useState } from "react";
import { ModelPicker } from "./model-picker";
import { DEFAULT_MODEL, enrichStoredPrefs, loadStoredPrefs, type ModelPrefs } from "./models";

export default function Command() {
  const [prefs, setPrefs] = useState<ModelPrefs>({ id: DEFAULT_MODEL });
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    loadStoredPrefs().then((stored) => {
      if (cancelled) return;
      setPrefs(enrichStoredPrefs(stored).prefs);
      setReady(true);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  if (!ready) {
    return <List isLoading navigationTitle="C# Docs Model" />;
  }

  return <ModelPicker selected={prefs.id} prefs={prefs} onSelect={setPrefs} />;
}
