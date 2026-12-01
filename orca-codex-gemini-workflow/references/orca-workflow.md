# Orca 执行与交付协议

## 发起与恢复

- 在目标项目对应的 Orca Codex 会话发起。用 `orca status --json` 确认运行时可连接，用 `orca skills get orchestration --full` 读取 Orca 内置编排技能。需要创建工作树时读取 `orca skills get orca-cli --full`。以本机指南为准确认命令、回执和恢复规则。
- 用 `orca orchestration run-create` 创建一次运行。将计划、测试清单、派工回报、候选工件证据和交付稿保存在候选工作树之外的运行目录。记录运行标识、阶段、当前计划版本及指纹、候选工作树路径和各智能体的原生聊天会话 ID 与派工 ID。唤醒后读运行记录，沿用同一次运行。
- 每次派工正文写明“请用简体中文沟通并提交回报”。通过 Orca 的任务、派工回执和 `worker_done` 跟踪结果。阶段推进前，核实任务结论、身份和对应的版本。保留原始回报。

## 自动接续与用户确认

- 按计划连续运行。收到 CodeBuddy 的 `worker_done` 后，确认回报成功、候选提交及测试证据一致，随即在原运行内完成核验、整理材料并派给反重力终审。派工后按 Orca 内置编排等待审核回报。
- 终审退回时，按原任务范围处理返修并交回同一反重力原生聊天复审。计划定稿、候选提交、测试通过和终审派发属于内部交接，阶段进度可同步给用户。用户的常规确认只安排在反重力审核通过、验收脚本通过后的最终交付。
- 用户明确要求停止或暂停、工具收到用户停止信号，或下一步确需用户授权或操作时，先停在当前环节。保留候选提交、测试证据、当前阶段和已有派工 ID，向用户说明具体停点。用户要求继续后，先查原运行的派工和回报，再接续未完成的阶段，避免重复派工。

## 通过 Orca 直接派工，使用默认聊天界面

- 通过 Orca 内置接口创建智能体，通过内置 `orchestration` 派工、续接和复审。新开的工作者标签页应显示为 Orca 默认聊天界面，具备消息视图和聊天输入框。允许在后台运行 Orca 命令、智能体 CLI 和执行所需的命令。以 Orca 实际打开的会话界面判断，后台使用 CLI 不影响原生聊天。
- 优先直接绑定本任务已有的原生聊天。需要新开时，先核对指定智能体、运行时和模型是否支持 Chat。若本机 `worker-start` 可以明确指定聊天界面，直接用它创建并派工。对于可能回退到终端的版本，例如 Orca 1.4.284，先用下列 Orca 内置命令请求原生聊天，启动阶段省略正式任务提示。

  ```text
  orca agent launch --agent <agent> --worktree <工作树> --surface chat --json
  ```

- 检查启动回执中的 `outcome.kind` 和会话标识，并用 `orca agent list --worktree <工作树> --json` 或 `orca agent show orca_session_id:<ID> --json` 核对原生聊天身份（`kind: chat`）、智能体和工作树。确认后再派工。若实际只打开终端式 TUI，例如 DSH 的终端界面，保留启动回执并按 Orca 指南处理本次启动的窗格。该窗格不接收正式任务。若当前运行时没有可用的 Orca 聊天入口，报告卡点。新建、激活或绑定会话均走 Orca 内置接口，禁止使用桌面操作或模拟点击、键入。
- 创建任务后，用内置编排绑定已核实的原生聊天。Orca 1.4.284 的参数名是 `--terminal`，填入原生聊天的 `orca_session_id:<ID>` 或同一聊天的结构化 worker 句柄。以回执里的会话身份和工作树确认绑定结果。

  ```text
  orca orchestration task-create --run <run-id> --spec-file <派工文件> --json
  orca orchestration worker-start --run <run-id> --task <task-id> --terminal orca_session_id:<ID> --keep-open --json
  ```

- 续接现有派工可按本机指南用 `send --to dispatch:<id>`。入口可能创建新会话时，优先创建下一阶段任务并绑定已核实的原生聊天。无法确认复用身份时暂停该阶段。

## CodeBuddy 实现与测试

- 记录计划及测试清单的 SHA-256。由 Codex 对照用户需求定稿，然后直接启动 CodeBuddy 阶段。
- 用 Orca 从计划中的起始完整提交创建独立 Git 工作树，使用 `--base-branch <起始提交>` 并核对初始 `HEAD`。创建工作树时先处理工作树本身，再绑定该工作树的 CodeBuddy 原生聊天。
- 模型优先使用用户指定的 DeepSeek，其次沿用任务或项目已选的 DeepSeek，否则优先使用 Orca 中 CodeBuddy 原生聊天已选中的可用 DeepSeek。默认选项不是 DeepSeek 时，通过本机 Orca 支持的模型配置或启动参数为本次原生聊天选择可用的 DeepSeek。派工前核对原生聊天里的模型选择，执行后记录实际模型标识。无法核实、无法选到指定模型或发生回退时，保留证据并暂停。通过 Orca 支持的配置或启动参数处理模型选择，并确认用户看到的工作者窗口仍为默认聊天界面。
- 派工包含当前计划和测试清单。在候选提交上运行约定测试，记录命令、退出码和输出位置。最终审核提供起始提交到候选提交的差异。返工优先续接原 CodeBuddy 聊天，沿用候选工作树和已确认的 DeepSeek。确需恢复时，按本机 Orca 指南在同一工作树恢复原生聊天，并复核模型与工作树状态。

## 反重力最终审核与复审

- CodeBuddy 提交候选、完成测试并回报后，由 Codex 整理交付稿和审核材料，再首次派给反重力。仅使用一条反重力原生聊天，沿用其 Orca 模型配置。材料包括用户原始需求、当前计划、候选完整提交哈希、代码差异、测试证据、交付稿和稿件 SHA-256。
- 记录首轮最终审核的派工标识、原生聊天会话 ID 和可用的结构化句柄。最终复审前用 `worker-show` 和 `agent show` 核实原会话，创建复审任务并绑定回该原生聊天。若原会话无法确认或恢复，暂停审核并说明。有效的退回属于审核结论，收到 `worker_done` 后读取结论再决定是否返工。

## 核对交付

运行目录中的文件采用以下格式。测试只记录实际执行的结果。审核回报从已记录的反重力聊天原样保存。

| 文件 | 内容 |
|---|---|
| `approved-tests.json` | Codex 定稿的测试命令数组，例如 `["pytest -q"]`。计划明确无需测试时使用空数组。文件名和验收参数沿用现有契约。 |
| `tests.json` | 包含完整的 `commit` 和 `results` 数组。每项有 `command` 和整数 `exit_code`，顺序与测试清单一致。原始测试输出另存于运行目录或派工记录。 |
| `final-draft.md` | 待交付原稿。用 `Get-FileHash -Algorithm SHA256` 或同等工具计算其字节级 SHA-256。 |
| `antigravity-review.json` | 反重力最终审核回报。包括 `commit`、`draft_sha256`、布尔值 `defensive_excess` 和 `meets_expectations`、`verdict`（`pass` 或 `revise`）。退回时附 `reason`，有返修意见时附 `revision_notes`。 |

请反重力根据当前提交和稿件指纹按上述 JSON 字段回报，并提交 Orca 的 `worker_done`。两项判断中的「是」对应 `true`，「否」对应 `false`。审核说明用简体中文。协调者根据派工回执核对回报来源和版本。

```text
python -X utf8 <技能目录>/scripts/verify_delivery.py --worktree <候选工作树> --approved-tests <approved-tests.json> --test-report <tests.json> --draft <final-draft.md> --review <antigravity-review.json>
```

通过后交付原样受审的稿件，请用户确认最终成果。工作树有额外改动时，先核对范围和当前候选版本，有必要时重新测试并提交最终复审。测试或审核结果缺失时保留候选分支，并报告具体卡点。
