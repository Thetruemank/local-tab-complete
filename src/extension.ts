import * as vscode from "vscode";
import { getConfig, updateSetting } from "./config";
import { LocalInlineCompletionProvider } from "./inlineCompletion";
import { detectionStatusBarText, resolveActiveProvider } from "./providers";
import { ControlPanel } from "./webview";

export async function activate(context: vscode.ExtensionContext): Promise<void> {
  const controlPanel = new ControlPanel(context);
  const statusBar = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 100);
  statusBar.command = "localTabComplete.openControlPanel";
  statusBar.tooltip = "Open Local Tab Complete control panel";
  statusBar.show();
  let triggerTimeout: NodeJS.Timeout | undefined;

  async function refreshStatusBar(): Promise<void> {
    const { active } = await resolveActiveProvider(getConfig());
    statusBar.text = detectionStatusBarText(active);
  }

  function scheduleInlineTrigger(): void {
    const config = getConfig();

    if (!config.enabled) {
      return;
    }

    if (triggerTimeout) {
      clearTimeout(triggerTimeout);
    }

    triggerTimeout = setTimeout(() => {
      void vscode.commands.executeCommand("editor.action.inlineSuggest.trigger");
    }, 120);
  }

  const provider = vscode.languages.registerInlineCompletionItemProvider(
    { pattern: "**" },
    new LocalInlineCompletionProvider()
  );

  context.subscriptions.push(
    provider,
    statusBar,
    vscode.commands.registerCommand("localTabComplete.openControlPanel", async () => {
      await controlPanel.show();
      await refreshStatusBar();
    }),
    vscode.commands.registerCommand("localTabComplete.refreshModels", async () => {
      await controlPanel.refresh(true);
      await refreshStatusBar();
    }),
    vscode.commands.registerCommand("localTabComplete.selectModel", async () => {
      await controlPanel.pickModel();
      await refreshStatusBar();
    }),
    vscode.commands.registerCommand("localTabComplete.toggleEnabled", async () => {
      const config = getConfig();
      await updateSetting("enabled", !config.enabled);
      await refreshStatusBar();
      void vscode.window.showInformationMessage(`Local Tab Complete ${config.enabled ? "disabled" : "enabled"}.`);
    }),
    vscode.workspace.onDidChangeTextDocument((event) => {
      const editor = vscode.window.activeTextEditor;
      if (!editor || event.document !== editor.document) {
        return;
      }

      scheduleInlineTrigger();
    }),
    vscode.window.onDidChangeTextEditorSelection((event) => {
      if (event.selections.length === 0 || !event.selections[0].isEmpty) {
        return;
      }

      scheduleInlineTrigger();
    }),
    vscode.workspace.onDidChangeConfiguration(async (event) => {
      if (event.affectsConfiguration("localTabComplete")) {
        await refreshStatusBar();
      }
    })
  );

  await refreshStatusBar();
}

export function deactivate(): void {}
