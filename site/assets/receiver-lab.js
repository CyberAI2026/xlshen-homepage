'use strict';
(() => {
  const el = id => document.getElementById(id);
  const metrics = [
    {label:'访问次数', unit:'次', leader:'访问次数最多', comparison:'也访问得更多吗',
      method:'把一个人对各项资源的点击次数相加，反复访问也计数。',
      total:'总访问次数', totalUnit:'次'},
    {label:'活跃天数', unit:'天', leader:'活跃天数最多', comparison:'也活跃了更多天吗',
      method:'一个人当天只要访问过资源就计一天，同一天重复访问仍计一天。',
      total:'总活跃天数', totalUnit:'人天', shareMethod:'同一天有多人活跃，每人各计一天。'},
    {label:'不同资源数', unit:'项', leader:'打开不同资源最多', comparison:'也打开了更多不同资源吗',
      method:'按人把访问过的资源去重，同一资源在所选窗口内只计一项。',
      total:'总资料接触量', totalUnit:'人项', shareMethod:'每人每接触一项不同的资源，计为一人项。'}
  ];
  const windows = ['第 1–4 周','第 5–8 周','第 1–8 周'];
  const datasets = new Map();
  const simulations = [];
  const current = () => datasets.get(el('dataset').value);
  let exampleResult = '';
  let returningResult = '';
  const followup = window.createReceiverFollowup(el('followup'), () => {
    window.ReceiverFindings.refreshNotes();
    application.refresh();
  });
  const application = window.createReceiverApplication(el('application'), () => {
    if (!current() || current() !== datasets.get('oulad')) return [];
    return [window.ReceiverFindings.getEvidence(),followup.getEvidence()].filter(Boolean);
  });
  window.ReceiverFindings.setExtraNotes(
    () => [exampleResult,returningResult,...followup.getNotes(),...simulations].filter(Boolean),
    application.refresh
  );
  const fmt = n => n.toLocaleString('zh-CN');
  const pct = x => x == null ? '—' : (100*x).toFixed(1)+'%';
  const decimal = x => x == null ? '—' : x.toFixed(3);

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
    return {data,w,m,active,people,summaries,metric:metrics[m],windowLabel:windows[w],windows};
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
    const {data,m,active,summaries,metric,windowLabel}=selected, s=summaries[m];
    const roster=active?'本时段有记录者':data.denominator;
    el('dataset-note').textContent=data.label+' · '+windowLabel+' · '+roster+' · '+fmt(s.n)+' 人。';
    el('metric-help').textContent=metric.method+(active?' 只计入所选时段有过访问的人。':' 名单中零访问的人也计入排名人数。');
    const stats=document.createElement('div'); stats.className='stats';
    const summariesShown=[['计入人数',fmt(s.n)+' 人'],['其中零访问',fmt(s.zeros)+' 人'],[metric.label+'中位数',s.median==null?'—':fmt(s.median)+' '+metric.unit],['前 20% 的份额',pct(s.share)]];
    summariesShown.forEach(([label,value])=>{const item=document.createElement('div'),l=document.createElement('span'),v=document.createElement('strong');l.textContent=label;v.textContent=value;item.append(l,v);stats.append(item);});
    el('experiment-result').replaceChildren(stats);
    el('chart-desc').textContent=s.total?'纵轴为累计'+metric.label+'占比。橙点表示排名前 '+fmt(s.k)+' 人（总人数的 20% 向上取整），合计占 '+pct(s.share)+'。':'在当前窗口中没有可计算份额的活动。';
    draw(s);
    followup.update(selected);
    window.ReceiverFindings.update(selected);
    el('compare-caption').textContent=windowLabel+' · '+roster+' · '+fmt(s.n)+' 人。基尼系数越接近 1，活动越集中。';
    const body=el('compare-rows');body.replaceChildren();
    summaries.forEach((a,i)=>{const row=document.createElement('tr');const {label,unit}=metrics[i];addCells(row,[label,a.median==null?'—':fmt(a.median)+' '+unit,pct(a.share),decimal(a.gini)]);body.append(row);});
  }

  async function loadCohort(){
    window.ReceiverFindings.update(selection());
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

  function readersAcrossPosts(table) {
    const posts = Array.from(table.tBodies[0].rows);
    const counts = new Map();
    for (const row of posts) {
      const names = new Set(row.cells[1].textContent.trim().split('、'));
      for (const name of names) counts.set(name, (counts.get(name) || 0) + 1);
    }
    const regulars = [...counts.keys()].filter(name => counts.get(name) === posts.length);
    const total = [...counts.values()].reduce((sum, value) => sum + value, 0);
    const share = regulars.length * posts.length / total;
    return {counts, regulars, posts: posts.length, total, share};
  }
  const firstMonth = readersAcrossPosts(el('reader-month-one'));
  document.querySelectorAll('input[name="example-reader"]').forEach(option => {
    option.addEventListener('change', () => {
      const {counts, regulars, posts, total, share} = firstMonth;
      const occasional = [...counts.values()].filter(count => count === 1).length;
      const lead = Number(option.value) === regulars.length ? '对。' : '沿着每份名单找一遍。';
      exampleResult = '公众号教学示例，第一个月：' + regulars.join('和') + '各读了 ' + posts +
        ' 篇，' + counts.size + ' 位读者中有 ' + occasional + ' 位只读了一篇。合计 ' + total +
        ' 次阅读（按人、按篇去重），其中 ' + (regulars.length * posts) + ' 次来自这两位常读者，占 ' +
        Math.round(100 * share) + '%。';
      el('example-note').textContent = lead + exampleResult;
      window.ReceiverFindings.refreshNotes();
    });
  });
  el('reader-check-return').addEventListener('click', () => {
    const next = readersAcrossPosts(el('reader-month-two'));
    const former = firstMonth.regulars.map(name => name + '读了 ' + (next.counts.get(name) || 0) + ' 篇');
    const both = next.regulars.filter(name => firstMonth.regulars.includes(name));
    returningResult = '公众号教学示例，第二个月：' + former.join('，') + '。这个月篇篇都读的是' +
      next.regulars.join('和') + '，合计占当月阅读的 ' + Math.round(100 * next.share) +
      '%。两个月的份额一样，连续两个月篇篇都读的只有' + both.join('、') + '。';
    el('reader-return-note').textContent = returningResult;
    window.ReceiverFindings.refreshNotes();
  });
  for(const id of ['dataset','window','metric','denominator'])el(id).addEventListener('change',render);

  function download(name,content,type='text/plain;charset=utf-8'){
    const url=URL.createObjectURL(new Blob([content],{type})),a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),5000);
  }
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
  el('sim-save').addEventListener('click', () => {
    if (!simulations.includes(simRecord)) simulations.push(simRecord);
    el('sim-saved').textContent = '已收入我的实验结论。';
    window.ReceiverFindings.refreshNotes();
  });
  simulate();

  const questions = [
    ['要研究一个公众号当月的实际读者，应把哪些人列进来？',
      [['这个号的所有关注者。','关注者中有人当月没有打开，转发也会带来其他读者。关注者名单可以用于研究订阅人群。'],
       ['当月打开过该号当月文章的人，包括从转发链接进入的人。','对。用匿名读者编号串起同一人的记录，就能数他打开过几篇。']],1],
    ['两个公众号每篇的阅读人数一样，两个号的常读者比例会一样吗？',
      [['要把每个号多篇文章的读者名单连起来比较。','对。同样的阅读人数，可能由同一批人持续贡献，也可能每篇都换了一批人。'],
       ['只要每篇阅读人数一样，常读者比例就相同。','先看同一批名字是否跨篇出现。每篇的人数没有给出名单之间的重合程度。']],0],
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
  // Bring previously shared exercise links to the corresponding receiver activity.
  const legacySections = {
    domains:'example',compare:'simulate',data:'experiment',case:'experiment',tests:'challenge',
    try:'simulate',corpusWorkbench:'experiment',receiverLog:'example','classroom-use':'lesson'
  };
  function followOldLink(){
    const id=location.hash.slice(1);
    const target = el(legacySections[id] || id);
    if (target?.classList.contains('optional')) target.querySelector('details').open = true;
    if (target && Object.hasOwn(legacySections,id)) target.scrollIntoView();
  }
  followOldLink();window.addEventListener('hashchange',followOldLink);
  loadCohort();
})();
