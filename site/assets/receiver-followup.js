// Each anonymous row contains one person's three measures for each period.
// Columns 2 and 5 count distinct resources opened in weeks 1–4 and 5–8.
window.createReceiverFollowup = function createReceiverFollowup(root, onRecord) {
  'use strict';
  const find = key => root.querySelector('[data-followup="' + key + '"]');
  const prediction = find('prediction');
  const reveal = find('reveal');
  const result = find('result');
  const format = number => number.toLocaleString('zh-CN');
  let data = null;
  let source = '';
  let record = '';

  function median(group, column) {
    if (!group.length) return null;
    const values = group.map(row => row[column]).sort((a, b) => a - b);
    const middle = Math.floor(values.length / 2);
    return values.length % 2 ? values[middle] : values[middle - 1] + (values[middle] - values[middle - 1]) / 2;
  }

  function groupRow(name, people) {
    const earlier = median(people, 2);
    const later = median(people, 5);
    const row = document.createElement('tr');
    const label = document.createElement('th');
    label.scope = 'row';
    label.textContent = name;
    row.append(label);
    for (const value of [people.length, earlier, later]) {
      const cell = document.createElement('td');
      cell.textContent = value === null ? '—' : format(value);
      row.append(cell);
    }
    find('rows').append(row);
    return later;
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
    const people = data.students;
    const rank = Math.ceil(people.length / 5);
    const counts = people.map(row => row[2]).sort((a, b) => b - a);
    const cutoff = counts[rank - 1];
    const higher = [], others = [];
    for (const row of people) {
      (row[2] >= cutoff ? higher : others).push(row);
    }
    let rule = '前四周按人从多到少排，第 ' + format(rank) + ' 位打开了 ' + format(cutoff) +
      ' 项资料。以这一位为前 20% 的门槛（人数向上取整），与门槛并列的人一同入组。后四周沿用原来的分组。';
    if (higher.length > rank) rule += '计入并列者后，第一组共有 ' + format(higher.length) + ' 人。';
    find('threshold').textContent = rule;
    find('rows').replaceChildren();
    const a = groupRow('达到门槛的人', higher);
    const b = groupRow('其余接收者', others);

    let finding;
    let meaning;
    if (people.length === 1) {
      finding = '名单中只有一位接收者。这个人后四周打开了 ' + format(a) + ' 项资料。';
      meaning = '可以描述这个人的变化。比较两个组还需要更多接收者。';
    } else if (!others.length) {
      finding = counts[0] === 0 ? '前四周每个人打开的资料数都是 0。' : '每个人都达到了同一个门槛。';
      finding += '这 ' + format(higher.length) + ' 人后四周的中位数为 ' + format(a) + ' 项。';
      meaning = '并列者都留在第一组，第二组为空。要比较前期接收量不同的两组人，可以换一批记录。';
    } else {
      const actual = a === b ? 'equal' : a > b ? 'higher' : 'lower';
      finding = '按前四周固定分组，达到门槛的 ' + format(higher.length) + ' 人后四周中位数为 ' +
        format(a) + ' 项，其余 ' + format(others.length) + ' 人为 ' + format(b) + ' 项。';
      if (people.every(row => row[5] === 0)) {
        meaning = '后四周每个人的打开记录都是 0。两组在这一时段持平。';
      } else if (actual === 'equal') {
        meaning = '两组后期的典型接收量相同。同一个中位数仍可能对应很不一样的个人经历。';
      } else {
        meaning = actual === 'higher' ? '前期接触资料较广的那组人，后期典型的接收量也更高。' :
          '前期接触资料较少的那组人，后期典型的接收量更高。';
      }
      if (prediction.value) {
        meaning += prediction.value === actual ? '这和你的判断一致。' : '可以据此调整你对两组相对位置的判断。';
      }
      if (Math.min(higher.length, others.length) === 1) {
        meaning += '其中一组仅有一人，该组的中位数就是这个人的记录。';
      }
      if (people.length < 5) meaning += '名单不足五人，每人的变化都可能明显改变比较结果。';
      meaning += '这组观察描述的是前后两个时段的关系。若要解释原因，可以再比较两组各自能接触到的资料和可用时间。';
    }
    find('finding').textContent = finding;
    find('meaning').textContent = meaning;
    const guess = prediction.value ? '我的预测是' + prediction.selectedOptions[0].textContent + '。' : '';
    record = source + guess + '前期分组门槛为 ' + format(cutoff) +
      ' 项不同资料，并列者一并入组。' + finding;
    setExpanded(true);
    if (onRecord) onRecord(record);
    find('status').textContent = '前后四周的比较已加入我的实验结论。';
  }

  function setData(next) {
    if (next === data && data) return;
    data = next;
    record = '';
    prediction.value = '';
    setExpanded(false);
    const people = next && next.students;
    const valid = Array.isArray(people) && people.every(row => Array.isArray(row) &&
      [2, 5].every(i => Number.isSafeInteger(row[i]) && row[i] >= 0));
    reveal.disabled = !valid || !people.length;
    prediction.disabled = reveal.disabled;
    if (!next) {
      source = '等待接收记录载入。';
    } else if (!valid) {
      source = '这份数据缺少可以按人配对的两个四周时段的资料数。';
    } else {
      const label = next.label || next.sourceLabel || next.course || '当前数据';
      const roster = next.denominator || next.population || '当前名单';
      source = label + '，' + roster + '，共 ' + format(people.length) + ' 人。';
      if (!people.length) source += '当前名单为空，请选择有接收者的记录。';
    }
    find('source').textContent = source;
  }

  prediction.addEventListener('change', () => {
    record = '';
    setExpanded(false);
  });
  reveal.addEventListener('click', toggleAnswer);
  setData(null);
  return {setData, getRecord: () => record};
};
