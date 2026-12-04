/**
 * 個人設定，存在「使用者屬性」中。每位老師複製專案後各自設定，不會互相影響。
 */

var DEFAULT_GEMINI_MODEL = 'gemini-3.6-flash';

var SETTING_KEYS_ = {
  geminiKey: 'GEMINI_API_KEY',
  geminiModel: 'GEMINI_MODEL',
  recordId: 'RECORD_SPREADSHEET_ID',
  mailSender: 'MAIL_SENDER_NAME',
  mailSignature: 'MAIL_SIGNATURE',
  mailIncludeScores: 'MAIL_INCLUDE_SCORES'
};

function props_() {
  return PropertiesService.getUserProperties();
}

function getSettings() {
  var p = props_();
  var recordId = p.getProperty(SETTING_KEYS_.recordId);
  return {
    hasGeminiKey: !!p.getProperty(SETTING_KEYS_.geminiKey),
    geminiModel: p.getProperty(SETTING_KEYS_.geminiModel) || DEFAULT_GEMINI_MODEL,
    recordUrl: recordId ? 'https://docs.google.com/spreadsheets/d/' + recordId + '/edit' : '',
    mailSender: p.getProperty(SETTING_KEYS_.mailSender) || '資訊老師',
    mailSignature: p.getProperty(SETTING_KEYS_.mailSignature) || '',
    mailIncludeScores: p.getProperty(SETTING_KEYS_.mailIncludeScores) !== 'false'
  };
}

/**
 * @param {Object} s {geminiKey?, geminiModel?, mailSender?, mailSignature?, mailIncludeScores?}
 *   geminiKey 為空字串時不變更；傳入 "-" 代表清除。
 */
function saveSettings(s) {
  var p = props_();
  if (s.geminiKey) {
    if (s.geminiKey === '-') p.deleteProperty(SETTING_KEYS_.geminiKey);
    else p.setProperty(SETTING_KEYS_.geminiKey, String(s.geminiKey).trim());
  }
  if (s.geminiModel) p.setProperty(SETTING_KEYS_.geminiModel, String(s.geminiModel).trim());
  if (s.mailSender !== undefined) p.setProperty(SETTING_KEYS_.mailSender, String(s.mailSender));
  if (s.mailSignature !== undefined) p.setProperty(SETTING_KEYS_.mailSignature, String(s.mailSignature));
  if (s.mailIncludeScores !== undefined) p.setProperty(SETTING_KEYS_.mailIncludeScores, String(!!s.mailIncludeScores));
  return getSettings();
}

function getGeminiKey_() {
  var k = props_().getProperty(SETTING_KEYS_.geminiKey);
  if (!k) throw new Error('尚未設定 Gemini API 金鑰，請到「設定」頁填寫');
  return k;
}

/**
 * 連線檢查：Classroom 讀取、Gemini 金鑰、寄信額度。
 */
function checkConnections() {
  var out = { classroom: null, gemini: null, mailQuota: null };
  try {
    out.classroom = { ok: true, courses: listCourses().length };
  } catch (e) {
    out.classroom = { ok: false, error: friendlyError_(e) };
  }
  try {
    var models = listGeminiModels();
    out.gemini = { ok: true, models: models.length };
  } catch (e2) {
    out.gemini = { ok: false, error: e2.message };
  }
  try {
    out.mailQuota = MailApp.getRemainingDailyQuota();
  } catch (e3) {
    out.mailQuota = null;
  }
  return out;
}

/** 把 Classroom API 常見錯誤轉成中文說明 */
function friendlyError_(e) {
  var msg = (e && e.message) || String(e);
  if (/ProjectPermissionDenied|Developer Console project is not permitted/i.test(msg)) {
    return '這份作業不是由本 App 建立，Classroom API 不允許修改成績（請改用 App 建立作業）';
  }
  if (/@ClassroomApiDisabled|Classroom API has not been used|is disabled/i.test(msg)) {
    return '學校網域尚未允許 Classroom API，請洽學校 Google 管理員開啟。原始訊息：' + msg;
  }
  if (/PERMISSION_DENIED|permission/i.test(msg)) {
    return '沒有權限：' + msg;
  }
  return msg;
}
