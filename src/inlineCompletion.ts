import * as vscode from "vscode";
import { getConfig } from "./config";
import { generateCompletion, resolveActiveProvider } from "./providers";

function sliceContext(
  document: vscode.TextDocument,
  position: vscode.Position,
  maxPrefixLines: number,
  maxSuffixLines: number,
  maxPrefixChars: number,
  maxSuffixChars: number
) {
  const startLine = Math.max(0, position.line - maxPrefixLines);
  const endLine = Math.min(document.lineCount - 1, position.line + maxSuffixLines);

  const prefixRange = new vscode.Range(new vscode.Position(startLine, 0), position);
  const suffixRange = new vscode.Range(position, document.lineAt(endLine).range.end);

  const prefix = document.getText(prefixRange);
  const suffix = document.getText(suffixRange);

  return {
    prefix: prefix.slice(-maxPrefixChars),
    suffix: suffix.slice(0, maxSuffixChars)
  };
}

function shouldSkip(document: vscode.TextDocument, position: vscode.Position, minPrefixChars: number): boolean {
  if (document.uri.scheme !== "file" && document.uri.scheme !== "untitled") {
    return true;
  }

  const linePrefix = document.lineAt(position.line).text.slice(0, position.character);

  if (!linePrefix.trim()) {
    return true;
  }

  const entirePrefix = document.getText(new vscode.Range(new vscode.Position(0, 0), position));
  return entirePrefix.trim().length < minPrefixChars;
}

function normalizeCompletion(text: string, indentation: string): string {
  let result = text.replace(/\r\n/g, "\n");

  if (!result.trim()) {
    return "";
  }

  const lines = result.split("\n");

  if (lines.length > 1) {
    for (let index = 1; index < lines.length; index += 1) {
      if (lines[index].length > 0 && !/^\s/.test(lines[index])) {
        lines[index] = `${indentation}${lines[index]}`;
      }
    }
  }

  result = lines.join("\n");
  return result;
}

export class LocalInlineCompletionProvider implements vscode.InlineCompletionItemProvider {
  private lastErrorAt = 0;
  private activeRequestController: AbortController | undefined;
  private lastCompletionCache = new Map<string, string>();

  public async provideInlineCompletionItems(
    document: vscode.TextDocument,
    position: vscode.Position,
    _context: vscode.InlineCompletionContext,
    token: vscode.CancellationToken
  ): Promise<vscode.InlineCompletionList | undefined> {
    const config = getConfig();

    if (!config.enabled || shouldSkip(document, position, config.minPrefixChars)) {
      return undefined;
    }

    const { prefix, suffix } = sliceContext(
      document,
      position,
      config.maxPrefixLines,
      config.maxSuffixLines,
      config.maxPrefixChars,
      config.maxSuffixChars
    );
    const activeLinePrefix = document.lineAt(position.line).text.slice(0, position.character);
    const indentation = activeLinePrefix.match(/^\s*/u)?.[0] ?? "";
    const cacheKey = [
      document.uri.toString(),
      position.line,
      position.character,
      prefix.slice(-200),
      suffix.slice(0, 120)
    ].join("|");

    try {
      const { active } = await resolveActiveProvider(config);

      if (!active || token.isCancellationRequested) {
        return undefined;
      }

      const cached = this.lastCompletionCache.get(cacheKey);
      if (cached) {
        return new vscode.InlineCompletionList([
          new vscode.InlineCompletionItem(cached, new vscode.Range(position, position))
        ]);
      }

      this.activeRequestController?.abort();
      this.activeRequestController = new AbortController();
      token.onCancellationRequested(() => this.activeRequestController?.abort());

      const completion = await generateCompletion(config, active, {
        languageId: document.languageId,
        fileName: vscode.workspace.asRelativePath(document.uri),
        prefix,
        suffix,
        indentation
      }, this.activeRequestController.signal);

      if (!completion || token.isCancellationRequested) {
        return undefined;
      }

      const insertedText = normalizeCompletion(completion.text, indentation);

      if (!insertedText || insertedText === suffix.slice(0, insertedText.length)) {
        return undefined;
      }

      this.lastCompletionCache.clear();
      this.lastCompletionCache.set(cacheKey, insertedText);

      return new vscode.InlineCompletionList([
        new vscode.InlineCompletionItem(insertedText, new vscode.Range(position, position))
      ]);
    } catch (error) {
      const now = Date.now();
      if (now - this.lastErrorAt > 10000) {
        this.lastErrorAt = now;
        const message = error instanceof Error ? error.message : "Unknown completion error";
        void vscode.window.setStatusBarMessage(`Local Tab Complete error: ${message}`, 4000);
      }

      return undefined;
    }
  }
}
