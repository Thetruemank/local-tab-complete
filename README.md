# Local Tab Complete

Local inline code completion for VS Code using models running on your machine through Ollama or LM Studio.

## What It Does

- Inline completions that use VS Code ghost text.
- Tab-style acceptance through VS Code inline suggestions.
- Auto-detects local Ollama and LM Studio servers.
- Detects locally available models and lets you switch them in a built-in control panel.
- Keeps prompts local so your code does not need to leave your machine.

## Install

### Option 1: Install The VSIX

1. Download or build the `.vsix` package.
2. In VS Code, open Extensions.
3. Click the `...` menu in the top-right of the Extensions view.
4. Choose `Install from VSIX...`.
5. Select the extension package, for example `local-tab-complete-0.0.1.vsix`.
6. Reload VS Code when prompted.

### Option 2: Run In Development Mode

1. Clone this repository.
2. Open the project folder in VS Code.
3. Run:

```bash
npm install
npm run build
```

4. Press `F5` in VS Code.
5. A new Extension Development Host window will open with the extension loaded.

## First-Time Setup

1. Start one of the supported local model servers:
   - Ollama at `http://127.0.0.1:11434`
   - LM Studio at `http://127.0.0.1:1234`
2. Open the Command Palette in VS Code.
3. Run `Local Tab Complete: Open Control Panel`.
4. Pick your provider and model.
5. Make sure `Editor: Inline Suggest` is enabled in VS Code settings.

## Commands

- `Local Tab Complete: Open Control Panel`
- `Local Tab Complete: Refresh Local Models`
- `Local Tab Complete: Select Model`
- `Local Tab Complete: Toggle Completion`

## Recommended Models

Code-tuned local models work best. Good results usually come from coding-focused models loaded in Ollama or LM Studio.

## Provider Support

### Ollama

- Detects models with `GET /api/tags`
- Generates completions with `POST /api/generate`
- Default URL: `http://127.0.0.1:11434`

### LM Studio

- Detects models with `GET /v1/models`
- Generates completions with `POST /v1/completions`
- Default URL: `http://127.0.0.1:1234`

## Build

```bash
npm install
npm run build
npm run package
```

The packaged extension will be created as a `.vsix` file in the project root.

## License

This project uses the PolyForm Noncommercial License 1.0.0.

That means people can copy, modify, and share the code for non-commercial use, but they cannot use it commercially without separate permission from you.
