// 用法：node tools/test_features.js <project.json 或 .sb3 解壓後的 project.json>
// 在 Node 中載入 gas/Features.gs 並輸出特徵，用來檢查分析結果。
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const src = fs.readFileSync(path.join(__dirname, '..', 'gas', 'Features.gs'), 'utf8');
const ctx = { module: { exports: {} } };
vm.createContext(ctx);
vm.runInContext(src, ctx);
const project = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const f = ctx.module.exports.extractFeatures(project);
if (process.argv.includes('--text')) console.log(f.scriptText);
else console.log(JSON.stringify({ summary: f.summary, signals: f.signals, textLength: f.scriptText.length }, null, 1));
