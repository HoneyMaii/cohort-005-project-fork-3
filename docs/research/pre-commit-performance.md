# Pre-commit 的 3 秒预算

资料核对日期为 2026-11-27。当前 [Husky 钩子](../../.husky/pre-commit) 用 `npx lint-staged` 启动 [package.json](../../package.json) 里配置的两项暂存检查。Prettier 检查格式后，[文件长度脚本](../../scripts/check-file-tokens.js) 按字节数估算 token，上限为 5,000。类型检查、模块边界和测试目前通过 `npm run check` 串行执行。

## 用 Biome 检查格式

- 先用 `biome init` 创建配置，再用 `biome migrate prettier --write` 迁移 `.prettierrc` 和 `.prettierignore`。本仓库的试迁移需要在 `files.includes` 显式排除 `drizzle/`、`.agents/` 和 `.claude/skills/`，并启用 `css.parser.tailwindDirectives`。调整后，现有源码仍有 10 个 TS 或 TSX 文件的格式需要修改。在同一次迁移中更新编辑器、提交钩子以及 `format` 和 `format:check` 命令，避免同一文件受两套格式规则约束。 [Biome 迁移指南](https://biomejs.dev/installation/migrate-from-other-tools/#migrate-from-prettier) · [与 Prettier 的输出差异](https://biomejs.dev/formatter/differences-with-prettier/)
- Biome 2.6 已支持 Markdown 和 YAML。官方测试中，Markdown 与 Prettier 的格式输出约有 92% 一致，YAML 为 100%。本仓库有大量 Markdown 和 YAML，适合与 TS、TSX、JSON、CSS 一并做迁移验证。 [Biome 2.6 发布说明](https://biomejs.dev/blog/biome-v2-6/) · [语言支持](https://biomejs.dev/introduction/language-support/)
- lint-staged 可以把文件路径交给 `biome format --files-ignore-unknown=true --no-errors-on-unmatched`。该命令只检查格式，遇到不支持的文件类型，或本批没有可处理文件时，允许继续。lint-staged 默认暂时隐藏部分暂存文件中的未暂存修改，检查完成后再恢复。 [Biome CLI](https://biomejs.dev/reference/cli/#biome-format) · [Biome 的 Husky 配置示例](https://biomejs.dev/recipes/git-hooks/#lint-staged) · [lint-staged 暂存处理](https://github.com/lint-staged/lint-staged#--no-hide-partially-staged)

## TypeScript 7 原生编译器

- npm 的 `typescript@latest` 是稳定版 `7.0.2`，使用 `tsc`。`@typescript/native-preview` 和 `tsgo` 属于早期预览流程。TypeScript 7.0 缺少旧版 JavaScript 编译器 API，7.1 Beta 提供的是一套新 API。仓库已安装的 dependency-cruiser 直接导入旧 API，可以保留它使用的 `typescript`，并用单独安装的原生 CLI 测量类型检查。Microsoft 也给出了原生 7.0 与兼容包 `@typescript/typescript6` 并装的配置。 [npm 版本元数据](https://registry.npmjs.org/typescript/latest) · [TypeScript 7.0 发布说明](https://devblogs.microsoft.com/typescript/announcing-typescript-7-0/) · [TypeScript 7.1 Beta](https://devblogs.microsoft.com/typescript/announcing-typescript-7-1-beta/)
- TypeScript 7 移除了 `baseUrl`。当前 `~/*` 已指向相对于 `tsconfig.json` 的 `./app/*`，可以删除 `baseUrl` 后验证解析结果。保留 `react-router typegen && tsc` 的顺序，React Router 先生成路由模块使用的 `+types` 声明。比较 3 秒预算时，把生成时间计入完整类型检查。 [TypeScript 7.0 发布说明](https://devblogs.microsoft.com/typescript/announcing-typescript-7-0/) · [React Router 类型生成](https://reactrouter.com/explanation/type-safety)

## 并行执行 pre-commit

- 当前的格式检查和 `scripts/check-file-tokens.js` 都只读取暂存文件。lint-staged 17.6.0 支持用内层数组并行执行同一个 glob 的任务，保留一次 lint-staged 调用即可。独立任务都必须成功，任一任务失败应阻止提交。若日后启用 `--write`，同批文件的格式化和文件大小检查要按顺序执行，否则大小检查可能读到格式化前的内容。 [lint-staged 并发规则](https://github.com/lint-staged/lint-staged#task-concurrency) · [17.6.0 发布说明](https://github.com/lint-staged/lint-staged/releases/tag/v17.6.0)
- 全项目检查可放进同一次 `lint-staged --hide-all`，等 lint-staged 隐藏未暂存和未跟踪的内容后，再和文件检查并行。用配置函数返回全项目命令，避免 lint-staged 追加文件名。`typegen` 和 `tsc` 继续串行。生成的 `.react-router/types` 受 Git 忽略，恢复未暂存的路由改动后，生成类型可能仍对应暂存版本。强行终止 lint-staged 也可能打断工作树恢复。 [lint-staged 的命令配置和暂存处理](https://github.com/lint-staged/lint-staged#command-line-flags) · [React Router 类型生成](https://reactrouter.com/explanation/type-safety)

## 本仓库实测

基准在提交 `6cf8abd` 的独立克隆里进行。环境为 macOS ARM64、10 个逻辑 CPU、Node 26.0.0、Prettier 3.9.6、Biome 2.6.4、lint-staged 17.6.0、dependency-cruiser 18.7.2 和 Vitest 5.0.5。TypeScript 5.9.3 和 7.0.2 各自用明确的 CLI 路径调用。测试环境允许 Vitest 的 WebSocket 测试监听本地端口。

每项单独执行 5 次，耗时包括进程启动。两版编译器都使用已生成的 React Router 类型和移除 `baseUrl` 后的配置。

| 项目                        | 中位数（秒） | 最慢（秒） |
| --------------------------- | -----------: | ---------: |
| React Router 类型生成       |         0.53 |       1.08 |
| TypeScript 5.9.3            |         5.83 |       7.66 |
| TypeScript 7.0.2            |         1.00 |       1.01 |
| 模块边界                    |         1.15 |       1.26 |
| Vitest 全量测试，645 个用例 |         2.05 |       2.34 |

编译器这一段快了 5.9 倍。类型生成的 0.53 秒仍在完整检查的关键路径上。

完整钩子的计时从 Husky 入口开始，包含 lint-staged 的启动、暂存处理和工作树恢复。两组样本分别修改 1 个 TS 文件和 20 个文件，后者包括 17 个 TS/TSX 文件、2 个 Markdown 文件和 `package.json`，并保留一处部分暂存改动和一个未跟踪文件。每轮打乱组合的运行顺序。

| 完整钩子                                   | 1 文件中位数 / 最慢（秒） | 20 文件中位数 / 最慢（秒） | 3 秒内（1 / 20 文件） |
| ------------------------------------------ | ------------------------: | -------------------------: | --------------------- |
| 现有钩子                                   |               0.98 / 1.10 |                1.36 / 1.43 | 7/7 次 / 7/7 次       |
| 直接调用 lint-staged，原任务串行           |               0.58 / 0.61 |                0.91 / 0.93 | 7/7 次 / 7/7 次       |
| Prettier 与文件长度并行                    |               0.50 / 0.56 |                0.84 / 0.91 | 7/7 次 / 7/7 次       |
| Biome 与文件长度串行                       |               0.52 / 0.54 |                0.57 / 0.64 | 7/7 次 / 7/7 次       |
| Biome 与文件长度并行                       |               0.43 / 0.50 |                0.50 / 0.51 | 7/7 次 / 7/7 次       |
| Biome、文件长度、完整类型与模块边界并行    |               1.99 / 2.34 |                1.99 / 2.04 | 7/7 次 / 7/7 次       |
| Biome、文件长度、完整类型与 `app` 测试并行 |               3.26 / 4.20 |                2.98 / 3.02 | 1/7 次 / 3/5 次       |
| Biome、文件长度、模块边界与全量测试并行    |               2.69 / 4.27 |                2.68 / 2.76 | 5/7 次 / 5/5 次       |
| Biome、文件长度、完整类型与全量测试并行    |               3.11 / 3.54 |                3.29 / 3.50 | 3/7 次 / 1/5 次       |
| 全部并行，含全量测试                       |               3.47 / 4.42 |                3.28 / 3.85 | 0/7 次 / 1/7 次       |
| 全部串行，含全量测试                       |               5.07 / 6.03 |                4.93 / 5.33 | 0/7 次 / 0/5 次       |

## 取舍

直接调用 Husky 已经放进 PATH 的 `lint-staged`，在 20 文件样本中比现有钩子少用约 0.45 秒。然后把两个只读检查改为同一 glob 下的内层数组。同时完成这两步，仍用 Prettier 的中位数就降到了 0.84 秒。换成 Biome 后再省 0.34 秒。 [Husky 的本地命令示例](https://typicode.github.io/husky/get-started.html) · [lint-staged 任务并发规则](https://github.com/lint-staged/lint-staged#task-concurrency)

3 秒预算内覆盖面最广的实测方案包括暂存格式、文件长度、完整类型和模块边界。这四项并行时，两组样本共 14 次全部达标，最慢 2.34 秒。类型检查分支运行 `react-router typegen && node_modules/typescript-7/bin/tsc`，其余任务可以和这个分支并行。5.9.3 继续提供 dependency-cruiser 所需的 JavaScript API。

保留 Prettier 的四项方案也能达标。它在 20 文件样本补测 5 次，中位数 2.08 秒，最慢 2.16 秒。因此可以先落地原生 TypeScript 和任务并行，再决定是否用一次格式迁移换取更多余量。

Biome 四项方案在移除生成类型的情况下成功完成了一次完整钩子，耗时 1.96 秒。另外分别注入了格式、文件长度、类型和模块边界错误。四种错误都阻止了提交，Git 暂存内容、工作树 diff 和未跟踪文件都恢复到运行前的状态。

全量测试单跑的中位数是 2.05 秒，放入同一钩子后会与其余任务争用 CPU。默认配置下，五项全跑只有 1/14 次在 3 秒内完成。在一文件部分暂存样本中，每种 Vitest 配置补测 3 次。`--maxWorkers=4` 的三次都通过，但耗时 3.35–3.49 秒。`--pool=threads` 有一次测试进程返回非零，两次成功分别耗时 3.17 和 2.997 秒。线程池限制为 4 个 worker 时，三次均返回非零。

建议保留 `npm run check` 作为完整验证入口，提交钩子采用四项组合。当前样本来自一台开发机，覆盖常见小提交和 20 文件部分暂存。较大的提交和其他机器需要重新测量。
