import { readFileSync } from "node:fs";
import path from "node:path";

// Prompts live as plain text in /prompts so non-engineers can edit them (see prompts/README.md).
// Files are read on every call, so edits apply without a restart.
export function loadPrompt(file: string, vars: Record<string, string> = {}) {
  const raw = readFileSync(path.join(process.cwd(), "prompts", file), "utf8");
  const text = raw.replace(/<!--[\s\S]*?-->/g, "").trim(); // strip editor notes
  return text.replace(/\{(\w+)\}/g, (m, key: string) => (key in vars ? vars[key] : m));
}
