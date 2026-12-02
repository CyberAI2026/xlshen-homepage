'use strict';

// Each row contains the same three metrics for weeks 1–4, 5–8, and 1–8.
window.createReceiverFollowup = function createReceiverFollowup(root, onRecord = () => {}) {
  const find = key => root.querySelector('[data-followup="' + key + '"]');
  const prediction = find('prediction');
  const reveal = find('reveal');
  const result = find('result');
  const format = number => number.toLocaleString('zh-CN');
  const saved = new Map();
  let scope = null;
  let record = '';
  let evidence = '';

  function median(group, column) {
    if (!group.length) return null;
    const values = group.map(row => row[column]).sort((a, b) => a - b);
    const middle = Math.floor(values.length / 2);
    return values.length % 2 ? values[middle] : values[middle - 1] + (values[middle] - values[middle - 1]) / 2;
  }

  function groupRow(name, people, baseline, comparison) {
    const referenceMedian = median(people, comparison);
    const row = document.createElement('tr');
    const label = document.createElement('th');
    label.scope = 'row';
    label.textContent = name;
    row.append(label);
    for (const value of [people.length, median(people, baseline), referenceMedian]) {
      const cell = document.createElement('td');
      cell.textContent = value === null ? '—' : format(value);
      row.append(cell);
    }
    find('rows').append(row);
    return referenceMedian;
  }

  function setExpanded(expanded) {
    result.hidden = !expanded;
    reveal.setAttribute('aria-expanded', String(expanded));
    reveal.textContent = expanded ? '收起答案' : '查看答案';
    if (!expanded) find('status').textContent = '';
  }

  function toggleAnswer() {
    if (reveal.disabled) return;
    if (record) {
      setExpanded(result.hidden);
      return;
    }
    const {people, metric, baseline, comparison, from, to, data, key, roster} = scope;
    const rank = Math.ceil(people.length / 5);
    const counts = people.map(row => row[baseline]).sort((a, b) => b - a);
    const cutoff = counts[rank - 1];
    const higher = [], others = [];
    for (const row of people) {
      (row[baseline] >= cutoff ? higher : others).push(row);
    }
    const threshold = from + '按' + metric.label + '从高到低排，第 ' + format(rank) + ' 位的记录为 ' +
      format(cutoff) + ' ' + metric.unit + '。以这一位为前 20% 的门槛（人数向上取整），与门槛并列者一并入组。';
    find('threshold').textContent = threshold + to + '沿用同一分组。' +
      (higher.length > rank ? '计入并列者后，第一组共有 ' + format(higher.length) + ' 人。' : '');
    find('rows').replaceChildren();
    const a = groupRow('排名靠前的一组', higher, baseline, comparison);
    const b = groupRow('其余接收者', others, baseline, comparison);
    const valueWithUnit = value => format(value) + ' ' + metric.unit;

    let finding;
    let meaning;
    if (people.length === 1) {
      finding = '名单中只有一位接收者。此人的' + to + metric.label + '为 ' + valueWithUnit(a) + '。';
      meaning = '可以描述这个人的变化。比较两个组还需要更多接收者。';
    } else if (!others.length) {
      finding = from + '每个人的' + metric.label + (counts[0] === 0 ? '都是 0。' : '都一样。');
      finding += '这 ' + format(higher.length) + ' 人在' + to + '的中位数为 ' + valueWithUnit(a) + '。';
      meaning = '并列者都留在第一组，第二组为空。可以换一个时段或指标再比较。';
    } else {
      const actual = a === b ? 'equal' : a > b ? 'higher' : 'lower';
      finding = '沿用' + from + '的分组。' + to + '的' + metric.label + '中位数，前列组 ' +
        format(higher.length) + ' 人为 ' + valueWithUnit(a) + '，其余 ' + format(others.length) +
        ' 人为 ' + valueWithUnit(b) + '。';
      if (people.every(row => row[comparison] === 0)) {
        meaning = to + '每个人的' + metric.label + '都是 0，两组持平。';
      } else if (actual === 'equal') {
        meaning = '两组的中位数相同，组内个人的记录仍可能有差异。';
      } else {
        const group = actual === 'higher' ? '排名靠前的一组' : '其余接收者';
        meaning = group + '在' + to + '的' + metric.label + '中位数更高。';
      }
      if (prediction.value) {
        meaning += prediction.value === actual ? '这和你的判断一致。' : '可以据此调整你对两组相对位置的判断。';
      }
      if (Math.min(higher.length, others.length) === 1) {
        meaning += '其中一组仅有一人，该组的中位数就是这个人的记录。';
      }
      if (people.length < 5) meaning += '样本不足五人，每人的变化都可能明显改变比较结果。';
      meaning += '若要探究差距为何持续或变化，可以再比较两组能接触到的资料和可用时间。';
    }
    find('finding').textContent = finding;
    find('meaning').textContent = meaning;
    const outcome = '在' + to + '的' + metric.label + '中位数';
    const guesses = {
      higher: '我预计，' + from + '排名靠前的一组' + outcome + '更高。',
      equal: '我预计，两组' + outcome + '相同。',
      lower: '我预计，其余接收者' + outcome + '更高。'
    };
    const heading = [data.label, '按' + from + '的' + metric.label + '分组', '对照' + to,
      roster + '（' + format(people.length) + ' 人）'].join(' · ');
    const measured = b === null ? finding : to + '的' + metric.label + '中位数，前列组为 ' +
      valueWithUnit(a) + '（' + format(higher.length) + ' 人），其余接收者为 ' + valueWithUnit(b) +
      '（' + format(others.length) + ' 人）。';
    record = [heading, guesses[prediction.value], '实测中，' + measured].filter(Boolean).join('\n');
    evidence = '时段追踪。' + heading + '。' + measured;
    if (!saved.has(data)) saved.set(data, new Map());
    saved.get(data).set(key, record);
    setExpanded(true);
    onRecord();
    find('status').textContent = '两个时段的比较已加入我的实验结论。';
  }

  function update(selection) {
    const {data,w,m,active,people,metric,windowLabel,windows} = selection;
    if (scope && scope.data === data && scope.w === w && scope.m === m && scope.active === active) return;
    const first = w === 1 ? 1 : 0;
    const second = 1 - first;
    const baseline = first * 3 + m;
    const comparison = second * 3 + m;
    const from = windows[first], to = windows[second];
    const roster = active ? windowLabel + '有记录者' : data.denominator;
    const source = data.label + ' · ' + roster + ' · ' + format(people.length) + ' 人。';
    scope = {data,w,m,active,people,metric,baseline,comparison,from,to,roster,key: [w,m,active].join('-')};
    record = '';
    evidence = '';
    prediction.value = '';
    setExpanded(false);

    root.querySelector('#followup-title').textContent = from + metric.leader + '的那组人，' + to + metric.comparison + '？';
    const split = w === 2 ? '练习二选了' + windowLabel + '，这里分成两个四周时段来比较。' : '';
    find('intro').textContent = split + '按每位接收者在' + from + '的' + metric.label +
      '排名。把排名靠前的人分成一组，再到' + to + '用同一个指标比较这两组人。';
    find('question').textContent = '你预计' + to + '哪一组的' + metric.label +
      '中位数更高？（中位数是排序后居中的值，有两个居中值时取平均。）';
    prediction.options[1].textContent = from + '排名靠前的一组更高';
    find('caption').textContent = '同一批接收者在两个时段的' + metric.label + '中位数';
    find('group-label').textContent = '按' + from + '分组';
    find('baseline-label').textContent = from + '（' + metric.unit + '）';
    find('comparison-label').textContent = to + '（' + metric.unit + '）';

    const valid = people.every(row => [baseline, comparison].every(i =>
      Number.isSafeInteger(row[i]) && row[i] >= 0));
    reveal.disabled = !valid || !people.length;
    prediction.disabled = reveal.disabled;
    const availability = !valid ? '这份数据缺少可以按人配对的两个时段的' + metric.label + '。' :
      !people.length ? '当前名单为空，请选择有接收者的记录。' : '';
    find('source').textContent = source + availability;
  }

  prediction.addEventListener('change', () => {
    record = '';
    evidence = '';
    setExpanded(false);
    onRecord();
  });
  reveal.addEventListener('click', toggleAnswer);
  return {update, getEvidence: () => evidence,
    getNotes: () => [...saved.values()].flatMap(notes => [...notes.values()])};
};
