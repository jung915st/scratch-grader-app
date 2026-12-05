/**
 * 以 Gemini API 依評分量表評分。
 *
 * 送出的資料只有：量表、積木特徵與虛擬碼、代號（例如「S07」）。不送出學生姓名或 Email。
 * 金鑰存在使用者屬性（見 Settings.gs），不寫在程式碼中。
 */

var GEMINI_BASE_ = 'https://generativelanguage.googleapis.com/v1beta/';

function listGeminiModels() {
  var res = UrlFetchApp.fetch(GEMINI_BASE_ + 'models?pageSize=200', {
    method: 'get',
    headers: { 'x-goog-api-key': getGeminiKey_() },
    muteHttpExceptions: true
  });
  if (res.getResponseCode() !== 200) {
    throw new Error('Gemini 金鑰檢查失敗（HTTP ' + res.getResponseCode() + '）：' + res.getContentText().slice(0, 300));
  }
  var data = JSON.parse(res.getContentText());
  return (data.models || [])
    .filter(function (m) { return (m.supportedGenerationMethods || []).indexOf('generateContent') >= 0; })
    .map(function (m) { return { id: m.name.replace(/^models\//, ''), name: m.displayName || m.name }; });
}

/**
 * @param {Object} features extractFeatures() 結果
 * @param {Object} rubric {title, description, maxPoints, criteria:[{name, max, description}]}
 * @param {string} label 學生代號
 * @param {string} extra 老師額外指示
 * @return {{criteria:Array<{name,score,max,reason}>, total:number, comment:string, teacherNote:string, model:string}}
 */
function gradeWithGemini_(features, rubric, label, extra) {
  validateRubric_(rubric);
  var settings = getSettings();
  var model = settings.geminiModel || DEFAULT_GEMINI_MODEL;

  var body = {
    systemInstruction: { parts: [{ text: buildSystemPrompt_() }] },
    contents: [{ role: 'user', parts: [{ text: buildUserPrompt_(features, rubric, label, extra) }] }],
    generationConfig: {
      responseMimeType: 'application/json',
      responseSchema: gradingSchema_()
    }
  };

  var json = callGemini_(model, body);
  return normalizeGrading_(json, rubric, model);
}

function buildSystemPrompt_() {
  return [
    '你是台灣國小資訊科老師的評分助理，負責依評分量表批改學生的 Scratch 3 作品。',
    '你看到的是程式自動擷取的積木結構與虛擬碼（opcode 形式），無法實際執行作品，請只依據看得到的積木判斷功能是否實作。',
    '評分原則：',
    '1. 每個準則給 0 到該準則滿分之間的整數分數；若量表有等級分數，盡量對應等級。',
    '2. reason 寫給老師看，40 字以內，具體指出看到或缺少的積木／角色／變數，不要用「表現待加強」這類籠統用語。',
    '3. comment 是給學生的評語，使用繁體中文、以「你」稱呼，80 到 150 字：先具體肯定做得好的地方，再給 1 到 2 個可以馬上動手改進的建議，語氣溫暖，適合國小高年級。不要提到 AI、分數或量表名稱。',
    '4. teacherNote 只寫需要老師注意的事（例如：疑似只有範例程式、角色沒有程式、檔案像是未完成），沒有就留空字串。',
    '5. 只輸出符合結構的 JSON。'
  ].join('\n');
}

function buildUserPrompt_(features, rubric, label, extra) {
  var crit = rubric.criteria.map(function (c, i) {
    return (i + 1) + '. ' + c.name + '（滿分 ' + c.max + '）' + (c.description ? '：' + c.description : '');
  }).join('\n');
  var s = features.summary, g = features.signals;
  var stats = {
    角色數: s.sprites.length,
    舞台背景數: s.stage ? s.stage.backdrops : 0,
    積木總數: s.totalBlocks,
    腳本數: s.totalScripts,
    變數: s.variables,
    清單: s.lists,
    廣播: s.broadcasts,
    擴充功能: s.extensions,
    各類積木數: s.categories,
    當按鍵被按下: g.whenKeyPressed,
    迴圈中偵測按鍵: g.keyPolling,
    滑鼠控制: g.mouseControl,
    隨機移動的角色: g.randomMotion,
    碰撞偵測: g.touching,
    顏色碰撞次數: g.touchingColor,
    變數增減: g.variableChanges,
    變數設定: g.variableSets,
    使用內建計時器: g.usesTimer,
    迴圈倒數: g.countdownLoop,
    停止積木數: g.stopBlocks,
    條件內切換造型次數: g.costumeSwitchInIf,
    切換造型次數: g.costumeSwitch,
    切換背景次數: g.backdropSwitch,
    分身數: g.clones,
    音效積木數: g.soundBlocks,
    說話思考積木數: g.sayThink,
    特效積木數: g.effects,
    沒有程式的角色: g.emptySprites
  };
  return [
    '# 作業：' + (rubric.title || ''),
    rubric.description ? '題目說明：' + rubric.description : '',
    '',
    '# 評分量表（準則名稱請原樣回傳）',
    crit,
    '',
    extra ? '# 老師的補充指示\n' + extra + '\n' : '',
    '# 學生代號：' + label,
    '',
    '# 統計與訊號',
    JSON.stringify(stats),
    '',
    '# 積木虛擬碼',
    features.scriptText
  ].join('\n');
}

function gradingSchema_() {
  return {
    type: 'OBJECT',
    properties: {
      criteria: {
        type: 'ARRAY',
        items: {
          type: 'OBJECT',
          properties: {
            name: { type: 'STRING' },
            score: { type: 'INTEGER' },
            reason: { type: 'STRING' }
          },
          required: ['name', 'score', 'reason']
        }
      },
      comment: { type: 'STRING' },
      teacherNote: { type: 'STRING' }
    },
    required: ['criteria', 'comment', 'teacherNote']
  };
}

function callGemini_(model, body) {
  var url = GEMINI_BASE_ + 'models/' + encodeURIComponent(model) + ':generateContent';
  var key = getGeminiKey_();
  var lastErr = '';
  for (var attempt = 0; attempt < 4; attempt++) {
    var res = UrlFetchApp.fetch(url, {
      method: 'post',
      contentType: 'application/json',
      headers: { 'x-goog-api-key': key },
      payload: JSON.stringify(body),
      muteHttpExceptions: true
    });
    var code = res.getResponseCode();
    var text = res.getContentText();
    if (code === 200) {
      var data = JSON.parse(text);
      var cand = (data.candidates || [])[0];
      if (!cand || !cand.content) {
        var reason = (data.promptFeedback && data.promptFeedback.blockReason) || (cand && cand.finishReason) || '無內容';
        throw new Error('Gemini 沒有回傳結果：' + reason);
      }
      var out = (cand.content.parts || [])
        .filter(function (p) { return p.text && !p.thought; })
        .map(function (p) { return p.text; })
        .join('');
      try {
        return JSON.parse(stripFence_(out));
      } catch (e) {
        lastErr = '回傳不是有效 JSON：' + out.slice(0, 200);
        continue; // 重試一次
      }
    }
    lastErr = 'HTTP ' + code + '：' + text.slice(0, 300);
    if (code === 429 || code >= 500) {
      Utilities.sleep(Math.pow(2, attempt) * 2000);
      continue;
    }
    break;
  }
  throw new Error('Gemini 呼叫失敗，' + lastErr);
}

function stripFence_(s) {
  return String(s).trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '');
}

/** 對齊量表、限制分數範圍、計算總分 */
function normalizeGrading_(json, rubric, model) {
  var got = json.criteria || [];
  var criteria = rubric.criteria.map(function (c, i) {
    var m = got.filter(function (x) { return x && x.name === c.name; })[0] || got[i] || {};
    var score = Math.round(Number(m.score));
    if (!isFinite(score)) score = 0;
    score = Math.max(0, Math.min(Number(c.max), score));
    return { name: c.name, max: Number(c.max), score: score, reason: String(m.reason || '') };
  });
  var total = criteria.reduce(function (a, c) { return a + c.score; }, 0);
  return {
    criteria: criteria,
    total: total,
    comment: String(json.comment || ''),
    teacherNote: String(json.teacherNote || ''),
    model: model
  };
}

function validateRubric_(r) {
  if (!r || !Array.isArray(r.criteria) || !r.criteria.length) {
    throw new Error('請先設定評分量表（至少一個準則）');
  }
  r.criteria.forEach(function (c) {
    if (!c.name || !(Number(c.max) > 0)) throw new Error('量表準則需有名稱與大於 0 的滿分');
  });
}
