/* build.js — 把 src/ 打包为单文件 dist/index.html
 * 用法：node build.js
 * 产物：dist/index.html（零依赖、可直接双击或发布）
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const SRC = path.join(__dirname, 'src');
const DIST = path.join(__dirname, 'dist');

function read(f) { return fs.readFileSync(path.join(SRC, f), 'utf8'); }

// 构建前语法门禁：任何一个源文件语法错误都不得产出 dist
function checkSyntax(name, code) {
  try { new vm.Script(code, { filename: name }); }
  catch (e) { console.error('[build] 语法错误 ' + name + '：' + e.message); process.exit(1); }
}

const template = read('index.template.html');
const core = read('game-core.js');
const ui = read('ui.js');
const audio = read('audio.js');

checkSyntax('game-core.js', core);
checkSyntax('ui.js', ui);
checkSyntax('audio.js', audio);

if (!template.includes('/*__INJECT:game-core.js__*/') || !template.includes('/*__INJECT:ui.js__*/') || !template.includes('/*__INJECT:audio.js__*/')) {
  console.error('[build] 模板缺少注入标记');
  process.exit(1);
}

// 交付压缩：去掉整行注释、块注释行与行首/行尾空白，减小单文件体积（源码保持可读）
// 仅做行级处理：源码不使用跨行模板字符串与行续接，因此不会改动字符串内容
function compactJs(code) {
  const lines = code.split(/\r?\n/);
  const out = [];
  let inBlock = false;
  for (const raw of lines) {
    let line = raw.trim();
    if (!line) continue;
    if (inBlock) {
      const end = line.indexOf('*/');
      if (end < 0) continue;
      line = line.slice(end + 2).trim();
      inBlock = false;
      if (!line) continue;
    }
    if (line.startsWith('//')) continue;
    if (line.startsWith('/*')) {
      const end = line.indexOf('*/', 2);
      if (end < 0) { inBlock = true; continue; }
      line = line.slice(end + 2).trim();
      if (!line) continue;
    }
    out.push(line);
  }
  return out.join('\n');
}
const coreOut = compactJs(core), audioOut = compactJs(audio), uiOut = compactJs(ui);
// 压缩后的代码再过一遍语法门禁，确保注释 / 空白处理没有破坏语义
checkSyntax('game-core.js (compact)', coreOut);
checkSyntax('ui.js (compact)', uiOut);
checkSyntax('audio.js (compact)', audioOut);

// 仅转义注入代码内部的 </script>，避免提前闭合 script 标签
const esc = (s) => s.replace(/<\/script>/gi, '<\\/script>');
let out = template
  .replace('/*__INJECT:game-core.js__*/', () => esc(coreOut))
  .replace('/*__INJECT:audio.js__*/', () => esc(audioOut))
  .replace('/*__INJECT:ui.js__*/', () => esc(uiOut));

if (!fs.existsSync(DIST)) fs.mkdirSync(DIST, { recursive: true });
const dest = path.join(DIST, 'index.html');
fs.writeFileSync(dest, out, 'utf8');

const kb = (Buffer.byteLength(out, 'utf8') / 1024).toFixed(1);
console.log('[build] dist/index.html 已生成 — ' + kb + ' KB');
console.log('[build] 源文件：game-core.js ' + core.split('\n').length + ' 行 / ui.js ' + ui.split('\n').length + ' 行 / audio.js ' + audio.split('\n').length + ' 行');
