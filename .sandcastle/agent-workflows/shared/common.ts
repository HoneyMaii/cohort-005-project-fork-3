import * as fs from "node:fs";
import * as path from "node:path";
import * as sandcastle from "@ai-hero/sandcastle";

export const outputDir = (): string => process.env.OUTPUT_DIR ?? "/tmp";

export const required = (name: string): string => {
  const value = process.env[name];
  if (!value) {
    console.error(`Missing required env var: ${name}`);
    process.exit(1);
  }
  return value;
};

export const writeJson = (filename: string, value: unknown): void => {
  fs.mkdirSync(outputDir(), { recursive: true });
  fs.writeFileSync(
    path.join(outputDir(), filename),
    JSON.stringify(value, null, 2)
  );
};

// Use Sandcastle's Codex default unless the repository configures a model.
export const codexAgent = () =>
  sandcastle.codex(process.env.CODEX_MODEL || "gpt-5.4", {
    env: {
      CODEX_API_KEY: required("OPENAI_API_KEY"),
    },
  });
