// 用法：node tools/test_doc.js <說明文件.docx 或 .odt> [--text|--prompt] [--example]
// 在 Node 中載入 gas/Docs.gs，輸出程式說明文件的欄位與檢查結果（需要系統有 unzip 指令）。
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { execFileSync } = require('child_process');
const src = fs.readFileSync(path.join(__dirname, '..', 'gas', 'Docs.gs'), 'utf8');
const ctx = { module: { exports: {} } };
vm.createContext(ctx);
vm.runInContext(src, ctx);
const file = process.argv[2];
const read = (name) => { try { return execFileSync('unzip', ['-p', file, name], { encoding: 'utf8', maxBuffer: 64 << 20, stdio: ['ignore', 'pipe', 'ignore'] }); } catch (e) { return ''; } };
const D = ctx.module.exports;
const isOdt = !read('word/document.xml');
const parsed = isOdt ? D.parseOdtXml(read('content.xml'))
  : D.parseDocxXml(read('word/document.xml'), D.parseDocxRels(read('word/_rels/document.xml.rels')));
// --example：只分析【範例】之後的內容（把範例當成學生作品，用來檢查欄位擷取）
if (process.argv.includes('--example')) {
  const i = parsed.blocks.findIndex((b) => b.type === 'p' && /^\s*【\s*範\s*例\s*】\s*$/.test(b.text));
  if (i >= 0) parsed.blocks = parsed.blocks.slice(0, 5).concat(parsed.blocks.slice(i + 1));
}
const a = D.analyzeDocument(parsed);
if (process.argv.includes('--text')) console.log(a.text);
else if (process.argv.includes('--prompt')) console.log(vm.runInContext('docPromptText_', ctx)({ analysis: a, images: [], skippedImages: 0 }));
else {
  console.log(JSON.stringify({ type: a.type, typeLabel: a.typeLabel, title: a.title, stats: a.stats, imageRefs: a.imageRefs,
    images: parsed.images.map((i) => i.target), checks: a.checks, fields: a.fields }, null, 1));
  console.log(D.docCheckSummary(a.checks));
}
