/* Read an event log and an optional enrolment list entirely in the browser. */
(() => {
  'use strict';

  const MAX_FILE = 20 * 1024 * 1024;
  const MAX_RECORDS = 200000;
  const books = new WeakMap();
  const aliases = {
    receiver: ['接收者编号', 'receiver_id'],
    date: ['日期', 'date'],
    resource: ['资源编号', 'resource_id'],
    count: ['接收次数', 'count']
  };
  const templates = {
    events: '接收者编号,日期,资源编号,接收次数\r\nR01,2025-01-01,A,2\r\nR01,2025-01-02,B,1\r\nR02,2025-01-29,A,1\r\n',
    roster: '接收者编号\r\nR01\r\nR02\r\nR03\r\n'
  };

  function fileType(file) {
    if (!file || typeof file.arrayBuffer !== 'function') throw new Error('请选择 CSV 或 XLSX 文件。');
    if (file.size > MAX_FILE) throw new Error('单个文件最多支持 20 MB。');
    const type = (file.name || '').split('.').pop().toLowerCase();
    if (!['csv', 'xlsx'].includes(type)) throw new Error('请将文件保存为 UTF-8 CSV 或 .xlsx 工作簿。');
    return type;
  }

  function workbook(file) {
    if (!books.has(file)) {
      if (typeof LabXlsx === 'undefined') throw new Error('Excel 组件尚未就绪，请刷新页面或导入 CSV。');
      books.set(file, LabXlsx.open(file));
    }
    return books.get(file);
  }

  async function sheets(file) {
    if (fileType(file) === 'csv') return [];
    return (await workbook(file)).sheetNames.slice();
  }

  // Keep the original line numbers for useful feedback. Quoted fields may contain commas or newlines.
  function csvGrid(text) {
    const rows = [], rowNumbers = [];
    let row = [], cell = '', inQuotes = false, quoteClosed = false, line = 1, firstLine = 1;
    const finishCell = () => {
      row.push(cell);
      if (row.length > 512) throw new Error('CSV 最多支持 512 列。');
      cell = '';
      quoteClosed = false;
    };
    const finishRow = () => {
      finishCell();
      if (row.some(value => value.trim() !== '')) {
        rows.push(row);
        rowNumbers.push(firstLine);
        if (rows.length > MAX_RECORDS + 1) throw new Error('每份文件最多支持 20 万条记录。');
      }
      row = [];
    };
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (c === '"') {
        if (inQuotes && text[i + 1] === '"') { cell += '"'; i++; }
        else if (inQuotes) { inQuotes = false; quoteClosed = true; }
        else if (!cell && !quoteClosed) inQuotes = true;
        else throw new Error('CSV 第 ' + line + ' 行的双引号格式有误。');
      } else if (c === '\n' || c === '\r') {
        if (c === '\r' && text[i + 1] === '\n') i++;
        if (inQuotes) cell += '\n';
        else { finishRow(); firstLine = line + 1; }
        line++;
      } else if (inQuotes) cell += c;
      else if (c === ',') finishCell();
      else if (quoteClosed) throw new Error('CSV 第 ' + line + ' 行的结束引号后应为逗号或换行。');
      else cell += c;
    }
    if (inQuotes) throw new Error('CSV 第 ' + firstLine + ' 行的引号未闭合。');
    finishRow();
    return {rows, rowNumbers};
  }

  async function grid(file, sheet) {
    if (fileType(file) === 'csv') {
      const bytes = await file.arrayBuffer();
      let csv;
      try { csv = new TextDecoder('utf-8', {fatal:true}).decode(bytes); }
      catch { throw new Error('CSV 编码无法读取，请选择“CSV UTF-8”格式另存。'); }
      return csvGrid(csv);
    }
    const book = await workbook(file);
    const names = sheet ? [sheet] : book.sheetNames;
    for (const name of names) {
      const result = book.readSheet(name);
      if (!result.rows.length) continue;
      if (result.info.formulaMissing || result.info.errorCells) {
        throw new Error('工作表含错误单元格或未保存结果的公式，请修正后再导入。');
      }
      return result;
    }
    throw new Error('工作表为空，请选择含列名与记录的工作表。');
  }

  function columns(table, fields, label) {
    if (!table.rows.length) throw new Error(label + '为空，请保留模板的列名。');
    const header = table.rows[0].map(value => value.trim().toLowerCase());
    const indices = {};
    for (const field of fields) {
      const matches = header.map((name, i) => aliases[field].includes(name) ? i : -1).filter(i => i !== -1);
      if (matches.length !== 1) {
        const hint = field === 'receiver' ? '。按人汇总需要一致的匿名接收者编号' : '';
        throw new Error(label + (matches.length ? '重复列' : '缺少列') + '“' + aliases[field][0] + '”' + hint + '。');
      }
      indices[field] = matches[0];
    }
    return indices;
  }

  function identifier(value, label) {
    const id = (value || '').trim();
    if (!id || id.length > 256 || /[\u0000-\u001f]/.test(id)) throw new Error(label + '需要有效编号（1 至 256 个字符）。');
    return id;
  }

  function dayOf(value, label) {
    const s = (value || '').trim();
    const millis = /^\d{4}-\d{2}-\d{2}$/.test(s) ? Date.parse(s + 'T00:00:00Z') : NaN;
    if (!Number.isFinite(millis) || new Date(millis).toISOString().slice(0,10) !== s) {
      throw new Error(label + '须填写有效日期，格式为 YYYY-MM-DD。');
    }
    return millis / 86400000;
  }

  function newPeriod() {
    return {clicks:0, days:new Set(), resources:new Set()};
  }

  function personsFrom(table) {
    const col = columns(table, ['receiver'], '接收者名单').receiver;
    const persons = new Map();
    for (let i = 1; i < table.rows.length; i++) {
      const label = '名单第 ' + table.rowNumbers[i] + ' 行';
      const id = identifier(table.rows[i][col], label);
      if (persons.has(id)) throw new Error(label + '重复。名单中每位接收者只列一次。');
      persons.set(id, [newPeriod(), newPeriod()]);
    }
    if (!persons.size) throw new Error('接收者名单仅有表头，请添加接收者编号。');
    return persons;
  }

  function combinedSize(a, b) {
    let size = a.size;
    for (const item of b) if (!a.has(item)) size++;
    return size;
  }

  async function load({eventsFile, rosterFile, startDate, eventsSheet, rosterSheet}) {
    const start = dayOf(startDate, '观察起始日');
    const events = await grid(eventsFile, eventsSheet);
    const cols = columns(events, ['receiver','date','resource','count'], '接收事件表');
    const persons = rosterFile ? personsFrom(await grid(rosterFile, rosterSheet)) : new Map();
    let total = 0, usedRows = 0;
    for (let i = 1; i < events.rows.length; i++) {
      const row = events.rows[i];
      const label = '事件表第 ' + events.rowNumbers[i] + ' 行';
      if (row.length > events.rows[0].length) throw new Error(label + '的列数超过表头，请检查分隔符。');
      const id = identifier(row[cols.receiver], label + '接收者');
      const resource = identifier(row[cols.resource], label + '资源');
      const relative = dayOf(row[cols.date], label + '日期') - start;
      const rawCount = (row[cols.count] || '').trim();
      const clicks = Number(rawCount);
      if (!/^\d+$/.test(rawCount) || !Number.isSafeInteger(clicks)) throw new Error(label + '的接收次数须为非负整数。');
      if (!persons.has(id)) {
        if (rosterFile) throw new Error(label + '的接收者未列入名单。请核对两份文件的编号，包括前导零。');
        persons.set(id, [newPeriod(), newPeriod()]);
      }
      if (relative < 0 || relative >= 56 || !clicks) continue;
      total += clicks;
      if (!Number.isSafeInteger(total)) throw new Error('接收次数累计超过可精确计算的范围。');
      const period = persons.get(id)[relative < 28 ? 0 : 1];
      period.clicks += clicks;
      period.days.add(relative);
      period.resources.add(resource);
      usedRows++;
    }
    if (!persons.size) throw new Error('事件表没有接收者。若窗口内无人接收，请一并提供接收者名单。');
    const students = Array.from(persons.values(), ([a, b]) => [
      a.clicks, a.days.size, a.resources.size,
      b.clicks, b.days.size, b.resources.size,
      a.clicks + b.clicks, a.days.size + b.days.size, combinedSize(a.resources,b.resources)
    ]);
    // Only count vectors leave this function. Remove input order as a link back to individual records.
    students.sort((a, b) => {
      for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] - b[i];
      return 0;
    });
    return {students, startDate, sourceLabel:'本地接收事件表',
      population:rosterFile ? '名单中的全体接收者，含零记录者' : '整份事件表出现过的接收者，含仅在窗口外出现者；名单外人数未知',
      eventRows:events.rows.length - 1, positiveRowsInWindow:usedRows};
  }

  window.ReceiverImport = {load, sheets, templates};
})();
