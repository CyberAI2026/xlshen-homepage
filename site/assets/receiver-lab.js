'use strict';
(() => {
  const el = id => document.getElementById(id);
  const metrics = ['访问次数','活跃天数','不同资源数'];
  const units = ['次','天','项'];
  const explanations = ['把一个人对各项资源的点击次数相加，反复访问也计数。','一个人当天只要访问过资源就计一天，同一天重复访问仍计一天。','按人把访问过的资源去重，同一资源在所选窗口内只计一项。'];
  const windows = ['第 1–4 周','第 5–8 周','第 1–8 周'];
  const datasets = new Map();
  const records = [];
  const fmt = n => n.toLocaleString('zh-CN');
  const pct = x => x == null ? '—' : (100*x).toFixed(1)+'%';
  const decimal = x => x == null ? '—' : x.toFixed(3);
  const current = () => datasets.get(el('dataset').value);

  function summarize(values) {
    const v = [...values].sort((a,b)=>b-a);
    const n = v.length, k = Math.ceil(n/5);
    const cumulative = [0];
    let rankSum = 0;
    v.forEach((value, i) => {
      cumulative.push(cumulative[i]+value);
      rankSum += (n-1-2*i)*value;
    });
    const total = cumulative[n];
    const middle = Math.floor(n/2);
    return {n,k,total,cumulative,zeros:v.filter(x=>x===0).length,
      median:n ? (v[middle]+v[Math.floor((n-1)/2)])/2 : null,
      share:total ? cumulative[k]/total : null, gini:total ? rankSum/(n*total) : null};
  }
  function selection() {
    const data = current();
    if (!data) return null;
    const w = Number(el('window').value), m = Number(el('metric').value);
    const active = el('denominator').value==='active';
    const people = active ? data.students.filter(v=>v[w*3]>0) : data.students;
    const summaries = metrics.map((_, i)=>summarize(people.map(v=>v[w*3+i])));
    return {data,w,m,active,summaries};
  }
  function draw(summary) {
    const box = el('chart'); box.replaceChildren();
    if (!summary.total) {
      box.textContent = summary.n ? '这个窗口的总量为零，份额与集中曲线无定义。' : '当前条件下没有接收者。';
      return;
    }
    const ns = 'http://www.w3.org/2000/svg';
    function element(name, attrs, parent, label) {
      const node = document.createElementNS(ns,name);
      Object.entries(attrs).forEach(([k,v])=>node.setAttribute(k,v));
      if (label) node.textContent = label;
      parent.append(node); return node;
    }
    const svg=element('svg',{viewBox:'0 0 540 255',role:'img','aria-label':'从高到低排列的接收者累计份额曲线'},box);
    const left=49, right=518, top=16, bottom=207;
    const x = fraction=>left+fraction*(right-left), y = fraction=>bottom-fraction*(bottom-top);
    [0,.25,.5,.75,1].forEach(v=>{
      element('line',{x1:left,x2:right,y1:y(v),y2:y(v),stroke:'#d9e2d9'},svg);
      element('text',{x:left-7,y:y(v)+5,'text-anchor':'end'},svg,(100*v)+'%');
      element('text',{x:x(v),y:bottom+21,'text-anchor':'middle'},svg,(100*v)+'%');
    });
    element('line',{x1:left,x2:right,y1:bottom,y2:top,stroke:'#89968a','stroke-width':2,'stroke-dasharray':'6 5'},svg);
    const coords = [];
    const segments = Math.min(summary.n,450);
    for(let j=0;j<=segments;j++){
      const i=Math.round(j*summary.n/segments);
      coords.push(x(i/summary.n).toFixed(2)+','+y(summary.cumulative[i]/summary.total).toFixed(2));
    }
    element('polyline',{points:coords.join(' '),fill:'none',stroke:'#177053','stroke-width':3.5},svg);
    element('circle',{cx:x(summary.k/summary.n),cy:y(summary.share),r:5.5,fill:'#b85224',stroke:'#fff','stroke-width':2},svg);
    element('text',{x:(left+right)/2,y:251,'text-anchor':'middle'},svg,'累计接收者占比（由高到低）');
  }
  function addCells(row, values) {
    values.forEach((s,i)=>{const cell=document.createElement(i?'td':'th');if(!i)cell.scope='row';cell.textContent=s;row.append(cell);});
  }
  function render() {
    const selected=selection(); if(!selected)return;
    const {data,w,m,active,summaries}=selected, s=summaries[m];
    el('dataset-note').textContent=data.population+' 样本共 '+fmt(data.students.length)+' 人。';
    el('metric-help').textContent=explanations[m]+(active?' 分母仅含本窗口有过访问的人。':' 分母包括名单中本窗口零访问的人。');
    const stats=document.createElement('div'); stats.className='stats';
    const summariesShown=[['计入人数',fmt(s.n)+' 人'],['其中零访问',fmt(s.zeros)+' 人'],['每人中位数',s.median==null?'—':fmt(s.median)+' '+units[m]],['前 20% 的份额',pct(s.share)]];
    summariesShown.forEach(([label,value])=>{const item=document.createElement('div'),l=document.createElement('span'),v=document.createElement('strong');l.textContent=label;v.textContent=value;item.append(l,v);stats.append(item);});
    el('experiment-result').replaceChildren(stats);
    el('chart-desc').textContent=s.total?'纵轴为累计'+metrics[m]+'占比。橙点表示排名前 '+fmt(s.k)+' 人（总人数的 20% 向上取整），合计占 '+pct(s.share)+'。':'在当前窗口中没有可计算份额的活动。';
    draw(s);
    el('compare-caption').textContent=windows[w]+' · '+(active?'本时段有记录者':data.denominator)+' · '+fmt(s.n)+' 人。基尼系数越接近 1，活动越集中。';
    const body=el('compare-rows');body.replaceChildren();
    summaries.forEach((a,i)=>{const row=document.createElement('tr');addCells(row,[metrics[i],a.median==null?'—':fmt(a.median)+' '+units[i],pct(a.share),decimal(a.gini)]);body.append(row);});
    el('capture').disabled=false;el('export').disabled=false;
  }
  async function loadCohort(){
    try {
      const embedded=el('offline-cohort');
      let cohort;
      if(embedded){cohort=JSON.parse(embedded.textContent);}
      else {
        const response=await fetch('assets/receiver-cohort.json');
        if(!response.ok)throw new Error();
        cohort=await response.json();
      }
      datasets.set('oulad',{students:cohort.students,label:'开放大学 BBB 2013J',denominator:'完整在课名单',population:'英国开放大学 BBB 2013J，同一批学生在前八周持续注册在课。'});
      render();
    } catch {if(el('dataset').value==='oulad')el('dataset-note').textContent='课程数据暂未载入，请刷新页面重试，也可在下方导入自己的记录。';}
  }

  const initial=[['A','A','B'],['B'],['A','C'],[]], readers=['甲','乙','丙','丁'];
  let example;
  function resetExample(){example=initial.map(items=>[...items]);}
  function renderExample(message){
    const tbody=el('example-rows');tbody.replaceChildren();
    const scope=el('example-scope').value;
    el('example-caption').textContent=scope==='all'?'四位读者的打开记录':'文章 A 在四位读者中的打开记录';
    example.forEach((record,i)=>{const items=scope==='all'?record:record.filter(id=>id===scope);const r=document.createElement('tr');addCells(r,[readers[i],items.length?items.join('、'):'尚无记录',items.length,new Set(items).size]);tbody.append(r);});
    el('example-note').textContent=message;
  }
  el('example-scope').addEventListener('change',()=>renderExample('接收者名单保持不变，按所选文章重新计算每位读者的活动。'));
  resetExample();renderExample('丁在名单中，两个指标都记为 0。');
  document.querySelectorAll('[data-example]').forEach(b=>b.addEventListener('click',()=>{
    let message;
    if(b.dataset.example==='repeat'){example[0].push('A');message='甲再次打开了 A，访问次数增加 1，接触篇数保持不变。';}
    else if(b.dataset.example==='new'){const resource=['A','B','C'][example[3].length%3];example[3].push(resource);message=example[3].length===1?'丁从零访问变为有记录，名单仍有四人。':'丁打开了 '+resource+'，重复出现的篇目只计一篇。';}
    else {resetExample();el('example-scope').value='all';message='已恢复初始记录，丁仍计入四人名单。';}
    renderExample(message);
  }));
  for(const id of ['dataset','window','metric','denominator'])el(id).addEventListener('change',render);

  function download(name,content,type='text/plain;charset=utf-8'){
    const url=URL.createObjectURL(new Blob([content],{type})),a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),5000);
  }
  function snapshot(){
    const selected=selection();if(!selected)return null;
    const {data,w,m,active,summaries}=selected,s=summaries[m];
    return data.label+'，'+windows[w]+'，'+(active?'本时段有记录者':data.denominator)+'。按每人'+metrics[m]+'排序，'+fmt(s.n)+' 人，零访问 '+fmt(s.zeros)+' 人，中位数 '+(s.median==null?'—':fmt(s.median)+units[m])+'，前 '+fmt(s.k)+' 人占 '+pct(s.share)+'，基尼系数 '+decimal(s.gini)+'。';
  }
  el('capture').addEventListener('click',()=>{const s=snapshot();if(!s)return;if(records.includes(s)){el('record-status').textContent='这组结果已经记下，可切换指标或时段再记一组。';return;}records.push(s);const li=document.createElement('li');li.textContent=s;el('captured').append(li);el('record-status').textContent='已记下 '+records.length+' 组结果。';});
  el('export').addEventListener('click',()=>{const s=snapshot();if(!s)return;const results=records.includes(s)?records:[...records,s];download('接收者分布实验记录.txt',['信息接收者分布实验室','我的预测与理由',el('hypothesis').value,'观察结果',...results,'结果与解释',el('interpretation').value].join('\n\n'));el('record-status').textContent='已导出所记各组结果和当前结果。';});
  for (const [button,key] of [['events-template','events'],['roster-template','roster']]){
    el(button).addEventListener('click',()=>download(key==='events'?'接收记录.csv':'接收者名单.csv','\ufeff'+window.ReceiverImport.templates[key],'text/csv;charset=utf-8'));
  }
  for(const prefix of ['event','roster']){
    const fileInput=el(prefix+'-file'),sheet=el(prefix+'-sheet'),label=el(prefix+'-sheet-label');
    fileInput.addEventListener('change',async()=>{
      const file=fileInput.files[0];label.hidden=true;sheet.replaceChildren();if(!file)return;
      try{const names=await window.ReceiverImport.sheets(file);if(file!==fileInput.files[0])return;names.forEach(name=>sheet.add(new Option(name,name)));label.hidden=names.length<2;}
      catch(err){if(file===fileInput.files[0])el('import-message').textContent=err.message;}
    });
  }
  el('import-form').addEventListener('submit',async event=>{
    event.preventDefault();const submit=event.submitter||el('import-form').querySelector('[type=submit]');submit.disabled=true;
    const message=el('import-message');message.textContent='正在按人汇总……';
    try {
      const input={eventsFile:el('event-file').files[0],rosterFile:el('roster-file').files[0],startDate:el('start-date').value,eventsSheet:el('event-sheet').value||undefined,rosterSheet:el('roster-sheet').value||undefined};
      const group=await window.ReceiverImport.load(input);
      group.denominator=input.rosterFile?'完整接收者名单':'文件中出现过的人';
      group.label='导入数据（观察起点 '+input.startDate+'）';
      const selector=el('dataset');
      datasets.set('import',group);
      if(!Array.from(selector.options).some(o=>o.value==='import'))selector.add(new Option('我的接收记录','import'));
      selector.value='import';el('denominator').options[0].textContent=group.denominator;el('denominator').value='all';
      render(); message.textContent='已按接收者汇总，可回到图表查看。';el('experiment').scrollIntoView();
    }catch(err){message.textContent=err.message||'请检查表头、日期和接收者编号。';}finally{submit.disabled=false;}
  });
  el('dataset').addEventListener('change',()=>{el('denominator').options[0].textContent=current()?.denominator||'完整名单';});
  el('capture').disabled=true;el('export').disabled=true;
  // Preserve previously shared links to exercises now housed in the comparison page.
  const oldSections = new Set(['simulate','domains','compare','data','case','challenge','reading','corpusWorkbench','tests','try']);
  function followOldLink(){
    const id=location.hash.slice(1);
    if(oldSections.has(id))location.replace('reception-comparison.html'+location.search+location.hash);
    else if(id==='receiverLog'||id==='classroom-use')el(id==='receiverLog'?'example':'lesson').scrollIntoView();
  }
  followOldLink();window.addEventListener('hashchange',followOldLink);
  loadCohort();
})();
