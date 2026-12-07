'use strict';

const receiverFeedbackHeadings = ['方案亮点', '优化建议', '实施路径'];
const receiverFeedbackTopics = [
  {
    id: 'linkage',
    covered: /(?:唯一|同一|同一个|统一|固定|专属|个人|学员|学生|用户|听众|参与者|参加者|报名者|到场者).{0,5}(?:编号|ID|编码|标识|账号|号码|身份)|学号|工号|一人一号|一人一码|按(?:人|编号|码|身份|账号).{0,5}(?:汇总|统计|匹配|合并|追踪|计数)|(?:身份|记录|报名|签到|到场|核销).{0,10}(?:匹配|关联|合并|对应|打通|串联)|(?:合并|关联|匹配|打通|对应|连接).{0,10}(?:两份|记录|报名|签到|到场|核销)|用编号/i,
    guide: '把参与者在不同场次的记录连起来，才能判断每场出现的常客是不是同一批人。可以给报名和签到表设一个共同的参与者编号，让这个编号随记录跨场次保留。以后按编号查看一位参与者，就能看到他在哪几场报名、在哪几场到场。'
  },
  {
    id: 'segments',
    covered: /分[组层群类为成]|两组|两类|各组|新老|新旧|新(?:增|到场|加入)?(?:参与者|用户|同学|听众)|首次|首访|二次|再次|复访|回访|高频|低频|频次|常客|核心(?:受众|人群)|少数|少量|头部|尾部|前.{0,3}[%％]|前两成|到场次数|参与次数|参加次数|重复到场/,
    guide: '在比较接收分布之前，可以先给参与者定一个容易核查的分组规则。比如按过去两个月的到场次数从高到低排列，再明确取前多少人为一组，并记下另一组包括哪些人。这样每个场次都用同一把尺子，后续的变化更容易解释。'
  },
  {
    id: 'measures',
    covered: /指标|占比|比例|比重|均值|中位数|基尼|百分比|[率%％]|人数增|人次增|变化幅度|到场人数|参与人数|参加人数|复访|再次到场|到场次数|参与次数|参加次数|成效|评估|衡量|检验|有效|效果.{0,6}(?:看|数|数据|变化)|转化/,
    guide: '把希望看到的变化写成一项可以从记录中直接算出的指标。可以先说清要衡量到场、持续参与，还是触达到新人，再写出每场用哪张表、按什么人数来计算。这样推广前后能使用同一口径，也能看出方案实际改善的是哪个环节。'
  },
  {
    id: 'reference',
    covered: /对照|基准|基线|参考值|参照|对比组|测试组|控制组|同期|前后|分别比较|历史数据|往期数据|历次|趋势|既往|以往|以前|之前.{0,8}(?:数据|记录|场次|结果|比例|人数)|过去.{0,6}(?:记录|数据|场次)|上(?:[一期次月轮周]|一场)|(?:推广|调整|改动|干预|实施)(?:措施)?前|(?:改|调|试)前|原本|原先|原有.{0,8}(?:方式|数据|做法)/,
    guide: '要判断推广后出现的变化有多大，可以另设一个未采用该措施的比较基准。事前写清哪一场或哪一批属于基准，并注明它对应的原始记录。结果出来后，把试行和基准的数值并列展示，读者就能看清变化的大小和比较依据。'
  },
  {
    id: 'comparability',
    covered: /同(一)?(?:类|主题|时间|时段|时长|规模|场地)|相近.{0,6}(?:主题|场次|日期|规模|时段)|(?:主题|时段|场次|时间|规模|场地).{0,5}(?:相近|相同|差异|一致|变化|不同|影响|分别)|控制.{0,6}(?:变量|规模|时间|场次|因素)|可比|混杂|区分.{0,8}主题|不同.{0,3}主题|按主题|同期|同类型/,
    guide: '可以把讲座主题、举办时段和场地容量一起纳入解释。试行时，优先比较主题和规模相近的场次，并记下是否遇到考试周或时间冲突。这样读结果时能区分推广带来的变化和讲座本身的差异，避免把有吸引力的选题误当成宣传效果。'
  },
  {
    id: 'quality',
    covered: /去重|检查|核对|校验|复核|清洗|验收|核实|核验|校对|抽查|异常|缺[失项漏]|补[齐录]|漏[记登签]|重复(?:记录|报名|签到|计数)|错误|人工检查|质量|误[差判]|数据一致性/,
    guide: '正式统计前可以抽查少量原始记录，看看是否有晚到补登、扫码失败或漏记的情况。抽查发现的异常先另作标记，明确哪些记录经过核实、哪些仍存在疑问。把处理规则记在结果旁边，下一期就能照同一规则统计，读者也更容易复核。'
  },
  {
    id: 'measurementWindow',
    covered: /(?:时间|统计|观察|跟踪|追踪|随访|测量|评价|评估)(?:窗[口期]|周期|期间|时段|期限|起止|范围)|(?:跟踪|追踪|随访|观察).{0,10}(?:天|周|月)|(?:活动|讲座|开场|到场|签到|结束|试行|试点|推广|发出|发放|推送|实施)(?:后|前).{0,12}(?:天|周|小时|记录截止)|截止|(?:前后|连续).{0,5}(?:天|周|月)|两个月|同一时长|多久|短期|长期|何时.{0,10}(?:判断|肯定)/,
    guide: '提前写清从什么时候开始记录、什么时候截止。比如统一以每场活动结束后一周作为观察点，避免有的场次刚结束、有的场次已积累多周记录就放在一起判断。后一轮的观察窗口也照这个安排执行，方便比较并复查结果。'
  },
  {
    id: 'pilot',
    covered: /试[行验点]|试跑|试测|小试|小规模|小范围|分[批期轮]|先在|先从|先选|先对|(?:先|只).{0,8}(?:试|测|测试|一场|一项|一种|一个|一个班)|随机|AB组|A\s*[\/-]\s*B|逐步|分阶段|铺开|(?:单独|分别).{0,8}(?:试行|试验|测试|执行|投放|发送|邀请)|一项措施|一轮试|一项调整|(?:仅|只).{0,6}改变/i,
    guide: '先在一场合适的讲座上试一项调整，明确负责的人和执行日期。该场结束后，先核对措施是否按计划实施，再看结果是否朝预期方向变化。试跑形成的流程和问题都记下来，下一场再决定继续用同样的安排，还是调整后重试。'
  },
  {
    id: 'delivery',
    covered: /(?:按|分开|逐一|逐条|分别).{0,6}(?:渠道|来源|消息|通知|提醒|场次).{0,10}(?:统计|记录|发送|比较|对照)|(?:渠道|来源|消息|通知|提醒|投放|触达).{0,10}(?:记录|追踪|标记|标注|日志|清单|标签|时间|留痕|专属)|(?:记录|追踪|标注|标记).{0,10}(?:渠道|来源|消息|通知|提醒|投放|触达)|专属.{0,6}(?:二维码|链接|报名入口)|追踪.{0,6}(?:码|链)|UTM|不同.{0,6}(?:二维码|链接|入口)|群[发].{0,10}(?:名单|记录|时间)|单独发送/i,
    guide: '实施时补一份简短的推广记录，给每种措施留下执行时间和实际覆盖范围。比如记下某条通知何时发出、发给哪些人，再与这一场的报名和签到记录一起核对。后续解释数据时，可以先判断措施有没有实际送达，再判断是否值得继续。'
  },
  {
    id: 'threshold',
    covered: /达标|合格|阈值|目标值|量化目标|目标.{0,10}(?:百分点|万人|增加|提高|提升|达到)|成效.{0,8}(?:标准|判据)|(?:有效|成功).{0,6}(?:标准|判据)|变化幅度|百分点|(?:至少|超过|不少于|提升|提高|增加).{0,8}[\d一二三四五六七八九十]+\s*(?:[%％]|人|次)|预期.{0,12}[%％]|达到.{0,12}[%％]/,
    guide: '试行前可以先约定变化多大才算值得继续，比如用一段清楚的判断标准说明“达到什么结果就保留”。场次结束后按同一标准核对，把达到、接近和偏离目标的结果分别记下来。下一轮讨论时，就能依据事前约定判断效果。'
  },
  {
    id: 'review',
    covered: /复[盘核查]|回顾|复评|回访|复测|跟踪|追踪|后续评估|回访调查|小结|经验|总结|剖析|复用|分析报告|执行报告|改进清单|保留.{0,12}(?:措施|做法|建议)|调整.{0,10}(?:后续|下一轮|第二轮)|下一轮|复验|再次试行/,
    guide: '讲座结束后安排一次简短复盘，把原先的预期、实际记录和接下来的决定写在一张表里。按场次注明哪些判断已有数据支撑、哪些还需要下一场补证，并标出暂时无法判断的情况。这样新一轮推广能直接接上这次的分析。'
  }
];

function receiverFeedbackSentences(text) {
  return (text.match(/[^。！？\n]+[。！？]?/g) || [])
    .map(sentence => sentence.trim().replace(/^\*+|\*+$/g, '').trim())
    .filter(Boolean);
}

function receiverBriefPraise(text) {
  const sentences = receiverFeedbackSentences(text);
  let result = '';
  for (const sentence of sentences) {
    if (result.length + sentence.length <= 120) {
      result += sentence;
      if (result.length >= 85) break;
      continue;
    }
    if (result.length >= 75) break;
    const clauses = sentence.match(/[^，：；]+[，：；]?/g) || [];
    for (const clause of clauses) {
      if (result.length + clause.length > 119) break;
      result += clause;
    }
    break;
  }
  if (!result) return text.slice(0, 119).trimEnd() + '…';
  return result.replace(/[，：；]$/, '。');
}

function receiverFeedbackCopy(text, proposal) {
  const hasConcretePlan = /讲座|报名|签到|到场|推广|宣传|渠道|提醒|选题|高频|受众|参与者|参与人数|留存/.test(proposal) &&
    /比较|对比|分析|统[计筹]|记录|观察|分[组层群]|按|汇总|匹配|关联|检查|发送|推送|计算|调整|汇集|梳理|每次|挑选|优先|邀请|提醒|发布|统计|评估|增加|减少|公开|开展|扩大|招募|报名表|签到表/.test(proposal);
  if (!hasConcretePlan) {
    return [
      '目前的表述可以作为开头，具体的数据用法、推广措施和成效判断还需要展开。比如先写出你最想解决的一个参与问题，再补一句你手头已有哪种记录。等方案里能找到这两点，就有了评价设计亮点的依据。',
      '可以围绕一个具体的讲座场景写方案。先说明希望触达哪类同学，再选一项自己能执行的做法，并说清为什么这项做法对这类人有帮助。把对象和理由写在一起，比只说要加强推广更容易判断方向是否合适。',
      '可以先用一场你熟悉的活动做例子，列出计划执行的时间、要收集的记录和事后要观察的一项变化。写完后顺着执行顺序读一遍，看看另一位同学能否按这个写法完成试行，并用同样的办法整理结果。'
    ];
  }

  const headings = /【(方案亮点|优化建议|实施路径|做得好的|可改进的|下一步)】\s*[：:]?\s*/;
  const parts = text.split(headings);
  const paragraphs = text.split(/\n+/).map(paragraph => paragraph.trim()).filter(Boolean);
  const structured = parts.length === 7 && /方案亮点|做得好的/.test(parts[1]);
  const praise = structured ? parts[2].trim() : paragraphs.slice(0, 2).join('\n');
  // Treat even indirect ideas in the AI's reading as covered. An extra
  // suggestion is more helpful when it advances a different part of the plan.
  const existing = `${proposal}\n${praise}`;
  const gaps = receiverFeedbackTopics.filter(topic => !topic.covered.test(existing));
  const improvement = gaps[0];

  // Use the AI's advice to prioritize a gap. Render the matched teaching
  // topic so an unstructured sentence cannot reintroduce covered advice.
  const advice = (structured ? parts[6] : paragraphs.length >= 3 ? paragraphs.at(-1) : '').trim();
  const implementable = ['pilot', 'delivery', 'quality', 'review', 'measurementWindow']
    .map(id => gaps.find(topic => topic.id === id))
    .filter(topic => topic && topic !== improvement);
  const next = implementable.find(topic => topic.covered.test(advice)) || implementable[0] || gaps[1];

  return [
    receiverBriefPraise(praise || text),
    improvement?.guide || '现有方案已涵盖本练习关注的各项要点，目前没有需要另外补充的设计环节。',
    next?.guide || '现有方案已给出执行安排，可以按方案推进。'
  ];
}

window.createReceiverApplication = function createReceiverApplication(root) {
  const form = root.querySelector('#application-form');
  const input = root.querySelector('#application-input');
  const feedback = root.querySelector('#application-feedback');
  const answer = root.querySelector('#application-answer');
  const send = root.querySelector('#application-send');
  const status = root.querySelector('#application-status');
  const offline = window.location.protocol === 'file:';
  let busy = false;
  let completed = false;

  if (offline) {
    root.querySelector('#application-offline').hidden = false;
    send.hidden = true;
  }

  function refresh() {
    if (offline) return;
    send.disabled = busy || completed || !input.value.trim();
  }

  form.addEventListener('submit', async event => {
    event.preventDefault();
    const question = input.value.trim();
    if (offline || busy || completed || !question || question.length > input.maxLength) return;
    busy = true;
    input.readOnly = true;
    refresh();
    status.textContent = 'AI 正在阅读你的方案……';
    try {
      const response = await fetch('/api/research-qa', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {'Content-Type':'application/json','Accept':'application/json'},
        // An empty array selects coaching mode without attaching course observations.
        body: JSON.stringify({question, receiverApplication:[]}),
        signal: AbortSignal.timeout(55000)
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || '暂时无法获取 AI 反馈。');
      if (payload.mode !== 'receiver-application' || typeof payload.answer !== 'string' || !payload.answer.trim()) {
        throw new Error('未收到完整反馈，请重新提交。');
      }
      answer.replaceChildren(...receiverFeedbackCopy(payload.answer.trim(), question).map((text, index) => {
        const section = answer.ownerDocument.createElement('section');
        const heading = answer.ownerDocument.createElement('h4');
        const paragraph = answer.ownerDocument.createElement('p');
        heading.textContent = `【${receiverFeedbackHeadings[index]}】`;
        paragraph.textContent = text;
        section.append(heading, paragraph);
        return section;
      }));
      completed = true;
      feedback.hidden = false;
      send.hidden = true;
      status.textContent = '';
      feedback.focus();
    } catch (error) {
      status.textContent = error.name === 'TimeoutError' || error instanceof SyntaxError || error instanceof TypeError
        ? '暂时无法获取 AI 反馈。你的方案仍在输入框中，可再次提交。'
        : error.message;
    } finally {
      busy = false;
      input.readOnly = completed;
      refresh();
    }
  });
  input.addEventListener('input', refresh);
  refresh();
};
