'use strict';

const receiverFeedbackHeadings = ['做得好的', '可改进的', '下一步'];
const receiverMetricFamilies = [
  /(?:新(?:增|到场|加入)?的?(?:参与者|听众|到场者|参加者|用户)|(?:首次|初次)(?:到场|参与|参加)|拉新)[^，、。；\n]{0,8}(?:占比|比例|比重|率)/,
  /(?:(?:第二次|二次|再次|重复|两次)(?:到场|参与|参加)|复访|回访|回流)[^，、。；\n]{0,8}(?:占比|比例|比重|率)/
];

function receiverFeedbackSentences(text) {
  return (text.match(/[^。！？\n]+[。！？]?/g) || [])
    .map(sentence => sentence.trim().replace(/^\*+|\*+$/g, '').trim())
    .filter(Boolean);
}

function receiverBriefPraise(text) {
  const sentence = receiverFeedbackSentences(text)[0] || text.trim();
  if (sentence.length <= 100) return sentence;
  const end = Math.max(sentence.lastIndexOf('，', 99), sentence.lastIndexOf('；', 99));
  return end >= 45 ? `${sentence.slice(0, end)}。` : `${sentence.slice(0, 99)}…`;
}

function receiverFeedbackGuide(proposal) {
  if (!/报名.{0,18}签到|签到.{0,18}报名|参与者编号|同一.{0,4}编号/s.test(proposal)) {
    return ['补充报名记录和签到记录怎样对应到同一位参与者。', '先选一场讲座，试着按参与者编号把报名和签到记录合在一起。'];
  }
  if (!/分[组为成类]|两组|前\s*\d+\s*[%％]|高频|低频|常客|新老|新旧/.test(proposal)) {
    return ['写清你想比较哪两类参与者，以及怎样把人分到两组。', '先按到场次数排一遍，再确定对比哪些参与者。'];
  }
  if (!/宣传|推送|调整|短信|邀请|提醒|渠道|选题|试行|测试/.test(proposal)) {
    return ['把观察到的参与者差别和一项推广措施对应起来。', '先选一个结果，写下看到这个结果时你会做什么。'];
  }
  if (!/指标|占比|比例|比重|检验|评估|到场率|复访率|判断.{0,8}(?:效果|有效)/.test(proposal)) {
    return ['加一句你会观察什么变化来判断措施是否有效。', '试行前记下本期的数据，便于和下一期对照。'];
  }
  if (!/前后|改动前|推广前|历史基准|基线|对照|测试组|同期/.test(proposal)) {
    return ['补充一个和推广之后比较的基准，例如以往主题相近的场次。', '下一期先试一项调整，便于回头判断变化和哪项措施有关。'];
  }
  return ['先约定变化多大才算达到了目标，便于统一判断。', '试行结束后，记录哪项做法值得保留，以及判断的依据。'];
}

function receiverFeedbackCopy(text, proposal) {
  const parts = text.split(/【(做得好的|可改进的|下一步)】\s*[：:]?\s*/);
  const structured = receiverFeedbackHeadings.every((heading, index) => parts[index * 2 + 1] === heading);
  const paragraphs = text.split(/\n+/).map(paragraph => paragraph.trim()).filter(Boolean);
  const [improvement, next] = receiverFeedbackGuide(proposal);
  const metricNames = proposal.match(/[\u3400-\u9fff]{2,10}(?:占比|比例|比重|率|中位数|均值)/g) || [];
  function repeatsMetric(sentence) {
    return receiverMetricFamilies.some(metric => metric.test(proposal) && metric.test(sentence)) ||
      metricNames.some(name => sentence.includes(name) || sentence.includes(name.slice(-4)));
  }
  function freshSuggestion(section) {
    const sentences = receiverFeedbackSentences(section);
    return sentences.find(sentence => sentence.length <= 100 && !repeatsMetric(sentence)) || '';
  }
  const closingSentences = receiverFeedbackSentences(paragraphs.at(-1) || '');
  const legacySuggestion = closingSentences.slice(paragraphs.length === 1 ? 1 : 0)
    .find(sentence => sentence.length <= 100 && !repeatsMetric(sentence) &&
      /(?:^|[，。；： ])(?:实际推广时|实施时|试行时|建议|不妨|可先|最好|先|优先|务必|需要|应当|避免|试着|同时|可在)/.test(sentence));
  const revision = (structured && freshSuggestion(parts[4])) || improvement;
  const action = structured ? freshSuggestion(parts[6]) : legacySuggestion;
  return [receiverBriefPraise((structured && parts[2].trim()) || paragraphs[0] || text),
    revision, action && action !== revision ? action : next];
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
