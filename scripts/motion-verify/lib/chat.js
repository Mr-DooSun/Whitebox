'use strict';
// Plays a conversation in the test app without an AI: starts fixtures/fake-claude.js
// in a terminal and appends rows to the conversation log it created.
const fs = require('fs');
const path = require('path');
const { randomUUID } = require('crypto');
const { pause } = require('./harness');

// Rows for a seed file: [{ type, content }] in the CLI's own shapes.
function seedRows(turns, { longEvery = 0 } = {}) {
  const rows = [];
  for (let i = 1; i <= turns; i++) {
    rows.push({ type: 'user', content: `질문 ${i}: 이 폴더의 파일을 알려 주세요.` });
    rows.push({ type: 'assistant', content: [{ type: 'thinking', thinking: `Step ${i}: I should list the files.` }] });
    const id = `toolu_${i}_${randomUUID().slice(0, 8)}`;
    rows.push({ type: 'assistant', content: [{ type: 'tool_use', id, name: 'Bash', input: { command: `ls -la # ${i}` } }] });
    rows.push({ type: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: `a-${i}.txt\nb-${i}.txt` }] });
    const body = longEvery && i % longEvery === 0 ? Array.from({ length: 30 }, (_, n) => `- 줄 ${n + 1}: 긴 답변의 한 줄입니다. **굵게** 그리고 \`code\`.`).join('\n') : `답변 ${i}: 파일은 **a-${i}.txt** 와 \`b-${i}.txt\` 두 개입니다.`;
    rows.push({ type: 'assistant', content: [{ type: 'text', text: body }], extra: { stop_reason: 'end_turn' } });
  }
  return rows;
}

async function startFakeClaude({ app, page, ws, terminalId, turns = 6, longEvery = 0 }) {
  const dir = path.join(app.home, `fake-claude-${terminalId.replace(/[^\w]/g, '').slice(-8)}`);
  fs.mkdirSync(dir, { recursive: true });
  const seed = path.join(dir, 'seed.jsonl');
  fs.writeFileSync(seed, seedRows(turns, { longEvery }).map(r => JSON.stringify(r)).join('\n'));
  const wrapper = path.join(dir, 'claude');
  const fake = path.resolve(__dirname, '..', 'fixtures', 'fake-claude.js');
  fs.writeFileSync(wrapper, `#!/bin/bash\nexport MV_FAKE_DIR='${dir}' MV_FAKE_SEED='${seed}'\nexec -a claude '${process.execPath}' '${fake}' "$@"\n`, { mode: 0o755 });
  await ws.typeInto(terminalId, `'${wrapper}'\r`);
  const infoFile = path.join(dir, 'info.json');
  for (let i = 0; i < 100 && !fs.existsSync(infoFile); i++) await pause(100);
  if (!fs.existsSync(infoFile)) throw new Error('the fake claude did not start');
  const info = JSON.parse(fs.readFileSync(infoFile, 'utf8'));
  const lastUuid = () => { const lines = fs.readFileSync(info.transcript, 'utf8').trim().split('\n'); try { return JSON.parse(lines[lines.length - 1]).uuid; } catch { return null; } };
  const append = (type, content, extra = {}) => {
    const uuid = randomUUID();
    fs.appendFileSync(info.transcript, JSON.stringify({ type, uuid, parentUuid: lastUuid(), sessionId: info.sessionId, timestamp: new Date().toISOString(), cwd: info.cwd, message: { role: type, ...(type === 'assistant' ? { model: 'claude-fixture' } : {}), content, ...extra } }) + '\n');
    return uuid;
  };
  const chat = {
    dir, info,
    user: text => append('user', text),
    answer: text => append('assistant', [{ type: 'text', text }], { stop_reason: 'end_turn' }),
    note: text => append('assistant', [{ type: 'text', text }]),
    thinking: text => append('assistant', [{ type: 'thinking', thinking: text }]),
    tool: (command, output) => { const id = `toolu_${randomUUID().slice(0, 12)}`; append('assistant', [{ type: 'tool_use', id, name: 'Bash', input: { command } }]); if (output != null) append('user', [{ type: 'tool_result', tool_use_id: id, content: output }]); return id; },
    status: value => fs.writeFileSync(info.sessionFile, JSON.stringify({ pid: info.pid, sessionId: info.sessionId, cwd: info.cwd, startedAt: JSON.parse(fs.readFileSync(info.sessionFile, 'utf8')).startedAt, kind: 'interactive', status: value })),
    screen: text => fs.writeFileSync(path.join(dir, 'screen.txt'), text),
    keys: () => { try { return fs.readFileSync(path.join(dir, 'keys.log'), 'utf8').trim().split('\n').map(l => JSON.parse(l)); } catch { return []; } },
  };
  // The app notices the AI process within about a second and offers the chat view.
  await page.waitFor(id => { const b = document.querySelector(`[data-chat-terminal="${id}"]`); return b && !b.hidden; }, 'the chat button of the pane', 30000, terminalId);
  return chat;
}
module.exports = { startFakeClaude, seedRows };
