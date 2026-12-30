// 本機預覽前端：node tools/preview.js <vue.global.prod.js 路徑> <輸出 html> [xlsx.full.min.js 路徑]
// 把 index.html 的 include 展開，並以假的 google.script.run 取代 Apps Script 後端。
const fs = require('fs');
const path = require('path');
const dir = path.join(__dirname, '..', 'gas');
const [vuePath, outPath] = process.argv.slice(2);
let html = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
const mock = `<script>
${fs.readFileSync(path.join(dir, 'Presets.gs'), 'utf8').replace(/`/g, '\\`').replace(/\$\{/g, '\\${')}
${fs.readFileSync(path.join(dir, 'RubricHelper.gs'), 'utf8')}
function validateRubric_(r) { if (!r || !r.criteria.length) throw new Error('請先設定評分量表'); }
function isDocCriterion_(c) { return c.target === 'doc'; }
function uniqueName_(n) { return n; }
const DB = {
  courses: [{id:'c1', name:'6年1班', section:'', link:'#'}, {id:'c2', name:'6年2班', section:'', link:'#'}],
  works: {c1: [
    {id:'w1', title:'六下期中作業-接球遊戲', description:'', state:'PUBLISHED', maxPoints:100, due:'2026-12-20 23:59', link:'#', byApp:true},
    {id:'w0', title:'六上期中作業-小遊戲', description:'', state:'PUBLISHED', maxPoints:100, due:'2026-11-29 23:59', link:'#', byApp:false}],
    c2: [{id:'w2', title:'六下期中作業-接球遊戲', description:'用左右鍵接球，接到加分。請一併上傳程式說明文件。', state:'DRAFT', maxPoints:100, due:'', link:'#', byApp:true}]},
  subs: ['6年一班01號王小明','6年一班02號陳小華','6年一班03號林小美','6年一班04號張小強'].map((n,i)=>({
    submissionId:'s'+i, userId:'u'+i, name:n, email:'s'+i+'@school.example', state: i===3?'CREATED':'TURNED_IN', late:i===2,
    draftGrade:null, assignedGrade:null, files: i===3?[]:[{id:'f'+i, title:'作品'+i+'.sb3', link:'#', kind:'sb3'}].concat(i<2?[{id:'d'+i, title:'程式說明文件'+i+'.docx', link:'#', kind:'doc'}]:[]), link:'#'}))
};
const rubric = {criteria:[{name:'角色控制與動作設計',max:20,description:''},{name:'NPC隨機移動與碰撞偵測',max:20,description:''},{name:'計分與計時變數應用',max:20,description:''},{name:'造型切換與條件判斷',max:5,description:''}]};
DB.lib = [{name:'六上期中作業-小遊戲', rubric}];
const impl = {
  getBootstrap: () => ({version:'0.4.0', user:'teacher@school.example', settings: impl.getSettings(), courses: DB.courses, presets: listRubricPresets(), demos: [{name:'期中作業.sb3', keyword:'期中', fingerprint:'a'}, {name:'L4作業示範.sb3', keyword:'期末', fingerprint:'b'}]}),
  rangeLevels: (l, m) => rangeLevels(l, m), blankLevels: (m, n) => blankLevels(m, n), rescaleRubric: (r, t) => rescaleRubric(r, t),
  listConfiguredWorks: () => ['c1/w1'],
  generateRubric: (s) => ({rubric: rescaleRubric(s.current || {criteria: catPresets_()[1].criteria.filter((c) => s.docPoints || c.target !== 'doc')}, s.total), note:'請確認計時的秒數是否符合作業說明。', model:'gemini-3.6-flash'}),
  addRubricToWorks: (items, r, o) => items.map((x) => ({courseId:x.courseId, courseWorkId:x.courseWorkId, ok:true, description: !o.description ? '' : x.courseWorkId === 'w0' ? 'skipped' : 'ok'})),
  createRubricSheet: (n) => ({id:'sheet1', url:'https://docs.google.com/spreadsheets/d/sheet1/edit', name:'評分量表－' + n}),
  createClassroomRubric: () => ({ok:true, id:'r1'}),
  getSettings: () => ({hasGeminiKey:true, geminiModel:'gemini-3.6-flash', recordUrl:'', mailSender:'資訊老師', mailSignature:'資訊老師 敬上', mailIncludeScores:true}),
  listSavedRubrics: () => DB.lib.map((x) => ({name: x.name, title: x.name, rubric: x.rubric})),
  saveRubricToLibrary: (name, r, ow) => { const i = DB.lib.findIndex((x) => x.name === name); if (i >= 0 && !ow) return {exists:true, list: impl.listSavedRubrics()}; if (i >= 0) DB.lib[i].rubric = r; else DB.lib.push({name, rubric: r}); return {ok:true, list: impl.listSavedRubrics()}; },
  deleteSavedRubric: (name) => { DB.lib = DB.lib.filter((x) => x.name !== name); return impl.listSavedRubrics(); },
  addDemoFile: (r) => [{name:r.name, keyword:r.keyword, fingerprint:'c'}],
  removeDemoFile: () => [],
  loadHistory: () => [{'取代時間':'2026/12/15 11:55', '原評分時間':'2026/12/05 18:38', '量表總分':60, '最終成績':60, '各項分數':'角色控制與動作設計：20\\nNPC隨機移動與碰撞偵測：10', '給學生的評語':'舊的評語'}],
  listCourseWork: (c) => DB.works[c] || [],
  listSubmissions: () => DB.subs,
  loadResults: (c, w) => ({config: w==='w1' ? {rubric} : null, url:'https://docs.google.com/x', rows:{}}),
  analyzeAndGrade: (req) => ({overview:{sprites:6, backdrops:2, blocks:134, scripts:26, variables:['分數','時間'], keys:['space'], mouse:true, touching:['貓→球'], countdown:true, emptySprites:[]},
    doc: req.docFileId ? {fileName:'程式說明文件.docx', type:'game', typeLabel:'國小遊戲', title:'接水果大作戰', images:0, skippedImages:0,
      stats:{chars:356, blanks:2, images:0, shapes:0, exampleSimilarity:0.05, hasExample:true},
      checks:[{label:'組別',ok:true,detail:'國小遊戲'},{label:'題目',ok:true,detail:'接水果大作戰'},{label:'任務與規則',ok:true,detail:'任務 2 個、規則 2 個'},{label:'測試與修正',ok:false,detail:'沒有說明'},{label:'未填空格',ok:false,detail:'還有 2 處底線空格'}],
      summary:'✓組別（國小遊戲） ✓題目（接水果大作戰） ✓任務與規則（任務 2 個、規則 2 個） ✗測試與修正（沒有說明） ✗未填空格（還有 2 處底線空格）'} : null,
    docError: '',
    grading: {criteria: req.rubric.criteria.map((c,i)=>({name:c.name, max:c.max, score: Math.max(1, c.max - 3*i), reason:'看到 '+c.name+' 相關積木'})),
      comment:'你的遊戲用滑鼠控制獨角獸，動作很順暢，倒數計時也做得很完整！可以試著在碰到雪花時加上音效，讓玩家更清楚自己被扣分。', teacherNote:'', model:'gemini-3.6-flash'}}),
  saveResults: (m, rows) => ({url:'https://docs.google.com/x', saved: rows.length, archived: rows.filter((r) => r.comment).length}),
  saveAssignmentConfig: (m) => m,
  writeGrades: (c, w, items) => items.map(x=>({submissionId:x.submissionId, ok:true})),
  composeCommentMail: (m, it) => ({subject:'【'+m.title+'】老師的評語', body: it.name+' 你好：\\n\\n'+it.comment}),
  sendComments: (m, items) => items.map(x=>({submissionId:x.submissionId, ok:true})),
  createCourseWork: (s) => s.courseIds.map((id,i)=>({courseId:id, courseName:id, ok:true, link:'#', rubric: s.classroomRubric ? (i ? 'failed' : 'ok') : undefined, rubricError: '學校帳號沒有用 API 建立評分量表的權限'})),
  saveSettings: () => impl.getSettings(), listGeminiModels: () => [{id:'gemini-3.6-flash', name:'Gemini 3.6 Flash'},{id:'gemini-3.5-flash-lite', name:'Gemini 3.5 Flash-Lite'},{id:'gemma-4', name:'Gemma 4'},{id:'gemini-3.6-pro', name:'Gemini 3.6 Pro'}],
  checkConnections: () => ({classroom:{ok:true, courses:2}, gemini:{ok:true, models:5}, mailQuota:1500})
};
window.__calls = [];
function runner(ok, fail) {
  return new Proxy({}, {get(_, k) {
    if (k === 'withSuccessHandler') return (f) => runner(f, fail);
    if (k === 'withFailureHandler') return (f) => runner(ok, f);
    return (...args) => { window.__calls.push([k, args]); setTimeout(() => { try { ok(impl[k](...args)); } catch (e) { fail(e); } }, 150); };
  }});
}
window.google = {script: {run: runner(()=>{}, ()=>{})}};
</script>`;
html = html.replace(/<\?!= include\('styles'\) \?>/, fs.readFileSync(path.join(dir, 'styles.html'), 'utf8'));
html = html.replace(/<\?!= include\('app.js'\) \?>/, mock + fs.readFileSync(path.join(dir, 'app.js.html'), 'utf8'));
html = html.replace(/https:\/\/cdn\.jsdelivr\.net\/npm\/vue@[^"]+/, 'file://' + path.resolve(vuePath));
// 試算表讀取元件：預覽時可用第三個參數指定本機的 xlsx.full.min.js
if (process.argv[4]) html = html.replace(/https:\/\/cdn\.sheetjs\.com\/[^']+/, 'file://' + path.resolve(process.argv[4]));
fs.writeFileSync(outPath, html);
console.log('wrote', outPath);
