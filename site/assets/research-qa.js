(() => {
  const find = id => document.getElementById('research-qa-' + id);
  const form = find('form'), input = find('question'), log = find('thread'), status = find('status');
  const empty = find('empty'), send = find('send');
  const usage = find('usage');
  if (usage) {
    fetch('/api/research-qa').then(response => response.ok ? response.json() : null).then(service => {
      const limit = service?.dailyQuestionLimit;
      if (Number.isSafeInteger(limit) && limit > 0) {
        usage.textContent = `同一 IP 每天最多提问 ${limit} 次，北京时间零点重置。`;
      }
    }).catch(() => {});
  }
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
  const authorCollator = new Intl.Collator('zh-CN');
  const initialsOnly = /^(?:[A-Za-z]\.?[\s-]*)+$/;
  const chineseName = /^[\p{Script=Han}·\s]+$/u;
  const conferenceReferences = JSON.parse(document.getElementById('qa-conference-bibliography').textContent);

  function authorsOf(byline) {
    const names = Array.isArray(byline) ? byline : String(byline || '').split(/[,，、;；]/);
    return names.map(name => name.trim()).filter(Boolean).map(name => {
      if (chineseName.test(name)) return {surname: name, reference: name};
      const parts = name.split(/\s+/);
      if (parts.length === 1) return {surname: name, reference: name};
      const surname = parts.pop();
      const initials = parts.map(part => {
        if (initialsOnly.test(part) && part.includes('.')) {
          return part.replace(/\.([A-Za-z])/g, '. $1');
        }
        return part.split('-').map(word => word[0].toUpperCase() + '.').join('-');
      }).join(' ');
      return {surname, reference: surname + ', ' + initials};
    });
  }

  function joinAuthors(names, references = false) {
    if (names.length < 2) return names[0] || '';
    if (names.length > 20) return [...names.slice(0, 19), '… ' + names.at(-1)].join(', ');
    return names.slice(0, -1).join(', ') + (names.length === 2 && !references ? ' & ' : ', & ') + names.at(-1);
  }

  function bibliography(sources, prefix) {
    const entries = sources.map(source => {
      const authors = authorsOf(source.authors);
      const recordId = source.bibliography?.url?.match(/#paper-([a-z0-9-]+)$/)?.[1];
      const conference = conferenceReferences[recordId];
      const year = source.kind === '期刊录用' ? 'in press' : String(conference?.year || source.year || 'n.d.');
      const label = authors.length > 2
        ? authors[0].surname + (chineseName.test(authors[0].surname) ? '等' : ' et al.')
        : joinAuthors(authors.map(a => a.surname)) || source.title;
      return {...source, authors, year, label, conference, anchor: prefix + source.id};
    });
    entries.sort((a, b) => {
      const authorOrder = authorCollator.compare(a.authors.map(n => n.reference).join(', '),
        b.authors.map(n => n.reference).join(', '));
      return authorOrder || a.year.localeCompare(b.year) || authorCollator.compare(a.title, b.title);
    });
    const collisions = new Map();
    for (const entry of entries) {
      const key = entry.label + '|' + entry.year;
      if (!collisions.has(key)) collisions.set(key, []);
      collisions.get(key).push(entry);
    }
    for (const group of collisions.values()) {
      if (group.length < 2) continue;
      for (const [index, entry] of group.entries()) {
        entry.year += (entry.year === 'in press' || entry.year === 'n.d.' ? '-' : '') + String.fromCharCode(97 + index);
      }
    }
    return entries;
  }

  function citeText(text, entries, container) {
    const citationRun = /((?:\[S\d+\](?:[ \t]*[,，、;；]?[ \t]*(?=\[S\d+\]))?)+)/g;
    for (const paragraph of text.trim().split(/\n\s*\n|\n/)) {
      if (!paragraph.trim()) continue;
      const p = node('p', 'qa-body-paragraph');
      for (const [index, part] of paragraph.split(citationRun).entries()) {
        if (index % 2 === 0) {
          p.append(document.createTextNode(part));
          continue;
        }
        const ids = new Set([...part.matchAll(/\[(S\d+)\]/g)].map(match => match[1]));
        const cited = entries.filter(entry => ids.has(entry.id));
        if (!cited.length) continue;
        p.append(document.createTextNode(' ('));
        for (const [i, entry] of cited.entries()) {
          if (i) p.append(document.createTextNode('; '));
          const link = node('a', 'qa-citation', entry.label + ', ' + entry.year);
          link.href = '#' + entry.anchor;
          link.dataset.reference = entry.anchor;
          link.setAttribute('aria-label', entry.label + ', ' + entry.year + '，查看参考文献');
          p.append(link);
        }
        p.append(document.createTextNode(')'));
      }
      container.append(p);
    }
  }

  function referenceTitle(title, value) {
    const plainTitle = document.createTextNode(title);
    if (!value) return plainTitle;
    let url;
    try { url = new URL(value, window.location.href); } catch { return plainTitle; }
    if (url.protocol !== 'https:' || url.username || url.password) return plainTitle;
    const link = node('a', 'qa-reference-link', title);
    link.href = url.href;
    if (!/^(?:www\.)?xlshen\.cn\.?$/i.test(url.hostname)) {
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
    }
    return link;
  }

  function referenceItem(entry) {
    const item = node('li');
    item.id = entry.anchor;
    item.tabIndex = -1;
    const author = joinAuthors(entry.authors.map(name => name.reference), true);
    const period = value => /[.。?!？！]$/.test(value) ? value : value + '.';
    const conference = entry.conference || (entry.kind?.startsWith('会议') ? {
      type: 'presentation',
      label: entry.kind === '会议海报' ? '墙报展示' : '会议报告',
      venue: (entry.venue || '').split(/\s*·\s*/)[0],
      url: entry.bibliography?.url
    } : null);
    const {doi, url} = entry.bibliography || {};
    const title = referenceTitle(entry.title, conference ? conference.url
      : doi ? 'https://doi.org/' + doi : entry.publisherUrl || url);
    const punctuation = period(entry.title).slice(entry.title.length);
    const date = entry.year + (conference?.date || '');
    const label = [author && period(author), '(' + date + ').'].filter(Boolean).join(' ');
    item.append(document.createTextNode(label + ' '));
    if (conference?.type === 'presentation') {
      const emphasis = node('em');
      emphasis.append(title);
      item.append(emphasis,
        document.createTextNode(' [' + conference.label + ']. '));
      const meeting = [conference.venue, conference.location].filter(Boolean).join(', ');
      if (meeting) item.append(document.createTextNode(period(meeting)));
    } else if (conference?.type === 'proceedings') {
      const editors = conference.editors || [];
      const editedBy = editors.length
        ? joinAuthors(editors, true) + (editors.length === 1 ? ' (Ed.), ' : ' (Eds.), ') : '';
      item.append(title, document.createTextNode(punctuation + ' In ' + editedBy),
        node('em', '', conference.venue));
      if (conference.pages) {
        item.append(document.createTextNode(' (' + (conference.pages.includes('–') ? 'pp. ' : 'p. ')
          + conference.pages + ')'));
      } else if (conference.article) {
        item.append(document.createTextNode(' (Paper ' + conference.article + ')'));
      }
      item.append(document.createTextNode('.'));
      if (conference.publisher) item.append(document.createTextNode(' ' + period(conference.publisher)));
    } else {
      const {volume, issue, location, pages} = conference || entry.bibliography || {};
      const venue = conference?.venue || entry.venue || '';
      item.append(title, document.createTextNode(punctuation + ' '));
      if (venue) {
        item.append(node('em', '', venue + (volume ? ', ' + volume : '')));
        if (issue) item.append(document.createTextNode('(' + issue + ')'));
        if (pages || location) item.append(document.createTextNode(', ' + (pages || location)));
        item.append(document.createTextNode('.'));
      }
    }
    return item;
  }
  function finish(box, output, question) {
    const sources = Array.isArray(output.sources) ? output.sources : [];
    const prefix = 'qa-ref-' + (++turnNumber) + '-';
    const refs = bibliography(sources, prefix);
    citeText(output.answer, refs, box);
    if (refs.length) {
      const detail = node('section', 'qa-suggestion');
      const heading = node('h3', 'qa-source-title', '参考文献（APA）');
      heading.id = prefix + 'heading';
      detail.setAttribute('aria-labelledby', heading.id);
      const list = node('ul', 'qa-reference-list');
      for (const entry of refs) list.append(referenceItem(entry));
      detail.append(heading, list);
      box.append(detail);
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
      if (running !== controller) return;
      if (e.type === 'error') throw new Error(e.error);
      if (e.type === 'start') status.textContent = '正在撰写回答…';
      if (e.type === 'delta') {
        raw += e.text;
        if (!frame) frame = requestAnimationFrame(paint);
      }
      if (e.type === 'done') result = e;
    }
    try {
      const r = await fetch('/api/research-qa', {method:'POST', credentials:'same-origin', cache:'no-store',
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
  function clearConversation() {
    running?.abort(); running = null; history = [];
    log.replaceChildren(); log.hidden = true; empty.hidden = false;
    input.value = ''; status.textContent = ''; send.disabled = false;
  }
  input.value = '';
  window.addEventListener('pagehide', clearConversation);
  window.addEventListener('pageshow', event => {
    if (event.persisted) clearConversation();
  });
  find('reset').addEventListener('click', () => {
    clearConversation();
    input.focus();
  });
})();
