# C# Docs

Ask quick C# and .NET documentation questions from Raycast, with follow-ups in the same conversation.

The answer streams into the view as the agent writes it. Press `⌘N` to ask a follow-up once the first answer finishes — follow-ups resume the same session, so you can say "and with LINQ?" without restating context.

Recent conversations stay on this Mac after you close the command. Open **C# Docs History** (or press `⌘⇧H` from an answer) to read, copy, or delete them. The list keeps the 20 most recent conversations, including follow-ups. Closing the answer view also saves whatever has streamed so far.

Questions that aren't about C# or .NET are declined.

## Requirements

The [Cursor CLI](https://cursor.com/cli) must be installed and signed in:

```bash
curl https://cursor.com/install -fsS | bash
cursor-agent login
```

The extension looks for the `agent` binary in `~/.local/bin`, `/usr/local/bin`, and `/opt/homebrew/bin`, and uses whatever credentials the CLI has already stored.

The selected model defaults to `auto` and is shown in the navigation title. You can change it before asking: open **C# Docs Model**, or launch **C# Docs** with an empty question and press `⌘M`. After an answer, `⌘M` still changes the model and `⌘⇧M` changes Effort and Fast when the model supports them. The list is loaded from `agent --list-models`, so only models your Cursor CLI account is allowed to use appear. The choice is remembered for later questions; follow-ups in the current session keep the conversation and pass the selected model, effort, and fast setting through to the CLI.

## Development

```bash
npm install
npm run dev
```

`npm run lint` checks the manifest and formatting; `npm run fix-lint` fixes what it can. `npm test` runs the Cursor CLI model-list parser tests.

## How it works

The command spawns the Cursor CLI in `ask` mode with `--output-format stream-json` and `--model` set to the selected CLI-allowed model. When effort or Fast is set, `--model` uses the CLI's parameterized form, for example `grok-4.7[reasoning_effort=high,fast=false]`. The extension parses the NDJSON event stream line by line and renders assistant text deltas into a `Detail` view. The agent runs in an empty extension-owned scratch directory so that `--trust` can't reach into your home folder for a question that never needs the filesystem.

When a turn produces text, the transcript is written to Raycast local storage. A later follow-up updates that same entry. History stores the conversation markdown, the latest answer, and the model name.
