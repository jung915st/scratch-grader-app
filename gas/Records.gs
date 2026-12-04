/**
 * 評分紀錄試算表。
 *  - 「作業設定」工作表：每份作業的量表與對應的紀錄工作表名稱
 *  - 每份作業（每個班級）一個工作表：學生成績、評語、寫入與寄信狀態
 */

var CONFIG_SHEET_ = '作業設定';
var CONFIG_HEADER_ = ['班級ID', '班級', '作業ID', '作業名稱', '滿分', '量表(JSON)', '紀錄工作表', '更新時間'];

function getRecordSpreadsheet_() {
  var p = props_();
  var id = p.getProperty(SETTING_KEYS_.recordId);
  var ss = null;
  if (id) {
    try { ss = SpreadsheetApp.openById(id); } catch (e) { ss = null; }
  }
  if (!ss) {
    ss = SpreadsheetApp.create('Scratch 線上評分紀錄');
    p.setProperty(SETTING_KEYS_.recordId, ss.getId());
    var first = ss.getSheets()[0];
    first.setName(CONFIG_SHEET_);
    first.getRange(1, 1, 1, CONFIG_HEADER_.length).setValues([CONFIG_HEADER_]).setFontWeight('bold');
    first.setFrozenRows(1);
  }
  return ss;
}

function configSheet_() {
  var ss = getRecordSpreadsheet_();
  var sh = ss.getSheetByName(CONFIG_SHEET_);
  if (!sh) {
    sh = ss.insertSheet(CONFIG_SHEET_, 0);
    sh.getRange(1, 1, 1, CONFIG_HEADER_.length).setValues([CONFIG_HEADER_]).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  // ID 欄設為純文字，避免長數字被轉成科學記號
  sh.getRange('A:A').setNumberFormat('@');
  sh.getRange('C:C').setNumberFormat('@');
  return sh;
}

function findConfigRow_(sh, courseId, courseWorkId) {
  var last = sh.getLastRow();
  if (last < 2) return -1;
  var vals = sh.getRange(2, 1, last - 1, 3).getValues();
  for (var i = 0; i < vals.length; i++) {
    if (String(vals[i][0]) === String(courseId) && String(vals[i][2]) === String(courseWorkId)) return i + 2;
  }
  return -1;
}

/** 儲存（或更新）作業的量表設定 */
function saveAssignmentConfig(cfg) {
  if (cfg.rubric) validateRubric_(cfg.rubric);
  var sh = configSheet_();
  var row = findConfigRow_(sh, cfg.courseId, cfg.courseWorkId);
  var existing = row > 0 ? sh.getRange(row, 1, 1, CONFIG_HEADER_.length).getValues()[0] : null;
  var sheetName = (existing && existing[6]) || recordSheetName_(cfg.title, cfg.courseName);
  var values = [[
    String(cfg.courseId), cfg.courseName || '', String(cfg.courseWorkId), cfg.title || '',
    cfg.maxPoints || '', cfg.rubric ? JSON.stringify(cfg.rubric) : (existing ? existing[5] : ''),
    sheetName, new Date()
  ]];
  if (row > 0) sh.getRange(row, 1, 1, CONFIG_HEADER_.length).setValues(values);
  else sh.appendRow(values[0]);
  return getAssignmentConfig(cfg.courseId, cfg.courseWorkId);
}

function getAssignmentConfig(courseId, courseWorkId) {
  var sh = configSheet_();
  var row = findConfigRow_(sh, courseId, courseWorkId);
  if (row < 0) return null;
  var v = sh.getRange(row, 1, 1, CONFIG_HEADER_.length).getValues()[0];
  var rubric = null;
  try { rubric = v[5] ? JSON.parse(v[5]) : null; } catch (e) { rubric = null; }
  return {
    courseId: String(v[0]), courseName: v[1], courseWorkId: String(v[2]), title: v[3],
    maxPoints: v[4], rubric: rubric, sheetName: v[6]
  };
}

/** 列出已存的量表，供新作業套用 */
function listSavedRubrics() {
  var sh = configSheet_();
  var last = sh.getLastRow();
  if (last < 2) return [];
  var seen = {};
  return sh.getRange(2, 1, last - 1, CONFIG_HEADER_.length).getValues()
    .filter(function (v) { return v[5]; })
    .map(function (v) {
      try { return { title: v[3], rubric: JSON.parse(v[5]) }; } catch (e) { return null; }
    })
    .filter(function (x) {
      if (!x) return false;
      var k = x.title + JSON.stringify(x.rubric.criteria);
      if (seen[k]) return false;
      seen[k] = true;
      return true;
    });
}

function recordSheetName_(title, courseName) {
  var name = (String(title || '作業') + '｜' + String(courseName || '')).replace(/[\[\]\*\?\/\\:]/g, ' ');
  return name.slice(0, 95);
}

function resultHeader_(rubric) {
  var crit = (rubric && rubric.criteria) || [];
  return ['學生', 'Email', '繳交狀態', '檔案']
    .concat(crit.map(function (c) { return c.name + '(' + c.max + ')'; }))
    .concat(['量表總分', '最終成績', '給學生的評語', '老師備註', '各項評分理由', '成績寫入', '評語寄送', '更新時間', 'submissionId']);
}

/**
 * 儲存評分結果（依 submissionId 更新或新增）。
 * @param {Object} meta {courseId, courseName, courseWorkId, title, maxPoints, rubric}
 * @param {Array} rows 前端的列資料
 */
function saveResults(meta, rows) {
  var cfg = getAssignmentConfig(meta.courseId, meta.courseWorkId) || saveAssignmentConfig(meta);
  if (meta.rubric && JSON.stringify(meta.rubric) !== JSON.stringify(cfg.rubric)) cfg = saveAssignmentConfig(meta);
  var ss = getRecordSpreadsheet_();
  var sh = ss.getSheetByName(cfg.sheetName) || ss.insertSheet(cfg.sheetName);
  var header = resultHeader_(meta.rubric);
  sh.getRange(1, 1, 1, header.length).setValues([header]).setFontWeight('bold');
  sh.setFrozenRows(1);
  var idCol = header.length;
  sh.getRange(1, idCol, sh.getMaxRows(), 1).setNumberFormat('@');

  var last = sh.getLastRow();
  var index = {};
  if (last >= 2) {
    sh.getRange(2, idCol, last - 1, 1).getValues().forEach(function (v, i) { index[String(v[0])] = i + 2; });
  }
  var nCrit = (meta.rubric && meta.rubric.criteria.length) || 0;
  var now = new Date();
  rows.forEach(function (r) {
    var scores = [];
    for (var i = 0; i < nCrit; i++) scores.push(r.scores && r.scores[i] !== null && r.scores[i] !== undefined ? r.scores[i] : '');
    var reasons = (r.reasons || []).map(function (x, i) {
      return x ? (meta.rubric.criteria[i] ? meta.rubric.criteria[i].name : '') + '：' + x : '';
    }).filter(String).join('\n');
    var line = [r.name || '', r.email || '', r.state || '', r.fileTitle || '']
      .concat(scores)
      .concat([numOrBlank_(r.total), numOrBlank_(r.finalGrade), r.comment || '', r.teacherNote || '', reasons,
        r.gradeStatus || '', r.mailStatus || '', now, String(r.submissionId)]);
    var at = index[String(r.submissionId)];
    if (at) sh.getRange(at, 1, 1, line.length).setValues([line]);
    else { sh.appendRow(line); index[String(r.submissionId)] = sh.getLastRow(); }
  });
  return { url: ss.getUrl() + '#gid=' + sh.getSheetId(), saved: rows.length };
}

/** 讀回先前儲存的結果，讓老師可以接續評分 */
function loadResults(courseId, courseWorkId) {
  var cfg = getAssignmentConfig(courseId, courseWorkId);
  if (!cfg) return { config: null, rows: {} };
  var ss = getRecordSpreadsheet_();
  var sh = ss.getSheetByName(cfg.sheetName);
  var rows = {};
  if (sh && sh.getLastRow() >= 2) {
    var data = sh.getDataRange().getValues();
    var header = data[0];
    var nCrit = header.length - 4 - 9;
    for (var i = 1; i < data.length; i++) {
      var v = data[i];
      var id = String(v[header.length - 1]);
      var off = 4 + nCrit;
      rows[id] = {
        scores: v.slice(4, off).map(function (x) { return x === '' ? null : Number(x); }),
        total: v[off] === '' ? null : Number(v[off]),
        finalGrade: v[off + 1] === '' ? null : Number(v[off + 1]),
        comment: v[off + 2],
        teacherNote: v[off + 3],
        reasonsText: v[off + 4],
        gradeStatus: v[off + 5],
        mailStatus: v[off + 6]
      };
    }
  }
  return {
    config: cfg,
    url: sh ? ss.getUrl() + '#gid=' + sh.getSheetId() : ss.getUrl(),
    rows: rows
  };
}

function numOrBlank_(x) {
  return x === null || x === undefined || x === '' || isNaN(Number(x)) ? '' : Number(x);
}
