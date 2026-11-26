import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { constants } from 'node:fs';
import * as fs from 'node:fs/promises';
import path from 'node:path';

async function withCodex(action) {
  const child = spawn('codex', ['app-server', '--listen', 'stdio://'], {
    stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true,
  });
  const lines = createInterface({ input: child.stdout });
  let nextId = 0;
  let pending;
  function settle(error, result) {
    if (!pending) return;
    const { timer, resolve, reject } = pending;
    pending = undefined;
    clearTimeout(timer);
    if (error) reject(error);
    else resolve(result);
  }
  child.on('error', (error) => settle(error));
  child.stdin.on('error', (error) => settle(error));
  child.on('exit', (code) => settle(new Error(`Codex App Server 已退出（${code}）`)));
  lines.on('line', (line) => {
    let response;
    try { response = JSON.parse(line); } catch { return; }
    if (!pending || response.id !== pending.id) return;
    if (response.error) settle(new Error(response.error.message));
    else settle(undefined, response.result);
  });
  const send = (message) => child.stdin.write(`${JSON.stringify(message)}\n`);
  const call = (method, params) => new Promise((resolve, reject) => {
    const id = ++nextId;
    const timer = setTimeout(() => settle(new Error(`${method} 等待超时`)), 20000);
    pending = { id, timer, resolve, reject };
    send({ id, method, params });
  });
  try {
    await call('initialize', { clientInfo: { name: 'workbuddy_handoff', title: 'WorkBuddy Handoff', version: '1.0.0' } });
    send({ method: 'initialized' });
    return await action(call);
  } finally {
    lines.close();
    child.stdin.end();
    if (child.exitCode === null) child.kill();
  }
}

async function paginate(call, method, params) {
  const items = [];
  const seen = new Set();
  let cursor;
  do {
    const page = await call(method, { ...params, limit: 50, sortDirection: 'asc', ...(cursor ? { cursor } : {}) });
    if (!Array.isArray(page?.data)) throw new Error(`${method} 返回了无法识别的分页结果`);
    items.push(...page.data);
    cursor = page.nextCursor;
    if (cursor && seen.has(cursor)) throw new Error(`${method} 返回了重复游标`);
    seen.add(cursor);
  } while (cursor);
  return items;
}

function asCode(text) {
  let longest = 2;
  for (const [run] of String(text).matchAll(/`+/g)) longest = Math.max(longest, run.length);
  const fence = '`'.repeat(longest + 1);
  return `${fence}\n${text}\n${fence}`;
}

function renderItem(item) {
  switch (item?.type) {
    case 'userMessage':
      return ['用户', (item.content ?? []).map((input) => {
        if (input.type === 'text') return input.text;
        if (input.type === 'localImage') return `本地图片：${input.path}`;
        return `附件：${input.type}（请单独导出或登记）`;
      }).join('\n\n')];
    case 'agentMessage': return [item.phase === 'commentary' ? 'Codex 进度' : 'Codex', item.text];
    case 'plan': return ['计划', item.text];
    case 'commandExecution': return ['命令执行', [
      `状态：${item.status ?? '未知'}${item.exitCode == null ? '' : `，退出码 ${item.exitCode}`}`,
      item.cwd ? `所在目录：${item.cwd}` : '',
      item.command ? asCode(item.command) : '',
      item.aggregatedOutput ? asCode(item.aggregatedOutput) : '',
    ].filter(Boolean).join('\n\n')];
    case 'fileChange': return ['文件变更', (item.changes ?? []).map((change) => (
      `${change.path}${change.diff ? `\n\n${asCode(change.diff)}` : ''}`
    )).join('\n\n')];
    case 'webSearch': return ['搜索', item.query];
    case 'mcpToolCall':
    case 'dynamicToolCall':
    case 'collabToolCall':
    case 'functionCallOutput':
      return ['工具记录', `${[item.server, item.tool ?? item.name ?? item.type].filter(Boolean).join(' / ')}${item.status ? `（${item.status}）` : ''}。原始工具载荷可按任务需要单独导出。`];
    default: return undefined;
  }
}

async function exportHistory(destination, threadId) {
  if (!threadId) throw new Error('缺少当前 Codex 聊天 ID');
  const data = await withCodex(async (call) => {
    const { thread } = await call('thread/read', { threadId });
    if (thread?.id !== threadId) throw new Error('返回的聊天并非指定聊天');
    let entries;
    try {
      entries = await paginate(call, 'thread/items/list', { threadId });
    } catch {
      const turns = await paginate(call, 'thread/turns/list', { threadId, itemsView: 'full' });
      entries = turns.flatMap((turn) => (turn.items ?? []).map((item) => ({ turnId: turn.id, item })));
    }
    return { thread, entries };
  });
  const sections = ['# Codex 对话记录', `聊天 ID：${data.thread.id}`, `工作目录：${data.thread.cwd ?? '未记录'}`,
    '记录来自已保存的会话。内部推理不可交接，工具的原始载荷、附件和云端产物需按需单独导出。'];
  let currentTurn;
  let turnNumber = 0;
  let exported = 0;
  for (const { item, turnId } of data.entries) {
    const rendered = renderItem(item);
    if (!rendered?.[1]) continue;
    if (turnId !== currentTurn || turnNumber === 0) {
      sections.push(`## 第 ${++turnNumber} 轮`);
      currentTurn = turnId;
    }
    sections.push(`### ${rendered[0]}\n\n${rendered[1]}`);
    exported++;
  }
  if (exported === 0) throw new Error('没有读到可导出的已保存对话，请用宿主会话读取工具核对');
  await fs.writeFile(destination, `${sections.join('\n\n')}\n`, { flag: 'wx' });
  console.log(JSON.stringify({ history: path.resolve(destination), exported, turns: turnNumber }));
}

function absolute(value) {
  if (typeof value !== 'string' || !path.isAbsolute(value)) throw new Error('必须使用绝对路径');
  return value;
}

function within(root, file) {
  const relative = path.relative(root, file);
  return relative && relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative);
}

const inline = (value) => String(value).replace(/\r?\n/g, ' ');
async function pack(destination, manifest) {
  const plan = JSON.parse((await fs.readFile(manifest, 'utf8')).replace(/^\uFEFF/, ''));
  const { title, summary, next, history, roots = [], files = [], missing = [] } = plan;
  if (![title, summary, next].every((value) => typeof value === 'string' && value.trim())) {
    throw new Error('清单须包含 title、summary 和 next');
  }
  if (![roots, files, missing].every(Array.isArray)) throw new Error('roots、files 和 missing 必须是数组');
  const allowed = [...new Set(await Promise.all(roots.map((root) => fs.realpath(absolute(root)))))];
  const omissions = missing.map(inline);
  const copied = [];
  const seen = new Set();
  destination = path.resolve(destination);
  await fs.mkdir(destination);

  for (const entry of files) {
    try {
      const actual = await fs.realpath(absolute(entry?.path));
      const rootIndex = allowed.findIndex((root) => within(root, actual));
      if (rootIndex < 0 || within(destination, actual)) throw new Error('不在清单指定的任务来源目录内');
      const relative = path.relative(allowed[rootIndex], actual);
      if (relative.split(path.sep).some((name) => /^(?:\.git|\.env(?:\..*)?|auth\.json|credentials(?:\..*)?|id_(?:rsa|ed25519)(?:\.pub)?|[^.].*\.(?:pem|pfx|key))$/i.test(name))) {
        throw new Error('路径匹配凭据或版本库内部目录');
      }
      if (!(await fs.stat(actual)).isFile()) throw new Error('不是普通文件，请逐个登记需要的文件');
      if (seen.has(actual)) continue;
      const target = path.join('产物', `${rootIndex + 1}-${path.basename(allowed[rootIndex]) || 'root'}`, relative);
      const output = path.join(destination, target);
      await fs.mkdir(path.dirname(output), { recursive: true });
      await fs.copyFile(actual, output, constants.COPYFILE_EXCL);
      seen.add(actual);
      copied.push({ target: target.split(path.sep).join('/'), note: inline(entry.note ?? '') });
    } catch (error) {
      omissions.push(`${inline(entry?.path ?? '未指定的文件')}：${inline(error.message)}`);
    }
  }

  let historyCopied = false;
  if (history) {
    try {
      await fs.copyFile(absolute(history), path.join(destination, '对话记录.md'), constants.COPYFILE_EXCL);
      historyCopied = true;
    } catch (error) { omissions.push(`对话记录：${inline(error.message)}`); }
  } else omissions.push('未提供对话记录。');

  const inventory = ['# 产物清单', '', ...copied.map(({ target, note }) => `- ${target}${note ? ` — ${note}` : ''}`)];
  if (!copied.length) inventory.push('没有可复制的文件。');
  if (omissions.length) inventory.push('', '## 未能交接的内容', '', ...omissions.map((entry) => `- ${entry}`));
  await fs.writeFile(path.join(destination, '产物清单.md'), `${inventory.join('\n')}\n`);
  const brief = `# ${inline(title)}\n\n## 现状\n\n${summary}\n\n## 下一步\n\n${next}\n\n## 资料\n\n- 产物及缺失项见《产物清单.md》。\n${historyCopied ? '- 按需查阅《对话记录.md》中的原对话和执行记录。\n' : ''}`;
  await fs.writeFile(path.join(destination, '交接说明.md'), brief);
  console.log(JSON.stringify({ directory: destination, files: copied.length, historyCopied, omissions: omissions.length }));
}

try {
  const [action, destination, argument, ...extra] = process.argv.slice(2);
  if (!destination || extra.length) throw new Error('用法：handoff.mjs history <文件> [聊天ID] 或 pack <目录> <清单.json>');
  if (action === 'history') await exportHistory(destination, argument ?? process.env.CODEX_THREAD_ID ?? process.env.CODEX_SESSION_ID);
  else if (action === 'pack' && argument) await pack(destination, argument);
  else throw new Error('需要 history 或 pack 子命令，pack 必须提供清单文件');
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
