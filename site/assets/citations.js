(() => {
  'use strict';

  const section = document.querySelector('[data-openalex-author]');
  if (!section) return;

  const authorId = section.dataset.openalexAuthor;
  const bars = section.querySelector('[data-citation-bars]');
  const updated = section.querySelector('[data-citation-updated]');

  function makeBar({year, cited_by_count: count}, maxCount) {
    const item = document.createElement('li');
    const track = document.createElement('span');
    const bar = document.createElement('span');
    const number = document.createElement('span');
    const date = document.createElement('time');

    track.className = 'citation-bar-track';
    bar.className = 'citation-bar';
    bar.style.setProperty('--citation-height', (count * 100 / maxCount).toFixed(2) + '%');
    number.className = 'citation-count';
    number.textContent = count;
    date.dateTime = year;
    date.textContent = year;
    bar.append(number);
    track.append(bar);
    item.append(track, date);
    return item;
  }

  async function refresh() {
    const response = await fetch('https://api.openalex.org/authors/' + authorId);
    if (!response.ok) return;
    const author = await response.json();
    const date = author.updated_date?.slice(0, 10);
    if (author.id !== 'https://openalex.org/' + authorId ||
        !Array.isArray(author.counts_by_year) ||
        !/^\d{4}-\d{2}-\d{2}$/.test(date) || date < updated.dateTime) return;

    const rows = author.counts_by_year.filter(row => row.year >= 2012);
    if (!rows.length) return;
    const endYear = Number(date.slice(0, 4));
    const years = new Set();
    for (const {year, cited_by_count: count} of rows) {
      if (!Number.isInteger(year) || year > endYear ||
          years.has(year) || !Number.isSafeInteger(count) || count < 0) return;
      years.add(year);
    }
    const maxCount = Math.max(1, ...rows.map(row => row.cited_by_count));
    rows.sort((a, b) => a.year - b.year);
    bars.replaceChildren(...rows.map(row => makeBar(row, maxCount)));
    updated.dateTime = date;
    updated.textContent = date;
  }

  refresh().catch(() => {
    // Keep the published snapshot if the source is unavailable.
  });
})();
