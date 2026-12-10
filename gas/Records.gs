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

var RESULT_FIXED_HEAD_ = ['submissionId', '學生', 'Email', '繳交狀態', '檔案'];
var RESULT_FIXED_TAIL_ = ['量表總分', '最終成績', '給學生的評語', '老師備註', '各項評分理由', '說明文件檢查', '成績寫入', '評語寄送', '更新時間'];

/** 說明文件準則在表頭前加「文件:」，讀回時去掉 */
function critHeader_(c) { return (c.target === 'doc' ? '文件:' : '') + c.name + '(' + c.max + ')'; }
function critNameOf_(h) { return String(h).replace(/\(\d+(\.\d+)?\)$/, '').replace(/^文件:/, ''); }

function resultHeader_(rubric) {
  var crit = (rubric && rubric.criteria) || [];
  return RESULT_FIXED_HEAD_.concat(crit.map(critHeader_)).concat(RESULT_FIXED_TAIL_);
}

/** 讀出工作表內容，依「表頭名稱」轉成物件，量表欄位改用準則名稱為鍵。表頭改變時也能正確對應。 */
function readResultSheet_(sh) {
  var out = {};
  if (!sh || sh.getLastRow() < 2) return out;
  var data = sh.getDataRange().getValues();
  var header = data[0].map(String);
  var critCols = [];
  var a = header.indexOf('檔案'), b = header.indexOf('量表總分');
  if (a >= 0 && b > a) for (var c = a + 1; c < b; c++) critCols.push(c);
  var idIdx = header.indexOf('submissionId');
  if (idIdx < 0) return out;
  for (var i = 1; i < data.length; i++) {
    var v = data[i];
    var id = String(v[idIdx]);
    if (!id) continue;
    var rec = { scoreMap: {} };
    header.forEach(function (h, j) { rec[h] = v[j]; });
    critCols.forEach(function (j) { rec.scoreMap[critNameOf_(header[j])] = v[j]; });
    out[id] = rec;
  }
  return out;
}

/**
 * 儲存評分結果（依 submissionId 更新或新增）。整張表依目前量表重寫，量表調整後舊資料依準則名稱保留。
 * @param {Object} meta {courseId, courseName, courseWorkId, title, maxPoints, rubric}
 * @param {Array} rows 前端的列資料
 */
function saveResults(meta, rows) {
  var cfg = getAssignmentConfig(meta.courseId, meta.courseWorkId) || saveAssignmentConfig(meta);
  if (meta.rubric && JSON.stringify(meta.rubric) !== JSON.stringify(cfg.rubric)) cfg = saveAssignmentConfig(meta);
  var ss = getRecordSpreadsheet_();
  var sh = ss.getSheetByName(cfg.sheetName) || ss.insertSheet(cfg.sheetName);
  var crit = (meta.rubric && meta.rubric.criteria) || [];
  var header = resultHeader_(meta.rubric);

  var records = readResultSheet_(sh);
  var order = Object.keys(records);
  var now = new Date();
  rows.forEach(function (r) {
    var id = String(r.submissionId);
    var reasons = (r.reasons || []).map(function (x, i) {
      return x ? (crit[i] ? crit[i].name : '') + '：' + x : '';
    }).filter(String).join('\n') || r.reasonsText || '';
    var rec = { scoreMap: {} };
    crit.forEach(function (c, i) {
      var x = r.scores ? r.scores[i] : null;
      rec.scoreMap[c.name] = x === null || x === undefined ? '' : x;
    });
    rec.submissionId = id; rec['學生'] = r.name || ''; rec['Email'] = r.email || '';
    rec['繳交狀態'] = r.state || ''; rec['檔案'] = r.fileTitle || '';
    rec['量表總分'] = numOrBlank_(r.total); rec['最終成績'] = numOrBlank_(r.finalGrade);
    rec['給學生的評語'] = r.comment || ''; rec['老師備註'] = r.teacherNote || '';
    rec['各項評分理由'] = reasons; rec['說明文件檢查'] = r.docCheck || '';
    rec['成績寫入'] = r.gradeStatus || ''; rec['評語寄送'] = r.mailStatus || '';
    rec['更新時間'] = now;
    if (!records[id]) order.push(id);
    records[id] = rec;
  });

  var table = [header].concat(order.map(function (id) {
    var rec = records[id];
    return header.map(function (h, j) {
      if (j >= RESULT_FIXED_HEAD_.length && j < header.length - RESULT_FIXED_TAIL_.length) {
        var v = rec.scoreMap[critNameOf_(h)];
        return v === undefined ? '' : v;
      }
      return rec[h] === undefined ? '' : rec[h];
    });
  }));

  sh.clearContents();
  sh.getRange(1, 1, table.length, 1).setNumberFormat('@'); // submissionId 純文字
  sh.getRange(1, 1, table.length, header.length).setValues(table);
  sh.getRange(1, 1, 1, header.length).setFontWeight('bold');
  sh.setFrozenRows(1);
  return { url: ss.getUrl() + '#gid=' + sh.getSheetId(), saved: rows.length };
}

/** 讀回先前儲存的結果，讓老師可以接續評分。scoreMap 以準則名稱為鍵。 */
function loadResults(courseId, courseWorkId) {
  var cfg = getAssignmentConfig(courseId, courseWorkId);
  if (!cfg) return { config: null, rows: {} };
  var ss = getRecordSpreadsheet_();
  var sh = ss.getSheetByName(cfg.sheetName);
  var recs = readResultSheet_(sh);
  var rows = {};
  Object.keys(recs).forEach(function (id) {
    var v = recs[id];
    var scoreMap = {};
    Object.keys(v.scoreMap).forEach(function (k) {
      scoreMap[k] = v.scoreMap[k] === '' ? null : Number(v.scoreMap[k]);
    });
    rows[id] = {
      scoreMap: scoreMap,
      total: v['量表總分'] === '' || v['量表總分'] === undefined ? null : Number(v['量表總分']),
      finalGrade: v['最終成績'] === '' || v['最終成績'] === undefined ? null : Number(v['最終成績']),
      comment: v['給學生的評語'] || '',
      teacherNote: v['老師備註'] || '',
      reasonsText: v['各項評分理由'] || '',
      docCheck: v['說明文件檢查'] || '',
      gradeStatus: v['成績寫入'] || '',
      mailStatus: v['評語寄送'] || ''
    };
  });
  return {
    config: cfg,
    url: sh ? ss.getUrl() + '#gid=' + sh.getSheetId() : ss.getUrl(),
    rows: rows
  };
}

function numOrBlank_(x) {
  return x === null || x === undefined || x === '' || isNaN(Number(x)) ? '' : Number(x);
}
