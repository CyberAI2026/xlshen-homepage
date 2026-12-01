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
    showPeriodComparison(data,m);
    el('compare-caption').textContent=windows[w]+' · '+(active?'本时段有记录者':data.denominator)+' · '+fmt(s.n)+' 人。基尼系数越接近 1，活动越集中。';
    const body=el('compare-rows');body.replaceChildren();
    summaries.forEach((a,i)=>{const row=document.createElement('tr');addCells(row,[metrics[i],a.median==null?'—':fmt(a.median)+' '+units[i],pct(a.share),decimal(a.gini)]);body.append(row);});
    el('capture').disabled=false;el('export').disabled=false;
  }
  function showPeriodComparison(data, metric) {
    const list = data.students;
    const ordered = [...list].sort((a,b) => b[metric] - a[metric]);
    const k = Math.ceil(ordered.length / 5);
    const cutoff = ordered[k-1]?.[metric];
    const high = ordered.filter(row => row[metric] >= cutoff);
    const rest = ordered.slice(high.length);
    const laterMedian = people => summarize(people.map(row => row[metric+3])).median;
    const result = el('period-observation');
    if (!rest.length) {
      result.textContent = '按前四周的'+metrics[metric]+'分组，所有人都达到同一入组门槛，无法再比较两个组。';
      return;
    }
    result.textContent = '按前四周的'+metrics[metric]+'排序，取前 20% 的门槛（'+fmt(cutoff)+' '+units[metric]+'），并列者一并入组。达到门槛的 '+fmt(high.length)+' 人，后四周的中位数为 '+fmt(laterMedian(high))+' '+units[metric]+'；其余 '+fmt(rest.length)+' 人为 '+fmt(laterMedian(rest))+' '+units[metric]+'。分组始终使用此数据集的全部 '+fmt(list.length)+' 人。';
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
  function saveObservation(text, status) {
    if (!text) return;
    if (records.includes(text)) {status.textContent='这组结果已经记下。'; return;}
    records.push(text);
    const li=document.createElement('li');
    li.textContent=text;
    el('captured').append(li);
    status.textContent='已记下 '+records.length+' 组结果。';
    el('export').disabled=false;
  }
  el('capture').addEventListener('click',()=>saveObservation(snapshot(),el('record-status')));
  el('export').addEventListener('click',()=>{const s=snapshot();const results=s && !records.includes(s)?[...records,s]:records;if(!results.length)return;download('接收者分布实验记录.txt',['信息接收者分布实验室','我的预测与理由',el('hypothesis').value,'观察结果',...results,'结果与解释',el('interpretation').value].join('\n\n'));el('record-status').textContent='已导出所记各组结果和当前结果。';});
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
  function hook(caseName) {
    const even=caseName==='even';
    const data=even ? Array(10).fill(2) : [8,8,1,1,1,1,0,0,0,0];
    const chart=el('hook-chart');
    chart.replaceChildren();
    const names=Array.from('甲乙丙丁戊己庚辛壬癸');
    data.forEach((value,i)=>{
      const col=document.createElement('div');
      col.className='reader-col';
      const height=document.createElement('div');height.className='reader-height';
      const bar=document.createElement('i');bar.style.height=(value*10)+'%';
      const count=document.createElement('b');count.textContent=value;
      const name=document.createElement('span');name.textContent=names[i];
      height.append(bar,count);col.append(height,name);
      col.setAttribute('aria-label',names[i]+'打开 '+value+' 篇');
      chart.append(col);
    });
    el('hook-note').textContent=even?'每人各读 2 篇。排名前两人的接触数合计 4，占 20%。':'前两人各读 8 篇，合计 16，占 80%。同样 20 次接触，分布变了。';
    document.querySelectorAll('[data-hook]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.hook===caseName)));
  }
  document.querySelectorAll('[data-hook]').forEach(b=>b.addEventListener('click',()=>hook(b.dataset.hook)));
  hook('even');

  const rules = {
    equal:'每篇都让 100 人以相同权重参与抽取。',
    interest:'固定 20 人的抽取权重为 5，其余 80 人的权重为 1。这个差异从第一篇开始就存在。',
    advantage:'起初每人权重为 1。每打开一篇，其后抽取权重增加 1；同一篇最多打开一次。'
  };
  let seed=32, sample=1, simRecord='';
  function randomSequence(start) {
    let state=start;
    return () => {state=(Math.imul(1664525,state)+1013904223)>>>0;return state/4294967296;};
  }
  function simulate() {
    const rule=el('sim-rule').value, posts=Number(el('sim-posts').value);
    const counts=Array(100).fill(0), rng=randomSequence(seed);
    for(let post=0;post<posts;post++) {
      const weights=counts.map((n,i)=>rule==='interest' && i<20 ? 5 : rule==='advantage' ? n+1 : 1);
      for(let draw=0;draw<20;draw++) {
        let target=rng()*weights.reduce((a,b)=>a+b,0);
        const chosen=weights.findIndex(weight=>(target-=weight)<0);
        counts[chosen]++;weights[chosen]=0;
      }
    }
    const result=summarize(counts), ranked=[...counts].sort((a,b)=>b-a);
    const chart=el('sim-chart');chart.replaceChildren();
    chart.setAttribute('role','img');
    chart.setAttribute('aria-label','100 位接收者按篇数降序排列，最多 '+ranked[0]+' 篇，最少 '+ranked.at(-1)+' 篇');
    for(const [rank,n] of ranked.entries()){
      const bar=document.createElement('i');bar.style.height=(100*n/ranked[0])+'%';
      if(rank<20)bar.className='top-reader';
      bar.title='第 '+(rank+1)+' 位：'+n+' 篇';chart.append(bar);
    }
    el('sim-method').textContent=rules[rule];
    el('sim-share').textContent=pct(result.share);
    el('sim-note').textContent=posts+' 篇推送产生 '+fmt(result.total)+' 次人篇接触，前 20 人合计 '+fmt(result.cumulative[20])+' 次。最多一人读了 '+ranked[0]+' 篇，零接触 '+result.zeros+' 人。';
    simRecord='课堂模拟（抽样 '+sample+'），'+el('sim-rule').selectedOptions[0].textContent+'，'+posts+' 篇推送，前 20 人占 '+pct(result.share)+'，零接触 '+result.zeros+' 人。';
    el('sim-saved').textContent='';
  }
  ['sim-rule','sim-posts'].forEach(id=>el(id).addEventListener('change',simulate));
  el('sim-reroll').addEventListener('click',()=>{sample++;seed=(Math.imul(seed,1664525)+1013904223)>>>0;simulate();});
  el('sim-save').addEventListener('click',()=>saveObservation(simRecord,el('sim-saved')));
  simulate();

  const questions = [
    ['只有十篇推送各自的阅读总量，能回答“少数关注者是否读得更多”吗？',
      [['能，直接把最热门的两篇加起来。','这样得到两篇文章的份额。同一总量可能来自许多人各读一篇，也可能来自少数人读了很多篇。'],
       ['还需要按人关联的打开记录和关注者名单。','对。有了人、文章和时间，才能逐人去重，并把观察窗口内零打开的人计入。']],1],
    ['甲打开同一篇文章十次，乙各打开十篇一次。比较接触范围，应怎样计数？',
      [['甲 1 篇，乙 10 篇。','对。按人去重后保留十次访问背后的资源差别。'],['两人都是 10 篇。','这描述了访问频次。要比较接触范围，需要在每个人的记录中去重。']],0],
    ['前 20% 的读者贡献了 60% 的接触数。这个结果支持哪项判断？',
      [['这个人群在该时段的接触量较集中。','对。60% 高于均匀分配下的 20%。扩大到其他人群或时间，需要另行检验。'],['已经证实接收者普遍遵循二八定律。','本次观察值为 60%。不同人群、时段和接收指标还需分别测量。']],0],
    ['一组人连续两期都读得较多。怎样进一步检验累积优势？',
      [['只需把第二期的集中曲线画出来。','一条曲线描述分布。固定的兴趣差异也可能产生同样形状。'],['比较起点相近、早期接触机会不同的人，追踪后续变化。','对。还可随机分配一次早期阅读机会，并保持后续资源可及性一致，观察差距是否随时间扩大。']],1]
  ];
  questions.forEach(([title,choices,correct],i)=>{
    const group=document.createElement('fieldset'),legend=document.createElement('legend');
    legend.textContent=title;group.append(legend);
    const feedback=document.createElement('p');feedback.className='quiz-feedback';feedback.setAttribute('role','status');
    choices.forEach(([label,reason],j)=>{
      const opt=document.createElement('label'),input=document.createElement('input');
      input.type='radio';input.name='quiz-'+i;opt.append(input,document.createTextNode(label));group.append(opt);
      input.addEventListener('change',()=>{feedback.textContent=reason;feedback.dataset.correct=String(j===correct);});
    });
    group.append(feedback);el('receiver-quiz').append(group);
  });
  el('capture').disabled=true;el('export').disabled=true;
  // Bring previously shared exercise links to the corresponding receiver activity.
  const legacySections = {
    domains:'example',compare:'simulate',data:'experiment',case:'experiment',tests:'challenge',
    try:'simulate',corpusWorkbench:'experiment',receiverLog:'example','classroom-use':'lesson'
  };
  function followOldLink(){
    const id=location.hash.slice(1);
    if (Object.hasOwn(legacySections,id)) el(legacySections[id]).scrollIntoView();
  }
  followOldLink();window.addEventListener('hashchange',followOldLink);
  loadCohort();
})();
