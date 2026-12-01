(() => {
  const find = id => document.getElementById('research-qa-' + id);
  const form = find('form'), input = find('question'), log = find('thread'), status = find('status');
  const empty = find('empty'), send = find('send');
  let history = [], running = null, turnNumber = 0;
  function node(tag, css, text) {
    const el = document.createElement(tag);
    if (css) el.className = css;
    if (text) el.textContent = text;
    return el;
  }
  function turn(role, label, text) {
    const box = node('article', 'qa-turn qa-turn--' + role);
    box.append(node('p', 'qa-turn-label', label));
    if (text) box.append(node('p', 'qa-turn-text', text));
    log.append(box);
    return box;
  }
  function followScroll(action) {
    const pinned = log.scrollHeight - log.clientHeight - log.scrollTop < 60;
    action();
    if (pinned) log.scrollTop = log.scrollHeight;
  }
  function citeText(text, sources, container, prefix) {
    const byId = new Map(sources.map((s, i) => [s.id, {s, number: i + 1}]));
    for (const paragraph of text.trim().split(/\n\s*\n|\n/)) {
      if (!paragraph.trim()) continue;
      const p = node('p', 'qa-body-paragraph');
      for (const part of paragraph.split(/(\[S\d+\])/g)) {
        const match = /^\[(S\d+)\]$/.exec(part);
        if (!match) p.append(document.createTextNode(part));
        else if (byId.has(match[1])) {
          const {s, number} = byId.get(match[1]);
          const link = node('a', 'qa-citation', '〔' + number + '〕');
          link.href = '#' + prefix + number;
          link.dataset.reference = prefix + number;
          link.setAttribute('aria-label', '查看出处 ' + number + '：' + s.title);
          p.append(link);
        }
      }
      container.append(p);
    }
  }
  function sourceLink(source, label) {
    if (!source.publisherUrl || !source.kind?.startsWith('期刊')) return node('span', '', label);
    const url = new URL(source.publisherUrl);
    if (url.protocol !== 'https:') return node('span', '', label);
    const a = node('a', '', label);
    a.href = url.href;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    return a;
  }
  function finish(box, output, question) {
    const sources = Array.isArray(output.sources) ? output.sources : [];
    const prefix = 'qa-ref-' + (++turnNumber) + '-';
    citeText(output.answer, sources, box, prefix);
    if (sources.length) {
      const detail = node('section', 'qa-suggestion');
      const heading = node('h3', 'qa-source-title', '论文出处（' + sources.length + '）');
      heading.id = prefix + 'heading';
      detail.setAttribute('aria-labelledby', heading.id);
      detail.append(heading);
      const list = node('ol');
      for (const [i, s] of sources.entries()) {
        const li = node('li');
        li.id = prefix + (i + 1); li.tabIndex = -1;
        li.append(sourceLink(s, s.title), document.createTextNode(' · ' + [s.authors, s.year, s.venue, s.kind, s.version].filter(Boolean).join(' · ')));
        list.append(li);
      }
      detail.append(list); box.append(detail);
    }
    const next = output.next || output.sections?.find(s => s.kind === 'next')?.text;
    if (next) {
      const group = node('div', 'qa-followups'), button = node('button', '', next);
      button.type = 'button'; button.dataset.qaQuestion = next;
      group.append(button); box.append(group);
    }
    const sections = output.sections || [];
    const plain = text => (text || '').replace(/\[S\d+\]/g, '').trim();
    const summary = [plain(sections.find(s => s.kind === 'general')?.text || output.answer).slice(0, 360),
      plain(sections.find(s => s.kind === 'research')?.text).slice(0, 145),
      plain(sections.find(s => s.kind === 'outlook')?.text).slice(0, 135), next].filter(Boolean).join('\n');
    history.push({role:'user', content:question}, {role:'assistant',
      content:(summary + (sources.length ? '\n本轮引用 ' + sources.map(s=>s.title).join('；') : '')).slice(0, 830)});
    history = history.slice(-8);
  }
  async function ask(value) {
    const question = value.trim();
    if (!question || running) return;
    const controller = new AbortController();
    running = controller;
    send.disabled = true;
    empty.hidden = true; log.hidden = false; input.value = '';
    turn('user','你的提问',question);
    const box = turn('assistant','AI 问答'), live = node('p','qa-live-text');
    box.append(live); log.scrollTop = log.scrollHeight;
    status.textContent = '正在理解问题…';
    let raw = '', frame = 0, result = null;
    function paint() {
      frame = 0;
      const visible = raw.split(/(?:^|\n)\s*追问[｜|：:]/)[0]
        .replace(/\[S\d+\]/g,'').replace(/\[(?:S\d*)?$/,'').replace(/\n追[问｜]?$/,'');
      followScroll(() => { live.textContent = visible; });
    }
    function event(e) {
      if (e.type === 'error') throw new Error(e.error);
      if (e.type === 'start') status.textContent = '正在撰写回答…';
      if (e.type === 'delta') {
        raw += e.text;
        if (!frame) frame = requestAnimationFrame(paint);
      }
      if (e.type === 'done') result = e;
    }
    try {
      const r = await fetch('/api/research-qa', {method:'POST', credentials:'same-origin',
        headers:{'Content-Type':'application/json', Accept:'application/x-ndjson'}, signal:controller.signal,
        body:JSON.stringify({question,history})});
      if (!r.ok) throw new Error((await r.json().catch(()=>({}))).error || '问答服务暂不可用，请稍后重试。');
      if (r.headers.get('Content-Type')?.includes('application/x-ndjson')) {
        const reader = r.body.getReader(), decoder = new TextDecoder();
        let pending = '';
        while (true) {
          const {value, done} = await reader.read();
          pending += decoder.decode(value, {stream:!done});
          const lines = pending.split('\n');
          pending = lines.pop();
          for (const line of lines) if (line.trim()) event(JSON.parse(line));
          if (done) break;
        }
        if (pending.trim()) event(JSON.parse(pending));
      } else result = await r.json();
      if (!result?.answer) throw new Error('回答未完整送达，请重试。');
      if (controller !== running) return;
      followScroll(() => { live.remove(); finish(box, result, question); });
      status.textContent = '';
    } catch (error) {
      if (controller !== running) return;
      if (!raw) live.remove();
      box.append(node('p','qa-status',error.message || '连接中断，请重试。'));
      input.value = question; status.textContent = '';
    } finally {
      cancelAnimationFrame(frame);
      if (running === controller) { running = null; send.disabled = false; }
    }
  }
  log.addEventListener('click', e => {
    const cite = e.target.closest('a[data-reference]');
    if (!cite) return;
    const target = document.getElementById(cite.dataset.reference);
    if (!target) return;
    e.preventDefault();
    target.focus({preventScroll:true});
    target.scrollIntoView({block:'nearest'});
  });
  form.addEventListener('submit', e => { e.preventDefault(); ask(input.value); });
  document.addEventListener('click', e => {
    const button = e.target.closest('[data-qa-example],[data-qa-question]');
    if (button) ask(button.dataset.qaQuestion || button.textContent);
  });
  find('reset').addEventListener('click', () => {
    running?.abort(); running = null; history = [];
    log.replaceChildren(); log.hidden = true; empty.hidden = false;
    input.value = ''; status.textContent = ''; send.disabled = false; input.focus();
  });
})();
