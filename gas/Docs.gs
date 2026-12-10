/**
 * 程式說明文件（.docx、.odt 或 Google 文件）讀取與格式檢查。
 *
 * 1. parseDocxXml() / parseOdtXml()：解析 word/document.xml 或 ODT 的 content.xml，
 *    整理出段落、表格、圖片位置與文字方塊（純 JS，可在 Node 測試）。
 * 2. analyzeDocument()：依競賽「程式說明文件」範本（國小遊戲組／國小動畫組）找出各欄位內容，
 *    檢查是否填寫、有沒有流程圖、是否照抄【範例】，結果給老師看，也一併交給 Gemini 評分。
 */

var DOCX_MIME_ = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
var GDOC_MIME_ = 'application/vnd.google-apps.document';
var DOC_MAX_IMAGES_ = 6;
var DOC_MAX_IMAGE_BYTES_ = 3 * 1024 * 1024;
var DOC_TEXT_LIMIT_ = 8000;
var DOC_CHECKED_ = '■☑☒✓✔√vVＶ';
var DOC_BOX_ = '□■☐☑☒✓✔√vVＶ';

/* ---------- 讀檔（Apps Script） ---------- */

/** 依檔名或連結判斷附件類型：sb3、doc（說明文件）、other */
function attachmentKind_(title, link) {
  var t = String(title || '').trim();
  if (/\.sb3$/i.test(t)) return 'sb3';
  if (/\.(docx?|odt|rtf|pages)$/i.test(t) || /docs\.google\.com\/document\//.test(String(link || ''))) return 'doc';
  return 'other';
}

/**
 * 讀取說明文件並分析。
 * @param {Object} req {docFileId?, docBase64?, docName?}
 * @return {{analysis:Object, images:Array<{n:number, mimeType:string, base64:string}>, skippedImages:number}}
 */
function loadAndAnalyzeDoc_(req) {
  var blob, name;
  if (req.docFileId) {
    var file = DriveApp.getFileById(req.docFileId);
    name = file.getName();
    if (file.getMimeType() === GDOC_MIME_) {
      var url = 'https://www.googleapis.com/drive/v3/files/' + encodeURIComponent(req.docFileId) +
        '/export?mimeType=' + encodeURIComponent(DOCX_MIME_);
      var res = UrlFetchApp.fetch(url, { headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }, muteHttpExceptions: true });
      if (res.getResponseCode() !== 200) throw new Error('無法匯出 Google 文件（HTTP ' + res.getResponseCode() + '）');
      blob = res.getBlob();
    } else {
      blob = file.getBlob();
    }
  } else if (req.docBase64) {
    name = req.docName || 'doc.docx';
    blob = Utilities.newBlob(Utilities.base64Decode(req.docBase64), DOCX_MIME_, name);
  } else {
    return null;
  }
  if (/\.(doc|rtf|pages|pdf)$/i.test(name || '')) {
    throw new Error('說明文件「' + name + '」不是 .docx 或 .odt，無法讀取，請學生另存為 .docx、.odt 或 Google 文件');
  }
  var parsed = readDocPackage_(blob);
  var analysis = analyzeDocument(parsed);
  analysis.fileName = name;
  var images = [], skipped = 0;
  analysis.imageRefs.forEach(function (n) {
    var img = parsed.images[n - 1];
    var mime = img && imageMime_(img.target);
    if (!img || !img.blob || !mime || img.size > DOC_MAX_IMAGE_BYTES_ || images.length >= DOC_MAX_IMAGES_) { skipped++; return; }
    images.push({ n: n, mimeType: mime, base64: Utilities.base64Encode(img.blob.getBytes()) });
  });
  return { analysis: analysis, images: images, skippedImages: skipped };
}

/** 讀取 .docx 或 .odt（兩者都是 zip） */
function readDocPackage_(blob) {
  blob.setContentType('application/zip');
  var files;
  try {
    files = Utilities.unzip(blob);
  } catch (e) {
    throw new Error('說明文件無法解壓縮，可能不是 .docx 或 .odt：' + e.message);
  }
  var byName = {};
  files.forEach(function (f) { byName[String(f.getName()).replace(/^\/+/, '')] = f; });
  var parsed, resolve;
  if (byName['word/document.xml']) {
    var relsFile = byName['word/_rels/document.xml.rels'];
    parsed = parseDocxXml(byName['word/document.xml'].getDataAsString('UTF-8'), relsFile ? parseDocxRels(relsFile.getDataAsString('UTF-8')) : {});
    resolve = resolveDocxPath_;
  } else if (byName['content.xml']) {
    parsed = parseOdtXml(byName['content.xml'].getDataAsString('UTF-8'));
    resolve = function (t) { return String(t).replace(/^\.?\//, ''); };
  } else {
    throw new Error('說明文件中找不到內文，可能不是 Word（.docx）或 ODF（.odt）文件');
  }
  parsed.images.forEach(function (img) {
    var b = img.target ? byName[resolve(img.target)] : null;
    img.blob = b || null;
    img.size = b ? b.getBytes().length : 0;
  });
  return parsed;
}

function resolveDocxPath_(target) {
  var t = String(target);
  if (t.charAt(0) === '/') return t.slice(1);
  var parts = ('word/' + t).split('/'), out = [];
  parts.forEach(function (p) { if (p === '..') out.pop(); else if (p && p !== '.') out.push(p); });
  return out.join('/');
}

function imageMime_(target) {
  var m = /\.(png|jpe?g|gif|webp)$/i.exec(String(target || ''));
  if (!m) return '';
  var ext = m[1].toLowerCase();
  return ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg' : 'image/' + ext;
}

/* ---------- 解析 document.xml（純 JS） ---------- */

/** word/_rels/document.xml.rels → { rId: target }（外部連結的圖片略過） */
function parseDocxRels(xml) {
  var out = {};
  var re = /<Relationship\b([^>]*)>/g, m;
  while ((m = re.exec(xml))) {
    var id = attr_(m[1], 'Id'), target = attr_(m[1], 'Target');
    if (id && target && attr_(m[1], 'TargetMode') !== 'External') out[id] = target;
  }
  return out;
}

/**
 * @param {string} xml word/document.xml
 * @param {Object} rels parseDocxRels() 結果
 * @return {{blocks:Array<{type:'p',text:string}|{type:'table',rows:string[][]}>, images:Array<{n,rid,target}>, shapes:number}}
 */
function parseDocxXml(xml, rels) {
  rels = rels || {};
  var blocks = [], images = [], shapes = 0;
  var tables = [];   // 巢狀表格堆疊
  var paras = [];    // 巢狀段落堆疊（文字方塊內的段落在外層段落之內）
  var skip = 0, inText = false;
  var re = /<(\/?)([A-Za-z][\w.-]*(?::[\w.-]+)?)((?:"[^"]*"|'[^']*'|[^'">])*)>|([^<]+)/g;
  var m;

  function emit(text) {
    if (tables.length) {
      var t = tables[tables.length - 1];
      if (t.cell) t.cell.push(text);
    } else {
      blocks.push({ type: 'p', text: text });
    }
  }
  function add(s) { if (paras.length) paras[paras.length - 1].text += s; }

  while ((m = re.exec(xml))) {
    if (m[4] !== undefined) {
      if (inText && !skip) add(decodeXml_(m[4]));
      continue;
    }
    var close = m[1] === '/', tag = m[2], attrs = m[3] || '';
    var selfClose = /\/\s*$/.test(attrs);
    // 相容性替代內容（mc:Fallback）、刪除的修訂、欄位指令都不算內文
    if (tag === 'mc:Fallback' || tag === 'w:delText' || tag === 'w:instrText') {
      if (!selfClose) skip += close ? -1 : 1;
      if (skip < 0) skip = 0;
      continue;
    }
    if (skip) continue;
    switch (tag) {
      case 'w:p':
        if (selfClose) { if (!close) emit(''); break; }
        if (!close) { paras.push({ text: '', box: [] }); break; }
        var p = paras.pop();
        if (!p) break;
        var text = p.text + (p.box.length ? ' 〔圖形文字：' + p.box.join(' → ') + '〕' : '');
        if (paras.length) { if (text.trim()) paras[paras.length - 1].box.push(text.trim()); }
        else emit(text);
        break;
      case 'w:t':
        inText = !close && !selfClose;
        break;
      case 'w:tab':
        if (!close) add('\t');
        break;
      case 'w:br': case 'w:cr':
        if (!close) add('\n');
        break;
      case 'w:sym':
        if (!close) add(symChar_(attr_(attrs, 'w:char'), attr_(attrs, 'w:font')));
        break;
      case 'w:tbl':
        if (!close) { tables.push({ rows: [], row: null, cell: null }); break; }
        var tb = tables.pop();
        if (!tb) break;
        if (tables.length) renderTable_(tb.rows).forEach(emit);
        else blocks.push({ type: 'table', rows: tb.rows });
        break;
      case 'w:tr':
        if (!tables.length) break;
        if (!close) tables[tables.length - 1].row = [];
        else { var t1 = tables[tables.length - 1]; if (t1.row) t1.rows.push(t1.row); t1.row = null; }
        break;
      case 'w:tc':
        if (!tables.length) break;
        var t2 = tables[tables.length - 1];
        if (!close) t2.cell = [];
        else { if (t2.row && t2.cell) t2.row.push(t2.cell.join('\n').replace(/\s+$/, '')); t2.cell = null; }
        break;
      case 'a:blip': case 'v:imagedata':
        if (close) break;
        var rid = attr_(attrs, 'r:embed') || attr_(attrs, 'r:id');
        if (!rid) break;
        images.push({ n: images.length + 1, rid: rid, target: rels[rid] || '' });
        add('[圖' + images.length + ']');
        break;
      case 'wps:wsp': case 'v:rect': case 'v:roundrect': case 'v:oval':
        if (!close) shapes++;
        break;
    }
  }
  return { blocks: blocks, images: images, shapes: shapes };
}

/**
 * 解析 ODF 文字文件的 content.xml，輸出格式與 parseDocxXml() 相同。
 * 圖片的 target 是套件內路徑（例如 Pictures/xxx.png）。
 */
function parseOdtXml(xml) {
  var blocks = [], images = [], shapes = 0;
  var tables = [], paras = [];
  var skip = 0;
  var re = /<(\/?)([A-Za-z][\w.-]*(?::[\w.-]+)?)((?:"[^"]*"|'[^']*'|[^'">])*)>|([^<]+)/g;
  var m;
  var SKIP = { 'office:annotation': 1, 'text:tracked-changes': 1, 'svg:title': 1, 'svg:desc': 1, 'office:forms': 1, 'text:sequence-decls': 1, 'office:automatic-styles': 1, 'office:font-face-decls': 1, 'office:scripts': 1 };

  function emit(text) {
    if (tables.length) {
      var t = tables[tables.length - 1];
      if (t.cell) t.cell.push(text);
    } else {
      blocks.push({ type: 'p', text: text });
    }
  }
  function add(s) { if (paras.length) paras[paras.length - 1].text += s; }

  while ((m = re.exec(xml))) {
    if (m[4] !== undefined) {
      if (!skip) add(decodeXml_(m[4]));
      continue;
    }
    var close = m[1] === '/', tag = m[2], attrs = m[3] || '';
    var selfClose = /\/\s*$/.test(attrs);
    if (SKIP[tag]) {
      if (!selfClose) skip += close ? -1 : 1;
      if (skip < 0) skip = 0;
      continue;
    }
    if (skip) continue;
    switch (tag) {
      case 'text:p': case 'text:h':
        if (selfClose) { if (!close) { if (paras.length) paras[paras.length - 1].box.push(''); else emit(''); } break; }
        if (!close) { paras.push({ text: '', box: [] }); break; }
        var p = paras.pop();
        if (!p) break;
        var text = p.text + (p.box.length ? ' 〔圖形文字：' + p.box.filter(String).join(' → ') + '〕' : '');
        if (paras.length) { if (text.trim()) paras[paras.length - 1].box.push(text.trim()); }
        else emit(text);
        break;
      case 'text:s':
        if (!close) add(new Array((parseInt(attr_(attrs, 'text:c'), 10) || 1) + 1).join(' '));
        break;
      case 'text:tab':
        if (!close) add('\t');
        break;
      case 'text:line-break':
        if (!close) add('\n');
        break;
      case 'table:table':
        if (selfClose) break;
        if (!close) { tables.push({ rows: [], row: null, cell: null }); break; }
        var tb = tables.pop();
        if (!tb) break;
        if (tables.length) renderTable_(tb.rows).forEach(emit);
        else blocks.push({ type: 'table', rows: tb.rows });
        break;
      case 'table:table-row':
        if (!tables.length || selfClose) break;
        if (!close) tables[tables.length - 1].row = [];
        else { var t1 = tables[tables.length - 1]; if (t1.row) t1.rows.push(t1.row); t1.row = null; }
        break;
      case 'table:table-cell': case 'table:covered-table-cell':
        if (!tables.length) break;
        var t2 = tables[tables.length - 1];
        if (tag === 'table:covered-table-cell') {
          // 合併儲存格被蓋住的部分：保留空格，讓欄位位置與 .docx 一致
          if (!close && t2.row) t2.row.push('');
          break;
        }
        if (selfClose) { if (!close && t2.row) t2.row.push(''); break; }
        if (!close) t2.cell = [];
        else { if (t2.row && t2.cell) t2.row.push(t2.cell.join('\n').replace(/\s+$/, '')); t2.cell = null; }
        break;
      case 'draw:image':
        if (close) break;
        var href = attr_(attrs, 'xlink:href');
        if (!href || /^https?:/i.test(href)) break;
        images.push({ n: images.length + 1, rid: href, target: href });
        if (paras.length) add('[圖' + images.length + ']');
        else emit('[圖' + images.length + ']');
        break;
      case 'draw:custom-shape': case 'draw:rect': case 'draw:ellipse': case 'draw:polygon':
        if (!close) shapes++;
        break;
    }
  }
  return { blocks: blocks, images: images, shapes: shapes };
}

function attr_(attrs, name) {
  var m = new RegExp('(?:^|\\s)' + name.replace(/[.:]/g, '\\$&') + '\\s*=\\s*("([^"]*)"|\'([^\']*)\')').exec(attrs);
  return m ? decodeXml_(m[2] !== undefined ? m[2] : m[3]) : '';
}

function decodeXml_(s) {
  return String(s).replace(/&(#x[0-9a-f]+|#\d+|lt|gt|amp|quot|apos);/gi, function (all, e) {
    var k = e.toLowerCase();
    if (k === 'lt') return '<';
    if (k === 'gt') return '>';
    if (k === 'amp') return '&';
    if (k === 'quot') return '"';
    if (k === 'apos') return "'";
    var code = k.charAt(1) === 'x' ? parseInt(k.slice(2), 16) : parseInt(k.slice(1), 10);
    return isFinite(code) ? String.fromCharCode(code) : all;
  });
}

/** Wingdings 符號中的勾選框 */
function symChar_(hex, font) {
  var c = parseInt(String(hex || '').slice(-2), 16);
  if (/wingdings\s*2/i.test(font || '')) {
    if (c === 0x52 || c === 0x54 || c === 0x50) return '☑';
    if (c === 0xA3 || c === 0x2A) return '☐';
    return '';
  }
  if (c === 0xFE || c === 0xFD || c === 0xFC || c === 0x6E || c === 0x78) return '☑';
  if (c === 0xA8 || c === 0x6F || c === 0x71) return '☐';
  return '';
}

/** 表格轉文字：單欄的列照段落輸出，多欄的列以「｜」分隔 */
function renderTable_(rows) {
  var lines = [];
  rows.forEach(function (row) {
    if (row.length === 1) {
      String(row[0]).split('\n').forEach(function (l) { lines.push(l); });
    } else {
      lines.push(row.map(function (c) { return String(c).replace(/\s*\n\s*/g, ' ').trim(); }).join(' ｜ '));
    }
  });
  return lines;
}

function renderDocBlocks_(blocks) {
  var lines = [];
  blocks.forEach(function (b) {
    if (b.type === 'table') renderTable_(b.rows).forEach(function (l) { lines.push(l); });
    else lines.push(b.text);
  });
  return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

/* ---------- 範本欄位分析（純 JS） ---------- */

var NUM_ = '[一二三四五六七八九十\\d]+';
var BOXQ_ = '([' + DOC_BOX_ + '])?';

/** 遊戲組範本的欄位標記，依出現位置切出各欄內容 */
var GAME_MARKERS_ = [
  { key: 'goal', label: '遊戲目標', re: /玩家在這個遊戲的目標是\s*[:：]?/g },
  { key: 'rulesIntro', boundary: true, re: /這個遊戲的規則條件及玩家任務挑戰是\s*[:：]?/g },
  { key: 'task', label: '任務', re: new RegExp('^[ \\t]*(?:[(（]\\s*自行增加任務\\s*[)）]|任務\\s*(' + NUM_ + '))\\s*[:：]', 'gm') },
  { key: 'rule', label: '規則', re: new RegExp('^[ \\t]*(?:[(（]\\s*自行增加規則\\s*[)）]|規則\\s*(' + NUM_ + '))\\s*[:：]', 'gm') },
  { key: 'creative', label: '最有創意的設計', re: /這個遊戲中最有創意的設計是\s*[:：]?/g },
  { key: 'testIntro', boundary: true, section: 'test', re: /在設計開發過程中[^\n]*(?:\n[^\n]*請勾選[^\n]*)?/g },
  { key: 'test_func', label: '測試修正－功能', check: true, re: new RegExp('^[ \\t]*' + BOXQ_ + '[ \\t]*功能部[份分][ \\t]*[:：]?', 'gm') },
  { key: 'test_ux', label: '測試修正－操作體驗', check: true, re: new RegExp('^[ \\t]*' + BOXQ_ + '[ \\t]*操作體驗[ \\t]*[:：]?', 'gm') },
  { key: 'test_play', label: '測試修正－可玩性', check: true, re: new RegExp('^[ \\t]*' + BOXQ_ + '[ \\t]*可玩性[ \\t]*[:：]?', 'gm') },
  { key: 'other', label: '其他', check: true, re: new RegExp('^[ \\t]*' + BOXQ_ + '[ \\t]*其他[ \\t]*(?:[(（][^)）\\n]*[)）])?[ \\t]*[:：]?', 'gm') },
  { key: 'manual', label: '說明書簡介', section: 'manual', re: /請為你的遊戲玩家撰寫一個簡單的說明書[^\n]*/g },
  { key: 'man_fun', label: '說明書－趣味性', check: true, re: new RegExp('^[ \\t]*' + BOXQ_ + '[ \\t]*趣味性[ \\t]*[:：]?', 'gm') },
  { key: 'man_interact', label: '說明書－互動性', check: true, re: new RegExp('^[ \\t]*' + BOXQ_ + '[ \\t]*互動性[ \\t]*[:：]?', 'gm') },
  { key: 'man_rich', label: '說明書－內容豐富', check: true, re: new RegExp('^[ \\t]*' + BOXQ_ + '[ \\t]*內容豐富度?[ \\t]*[:：]?', 'gm') }
];

/**
 * @param {Object} parsed parseDocxXml() 結果
 * @return {{type:string, typeLabel:string, groupChecked:boolean, title:string, fields:Array, checks:Array, stats:Object, text:string, imageRefs:number[]}}
 */
function analyzeDocument(parsed) {
  var blocks = parsed.blocks || [];
  var exIdx = -1;
  for (var i = 0; i < blocks.length; i++) {
    if (blocks[i].type === 'p' && /^\s*[【\[]\s*範\s*例\s*[】\]]\s*$/.test(blocks[i].text)) { exIdx = i; break; }
  }
  var part = analyzePart_(exIdx >= 0 ? blocks.slice(0, exIdx) : blocks);
  var exampleText = exIdx >= 0 ? renderDocBlocks_(blocks.slice(exIdx + 1)) : '';
  var inExample = false;
  // 學生沒填上面的表格，而是直接改寫【範例】表格：範例題目已被換掉時，改用範例區的內容
  if (exIdx >= 0 && part.chars < 30) {
    var ex = analyzePart_(blocks.slice(0, 1).concat(blocks.slice(exIdx + 1)));
    var official = KNOWN_EXAMPLE_TITLES_.some(function (t) { return ex.title.indexOf(t) >= 0; });
    if (!official && ex.chars >= 30) {
      ex.kind = ex.kind.type === 'unknown' ? part.kind : ex.kind;
      part = ex; exampleText = ''; inExample = true;
    }
  }
  var kind = part.kind, text = part.text;
  var blanks = (text.match(/_{3,}|＿{2,}/g) || []).length;
  var refs = [];
  text.replace(/\[圖(\d+)\]/g, function (a, n) { refs.push(Number(n)); return a; });
  var similarity = exampleText ? containment_(part.content, exampleText, 4) : 0;

  var checks = [];
  checks.push({ label: '組別', ok: kind.groupChecked, detail: kind.groupChecked ? kind.typeLabel : (kind.typeLabel ? '未勾選（依內容判斷為' + kind.typeLabel + '）' : '未勾選，也看不出是哪一組') });
  checks.push({ label: '題目', ok: !!part.title, detail: part.title || '未填寫' });
  checks = checks.concat(part.info.checks);
  checks.push({ label: '未填空格', ok: blanks === 0, detail: blanks ? '還有 ' + blanks + ' 處底線空格' : '沒有' });
  checks.push({ label: '內容字數', ok: part.chars >= 120, detail: part.chars + ' 字' });
  if (exampleText) {
    checks.push({ label: '與範例比對', ok: similarity < 0.5, detail: similarity >= 0.5 ? '與【範例】內容相似度 ' + Math.round(similarity * 100) + '%，疑似照抄' : '相似度 ' + Math.round(similarity * 100) + '%' });
  }
  if (inExample) checks.push({ label: '填寫位置', ok: false, detail: '內容寫在【範例】表格中（上方表格空白），已改讀範例區' });

  return {
    type: kind.type,
    typeLabel: kind.typeLabel,
    groupChecked: kind.groupChecked,
    title: part.title,
    fields: part.info.fields,
    checks: checks,
    stats: { chars: part.chars, blanks: blanks, images: refs.length, shapes: parsed.shapes || 0, exampleSimilarity: Math.round(similarity * 100) / 100, hasExample: exIdx >= 0 },
    text: text.length > DOC_TEXT_LIMIT_ ? text.slice(0, DOC_TEXT_LIMIT_) + '\n…（以下省略）' : text,
    imageRefs: refs
  };
}

/** 範本附的【範例】題目：學生沒改題目時，範例區不算學生作品 */
var KNOWN_EXAMPLE_TITLES_ = ['小樹苗的奇幻校園之旅', '地震來了'];

function analyzePart_(blocks) {
  var text = renderDocBlocks_(blocks);
  var kind = detectDocType_(text);
  var info = kind.type === 'animation' ? analyzeAnimationDoc_(blocks) : kind.type === 'game' ? analyzeGameDoc_(text) : { fields: [], checks: [] };
  var content = info.fields.map(function (f) { return f.text; }).join('\n');
  if (kind.type === 'unknown') content = text;
  return { text: text, kind: kind, title: docTitle_(text), info: info, content: content, chars: plainChars_(content).length };
}

function detectDocType_(text) {
  var head = text.slice(0, 800);
  var box = '[' + DOC_CHECKED_ + ']\\s*';
  if (new RegExp(box + '國小動畫').test(head)) return { type: 'animation', typeLabel: '國小動畫', groupChecked: true };
  if (new RegExp(box + '國小遊戲').test(head)) return { type: 'game', typeLabel: '國小遊戲', groupChecked: true };
  if (new RegExp(box + '國中生活應用').test(head)) return { type: 'unknown', typeLabel: '國中生活應用', groupChecked: true };
  if (/敘事設計|動畫規劃流程圖/.test(text)) return { type: 'animation', typeLabel: '國小動畫', groupChecked: false };
  if (/玩家在這個遊戲的目標|規則條件及玩家任務|遊戲玩家撰寫/.test(text)) return { type: 'game', typeLabel: '國小遊戲', groupChecked: false };
  return { type: 'unknown', typeLabel: '', groupChecked: false };
}

function docTitle_(text) {
  var m = /題目[ \t]*[:：]?[ \t]*(?:作品名稱)?[ \t]*[:：]?([^\n]*)(?:\n([^\n]*))?/.exec(text);
  if (!m) return '';
  var pick = function (s) {
    return String(s || '').split('｜').map(function (x) { return cleanField_(x); }).filter(function (x) { return plainChars_(x).length >= 2; })[0] || '';
  };
  var t = pick(m[1]);
  // 題目寫在下一行（同一格內換行）時，下一行不能是範本的其他欄位
  if (!t && m[2] && !/^\s*(任務|[一二三四五六][、.．]|\d+\s*[.．]|目標|組別)/.test(m[2])) t = pick(m[2]);
  return t.slice(0, 60);
}

function analyzeGameDoc_(text) {
  var hits = [];
  GAME_MARKERS_.forEach(function (def) {
    def.re.lastIndex = 0;
    var m;
    while ((m = def.re.exec(text))) {
      if (m[0] === '') { def.re.lastIndex++; continue; }
      var box = def.check ? m[1] : null;
      hits.push({ def: def, start: m.index, end: m.index + m[0].length, num: def.check ? '' : (m[1] || ''), box: box });
    }
  });
  hits.sort(function (a, b) { return a.start - b.start; });
  var kept = [];
  hits.forEach(function (h) { if (!kept.length || h.start >= kept[kept.length - 1].end) kept.push(h); });

  var fields = [], section = '';
  kept.forEach(function (h, i) {
    if (h.def.section) section = h.def.section;
    var raw = text.slice(h.end, i + 1 < kept.length ? kept[i + 1].start : text.length);
    var content = cleanField_(raw);
    if (h.def.boundary) return;
    var key = h.def.key, label = h.def.label;
    if (key === 'task' || key === 'rule') {
      key += h.num || '+';
      label += h.num || '（自行增加）';
    }
    if (key === 'other') {
      key = section === 'manual' ? 'man_other' : 'test_other';
      label = (section === 'manual' ? '說明書' : '測試修正') + '－其他';
    }
    var checked = h.def.check ? (h.box ? DOC_CHECKED_.indexOf(h.box) >= 0 : null) : null;
    fields.push({ key: key, label: label, text: content, checked: checked, filled: plainChars_(content).length >= 4 });
  });

  function filled(prefix) { return fields.filter(function (f) { return f.key.indexOf(prefix) === 0 && f.filled; }); }
  var goal = filled('goal').length > 0;
  var tasks = filled('task').length, rules = filled('rule').length;
  var creative = filled('creative').length > 0;
  var tests = filled('test_'), man = filled('man_');
  var mismatch = fields.filter(function (f) { return f.checked !== null && f.checked !== f.filled; });
  var checks = [
    { label: '遊戲目標', ok: goal, detail: goal ? '已填寫' : '未填寫' },
    { label: '任務與規則', ok: tasks >= 2 && rules >= 2, detail: '任務 ' + tasks + ' 個、規則 ' + rules + ' 個' + (tasks !== rules ? '（數量不一致）' : '') },
    { label: '最有創意的設計', ok: creative, detail: creative ? '已填寫' : '未填寫' },
    { label: '測試與修正', ok: tests.length >= 1, detail: tests.length ? '說明 ' + tests.length + ' 項：' + tests.map(shortLabel_).join('、') : '沒有說明' },
    { label: '玩家說明書', ok: man.length >= 1, detail: man.length ? '說明 ' + man.length + ' 項：' + man.map(shortLabel_).join('、') : '沒有說明' }
  ];
  if (mismatch.length) {
    checks.push({ label: '勾選與說明', ok: false, detail: mismatch.map(function (f) { return shortLabel_(f) + (f.checked ? '有勾選但沒寫說明' : '有寫說明但沒勾選'); }).join('；') });
  }
  return { fields: fields, checks: checks };
}

function shortLabel_(f) { return f.label.replace(/^.*－/, ''); }

/** 動畫組：從表格中找「任務N｜敘事設計｜流程圖」的列 */
function analyzeAnimationDoc_(blocks) {
  var fields = [], rows = [];
  blocks.forEach(function (b) {
    if (b.type !== 'table') return;
    b.rows.forEach(function (row) {
      var m = new RegExp('^\\s*任務\\s*(' + NUM_ + ')\\s*$').exec(String(row[0] || ''));
      if (m && row.length >= 2) rows.push({ num: m[1], story: row[1] || '', flow: row.slice(2).join('\n') });
    });
  });
  var stories = 0, flows = 0, flowMissing = [];
  rows.forEach(function (r) {
    var story = cleanField_(r.story);
    var flowText = cleanField_(r.flow.replace(/\[圖\d+\]/g, ''));
    var hasImage = /\[圖\d+\]/.test(r.flow);
    var hasShapes = /〔圖形文字：/.test(r.flow) || /〔圖形文字：/.test(r.story);
    var storyOk = plainChars_(story.replace(/〔圖形文字：[^〕]*〕/g, '')).length >= 20;
    // 文字流程圖：至少 10 個字，或用箭頭串起的步驟
    var flowOk = hasImage || hasShapes || plainChars_(flowText).length >= 10 ||
      (/→|↓|->|⇒|➜|➡/.test(flowText) && plainChars_(flowText).length >= 4);
    if (storyOk) stories++;
    if (flowOk) flows++; else if (storyOk) flowMissing.push('任務' + r.num);
    fields.push({ key: 'story' + r.num, label: '任務' + r.num + ' 敘事設計', text: story, checked: null, filled: storyOk });
    fields.push({ key: 'flow' + r.num, label: '任務' + r.num + ' 流程圖', text: (hasImage ? (r.flow.match(/\[圖\d+\]/g) || []).join('') + ' ' : '') + flowText, checked: null, filled: flowOk });
  });
  var checks = [
    { label: '任務敘事', ok: stories >= 3, detail: rows.length ? '完成 ' + stories + ' / ' + rows.length + ' 個任務' : '找不到任務表格' },
    { label: '動畫規劃流程圖', ok: rows.length > 0 && flows >= stories && flows > 0, detail: rows.length ? '有流程圖 ' + flows + ' / ' + rows.length + ' 個任務' + (flowMissing.length ? '（缺：' + flowMissing.join('、') + '）' : '') : '找不到任務表格' }
  ];
  return { fields: fields, checks: checks };
}

/** 去掉範本的底線、提示語與殘留的大題編號 */
function cleanField_(s) {
  return String(s || '')
    .replace(/_+|＿+/g, ' ')
    .replace(/[(（]\s*請勾選[^)）]*[)）]/g, ' ')
    .replace(/[(（]\s*可自行發揮[^)）]*[)）]/g, ' ')
    .replace(/你做了哪些測試與修正\s*[?？]?|為什麼要做這些測試\s*[?？]?/g, ' ')
    .replace(/(^|\n)\s*(?:[一二三四五六][、.．]|\d+\s*[.．])\s*(?=\n|$)/g, '$1')
    .replace(/\s*(?:[一二三四五六][、.．]|\d+\s*[.．])\s*$/, '')
    .replace(/^[\s:：]+/, '')
    .replace(/[ \t\u3000]+/g, ' ')
    .replace(/\s*\n\s*/g, '\n')
    .trim();
}

function plainChars_(s) {
  return String(s || '').replace(/〔圖形文字：|〕|\[圖\d+\]/g, '').replace(/[^\u3400-\u9fff\uf900-\ufaffA-Za-z0-9]/g, '');
}

/** a 的 n 字片段有多少比例出現在 b 中（0–1），用來偵測照抄範例 */
function containment_(a, b, n) {
  a = plainChars_(a); b = plainChars_(b);
  if (a.length < 20 || b.length < 20) return 0;
  var set = {};
  for (var i = 0; i + n <= b.length; i++) set[b.substr(i, n)] = 1;
  var hit = 0, total = 0;
  for (var j = 0; j + n <= a.length; j++) { total++; if (set[a.substr(j, n)]) hit++; }
  return total ? hit / total : 0;
}

/** 給前端與試算表的精簡結果 */
function docOverview_(doc) {
  var a = doc.analysis;
  return {
    fileName: a.fileName || '',
    type: a.type,
    typeLabel: a.typeLabel,
    title: a.title,
    checks: a.checks,
    stats: a.stats,
    images: doc.images.length,
    skippedImages: doc.skippedImages,
    summary: docCheckSummary(a.checks)
  };
}

function docCheckSummary(checks) {
  return (checks || []).map(function (c) {
    return (c.ok ? '✓' : '✗') + c.label + (c.ok && /^(已填寫|沒有)$/.test(c.detail) ? '' : '（' + c.detail + '）');
  }).join(' ');
}

/** 給 Gemini 的文字（不含學生姓名） */
function docPromptText_(doc) {
  var a = doc.analysis;
  var lines = [];
  lines.push('組別：' + (a.typeLabel || '無法判斷') + (a.groupChecked ? '' : '（學生未勾選組別）'));
  lines.push('');
  lines.push('## 自動檢查結果');
  a.checks.forEach(function (c) { lines.push('- ' + (c.ok ? '✓' : '✗') + ' ' + c.label + '：' + c.detail); });
  if (a.fields.length) {
    lines.push('');
    lines.push('## 各欄位內容（已去除範本提示文字）');
    a.fields.forEach(function (f) {
      var mark = f.checked === true ? '［已勾選］' : f.checked === false ? '［未勾選］' : '';
      lines.push('【' + f.label + '】' + mark + (f.text ? f.text.slice(0, 600) : '（空白）'));
    });
  }
  lines.push('');
  lines.push('## 文件全文（學生填寫部分，不含【範例】；表格欄位以「｜」分隔，[圖N] 是圖片位置）');
  lines.push(a.text || '（空白）');
  if (doc.images.length) {
    lines.push('');
    lines.push('文件中的圖片（流程圖等）附在後面，依 [圖N] 編號。' + (doc.skippedImages ? '另有 ' + doc.skippedImages + ' 張圖片因格式或大小無法附上。' : ''));
  } else if (a.stats.images) {
    lines.push('');
    lines.push('文件有 ' + a.stats.images + ' 張圖片，但格式不支援，無法附上；請依 [圖N] 位置判斷該處有圖。');
  }
  return lines.join('\n');
}

/* Node 測試用匯出（Apps Script 中 module 未定義，不影響） */
if (typeof module !== 'undefined') {
  module.exports = { parseDocxXml: parseDocxXml, parseOdtXml: parseOdtXml, parseDocxRels: parseDocxRels, analyzeDocument: analyzeDocument, docCheckSummary: docCheckSummary };
}
