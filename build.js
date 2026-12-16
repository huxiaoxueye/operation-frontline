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

// 仅转义注入代码内部的 </script>，避免提前闭合 script 标签
const esc = (s) => s.replace(/<\/script>/gi, '<\\/script>');
let out = template
  .replace('/*__INJECT:game-core.js__*/', () => esc(core))
  .replace('/*__INJECT:audio.js__*/', () => esc(audio))
  .replace('/*__INJECT:ui.js__*/', () => esc(ui));

if (!fs.existsSync(DIST)) fs.mkdirSync(DIST, { recursive: true });
const dest = path.join(DIST, 'index.html');
fs.writeFileSync(dest, out, 'utf8');

const kb = (Buffer.byteLength(out, 'utf8') / 1024).toFixed(1);
console.log('[build] dist/index.html 已生成 — ' + kb + ' KB');
console.log('[build] 源文件：game-core.js ' + core.split('\n').length + ' 行 / ui.js ' + ui.split('\n').length + ' 行 / audio.js ' + audio.split('\n').length + ' 行');
