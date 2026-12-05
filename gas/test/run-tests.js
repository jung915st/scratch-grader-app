// 以 Node 模擬 Apps Script 服務測試後端邏輯：node test/run-tests.js
// 不需要網路與 Google 帳號；tools/deploy.sh 會在上傳前執行。
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const ROOT = path.join(__dirname, '..');
let passed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log('ok   ' + name); }
  catch (e) { console.error('FAIL ' + name + '\n     ' + (e && e.stack || e)); process.exitCode = 1; }
}

/* ---------- 假的 Apps Script 環境 ---------- */
function makeEnv() {
  const props = {};
  const env = { lastFetch: null, fetchReply: null, sheets: [], sent: [] };
  function Sheet(name) { this.name = name; this.data = []; }
  Sheet.prototype = {
    getLastRow() { return this.data.length; }, getMaxRows() { return 1000; }, getSheetId() { return 7; },
    setName(n) { this.name = n; }, setFrozenRows() {}, clearContents() { this.data = []; },
    getDataRange() { const s = this; return { getValues: () => s.data.map((r) => r.slice()) }; },
    getRange(r, c, nr, nc) {
      const s = this;
      const fmt = { setNumberFormat() { return this; }, setFontWeight() { return this; } };
      if (typeof r === 'string') return fmt;
      return Object.assign(fmt, {
        setValues(v) { v.forEach((row, i) => { s.data[r - 1 + i] = s.data[r - 1 + i] || []; row.forEach((x, j) => { s.data[r - 1 + i][c - 1 + j] = x; }); }); return this; },
        getValues() { const out = []; for (let i = 0; i < nr; i++) { const row = []; for (let j = 0; j < nc; j++) { const v = (s.data[r - 1 + i] || [])[c - 1 + j]; row.push(v === undefined ? '' : v); } out.push(row); } return out; }
      });
    },
    appendRow(row) { this.data.push(row); }
  };
  env.sheets.push(new Sheet('Sheet1'));
  const ss = {
    getId: () => 'ss1', getUrl: () => 'https://docs.google.com/spreadsheets/d/ss1/edit', getSheets: () => env.sheets,
    getSheetByName: (n) => env.sheets.find((s) => s.name === n) || null,
    insertSheet: (n) => { const s = new Sheet(n); env.sheets.push(s); return s; }
  };
  const ctx = {
    console, JSON, Math, Date,
    PropertiesService: { getUserProperties: () => ({ getProperty: (k) => (k in props ? props[k] : null), setProperty: (k, v) => { props[k] = v; }, deleteProperty: (k) => { delete props[k]; } }) },
    SpreadsheetApp: { create: () => ss, openById: () => ss },
    UrlFetchApp: { fetch: (url, o) => { env.lastFetch = { url, body: o.payload ? JSON.parse(o.payload) : null }; return env.fetchReply(url, o); } },
    Utilities: { formatDate: () => '+08:00', sleep: () => {} },
    Session: { getScriptTimeZone: () => 'Asia/Taipei' },
    MailApp: { getRemainingDailyQuota: () => 100, sendEmail: (m) => env.sent.push(m) }
  };
  vm.createContext(ctx);
  for (const f of ['Features', 'Settings', 'Gemini', 'Classroom', 'Records', 'Mail']) {
    vm.runInContext(fs.readFileSync(path.join(ROOT, f + '.gs'), 'utf8'), ctx, { filename: f + '.gs' });
  }
  env.ctx = ctx; env.props = props;
  env.fn = (name) => vm.runInContext(name, ctx);
  return env;
}

/* ---------- 測試用 Scratch 專案（自製，不含學生資料） ---------- */
function fixtureProject() {
  return {
    targets: [
      { isStage: true, name: 'Stage', variables: { v1: ['時間', 60], v2: ['分數', 0] }, lists: {}, broadcasts: {},
        costumes: [{}, {}], sounds: [{}],
        blocks: {
          s1: { opcode: 'event_whenflagclicked', next: 's2', parent: null, topLevel: true, inputs: {}, fields: {} },
          s2: { opcode: 'data_setvariableto', next: 's3', parent: 's1', inputs: { VALUE: [1, [10, '60']] }, fields: { VARIABLE: ['時間', 'v1'] } },
          s3: { opcode: 'control_forever', next: null, parent: 's2', inputs: { SUBSTACK: [2, 's4'] }, fields: {} },
          s4: { opcode: 'control_wait', next: 's5', parent: 's3', inputs: { DURATION: [1, [5, '1']] }, fields: {} },
          s5: { opcode: 'data_changevariableby', next: null, parent: 's4', inputs: { VALUE: [1, [4, '-1']] }, fields: { VARIABLE: ['時間', 'v1'] } }
        } },
      { isStage: false, name: '貓', variables: {}, lists: {}, costumes: [{}, {}], sounds: [{}],
        blocks: {
          c1: { opcode: 'event_whenflagclicked', next: 'c2', parent: null, topLevel: true, inputs: {}, fields: {} },
          c2: { opcode: 'control_forever', next: null, parent: 'c1', inputs: { SUBSTACK: [2, 'c3'] }, fields: {} },
          c3: { opcode: 'control_if', next: null, parent: 'c2', inputs: { CONDITION: [2, 'c4'], SUBSTACK: [2, 'c6'] }, fields: {} },
          c4: { opcode: 'sensing_keypressed', next: null, parent: 'c3', inputs: { KEY_OPTION: [1, 'c5'] }, fields: {} },
          c5: { opcode: 'sensing_keyoptions', next: null, parent: 'c4', shadow: true, inputs: {}, fields: { KEY_OPTION: ['right arrow', null] } },
          c6: { opcode: 'motion_changexby', next: 'c7', parent: 'c3', inputs: { DX: [1, [4, '10']] }, fields: {} },
          c7: { opcode: 'looks_nextcostume', next: null, parent: 'c6', inputs: {}, fields: {} },
          c8: { opcode: 'operator_equals', next: null, parent: null, topLevel: true, inputs: { OPERAND1: [3, [12, '時間', 'v1'], [10, '']], OPERAND2: [1, [10, '0']] }, fields: {} }
        } },
      { isStage: false, name: '球', variables: {}, lists: {}, costumes: [{}], sounds: [],
        blocks: {
          b1: { opcode: 'event_whenflagclicked', next: 'b2', parent: null, topLevel: true, inputs: {}, fields: {} },
          b2: { opcode: 'control_forever', next: null, parent: 'b1', inputs: { SUBSTACK: [2, 'b3'] }, fields: {} },
          b3: { opcode: 'motion_glideto', next: 'b5', parent: 'b2', inputs: { SECS: [1, [4, '1']], TO: [1, 'b4'] }, fields: {} },
          b4: { opcode: 'motion_glideto_menu', next: null, parent: 'b3', shadow: true, inputs: {}, fields: { TO: ['_random_', null] } },
          b5: { opcode: 'control_if', next: null, parent: 'b3', inputs: { CONDITION: [2, 'b6'], SUBSTACK: [2, 'b8'] }, fields: {} },
          b6: { opcode: 'sensing_touchingobject', next: null, parent: 'b5', inputs: { TOUCHINGOBJECTMENU: [1, 'b7'] }, fields: {} },
          b7: { opcode: 'sensing_touchingobjectmenu', next: null, parent: 'b6', shadow: true, inputs: {}, fields: { TOUCHINGOBJECTMENU: ['貓', null] } },
          b8: { opcode: 'data_changevariableby', next: null, parent: 'b5', inputs: { VALUE: [1, [4, '1']] }, fields: { VARIABLE: ['分數', 'v2'] } }
        } },
      { isStage: false, name: '空角色', variables: {}, lists: {}, costumes: [{}], sounds: [], blocks: {} }
    ],
    extensions: []
  };
}

/* ---------- Features ---------- */
test('extractFeatures 統計與訊號', () => {
  const env = makeEnv();
  const f = env.fn('extractFeatures')(fixtureProject());
  assert.strictEqual(f.summary.sprites.length, 3);
  assert.strictEqual(f.summary.stage.backdrops, 2);
  assert.ok(f.signals.keyPolling.includes('right arrow'), '迴圈中偵測按鍵');
  assert.ok(f.signals.randomMotion.includes('球'), '隨機移動');
  assert.deepStrictEqual(JSON.parse(JSON.stringify(f.signals.touching)), [{ sprite: '球', target: '貓' }]);
  assert.strictEqual(f.signals.countdownLoop, true, '迴圈倒數');
  assert.strictEqual(f.signals.costumeSwitchInIf, 1);
  assert.deepStrictEqual(Array.from(f.signals.emptySprites), ['空角色']);
});

test('虛擬碼呈現巢狀與學生接上的積木（[3, 積木, 預設值]）', () => {
  const env = makeEnv();
  const t = env.fn('extractFeatures')(fixtureProject()).scriptText;
  assert.ok(t.includes('control_if(<sensing_keypressed(right arrow)>)'), t);
  assert.ok(t.includes('operator_equals([時間], 0)'), t);
  assert.ok(/control_forever\n\s+control_wait\(1\)/.test(t), t);
});

test('虛擬碼超過長度會截斷', () => {
  const env = makeEnv();
  const t = env.fn('extractFeatures')(fixtureProject(), { textLimit: 120 }).scriptText;
  assert.ok(t.includes('省略'), t);
});

/* ---------- Gemini ---------- */
const RUBRIC = { title: '接球', criteria: [{ name: '角色控制', max: 20 }, { name: '計分', max: 10 }] };

test('Gemini 回應整理：略過 thought、去除 code fence、分數限制範圍', () => {
  const env = makeEnv();
  env.props.GEMINI_API_KEY = 'k';
  env.fetchReply = () => ({ getResponseCode: () => 200, getContentText: () => JSON.stringify({ candidates: [{ content: { parts: [
    { text: '思考中', thought: true },
    { text: '```json\n{"criteria":[{"name":"角色控制","score":25,"reason":"方向鍵"},{"name":"計分","score":-2,"reason":"無"}],"comment":"很棒","teacherNote":""}\n```' }
  ] } }] }) });
  const r = env.fn('gradeWithGemini_')(env.fn('extractFeatures')(fixtureProject()), RUBRIC, 'S01', '');
  assert.deepStrictEqual(r.criteria.map((c) => c.score), [20, 0]);
  assert.strictEqual(r.total, 20);
  assert.strictEqual(r.comment, '很棒');
  const prompt = env.lastFetch.body.contents[0].parts[0].text;
  assert.ok(prompt.includes('S01') && !prompt.includes('@'), '只送代號');
  assert.ok(/models\/gemini-3\.6-flash:generateContent$/.test(env.lastFetch.url));
});

test('Gemini 429 會重試', () => {
  const env = makeEnv();
  env.props.GEMINI_API_KEY = 'k';
  let n = 0;
  env.fetchReply = () => (++n < 2
    ? { getResponseCode: () => 429, getContentText: () => 'busy' }
    : { getResponseCode: () => 200, getContentText: () => JSON.stringify({ candidates: [{ content: { parts: [{ text: '{"criteria":[],"comment":"c","teacherNote":""}' }] } }] }) });
  const r = env.fn('gradeWithGemini_')(env.fn('extractFeatures')(fixtureProject()), RUBRIC, 'S01', '');
  assert.strictEqual(n, 2);
  assert.strictEqual(r.total, 0);
});

test('沒有金鑰時提示設定', () => {
  const env = makeEnv();
  assert.throws(() => env.fn('getGeminiKey_')(), /尚未設定 Gemini/);
});

test('模型清單只列出支援 generateContent 的模型', () => {
  const env = makeEnv();
  env.props.GEMINI_API_KEY = 'k';
  env.fetchReply = () => ({ getResponseCode: () => 200, getContentText: () => JSON.stringify({ models: [
    { name: 'models/gemini-3.6-flash', displayName: 'Gemini 3.6 Flash', supportedGenerationMethods: ['generateContent'] },
    { name: 'models/text-embedding-005', supportedGenerationMethods: ['embedContent'] }] }) });
  const m = env.fn('listGeminiModels')();
  assert.deepStrictEqual(JSON.parse(JSON.stringify(m)), [{ id: 'gemini-3.6-flash', name: 'Gemini 3.6 Flash' }]);
});

/* ---------- Classroom 工具 ---------- */
test('截止時間由台北時間換算為 UTC', () => {
  const env = makeEnv();
  const d = JSON.parse(JSON.stringify(env.fn('toUtcDue_')('2026-12-20', '23:59')));
  assert.deepStrictEqual(d, { dueDate: { year: 2026, month: 12, day: 20 }, dueTime: { hours: 15, minutes: 59 } });
  const d2 = JSON.parse(JSON.stringify(env.fn('toUtcDue_')('2026-12-21', '07:00')));
  assert.deepStrictEqual(d2.dueDate, { year: 2026, month: 12, day: 20 });
});

test('非 App 建立的作業錯誤訊息', () => {
  const env = makeEnv();
  const msg = env.fn('friendlyError_')(new Error('@ProjectPermissionDenied The Developer Console project is not permitted to make this request.'));
  assert.ok(msg.includes('不是由本 App 建立'));
});

/* ---------- Records ---------- */
test('評分紀錄：儲存、量表改變後依名稱保留、讀回', () => {
  const env = makeEnv();
  const save = env.fn('saveResults'), load = env.fn('loadResults');
  const meta = { courseId: '812345678901', courseName: '6年1班', courseWorkId: '700000000001', title: '接球', maxPoints: 100,
    rubric: { criteria: [{ name: 'A', max: 10 }, { name: 'B', max: 10 }] } };
  save(meta, [
    { submissionId: 's1', name: '甲', scores: [8, 9], reasons: ['ra', 'rb'], total: 17, finalGrade: 17, comment: '好' },
    { submissionId: 's2', name: '乙', scores: [5, null], total: 5, finalGrade: 5 }
  ]);
  save(Object.assign({}, meta, { rubric: { criteria: [{ name: 'A', max: 10 }, { name: 'C', max: 5 }] } }), [
    { submissionId: 's2', name: '乙', scores: [6, 3], reasons: [], reasonsText: '舊理由', total: 9, finalGrade: 9 }
  ]);
  const res = JSON.parse(JSON.stringify(load('812345678901', '700000000001')));
  assert.strictEqual(Object.keys(res.rows).length, 2, '沒有重複列');
  assert.deepStrictEqual(res.rows.s1.scoreMap, { A: 8, C: null });
  assert.strictEqual(res.rows.s1.reasonsText, 'A：ra\nB：rb');
  assert.deepStrictEqual(res.rows.s2.scoreMap, { A: 6, C: 3 });
  assert.strictEqual(res.rows.s2.reasonsText, '舊理由', '保留先前理由');
  assert.deepStrictEqual(res.config.rubric.criteria.map((c) => c.name), ['A', 'C']);
});

/* ---------- Mail ---------- */
test('評語信件內容與寄送', () => {
  const env = makeEnv();
  env.props.MAIL_SIGNATURE = '資訊老師 敬上';
  const res = env.fn('sendComments')({ title: '接球', maxPoints: 100 }, [
    { submissionId: 's1', name: '小明', email: 'a@x', comment: '很棒', finalGrade: 88, criteria: [{ name: 'A', score: 8, max: 10 }] },
    { submissionId: 's2', name: '小華', email: '', comment: '好' }
  ]);
  assert.deepStrictEqual(res.map((r) => r.ok), [true, false]);
  assert.strictEqual(env.sent.length, 1);
  assert.ok(env.sent[0].body.includes('成績：88 / 100') && env.sent[0].body.includes('資訊老師 敬上'));
  assert.strictEqual(env.sent[0].subject, '【接球】老師的評語');
});

console.log('\n' + passed + ' passed' + (process.exitCode ? ', some FAILED' : ''));
