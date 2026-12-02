(() => {
  const section = document.getElementById('citation-history');
  const profileDate = document.getElementById('profile-citation-date');
  if (!section && !profileDate) return;

  const safeInt = n => Number.isSafeInteger(n) && n >= 0;
  const dateFormat = new Intl.DateTimeFormat('zh-CN', {
    year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC'
  });
  const numberFormat = new Intl.NumberFormat('en-US');
  const validDate = value => typeof value === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value));

  function show(snapshot) {
    const { profile, checked, total, hIndex, since, recent, annual, archived = {} } = snapshot;
    const previousDate = (profileDate || section.querySelector('time[data-scholar-date]')).dateTime;
    if (profile !== 'AXHR1g8AAAAJ' || !validDate(checked) || checked < previousDate ||
        ![total, hIndex, since, recent].every(safeInt) || hIndex < 1 || hIndex > total ||
        since < 1900 || since > Number(checked.slice(0, 4)) || recent > total ||
        !Array.isArray(annual) || annual.length === 0 ||
        !annual.every((v, i) => Array.isArray(v) && v.length === 2 && v.every(safeInt) &&
          v[0] >= 1900 && v[0] <= Number(checked.slice(0, 4)) && v[1] <= total &&
          (!i || v[0] === annual[i-1][0] + 1))) return;

    const checkedText = dateFormat.format(new Date(checked + 'T00:00:00Z'));
    if (profileDate) {
      profileDate.dateTime = checked;
      profileDate.textContent = checkedText;
      document.getElementById('profile-citation-total').textContent = numberFormat.format(total);
    }
    if (!section) return;
    const maximum = Math.max(1, ...annual.map(v => v[1]));
    const bars = document.createDocumentFragment();
    for (const [year, count] of annual) {
      const li = document.createElement('li');
      const track = document.createElement('span');
      const bar = document.createElement('span');
      const value = document.createElement('span');
      const label = document.createElement('time');
      let description = year + '年，' + count + '次';
      if (validDate(archived[year])) description += '，核对日期 ' + archived[year];
      li.setAttribute('aria-label', description);
      li.title = description;
      track.className = 'citation-bar-track';
      bar.className = 'citation-bar';
      bar.style.setProperty('--citation-height', (count * 100 / maximum).toFixed(2) + '%');
      value.className = 'citation-count';
      value.textContent = numberFormat.format(count);
      label.dateTime = label.textContent = String(year);
      bar.append(value);
      track.append(bar);
      li.append(track, label);
      bars.append(li);
    }
    const metric = name => section.querySelector('[data-metric="' + name + '"]');
    metric('total').textContent = numberFormat.format(total);
    metric('h-index').textContent = hIndex;
    metric('since').textContent = since + ' 年以来被引';
    metric('recent').textContent = numberFormat.format(recent);
    section.querySelector('.citation-bars').replaceChildren(bars);
    const note = section.querySelector('.citation-history-note');
    const date = document.createElement('time');
    date.dataset.scholarDate = '';
    date.dateTime = checked;
    date.textContent = checkedText;
    note.replaceChildren('数据来自 Google Scholar，汇总指标核对日期为 ', date, '。');
    const latestYear = annual.at(-1)[0];
    const chartDate = archived[latestYear];
    if (validDate(chartDate) && annual.every(([year]) => archived[year] === chartDate)) {
      note.append('年度柱图核对日期为 ' + dateFormat.format(new Date(chartDate + 'T00:00:00Z')) + '。');
      return;
    }
    if (latestYear === Number(checked.slice(0, 4)) && !validDate(chartDate)) {
      note.append(latestYear + ' 年数据统计至汇总指标核对日。');
    }
    if (annual.some(([year]) => validDate(archived[year]))) {
      note.append('沿用历史记录的柱标有各自的核对日期。');
    }
  }

  fetch('/api/scholar-metrics', { credentials: 'omit', headers: { Accept: 'application/json' } })
    .then(r => r.ok && r.headers.get('content-type')?.includes('application/json') ? r.json() : null)
    .then(snapshot => { if (snapshot) show(snapshot); })
    .catch(() => {}); // Static HTML always includes the last published, dated snapshot.
})();
