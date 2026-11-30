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
    all: '以下证据来自与问题相关的已核验论文。',
    definition: '以下是论文对相关概念的界定。',
    theory: '以下是已有研究可供参考的理论视角。',
    method: '以下是论文使用的方法和研究范围。',
    findings: '以下区分论文发现与结论的适用范围。',
    implications: '以下启示来自对相关研究的综合，适用性仍需检验。',
    limits: '以下是解读这项研究时需要留意的适用范围。',
    next: '以下研究设想供选题参考，尚待检验。',
    source: '可通过以下论文出处核对原文。',
  };
  const fields = {
    definition: '问题界定',
    theory: '理论视角',
    method: '研究怎么做',
    findings: '论文发现',
    implications: '对这个问题的启示',
    limits: '适用范围',
    next: '后续研究设想',
  };
  const intents = [
    ['next', /下一步|后续|进一步|怎么延伸|如何延伸|继续研究|还可以怎么研究|还能怎么研究|研究设想|选题|怎么设计|如何设计|复现|future research|research ideas|next steps/i],
    ['limits', /局限|限制|边界|适用范围|能否推广|能推广|外推|limitations?|generaliz/i],
    ['theory', /理论|研究框架|理论机制|theor(?:y|ies|etical)|framework/i],
    ['method', /怎么做|如何做|怎么研究|如何研究|研究方法|用什么方法|样本|实验设计|数据从哪|方法是什么|method|sample|research design/i],
    ['implications', /启示|借鉴|实践意义|建议怎么|implications?|takeaways?/i],
    ['source', /出处|原文|哪个页|哪[一几]页|页码|谁写的|哪年|DOI|引用|作者是谁|source|citation|page number/i],
    ['definition', /定义|界定|概念是什么|definition|define/i],
    ['findings', /怎么解释|发现了什么|有什么发现|发现是什么|结论是什么|研究结论|结果是什么|findings|conclusions?/i],
  ];
  const sections = {
    all: ['definition', 'theory', 'method', 'findings', 'implications', 'limits'],
    definition: ['definition'],
    theory: ['theory', 'definition', 'limits'],
    method: ['method', 'limits'],
    findings: ['findings', 'limits'],
    implications: ['implications', 'findings', 'limits'],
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
  const broadConcepts = new Set(['ai']);
  const minimumConcepts = [
    {id: 'ai', label: '人工智能', aliases: ['人工智能', 'AI', '生成式 AI', '大模型', '智能体', '机器学习', '人工智慧', 'ChatGPT', 'artificial intelligence', 'generative AI', 'LLM', 'machine learning']},
    {id: 'cognitive-offloading', label: '认知卸载', aliases: ['认知外包', '认知卸载', '认知卸负', '认知外卸', 'cognitive offloading', 'cognitive outsourcing']},
    {id: 'independent-thinking', label: '独立思考与学习', aliases: ['越笨', '变笨', '越来越笨', '更笨', '不动脑', '懒得动脑', '不会思考', '懒得思考', '独立思考', '批判性思维', '思考能力', '认知能力', '过度依赖', '损害学习', '妨碍学习', '学不会', 'critical thinking', 'independent thinking', 'make us dumber', 'make people dumber', 'makes us dumber', 'harm learning', 'overreliance']},
    {id: 'cyberspace-governance', label: '网络空间治理', aliases: ['网络空间治理', '网络治理', '网络内容治理', '网络生态治理', '网络空间监管', '互联网治理', '互联网监管', '网上治理', '赛博空间治理', 'cyberspace governance', 'internet governance', 'online governance', 'governance of cyberspace'], related: ['platform-governance', 'misinformation', 'online-harms', 'data-governance', 'privacy', 'reporting']},
    {id: 'platform-governance', label: '平台治理', aliases: ['平台治理', '平台监管', '社交平台治理', '内容审核', '平台规制', 'platform governance', 'content moderation', 'online platform regulation'], related: ['cyberspace-governance', 'misinformation', 'online-harms', 'reporting', 'privacy']},
    {id: 'misinformation', label: '虚假信息与谣言', aliases: ['虚假信息', '错误信息', '不实信息', '假新闻', '谣言', '辟谣', '造谣', '虚假新闻', 'misinformation', 'disinformation', 'fake news', 'rumor', 'rumour']},
    {id: 'online-harms', label: '网络伤害', aliases: ['网络暴力', '网暴', '网络霸凌', '网络欺凌', '人肉搜索', '网络骚扰', '网络攻击性行为', '网络失范', '网络伤害', 'doxing', 'cyberbullying', 'online harassment', 'online harms']},
    {id: 'data-governance', label: '数据治理', aliases: ['数据治理', '数据安全', '数据要素', '数据监管', '数据合规', 'data governance', 'data security', 'data regulation']},
    {id: 'reporting', label: '举报和用户参与', aliases: ['举报', '用户参与治理', '参与网络治理', '参与平台治理', '旁观者', '用户参与', '用户自治', 'bystander', 'user participation', 'reporting']},
  ];
  const evidenceIndex = jsonIndex('assets/research-qa-evidence.json', data =>
    data.version === 1 && Array.isArray(data.topics) && data.topics.length);
  const paperIndex = jsonIndex('assets/research-qa-catalog.json', data =>
    data.version === 1 && Array.isArray(data.papers) && Array.isArray(data.concepts));
  let prepared;
  let previous;
  let revision = 0;
  let busy = false;
  let history = [];
  let generation;

  function element(tag, className, value) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (value) node.textContent = value;
    return node;
  }

  function normalize(value) {
    return value.normalize('NFKC').toLowerCase().replace(/[\p{P}\p{S}\s]+/gu, '');
  }

  function strings(value) {
    return Array.isArray(value) ? value : typeof value === 'string' ? [value] : [];
  }

  function termList(values) {
    return [...new Set(values.filter(value => typeof value === 'string' && value.trim())
      .map(value => value.normalize('NFKC').toLowerCase()))]
      .map(raw => ({raw, key: normalize(raw), latin: /^[a-z0-9][a-z0-9\s-]*$/i.test(raw)}))
      .filter(term => term.key.length >= 2);
  }

  function searchable(text) {
    const key = normalize(text);
    const words = ' ' + text.normalize('NFKC').toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ').trim() + ' ';
    return {key, words};
  }

  function matchingTerms({key, words}, terms) {
    return terms.filter(term => term.latin ?
      words.includes(' ' + term.raw.replace(/[^a-z0-9]+/g, ' ').trim() + ' ') :
      key.includes(term.key));
  }

  function jsonIndex(url, valid) {
    let pending;
    return () => {
      if (pending) return pending;
      const options = {cache: 'no-cache'};
      if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
        options.signal = AbortSignal.timeout(12000);
      }
      pending = fetch(url, options).then(response => {
        if (!response.ok) throw new Error('Index unavailable');
        return response.json();
      }).then(data => {
        if (!valid(data)) throw new Error('Index invalid');
        return data;
      }).catch(error => {
        pending = undefined;
        throw error;
      });
      return pending;
    };
  }

  function getConcepts(concepts) {
    const merged = new Map(minimumConcepts.map(concept => [concept.id, concept]));
    for (const concept of concepts) {
      const fallback = merged.get(concept.id);
      merged.set(concept.id, {
        ...fallback, ...concept,
        aliases: [...strings(fallback?.aliases), ...strings(concept.aliases)],
        related: [...strings(fallback?.related), ...strings(concept.related)],
      });
    }
    return [...merged.values()].map(concept => ({
      ...concept, terms: termList([concept.label, ...strings(concept.aliases)]),
    }));
  }

  function detectConcepts(text, concepts) {
    const value = searchable(text);
    return new Map(concepts.map(concept => [concept.id, matchingTerms(value, concept.terms)])
      .filter(([, matches]) => matches.length)
      .map(([id, matches]) => [id, Math.min(12, Math.max(...matches.map(term => term.key.length)))]));
  }

  function prepareIndexes(evidence, catalog) {
    if (prepared && prepared.evidence === evidence && prepared.catalog === catalog) return prepared;
    const concepts = getConcepts(catalog?.concepts || []);
    const broadTerms = new Set(concepts.filter(concept => broadConcepts.has(concept.id))
      .flatMap(concept => concept.terms.map(term => term.key)));
    const prepare = row => {
      const aliases = [row.title, row.doi, ...strings(row.keywords), ...strings(row.phrases)];
      const inferred = [...detectConcepts(aliases.filter(Boolean).join(' '), concepts).keys()];
      return {...row, terms: termList(aliases).filter(term => !broadTerms.has(term.key)),
        concepts: new Set([...strings(row.concepts), ...inferred]),
        titleSearch: searchable(row.title)};
    };
    prepared = {evidence, catalog, concepts, topics: (evidence?.topics || []).map(prepare),
      syntheses: (evidence?.syntheses || []).map(prepare), papers: (catalog?.papers || []).map(prepare)};
    return prepared;
  }

  function profile(question, concepts) {
    const direct = detectConcepts(question, concepts);
    const search = searchable(question);
    const linked = new Set(concepts.filter(concept => direct.has(concept.id))
      .flatMap(concept => strings(concept.related)).filter(id => !direct.has(id)));
    const terms = concepts.filter(concept => direct.has(concept.id))
      .flatMap(concept => matchingTerms(search, concept.terms));
    const broadTerms = new Set(concepts.filter(concept => broadConcepts.has(concept.id))
      .flatMap(concept => concept.terms.map(term => term.key)));
    return {question, direct, linked, search, terms,
      specificTerms: terms.filter(term => !broadTerms.has(term.key))};
  }

  function lexicalScore(terms, question) {
    const lengths = matchingTerms(question, terms).map(term => term.key.length).sort((a, b) => b - a);
    return lengths.length ? lengths[0] * 5 + lengths.slice(1, 4).reduce((sum, length) => sum + length, 0) : 0;
  }

  function rankRows(rows, query) {
    return rows.map(row => {
      const terms = lexicalScore(row.terms, query.search);
      const {key: title} = row.titleSearch;
      const exact = title.length >= 5 && query.search.key.includes(title);
      const direct = [...row.concepts].filter(id => query.direct.has(id) && !broadConcepts.has(id));
      const linked = [...row.concepts].filter(id => query.linked.has(id)).length;
      const titleHits = matchingTerms(row.titleSearch, query.specificTerms);
      const titleScore = titleHits.length ? Math.min(14, Math.max(...titleHits.map(term => term.key.length)) * 2) : 0;
      const score = terms + titleScore + (exact ? 20 : 0) +
        direct.reduce((sum, id) => sum + Math.min(5, query.direct.get(id)), 0) +
        Math.min(3, linked);
      return {row, score, direct: Boolean(terms || titleScore || exact || direct.length)};
    }).filter(row => row.score > 0).sort((a, b) => b.score - a.score);
  }

  function matchingSynthesis(rows, query) {
    const ranked = rows.map(row => {
      const needs = row.matchConcepts || [];
      const score = lexicalScore(row.terms, query.search);
      const ready = needs.length ? needs.every(group =>
        strings(group).some(id => query.direct.has(id))) : score > 0;
      return {row, ready, score: score + needs.length};
    }).filter(item => item.ready).sort((a, b) => b.score - a.score);
    if (ranked.length) return ranked[0].row;
    const subject = query.search.key.replace(/^(?:请问|请介绍|什么是|怎样理解|如何理解)/, '')
      .replace(/(?:是什么|有哪些|怎么理解)$/, '');
    return rows.find(row => query.direct.size > 0 && query.terms.some(term => term.key === subject) &&
      [...query.direct.keys()].every(id => strings(row.generalConcepts).includes(id)));
  }

  function pickTopics(index, query) {
    const compares = /比较|对比|区别|异同|分别|compare|difference/i.test(query.question);
    const exactPaper = !compares && index.papers.find(row =>
      row.titleSearch.key.length >= 9 && query.search.key.includes(row.titleSearch.key));
    if (exactPaper) {
      const key = paperKey(exactPaper);
      return index.topics.filter(topic => paperKey(topic.source) === key);
    }
    const synthesis = matchingSynthesis(index.syntheses, query);
    if (synthesis) return [synthesis];
    const ranked = rankRows(index.topics, query).filter(item => item.direct);
    const cutoff = (ranked[0]?.score || 0) * (compares ? 0.55 : 0.83);
    return ranked.filter(item => item.score >= cutoff).slice(0, 2).map(item => item.row);
  }

  function isFollowUp(question, intent) {
    const refersBack = /这[个项篇条种些]|该研究|该论文|刚才|上[一个]|它的|文中|上述|those findings|that study|this stud|the paper|the authors/i;
    const briefContinuation = /^(?:那么?|还有|以及|再|具体)?(?:理论|方法|启示|样本|结论|结果|局限|边界|来源|出处|页码|下一步|后续|怎么做|怎么设计|如何做|怎么研究|如何研究|还可以|还能|怎么延伸|如何延伸|what about|and |next steps)/i;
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

  function doiOf(source) {
    return (source.doi || '').replace(/^https?:\/\/doi\.org\//i, '');
  }

  function citation(source, number) {
    const block = element('div', 'qa-evidence-source');
    const name = element('p');
    const doi = doiOf(source);
    const doiUrl = doi ? 'https://doi.org/' + doi : '';
    const mainUrl = [source.url, doiUrl, source.articleUrl].find(safeLink);
    name.append(link(number ? '【' + number + '】' + source.title : source.title, mainUrl));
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
    if ((intent === 'all' || intent === 'next') && topic.next) {
      result.append(evidenceField('next', topic.next));
    }
    const sources = element('div', 'qa-evidence-source');
    const papers = topic.sources || [topic.source];
    sources.append(element('p', 'qa-evidence-label', topic.scope === 'external' ? '外部研究出处' : '论文出处'));
    papers.forEach((paper, index) => sources.append(citation(paper, papers.length > 1 ? index + 1 : 0)));
    result.append(sources);
    return result;
  }

  function paperKey(paper) {
    return doiOf(paper).toLowerCase() || normalize(paper.title);
  }

  function pickReadings(papers, query, topics) {
    const cited = new Set(topics.flatMap(topic => topic.sources || [topic.source]).map(paperKey));
    const ranked = rankRows(papers, query).filter(({row, direct}) => direct && !cited.has(paperKey(row)));
    const cutoff = ranked.length ? Math.max(1, ranked[0].score * 0.35) : 0;
    return ranked.filter(({score}) => score >= cutoff).slice(0, 5).map(({row}) => row);
  }

  function readingList(readings) {
    const section = element('section', 'qa-evidence-result');
    section.append(element('h3', 'qa-evidence-heading', '相关论文'));
    section.append(element('p', '', '这些条目按研究主题检索，供进一步阅读。'));
    const list = element('ul');
    for (const paper of readings) {
      const row = element('li', 'qa-evidence-source');
      const doi = doiOf(paper);
      const url = [paper.articleUrl, paper.url, doi ? 'https://doi.org/' + doi : ''].find(safeLink);
      row.append(link(paper.title, url));
      const access = paper.availability === 'full-text' ? '已获取全文' : '题录';
      row.append(element('p', '', [paper.year && String(paper.year), paper.venue, access].filter(Boolean).join(' · ')));
      list.append(row);
    }
    section.append(list);
    return section;
  }

  function conceptLine(query, concepts) {
    return concepts.filter(concept => query.direct.has(concept.id))
      .map(concept => concept.label).filter(Boolean).slice(0, 5).join('、');
  }

  function promptButton(question) {
    const button = element('button', '', question);
    button.type = 'button';
    button.dataset.qaExample = question;
    return button;
  }

  function appendTurn(role, value, label) {
    const turn = element('article', 'qa-turn qa-turn--' + role);
    turn.dataset.role = role;
    turn.append(element('p', 'qa-turn-label', label || (role === 'user' ? '你的提问' : '文献检索回答')));
    if (value) turn.append(element('p', 'qa-turn-text', value));
    thread.hidden = false;
    thread.append(turn);
    if (welcome) welcome.hidden = true;
    return turn;
  }

  function showAnswer(matches, readings, intent, fromPrevious) {
    const external = matches.some(topic => topic.scope === 'external');
    const answer = appendTurn('assistant', '', external ? '一般学术回答' : undefined);
    const summary = external ? '以下回答参考外部研究。当前团队资料中未找到直接检验这个问题的研究。' :
      fromPrevious ? '延续上一条回答涉及的论文。' + summaries[intent] : summaries[intent];
    answer.append(element('p', 'qa-response-summary', summary));
    for (const topic of matches) answer.append(evidenceResult(topic, intent));
    if ((intent === 'all' || intent === 'source') && readings.length) answer.append(readingList(readings));
    const prompts = element('div', 'qa-followups');
    prompts.setAttribute('aria-label', '继续提问');
    for (const [type, question] of followUps) {
      if (type !== intent) prompts.append(promptButton(question));
    }
    answer.append(prompts);
    return answer;
  }

  function showScope(readings = [], concepts = '', evidenceAvailable = true) {
    let lead = '当前题录中没有找到与问题足够相关的研究。可以试试下面的问题，或到科研页查找更多论文。';
    if (concepts) lead = '这个问题涉及' + concepts + '。现有可查证内容还不足以回答这个具体问题。';
    if (readings.length) lead = '已找到相关论文。' + (evidenceAvailable ?
      '可直接用于回答这个问题的文献证据仍待补充。' : '论文证据暂时无法加载，请稍后重试。');
    const answer = appendTurn('assistant', lead);
    if (readings.length) answer.append(readingList(readings));
    const alternatives = element('div', 'qa-followups');
    for (const button of Array.from(document.querySelectorAll('[data-qa-example], [data-qa-question]'))
      .filter(button => !thread.contains(button)).slice(0, 3)) {
      alternatives.append(promptButton(readPrompt(button)));
    }
    answer.append(alternatives);
    const research = element('p', 'qa-evidence-source');
    research.append(link('查看论文著作', 'research.html#papers'));
    answer.append(research);
    return answer;
  }

  async function generatedAnswer(question, signal) {
    const response = await fetch('/api/research-qa', {
      method: 'POST',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: {'Content-Type': 'application/json', Accept: 'application/json'},
      body: JSON.stringify({question, history}),
      signal,
    });
    if (!response.ok || !response.headers.get('content-type')?.includes('application/json')) {
      return {unavailable: response.status};
    }
    const data = await response.json();
    if (!['general', 'paper-grounded'].includes(data.mode) ||
        typeof data.answer !== 'string' ||
        !Array.isArray(data.sections) || data.sections[0]?.kind !== 'general' ||
        !data.sections.every(section => typeof section.title === 'string' && typeof section.text === 'string') ||
        !Array.isArray(data.sources) || !data.sources.every(source => typeof source.title === 'string')) {
      throw Error('Invalid research answer');
    }
    return {data};
  }

  function showGenerated(data) {
    const block = appendTurn('assistant', '', 'AI 问答');
    const numbers = new Map(data.sources.map((source, i) => [source.id, i + 1]));
    const followUp = data.sections.find(section => section.kind === 'next');
    for (const section of data.sections.filter(section => section.kind !== 'next')) {
      const body = element('div', 'qa-evidence-field');
      body.append(element('h3', '', section.title));
      for (const paragraph of section.text.split(/\n+/)) {
        if (!paragraph.trim()) continue;
        const text = paragraph.replace(/\[(S[0-9]+)\]/g, (mark, id) =>
          numbers.has(id) ? '【' + numbers.get(id) + '】' : mark);
        body.append(element('p', '', text));
      }
      block.append(body);
    }
    if (data.sources.length) {
      const sources = element('div', 'qa-evidence-sources');
      sources.append(element('h3', '', '论文出处'));
      data.sources.forEach((source, index) => sources.append(citation(source, index + 1)));
      block.append(sources);
    }
    if (followUp) {
      const prompts = element('div', 'qa-followups');
      prompts.setAttribute('aria-label', '继续探讨');
      prompts.append(promptButton(followUp.text));
      block.append(prompts);
    }
    return block;
  }

  function remember(question, answer, sources = []) {
    const titles = sources.slice(0, 3).map(source => source.title).join('；');
    const context = titles ? '本轮引用的论文：' + titles.slice(0, 300) + '\n' : '';
    history = [...history, {role: 'user', content: question},
      {role: 'assistant', content: context + answer.slice(0, 750 - context.length)}].slice(-4);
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
    status.textContent = '正在回答…';
    let fallbackMessage = '';
    try {
      if (location.protocol === 'https:' && location.hostname === 'xlshen.cn') {
        generation = new AbortController();
        const controller = generation;
        const timeout = setTimeout(() => controller.abort(), 55000);
        try {
          const result = await generatedAnswer(question, controller.signal);
          if (request !== revision) return;
          if (result.data) {
            const answer = showGenerated(result.data);
            remember(question, result.data.answer, result.data.sources);
            previous = undefined;
            status.textContent = '';
            answer.scrollIntoView({block: 'nearest'});
            return;
          }
          if (result.unavailable === 429) fallbackMessage = '本次生成式问答额度已达上限，已切换到论文检索。';
          else fallbackMessage = '生成式问答暂不可用，已切换到论文检索。';
        } catch {
          if (request !== revision) return;
          fallbackMessage = '生成式问答暂不可用，已切换到论文检索。';
        } finally {
          clearTimeout(timeout);
          if (request === revision) generation = undefined;
        }
      }
      status.textContent = '正在检索论文…';
      const [evidence, catalog] = await Promise.allSettled([evidenceIndex(), paperIndex()]);
      if (request !== revision) return;
      if (evidence.status === 'rejected' && catalog.status === 'rejected') {
        throw Error('Research indexes unavailable');
      }
      const index = prepareIndexes(evidence.value, catalog.value);
      const intent = intents.find(([, pattern]) => pattern.test(question))?.[0] || 'all';
      const query = profile(question, index.concepts);
      const priorMatch = previous && !query.direct.size && isFollowUp(question, intent);
      const chosen = priorMatch ? previous.topics : pickTopics(index, query);
      const readings = priorMatch ? previous.readings : pickReadings(index.papers, query, chosen);
      const answer = chosen.length ? showAnswer(chosen, readings, intent, priorMatch) :
        showScope(readings, conceptLine(query, index.concepts), evidence.status === 'fulfilled');
      previous = chosen.length || readings.length ? {topics: chosen, readings} : undefined;
      remember(question, answer.textContent);
      status.textContent = fallbackMessage;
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
    generation?.abort();
    generation = undefined;
    history = [];
    setBusy(false);
    previous = undefined;
    thread.replaceChildren();
    thread.hidden = true;
    if (welcome) welcome.hidden = false;
    input.value = '';
    status.textContent = '';
    input.focus();
  });
})();
