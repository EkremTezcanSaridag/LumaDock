'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const {
  translateAntigravityHookPayload,
  readLastTranscriptAssistantMessage
} = require('../src/main/lumadock-antigravity-hook.cjs');
const { createHub } = require('../src/main/claude-code-hooks.cjs');
const {
  STICKY_COLORS,
  normalizeStickyColor,
  normalizeStickyNote,
  createStickyNoteRecord
} = require('../src/main/sticky-notes-main.cjs');

test('translateAntigravityHookPayload translates camelCase events and extracts transcript tail', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lumadock-ag-hook-'));
  try {
    const transcript = path.join(dir, 'transcript.jsonl');
    fs.writeFileSync(transcript, [
      JSON.stringify({ type: 'USER_INPUT', content: 'Build feature' }),
      JSON.stringify({ type: 'PLANNER_RESPONSE', content: 'Implemented cleanly and verified tests.' })
    ].join('\n') + '\n');

    assert.equal(readLastTranscriptAssistantMessage(transcript), 'Implemented cleanly and verified tests.');

    const preInv = translateAntigravityHookPayload({
      conversationId: 'conv-1',
      hookEventName: 'PreInvocation',
      cwd: '/tmp/proj',
      modelName: 'gemini-3-pro',
      lastUserInput: 'Build feature'
    });
    assert.deepEqual(preInv, [{
      session_id: 'conv-1',
      cwd: '/tmp/proj',
      model: 'gemini-3-pro',
      hook_event_name: 'UserPromptSubmit',
      prompt: 'Build feature',
      preserve_same_prompt: true
    }]);

    const toolEv = translateAntigravityHookPayload({
      conversationId: 'conv-1',
      hookEventName: 'PostToolUse',
      cwd: '/tmp/proj',
      toolCall: { id: 't1', name: 'replace_file_content', args: { TargetFile: '/tmp/proj/app.js', TargetContent: 'a', ReplacementContent: 'b' } }
    });
    assert.equal(toolEv.length, 2);
    assert.equal(toolEv[0].hook_event_name, 'PreToolUse');
    assert.equal(toolEv[1].hook_event_name, 'PostToolUse');

    const stopOk = translateAntigravityHookPayload({
      conversationId: 'conv-1',
      hookEventName: 'Stop',
      terminationReason: 'NO_TOOL_CALL',
      transcriptPath: transcript
    });
    assert.equal(stopOk[0].hook_event_name, 'Stop');
    assert.equal(stopOk[0].last_assistant_message, 'Implemented cleanly and verified tests.');

    const stopErr = translateAntigravityHookPayload({
      conversationId: 'conv-1',
      hookEventName: 'Stop',
      terminationReason: 'MAX_TOKEN_BUDGET_EXCEEDED'
    });
    assert.equal(stopErr[0].hook_event_name, 'StopFailure');
    assert.equal(stopErr[0].error_type, 'max_output_tokens');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('createHub manages Antigravity hooks safely and preserves multi-step tool telemetry', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lumadock-ag-hub-'));
  let hub;
  try {
    const agHome = path.join(dir, '.gemini');
    const agCfgDir = path.join(agHome, 'config');
    fs.mkdirSync(agCfgDir, { recursive: true });
    const agHooksFile = path.join(agCfgDir, 'hooks.json');
    fs.writeFileSync(agHooksFile, JSON.stringify({
      'my-custom-hook': { PostToolUse: [{ matcher: 'run_command', hooks: [{ type: 'command', command: './lint.sh' }] }] }
    }, null, 2));

    hub = createHub({
      userData: dir,
      settingsFile: path.join(dir, '.claude', 'settings.json'),
      antigravityHome: agHome,
      antigravityConfigDir: agCfgDir,
      antigravityFile: agHooksFile
    });

    assert.equal(hub.antigravityAvailable(), true);
    assert.equal(hub.antigravityInstalled(), false);

    hub.installAntigravity();
    hub.start();
    await new Promise(r => setTimeout(r, 80));
    assert.equal(hub.antigravityInstalled(), true);
    const saved = JSON.parse(fs.readFileSync(agHooksFile, 'utf8'));
    assert.ok(saved['my-custom-hook'], 'Existing hooks must be preserved');
    assert.equal(saved.lumadock.enabled, true);
    assert.equal(saved.lumadock.PostToolUse[0].matcher, '*');

    hub.apply({ session_id: 'ag-1', cwd: '/work/LumaDock', model: 'gemini-pro', hook_event_name: 'UserPromptSubmit', prompt: 'Add notes', preserve_same_prompt: true }, null, 'antigravity');
    hub.apply({ session_id: 'ag-1', hook_event_name: 'PreToolUse', tool_name: 'replace_file_content', tool_input: { TargetFile: '/work/LumaDock/main.js', TargetContent: 'old', ReplacementContent: 'new' } }, null, 'antigravity');
    hub.apply({ session_id: 'ag-1', hook_event_name: 'PostToolUse', tool_name: 'replace_file_content' }, null, 'antigravity');
    // Second model invocation for same prompt must preserve prior steps/files
    hub.apply({ session_id: 'ag-1', cwd: '/work/LumaDock', hook_event_name: 'UserPromptSubmit', prompt: 'Add notes', preserve_same_prompt: true }, null, 'antigravity');
    hub.apply({ session_id: 'ag-1', hook_event_name: 'PreToolUse', tool_name: 'run_command', tool_input: { CommandLine: 'npm test' } }, null, 'antigravity');
    hub.apply({ session_id: 'ag-1', hook_event_name: 'PostToolUse', tool_name: 'run_command' }, null, 'antigravity');

    let v = hub.view('antigravity');
    assert.equal(v.connected, true);
    assert.equal(v.state, 'running');
    assert.equal(v.stats.edit, 1);
    assert.equal(v.stats.run, 1);
    assert.deepEqual(v.files, ['main.js']);

    hub.apply({ session_id: 'ag-1', hook_event_name: 'Stop', last_assistant_message: 'Done cleanly.' }, null, 'antigravity');
    v = hub.view('antigravity');
    assert.equal(v.state, 'done');
    assert.equal(hub.history()[0].agent, 'antigravity');

    hub.uninstallAntigravity();
    assert.equal(hub.antigravityInstalled(), false);
    const afterUninstall = JSON.parse(fs.readFileSync(agHooksFile, 'utf8'));
    assert.ok(afterUninstall['my-custom-hook']);
    assert.equal(afterUninstall.lumadock, undefined);
  } finally {
    hub?.stop();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('sticky note records validate palette, opacity bounds, and sizing cleanly', () => {
  assert.ok(STICKY_COLORS.amber && STICKY_COLORS.lavender);
  assert.equal(normalizeStickyColor('SKY'), 'sky');
  assert.equal(normalizeStickyColor('unknown'), 'amber');

  const n = createStickyNoteRecord({ title: 'API checklist', body: 'Run tests', color: 'lime', open: true }, 0);
  assert.match(n.id, /^note_/);
  assert.equal(n.color, 'lime');
  assert.equal(n.pinned, true);

  const clamped = normalizeStickyNote({ id: 'bad id', width: 50, height: 20, opacity: 0.1, color: 'rose' });
  assert.match(clamped.id, /^note_/);
  assert.equal(clamped.width, 190);
  assert.equal(clamped.height, 130);
  assert.equal(clamped.opacity, 0.45);
  assert.equal(clamped.color, 'rose');

  const stickyHtml = fs.readFileSync(path.join(__dirname, '..', 'src', 'ui', 'sticky-note.html'), 'utf8');
  assert.ok(!/[\u{1F300}-\u{1FAFF}]/u.test(stickyHtml), 'sticky-note.html must not contain emojis');
  assert.ok(!/scrollbar-width\s*:\s*thin/i.test(stickyHtml), 'sticky-note.html must not use scrollbar-width: thin');
  const scriptMatch = /<script>([\s\S]*)<\/script>/i.exec(stickyHtml);
  assert.ok(scriptMatch && scriptMatch[1]);
  const vm = require('node:vm');
  new vm.Script(scriptMatch[1]);
});
