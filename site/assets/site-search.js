(() => {
  const search = document.querySelector('.site-search');
  const form = search.querySelector('form');
  const input = search.querySelector('input');
  const results = search.querySelector('.site-search-results');
  const status = results.querySelector('[role="status"]');
  const list = results.querySelector('ul');
  const more = results.querySelector('button');
  const pageSize = 12;
  const localPage = /^[a-z][a-z0-9-]*\.html(?:#[a-zA-Z0-9_:-]+)?$/;
  let load;
  let current;
  let matches = [];
  let rendered = 0;

  function normalize(value) {
    return value.normalize('NFKD').toLowerCase().replace(/[\p{P}\p{S}\p{M}\s]+/gu, '');
  }

  function loadIndex() {
    if (!load) {
      load = fetch('assets/site-search-index.json', {cache: 'no-cache'})
        .then(response => {
          if (!response.ok) throw new Error('Search index unavailable');
          return response.json();
        })
        .then(rows => rows.filter(row => localPage.test(row.url)).map(row => ({
          ...row,
          titleKey: normalize(row.title),
          labelKey: normalize(row.label),
          textKey: normalize([row.title, row.label, row.date, row.summary, row.keywords].join(' ')),
        })))
        .catch(error => {
          load = undefined;
          throw error;
        });
    }
    return load;
  }

  function rank(rows, query, terms) {
    const phrase = normalize(query);
    return rows.filter(row => terms.every(term => row.textKey.includes(term)))
      .map((row, order) => ({
        row,
        order,
        score: 100 * (row.titleKey === phrase) + 20 * row.titleKey.startsWith(phrase) +
          12 * row.titleKey.includes(phrase) + 7 * (row.labelKey === phrase) +
          3 * terms.filter(term => row.titleKey.includes(term)).length +
          Number(row.textKey.includes(phrase)),
      }))
      .sort((a, b) => b.score - a.score || a.order - b.order)
      .map(match => match.row);
  }

  function resultItem(row) {
    const item = document.createElement('li');
    const meta = document.createElement('p');
    const link = document.createElement('a');
    meta.className = 'site-search-meta';
    meta.textContent = [row.label, row.date].filter(Boolean).join(' · ');
    link.href = row.url;
    link.target = '_blank';
    link.rel = 'noopener';
    link.textContent = row.title;
    item.append(meta, link);
    if (row.summary) {
      const description = document.createElement('p');
      description.textContent = row.summary.length > 145 ? row.summary.slice(0, 145) + '…' : row.summary;
      item.append(description);
    }
    return item;
  }

  function showMore(focusFirst = false) {
    const end = Math.min(rendered + pageSize, matches.length);
    const start = rendered;
    for (; rendered < end; rendered += 1) {
      list.append(resultItem(matches[rendered]));
    }
    more.hidden = rendered === matches.length;
    if (focusFirst && start < rendered) list.children[start].querySelector('a').focus();
    status.textContent = matches.length ?
      `找到 ${matches.length} 项结果，已显示 ${rendered} 项。` :
      '未找到相关结果，请换一个关键词试试。';
  }

  async function runSearch() {
    const query = input.value.trim();
    const terms = query.split(/\s+/).map(normalize).filter(Boolean);
    const request = {};
    current = request;
    list.replaceChildren();
    more.hidden = true;
    results.hidden = !query;
    if (!query) return;
    if (!terms.length) {
      status.textContent = '请输入文字或数字关键词。';
      return;
    }
    status.textContent = '正在搜索…';
    try {
      const rows = await loadIndex();
      if (current !== request) return;
      matches = rank(rows, query, terms);
      rendered = 0;
      showMore();
    } catch {
      if (current === request) status.textContent = '暂时无法加载搜索，请稍后重试。';
    }
  }

  form.addEventListener('submit', event => {
    event.preventDefault();
    runSearch();
  });
  input.addEventListener('focus', () => { loadIndex().catch(() => {}); }, {once: true});
  input.addEventListener('input', () => { if (!input.value.trim()) runSearch(); });
  more.addEventListener('click', () => showMore(true));
  search.hidden = false;
})();
