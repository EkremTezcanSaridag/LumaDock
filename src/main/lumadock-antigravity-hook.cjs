'use strict';
// Google Antigravity lifecycle hook bridge -> LumaDock local hook hub.
// Reads Antigravity camelCase JSON on stdin, forwards translated events to 127.0.0.1,
// and always writes `{}` on stdout so the agent loop is never blocked.
// Usage: node lumadock-antigravity-hook.cjs <token>
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');

/** Extract the latest assistant response text from the tail of an Antigravity transcript.jsonl. */
function readLastTranscriptAssistantMessage(transcriptPath, maxBytes = 65536) {
  const file = String(transcriptPath || '').trim();
  if (!file || !fs.existsSync(file)) return '';
  let fd = null;
  try {
    const stat = fs.statSync(file);
    const size = stat.size || 0;
    if (!size) return '';
    const readLen = Math.min(size, maxBytes);
    const start = Math.max(0, size - readLen);
    const buf = Buffer.alloc(readLen);
    fd = fs.openSync(file, 'r');
    fs.readSync(fd, buf, 0, readLen, start);
    const lines = buf.toString('utf8').split(/\r?\n/);
    if (start > 0 && lines.length > 1) lines.shift();
    for (let i = lines.length - 1; i >= 0; i--) {
      const line = lines[i].trim();
      if (!line) continue;
      try {
        const entry = JSON.parse(line);
        if (entry?.type === 'PLANNER_RESPONSE' && typeof entry.content === 'string' && entry.content.trim()) {
          return entry.content.trim().slice(-2000);
        }
      } catch {}
    }
  } catch {} finally {
    if (fd !== null) try { fs.closeSync(fd); } catch {}
  }
  return '';
}

function mapStopErrorType(reason, errorText) {
  if (reason === 'MAX_TOKEN_BUDGET_EXCEEDED') return 'max_output_tokens';
  if (reason === 'USER_CANCELED') return 'user_canceled';
  if (/rate.?limit|429/i.test(errorText)) return 'rate_limit';
  if (/overloaded|503/i.test(errorText)) return 'overloaded';
  if (/auth|login|unauth/i.test(errorText)) return 'authentication_failed';
  if (/billing|quota|payment/i.test(errorText)) return 'billing_error';
  return errorText || reason || 'server_error';
}

/** Convert an Antigravity camelCase hook payload into one or more LumaDock hub events. */
function translateAntigravityHookPayload(payload = {}, options = {}) {
  const sessionId = String(payload.conversationId || '').trim();
  if (!sessionId) return [];
  const cwd = String(payload.cwd || (Array.isArray(payload.workspacePaths) ? payload.workspacePaths[0] : '') || '');
  const model = typeof payload.modelName === 'string' ? payload.modelName.trim() : '';
  const eventName = String(payload.hookEventName || '');
  const base = { session_id: sessionId, cwd, ...(model ? { model } : {}) };

  if (eventName === 'SessionStart') {
    return [{ ...base, hook_event_name: 'SessionStart' }];
  }
  if (eventName === 'PreInvocation') {
    return [{
      ...base,
      hook_event_name: 'UserPromptSubmit',
      prompt: String(payload.lastUserInput || ''),
      preserve_same_prompt: true
    }];
  }
  if (eventName === 'PreToolUse') {
    const tc = payload.toolCall || {};
    return [{
      ...base,
      hook_event_name: 'PreToolUse',
      tool_name: String(tc.name || ''),
      tool_input: tc.args && typeof tc.args === 'object' ? tc.args : {}
    }];
  }
  if (eventName === 'PostToolUse') {
    const tc = payload.toolCall || {};
    const toolName = String(tc.name || '');
    const toolInput = tc.args && typeof tc.args === 'object' ? tc.args : {};
    const errText = typeof payload.error === 'string' ? payload.error : '';
    return [
      { ...base, hook_event_name: 'PreToolUse', tool_name: toolName, tool_input: toolInput },
      {
        ...base,
        hook_event_name: errText ? 'PostToolUseFailure' : 'PostToolUse',
        tool_name: toolName,
        tool_input: toolInput,
        tool_response: errText ? { stderr: errText } : ''
      }
    ];
  }
  if (eventName === 'PostInvocation') {
    return [{ ...base, hook_event_name: 'PostInvocation' }];
  }
  if (eventName === 'Stop') {
    const reason = String(payload.terminationReason || '');
    const errText = String(payload.error || '').trim();
    const isErr = Boolean(errText) || reason === 'ERROR' || reason.startsWith('MAX_') || reason === 'USER_CANCELED';
    if (isErr) {
      return [{
        ...base,
        hook_event_name: 'StopFailure',
        error_type: mapStopErrorType(reason, errText),
        error: errText || reason
      }];
    }
    const readMsg = options.readTranscript || readLastTranscriptAssistantMessage;
    const msg = payload.lastAssistantMessage || readMsg(payload.transcriptPath) || '';
    return [{ ...base, hook_event_name: 'Stop', last_assistant_message: String(msg) }];
  }
  return [];
}

function postEvent(event, token, port) {
  return new Promise(resolve => {
    const body = JSON.stringify(event);
    const req = http.request({
      host: '127.0.0.1',
      port,
      path: `/lumadock-hook?v=4&agent=antigravity`,
      method: 'POST',
      timeout: 900,
      headers: {
        'content-type': 'application/json',
        'content-length': Buffer.byteLength(body),
        'x-lumadock-token': token
      }
    }, res => {
      res.resume();
      res.on('end', resolve);
    });
    req.on('error', resolve);
    req.on('timeout', () => { try { req.destroy(); } catch {} resolve(); });
    req.end(body);
  });
}

async function runCli() {
  const chunks = [];
  process.stdin.setEncoding('utf8');
  for await (const chunk of process.stdin) chunks.push(chunk);
  let payload = {};
  try { payload = JSON.parse(chunks.join('') || '{}'); } catch {}
  const events = translateAntigravityHookPayload(payload);
  const token = process.argv[2] || '';
  const port = Number(process.env.LUMADOCK_HOOK_PORT) || 47823;
  for (const ev of events) {
    await postEvent(ev, token, port);
  }
  process.stdout.write('{}\n');
}

if (require.main === module) {
  runCli().catch(() => {
    try { process.stdout.write('{}\n'); } catch {}
  });
}

module.exports = {
  translateAntigravityHookPayload,
  readLastTranscriptAssistantMessage,
  mapStopErrorType
};
