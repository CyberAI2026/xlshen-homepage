(() => {
  'use strict';
  const controls = document.querySelector('[data-archive-controls]');
  if (!controls) return;
  const labels = { all: '全部', teaching: '教学', research: '科研', service: '社会服务' };
  const filters = Array.from(controls.querySelectorAll('[data-filter]'));
  const input = controls.querySelector('input[type="search"]');
  const items = Array.from(document.querySelectorAll('.fact[data-category], .entries li[data-category]'));
  const groups = Array.from(document.querySelectorAll('.fact-group, [data-news-year]'));
  const years = controls.querySelector('[data-year-filter]');
  const yearLinks = Array.from(document.querySelectorAll('[data-jump-year]'));
  const output = controls.querySelector('.results-status');
  const empty = document.querySelector('.no-results');
  const clearTag = controls.querySelector('[data-clear-archive-tag]');
  const tagLinks = items.map(item => item.querySelector('[data-archive-tag]'));
  const availableTags = new Set(tagLinks.filter(Boolean).map(link => link.dataset.archiveTag));
  const isNews = output.hasAttribute('data-news-tag-status');
  const normalize = (text) => text.normalize('NFKC').toLocaleLowerCase().replace(/\s+/g, ' ').trim();
  const indexes = items.map(item => normalize(['沈校亮', labels[item.dataset.category], item.textContent].join(' ')));
  let category = 'all';
  let tag = '';

  function readLocation() {
    const params = new URLSearchParams(location.search);
    const requested = params.get('category');
    category = filters.some(button => button.dataset.filter === requested) ? requested : 'all';
    const requestedTag = params.get('tag');
    const tagAliases = {'榜单发布':'学术荣誉', '证书日期':'学术荣誉', '知识产权':'专利软著'};
    const canonical = tagAliases[requestedTag] || requestedTag;
    tag = availableTags.has(canonical) ? canonical : '';
    if (input) input.value = params.get('q') || '';
    if (years) {
      const year = params.get('year') || 'all';
      years.value = Array.from(years.options).some(option => option.value === year) ? year : 'all';
    }
  }

  function render(locationAction) {
    const query = input ? input.value.trim() : '';
    const terms = normalize(query).split(' ').filter(Boolean);
    const year = years ? years.value : 'all';
    const visibleYears = new Set();
    let visible = 0;
    items.forEach((item, i) => {
      item.hidden = (category !== 'all' && item.dataset.category !== category) ||
        (tag !== '' && tagLinks[i]?.dataset.archiveTag !== tag) ||
        (year !== 'all' && item.dataset.year !== year) ||
        !terms.every(term => indexes[i].includes(term));
      if (!item.hidden) { visible += 1; visibleYears.add(item.dataset.year); }
      const link = tagLinks[i];
      if (link?.dataset.archiveTag === tag) link.setAttribute('aria-current', 'true');
      else if (link) link.removeAttribute('aria-current');
    });
    groups.forEach(group => { group.hidden = !group.querySelector('li[data-category]:not([hidden])'); });
    yearLinks.forEach(link => { link.hidden = !visibleYears.has(link.dataset.jumpYear); });
    filters.forEach(button => button.setAttribute('aria-pressed', String(button.dataset.filter === category)));
    if (clearTag) clearTag.hidden = tag === '';
    const count = visible + (isNews ? ' 条动态' : ' 条记录');
    output.textContent = tag ? '「' + tag + '」 · ' + count : '显示 ' + count;
    output.hidden = isNews && category === 'all' && !tag && !query && year === 'all';
    if (empty) empty.hidden = visible !== 0;
    if (locationAction) {
      const url = new URL(location.href);
      if (category === 'all') url.searchParams.delete('category');
      else url.searchParams.set('category', category);
      if (year === 'all') url.searchParams.delete('year');
      else url.searchParams.set('year', year);
      if (query) url.searchParams.set('q', query);
      else url.searchParams.delete('q');
      if (tag) url.searchParams.set('tag', tag);
      else url.searchParams.delete('tag');
      url.hash = '';
      try {
        if (url.href !== location.href) history[locationAction](null, '', url);
      } catch (_) { /* Local files can restrict history. */ }
    }
  }

  filters.forEach(button => button.addEventListener('click', () => {
    const locationAction = tag ? 'pushState' : 'replaceState';
    category = button.dataset.filter;
    tag = '';
    render(locationAction);
  }));
  if (input) input.addEventListener('input', () => render('replaceState'));
  if (years) years.addEventListener('change', () => render('replaceState'));
  tagLinks.filter(Boolean).forEach(link => link.addEventListener('click', event => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    category = 'all';
    tag = link.dataset.archiveTag;
    if (years) years.value = 'all';
    if (input) input.value = '';
    render('pushState');
    controls.scrollIntoView({block: 'start'});
    (clearTag || controls.querySelector('[data-filter="all"]')).focus({preventScroll: true});
  }));
  clearTag?.addEventListener('click', () => {
    tag = '';
    render('pushState');
    controls.querySelector('[data-filter="all"]').focus();
  });
  const reset = document.querySelector('.reset-filters');
  if (reset) reset.addEventListener('click', () => {
    const locationAction = tag ? 'pushState' : 'replaceState';
    category = 'all';
    tag = '';
    if (years) years.value = 'all';
    if (input) input.value = '';
    render(locationAction);
    if (input) input.focus();
  });
  window.addEventListener('popstate', () => { readLocation(); render(false); });
  readLocation();
  controls.hidden = false;
  render(false);
})();
