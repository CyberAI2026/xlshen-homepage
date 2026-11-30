(() => {
  const form = document.getElementById('research-qa-form');
  const input = document.getElementById('research-qa-question');
  const thread = document.getElementById('research-qa-thread');
  const status = document.getElementById('research-qa-status');
  if (!form || !input || !thread || !status) return;

  const send = document.getElementById('research-qa-send');
  const reset = document.getElementById('research-qa-reset');
  const welcome = document.getElementById('research-qa-empty');
  const summaries = {
    all: '按已核验的论文整理了以下研究证据。',
    definition: '以下是论文对相关概念的界定。',
    method: '以下是论文使用的方法和研究范围。',
    findings: '以下区分论文发现与结论的适用范围。',
    limits: '以下是解读这项研究时需要留意的适用范围。',
    next: '以下研究设想供选题参考，尚待检验。',
    source: '可通过以下论文出处核对原文。',
  };
  const fields = {
    definition: '问题界定',
    method: '研究怎么做',
    findings: '论文发现',
    limits: '适用范围',
    next: '后续研究设想',
  };
  const intents = [
    ['next', /下一步|后续|进一步|怎么延伸|如何延伸|继续研究|还可以怎么研究|还能怎么研究|研究设想|研究问题|选题|怎么设计|如何设计|复现|future research|research ideas|next steps/i],
    ['limits', /局限|限制|边界|适用范围|能否推广|能推广|外推|limitations?|generaliz/i],
    ['method', /怎么做|如何做|怎么研究|如何研究|研究方法|用什么方法|样本|实验设计|数据从哪|方法是什么|method|sample|research design/i],
    ['source', /出处|原文|哪个页|哪[一几]页|页码|谁写的|哪年|DOI|引用|作者是谁|source|citation|page number/i],
    ['definition', /定义|界定|概念是什么|definition|define/i],
    ['findings', /怎么解释|发现了什么|有什么发现|发现是什么|结论是什么|研究结论|结果是什么|findings|conclusions?/i],
  ];
  const sections = {
    all: ['definition', 'method', 'findings', 'limits'],
    definition: ['definition'],
    method: ['method', 'limits'],
    findings: ['findings', 'limits'],
    limits: ['findings', 'limits'],
    next: ['findings', 'limits'],
    source: [],
  };
  const followUps = [
    ['method', '这项研究是怎么做的？'],
    ['findings', '这项研究发现了什么？'],
    ['limits', '这项研究有什么局限？'],
    ['next', '下一步还能怎么研究？'],
  ];
  let index;
  let previous = [];
  let revision = 0;
  let busy = false;

  function element(tag, className, value) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (value) node.textContent = value;
    return node;
  }

  function normalize(value) {
    return value.normalize('NFKC').toLowerCase().replace(/[\p{P}\p{S}\s]+/gu, '');
  }

  function loadIndex() {
    if (!index) {
      const options = {cache: 'no-cache'};
      if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
        options.signal = AbortSignal.timeout(12000);
      }
      index = fetch('assets/research-qa-evidence.json', options).then(response => {
        if (!response.ok) throw new Error('Evidence index unavailable');
        return response.json();
      }).then(data => {
        if (data.version !== 1 || !Array.isArray(data.topics) || !data.topics.length) {
          throw new Error('Evidence index invalid');
        }
        return data.topics.map(topic => ({
          ...topic,
          terms: [...new Set([topic.title, ...topic.keywords].map(normalize))]
            .filter(term => term.length >= 2),
        }));
      }).catch(error => {
        index = undefined;
        throw error;
      });
    }
    return index;
  }

  function rankTopics(topics, question) {
    const query = normalize(question);
    const ranked = [];
    for (const topic of topics) {
      const lengths = topic.terms.filter(term => query.includes(term))
        .map(term => term.length).sort((a, b) => b - a);
      if (!lengths.length) continue;
      const score = lengths[0] * 4 + lengths.slice(1, 4).reduce((sum, length) => sum + length, 0);
      ranked.push({topic, score});
    }
    ranked.sort((a, b) => b.score - a.score);
    const compares = /比较|对比|区别|异同|分别|compare|difference/i.test(question);
    const cutoff = (ranked[0]?.score || 0) * (compares ? 0.55 : 0.85);
    return ranked.filter(item => item.score >= cutoff).slice(0, 2).map(item => item.topic);
  }

  function isFollowUp(question, intent) {
    const refersBack = /这[个项篇条种]|该研究|该论文|刚才|上[一个]|它的|文中|上述|those findings|that study|this stud|the paper|the authors/i;
    const briefContinuation = /^(?:那么?|还有|以及|再|具体)?(?:方法|样本|结论|结果|局限|边界|来源|出处|页码|下一步|后续|怎么做|怎么设计|如何做|怎么研究|如何研究|还可以|还能|怎么延伸|如何延伸|what about|and |next steps)/i;
    return refersBack.test(question) || /^(为什么|原因呢|why)[？?]?$/.test(question) ||
      (intent !== 'all' && question.length <= 36 && briefContinuation.test(question));
  }

  function appendValues(parent, value) {
    if (!Array.isArray(value)) {
      parent.append(element('p', '', value));
      return;
    }
    const list = element('ul');
    for (const part of value) list.append(element('li', '', part));
    parent.append(list);
  }

  function safeLink(url) {
    if (!url) return '';
    try {
      const target = new URL(url, document.baseURI);
      if (target.protocol === 'https:' ||
          (target.protocol === 'http:' && target.origin === location.origin)) {
        return target.href;
      }
    } catch {
      return '';
    }
    return '';
  }

  function link(title, url) {
    const target = safeLink(url);
    if (!target) return element('span', '', title);
    const anchor = element('a', '', title);
    anchor.href = target;
    anchor.target = '_blank';
    anchor.rel = 'noopener';
    return anchor;
  }

  function citation(source) {
    const block = element('div', 'qa-evidence-source');
    block.append(element('p', 'qa-evidence-label', '论文出处'));
    const name = element('p');
    const doi = source.doi && source.doi.replace(/^https?:\/\/doi\.org\//i, '');
    const doiUrl = doi ? 'https://doi.org/' + doi : '';
    const mainUrl = [source.url, doiUrl, source.articleUrl].find(safeLink);
    name.append(link(source.title, mainUrl));
    block.append(name);
    const authors = Array.isArray(source.authors) ? source.authors.join('、') : source.authors;
    const metadata = [authors, source.year && String(source.year), source.pages, source.evidence || source.access]
      .filter(Boolean);
    if (metadata.length) block.append(element('p', '', metadata.join(' · ')));
    if (doi && safeLink(mainUrl) !== safeLink(doiUrl)) {
      const doiLine = element('p');
      doiLine.append(link('DOI ' + doi, doiUrl));
      block.append(doiLine);
    }
    if (source.articleUrl && safeLink(source.articleUrl) !== safeLink(mainUrl)) {
      const articleLine = element('p');
      articleLine.append(link('查看主页论文条目', source.articleUrl));
      block.append(articleLine);
    }
    return block;
  }

  function evidenceField(kind, value) {
    const field = element('div', kind === 'next' ? 'qa-suggestion' : 'qa-evidence-field');
    field.append(element('h4', 'qa-evidence-label', fields[kind]));
    appendValues(field, value);
    return field;
  }

  function evidenceResult(topic, intent) {
    const result = element('section', 'qa-evidence-result');
    result.append(element('h3', 'qa-evidence-heading', topic.title));
    for (const kind of sections[intent]) {
      if (topic[kind]) result.append(evidenceField(kind, topic[kind]));
    }
    result.append(citation(topic.source));
    if ((intent === 'all' || intent === 'next') && topic.next) {
      result.append(evidenceField('next', topic.next));
    }
    return result;
  }

  function promptButton(question) {
    const button = element('button', '', question);
    button.type = 'button';
    button.dataset.qaExample = question;
    return button;
  }

  function appendTurn(role, value) {
    const turn = element('article', 'qa-turn qa-turn--' + role);
    turn.dataset.role = role;
    turn.append(element('p', 'qa-turn-label', role === 'user' ? '你的提问' : '文献检索回答'));
    if (value) turn.append(element('p', 'qa-turn-text', value));
    thread.hidden = false;
    thread.append(turn);
    if (welcome) welcome.hidden = true;
    return turn;
  }

  function showAnswer(matches, intent, fromPrevious) {
    const answer = appendTurn('assistant');
    const summary = fromPrevious ?
      '延续上一条回答涉及的论文。' + summaries[intent] : summaries[intent];
    answer.append(element('p', 'qa-response-summary', summary));
    for (const topic of matches) answer.append(evidenceResult(topic, intent));
    const prompts = element('div', 'qa-followups');
    prompts.setAttribute('aria-label', '继续提问');
    for (const [type, question] of followUps) {
      if (type !== intent) prompts.append(promptButton(question));
    }
    answer.append(prompts);
    return answer;
  }

  function showScope() {
    const answer = appendTurn('assistant', '当前收录的论文中没有找到与这条提问直接相关的证据。可以试试下面的问题，或到科研页查找更多论文。');
    const alternatives = element('div', 'qa-followups');
    for (const button of Array.from(document.querySelectorAll('[data-qa-example], [data-qa-question]'))
      .filter(button => !thread.contains(button)).slice(0, 3)) {
      alternatives.append(promptButton(readPrompt(button)));
    }
    answer.append(alternatives);
    const research = element('p', 'qa-evidence-source');
    research.append(link('查看论文与著作', 'research.html#papers'));
    answer.append(research);
    return answer;
  }

  function setBusy(value) {
    busy = value;
    form.setAttribute('aria-busy', String(value));
    if (send) send.disabled = value;
  }

  async function ask(value) {
    if (busy) return;
    const question = value.trim();
    if (!question) {
      status.textContent = '请输入一个研究问题。';
      input.focus();
      return;
    }
    const request = ++revision;
    input.value = '';
    const userTurn = appendTurn('user', question);
    input.focus({preventScroll: true});
    setBusy(true);
    status.textContent = '正在检索论文…';
    try {
      const topics = await loadIndex();
      if (request !== revision) return;
      const intent = intents.find(([, pattern]) => pattern.test(question))?.[0] || 'all';
      const matches = rankTopics(topics, question);
      const priorMatch = !matches.length && previous.length > 0 && isFollowUp(question, intent);
      const chosen = priorMatch ? previous : matches;
      const answer = chosen.length ? showAnswer(chosen, intent, priorMatch) : showScope();
      previous = chosen;
      status.textContent = '';
      answer.scrollIntoView({block: 'nearest'});
    } catch {
      if (request !== revision) return;
      userTurn.remove();
      if (!thread.children.length) {
        thread.hidden = true;
        if (welcome) welcome.hidden = false;
      }
      input.value = question;
      status.textContent = '暂时无法加载论文证据，请稍后重试。';
    } finally {
      if (request === revision) setBusy(false);
    }
  }

  function readPrompt(button) {
    return button.dataset.qaExample || button.dataset.qaQuestion || button.textContent;
  }

  form.addEventListener('submit', event => {
    event.preventDefault();
    ask(input.value);
  });
  document.addEventListener('click', event => {
    const prompt = event.target.closest('[data-qa-example], [data-qa-question]');
    if (prompt && !prompt.disabled) ask(readPrompt(prompt));
  });
  reset?.addEventListener('click', () => {
    revision += 1;
    setBusy(false);
    previous = [];
    thread.replaceChildren();
    thread.hidden = true;
    if (welcome) welcome.hidden = false;
    input.value = '';
    status.textContent = '';
    input.focus();
  });
})();
