/*
 * @Author: Isolated fixture fixture@example.invalid
 * @Date: 2026-11-30 19:51:39
 * @LastEditors: Isolated fixture fixture@example.invalid
 * @LastEditTime: 2026-12-03 17:10:25
 * @FilePath: /cohort-005-project/.sandcastle/agent-workflows/shared/common.ts
 * @Description: 这是默认设置,请设置`customMade`, 打开koroFileHeader查看配置 进行设置: https://github.com/OBKoro1/koro1FileHeader/wiki/%E9%85%8D%E7%BD%AE
 */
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

// The one agent every factory workflow runs. Each workflow installs it and
// passes it the repository secret below.
// Agent: Pi
// Install: npm install -g @mariozechner/pi-coding-agent
// Secret: DEEPSEEK_API_KEY
//
// Sandcastle runs every agent with its permission checks skipped, so it can
// use any tool.
export const claudeAgent = () =>
  sandcastle.pi(process.env.PI_MODEL || "deepseek/deepseek-v4-pro", {
    env: {
      DEEPSEEK_API_KEY: required("DEEPSEEK_API_KEY"),
    },
  });
