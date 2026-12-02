'use strict';

window.createReceiverApplication = function createReceiverApplication(root, collectEvidence) {
  const form = root.querySelector('#application-form');
  const input = root.querySelector('#application-input');
  const log = root.querySelector('#application-log');
  const send = root.querySelector('#application-send');
  const status = root.querySelector('#application-status');
  const reference = root.querySelector('#application-evidence');
  const offline = window.location.protocol === 'file:';
  let history = [];
  let busy = false;

  if (offline) {
    root.querySelector('#application-offline').hidden = false;
    send.hidden = true;
  }

  function refresh() {
    if (offline) return;
    const evidence = collectEvidence();
    reference.textContent = evidence.length
      ? '随方案提交的实验观察\n' + evidence.join('\n')
      : '查看练习二或练习三的开放大学数据结果后，相应的汇总观察会随方案提交。';
    send.disabled = busy || !input.value.trim();
  }

  function addTurn(label, body, css) {
    const article = document.createElement('article');
    article.className = 'application-turn ' + css;
    const title = document.createElement('strong');
    title.textContent = label;
    const copy = document.createElement('p');
    copy.textContent = body;
    article.append(title,copy);
    log.append(article);
  }

  form.addEventListener('submit', async event => {
    event.preventDefault();
    const question = input.value.trim();
    if (offline || busy || !question || question.length > input.maxLength) return;
    busy = true;
    input.readOnly = true;
    refresh();
    status.textContent = 'AI 正在阅读你的方案……';
    try {
      const response = await fetch('/api/research-qa', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {'Content-Type':'application/json','Accept':'application/json'},
        body: JSON.stringify({question, history, receiverApplication:collectEvidence()}),
        signal: AbortSignal.timeout(55000)
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || '暂时无法获取 AI 反馈。');
      if (payload.mode !== 'receiver-application' || typeof payload.answer !== 'string' || !payload.answer.trim()) {
        throw new Error('未收到完整反馈，请重新提交。');
      }
      log.hidden = false;
      addTurn('我的方案', question, 'application-student');
      const feedback = [payload.answer, payload.next].filter(Boolean).join('\n\n');
      addTurn('AI 反馈', feedback, 'application-coach');
      log.scrollTop = log.scrollHeight;
      history = [...history, {role:'user',content:question}, {role:'assistant',content:feedback.slice(0,850)}].slice(-4);
      input.value = '';
      input.placeholder = '补充你的方案，或继续追问。';
      send.textContent = '继续交流';
      status.textContent = '已收到反馈。';
    } catch (error) {
      status.textContent = error.name === 'TimeoutError' || error instanceof SyntaxError || error instanceof TypeError
        ? '暂时无法获取 AI 反馈。你的方案仍在输入框中，可再次提交。'
        : error.message;
    } finally {
      busy = false;
      input.readOnly = false;
      refresh();
    }
  });
  input.addEventListener('input', refresh);
  return {refresh};
};
