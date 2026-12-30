// 以 Node 模擬 Apps Script 服務測試後端邏輯：node test/run-tests.js
// 不需要網路與 Google 帳號；tools/deploy.sh 會在上傳前執行。
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');
const crypto = require('crypto');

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
    appendRow(row) { this.data.push(row); },
    deleteRow(r) { this.data.splice(r - 1, 1); }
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
    Utilities: {
      formatDate: () => '+08:00', sleep: () => {}, DigestAlgorithm: { SHA_256: 1 }, Charset: { UTF_8: 1 },
      computeDigest: (a, text) => Array.from(crypto.createHash('sha256').update(text, 'utf8').digest()).map((b) => (b > 127 ? b - 256 : b)), // 與 Apps Script 相同，回傳有號位元組
      base64Decode: (b64) => b64, newBlob: (data) => ({ data, setContentType() {} }),
      unzip: (blob) => [{ getName: () => 'project.json', getDataAsString: () => blob.data }]
    },
    ScriptApp: { getOAuthToken: () => 'tok' },
    Session: { getScriptTimeZone: () => 'Asia/Taipei' },
    MailApp: { getRemainingDailyQuota: () => 100, sendEmail: (m) => env.sent.push(m) }
  };
  vm.createContext(ctx);
  for (const f of ['Features', 'Docs', 'Demo', 'Presets', 'RubricHelper', 'Settings', 'Gemini', 'Classroom', 'Records', 'Mail', 'Code']) {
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

test('評分歷程：重新評分時保留舊版本，內容沒變的重存不記錄', () => {
  const env = makeEnv();
  const save = env.fn('saveResults');
  const meta = { courseId: '875523692754', courseName: '6年4班', courseWorkId: '892574194205', title: '小遊戲', maxPoints: 100,
    rubric: { criteria: [{ name: 'A', max: 10 }, { name: 'B', max: 10 }] } };
  save(meta, [
    { submissionId: 's1', name: '甲', scores: [8, 9], total: 17, finalGrade: 17, comment: '第一次' },
    { submissionId: 's2', name: '乙', scores: [5, 5], total: 10, finalGrade: 10, comment: '乙' }
  ]);
  let r = save(meta, [{ submissionId: 's1', name: '甲', scores: [8, 9], total: 17, finalGrade: 17, comment: '第一次', gradeStatus: '草稿 17' }]);
  assert.strictEqual(r.archived, 0, '只改寫入狀態不算重新評分');
  assert.strictEqual(env.ctx.SpreadsheetApp.openById().getSheetByName('評分歷程'), null);
  r = save(meta, [{ submissionId: 's1', name: '甲', scores: [10, 10], total: 20, finalGrade: 20, comment: '重交後' }]);
  assert.strictEqual(r.archived, 1);
  const hist = env.ctx.SpreadsheetApp.openById().getSheetByName('評分歷程').data;
  assert.strictEqual(hist.length, 2);
  const row = {}; hist[0].forEach((h, j) => { row[h] = hist[1][j]; });
  assert.strictEqual(row['學生'], '甲');
  assert.strictEqual(row['給學生的評語'], '第一次');
  assert.strictEqual(row['各項分數'], 'A：8\nB：9');
  assert.strictEqual(row['成績寫入'], '草稿 17');
  assert.strictEqual(row['班級ID'], '875523692754');
  // 全班其他學生仍在
  const res = JSON.parse(JSON.stringify(env.fn('loadResults')('875523692754', '892574194205')));
  assert.deepStrictEqual(Object.keys(res.rows).sort(), ['s1', 's2']);
  assert.strictEqual(res.rows.s1.comment, '重交後');
  const h = JSON.parse(JSON.stringify(env.fn('loadHistory')('875523692754', '892574194205', 's1')));
  assert.strictEqual(h.length, 1);
  assert.strictEqual(h[0]['最終成績'], 17);
  assert.strictEqual(env.fn('loadHistory')('875523692754', '892574194205', 's2').length, 0);
});

test('量表庫：搬入舊量表、存入、同名詢問、覆蓋、整份刪除', () => {
  const env = makeEnv();
  env.fn('saveAssignmentConfig')({ courseId: 'c1', courseName: '6年1班', courseWorkId: 'w1', title: '小遊戲', maxPoints: 100,
    rubric: { criteria: [{ name: 'A', max: 10 }] } });
  env.fn('saveAssignmentConfig')({ courseId: 'c2', courseName: '6年2班', courseWorkId: 'w2', title: '小遊戲', maxPoints: 100,
    rubric: { criteria: [{ name: 'A', max: 10 }] } });
  env.fn('saveAssignmentConfig')({ courseId: 'c3', courseName: '6年3班', courseWorkId: 'w3', title: '小遊戲', maxPoints: 100,
    rubric: { criteria: [{ name: 'B', max: 5 }] } });
  let list = JSON.parse(JSON.stringify(env.fn('listSavedRubrics')()));
  assert.deepStrictEqual(list.map((x) => x.name), ['小遊戲', '小遊戲（2）'], '舊量表去重後搬入，同名加編號');
  let r = env.fn('saveRubricToLibrary')('動畫', { criteria: [{ name: '劇情', max: 5, target: 'doc' }] }, false);
  assert.ok(r.ok);
  r = env.fn('saveRubricToLibrary')('動畫', { criteria: [{ name: '劇情', max: 10 }] }, false);
  assert.ok(r.exists, '同名先詢問');
  r = JSON.parse(JSON.stringify(env.fn('saveRubricToLibrary')('動畫', { criteria: [{ name: '劇情', max: 10 }] }, true)));
  assert.strictEqual(r.list.find((x) => x.name === '動畫').rubric.criteria[0].max, 10);
  list = JSON.parse(JSON.stringify(env.fn('deleteSavedRubric')('小遊戲')));
  assert.deepStrictEqual(list.map((x) => x.name), ['小遊戲（2）', '動畫']);
  // 刪除後不會因為作業設定又跑回來
  assert.deepStrictEqual(JSON.parse(JSON.stringify(env.fn('listSavedRubrics')())).map((x) => x.name), ['小遊戲（2）', '動畫']);
  assert.ok(env.fn('getAssignmentConfig')('c1', 'w1').rubric, '作業設定不受影響');
  assert.throws(() => env.fn('saveRubricToLibrary')('', { criteria: [{ name: 'x', max: 1 }] }, false));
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

/* ---------- 程式說明文件（自製的 document.xml 片段，不含學生資料） ---------- */
const W = (body) => '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="w"><w:body>' + body + '</w:body></w:document>';
const P = (t) => '<w:p><w:r><w:t xml:space="preserve">' + t + '</w:t></w:r></w:p>';
const CELL = (...ps) => '<w:tc>' + ps.join('') + '</w:tc>';
const ROW = (...cs) => '<w:tr>' + cs.join('') + '</w:tr>';
const TBL = (...rs) => '<w:tbl>' + rs.join('') + '</w:tbl>';
const IMG = (rid) => '<w:p><w:r><mc:AlternateContent><mc:Choice><w:drawing><a:blip r:embed="' + rid + '"/></w:drawing></mc:Choice>' +
  '<mc:Fallback><w:pict><v:imagedata r:id="' + rid + '"/></w:pict></mc:Fallback></mc:AlternateContent></w:r></w:p>';

function gameDoc(fill, example) {
  const f = (s) => fill ? s : '________';
  const form = TBL(ROW(CELL(P('題目: ' + (fill ? '接水果大作戰' : '')))), ROW(CELL(
    P('1.玩家在這個遊戲的目標是：' + f('')), fill ? P('在 60 秒內接住越多水果越好，分數到 30 分就過關。') : '',
    P('2.這個遊戲的規則條件及玩家任務挑戰是：'),
    P('任務一：' + f('用左右方向鍵移動籃子接住掉下來的水果')), P('規則一：' + f('接到水果加 1 分，接到炸彈扣 2 分')),
    P('任務二：' + f('躲開從天上掉下來的石頭')), P('規則二：' + f('碰到石頭三次遊戲結束')),
    P('3.這個遊戲中最有創意的設計是：' + f('水果會隨分數越掉越快，還有彩虹水果可以加 5 分'))
  )), ROW(CELL(
    P('二、在設計開發過程中，你做了哪些測試與修正?為什麼要做這些測試? (請勾選適合的選項並加以說明)'),
    P((fill ? '■' : '□') + '功能部份：' + f('原本水果碰到籃子沒有消失，會一直加分，我加上隱藏積木後就正常了')),
    P('□操作體驗：________'),
    P((fill ? '<w:sym w:font="Wingdings" w:char="F0FE"/>' : '□') + '可玩性：' + f('')),
    P('□其他(可自行發揮添加適合選項)')
  )), ROW(CELL(
    P('三、請為你的遊戲玩家撰寫一個簡單的說明書(請勾選適合的選項加以說明)'),
    P((fill ? '■' : '□') + '趣味性：' + f('水果種類很多，越玩越快很刺激')),
    P('□互動性：________'), P('□內容豐富：________'), P('□其他(可自行發揮添加適合選項)')
  )));
  return W(P('組別：□國小動畫　' + (fill ? '■' : '□') + '國小遊戲　□國中生活應用') + form + (example ? P('【範例】') + example : ''));
}

test('parseDocxXml：表格、勾選符號、文字方塊、圖片、略過 Fallback 與實體字元', () => {
  const env = makeEnv();
  const xml = W(P('A &amp; B') + '<w:p><w:r><w:sym w:font="Wingdings" w:char="F0FE"/><w:t>選項</w:t></w:r></w:p>' +
    TBL(ROW(CELL(P('任務一')), CELL(P('故事')), CELL(IMG('rId5')))) +
    '<w:p><w:r><w:t>流程</w:t></w:r><w:r><w:drawing><wps:wsp><wps:txbx><w:txbxContent>' + P('開始') + P('結束') + '</w:txbxContent></wps:txbx></wps:wsp></w:drawing></w:r></w:p>');
  const r = env.fn('parseDocxXml')(xml, env.fn('parseDocxRels')('<Relationships><Relationship Id="rId5" Type="image" Target="media/image1.png"/></Relationships>'));
  assert.strictEqual(r.blocks[0].text, 'A & B');
  assert.strictEqual(r.blocks[1].text, '☑選項');
  assert.deepStrictEqual(JSON.parse(JSON.stringify(r.blocks[2].rows)), [['任務一', '故事', '[圖1]']]);
  assert.strictEqual(r.images.length, 1, 'Fallback 中的同一張圖不重複計算');
  assert.strictEqual(r.images[0].target, 'media/image1.png');
  assert.strictEqual(r.blocks[3].text, '流程 〔圖形文字：開始 → 結束〕');
  assert.strictEqual(r.shapes, 1);
});

test('說明文件（遊戲組）：空白範本全部未填', () => {
  const env = makeEnv();
  const a = env.fn('analyzeDocument')(env.fn('parseDocxXml')(gameDoc(false)));
  assert.strictEqual(a.type, 'game');
  assert.strictEqual(a.groupChecked, false);
  assert.strictEqual(a.title, '');
  assert.ok(a.checks.filter((c) => c.ok).length <= 1, JSON.stringify(a.checks));
  assert.ok(a.stats.blanks > 5);
});

test('說明文件（遊戲組）：欄位擷取、勾選與說明是否一致、照抄範例', () => {
  const env = makeEnv();
  const xml = gameDoc(true, P('任務一：範例的任務內容寫在這裡讓學生參考，請不要照抄這段文字喔謝謝大家'));
  const a = JSON.parse(JSON.stringify(env.fn('analyzeDocument')(env.fn('parseDocxXml')(xml))));
  const field = (k) => a.fields.find((f) => f.key === k);
  assert.strictEqual(a.type, 'game');
  assert.strictEqual(a.groupChecked, true);
  assert.strictEqual(a.title, '接水果大作戰');
  assert.ok(field('goal').text.startsWith('在 60 秒內'), field('goal').text);
  assert.strictEqual(field('task一').text, '用左右方向鍵移動籃子接住掉下來的水果');
  assert.strictEqual(field('rule二').text, '碰到石頭三次遊戲結束');
  assert.strictEqual(field('test_func').checked, true);
  assert.strictEqual(field('test_play').checked, true, 'Wingdings 勾選框');
  assert.strictEqual(field('test_play').filled, false);
  assert.strictEqual(field('man_fun').text, '水果種類很多，越玩越快很刺激');
  assert.ok(!a.text.includes('範例的任務內容'), '範例內容不算學生寫的');
  const check = (l) => a.checks.find((c) => c.label === l);
  assert.strictEqual(check('任務與規則').ok, true);
  assert.ok(check('勾選與說明').detail.includes('可玩性有勾選但沒寫說明'));
  assert.strictEqual(check('與範例比對').ok, true);

  const copied = env.fn('analyzeDocument')(env.fn('parseDocxXml')(gameDoc(true, gameDoc(true).replace(/^.*<w:body>|<\/w:body>.*$/g, ''))));
  assert.strictEqual(copied.checks.find((c) => c.label === '與範例比對').ok, false, '與範例相同要標示');
});

test('說明文件：上方表格空白、直接改寫【範例】表格時改讀範例區；未改的官方範例不算', () => {
  const env = makeEnv();
  const filled = gameDoc(true).replace(/^.*<w:body>|<\/w:body>.*$/g, '');
  const a = env.fn('analyzeDocument')(env.fn('parseDocxXml')(gameDoc(false, filled)));
  assert.strictEqual(a.title, '接水果大作戰');
  assert.ok(a.checks.some((c) => c.label === '填寫位置' && !c.ok));
  const untouched = filled.replace('接水果大作戰', '地震來了－防災、避難大作戰');
  const b = env.fn('analyzeDocument')(env.fn('parseDocxXml')(gameDoc(false, untouched)));
  assert.strictEqual(b.title, '');
  assert.strictEqual(b.stats.chars, 0);
});

test('說明文件（動畫組）：任務敘事與流程圖', () => {
  const env = makeEnv();
  const story = '小貓從家裡出發，走到公園遇到小狗，兩個一起玩球，最後開心地回家睡覺。';
  const xml = W(P('組別：■國小動畫　□國小遊戲') + TBL(
    ROW(CELL(P('題目:作品名稱')), CELL(P('小貓的一天'))),
    ROW(CELL(P('任務')), CELL(P('敘事設計')), CELL(P('動畫規劃流程圖'))),
    ROW(CELL(P('任務一')), CELL(P(story)), CELL(IMG('rId1'))),
    ROW(CELL(P('任務二')), CELL(P(story)), CELL(P('開始→走路→結束'))),
    ROW(CELL(P('任務三')), CELL(P(story)), CELL(P('')))));
  const a = JSON.parse(JSON.stringify(env.fn('analyzeDocument')(env.fn('parseDocxXml')(xml, { rId1: 'media/a.png' }))));
  assert.strictEqual(a.type, 'animation');
  assert.strictEqual(a.title, '小貓的一天');
  assert.deepStrictEqual(a.imageRefs, [1]);
  const flow = a.checks.find((c) => c.label === '動畫規劃流程圖');
  assert.strictEqual(flow.ok, false);
  assert.ok(flow.detail.includes('2 / 3') && flow.detail.includes('任務三'), flow.detail);
  assert.strictEqual(a.checks.find((c) => c.label === '任務敘事').ok, true);
});

test('附件類型判斷', () => {
  const env = makeEnv();
  const k = env.fn('attachmentKind_');
  assert.strictEqual(k('遊戲.sb3', ''), 'sb3');
  assert.strictEqual(k('說明文件.docx', ''), 'doc');
  assert.strictEqual(k('我的說明', 'https://docs.google.com/document/d/abc/edit'), 'doc');
  assert.strictEqual(k('截圖.png', ''), 'other');
});

const DOC_RUBRIC = { title: '接水果', criteria: [{ name: '角色控制', max: 20 }, { name: '目標與任務規則', max: 5, target: 'doc' }] };
function docFixture(env) {
  const a = env.fn('analyzeDocument')(env.fn('parseDocxXml')(gameDoc(true)));
  return { analysis: a, images: [{ n: 1, mimeType: 'image/png', base64: 'AAAA' }], skippedImages: 0 };
}
function okReply(json) {
  return () => ({ getResponseCode: () => 200, getContentText: () => JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(json) }] } }] }) });
}

test('Gemini：說明文件準則標記、文件內容與圖片一起送出', () => {
  const env = makeEnv();
  env.props.GEMINI_API_KEY = 'k';
  env.fetchReply = okReply({ criteria: [{ name: '〔程式〕角色控制', score: 15, reason: 'a' }, { name: '目標與任務規則', score: 4, reason: 'b' }], comment: 'c', teacherNote: '' });
  const r = env.fn('gradeWithGemini_')(env.fn('extractFeatures')(fixtureProject()), DOC_RUBRIC, 'S01', '', docFixture(env));
  assert.deepStrictEqual(r.criteria.map((c) => c.score), [15, 4]);
  const body = env.lastFetch.body;
  const prompt = body.contents[0].parts[0].text;
  assert.ok(prompt.includes('〔說明文件〕目標與任務規則') && prompt.includes('〔程式〕角色控制'), prompt.slice(0, 400));
  assert.ok(prompt.includes('【任務一】用左右方向鍵移動籃子'), '欄位內容');
  assert.ok(body.systemInstruction.parts[0].text.includes('程式說明文件評分原則'));
  assert.deepStrictEqual(body.contents[0].parts.slice(1).map((p) => p.text || p.inlineData.mimeType), ['[圖1]', 'image/png']);
});

test('Gemini：沒有說明文件時文件準則 0 分；只有文件時程式準則 0 分', () => {
  const env = makeEnv();
  env.props.GEMINI_API_KEY = 'k';
  env.fetchReply = okReply({ criteria: [{ name: '角色控制', score: 15, reason: 'a' }, { name: '目標與任務規則', score: 4, reason: 'b' }], comment: 'c', teacherNote: '' });
  const noDoc = env.fn('gradeWithGemini_')(env.fn('extractFeatures')(fixtureProject()), DOC_RUBRIC, 'S01', '', null);
  assert.deepStrictEqual(noDoc.criteria.map((c) => c.score), [15, 0]);
  assert.strictEqual(noDoc.criteria[1].reason, '未繳交說明文件');
  assert.ok(env.lastFetch.body.contents[0].parts[0].text.includes('學生沒有繳交說明文件'));
  const docOnly = env.fn('gradeWithGemini_')(null, DOC_RUBRIC, 'S01', '', docFixture(env));
  assert.deepStrictEqual(docOnly.criteria.map((c) => c.score), [0, 4]);
  assert.strictEqual(docOnly.total, 4);
  const bad = env.fn('gradeWithGemini_')(env.fn('extractFeatures')(fixtureProject()), DOC_RUBRIC, 'S01', '', null, { docError: '不是 .docx' });
  assert.ok(bad.teacherNote.includes('說明文件無法讀取'));
});

test('沒有說明文件準則時，提示詞與原本相同（不附文件）', () => {
  const env = makeEnv();
  env.props.GEMINI_API_KEY = 'k';
  env.fetchReply = okReply({ criteria: [], comment: 'c', teacherNote: '' });
  env.fn('gradeWithGemini_')(env.fn('extractFeatures')(fixtureProject()), RUBRIC, 'S01', '', docFixture(env));
  const body = env.lastFetch.body;
  assert.strictEqual(body.contents[0].parts.length, 1);
  assert.ok(!body.contents[0].parts[0].text.includes('程式說明文件'));
  assert.ok(!body.systemInstruction.parts[0].text.includes('說明文件'));
});

test('說明文件中的學生姓名送出前遮蔽', () => {
  const env = makeEnv();
  const a = env.fn('analyzeDocument')(env.fn('parseDocxXml')(W(P('組別：■國小遊戲') + P('題目: 王小明的冒險') + P('1.玩家在這個遊戲的目標是：幫王小明回家'))));
  env.fn('redactDoc_')(a, ['6年一班01號王小明', '王小明']);
  assert.ok(!JSON.stringify(a).includes('王小明'));
  assert.strictEqual(a.title, '○○的冒險');
});

test('評分紀錄：說明文件準則與檢查結果寫入並讀回', () => {
  const env = makeEnv();
  const meta = { courseId: '1', courseName: '6年1班', courseWorkId: '2', title: '接水果', maxPoints: 100, rubric: DOC_RUBRIC };
  env.fn('saveResults')(meta, [{ submissionId: 's1', name: '甲', scores: [15, 4], total: 19, finalGrade: 19, docCheck: '✓題目 ✗流程圖' }]);
  const sheet = env.sheets.find((x) => x.name.startsWith('接水果'));
  assert.ok(sheet.data[0].includes('文件:目標與任務規則(5)') && sheet.data[0].includes('說明文件檢查'), sheet.data[0].join(','));
  const res = JSON.parse(JSON.stringify(env.fn('loadResults')('1', '2')));
  assert.deepStrictEqual(res.rows.s1.scoreMap, { 角色控制: 15, 目標與任務規則: 4 });
  assert.strictEqual(res.rows.s1.docCheck, '✓題目 ✗流程圖');
});

/* ---------- 貓咪盃預設量表 ---------- */
test('貓咪盃量表：4 組各 100 分、說明文件 15 分、等級區間連續', () => {
  const env = makeEnv();
  const presets = JSON.parse(JSON.stringify(env.fn('listRubricPresets')()));
  assert.strictEqual(presets.length, 4);
  presets.forEach((p) => {
    const crit = p.rubric.criteria;
    const sum = (list) => list.reduce((a, c) => a + c.max, 0);
    assert.strictEqual(sum(crit), 100, p.title);
    assert.strictEqual(sum(crit.filter((c) => c.target === 'doc')), 15, p.title);
    assert.strictEqual(sum(crit.filter((c) => c.target !== 'doc')), 85, p.title);
    assert.ok(!JSON.stringify(p.rubric).match(/口頭|口說|簡報|發表|答詢/), p.title + ' 不含口頭報告');
    env.fn('validateRubric_')(p.rubric);
    crit.forEach((c) => {
      assert.strictEqual(c.levels[0].max, c.max, c.name);
      assert.strictEqual(c.levels[c.levels.length - 1].max, 0);
      for (let i = 0; i + 2 < c.levels.length; i++) assert.strictEqual(c.levels[i].min, c.levels[i + 1].max + 1, c.name + ' 等級 ' + i);
      assert.ok(c.levels.every((l) => l.description), c.name);
    });
  });
});

test('Classroom 評分量表格式：每級分數取上限且不重複，沒有等級的準則自動產生', () => {
  const env = makeEnv();
  const game = env.fn('listRubricPresets')().find((p) => p.id === 'cat-es-game');
  const out = JSON.parse(JSON.stringify(env.fn('toClassroomCriteria_')({ criteria: game.rubric.criteria.concat([{ name: '自訂', max: 10 }]) })));
  assert.strictEqual(out[0].title, '［說明文件］遊戲目標說明');
  assert.deepStrictEqual(out[1].levels.map((l) => l.points), [10, 8, 6, 4, 2, 0]);
  assert.strictEqual(out[1].levels[0].title, '極優（9–10 分）');
  assert.deepStrictEqual(out[6].levels.map((l) => l.points), [10, 8, 6, 4, 2, 0]);
  out.forEach((c) => assert.strictEqual(new Set(c.levels.map((l) => l.points)).size, c.levels.length));
});

test('建立 Classroom 評分量表：授權被拒時改用 Preview 版重試，錯誤訊息說明替代做法', () => {
  const env = makeEnv();
  const urls = [];
  const hdrs = [];
  env.ctx.UrlFetchApp.fetch = (url, o) => { env.lastFetch = { url, body: JSON.parse(o.payload) }; hdrs.push(o.headers); return env.fetchReply(url, o); };
  env.fetchReply = (url) => { urls.push(url); return { getResponseCode: () => 403, getContentText: () => '{"error":{"status":"PERMISSION_DENIED"}}' }; };
  const rubric = env.fn('listRubricPresets')()[0].rubric;
  assert.throws(() => env.fn('createClassroomRubric')('c1', 'w1', rubric), /重複使用評分量表/);
  assert.strictEqual(urls.length, 2);
  assert.ok(urls[1].endsWith('?previewVersion=V1_20260316_PREVIEW'));
  assert.strictEqual(hdrs[0]['X-Goog-Visibilities'], undefined);
  assert.strictEqual(hdrs[1]['X-Goog-Visibilities'], 'DEVELOPER_PREVIEW');
  assert.strictEqual(env.lastFetch.body.criteria.length, 6);
  // 正式版 403、Preview 版 404（專案未加入預覽計畫）：錯誤以正式版為準
  env.fetchReply = (url) => (url.includes('previewVersion')
    ? { getResponseCode: () => 404, getContentText: () => '{"error":{"code":404,"message":"Method not found.","status":"NOT_FOUND"}}' }
    : { getResponseCode: () => 403, getContentText: () => '{"error":{"code":403,"message":"The caller does not have permission","status":"PERMISSION_DENIED"}}' });
  assert.throws(() => env.fn('createClassroomRubric')('c1', 'w1', rubric), (e) =>
    /沒有用 API 建立評分量表的權限/.test(e.message) && /PERMISSION_DENIED/.test(e.message) && /未加入 Developer Preview Program/.test(e.message));
  env.fetchReply = () => ({ getResponseCode: () => 200, getContentText: () => '{"id":"r1"}' });
  assert.strictEqual(env.fn('createClassroomRubric')('c1', 'w1', rubric).id, 'r1');
});

test('量表有等級時，提示詞列出等級分數；滿分改過就不列', () => {
  const env = makeEnv();
  env.props.GEMINI_API_KEY = 'k';
  env.fetchReply = okReply({ criteria: [], comment: 'c', teacherNote: '' });
  const crit = JSON.parse(JSON.stringify(env.fn('listRubricPresets')()[1].rubric.criteria));
  env.fn('gradeWithGemini_')(env.fn('extractFeatures')(fixtureProject()), { title: 't', criteria: crit }, 'S01', '', null);
  let prompt = env.lastFetch.body.contents[0].parts[0].text;
  assert.ok(prompt.includes('等級：極優 9–10：規則與任務高度連貫'), prompt.slice(0, 600));
  crit[1].max = 20;
  env.fn('gradeWithGemini_')(env.fn('extractFeatures')(fixtureProject()), { title: 't', criteria: crit }, 'S01', '', null);
  prompt = env.lastFetch.body.contents[0].parts[0].text;
  assert.ok(!prompt.includes('極優 9–10'));
});

test('ODT 說明文件：段落、表格、合併儲存格、空白、圖片、文字方塊', () => {
  const env = makeEnv();
  const T = (t) => '<text:p text:style-name="P1">' + t + '</text:p>';
  const xml = '<?xml version="1.0"?><office:document-content><office:automatic-styles><style:style/></office:automatic-styles><office:body><office:text>' +
    T('組別：□國小遊戲　■國小動畫') +
    '<table:table><table:table-row><table:table-cell table:number-columns-spanned="2">' + T('題目:<text:s/>小貓的一天') + '</table:table-cell><table:covered-table-cell/></table:table-row>' +
    '<table:table-row><table:table-cell>' + T('任務一') + '</table:table-cell><table:table-cell>' + T('小貓從家裡出發<text:line-break/>走到公園遇到小狗，兩個一起玩球，最後回家。') + '</table:table-cell>' +
    '<table:table-cell>' + T('<draw:frame><draw:image xlink:href="Pictures/a.png"/></draw:frame>') + '</table:table-cell></table:table-row></table:table>' +
    T('<draw:custom-shape><text:p>開始</text:p><text:p>結束</text:p></draw:custom-shape>流程') +
    '<office:annotation>' + T('老師註解') + '</office:annotation></office:text></office:body></office:document-content>';
  const r = JSON.parse(JSON.stringify(env.fn('parseOdtXml')(xml)));
  assert.strictEqual(r.blocks[0].text, '組別：□國小遊戲　■國小動畫');
  assert.deepStrictEqual(r.blocks[1].rows, [['題目: 小貓的一天', ''], ['任務一', '小貓從家裡出發\n走到公園遇到小狗，兩個一起玩球，最後回家。', '[圖1]']]);
  assert.strictEqual(r.images[0].target, 'Pictures/a.png');
  assert.strictEqual(r.blocks[2].text, '流程 〔圖形文字：開始 → 結束〕');
  assert.strictEqual(r.shapes, 1);
  assert.ok(!JSON.stringify(r).includes('老師註解'));
  const a = env.fn('analyzeDocument')(r);
  assert.strictEqual(a.type, 'animation');
  assert.strictEqual(a.title, '小貓的一天');
});

/* ---------- 示範檔保底分數 ---------- */
/** 期中（只有程式準則）與期末（含說明文件準則）量表，fixtureProject 登記為示範檔 */
function demoEnv() {
  const env = makeEnv();
  env.props.GEMINI_API_KEY = 'k';
  env.fn('addDemoFile')({ name: '示範.sb3', keyword: '期', base64: JSON.stringify(fixtureProject()) });
  env.mid = { title: '六上期中作業', maxPoints: 100, criteria: [{ name: '程式', max: 100 }] };
  env.fin = { title: '六上期末作業', maxPoints: 100, criteria: [{ name: '程式', max: 70 }, { name: '文件', max: 30, target: 'doc' }] };
  env.fetchReply = () => { throw new Error('不應呼叫 Gemini'); };
  env.grade = (project, rubric, doc, ai = true) => {
    // 說明文件以分析結果代替檔案：{chars, images}，{error} 代表無法讀取
    env.ctx.loadAndAnalyzeDoc_ = () => {
      if (doc.error) throw new Error(doc.error);
      return { analysis: { text: '', title: '', fields: [], checks: [], imageRefs: [], stats: { chars: doc.chars, images: doc.images || 0 } }, images: [], skippedImages: 0 };
    };
    return env.fn('analyzeAndGrade')({ base64: JSON.stringify(project), docFileId: doc ? 'd1' : '', rubric, grade: ai }).grading;
  };
  return env;
}

test('示範檔：期中 75、期末附空白說明文件 75、沒有說明文件 70，都不呼叫 Gemini', () => {
  const env = demoEnv();
  assert.strictEqual(env.grade(fixtureProject(), env.mid, null).total, 75);
  assert.strictEqual(env.grade(fixtureProject(), env.fin, { chars: 0 }).total, 75);
  const noDoc = env.grade(fixtureProject(), env.fin, null);
  assert.strictEqual(noDoc.total, 70);
  assert.ok(noDoc.fixed && noDoc.comment && /示範\.sb3/.test(noDoc.teacherNote) && /沒有繳交說明文件/.test(noDoc.teacherNote));
  const pdf = env.grade(fixtureProject(), env.fin, { error: '不是 .docx' });
  assert.strictEqual(pdf.total, 75);
  assert.ok(/請老師確認/.test(pdf.teacherNote));
  assert.strictEqual(env.grade(fixtureProject(), Object.assign({}, env.mid, { maxPoints: 50 }), null).total, 38);
});

test('示範檔：另存、移動、變數值改變仍算示範檔；改積木或造型、作業不適用時照量表評分', () => {
  const env = demoEnv();
  const resaved = fixtureProject();
  resaved.targets.reverse();
  resaved.targets.forEach((t) => { t.x = 99; Object.values(t.blocks).forEach((b) => { b.x = 5; b.y = -7; }); });
  resaved.targets.find((t) => t.isStage).variables.v1[1] = 3;
  resaved.meta = { agent: 'other' };
  assert.strictEqual(env.grade(resaved, env.mid, null).total, 75);

  let calls = 0;
  env.fetchReply = (...a) => { calls++; return okReply({ criteria: [{ name: '程式', score: 40, reason: 'r' }], comment: 'c', teacherNote: '' })(...a); };
  const code = fixtureProject();
  code.targets[0].blocks.s2.inputs.VALUE = [1, [10, '61']];
  const art = fixtureProject();
  art.targets[0].costumes[0] = { assetId: 'new' };
  for (const p of [code, art]) {
    const r = env.grade(p, env.mid, null);
    assert.ok(!r.fixed && r.floor === undefined);
    assert.strictEqual(r.total, 40);
  }
  assert.ok(!env.grade(fixtureProject(), Object.assign({}, env.mid, { title: '平時練習' }), null).fixed);
  assert.strictEqual(calls, 3);
});

test('沒有 Gemini 金鑰時：示範檔仍給固定分數，其他作品只分析', () => {
  const env = demoEnv();
  assert.strictEqual(env.grade(fixtureProject(), env.fin, null, false).total, 70);
  assert.strictEqual(env.grade(fixtureProject(), env.fin, { chars: 200 }, false), null);
  const own = fixtureProject();
  own.targets[0].blocks.s2.inputs.VALUE = [1, [10, '61']];
  assert.strictEqual(env.grade(own, env.mid, null, false), null);
});

test('示範檔指紋：只改巢狀的運算積木（ID 不變）也算修改', () => {
  const env = makeEnv();
  const make = (op, num) => ({ targets: [{ isStage: true, name: 'Stage', costumes: [], blocks: {
    a: { opcode: 'control_wait_until', topLevel: true, next: null, parent: null, fields: {}, inputs: { CONDITION: [2, 'b'] } },
    b: { opcode: op, next: null, parent: 'a', fields: {}, inputs: { OPERAND1: [3, 'c', [10, '']], OPERAND2: [1, [10, num]] } },
    c: { opcode: 'sensing_timer', next: null, parent: 'b', fields: {}, inputs: {} } } }] });
  const fp = env.fn('demoFingerprint_');
  const base = fp(make('operator_gt', '50'));
  assert.strictEqual(fp(make('operator_gt', '50')), base);
  assert.notStrictEqual(fp(make('operator_lt', '50')), base);
  assert.notStrictEqual(fp(make('operator_gt', '30')), base);
});

test('示範檔＋自己寫的說明文件：照量表評分，另給 75 分下限', () => {
  const env = demoEnv();
  env.fetchReply = okReply({ criteria: [{ name: '程式', score: 40, reason: '' }, { name: '文件', score: 20, reason: '' }], comment: 'c', teacherNote: 'AI 備註' });
  for (const doc of [{ chars: 200 }, { chars: 0, images: 1 }]) {
    const r = env.grade(fixtureProject(), env.fin, doc);
    assert.ok(!r.fixed);
    assert.strictEqual(r.total, 60);
    assert.strictEqual(r.floor, 75);
    assert.ok(/請老師確認/.test(r.teacherNote) && /AI 備註/.test(r.teacherNote));
  }
});

test('示範檔清單：內建三個、重複登記不重複、可刪除、空白專案不能登記', () => {
  const env = makeEnv();
  assert.deepStrictEqual(Array.from(env.fn('listDemoFiles')(), (d) => d.name), ['期中作業.sb3', 'L4作業示範.sb3', 'L5作業示範.sb3']);
  const req = { name: 'a.sb3', keyword: ' 期末 ', base64: JSON.stringify(fixtureProject()) };
  env.fn('addDemoFile')(req);
  const list = env.fn('addDemoFile')(Object.assign({}, req, { name: 'b.sb3' }));
  assert.deepStrictEqual(Array.from(list, (d) => d.name), ['期中作業.sb3', 'L4作業示範.sb3', 'L5作業示範.sb3', 'b.sb3']);
  assert.strictEqual(env.fn('removeDemoFile')(list[3].fingerprint, '期末').length, 3);
  assert.throws(() => env.fn('addDemoFile')({ name: 'x.sb3', base64: JSON.stringify({ targets: [{ isStage: true, name: 'Stage', blocks: {} }] }) }), /沒有任何積木/);
});

/* ---------- 量表助手 ---------- */
const plainOf = (x) => JSON.parse(JSON.stringify(x));
const sumMax = (list) => list.reduce((a, c) => a + c.max, 0);

test('等級區間：和貓咪盃規準一致、可保留說明、滿分小於等級數時不重複', () => {
  const env = makeEnv();
  const range = env.fn('rangeLevels');
  env.fn('listRubricPresets')().forEach((p) => p.rubric.criteria.forEach((c) => {
    assert.deepStrictEqual(plainOf(range(c.levels, c.max)), plainOf(c.levels), c.name);
  }));
  const r = plainOf(range([{ title: 'A', description: 'a' }, { title: 'B' }, { title: 'C' }, { title: '無', max: 0 }], 20));
  assert.deepStrictEqual(r.map((l) => [l.min, l.max]), [[14, 20], [8, 13], [1, 7], [0, 0]]);
  assert.strictEqual(r[0].description, 'a');
  const small = plainOf(env.fn('blankLevels')(3, 5));
  assert.strictEqual(new Set(small.map((l) => l.max)).size, small.length);
  assert.strictEqual(small[0].max, 3);
  assert.throws(() => range([], 0), /滿分/);
});

test('配分換算：合計正確、每項至少 1 分、等級一起換算', () => {
  const env = makeEnv();
  const fit = env.fn('fitPoints_');
  assert.deepStrictEqual(plainOf(fit([30, 25, 15], 70)), [30, 25, 15]);
  for (const [pts, total] of [[[30, 25, 15, 10, 10, 10], 50], [[1, 1, 98], 10], [[0, 0, 0], 10], [[33, 33, 33], 100], [[5, 100], 7]]) {
    const out = plainOf(fit(pts, total));
    assert.strictEqual(out.reduce((a, b) => a + b, 0), total, pts.join());
    assert.ok(out.every((x) => Number.isInteger(x) && x >= 1), out.join());
  }
  assert.throws(() => fit([1, 1, 1], 2), /不夠/);
  const cat = env.fn('listRubricPresets')()[1].rubric;
  const r = plainOf(env.fn('rescaleRubric')(cat, 50));
  assert.strictEqual(sumMax(r.criteria), 50);
  r.criteria.forEach((c) => { assert.strictEqual(c.levels[0].max, c.max); assert.ok(c.levels[0].description); });
  assert.strictEqual(cat.criteria[5].max, 25, '不改到原本的量表');
});

test('AI 產生量表：配分與等級由程式校正、說明文件配分固定、不送出舊的評分標準', () => {
  const env = makeEnv();
  env.fn('saveSettings')({ geminiKey: 'k' });
  const lv = (n) => Array.from({ length: n }, (_, i) => ({ title: 'L' + i, description: '說明' + i }));
  const reply = { note: '注意', criteria: [
    { name: '文件清楚', target: 'doc', max: 50, description: 'd', levels: lv(4) },
    { name: '計分', target: 'program', max: 50, description: 'a', levels: lv(4) },
    { name: '計分', target: 'program', max: 30, description: 'b', levels: lv(4) },
    { name: '流程', target: 'program', max: 10, description: 'c', levels: [] }] };
  const ok = () => ({ getResponseCode: () => 200, getContentText: () => JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(reply) }] } }] }) });
  env.fetchReply = ok;
  const spec = { title: '接球遊戲', type: 'game', total: 100, docPoints: 20, levels: 4, concepts: ['分身'], description: '做接球遊戲\n\n【評分標準】\n1. 舊準則（20 分）：舊說明' };
  const res = plainOf(env.fn('generateRubric')(spec));
  const c = res.rubric.criteria;
  assert.strictEqual(res.note, '注意');
  assert.deepStrictEqual(c.map((x) => x.name), ['計分', '計分（2）', '流程', '文件清楚']);
  assert.strictEqual(sumMax(c), 100);
  assert.strictEqual(sumMax(c.filter((x) => x.target === 'doc')), 20);
  c.forEach((x) => {
    assert.deepStrictEqual(x.levels.map((l) => l.title), ['優', '良', '尚可', '待加強', '未填寫／未製作']);
    assert.strictEqual(x.levels[0].max, x.max);
  });
  const prompt = env.lastFetch.body.contents[0].parts[0].text;
  assert.ok(prompt.includes('分身') && prompt.includes('合計 80 分') && prompt.includes('合計 20 分'));
  assert.ok(!prompt.includes('舊準則'));

  // 不收說明文件：AI 多給的文件準則拿掉
  const noDoc = plainOf(env.fn('generateRubric')(Object.assign({}, spec, { docPoints: 0 }))).rubric.criteria;
  assert.ok(noDoc.every((x) => x.target === 'program'));
  assert.strictEqual(sumMax(noDoc), 100);
  assert.ok(!/〔doc〕/.test(env.lastFetch.body.contents[0].parts[0].text));

  // 修改模式：沿用老師自訂的分數區間，不強制文件比例
  const current = { criteria: [{ name: '計分', max: 60, target: 'program', description: '', levels: [{ title: '優', min: 50, max: 60, description: 'x' }, { title: '良', min: 1, max: 49, description: 'y' }, { title: '無', min: 0, max: 0, description: '' }] }, { name: '流程', max: 40, target: 'program', description: '' }] };
  reply.criteria = [{ name: '計分', target: 'program', max: 60, description: '新說明', levels: [{ title: '優', description: 'x2' }, { title: '良', description: 'y2' }] }, { name: '流程', target: 'doc', max: 40, description: '', levels: [] }];
  const rev = plainOf(env.fn('generateRubric')({ title: 't', total: 100, levels: 5, current, instruction: '簡單一點' })).rubric.criteria;
  assert.deepStrictEqual(rev[0].levels.map((l) => [l.min, l.max]), [[50, 60], [1, 49], [0, 0]]);
  assert.strictEqual(rev[0].levels[0].description, 'x2');
  assert.strictEqual(rev[1].levels.length, 6);
  // AI 自行增減等級時沿用原本的等級；老師要求改等級數時才採用
  reply.criteria[0].levels = lv(3);
  const revise = (instruction) => plainOf(env.fn('generateRubric')({ title: 't', total: 100, levels: 5, current, instruction })).rubric.criteria[0].levels;
  assert.deepStrictEqual(revise('簡單一點').map((l) => [l.title, l.min, l.max, l.description]), [['優', 50, 60, 'x'], ['良', 1, 49, 'y'], ['未填寫／未製作', 0, 0, '不予計分']]);
  assert.deepStrictEqual(revise('計分改成 3 級').map((l) => [l.title, l.max]), [['L0', 60], ['L1', 40], ['L2', 20], ['未填寫／未製作', 0]]);

  assert.throws(() => env.fn('generateRubric')({ title: '', total: 100 }), /作業名稱/);
  assert.throws(() => env.fn('generateRubric')({ title: 'a', total: 100, docPoints: 100 }), /小於總分/);
  assert.throws(() => env.fn('generateRubric')({ title: 'a', total: 100, current, instruction: ' ' }), /怎麼修改/);
  reply.criteria = [];
  assert.throws(() => env.fn('generateRubric')(spec), /不完整/);
});

test('作業說明的評分標準：取代舊的、保留其他文字', () => {
  const env = makeEnv();
  const w = env.fn('withRubricText_');
  const r1 = { criteria: [{ name: '甲', max: 10, description: '第一行\n第二行' }, { name: '乙', max: 5, target: 'doc' }] };
  const one = w('請上傳作品', r1);
  assert.strictEqual(one, '請上傳作品\n\n【評分標準】\n1. 甲（10 分）：第一行 第二行\n2. ［說明文件］乙（5 分）');
  const two = w(one + '\n\n遲交請先告訴老師', { criteria: [{ name: '丙', max: 15 }] });
  assert.strictEqual(two, '請上傳作品\n\n遲交請先告訴老師\n\n【評分標準】\n1. 丙（15 分）');
  assert.strictEqual(w('', { criteria: [{ name: '丙', max: 15 }] }), '【評分標準】\n1. 丙（15 分）');
});

test('Classroom 匯入用試算表：格式與 Classroom 匯出檔相同', () => {
  const env = makeEnv();
  const rubric = { criteria: [
    { name: '=計分', max: 20, description: '分數正確', levels: [{ title: '良', min: 1, max: 10, description: '1-6' }, { title: '優', min: 11, max: 20, description: '全對' }, { title: '無', min: 0, max: 0, description: '' }] },
    { name: '說明', max: 10, target: 'doc' }] };
  rubric.criteria[0].levels = [rubric.criteria[0].levels[1], rubric.criteria[0].levels[0], rubric.criteria[0].levels[2]];
  const rows = plainOf(env.fn('rubricSheetRows_')(rubric));
  assert.strictEqual(rows.length, 2 + 5 * 2);
  assert.ok(rows.every((r) => r.length === 7));
  assert.strictEqual(rows[1][0], 'v1.0-s');
  assert.strictEqual(rows[2][0], '＝計分');
  assert.deepStrictEqual(rows[4], ['', 20, 10, 0, '', '', '']);
  assert.deepStrictEqual(rows[5].slice(0, 4), ['', '優（11–20 分）', '良（1–10 分）', '無']);
  assert.strictEqual(rows[7][0], '［說明文件］說明');
  assert.deepStrictEqual(rows[9], ['', 10, 8, 6, 4, 2, 0]);

  const made = [];
  const record = env.ctx.SpreadsheetApp.create();
  env.ctx.SpreadsheetApp.create = (n) => { made.push(n); return Object.assign({}, record, { getId: () => 'new', getUrl: () => 'u', getSheets: () => [env.sheets[0]] }); };
  assert.deepStrictEqual(plainOf(env.fn('createRubricSheet')(' 接球 ', rubric)), { id: 'new', url: 'u', name: '評分量表－接球' });
  assert.deepStrictEqual(made, ['評分量表－接球']);
  assert.deepStrictEqual(plainOf(env.sheets[0].data), rows);
  const many = { criteria: [{ name: 'x', max: 20, levels: Array.from({ length: 11 }, (_, i) => ({ title: 't' + i, min: 20 - i, max: 20 - i })) }] };
  assert.throws(() => env.fn('rubricSheetRows_')(many), /10 個等級/);
});

test('加到多份作業：存成 App 量表，只更新 App 建立的作業說明，單一失敗不影響其他', () => {
  const env = makeEnv();
  const works = {
    w1: { title: '接球', maxPoints: 100, description: '說明\n\n【評分標準】\n1. 舊（1 分）', associatedWithDeveloper: true },
    w2: { title: '接球', maxPoints: 100, description: '網頁' }, w4: { title: '接球', maxPoints: 100, associatedWithDeveloper: true }
  };
  const patched = [];
  env.ctx.Classroom = { Courses: { CourseWork: {
    get: (c, id) => { if (!works[id]) throw new Error('not found'); return works[id]; },
    patch: (body, c, id, o) => { if (id === 'w4') throw new Error('boom'); patched.push([id, body, o]); }
  } } };
  const rubric = { criteria: [{ name: '新', max: 100 }] };
  const items = ['w1', 'w2', 'w3', 'w4'].map((id, i) => ({ courseId: 'c' + i, courseName: '6年' + i + '班', courseWorkId: id }));
  const res = plainOf(env.fn('addRubricToWorks')(items, rubric, { description: true }));
  assert.deepStrictEqual(res.map((r) => [r.ok, r.description]), [[true, 'ok'], [true, 'skipped'], [false, ''], [true, 'failed']]);
  assert.ok(/boom/.test(res[3].error));
  assert.strictEqual(patched.length, 1);
  assert.deepStrictEqual(plainOf(patched[0][1]), { description: '說明\n\n【評分標準】\n1. 新（100 分）' });
  assert.strictEqual(patched[0][2].updateMask, 'description');
  assert.strictEqual(env.fn('getAssignmentConfig')('c1', 'w2').rubric.criteria[0].name, '新');
  assert.deepStrictEqual(plainOf(env.fn('listConfiguredWorks')()), ['c0/w1', 'c1/w2', 'c3/w4']);
  patched.length = 0;
  env.fn('addRubricToWorks')(items.slice(0, 1), rubric, {});
  assert.strictEqual(patched.length, 0);
});

console.log('\n' + passed + ' passed' + (process.exitCode ? ', some FAILED' : ''));
