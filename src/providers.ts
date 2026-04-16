import { ExtensionConfig, ProviderMode } from "./config";

export type ProviderKind = "ollama" | "lmstudio";

export interface DetectedModel {
  id: string;
  provider: ProviderKind;
  label: string;
}

export interface ProviderDetectionResult {
  available: boolean;
  provider: ProviderKind;
  baseUrl: string;
  models: DetectedModel[];
  message?: string;
}

export interface ActiveProvider {
  provider: ProviderKind;
  baseUrl: string;
  model: string;
}

export interface CompletionContextData {
  languageId: string;
  fileName: string;
  prefix: string;
  suffix: string;
  indentation: string;
}

export interface CompletionResponse {
  text: string;
}

interface RequestOptions extends RequestInit {
  externalSignal?: AbortSignal;
}

function createAbortSignal(timeoutMs: number, externalSignal?: AbortSignal): AbortSignal {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort();
    } else {
      externalSignal.addEventListener("abort", () => controller.abort(), { once: true });
    }
  }

  controller.signal.addEventListener("abort", () => clearTimeout(timeout), { once: true });
  return controller.signal;
}

async function requestJson<T>(url: string, init: RequestOptions, timeoutMs: number): Promise<T> {
  const response = await fetch(url, {
    ...init,
    signal: createAbortSignal(timeoutMs, init.externalSignal),
    headers: {
      "Content-Type": "application/json",
      ...(init.headers ?? {})
    }
  });

  if (!response.ok) {
    throw new Error(`HTTP ${response.status} from ${url}`);
  }

  return response.json() as Promise<T>;
}

function normalizeBaseUrl(url: string): string {
  return url.replace(/\/+$/, "");
}

async function detectOllama(config: ExtensionConfig): Promise<ProviderDetectionResult> {
  const baseUrl = normalizeBaseUrl(config.ollamaBaseUrl);

  try {
    const payload = await requestJson<{ models?: Array<{ name: string; model?: string }> }>(
      `${baseUrl}/api/tags`,
      { method: "GET" },
      config.requestTimeoutMs
    );

    const models = (payload.models ?? [])
      .map((model) => ({
        id: model.name ?? model.model ?? "",
        provider: "ollama" as const,
        label: model.name ?? model.model ?? "unknown"
      }))
      .filter((model) => model.id.length > 0);

    return {
      available: true,
      provider: "ollama",
      baseUrl,
      models
    };
  } catch (error) {
    return {
      available: false,
      provider: "ollama",
      baseUrl,
      models: [],
      message: error instanceof Error ? error.message : "Unable to contact Ollama"
    };
  }
}

async function detectLmStudio(config: ExtensionConfig): Promise<ProviderDetectionResult> {
  const baseUrl = normalizeBaseUrl(config.lmStudioBaseUrl);

  try {
    const payload = await requestJson<{ data?: Array<{ id: string }> }>(
      `${baseUrl}/v1/models`,
      { method: "GET" },
      config.requestTimeoutMs
    );

    const models = (payload.data ?? [])
      .map((model) => ({
        id: model.id,
        provider: "lmstudio" as const,
        label: model.id
      }))
      .filter((model) => model.id.length > 0);

    return {
      available: true,
      provider: "lmstudio",
      baseUrl,
      models
    };
  } catch (error) {
    return {
      available: false,
      provider: "lmstudio",
      baseUrl,
      models: [],
      message: error instanceof Error ? error.message : "Unable to contact LM Studio"
    };
  }
}

export async function detectProviders(config: ExtensionConfig): Promise<ProviderDetectionResult[]> {
  return Promise.all([detectOllama(config), detectLmStudio(config)]);
}

interface ActiveProviderCacheEntry {
  cacheKey: string;
  expiresAt: number;
  value: {
    active?: ActiveProvider;
    detections: ProviderDetectionResult[];
  };
}

let activeProviderCache: ActiveProviderCacheEntry | undefined;

export function clearProviderCache(): void {
  activeProviderCache = undefined;
}

function getProviderCacheKey(config: ExtensionConfig): string {
  return JSON.stringify({
    providerMode: config.providerMode,
    selectedModel: config.selectedModel,
    ollamaBaseUrl: config.ollamaBaseUrl,
    lmStudioBaseUrl: config.lmStudioBaseUrl
  });
}

function resolvePreferredProvider(
  providerMode: ProviderMode,
  detections: ProviderDetectionResult[],
  selectedModel: string
): ProviderDetectionResult | undefined {
  const available = detections.filter((item) => item.available);

  if (providerMode !== "auto") {
    return available.find((item) => item.provider === providerMode);
  }

  if (selectedModel) {
    const modelMatch = available.find((item) => item.models.some((model) => model.id === selectedModel));
    if (modelMatch) {
      return modelMatch;
    }
  }

  return available.find((item) => item.provider === "ollama") ?? available[0];
}

export async function resolveActiveProvider(config: ExtensionConfig): Promise<{
  active?: ActiveProvider;
  detections: ProviderDetectionResult[];
}> {
  const cacheKey = getProviderCacheKey(config);
  const now = Date.now();

  if (activeProviderCache && activeProviderCache.cacheKey === cacheKey && activeProviderCache.expiresAt > now) {
    return activeProviderCache.value;
  }

  const detections = await detectProviders(config);
  const preferred = resolvePreferredProvider(config.providerMode, detections, config.selectedModel);

  const cacheValue = !preferred
    ? { detections }
    : {
        detections,
        active: {
          provider: preferred.provider,
          baseUrl: preferred.baseUrl,
          model: (config.selectedModel.trim() || preferred.models[0]?.id) ?? ""
        }
      };

  if (!preferred) {
    activeProviderCache = {
      cacheKey,
      expiresAt: now + 5000,
      value: cacheValue
    };
    return cacheValue;
  }

  const explicitModel = config.selectedModel.trim();
  const model = explicitModel || preferred.models[0]?.id;

  if (!model) {
    activeProviderCache = {
      cacheKey,
      expiresAt: now + 5000,
      value: { detections }
    };
    return { detections };
  }

  const resolved = {
    detections,
    active: {
      provider: preferred.provider,
      baseUrl: preferred.baseUrl,
      model
    }
  };

  activeProviderCache = {
    cacheKey,
    expiresAt: now + 5000,
    value: resolved
  };

  return resolved;
}

function buildPrompt(context: CompletionContextData): string {
  return [
    `<file>${context.fileName}</file>`,
    `<lang>${context.languageId}</lang>`,
    "<prefix>",
    context.prefix,
    "</prefix>",
    "<suffix>",
    context.suffix,
    "</suffix>",
    "<completion>"
  ].join("\n");
}

function extractText(value: string): string {
  const normalized = value
    .replace(/^\s*in\s*\n+/u, "")
    .trimStart();

  const withoutFence = normalized
    .replace(/^```[a-zA-Z0-9_-]*\s*/u, "")
    .replace(/\s*```$/u, "");

  return withoutFence.replace(/\r\n/g, "\n");
}

export async function generateCompletion(
  config: ExtensionConfig,
  activeProvider: ActiveProvider,
  context: CompletionContextData,
  cancellationToken?: AbortSignal
): Promise<CompletionResponse | undefined> {
  const prompt = buildPrompt(context);

  if (activeProvider.provider === "ollama") {
    const payload = await requestJson<{ response?: string }>(
      `${activeProvider.baseUrl}/api/generate`,
      {
        method: "POST",
        externalSignal: cancellationToken,
        body: JSON.stringify({
          model: activeProvider.model,
          prompt,
          stream: false,
          options: {
            temperature: config.temperature,
            num_predict: config.maxTokens,
            stop: ["</completion>", "<suffix>", "```"]
          }
        })
      },
      config.requestTimeoutMs
    );

    const text = extractText(payload.response ?? "");
    return text ? { text } : undefined;
  }

  const payload = await requestJson<{ choices?: Array<{ text?: string }> }>(
    `${activeProvider.baseUrl}/v1/completions`,
    {
      method: "POST",
      externalSignal: cancellationToken,
      body: JSON.stringify({
        model: activeProvider.model,
        prompt,
        max_tokens: config.maxTokens,
        temperature: config.temperature,
        stop: ["</completion>", "<suffix>", "```"]
      })
    },
    config.requestTimeoutMs
  );

  const text = extractText(payload.choices?.[0]?.text ?? "");
  return text ? { text } : undefined;
}

export function summarizeDetections(detections: ProviderDetectionResult[]): string {
  const parts = detections.map((item) => {
    if (!item.available) {
      return `${item.provider}: unavailable`;
    }

    const modelCount = item.models.length;
    return `${item.provider}: ${modelCount} model${modelCount === 1 ? "" : "s"}`;
  });

  return parts.join(" | ");
}

export function formatModelDescription(model: DetectedModel): string {
  return `${model.provider === "ollama" ? "Ollama" : "LM Studio"} model`;
}

export function detectionStatusBarText(active: ActiveProvider | undefined): string {
  if (!active) {
    return "$(circle-slash) Local Complete";
  }

  const providerLabel = active.provider === "ollama" ? "Ollama" : "LM Studio";
  return `$(sparkle) ${providerLabel}: ${active.model}`;
}
