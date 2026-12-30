/**
 * Scratch 線上評分系統：網頁應用程式入口。
 *
 * 部署方式見 gas/README.md。前端（index.html）以 google.script.run 呼叫本檔與其他 .gs 中
 * 名稱不以底線結尾的函式；以底線結尾的函式為內部使用，前端無法呼叫。
 */

const APP_VERSION = '0.7.0';

function doGet() {
  return HtmlService.createTemplateFromFile('index')
    .evaluate()
    .setTitle('Scratch 線上評分')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.DEFAULT);
}

/** 在 HTML 樣板中引入其他 HTML 檔：<?!= include('app.js') ?> */
function include(name) {
  return HtmlService.createHtmlOutputFromFile(name).getContent();
}

/** 首頁初始化資料：使用者、設定、班級清單 */
function getBootstrap() {
  return {
    version: APP_VERSION,
    user: Session.getActiveUser().getEmail(),
    settings: getSettings(),
    courses: listCourses(),
    presets: listRubricPresets(),
    demos: listDemoFiles()
  };
}

/**
 * 分析一位學生的 .sb3 與程式說明文件，並（可選）交給 Gemini 評分。前端每位學生呼叫一次，避免 6 分鐘執行上限。
 * @param {Object} req {fileId?, base64?, fileName?, docFileId?, docBase64?, docName?, redact?:string[],
 *                      rubric? {title, description, maxPoints, criteria}, label?, grade?:boolean, extraInstruction?}
 */
function analyzeAndGrade(req) {
  var blob = null;
  if (req.fileId) {
    blob = DriveApp.getFileById(req.fileId).getBlob();
  } else if (req.base64) {
    blob = Utilities.newBlob(Utilities.base64Decode(req.base64), 'application/zip', req.fileName || 'project.sb3');
  }
  var hasDocFile = !!(req.docFileId || req.docBase64);
  if (!blob && !hasDocFile) throw new Error('沒有提供檔案');

  var project = blob ? readSb3Project_(blob) : null;
  var features = project ? extractFeatures(project) : null;
  var doc = null, docError = '';
  if (hasDocFile) {
    try {
      doc = loadAndAnalyzeDoc_(req);
      redactDoc_(doc.analysis, req.redact || []);
    } catch (e) {
      docError = e.message || String(e);
    }
  }
  var out = {
    overview: features ? featureOverview_(features) : null,
    doc: doc ? docOverview_(doc) : null,
    docError: docError,
    grading: null
  };
  // 示範檔的固定分數不需要 Gemini，沒有設定金鑰（grade 為 false）時也給分
  if (req.grade || req.rubric) validateRubric_(req.rubric);
  var demo = project && req.rubric ? findDemo_(project, req.rubric.title) : null;
  if (demo) out.grading = demoGrading_(demo, req.rubric, doc, docError);
  if (!out.grading && req.grade) {
    out.grading = gradeWithGemini_(features, req.rubric, req.label || '學生', req.extraInstruction || '', doc, { docError: docError });
    if (demo) applyDemoFloor_(out.grading, demo, req.rubric);
  }
  return out;
}

/** 把說明文件中出現的學生姓名換成「○○」，避免送給 Gemini */
function redactDoc_(analysis, names) {
  var list = (names || []).map(String).filter(function (n) { return n.length >= 2; })
    .sort(function (a, b) { return b.length - a.length; });
  if (!list.length) return;
  var fix = function (s) {
    list.forEach(function (n) { s = String(s).split(n).join('○○'); });
    return s;
  };
  analysis.text = fix(analysis.text);
  analysis.title = fix(analysis.title);
  analysis.fields.forEach(function (f) { f.text = fix(f.text); });
  analysis.checks.forEach(function (c) { c.detail = fix(c.detail); });
}

/** 讀出 .sb3 的 project.json */
function readSb3Project_(blob) {
  blob.setContentType('application/zip');
  var files;
  try {
    files = Utilities.unzip(blob);
  } catch (e) {
    throw new Error('無法解壓縮，檔案可能不是 .sb3：' + e.message);
  }
  var pj = files.filter(function (f) { return f.getName() === 'project.json'; })[0];
  if (!pj) throw new Error('找不到 project.json，檔案可能不是 Scratch 3 專案');
  return JSON.parse(pj.getDataAsString('UTF-8'));
}

/** 給前端顯示用的精簡摘要 */
function featureOverview_(f) {
  var s = f.summary, g = f.signals;
  return {
    sprites: s.sprites.length,
    backdrops: s.stage ? s.stage.backdrops : 0,
    blocks: s.totalBlocks,
    scripts: s.totalScripts,
    variables: s.variables,
    keys: g.whenKeyPressed.concat(g.keyPolling),
    mouse: g.mouseControl,
    touching: g.touching.map(function (t) { return t.sprite + '→' + t.target; }),
    countdown: g.countdownLoop || g.usesTimer,
    emptySprites: g.emptySprites
  };
}
