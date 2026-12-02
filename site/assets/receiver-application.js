'use strict';

window.createReceiverApplication = function createReceiverApplication(root) {
  const form = root.querySelector('#application-form');
  const input = root.querySelector('#application-input');
  const feedback = root.querySelector('#application-feedback');
  const answer = root.querySelector('#application-answer');
  const send = root.querySelector('#application-send');
  const status = root.querySelector('#application-status');
  const offline = window.location.protocol === 'file:';
  let busy = false;
  let completed = false;

  if (offline) {
    root.querySelector('#application-offline').hidden = false;
    send.hidden = true;
  }

  function refresh() {
    if (offline) return;
    send.disabled = busy || completed || !input.value.trim();
  }

  form.addEventListener('submit', async event => {
    event.preventDefault();
    const question = input.value.trim();
    if (offline || busy || completed || !question || question.length > input.maxLength) return;
    busy = true;
    input.readOnly = true;
    refresh();
    status.textContent = 'AI 正在阅读你的方案……';
    try {
      const response = await fetch('/api/research-qa', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {'Content-Type':'application/json','Accept':'application/json'},
        // An empty array selects coaching mode without attaching course observations.
        body: JSON.stringify({question, receiverApplication:[]}),
        signal: AbortSignal.timeout(55000)
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || '暂时无法获取 AI 反馈。');
      if (payload.mode !== 'receiver-application' || typeof payload.answer !== 'string' || !payload.answer.trim()) {
        throw new Error('未收到完整反馈，请重新提交。');
      }
      completed = true;
      answer.textContent = payload.answer.trim();
      feedback.hidden = false;
      send.hidden = true;
      status.textContent = '';
      feedback.focus();
    } catch (error) {
      status.textContent = error.name === 'TimeoutError' || error instanceof SyntaxError || error instanceof TypeError
        ? '暂时无法获取 AI 反馈。你的方案仍在输入框中，可再次提交。'
        : error.message;
    } finally {
      busy = false;
      input.readOnly = completed;
      refresh();
    }
  });
  input.addEventListener('input', refresh);
  refresh();
};
