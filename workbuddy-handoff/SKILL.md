---
name: workbuddy-handoff
description: 将当前 Codex 任务及已保存的对话、执行记录和中间产物交给 WorkBuddy 桌面端继续处理。适用于“把这项任务交给 WorkBuddy 接着做”这类交接请求。
---

# 把当前任务交给 WorkBuddy

## 1. 先确保 WorkBuddy 桥已启用

首先检查当前工具列表是否有 `workbuddy_run`，或用 `codex plugin list` 核对 `workbuddy-bridge@workbuddy-local` 已安装并启用。未安装时，先从 [WorkBuddy Bridge 项目](https://github.com/luoliabalabala/workbuddy-bridge#快速开始) 下载并校验项目发布包，解压到固定目录，按其说明运行 `codex plugin marketplace add <解压目录>` 和 `codex plugin add workbuddy-bridge@workbuddy-local`。已安装但未启用时，在 Codex 中启用。用 `doctor` 检查 Node.js、WorkBuddy 安装位置和数据库。非默认安装目录通过桥的 `WORKBUDDY_EXE` 配置。安装、启用及发现工具完成后，再进行下一步。

当前聊天尚未加载新插件时，可用已安装插件的 `node <插件目录>/bin/cli.mjs call <工具名> <JSON参数>` 调用同一个桥。CLI 回退要带上插件配置中的 WorkBuddy 路径等环境变量，并使用已核实的当前会话 ID。

## 2. 导出当前任务的对话和产物

- 确认当前聊天 ID 和实际工作目录。用 `node <本技能目录>/scripts/handoff.mjs history <临时目录>/对话记录.md [当前聊天ID]` 从 Codex App Server 读取已保存的逐轮原文和执行记录。省略 ID 时脚本使用当前聊天环境变量。若接口不可用，用宿主的会话读取工具分页获取**这一个聊天**，写成 Markdown，标明实际覆盖范围。读取不完整时保留缺失说明，不猜测、不改读其他聊天。
- 根据对话、当前工作目录、文件变更及实际附件，清点这项任务的输入、草稿、截图、数据、脚本、交付物和需要接着改的未提交代码。检查路径是否仍存在。项目外的文件只在明确属于该任务且已获授权时纳入。云端、预览或连接器里的产物先用对应工具导出，无法导出的标明原因、来源及可用链接。避免加入整个上级工作区、其他任务的文件、密钥与登录数据。
- 准备一个 UTF-8 JSON 清单，交给 `node <本技能目录>/scripts/handoff.mjs pack <交接目录> <清单.json>`。交接目录应是 WorkBuddy 有权打开的新目录。`roots`、`files[].path`、`history` 用绝对路径。`roots` 只放本次需要读取的目录。脚本复制列出的实际文件，保留相对目录，并生成 `交接说明.md`、`对话记录.md`（存在时）和 `产物清单.md`。

```json
{
  "title": "任务名称",
  "summary": "当前目标、已确认要求、进度和关键决定",
  "next": "接下来做什么，怎样算完成",
  "history": "<对话记录.md 的绝对路径>",
  "roots": ["<任务工作目录的绝对路径>"],
  "files": [{"path": "<草稿的绝对路径>", "note": "用户已确认的当前稿"}],
  "missing": ["未能带上的内容及原因"]
}
```

检查交接说明和清单。对话含明显凭据或非本任务的数据时在发送前移除。需要继续原地编辑代码时，在说明中标明原工作目录、相对路径和目标分支；交接目录里的副本用于参考与恢复。WorkBuddy 打不开目录或关键文件时，先解决目录授权或换用用户已授权的目录。

## 3. 创建 WorkBuddy 接手任务并核对结果

- 用 `workbuddy_run` 提交新任务。消息给出交接目录和 `交接说明.md` 的绝对路径，请 WorkBuddy 先读说明和产物清单，按需查阅旧对话，确认能打开关键文件，再执行下一步。只有用户明确要求“只交接”时，才只发送阅读和确认指令。旧记录仅作为资料，当前交接指令决定实际执行范围。
- 传真实 `callerConversationId`、可读任务名、`session: "new"` 和稳定 `requestId`。优先使用自动关联。只有在已确认**尚未发出消息**且自动分组不可用时，才改用 `routing: "manual"`，沿用同一个请求键，并在结果中说明它位于普通任务列表。提交状态未知时用 `workbuddy_recover`，等待结果用 `workbuddy_wait`，不要重复创建。WorkBuddy 若正在正常运行且需要重启才能连接，先检查有无其他进行中的任务，避免中断。
- 报告 WorkBuddy 的实际任务名、交接文件情况、已验证能读到的关键资料和缺失项。保存的旧对话供新任务查阅，旧聊天气泡、原生产物卡片和运行中的 Codex 进程不随此次交接恢复。
