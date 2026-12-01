'use strict';
window.ReceiverFindings = (() => {
  const windows = ['第 1–4 周', '第 5–8 周', '第 1–8 周'];
  const choices = {
    clicks: '总点击次数更集中',
    resources: '不同资源数更集中',
    tie: '两项的份额相同'
  };
  const byDataset = new WeakMap();
  const attempts = [];
  const observations = new Set();
  let nextDataset = 0;
  let current = null;
  let selected = null;
  let getExtraNotes = () => [];
  let mounted = false;
  const el = id => document.getElementById(id);
  const fmt = n => n.toLocaleString('zh-CN');

  function compare(summaries) {
    const clicks = summaries[0], resources = summaries[2];
    if (!clicks.n) return {text:'该时段与人群中没有接收者，两项份额均无定义。'};
    if (!clicks.total || !resources.total) {
      const missing = !clicks.total && !resources.total ? '两项总量都为零' :
        (!clicks.total ? '总点击次数为零' : '不同资源数的总和为零');
      return {text:missing+'，无法用前 20% 份额判断哪项更集中。'};
    }
    const c = (100 * clicks.share).toFixed(1), r = (100 * resources.share).toFixed(1);
    const verdict = Number(c) > Number(r) ? 'clicks' : Number(c) < Number(r) ? 'resources' : 'tie';
    const statement = verdict === 'tie' ? '两项在这个精度下相同' : choices[verdict];
    return {verdict, text:'分别按两项指标排序，前 '+fmt(clicks.k)+' 人占总点击次数的 '+c+
      '%，占不同资源数合计的 '+r+'%。'+statement+'。两次排名靠前的可以是不同的人。'};
  }

  function contextFor(selection) {
    const {data,w,active,summaries} = selection;
    let entry = byDataset.get(data);
    if (!entry) {
      nextDataset++;
      const label = data.label.startsWith('导入') ? '数据 '+nextDataset+' · '+data.label : data.label;
      entry = {label, contexts:new Map()};
      byDataset.set(data,entry);
    }
    const key = w+'-'+active;
    if (!entry.contexts.has(key)) {
      entry.contexts.set(key,{
        scope:entry.label+' · '+windows[w]+' · '+(active ? '本时段有记录者' : data.denominator)+
          '（'+fmt(summaries[0].n)+' 人）',
        choice:'', reason:'', percent:'', invalidPercent:false, attempt:null
      });
    }
    return entry.contexts.get(key);
  }

  function predictionText(attempt) {
    return '我的预测：'+choices[attempt.choice]+'。'+
      (attempt.percent !== '' ? '按不同资源数排名，前两成人约占 '+attempt.percent+'%。' : '')+
      (attempt.reason ? '理由：'+attempt.reason : '');
  }

  function percentFeedback(guess, resources) {
    if (guess === '') return '';
    if (!resources.n || !resources.total) return '本次资源数份额无定义，无法计算预测与实测的差。';
    const measured = 100 * resources.share;
    const difference = Number(guess) - measured;
    const gap = Math.abs(difference);
    const precision = gap < 1e-9 ? '与实测一致' :
      '比实测'+(difference > 0 ? '高' : '低')+(gap < 0.05 ? '不到 0.1' : ' '+gap.toFixed(1))+' 个百分点';
    return '不同资源数的份额：你猜 '+guess+'%，实测 '+measured.toFixed(1)+'%，'+precision+'。';
  }

  function otherNotes() {
    return [...observations, ...getExtraNotes().filter(note => typeof note === 'string' && note.trim())];
  }

  function refreshNotes() {
    if (!mounted) return;
    const notes = otherNotes();
    const list = el('finding-notes');
    list.replaceChildren(...notes.map(note => {
      const item = document.createElement('li');
      item.textContent = note;
      return item;
    }));
    el('finding-notes-area').hidden = !notes.length;
    el('finding-export').disabled = !attempts.length && !notes.length;
  }

  function showConclusion() {
    const index = el('finding-attempt').selectedIndex;
    const attempt = attempts[index];
    el('finding-final-area').hidden = !attempt;
    el('finding-when-empty').hidden = !!attempt;
    el('finding-record-select').hidden = attempts.length < 2;
    if (attempt) {
      el('finding-final-scope').textContent = attempt.scope;
      el('finding-final-prediction').textContent = predictionText(attempt);
      el('finding-final-compare').textContent = attempt.result;
      el('finding-explanation').value = attempt.explanation;
    }
    refreshNotes();
  }

  function showPrediction() {
    const attempt = current?.attempt;
    el('finding-evidence').hidden = !attempt;
    el('finding-choice').disabled = !current || !!attempt;
    el('finding-reason').disabled = !current || !!attempt;
    el('finding-percent').disabled = !current || !!attempt;
    el('finding-choice').value = current?.choice || '';
    el('finding-reason').value = current?.reason || '';
    el('finding-percent').value = current?.percent || '';
    if (current) current.invalidPercent = !el('finding-percent').validity.valid;
    el('finding-percent-error').textContent = current?.invalidPercent ? '请输入 0 到 100 之间的数，或留空。' : '';
    el('finding-reveal').hidden = !!attempt;
    el('finding-reveal').disabled = !current?.choice || current.invalidPercent;
    el('finding-restart').hidden = !attempt;
    el('finding-capture').hidden = !attempt;
    if (selected) el('finding-capture').textContent = '记下“'+['总点击次数','活跃天数','不同资源数'][selected.m]+'”这组观察';
    el('finding-capture-status').textContent = '';
    el('finding-verdict').textContent = attempt?.result || '';
  }

  function reveal() {
    if (!current?.choice || current.invalidPercent || current.attempt || !selected) return;
    const observed = compare(selected.summaries);
    const match = !observed.verdict ? '' : observed.verdict === current.choice ? '两项份额的大小关系符合你的预测。' : '两项份额的大小关系与你的预测不同。';
    const attempt = {scope:current.scope, choice:current.choice, reason:current.reason.trim(),
                     percent:current.percent, result:observed.text+match+percentFeedback(current.percent,selected.summaries[2]),
                     explanation:''};
    current.attempt = attempt;
    attempts.push(attempt);
    const picker = el('finding-attempt');
    picker.add(new Option('第 '+attempts.length+' 次 · '+attempt.scope));
    picker.selectedIndex = attempts.length-1;
    showPrediction();
    showConclusion();
  }

  function captureMetric() {
    if (!current?.attempt || !selected) return;
    const {m,summaries} = selected;
    const metric = ['总点击次数','活跃天数','不同资源数'][m];
    const unit = ['次','天','项'][m], result = summaries[m];
    const share = result.total ? '前 '+fmt(result.k)+' 人占 '+(100*result.share).toFixed(1)+'%' : '前两成份额无定义';
    const median = result.median == null ? '无中位数' : '中位数 '+fmt(result.median)+' '+unit;
    const gini = result.gini == null ? '基尼系数无定义' : '基尼系数 '+result.gini.toFixed(3);
    const note = current.scope+'。按每人'+metric+'统计：零访问 '+fmt(result.zeros)+' 人，'+median+'，'+share+'，'+gini+'。';
    const exists = observations.has(note);
    observations.add(note);
    el('finding-capture-status').textContent = exists ? '这组观察已经记下。' : '已保存“'+metric+'”这组观察。';
    refreshNotes();
  }

  function exportText() {
    const lines = ['信息接收者分布实验室','我的实验结论'];
    attempts.forEach((attempt,i) => {
      lines.push('', '练习二 · 第 '+(i+1)+' 次',attempt.scope,predictionText(attempt),attempt.result,
        '我的解释：'+(attempt.explanation.trim() || '未填写'));
    });
    const notes = otherNotes();
    if (notes.length) lines.push('','我记下的其他观察',...notes);
    return lines.join('\n');
  }

  function exportFile() {
    const blob = new Blob(['\uFEFF',exportText()],{type:'text/plain;charset=utf-8'});
    const url = URL.createObjectURL(blob), link = document.createElement('a');
    link.href = url;
    link.download = '信息接收者分布实验结论.txt';
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url),3000);
  }

  function mount() {
    if (mounted) return;
    el('finding-prediction').innerHTML = `
      <label>分别按总点击次数和不同资源数给人排名，前 20% 的人会在哪个指标上占更大的份额？
        <select id="finding-choice">
          <option value="">请选择你的预测</option>
          <option value="clicks">总点击次数更集中</option>
          <option value="resources">不同资源数更集中</option>
          <option value="tie">两项的份额相同</option>
        </select>
      </label>
      <label>我猜打开资料种类最多的两成人，合计占全班资料接触量的百分之几？（选填）
        <input id="finding-percent" type="number" min="0" max="100" step="any" placeholder="0 到 100" aria-label="我预测的不同资源数份额（%）">
      </label>
      <p id="finding-percent-error" role="status"></p>
      <label>预测理由（选填）<input id="finding-reason" type="text" placeholder="你觉得反复打开同一项资源会有什么影响？"></label>
      <div class="actions"><button type="button" id="finding-reveal" disabled>记下预测，看结果</button>
      <button type="button" id="finding-restart" hidden>再做一次</button></div>
      <p class="method">两项各自排名，人数均向上取整。按显示到小数点后一位的百分比比较。</p>
      <p id="finding-verdict" role="status" aria-live="polite"></p>
      <button type="button" id="finding-capture" hidden>记下当前指标</button>
      <span id="finding-capture-status" role="status"></span>`;
    el('finding-conclusions').innerHTML = `
      <p id="finding-when-empty">完成练习二后，这里会留下你的预测和实测结果。</p>
      <div id="finding-final-area" hidden>
        <label id="finding-record-select" hidden>选择要解释的一次实验<select id="finding-attempt"></select></label>
        <p id="finding-final-scope" class="method"></p>
        <p id="finding-final-prediction"></p><p id="finding-final-compare"></p>
        <label>我的解释<textarea id="finding-explanation" rows="3" placeholder="这两个份额告诉你，这群人的接收行为有什么特点？"></textarea></label>
      </div>
      <div id="finding-notes-area" hidden><h3>我记下的其他观察</h3><ul id="finding-notes"></ul></div>
      <div class="actions"><button type="button" id="finding-export" disabled>导出实验结论</button></div>`;
    el('finding-choice').addEventListener('change',event => {
      if (current && !current.attempt) current.choice = event.target.value;
      el('finding-reveal').disabled = !current?.choice || current.invalidPercent;
    });
    el('finding-percent').addEventListener('input',event => {
      if (!current || current.attempt) return;
      const field = event.target;
      current.percent = field.value;
      current.invalidPercent = !field.validity.valid;
      el('finding-percent-error').textContent = current.invalidPercent ? '请输入 0 到 100 之间的数，或留空。' : '';
      el('finding-reveal').disabled = !current.choice || current.invalidPercent;
    });
    el('finding-reason').addEventListener('input',event => {
      if (current && !current.attempt) current.reason = event.target.value;
    });
    el('finding-reveal').addEventListener('click',reveal);
    el('finding-restart').addEventListener('click',() => {
      if (!current) return;
      current.choice = '';
      current.reason = '';
      current.percent = '';
      current.invalidPercent = false;
      current.attempt = null;
      showPrediction();
      el('finding-choice').focus();
    });
    el('finding-capture').addEventListener('click',captureMetric);
    el('finding-attempt').addEventListener('change',showConclusion);
    el('finding-explanation').addEventListener('input',event => {
      const attempt = attempts[el('finding-attempt').selectedIndex];
      if (attempt) attempt.explanation = event.target.value;
    });
    el('finding-export').addEventListener('click',exportFile);
    mounted = true;
    showConclusion();
  }

  function update(selection) {
    mount();
    const previous = current;
    selected = selection;
    current = selection ? contextFor(selection) : null;
    if (current !== previous && current?.attempt) {
      el('finding-attempt').selectedIndex = attempts.indexOf(current.attempt);
      showConclusion();
    }
    showPrediction();
  }

  function setExtraNotes(provideNotes) {
    getExtraNotes = provideNotes;
    refreshNotes();
  }
  return {update,setExtraNotes,refreshNotes};
})();
