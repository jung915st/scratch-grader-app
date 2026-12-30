/**
 * 教師示範檔的保底分數。
 *
 * 為了讓特教學生或長期遲交的學生至少學會上傳作業，直接繳交老師提供的示範檔時給固定分數，不交給 AI 評分：
 *   - 量表有說明文件準則（例如期末作業）：示範檔＋空白說明文件 75 分，沒有說明文件 70 分
 *   - 量表沒有說明文件準則（例如期中作業）：示範檔 75 分
 *   - 示範檔＋自己填寫的說明文件：照量表評分，但最終成績不低於 75 分
 *
 * 比對的是「指紋」（各角色的名稱、積木內容、造型圖檔），不看檔名。學生打開後另存、移動角色或積木位置、
 * 執行後變數值改變都仍視為示範檔；改了積木或造型就是學生自己的作品，照量表評分。
 */

var DEMO_SCORE_ = 75;          // 示範檔（作業不需要說明文件，或有附說明文件）
var DEMO_SCORE_NO_DOC_ = 70;   // 作業需要說明文件，但只交示範檔
var DEMO_BLANK_DOC_CHARS_ = 20; // 說明文件欄位內容少於這個字數視為空白範本
var DEMO_FILES_KEY_ = 'DEMO_FILES';

/** 內建的示範檔；在「設定」頁新增或刪除後改存在使用者屬性。keyword：作業名稱包含這個字才適用，空白代表所有作業 */
var BUILTIN_DEMOS_ = [
  { name: '期中作業.sb3', keyword: '期中', fingerprint: 'd32be621dac438f4f4ce73af3d863108935c30e065ab37e1e1981017e1af6f9e' },
  { name: 'L4作業示範.sb3', keyword: '期末', fingerprint: 'ff6955b227a61bf0c63b623248800519a64d731bda56ab85a4113e2cc9d0c1da' },
  { name: 'L5作業示範.sb3', keyword: '期末', fingerprint: 'd9f5982bb6ef41225e32d5c8849835ac14d7f9a21b0f23c6ac267b15747a7418' }
];

/** 專案的比對內容（純 JS）：不含位置、變數值、音效與存檔資訊 */
function demoSignature_(project) {
  return JSON.stringify(project.targets.map(function (t) {
    var B = {};
    Object.keys(t.blocks || {}).forEach(function (k) {
      var b = t.blocks[k];
      if (b && typeof b === 'object' && !Array.isArray(b) && b.opcode) B[k] = b;
    });
    var scripts = Object.keys(B).filter(function (k) { return B[k].topLevel && !B[k].shadow; }).map(function (k) {
      var lines = [];
      renderStack_(B, k, 0, lines);
      return lines.join('\n');
    }).sort();
    return [t.isStage ? '' : t.name, scripts, (t.costumes || []).map(function (c) { return c.assetId || c.md5ext || ''; }).sort()];
  }).sort(function (a, b) { return a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0; }));
}

function demoFingerprint_(project) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, demoSignature_(project), Utilities.Charset.UTF_8)
    .map(function (b) { return ('0' + (b & 255).toString(16)).slice(-2); }).join('');
}

/* ---------- 示範檔清單 ---------- */

function listDemoFiles() {
  var saved = props_().getProperty(DEMO_FILES_KEY_);
  return saved ? JSON.parse(saved) : BUILTIN_DEMOS_.slice();
}

function saveDemoFiles_(list) {
  props_().setProperty(DEMO_FILES_KEY_, JSON.stringify(list));
  return list;
}

/**
 * 登記示範檔；同一個檔案、同一個適用作業重複登記時更新檔名。
 * @param {Object} req {name, keyword, base64}
 */
function addDemoFile(req) {
  var project = readSb3Project_(Utilities.newBlob(Utilities.base64Decode(req.base64), 'application/zip', req.name || 'demo.sb3'));
  if (!extractFeatures(project).summary.totalBlocks) throw new Error('這個檔案沒有任何積木，不能當作示範檔');
  var item = { name: String(req.name || '示範檔'), keyword: String(req.keyword || '').trim(), fingerprint: demoFingerprint_(project) };
  var list = listDemoFiles().filter(function (d) { return !(d.fingerprint === item.fingerprint && d.keyword === item.keyword); });
  return saveDemoFiles_(list.concat([item]));
}

function removeDemoFile(fingerprint, keyword) {
  return saveDemoFiles_(listDemoFiles().filter(function (d) { return !(d.fingerprint === fingerprint && d.keyword === keyword); }));
}

/** 找出與學生作品相同、且適用這份作業的示範檔；沒有就回傳 null */
function findDemo_(project, workTitle) {
  var list = listDemoFiles().filter(function (d) { return !d.keyword || String(workTitle || '').indexOf(d.keyword) >= 0; });
  if (!list.length) return null;
  var fp = demoFingerprint_(project);
  return list.filter(function (d) { return d.fingerprint === fp; })[0] || null;
}

/* ---------- 給分 ---------- */

function isBlankDoc_(analysis) {
  return analysis.stats.chars < DEMO_BLANK_DOC_CHARS_ && !analysis.stats.images;
}

/**
 * 直接繳交示範檔時的固定分數；說明文件是學生自己寫的時回傳 null（改照量表評分，見 applyDemoFloor_）。
 * 各項準則不給分，只給總分。作業滿分不是 100 時依比例換算。
 * @param {Object} demo findDemo_() 結果
 * @param {Object} rubric {criteria, maxPoints?}
 * @param {Object|null} doc loadAndAnalyzeDoc_() 結果
 * @param {string} docError 說明文件讀取失敗的原因
 */
function demoGrading_(demo, rubric, doc, docError) {
  var needDoc = hasDocCriteria_(rubric);
  if (needDoc && doc && !isBlankDoc_(doc.analysis)) return null;
  var hasDoc = !!doc || !!docError;
  var points = needDoc && !hasDoc ? DEMO_SCORE_NO_DOC_ : DEMO_SCORE_;
  var what = !needDoc ? '' : docError ? '，說明文件無法讀取（' + docError + '），請老師確認內容' : hasDoc ? '，說明文件是空白範本' : '，沒有繳交說明文件';
  return {
    fixed: true,
    criteria: [],
    total: scaleDemoScore_(points, rubric.maxPoints),
    comment: needDoc && !hasDoc
      ? '你已經會把作品檔上傳到 Classroom 了，這是完成作業很重要的一步！下一次可以把說明文件也一起上傳。有空的時候，打開作品檔試著改一個地方，例如換一個造型或改一句台詞，再重新上傳，它就會變成你自己的作品。遇到困難可以隨時來問老師。'
      : '你已經會把作業檔案上傳到 Classroom 了，這是完成作業很重要的一步！接下來可以打開作品檔，試著改一個地方，例如換一個造型或改一個數字，看看會發生什麼事，再重新上傳，它就會變成你自己的作品。遇到困難可以隨時來問老師。',
    teacherNote: '作品與教師示範檔「' + demo.name + '」相同' + what + '；依示範檔規則給 ' + points + ' 分，沒有交給 AI 評分。',
    model: ''
  };
}

/** 示範檔＋自己寫的說明文件：保留 AI 的各項分數，最終成績不低於保底分數 */
function applyDemoFloor_(grading, demo, rubric) {
  grading.floor = scaleDemoScore_(DEMO_SCORE_, rubric.maxPoints);
  grading.teacherNote = '作品與教師示範檔「' + demo.name + '」相同，但說明文件有填寫；程式分數是示範檔的分數，請老師確認。最終成績不低於 ' + DEMO_SCORE_ + ' 分。' +
    (grading.teacherNote ? '；' + grading.teacherNote : '');
  return grading;
}

function scaleDemoScore_(points, maxPoints) {
  return Math.round(points * (Number(maxPoints) || 100) / 100);
}
