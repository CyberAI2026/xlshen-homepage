'use strict';
window.ReceiverFindings = (() => {
  const byDataset = new WeakMap();
  const attempts = [];
  const observations = new Set();
  let nextDataset = 0;
  let current = null;
  let selected = null;
  let getExtraNotes = () => [];
  let onObservationChange = () => {};
  let mounted = false;
  const el = id => document.getElementById(id);
  const fmt = n => n.toLocaleString('zh-CN');

  function shareResult(summary, metric) {
    if (!summary.n) return '这个时段没有符合条件的接收者。';
    if (!summary.total) return '这组记录的'+metric.total+'为零，无法计算前两成的份额。';
    const baseline = 100 * summary.k / summary.n;
    const topTotal = summary.cumulative[summary.k];
    const share = 100 * summary.share;
    let interpretation;
    if (summary.k * 2 >= summary.n) {
      interpretation = '取整后这一组已达到总人数的一半或更多。要检验关于少数人的猜想，可以扩大样本。';
    } else if (topTotal > summary.total - topTotal) {
      interpretation = '按这个指标，过半的接收活动集中在排在前面的少数人身上。';
    } else if (topTotal === summary.total - topTotal) {
      interpretation = '按这个指标，两组各占一半。';
    } else {
      interpretation = '在这个人群和时段，其余 ' + fmt(summary.n - summary.k) +
        ' 人合计占 ' + (100 - share).toFixed(1) + '%。';
    }
    return '按每人的'+metric.label+'排名，前 '+fmt(summary.k)+' 人占人数的 '+
      baseline.toFixed(1)+'%，合计 '+fmt(topTotal)+' '+metric.totalUnit+'，占'+metric.total+
      '（'+fmt(summary.total)+' '+metric.totalUnit+'）的 '+share.toFixed(1)+'%。'+interpretation;
  }

  function contextFor(selection) {
    const {data,w,m,active,summaries,metric,windowLabel} = selection;
    let entry = byDataset.get(data);
    if (!entry) {
      nextDataset++;
      const label = data.label.startsWith('导入') ? '数据 '+nextDataset+' · '+data.label : data.label;
      entry = {label, contexts:new Map()};
      byDataset.set(data,entry);
    }
    const key = w+'-'+m+'-'+active;
    if (!entry.contexts.has(key)) {
      entry.contexts.set(key,{
        scope:entry.label+' · '+windowLabel+' · '+metric.label+' · '+(active ? '本时段有记录者' : data.denominator)+
          '（'+fmt(summaries[m].n)+' 人）',
        reason:'', percent:'', attempt:null
      });
    }
    return entry.contexts.get(key);
  }

  function predictionText(attempt) {
    return '我的预测：'+attempt.metric.leader+'的前两成人，合计占'+attempt.metric.total+'的 '+attempt.percent+'%。'+
      (attempt.reason ? '我的理由是'+attempt.reason+'。' : '');
  }

  function percentFeedback(guess, summary) {
    if (guess === '') return '';
    if (!summary.total) return '';
    const measured = 100 * summary.share;
    const difference = Number(guess) - measured;
    const gap = Math.abs(difference);
    const precision = gap < 1e-9 ? '与实测一致' :
      '比实测'+(difference > 0 ? '高' : '低')+(gap < 0.05 ? '不到 0.1' : ' '+gap.toFixed(1))+' 个百分点';
    return '你预测的 '+guess+'% '+precision+'。';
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
    el('finding-reason').disabled = !current || !!attempt;
    el('finding-percent').disabled = !current || !!attempt;
    el('finding-reason').value = current?.reason || '';
    el('finding-percent').value = current?.percent || '';
    validateGuess();
    el('finding-reveal').hidden = !!attempt;
    el('finding-restart').hidden = !attempt;
    el('finding-capture').hidden = !attempt;
    if (selected) {
      const {metric,windowLabel} = selected;
      el('finding-question').textContent = '你的预测：'+windowLabel+'，'+metric.leader+'的前两成人，合计占'+metric.total+'的百分之几？';
      el('finding-method').textContent = (metric.shareMethod ? metric.shareMethod+' ' : '')+'前两成的人数向上取整。';
      el('finding-reason').placeholder = '你觉得'+metric.label+'会接近均分，还是集中在一部分接收者身上？';
      el('finding-capture').textContent = '记下“'+metric.label+'”这组观察';
    }
    el('finding-capture-status').textContent = '';
    el('finding-verdict').textContent = attempt?.result || '';
    onObservationChange();
  }

  function validateGuess() {
    const field = el('finding-percent');
    const invalid = !field.validity.valid;
    el('finding-percent-error').textContent = invalid && (field.value !== '' || field.validity.badInput)
      ? '请输入 0 至 100 之间的数。' : '';
    el('finding-reveal').disabled = !current || invalid;
  }

  function reveal() {
    if (!current || current.attempt || !selected || !el('finding-percent').validity.valid) return;
    const {metric,m,summaries} = selected;
    const summary = summaries[m];
    const attempt = {scope:current.scope, metric, reason:current.reason.trim(),
                     percent:current.percent, result:shareResult(summary, metric) + percentFeedback(current.percent, summary),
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
    const {m,summaries,metric} = selected;
    const {label,unit} = metric, result = summaries[m];
    const median = result.median == null ? '无中位数' : '中位数 '+fmt(result.median)+' '+unit;
    const gini = result.gini == null ? '基尼系数无定义' : '基尼系数 '+result.gini.toFixed(3);
    const note = [current.scope, predictionText(current.attempt),
      '实测结果。'+shareResult(result,metric)+'零访问 '+fmt(result.zeros)+' 人，'+median+'，'+gini+'。'].join('\n');
    const exists = observations.has(note);
    observations.add(note);
    el('finding-capture-status').textContent = exists ? '这组观察已经记下。' : '已保存“'+label+'”这组观察。';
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
      <label><span id="finding-question">你的预测：排名前两成人合计占总量的百分之几？</span>
        <input id="finding-percent" type="number" min="0" max="100" step="any" required placeholder="输入 0 至 100 之间的数" aria-describedby="finding-percent-error">
      </label>
      <p id="finding-percent-error" role="status"></p>
      <label>预测理由（选填）<input id="finding-reason" type="text"></label>
      <div class="actions"><button type="button" id="finding-reveal" disabled>记下预测，看结果</button>
      <button type="button" id="finding-restart" hidden>再做一次</button></div>
      <p class="method" id="finding-method"></p>
      <p id="finding-verdict" role="status" aria-live="polite"></p>
      <button type="button" id="finding-capture" hidden>记下当前指标</button>
      <span id="finding-capture-status" role="status"></span>`;
    el('finding-conclusions').innerHTML = `
      <p id="finding-when-empty">完成练习二后，这里会留下你的预测和实测结果。</p>
      <div id="finding-final-area" hidden>
        <label id="finding-record-select" hidden>选择要解释的一次实验<select id="finding-attempt"></select></label>
        <p id="finding-final-scope" class="method"></p>
        <p id="finding-final-prediction"></p><p id="finding-final-compare"></p>
        <label>我的解释<textarea id="finding-explanation" rows="3" placeholder="根据你算出的份额，接触量怎样分布在人群中？还需要哪些记录来判断谁在持续接收？"></textarea></label>
      </div>
      <div id="finding-notes-area" hidden><h3>我记下的其他观察</h3><ul id="finding-notes"></ul></div>
      <div class="actions"><button type="button" id="finding-export" disabled>导出实验结论</button></div>`;
    el('finding-percent').addEventListener('input', event => {
      if (!current || current.attempt) return;
      current.percent = event.target.value;
      validateGuess();
    });
    el('finding-reason').addEventListener('input',event => {
      if (current && !current.attempt) current.reason = event.target.value;
    });
    el('finding-reveal').addEventListener('click',reveal);
    el('finding-restart').addEventListener('click',() => {
      if (!current) return;
      current.reason = '';
      current.percent = '';
      current.attempt = null;
      showPrediction();
      el('finding-percent').focus();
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

  function setExtraNotes(provideNotes, onChange = () => {}) {
    getExtraNotes = provideNotes;
    onObservationChange = onChange;
    refreshNotes();
  }

  function getEvidence() {
    if (!current?.attempt || !selected) return '';
    const {m,summaries,metric} = selected;
    const result = summaries[m];
    return '集中程度。'+current.scope+'。'+shareResult(result,metric);
  }
  return {update,setExtraNotes,refreshNotes,getEvidence};
})();
