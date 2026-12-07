'use strict';

// Each row contains the same three metrics for weeks 1–4, 5–8, and 1–8.
window.createReceiverFollowup = function createReceiverFollowup(root, onRecord = () => {}) {
  const find = key => root.querySelector('[data-followup="' + key + '"]');
  const prediction = find('prediction');
  const reveal = find('reveal');
  const result = find('result');
  const topGroup = '前 20% 组';
  const remainingGroup = '后约 80% 组';
  const format = number => number.toLocaleString('zh-CN');
  const saved = new Map();
  let scope = null;
  let record = '';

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
    // A stable sort leaves ties in the fixed, anonymized roster order.
    const ranked = [...people].sort((a, b) => b[baseline] - a[baseline]);
    const higher = ranked.slice(0, rank);
    const others = ranked.slice(rank);
    const cutoff = higher.at(-1)[baseline];
    const topTotal = higher.reduce((sum, row) => sum + row[baseline], 0);
    const baselineTotal = others.reduce((sum, row) => sum + row[baseline], topTotal);
    const share = baselineTotal ? '这 ' + format(higher.length) + ' 人的' + metric.label +
      '合计占' + from + '总量的 ' + (100 * topTotal / baselineTotal).toFixed(1) + '%。' : '';
    const tie = others[0]?.[baseline] === cutoff ? '分组边界有并列，按固定名单顺序确定归组。' : '';
    find('threshold').textContent = from + '排名第 ' + format(rank) + ' 位的' + metric.label + '为 ' +
      format(cutoff) + ' ' + metric.unit + '。' + tie + share;
    find('rows').replaceChildren();
    const a = groupRow(topGroup, higher, baseline, comparison);
    const b = groupRow(remainingGroup, others, baseline, comparison);
    const valueWithUnit = value => format(value) + ' ' + metric.unit;

    let finding;
    let meaning;
    if (people.length === 1) {
      finding = '名单中只有一位接收者。此人的' + to + metric.label + '为 ' + valueWithUnit(a) + '。';
      meaning = '可以描述这个人的变化。比较两个组还需要更多接收者。';
    } else {
      const actual = a === b ? 'equal' : a > b ? 'higher' : 'lower';
      finding = '沿用' + from + '的分组。' + to + '的' + metric.label + '中位数，' + topGroup +
        '为 ' + valueWithUnit(a) + '，' + remainingGroup + '为 ' + valueWithUnit(b) + '。';
      if (ranked[0][baseline] === ranked.at(-1)[baseline]) {
        meaning = from + '所有人的' + metric.label + '相同，只能按固定名单顺序分组。可以换一个指标再比较。';
      } else if (people.every(row => row[comparison] === 0)) {
        meaning = to + '每个人的' + metric.label + '都是 0，两组持平。';
      } else if (actual === 'equal') {
        meaning = '两组的中位数相同，组内个人的记录仍可能有差异。';
      } else {
        const group = actual === 'higher' ? topGroup : remainingGroup;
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
      higher: '我预计，' + topGroup + outcome + '更高。',
      equal: '我预计，两组' + outcome + '相同。',
      lower: '我预计，' + remainingGroup + outcome + '更高。'
    };
    const heading = [data.label, '按' + from + '的' + metric.label + '分组', '对照' + to,
      roster + '（' + format(people.length) + ' 人）'].join(' · ');
    record = [heading, guesses[prediction.value], '实测中，' + share + finding].filter(Boolean).join('\n');
    if (!saved.has(data)) saved.set(data, new Map());
    saved.get(data).set(key, record);
    setExpanded(true);
    onRecord();
    find('status').textContent = '两个时段的比较已加入我的实验结论。';
  }

  function update(selection) {
    const {data,m,active,metric,windows} = selection;
    if (scope && scope.data === data && scope.m === m && scope.active === active) return;
    const baseline = m;
    const comparison = 3 + m;
    const [from, to] = windows;
    const people = active ? data.students.filter(row => row[0] > 0) : data.students;
    const roster = active ? from + '有访问记录的接收者' : data.denominator;
    const source = data.label + ' · ' + roster + ' · ' + format(people.length) + ' 人。';
    scope = {data,m,active,people,metric,baseline,comparison,from,to,roster,key: [m,active].join('-')};
    record = '';
    prediction.value = '';
    setExpanded(false);

    root.querySelector('#followup-title').textContent = from + metric.label + '前 20% 的人，' + to +
      '的' + metric.label + '中位数也更高吗？';
    find('intro').textContent = '沿用练习二选择的指标，按' + from + '每人的' + metric.label +
      '从高到低排序。前 20% 分为一组（人数向上取整），其余约 80% 分为另一组。分组边界如遇并列，按数据中的固定名单顺序分组。' +
      to + '沿用同一分组，比较两组每人的' + metric.label + '中位数。';
    find('question').textContent = '你预计' + to + '哪一组的' + metric.label +
      '中位数更高？（中位数是排序后居中的值，有两个居中值时取平均。）';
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
    setExpanded(false);
    onRecord();
  });
  reveal.addEventListener('click', toggleAnswer);
  return {update,
    getNotes: () => [...saved.values()].flatMap(notes => [...notes.values()])};
};
