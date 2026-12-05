/**
 * Scratch 3 (.sb3) 積木特徵分析。
 * 純 JavaScript，不依賴 Apps Script 服務，可在 Node 中測試（見 tools/test_features.js）。
 *
 * extractFeatures(project) 回傳：
 *   summary  角色、造型、音效、積木數、變數、廣播等統計
 *   signals  與遊戲類作業有關的訊號（鍵盤控制、碰撞、變數增減、計時、造型切換…）
 *   scriptText  可讀的積木虛擬碼（給 AI 閱讀），超過長度會依角色平均截斷
 */

var FEATURE_TEXT_LIMIT = 14000;

var LOOP_OPCODES_ = ['control_forever', 'control_repeat', 'control_repeat_until', 'control_while', 'control_for_each'];
var IF_OPCODES_ = ['control_if', 'control_if_else'];

function extractFeatures(project, opts) {
  opts = opts || {};
  var limit = opts.textLimit || FEATURE_TEXT_LIMIT;
  if (!project || !Array.isArray(project.targets)) {
    throw new Error('不是 Scratch 3 專案（找不到 targets）');
  }

  var summary = {
    sprites: [],
    stage: null,
    totalBlocks: 0,
    totalScripts: 0,
    variables: [],
    lists: [],
    broadcasts: [],
    extensions: project.extensions || [],
    categories: {}
  };
  var signals = {
    whenKeyPressed: [],       // 「當某鍵被按下」用到的按鍵
    keyPolling: [],           // 迴圈中以「按鍵是否按下」偵測的按鍵
    mouseControl: false,      // 跟著滑鼠移動 / 面向滑鼠
    randomMotion: [],         // 有隨機移動的角色
    touching: [],             // {sprite, target}
    touchingColor: 0,
    variableChanges: [],      // {sprite, variable, by}
    variableSets: [],         // {sprite, variable, to}
    usesTimer: false,         // 使用內建計時器
    countdownLoop: false,     // 迴圈內「等待 1 秒 + 變數 -1」的倒數
    waitBlocks: 0,
    stopBlocks: 0,
    costumeSwitchInIf: 0,
    costumeSwitch: 0,
    backdropSwitch: 0,
    clones: 0,
    soundBlocks: 0,
    sayThink: 0,
    ask: 0,
    effects: 0,
    conditionals: 0,
    loops: 0,
    customBlocks: 0,
    greenFlagScripts: 0,
    emptySprites: []
  };

  var broadcastSet = {};
  var perTargetText = [];

  project.targets.forEach(function (t) {
    var B = {};
    Object.keys(t.blocks || {}).forEach(function (k) {
      var b = t.blocks[k];
      if (b && typeof b === 'object' && !Array.isArray(b) && b.opcode) B[k] = b;
    });
    var ids = Object.keys(B);
    var tops = ids.filter(function (k) {
      return B[k].topLevel && !B[k].shadow && B[k].opcode !== 'procedures_prototype';
    });
    // 只計算非 shadow 積木
    var real = ids.filter(function (k) { return !B[k].shadow; });

    Object.keys(t.variables || {}).forEach(function (k) {
      var v = t.variables[k];
      summary.variables.push((t.isStage ? '' : t.name + '：') + v[0]);
    });
    Object.keys(t.lists || {}).forEach(function (k) {
      summary.lists.push((t.isStage ? '' : t.name + '：') + t.lists[k][0]);
    });
    Object.keys(t.broadcasts || {}).forEach(function (k) { broadcastSet[t.broadcasts[k]] = true; });

    var info = {
      name: t.name,
      costumes: (t.costumes || []).length,
      sounds: (t.sounds || []).length,
      blocks: real.length,
      scripts: tops.length
    };
    if (t.isStage) {
      summary.stage = { backdrops: info.costumes, sounds: info.sounds, blocks: info.blocks, scripts: info.scripts };
    } else {
      summary.sprites.push(info);
      if (real.length === 0) signals.emptySprites.push(t.name);
    }
    summary.totalBlocks += real.length;
    summary.totalScripts += tops.length;

    var ctx = { B: B, name: t.name };
    real.forEach(function (k) { collectSignals_(ctx, k, signals, summary.categories); });

    // 文字化
    var lines = [];
    tops.sort(function (a, b) { return (B[a].y || 0) - (B[b].y || 0); });
    tops.forEach(function (k) {
      renderStack_(B, k, 1, lines);
      lines.push('');
    });
    perTargetText.push({
      header: '## ' + (t.isStage ? '舞台' : '角色「' + t.name + '」') +
        '（造型 ' + info.costumes + '、音效 ' + info.sounds + '、積木 ' + info.blocks + '）',
      lines: lines
    });
  });

  summary.broadcasts = Object.keys(broadcastSet);
  signals.whenKeyPressed = uniq_(signals.whenKeyPressed);
  signals.keyPolling = uniq_(signals.keyPolling);
  signals.randomMotion = uniq_(signals.randomMotion);
  signals.touching = uniqBy_(signals.touching, function (x) { return x.sprite + '>' + x.target; });

  return {
    summary: summary,
    signals: signals,
    scriptText: joinTextWithLimit_(perTargetText, limit)
  };
}

/* ---------- 訊號收集 ---------- */

function collectSignals_(ctx, id, s, cats) {
  var B = ctx.B;
  var b = B[id];
  var op = b.opcode;
  var cat = op.split('_')[0];
  cats[cat] = (cats[cat] || 0) + 1;

  switch (op) {
    case 'event_whenkeypressed':
      s.whenKeyPressed.push(fieldVal_(b, 'KEY_OPTION'));
      break;
    case 'sensing_keypressed':
      var key = menuVal_(B, b, 'KEY_OPTION');
      if (hasAncestor_(B, id, LOOP_OPCODES_)) s.keyPolling.push(key);
      else s.keyPolling.push(key + '（非迴圈）');
      break;
    case 'event_whenflagclicked':
      s.greenFlagScripts++;
      break;
    case 'motion_goto':
    case 'motion_glideto':
    case 'motion_pointtowards':
      var target = menuVal_(B, b, op === 'motion_pointtowards' ? 'TOWARDS' : 'TO');
      if (target === '_mouse_') s.mouseControl = true;
      if (target === '_random_') s.randomMotion.push(ctx.name);
      break;
    case 'sensing_mousex':
    case 'sensing_mousey':
      s.mouseControl = true;
      break;
    case 'operator_random':
      if (hasAncestorPrefix_(B, id, 'motion_')) s.randomMotion.push(ctx.name);
      break;
    case 'sensing_touchingobject':
      s.touching.push({ sprite: ctx.name, target: menuVal_(B, b, 'TOUCHINGOBJECTMENU') });
      break;
    case 'sensing_touchingcolor':
    case 'sensing_coloristouchingcolor':
      s.touchingColor++;
      break;
    case 'data_changevariableby':
      var by = inputText_(B, b.inputs && b.inputs.VALUE);
      s.variableChanges.push({ sprite: ctx.name, variable: fieldVal_(b, 'VARIABLE'), by: by });
      if (String(by).trim().charAt(0) === '-' && hasAncestor_(B, id, LOOP_OPCODES_) &&
          siblingInStack_(B, id, 'control_wait')) s.countdownLoop = true;
      break;
    case 'data_setvariableto':
      s.variableSets.push({ sprite: ctx.name, variable: fieldVal_(b, 'VARIABLE'), to: inputText_(B, b.inputs && b.inputs.VALUE) });
      break;
    case 'sensing_timer':
    case 'sensing_resettimer':
      s.usesTimer = true;
      break;
    case 'control_wait':
      s.waitBlocks++;
      break;
    case 'control_stop':
      s.stopBlocks++;
      break;
    case 'looks_switchcostumeto':
    case 'looks_nextcostume':
      s.costumeSwitch++;
      if (hasAncestor_(B, id, IF_OPCODES_)) s.costumeSwitchInIf++;
      break;
    case 'looks_switchbackdropto':
    case 'looks_switchbackdroptoandwait':
    case 'looks_nextbackdrop':
      s.backdropSwitch++;
      break;
    case 'control_create_clone_of':
      s.clones++;
      break;
    case 'sound_play':
    case 'sound_playuntildone':
    case 'music_playNoteForBeats':
    case 'music_playDrumForBeats':
      s.soundBlocks++;
      break;
    case 'looks_say':
    case 'looks_sayforsecs':
    case 'looks_think':
    case 'looks_thinkforsecs':
      s.sayThink++;
      break;
    case 'sensing_askandwait':
      s.ask++;
      break;
    case 'looks_changeeffectby':
    case 'looks_seteffectto':
      s.effects++;
      break;
    case 'procedures_definition':
      s.customBlocks++;
      break;
  }
  if (IF_OPCODES_.indexOf(op) >= 0 || op === 'control_wait_until' || op === 'control_repeat_until') s.conditionals++;
  if (LOOP_OPCODES_.indexOf(op) >= 0) s.loops++;
}

function fieldVal_(b, name) {
  var f = b.fields && b.fields[name];
  return f ? String(f[0]) : '';
}

function menuVal_(B, b, name) {
  var inp = b.inputs && b.inputs[name];
  if (!inp) return fieldVal_(b, name);
  var v = inp[1];
  if (typeof v === 'string' && B[v]) {
    var m = B[v];
    var keys = Object.keys(m.fields || {});
    if (m.shadow && keys.length) return String(m.fields[keys[0]][0]);
    return '(' + renderReporter_(B, v) + ')';
  }
  if (Array.isArray(v)) return String(v[1]);
  return '';
}

function hasAncestor_(B, id, opcodes) {
  // 沿 parent 往上；若 parent.next 指向目前積木表示只是前後順序，否則代表目前積木在 parent 的輸入（SUBSTACK、條件）內
  var curId = id, guard = 0;
  while (B[curId] && B[curId].parent && guard++ < 1000) {
    var pid = B[curId].parent, p = B[pid];
    if (!p) return false;
    if (p.next !== curId && opcodes.indexOf(p.opcode) >= 0) return true;
    curId = pid;
  }
  return false;
}

function hasAncestorPrefix_(B, id, prefix) {
  // 只看 reporter 巢狀（不跨越 stack 順序）
  var curId = id, guard = 0;
  while (B[curId] && B[curId].parent && guard++ < 50) {
    var pid = B[curId].parent, p = B[pid];
    if (!p || p.next === curId) return false;
    if (p.opcode.indexOf(prefix) === 0) return true;
    curId = pid;
  }
  return false;
}

function siblingInStack_(B, id, opcode) {
  // 找到 id 所在 stack 的第一個積木，再沿 next 檢查
  var first = id, guard = 0;
  while (B[first] && B[first].parent && B[B[first].parent] && B[B[first].parent].next === first && guard++ < 500) {
    first = B[first].parent;
  }
  var cur = first;
  guard = 0;
  while (cur && B[cur] && guard++ < 500) {
    if (B[cur].opcode === opcode) return true;
    cur = B[cur].next;
  }
  return false;
}

/* ---------- 虛擬碼 ---------- */

function renderStack_(B, id, depth, out) {
  var guard = 0;
  while (id && B[id] && guard++ < 2000) {
    var b = B[id];
    var pad = new Array(depth + 1).join('  ');
    out.push(pad + renderHead_(B, b));
    var inputs = b.inputs || {};
    if (inputs.SUBSTACK && typeof inputs.SUBSTACK[1] === 'string') {
      renderStack_(B, inputs.SUBSTACK[1], depth + 1, out);
    }
    if (b.opcode === 'control_if_else') {
      out.push(pad + 'else');
      if (inputs.SUBSTACK2 && typeof inputs.SUBSTACK2[1] === 'string') {
        renderStack_(B, inputs.SUBSTACK2[1], depth + 1, out);
      }
    }
    if (out.length > 4000) return;
    id = b.next;
  }
}

function renderHead_(B, b) {
  var op = b.opcode;
  if (op === 'procedures_definition') {
    var protoId = b.inputs && b.inputs.custom_block && b.inputs.custom_block[1];
    var proto = B[protoId];
    return 'define ' + (proto && proto.mutation ? proto.mutation.proccode : '?');
  }
  if (op === 'procedures_call') {
    return 'call ' + (b.mutation ? b.mutation.proccode : '?') + argList_(B, b, true);
  }
  return op + argList_(B, b, true);
}

function argList_(B, b, skipStacks) {
  var parts = [];
  Object.keys(b.fields || {}).forEach(function (k) {
    parts.push(String(b.fields[k][0]));
  });
  Object.keys(b.inputs || {}).forEach(function (k) {
    if (skipStacks && (k === 'SUBSTACK' || k === 'SUBSTACK2')) return;
    parts.push(inputText_(B, b.inputs[k]));
  });
  return parts.length ? '(' + parts.join(', ') + ')' : '';
}

function inputText_(B, inp) {
  if (!inp) return '';
  var v = inp[1];
  if (v === null || v === undefined) return '';
  if (Array.isArray(v)) {
    var type = v[0];
    if (type === 12) return '[' + v[1] + ']';      // 變數
    if (type === 13) return '[清單 ' + v[1] + ']'; // 清單
    if (type === 11) return '"' + v[1] + '"';      // 廣播
    return String(v[1]);
  }
  if (typeof v === 'string' && B[v]) return renderReporter_(B, v);
  return '';
}

function renderReporter_(B, id) {
  var b = B[id];
  if (!b) return '?';
  if (b.shadow) {
    var fk = Object.keys(b.fields || {});
    if (fk.length) return String(b.fields[fk[0]][0]);
  }
  if (b.opcode === 'argument_reporter_string_number' || b.opcode === 'argument_reporter_boolean') {
    return '{' + fieldVal_(b, 'VALUE') + '}';
  }
  return '<' + b.opcode + argList_(B, b, false) + '>';
}

/* ---------- 工具 ---------- */

function joinTextWithLimit_(targets, limit) {
  function size(t) { return t.header.length + t.lines.reduce(function (a, l) { return a + l.length + 1; }, 0); }
  var total = targets.reduce(function (a, t) { return a + size(t) + 1; }, 0);
  if (total <= limit) {
    return targets.map(function (t) { return [t.header].concat(t.lines).join('\n'); }).join('\n');
  }
  // 依比例截斷每個角色
  var budget = Math.floor(limit / Math.max(1, targets.length));
  var spare = 0;
  targets.forEach(function (t) { var sz = size(t); if (sz < budget) spare += budget - sz; });
  var big = targets.filter(function (t) { return size(t) >= budget; }).length || 1;
  var perBig = budget + Math.floor(spare / big);
  return targets.map(function (t) {
    var out = [t.header], used = t.header.length, cut = 0;
    for (var i = 0; i < t.lines.length; i++) {
      if (used + t.lines[i].length + 1 > perBig) { cut = t.lines.length - i; break; }
      out.push(t.lines[i]);
      used += t.lines[i].length + 1;
    }
    if (cut) out.push('  …（此角色另有 ' + cut + ' 行積木省略）');
    return out.join('\n');
  }).join('\n');
}

function uniq_(arr) {
  var seen = {};
  return arr.filter(function (x) { if (seen[x]) return false; seen[x] = true; return true; });
}

function uniqBy_(arr, keyFn) {
  var seen = {};
  return arr.filter(function (x) { var k = keyFn(x); if (seen[k]) return false; seen[k] = true; return true; });
}

/* Node 測試用匯出（Apps Script 中 module 未定義，不影響） */
if (typeof module !== 'undefined') {
  module.exports = { extractFeatures: extractFeatures };
}
