import * as vscode from "vscode";
import { getConfig, updateSetting } from "./config";
import { ProviderDetectionResult, formatModelDescription, resolveActiveProvider, summarizeDetections } from "./providers";

interface ControlPanelState {
  config: ReturnType<typeof getConfig>;
  detections: ProviderDetectionResult[];
  activeLabel: string;
}

function nonce(): string {
  return Math.random().toString(36).slice(2);
}

function panelHtml(webview: vscode.Webview, state: ControlPanelState): string {
  const cspNonce = nonce();
  const data = JSON.stringify(state).replace(/</g, "\\u003c");

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${webview.cspSource} 'unsafe-inline'; script-src 'nonce-${cspNonce}';" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Local Tab Complete</title>
  <style>
    :root {
      color-scheme: light dark;
      --panel: color-mix(in srgb, var(--vscode-editor-background) 92%, var(--vscode-textBlockQuote-background));
      --accent: var(--vscode-button-background);
      --accent-foreground: var(--vscode-button-foreground);
      --border: var(--vscode-panel-border);
    }
    body {
      font-family: var(--vscode-font-family);
      margin: 0;
      padding: 20px;
      background:
        radial-gradient(circle at top right, color-mix(in srgb, var(--vscode-button-background) 28%, transparent), transparent 28%),
        linear-gradient(135deg, color-mix(in srgb, var(--vscode-editor-background) 94%, var(--vscode-sideBar-background)), var(--vscode-editor-background));
      color: var(--vscode-foreground);
    }
    .shell {
      max-width: 920px;
      margin: 0 auto;
      display: grid;
      gap: 16px;
    }
    .hero, .card {
      border: 1px solid var(--border);
      border-radius: 16px;
      background: var(--panel);
      padding: 18px;
      box-shadow: 0 10px 30px rgba(0, 0, 0, 0.12);
    }
    .hero h1 {
      margin: 0 0 6px;
      font-size: 24px;
    }
    .hero p, .meta {
      opacity: 0.86;
    }
    .grid {
      display: grid;
      gap: 16px;
      grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
    }
    label {
      display: grid;
      gap: 6px;
      font-weight: 600;
      margin-bottom: 14px;
    }
    input, select {
      border-radius: 10px;
      border: 1px solid var(--border);
      padding: 10px 12px;
      background: var(--vscode-input-background);
      color: var(--vscode-input-foreground);
    }
    button {
      border: none;
      border-radius: 999px;
      padding: 10px 16px;
      background: var(--accent);
      color: var(--accent-foreground);
      cursor: pointer;
      font-weight: 700;
    }
    button.secondary {
      background: transparent;
      border: 1px solid var(--border);
      color: var(--vscode-foreground);
    }
    .actions {
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
      margin-top: 8px;
    }
    .provider {
      padding: 12px;
      border-radius: 12px;
      border: 1px solid var(--border);
      margin-bottom: 10px;
    }
    .provider h3 {
      margin: 0 0 4px;
    }
    .provider ul {
      margin: 10px 0 0;
      padding-left: 18px;
    }
    .small {
      font-size: 12px;
      opacity: 0.75;
    }
  </style>
</head>
<body>
  <div class="shell">
    <section class="hero">
      <div class="meta">Inline local code completion for VS Code</div>
      <h1>Local Tab Complete</h1>
      <p id="summary"></p>
      <div class="actions">
        <button id="save">Save Settings</button>
        <button id="refresh" class="secondary">Refresh Models</button>
        <button id="toggle" class="secondary">Toggle Enabled</button>
      </div>
    </section>
    <section class="grid">
      <div class="card">
        <h2>Completion Settings</h2>
        <label>
          Enabled
          <select id="enabled">
            <option value="true">Enabled</option>
            <option value="false">Disabled</option>
          </select>
        </label>
        <label>
          Provider Mode
          <select id="providerMode">
            <option value="auto">Auto detect</option>
            <option value="ollama">Ollama only</option>
            <option value="lmstudio">LM Studio only</option>
          </select>
        </label>
        <label>
          Selected Model
          <select id="selectedModel"></select>
        </label>
        <label>
          Max Tokens
          <input id="maxTokens" type="number" min="8" max="512" />
        </label>
        <label>
          Temperature
          <input id="temperature" type="number" min="0" max="1" step="0.1" />
        </label>
      </div>
      <div class="card">
        <h2>Provider URLs</h2>
        <label>
          Ollama Base URL
          <input id="ollamaBaseUrl" type="text" />
        </label>
        <label>
          LM Studio Base URL
          <input id="lmStudioBaseUrl" type="text" />
        </label>
        <div class="small">Accepted examples: http://127.0.0.1:11434 and http://127.0.0.1:1234</div>
      </div>
    </section>
    <section class="card">
      <h2>Detected Models</h2>
      <div id="providers"></div>
    </section>
  </div>
  <script nonce="${cspNonce}">
    const vscode = acquireVsCodeApi();
    const initialState = ${data};

    function flattenModels(state) {
      const models = [];
      for (const provider of state.detections) {
        for (const model of provider.models) {
          models.push(model);
        }
      }
      return models;
    }

    function render(state) {
      document.getElementById("summary").textContent = state.activeLabel;
      document.getElementById("enabled").value = String(state.config.enabled);
      document.getElementById("providerMode").value = state.config.providerMode;
      document.getElementById("maxTokens").value = String(state.config.maxTokens);
      document.getElementById("temperature").value = String(state.config.temperature);
      document.getElementById("ollamaBaseUrl").value = state.config.ollamaBaseUrl;
      document.getElementById("lmStudioBaseUrl").value = state.config.lmStudioBaseUrl;

      const modelSelect = document.getElementById("selectedModel");
      modelSelect.innerHTML = "";

      const autoOption = document.createElement("option");
      autoOption.value = "";
      autoOption.textContent = "Auto choose first detected model";
      modelSelect.appendChild(autoOption);

      for (const model of flattenModels(state)) {
        const option = document.createElement("option");
        option.value = model.id;
        option.textContent = model.id + " (" + model.provider + ")";
        modelSelect.appendChild(option);
      }

      modelSelect.value = state.config.selectedModel;

      const providers = document.getElementById("providers");
      providers.innerHTML = "";

      for (const provider of state.detections) {
        const panel = document.createElement("div");
        panel.className = "provider";
        const title = document.createElement("h3");
        title.textContent = provider.provider === "ollama" ? "Ollama" : "LM Studio";
        const meta = document.createElement("div");
        meta.className = "small";
        meta.textContent = provider.available
          ? "Online at " + provider.baseUrl + " with " + provider.models.length + " model(s)"
          : "Unavailable at " + provider.baseUrl + (provider.message ? " - " + provider.message : "");

        panel.appendChild(title);
        panel.appendChild(meta);

        if (provider.models.length > 0) {
          const list = document.createElement("ul");
          for (const model of provider.models) {
            const item = document.createElement("li");
            item.textContent = model.id;
            list.appendChild(item);
          }
          panel.appendChild(list);
        }

        providers.appendChild(panel);
      }
    }

    function collect() {
      return {
        enabled: document.getElementById("enabled").value === "true",
        providerMode: document.getElementById("providerMode").value,
        selectedModel: document.getElementById("selectedModel").value,
        maxTokens: Number(document.getElementById("maxTokens").value),
        temperature: Number(document.getElementById("temperature").value),
        ollamaBaseUrl: document.getElementById("ollamaBaseUrl").value,
        lmStudioBaseUrl: document.getElementById("lmStudioBaseUrl").value
      };
    }

    document.getElementById("save").addEventListener("click", () => {
      vscode.postMessage({ type: "save", payload: collect() });
    });

    document.getElementById("refresh").addEventListener("click", () => {
      vscode.postMessage({ type: "refresh" });
    });

    document.getElementById("toggle").addEventListener("click", () => {
      vscode.postMessage({ type: "toggle" });
    });

    window.addEventListener("message", (event) => {
      render(event.data);
    });

    render(initialState);
  </script>
</body>
</html>`;
}

export class ControlPanel {
  private panel: vscode.WebviewPanel | undefined;

  public constructor(private readonly context: vscode.ExtensionContext) {}

  public async show(): Promise<void> {
    if (this.panel) {
      this.panel.reveal(vscode.ViewColumn.Beside);
      await this.refresh();
      return;
    }

    this.panel = vscode.window.createWebviewPanel(
      "localTabComplete.controlPanel",
      "Local Tab Complete",
      vscode.ViewColumn.Beside,
      {
        enableScripts: true,
        retainContextWhenHidden: true
      }
    );

    this.panel.onDidDispose(() => {
      this.panel = undefined;
    }, null, this.context.subscriptions);

    this.panel.webview.onDidReceiveMessage(async (message) => {
      if (message.type === "refresh") {
        await this.refresh(true);
        return;
      }

      if (message.type === "toggle") {
        const config = getConfig();
        await updateSetting("enabled", !config.enabled);
        await this.refresh();
        return;
      }

      if (message.type === "save") {
        const payload = message.payload as {
          enabled: boolean;
          providerMode: "auto" | "ollama" | "lmstudio";
          selectedModel: string;
          maxTokens: number;
          temperature: number;
          ollamaBaseUrl: string;
          lmStudioBaseUrl: string;
        };

        await updateSetting("enabled", payload.enabled);
        await updateSetting("providerMode", payload.providerMode);
        await updateSetting("selectedModel", payload.selectedModel);
        await updateSetting("maxTokens", payload.maxTokens);
        await updateSetting("temperature", payload.temperature);
        await updateSetting("ollamaBaseUrl", payload.ollamaBaseUrl);
        await updateSetting("lmStudioBaseUrl", payload.lmStudioBaseUrl);

        await this.refresh(true);
        void vscode.window.showInformationMessage("Local Tab Complete settings saved.");
      }
    }, null, this.context.subscriptions);

    await this.refresh();
  }

  public async refresh(showToast = false): Promise<void> {
    if (!this.panel) {
      return;
    }

    const config = getConfig();
    const { active, detections } = await resolveActiveProvider(config);
    const activeLabel = active
      ? `Active provider: ${active.provider} using ${active.model}. Detection summary: ${summarizeDetections(detections)}`
      : `No active local provider found. Detection summary: ${summarizeDetections(detections)}`;

    this.panel.webview.html = panelHtml(this.panel.webview, {
      config,
      detections,
      activeLabel
    });

    if (showToast) {
      void vscode.window.showInformationMessage(activeLabel);
    }
  }

  public async pickModel(): Promise<void> {
    const { detections } = await resolveActiveProvider(getConfig());
    const models = detections.flatMap((item) => item.models);

    if (models.length === 0) {
      void vscode.window.showWarningMessage("No Ollama or LM Studio models detected.");
      return;
    }

    const selection = await vscode.window.showQuickPick(
      [
        {
          label: "Auto choose first detected model",
          description: "Clear manual model selection",
          modelId: ""
        },
        ...models.map((model) => ({
          label: model.id,
          description: formatModelDescription(model),
          modelId: model.id
        }))
      ],
      {
        placeHolder: "Select a local model for inline completion"
      }
    );

    if (!selection) {
      return;
    }

    await updateSetting("selectedModel", selection.modelId);
    await this.refresh();
  }
}
