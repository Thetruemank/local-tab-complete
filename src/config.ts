import * as vscode from "vscode";

export type ProviderMode = "auto" | "ollama" | "lmstudio";

export interface ExtensionConfig {
  enabled: boolean;
  providerMode: ProviderMode;
  selectedModel: string;
  ollamaBaseUrl: string;
  lmStudioBaseUrl: string;
  maxPrefixLines: number;
  maxSuffixLines: number;
  maxTokens: number;
  maxPrefixChars: number;
  maxSuffixChars: number;
  temperature: number;
  requestTimeoutMs: number;
  minPrefixChars: number;
}

const SECTION = "localTabComplete";

export function getConfig(): ExtensionConfig {
  const config = vscode.workspace.getConfiguration(SECTION);

  return {
    enabled: config.get<boolean>("enabled", true),
    providerMode: config.get<ProviderMode>("providerMode", "auto"),
    selectedModel: config.get<string>("selectedModel", ""),
    ollamaBaseUrl: config.get<string>("ollamaBaseUrl", "http://127.0.0.1:11434"),
    lmStudioBaseUrl: config.get<string>("lmStudioBaseUrl", "http://127.0.0.1:1234"),
    maxPrefixLines: config.get<number>("maxPrefixLines", 120),
    maxSuffixLines: config.get<number>("maxSuffixLines", 40),
    maxTokens: config.get<number>("maxTokens", 48),
    maxPrefixChars: config.get<number>("maxPrefixChars", 2500),
    maxSuffixChars: config.get<number>("maxSuffixChars", 800),
    temperature: config.get<number>("temperature", 0.2),
    requestTimeoutMs: config.get<number>("requestTimeoutMs", 12000),
    minPrefixChars: config.get<number>("minPrefixChars", 8)
  };
}

export async function updateSetting<T>(key: keyof ExtensionConfig, value: T): Promise<void> {
  await vscode.workspace.getConfiguration(SECTION).update(key, value, vscode.ConfigurationTarget.Global);
}
