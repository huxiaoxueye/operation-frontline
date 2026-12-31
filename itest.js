/* =========================================================================
 * itest.js — 无头浏览器交互回归（Edge headless + 原生 CDP，无第三方依赖）
 *   用法：node itest.js
 *   产物：shots/*.png 截图
 *   注意：截图使用 --force-device-scale-factor=1，避免按设备像素比裁切造成"溢出"误判
 * ========================================================================= */
'use strict';
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const http = require('http');

const EDGE_CANDIDATES = [
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe'
];
const EDGE = EDGE_CANDIDATES.find(p => fs.existsSync(p));
const NO_SPAWN = process.env.ITEST_NO_SPAWN === '1';       // 由宿主侧预先启动 Edge 时使用
const PORT = Number(process.env.ITEST_PORT || (9333 + (process.pid % 500)));
const ROOT = __dirname;
const PAGE = 'file:///' + path.join(ROOT, 'dist', 'index.html').replace(/\\/g, '/');
const SHOTS = path.join(ROOT, 'shots');

let pass = 0, fail = 0; const failures = [];
function ok(v, msg) { if (v) { pass++; console.log('  \x1b[32m✓\x1b[0m ' + msg); } else { fail++; failures.push(msg); console.log('  \x1b[31m✗\x1b[0m ' + msg); } }
function eq(a, b, msg) { ok(a === b, msg + (a === b ? '' : '  期望 ' + JSON.stringify(b) + ' 实际 ' + JSON.stringify(a))); }
function group(n) { console.log('\n\x1b[36m── ' + n + ' ──\x1b[0m'); }
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

/* ---------------------------------------------------------------- CDP 客户端 */
function httpGet(url) {
  return new Promise((res, rej) => {
    http.get(url, r => { let d = ''; r.on('data', c => d += c); r.on('end', () => res(d)); }).on('error', rej);
  });
}
async function waitPort(tries = 60) {
  for (let i = 0; i < tries; i++) {
    try { const r = await httpGet('http://127.0.0.1:' + PORT + '/json/version'); if (r) return JSON.parse(r); } catch (e) { /* retry */ }
    await sleep(250);
  }
  throw new Error('无法连接 Edge 调试端口 ' + PORT);
}
function connect(wsUrl) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl);
    let id = 0; const pending = new Map(); const listeners = [];
    ws.onerror = (e) => reject(new Error('WebSocket 连接失败'));
    ws.onopen = () => resolve({
      send(method, params) {
        return new Promise((res, rej) => {
          const i = ++id; pending.set(i, { res, rej });
          ws.send(JSON.stringify({ id: i, method, params: params || {} }));
        });
      },
      on(fn) { listeners.push(fn); },
      close() { try { ws.close(); } catch (e) { /* ignore */ } }
    });
    ws.onmessage = (ev) => {
      let msg; try { msg = JSON.parse(ev.data); } catch (e) { return; }
      if (msg.id && pending.has(msg.id)) {
        const p = pending.get(msg.id); pending.delete(msg.id);
        if (msg.error) p.rej(new Error(msg.method + ' ' + JSON.stringify(msg.error))); else p.res(msg.result);
      } else listeners.forEach(fn => fn(msg));
    };
  });
}

/* ---------------------------------------------------------------- 主流程 */
(async function main() {
  if (!EDGE) { console.error('未找到 Edge/Chrome 可执行文件'); process.exit(2); }
  if (!fs.existsSync(SHOTS)) fs.mkdirSync(SHOTS, { recursive: true });

  console.log('[itest] 浏览器：' + EDGE + (NO_SPAWN ? '（连接宿主已启动实例，端口 ' + PORT + '）' : ''));
  let child = null;
  // 浏览器配置目录一律放系统临时目录：放在交付目录内会长期占用该目录，
  // 导致沙箱后续命令报「目录被未结束的执行占用」（v1.13 修正）
  const userData = path.join(require('os').tmpdir(), 'bingqi-game-edge-profile');
  if (!NO_SPAWN && !fs.existsSync(userData)) fs.mkdirSync(userData, { recursive: true });
  if (!NO_SPAWN) {
    child = spawn(EDGE, [
      '--headless=new', '--disable-gpu', '--no-sandbox', '--disable-dev-shm-usage',
      '--allow-file-access-from-files', '--hide-scrollbars',
      '--force-device-scale-factor=1',
      '--window-size=1600,900',
      '--remote-debugging-port=' + PORT,
      '--user-data-dir=' + userData,
      PAGE
    ], { stdio: 'ignore' });
  }

  let cdp = null;
  try {
    await waitPort();
    const list = JSON.parse(await httpGet('http://127.0.0.1:' + PORT + '/json/list'));
    const target = list.find(t => t.type === 'page');
    if (!target) throw new Error('未找到页面目标');
    cdp = await connect(target.webSocketDebuggerUrl);

    const consoleErrors = [];
    cdp.on(msg => {
      if (msg.method === 'Runtime.exceptionThrown') {
        const d = msg.params.exceptionDetails;
        consoleErrors.push((d.exception && d.exception.description) || d.text);
      }
      if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
        consoleErrors.push(msg.params.args.map(a => a.value || a.description || '').join(' '));
      }
    });
    await cdp.send('Runtime.enable');
    await cdp.send('Page.enable');
    // 重新导航到目标页，保证每次回归从干净的初始状态开始
    await cdp.send('Page.navigate', { url: PAGE });

    const evaluate = async (expr) => {
      const r = await cdp.send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
      if (r.exceptionDetails) throw new Error('页面脚本异常: ' + (r.exceptionDetails.exception && r.exceptionDetails.exception.description || r.exceptionDetails.text));
      return r.result.value;
    };
    const shot = async (name, clip) => {
      const opts = { format: 'png' };
      if (clip) opts.clip = { x: clip.x, y: clip.y, width: clip.width, height: clip.height, scale: 1 };
      const r = await cdp.send('Page.captureScreenshot', opts);
      fs.writeFileSync(path.join(SHOTS, name + '.png'), Buffer.from(r.data, 'base64'));
      return path.join(SHOTS, name + '.png');
    };

    // 等待页面就绪
    for (let i = 0; i < 40; i++) {
      const ready = await evaluate('!!(window.__GAME__ && document.querySelector(".modal.brief"))').catch(() => false);
      if (ready) break;
      await sleep(200);
    }
    // 清空导航前遗留的旧页面报错，只统计本次运行产生的错误
    consoleErrors.length = 0;

    /* ---------------------------------------------------- 1. 简报界面 */
    group('1. 简报界面');
    const brief = await evaluate(`(function(){
      return {
        cards: document.querySelectorAll('.fac-card[data-fid]').length,
        diffs: document.querySelectorAll('.fac-card.diff').length,
        scens: document.querySelectorAll('.fac-card[data-scen]').length,
        title: (document.querySelector('.modal h1')||{}).textContent || '',
        hasGame: !!window.__GAME__
      };
    })()`);
    eq(brief.cards, 26, '十三阵营 × 双方 = 26 张阵营卡片');
    eq(brief.diffs, 3, '应有 3 档 AI 难度');
    eq(brief.scens, 18, '应有 18 个战场可选');
    ok(brief.title.indexOf('锋线') >= 0, '标题应含《锋线》');
    ok(brief.hasGame, '测试钩子 window.__GAME__ 应已挂载');
    await shot('01-简报');

    /* ---------------------------------------------------- 2. 进入战场 */
    group('2. 简报 → 部署 → 推演');
    await evaluate(`(function(){
      document.querySelector('.facs .fac-card[data-fid="CN"]').classList.add('sel-p');
      document.querySelectorAll('.facs .fac-card[data-fid="RF"]')[1].classList.add('sel-a');
      document.querySelector('.fac-card.diff[data-diff="standard"]').classList.add('sel');
      document.querySelector('.fac-card[data-scen="S1"]').classList.add('sel-scen');
      document.querySelector('.modal-foot .primary').click();
      return true;
    })()`);
    await sleep(400);
    const deploy = await evaluate(`(function(){
      return {
        deployModal: !!document.querySelector('.modal.deploy'),
        forceCols: document.querySelectorAll('.deploy-col').length,
        listItems: document.querySelectorAll('.force-list li').length,
        canvas: !!document.querySelector('canvas.map')
      };
    })()`);
    ok(deploy.deployModal, '应进入部署界面');
    eq(deploy.forceCols, 2, '应显示双方编成两列');
    ok(deploy.listItems >= 20, '编成清单应有条目，实际 ' + deploy.listItems);
    await shot('02-部署');

    await evaluate(`document.querySelector('.modal.deploy .modal-foot .primary').click()`);
    await sleep(400);
    const cmd = await evaluate(`(function(){
      var s = window.__GAME__.state;
      return { phase: s.phase, units: s.units, canvasW: document.querySelector('canvas.map').width, canvasH: document.querySelector('canvas.map').height };
    })()`);
    eq(cmd.phase, 'command', '应进入指挥阶段');
    eq(cmd.units, 26, '双方共 26 个实体（12 + 12 作战单位 + 2 个空中基地）');
    ok(cmd.canvasW > 100 && cmd.canvasH > 100, '地图画布应已渲染 ' + cmd.canvasW + '×' + cmd.canvasH);
    await shot('03-推演-初始');

    /* ---------------------------------------------------- 3. 选中单位与指令坞 */
    group('3. 单位选择与指令坞');
    const selRes = await evaluate(`(function(){
      var st = window.__GAME__;
      var rows = document.querySelectorAll('.left .unit-row[data-uid]');
      var picked = null;
      for (var i=0;i<rows.length;i++){
        var uid = rows[i].getAttribute('data-uid');
        var u = window.GameCore.unitById(st.game, Number(uid));
        if (!u || !u.alive || u.role==='airbase' || u.uid==='U14' || u.orders.length) continue;
        picked = rows[i]; break;
      }
      if(!picked) return {ok:false};
      picked.click();
      var s = st.state;
      return { ok:true, selected: s.selected, orders: document.querySelectorAll('.order-dock .obtn').length, detail: document.querySelectorAll('.right .d-row').length,
               canvasW: document.querySelector('canvas.map').width, canvasH: document.querySelector('canvas.map').height };
    })()`);
    ok(selRes.ok, '应能选中左侧己方单位');
    ok(selRes.selected !== null, '选中状态应写入 state.selected');
    ok(selRes.orders >= 3, '指令坞应列出合法指令，实际 ' + selRes.orders);
    ok(selRes.detail >= 6, '右侧应显示单位详情行');
    ok(selRes.canvasW > 400 && selRes.canvasH > 300, '地图画布应已按容器尺寸渲染 ' + selRes.canvasW + '×' + selRes.canvasH);
    await shot('04-选中单位');

    /* ---------------------------------------------------- 4. 下达防御与侦察指令 */
    group('4. 下达指令');
    const defRes = await evaluate(`(function(){
      var st = window.__GAME__, g = st.game;
      var btns = document.querySelectorAll('.order-dock .obtn');
      var names = [];
      for (var i=0;i<btns.length;i++){
        var nm = btns[i].querySelector('.oname');
        if (nm) names.push(nm.textContent.trim());
      }
      var chips = document.querySelectorAll('.right .cl-def-radii .radius-chip').length;
      for (var j=0;j<btns.length;j++){
        var nm2 = btns[j].querySelector('.oname');
        if (nm2 && nm2.textContent.indexOf('防御')>=0){ btns[j].click(); return {clicked:true, names:names, chips:chips}; }
      }
      return {clicked:false, names:names, chips:chips};
    })()`);
    ok(defRes.clicked, '应能找到"防御"指令按钮');
    ok(defRes.names.join('|').indexOf('侦察') < 0, '指令坞不应再出现手动侦察');
    ok(defRes.names.join('|').indexOf('区域防御') < 0, '防御与区域防御应合并为单一「防御」');
    ok(defRes.names.join('|').indexOf('撤退') < 0, '指令坞不应出现撤退');
    eq(defRes.chips, 3, '防御应提供 1 / 2 / 3 半径快捷按钮');
    await sleep(150);
    const afterDef = await evaluate(`(function(){
      var st = window.__GAME__, g = st.game;
      var sel = null;
      for (var i=0;i<g.units.length;i++){ if (g.units[i].id === st.state.selected) sel = g.units[i]; }
      var rows = document.querySelectorAll('.left .unit-row');
      var marked = 0;
      rows.forEach(function(r){ if(r.textContent.indexOf('已下令')>=0) marked++; });
      var ord = sel && sel.orders && sel.orders.length ? sel.orders[sel.orders.length-1] : null;
      return { marked: marked, ordType: ord ? ord.order : null, ordRadius: ord ? ord.radius : null,
               pending: st.state.pending, stance: sel ? sel.stance : '', rad: sel ? sel.defendRadius : -1 };
    })()`);
    ok(afterDef.marked >= 1, '左栏应标记已下令单位');
    eq(afterDef.ordType, 'O15', '点击防御应直接下达 O15（无需确认条）');
    eq(afterDef.ordRadius, 2, '默认防御半径应为 2 hex');
    eq(afterDef.stance, 'still', '防御在回合结算时生效（下令阶段不改姿态）');
    eq(afterDef.pending, null, '一键防御不应遗留确认条 / pending 状态');

    // 精简后的指令坞 + 自动托管标记 + 编组入口
    const dockCheck = await evaluate(`(function(){
      var st = window.__GAME__, g = st.game;
      var rows = document.querySelectorAll('.left .unit-row[data-uid]');
      var picked = null;
      for (var i=0;i<rows.length;i++){
        var uid = rows[i].getAttribute('data-uid');
        var u = window.GameCore.unitById(g, Number(uid));
        if (!u || !u.alive || u.role==='airbase' || u.form==='C' || u.orders.length) continue;
        if (u.proto.direct <= 0 && u.proto.indirect <= 0) continue;
        picked = rows[i]; break;
      }
      if (!picked) return { ok:false, reason:'无可选单位' };
      picked.click();
      var names = [];
      document.querySelectorAll('.order-dock .obtn .oname').forEach(function(n){ names.push(n.textContent.trim()); });
      var chips = [];
      document.querySelectorAll('.right .cl-def-radii .radius-chip').forEach(function(n){ chips.push(n.textContent.trim()); });
      return { ok:true, names: names, chips: chips,
               groupBtn: !!document.querySelector('.left .left-head .group-btn'),
               autoPills: document.querySelectorAll('.left .auto-pill').length,
               autoBox: document.querySelector('.right').textContent.indexOf('自动托管') >= 0,
               groupBox: document.querySelector('.right').textContent.indexOf('新建集群') >= 0 };
    })()`);
    ok(dockCheck.ok, '应能选中未下令单位检查指令坞：' + (dockCheck.reason || ''));
    eq(dockCheck.names.length, 3, '普通单位指令坞精简为火力 / 机动 / 防御 3 项，实际 ' + dockCheck.names.join('|'));
    eq(dockCheck.chips.length, 3, '指令坞下方应有 3 个防御半径快捷');
    ok(dockCheck.groupBtn, '左栏顶部应有「组建集群」按钮');
    ok(dockCheck.autoPills >= 1, '左栏应对空闲单位显示「自动」托管标记');
    ok(dockCheck.autoBox, '右栏应说明当前自动托管行为');
    ok(dockCheck.groupBox, '单位面板应提供「新建集群」入口');
    await shot('05-防御与自动托管');

    // 点击目标格规划路径（用钩子直接触发地图点击）
    const pathRes = await evaluate(`(function(){
      var st = window.__GAME__;
      var rows = document.querySelectorAll('.left .unit-row[data-uid]');
      var target = null;
      for (var i=0;i<rows.length;i++){
        var uid = rows[i].getAttribute('data-uid');
        var u = window.GameCore.unitById(st.game, Number(uid));
        if (!u || !u.alive || u.role==='airbase' || u.uid==='U14' || u.orders.length) continue;  // 每单位每回合仅 1 条主动指令
        target = rows[i]; break;
      }
      if(target==null) return {ok:false, reason:'无可选单位'};
      target.click();
      var btns = document.querySelectorAll('.order-dock .obtn');
      for (var j=0;j<btns.length;j++){ if(btns[j].textContent.indexOf('机动')>=0){ btns[j].click(); break; } }
      var st3 = st.state;
      if(st3.pending !== 'O01') return {ok:false, reason:'未进入机动瞄准', pending: st3.pending};
      // 选一个己方单位当前位置附近的格子
      var info = st.core ? null : null;
      var selPos = null;
      var g = window.__GAME_INTERNAL__;
      return {ok:true, pending: st3.pending};
    })()`);
    ok(pathRes.ok, '应能进入机动瞄准状态：' + (pathRes.reason || ''));
    await sleep(120);

    /* ---------------------------------------------------- 5. 结束回合与结算 */
    /* ---------------------------------------------------- 5. 火力节点（形态 C） */
    group('5. 火力节点（接入形态 C）');
    const nodeSel = await evaluate(`(function(){
      var rows = document.querySelectorAll('.left .unit-row');
      for (var i=0;i<rows.length;i++){
        if (rows[i].textContent.indexOf('火箭炮营')>=0 || rows[i].textContent.indexOf('弹道导弹连')>=0 || rows[i].textContent.indexOf('巡航导弹队')>=0){
          rows[i].click();
          var s = window.__GAME__.state;
          var btns = Array.prototype.map.call(document.querySelectorAll('.order-dock .obtn'), function(b){ return b.textContent; });
          var detail = document.querySelectorAll('.right .d-row').length;
          return { ok:true, selected:s.selected, orders: btns, detail: detail };
        }
      }
      return { ok:false };
    })()`);
    ok(nodeSel.ok, '左栏应能找到火力节点');
    ok(nodeSel.orders.join('|').indexOf('火力节点打击') >= 0, '节点指令坞应含「火力节点打击」，实际 ' + JSON.stringify(nodeSel.orders));
    ok(nodeSel.orders.join('|').indexOf('机动') < 0, '节点不可机动');
    ok(nodeSel.detail >= 7, '节点详情应含状态/发数/射程等行');

    const nodeAim = await evaluate(`(function(){
      var st = window.__GAME__;
      var btns = document.querySelectorAll('.order-dock .obtn');
      for (var i=0;i<btns.length;i++){ if(btns[i].textContent.indexOf('火力节点打击')>=0){ btns[i].click(); break; } }
      if (st.state.pending !== 'O12') return { ok:false, pending: st.state.pending };
      st.clickHex(12, 9);
      return { ok:true, pending: st.state.pending };
    })()`);
    ok(nodeAim.ok, '应进入火力节点瞄准状态，实际 ' + nodeAim.pending);
    const confirmBox = await evaluate(`(function(){
      var b = document.querySelector('.hud-box.node-confirm');
      if(!b) return {ok:false};
      return { ok:true, text: b.textContent, hasBtn: !!b.querySelector('.primary'), hasCheck: !!b.querySelector('.nc-check input') };
    })()`);
    ok(confirmBox.ok, '应出现火力节点确认条');
    ok(confirmBox.hasBtn, '确认条应含「下达打击」按钮');
    ok(confirmBox.hasCheck, '确认条应含「打后撤」选项');
    ok(confirmBox.text.indexOf('散布') >= 0 || confirmBox.text.indexOf('坐标') >= 0 || confirmBox.text.indexOf('无侦察记录') >= 0,
      '确认条应显示精度链状态，实际 ' + confirmBox.text.slice(0, 60));
    await shot('09-火力节点瞄准');

    // 部署期应拒绝开火，并给出明确提示
    const nodeReject = await evaluate(`(function(){
      var st = window.__GAME__;
      var b = document.querySelector('.hud-box.node-confirm .primary');
      if(!b) return { ok:false };
      b.click();
      var warn = document.querySelector('.hud-box.warn');
      return { ok:true, pending: st.state.pending, warn: warn ? warn.textContent : '' };
    })()`);
    ok(nodeReject.ok, '应能点击「下达打击」');
    ok(nodeReject.warn.indexOf('部署') >= 0, '部署期应提示仍在部署中，实际 "' + nodeReject.warn + '"');
    ok(nodeReject.pending === 'O12', '被拒后应仍处于瞄准状态');

    // 置为战备后应能正常下达
    const nodeFire = await evaluate(`(function(){
      var st = window.__GAME__;
      st.forceReady();
      var rows = document.querySelectorAll('.left .unit-row');
      for (var i=0;i<rows.length;i++){
        if (rows[i].textContent.indexOf('火箭炮营')>=0 || rows[i].textContent.indexOf('弹道导弹连')>=0 || rows[i].textContent.indexOf('巡航导弹队')>=0){ rows[i].click(); break; }
      }
      var btns = document.querySelectorAll('.order-dock .obtn');
      for (var j=0;j<btns.length;j++){ if(btns[j].textContent.indexOf('火力节点打击')>=0){ btns[j].click(); break; } }
      st.clickHex(12, 9);
      var b = document.querySelector('.hud-box.node-confirm .primary');
      if(!b) return { ok:false, pending: st.state.pending };
      b.click();
      return { ok:true, pending: st.state.pending };
    })()`);
    ok(nodeFire.ok, '战备状态应能下达火力节点打击');
    ok(nodeFire.pending === null, '下达后应退出瞄准状态，实际 ' + nodeFire.pending);
    await shot('10-火力节点已下令');

    /* ---------------------------------------------------- 6. 空中基地与空袭（形态 B） */
    group('6. 空中基地与空袭（接入形态 B）');
    const baseSel = await evaluate(`(function(){
      var rows = document.querySelectorAll('.left .unit-row');
      for (var i=0;i<rows.length;i++){
        if (rows[i].textContent.indexOf('前沿机场')>=0){
          rows[i].click();
          var s = window.__GAME__.state;
          return { ok:true, selected:s.selected, orders: document.querySelectorAll('.order-dock .obtn').length,
                   detail: document.querySelectorAll('.right .d-row').length,
                   formRows: document.querySelectorAll('.right .unit-row').length,
                   hasStrike: Array.prototype.some.call(document.querySelectorAll('.right .unit-row button'), function(b){ return b.textContent.indexOf('空袭')>=0; }) };
        }
      }
      return { ok:false };
    })()`);
    ok(baseSel.ok, '左栏应能找到前沿机场');
    ok(baseSel.detail >= 5, '基地详情应含波次/油料/维护槽等行');
    ok(baseSel.formRows >= 2, '应列出基地所属编队');
    ok(baseSel.hasStrike, '可用编队应提供「空袭」按钮');
    await shot('11-空中基地面板');

    const airAim = await evaluate(`(function(){
      var st = window.__GAME__;
      var btns = document.querySelectorAll('.right .unit-row button');
      for (var i=0;i<btns.length;i++){ if(btns[i].textContent.indexOf('空袭')>=0){ btns[i].click(); break; } }
      if (st.state.pending !== 'O11') return { ok:false, pending: st.state.pending };
      st.clickHex(5, 5);   // 距基地 (1,2) 为 7 hex，在覆盖半径内
      return { ok:true, pending: st.state.pending };
    })()`);
    ok(airAim.ok, '应进入空袭瞄准状态，实际 ' + airAim.pending);
    const airBox = await evaluate(`(function(){
      var b = document.querySelector('.hud-box.node-confirm');
      if(!b) return {ok:false};
      return { ok:true, text: b.textContent, hasBtn: !!b.querySelector('.primary'), checks: document.querySelectorAll('.nc-check input').length };
    })()`);
    ok(airBox.ok, '应出现空袭确认条');
    ok(airBox.hasBtn, '确认条应含「下达空袭」按钮');
    ok(airBox.text.indexOf('油料') >= 0, '确认条应显示油料消耗，实际 ' + airBox.text.slice(0, 60));
    ok(airBox.text.indexOf('半径') >= 0, '确认条应显示覆盖半径，实际 ' + airBox.text.slice(0, 80));
    ok(airBox.text.indexOf('空军能力') >= 0, '确认条应显示本方空军能力分档');
    ok(airBox.text.indexOf('精确轰炸') >= 0 && airBox.text.indexOf('空中侦察') >= 0, '确认条应提供任务选择');
    await shot('12-空袭瞄准');

    const airFire = await evaluate(`(function(){
      var st = window.__GAME__;
      var b = document.querySelector('.hud-box.node-confirm .primary');
      if(!b) return { ok:false };
      b.click();
      var rows = document.querySelectorAll('.left .unit-row');
      var marked = 0;
      rows.forEach(function(r){ if(r.textContent.indexOf('已下令')>=0) marked++; });
      return { ok:true, pending: st.state.pending, marked: marked, warn: (document.querySelector('.hud-box.warn')||{}).textContent || '' };
    })()`);
    ok(airFire.ok, '应能点击「下达空袭」');
    ok(airFire.pending === null || airFire.warn.length > 0, '应成功下达或给出明确拒绝理由');
    await shot('13-空袭已下达');

    /* ---------------------------------------------------- 7. 天基能力卡（形态 D） */
    group('7. 天基能力卡（接入形态 D）');
    const spaceUI = await evaluate(`(function(){
      var cards = document.querySelectorAll('.left .space-card');
      var first = cards[0] ? cards[0].textContent : '';
      var enemyHidden = document.body.textContent.indexOf('敌方天基计划：未探测') >= 0;
      var badge = (document.querySelector('.space-box .sc-badge')||{}).textContent || '';
      return { count: cards.length, first: first, enemyHidden: enemyHidden, badge: badge,
               title: (document.querySelector('.space-box h4')||{}).textContent || '' };
    })()`);
    ok(spaceUI.title.indexOf('天基') >= 0, '左栏应有天基能力面板');
    ok(spaceUI.count >= 1, '应列出本方能力卡，实际 ' + spaceUI.count);
    ok(spaceUI.first.indexOf('IMAGING') >= 0 || spaceUI.first.indexOf('SAR') >= 0, '能力卡应显示类型，实际 ' + spaceUI.first.slice(0, 30));
    ok(spaceUI.first.indexOf('全域覆盖') >= 0, '中美能力卡应显示全域覆盖，实际 ' + spaceUI.first.slice(0, 60));
    ok(spaceUI.badge.indexOf('全域天基体系') >= 0 && spaceUI.badge.indexOf('抗电子干扰') >= 0, '左栏应提示全域天基体系与强抗电子干扰，实际 ' + spaceUI.badge);
    ok(spaceUI.enemyHidden, '未探测时不应显示敌方天基计划');

    const spaceCmd = await evaluate(`(function(){
      var rows = document.querySelectorAll('.left .unit-row');
      var node = null;
      for (var i=0;i<rows.length;i++){
        if (rows[i].textContent.indexOf('火力节点')>=0 || rows[i].textContent.indexOf('弹道导弹连')>=0 || rows[i].textContent.indexOf('火箭炮营')>=0){ node = rows[i]; break; }
      }
      if(!node) return {ok:false};
      node.click();
      return { ok:true, hasSpaceCmd: !!document.querySelector('.space-cmd'),
               labels: Array.prototype.map.call(document.querySelectorAll('.sc-label'), function(e){return e.textContent;}) };
    })()`);
    ok(spaceCmd.ok, '应能选中火力节点');
    ok(spaceCmd.hasSpaceCmd, '火力节点面板应含天基调度区');
    ok(spaceCmd.labels.join('|').indexOf('反卫星') >= 0, '天基调度应含反卫星选项');
    ok(spaceCmd.labels.join('|').indexOf('迁移锚点') >= 0, '天基调度应含迁移锚点选项');
    await shot('14-天基调度');

    /* ---------------------------------------------------- 8. 回合结算 */
    group('8. 回合结算');
    const turnBefore = (await evaluate('window.__GAME__.state.turn'));
    await evaluate('window.__GAME__.endTurn()');
    // v1.15：战斗回放最长 10 秒，结算面板在回放结束后出现
    let resolveUI = { modal: false, lines: 0, turn: 0, fx: 0 };
    for (let i = 0; i < 80; i++) {
      resolveUI = await evaluate(`(function(){
        return {
          modal: !!document.querySelector('.modal.resolve'),
          lines: document.querySelectorAll('.resolve-list li').length,
          turn: window.__GAME__.state.turn,
          fx: window.__GAME__.state.fx
        };
      })()`);
      if (resolveUI.modal) break;
      await sleep(200);
    }
    ok(resolveUI.modal, '结束后应弹出结算界面');
    ok(resolveUI.turn === turnBefore + 1, '回合数应推进：' + turnBefore + ' → ' + resolveUI.turn);
    const briefUI = await evaluate(`(function(){
      var m = document.querySelector('.modal.resolve.brief');
      if (!m) return { ok:false };
      var h3s = [].map.call(m.querySelectorAll('.brief-sec h3'), function(h){ return h.textContent; });
      var b = window.__GAME__.state.briefing || null;
      return { ok:true, title: (m.querySelector('h2')||{}).textContent||'',
               secs: h3s.join('|'), sums: m.querySelectorAll('.brief-summary .brief-sum li').length,
               cols: m.querySelectorAll('.bs-col').length, rows: m.querySelectorAll('.bs-row').length,
               assess: ((m.querySelector('.brief-assess-txt')||{}).textContent||''),
               txt: m.textContent, hasBtn: !!m.querySelector('.modal-foot .primary'),
               briefing: !!(b && b.title && b.summary && b.ours && b.theirs && b.stats && b.assessment) };
    })()`);
    ok(briefUI.ok, '回合结算应显示军语化战情通报');
    ok(briefUI.title.indexOf('战情通报') >= 0, '弹层标题应为「第 N 回合战情通报」，实际 ' + briefUI.title);
    ['一、战况综述', '二、我军行动与战果', '三、敌军行动与战果', '四、战果与损失统计', '五、态势评估'].forEach(s => ok(briefUI.secs.indexOf(s) >= 0, '战情通报应包含「' + s + '」，实际 ' + briefUI.secs));
    ok(briefUI.sums >= 4, '战况综述应至少 4 条，实际 ' + briefUI.sums);
    ok(briefUI.cols === 2 && briefUI.rows === 8, '战果与损失统计应为我军/敌军两栏共 8 行，实际 ' + briefUI.cols + ' / ' + briefUI.rows);
    ok(briefUI.assess.indexOf('态势') >= 0, '应生成态势评估：' + briefUI.assess);
    ok(briefUI.hasBtn, '战情通报应保留「继续」按钮');
    ok(briefUI.briefing, '测试钩子 state.briefing 应暴露当期通报结构');
    ['arc_vs_air', 'target_moved', '期望命中', '└', '（情报 L'].forEach(bad => ok(briefUI.txt.indexOf(bad) < 0, '战情通报不应出现程序化字样「' + bad + '」'));
    await shot('06-回合结算');
    await evaluate(`(function(){ var b=document.querySelector('.modal.resolve .modal-foot .primary'); if(b) b.click(); })()`);
    await sleep(250);

    /* ---------------------------------------------------- 6. 迷雾：敌方默认不可见 */
    group("9. 战争迷雾");
    const fog = await evaluate(`(function(){
      var rows = document.querySelectorAll('.intel-row');
      var lvl3 = 0, total = 0;
      rows.forEach(function(r){ total++; if(r.textContent.indexOf('L3')>=0) lvl3++; });
      return { total: total, lvl3: lvl3 };
    })()`);
    ok(fog.total <= 12, '情报面板条目不应超过敌方单位总数，实际 ' + fog.total);

    /* ---------------------------------------------------- 7. 战报与关键节点 */
    group("10. 战报与复盘");
    const report = await evaluate(`(function(){
      // 用钩子直接跑完一局并生成战报
      var st = window.__GAME__;
      st.newGame({scenario:'S1', seed:20261129, playerFaction:'CN', aiFaction:'RF', aiDifficulty:'standard'});
      var g = st.state;
      return { started: true };
    })()`);
    await sleep(300);
    const full = await evaluate(`(function(){
      var st = window.__GAME__;
      var btn = document.querySelector('.modal.deploy .modal-foot .primary');
      if(btn) btn.click();
      var guard = 0;
      while (guard++ < 40) {
        if (st.state.result) break;
        st.autoPlay();
        st.endTurn();
        st.skipFx();                             // 跳过 10 秒战斗回放，加速自动对局
      }
      return { result: st.state.result, turn: st.state.turn };
    })()`);
    ok(!!full.result, '自动对局应产生胜负结果');
    await sleep(400);
    const debrief = await evaluate(`(function(){
      return { modal: !!document.querySelector('.modal.debrief'), stats: document.querySelectorAll('.stat').length };
    })()`);
    ok(debrief.modal, '应弹出结算复盘界面');
    eq(debrief.stats, 4, '结算界面应有 4 项统计');
    const rating = await evaluate(`(function(){
      var box = document.querySelector('.modal.debrief .rating');
      if (!box) return { missing: true };
      var dims = box.querySelectorAll('.rating-dim');
      var pipOk = dims.length > 0;
      for (var i = 0; i < dims.length; i++) {
        var on = dims[i].querySelectorAll('.rating-pips i.on').length;
        if (dims[i].querySelector('.rating-score').textContent !== on + '/5') pipOk = false;
      }
      return {
        grade: box.querySelector('.rating-grade').textContent,
        dims: dims.length,
        names: Array.prototype.map.call(box.querySelectorAll('.rating-name'), function(e){ return e.textContent; }).join(','),
        total: box.querySelector('.rating-total').textContent,
        note: box.querySelector('.rating-note').textContent,
        pipOk: pipOk,
        stats: document.querySelectorAll('.stat').length
      };
    })()`);
    ok(!rating.missing, '复盘应含战场评价区块');
    eq(rating.dims, 5, '评价应含五个维度（v1.47 移除情报效率）');
    eq(rating.names, '单位存续,损失比,回合数,弹药效率,目标达成度', '五维名称与顺序');
    ok(['S','A','B','C'].indexOf(rating.grade) >= 0, '评级应为 S/A/B/C：' + rating.grade);
    ok(rating.pipOk, '每维点亮格数应等于分数');
    ok(rating.total.indexOf('/ 25') >= 0, '应显示总分 / 25：' + rating.total);
    ok(rating.note.indexOf('情报效率维度已移除') >= 0, '应说明情报效率维度已移除（C5）');
    eq(rating.stats, 4, '原有 4 项统计保持不变');
    await shot('07-战报结算');

    await evaluate(`(function(){ var b=document.querySelector('.modal.debrief .modal-foot .primary'); if(b) b.click(); })()`);
    await sleep(300);
    const rep = await evaluate(`(function(){
      var heads = Array.prototype.map.call(document.querySelectorAll('.tl-head'), function(e){ return e.textContent; });
      return {
        modal: !!document.querySelector('.modal.report'),
        keyNodes: document.querySelectorAll('.keynodes li').length,
        timeline: document.querySelectorAll('.tl-turn').length,
        lines: document.querySelectorAll('.tl-line').length,
        turnHeaders: heads.length,
        hasFirstTurn: heads.some(function(t){ return t.indexOf('第 1 回合') >= 0; })
      };
    })()`);
    ok(rep.modal, '应进入战报界面');
    ok(rep.keyNodes >= 1 && rep.keyNodes <= 5, '关键节点应为 1~5 条，实际 ' + rep.keyNodes);
    ok(rep.timeline >= 2, '战报应包含多个回合，实际 ' + rep.timeline);
    ok(rep.lines >= 10, '战报时间线应包含具体行动内容行，实际 ' + rep.lines);
    ok(rep.hasFirstTurn, '战报应包含第 1 回合标题');
    ok(rep.turnHeaders >= 2, '应有 ≥2 个回合标题，实际 ' + rep.turnHeaders);
    const repRating = await evaluate(`(function(){
      var box = document.querySelector('.modal.report .rating');
      return { has: !!box, dims: box ? box.querySelectorAll('.rating-dim').length : 0 };
    })()`);
    ok(repRating.has && repRating.dims === 5, '战报应同样包含五维评价');
    await shot('08-战报');

    /* ---------------------------------------------------- 8. 无脚本错误 */
    group("11. 运行时无脚本错误");
    ok(consoleErrors.length === 0, '控制台错误数应为 0，实际 ' + consoleErrors.length + (consoleErrors.length ? '：' + consoleErrors.slice(0, 3).join(' | ') : ''));

    /* ---------------------------------------------------- 9. 战场选择与难度选择 */
    group("12. 战场选择与 AI 难度（v1.6）");
    const pick = await evaluate(`(function(){
      window.__GAME__.showBrief();
      function vis(sel){ var e=document.querySelector(sel); if(!e) return null; var s=getComputedStyle(e); return { cls:e.className, bg:s.backgroundColor, border:s.borderTopColor }; }
      var diffs = Array.prototype.map.call(document.querySelectorAll('.fac-card.diff'), function(e){
        var s=getComputedStyle(e); return { diff:e.dataset.diff, cls:e.className, bg:s.backgroundColor };
      });
      var scens = Array.prototype.map.call(document.querySelectorAll('.fac-card[data-scen]'), function(e){
        return { id:e.dataset.scen, name:e.querySelector('.fac-name').textContent, cls:e.className };
      });
      return { diffs: diffs, scens: scens,
               defDiff: (document.querySelector('.fac-card.diff.sel')||{dataset:{}}).dataset.diff,
               defScen: (document.querySelector('.fac-card.sel-scen')||{dataset:{}}).dataset.scen };
    })()`);
    eq(pick.diffs.length, 3, '应有 3 档难度');
    eq(pick.defDiff, 'standard', '默认应选中「标准」难度');
    eq(pick.defScen, 'S1', '默认应选中第一个战场');
    // 选中态必须真的看得见（背景色与未选中不同）——此前难度卡只加 class 不配样式，等于无法选择
    const selBg = pick.diffs.filter(d => d.diff === 'standard')[0].bg;
    const unselBg = pick.diffs.filter(d => d.diff === 'easy')[0].bg;
    ok(selBg !== unselBg, '选中难度卡与未选中难度卡的背景色应不同（实际 ' + selBg + ' vs ' + unselBg + '）');
    eq(pick.scens.length, 18, '应有 18 个战场');
    ok(pick.scens.every(s => /×/.test(s.name)), '每个战场卡片应显示地图尺寸');

    // 点击难度卡应能切换选中态
    const clicked = await evaluate(`(function(){
      document.querySelector('.fac-card.diff[data-diff="expert"]').click();
      var sel = document.querySelector('.fac-card.diff.sel');
      return { picked: sel ? sel.dataset.diff : null, count: document.querySelectorAll('.fac-card.diff.sel').length };
    })()`);
    eq(clicked.picked, 'expert', '点击后应选中专家难度');
    eq(clicked.count, 1, '同时只能有一档难度被选中');

    // 点击战场卡应能切换选中态
    const clickedScen = await evaluate(`(function(){
      document.querySelector('.fac-card[data-scen="S5"]').click();
      var sel = document.querySelector('.fac-card.sel-scen');
      return { picked: sel ? sel.dataset.scen : null, count: document.querySelectorAll('.fac-card.sel-scen').length };
    })()`);
    eq(clickedScen.picked, 'S5', '点击后应选中 S5 战场');
    eq(clickedScen.count, 1, '同时只能有一个战场被选中');

    // 十八个战场都能真正开局，且难度确实进入对局状态
    const play = await evaluate(`(function(){
      var st = window.__GAME__;
      var out = [];
      ['S1','S2','S3','S4','S5','S6','S7','S8','S9','S10','S11','S12','S13','S14','S15','S16','S17','S18'].forEach(function(sid){
        st.newGame({scenario:sid, seed:20261130, playerFaction:'CN', aiFaction:'RF', aiDifficulty:'expert'});
        var g = st.game;
        out.push({ sid: sid, name: g.scenario.name, turns: g.scenario.spec.maxTurns,
                   cells: g.map.cells.size, vps: g.scenario.vps.length, diff: g.aiDifficulty,
                   mapW: g.scenario.spec.width, mapH: g.scenario.spec.height });
      });
      return out;
    })()`);
    eq(play.length, 18, '应逐个开出 18 局');
    play.forEach(p => {
      ok(!!p.name, p.sid + ' 应有战场名');
      ok(p.cells === p.mapW * p.mapH, p.sid + ' 地图格子数应为 ' + p.mapW + '×' + p.mapH + '，实际 ' + p.cells);
      ok(p.vps >= 4 && p.vps <= 6, p.sid + ' 控制点数应为 4~6，实际 ' + p.vps);
      ok(p.turns >= 20 && p.turns <= 28, p.sid + ' 回合上限应为 20~28，实际 ' + p.turns);
      eq(p.diff, 'expert', p.sid + ' 难度应进入对局状态');
    });

    // 空中打击范围：基地面板应显示 18 hex 的覆盖半径
    const airInfo = await evaluate(`(function(){
      var st = window.__GAME__;
      st.newGame({scenario:'S1', seed:20261130, playerFaction:'CN', aiFaction:'RF', aiDifficulty:'standard'});
      var g = st.game;
      var base = g.units.filter(function(u){ return u.role === 'airbase'; })[0];
      var f = g.formations.filter(function(x){ return x.baseUnitId === base.id; })[0];
      return { radius: f.radius, fuel: base.airBase.fuel, blast: window.GameCore.K.AIR.airBlast };
    })()`);
    eq(airInfo.radius, 99, 'CN 空军为全域（半径不设限）');
    eq(airInfo.blast, 2, '空袭作用半径应为 2 hex');
    ok(airInfo.fuel > 0, '基地应有油料');

    // 不同战场必须渲染出不同的地图（像素级判定，不靠肉眼）
    const canvasHash = await evaluate(`(function(){
      var st = window.__GAME__;
      function hash(){ var cv=document.querySelector('canvas.map'); var ctx=cv.getContext('2d'); var d=ctx.getImageData(0,0,cv.width,cv.height).data; var s=0; for(var i=0;i<d.length;i+=997){ s=(s*31+d[i])>>>0; } return s; }
      var out={};
      ['S3','S5','S7'].forEach(function(sid){
        st.newGame({scenario:sid, seed:20261130, playerFaction:'CN', aiFaction:'RF', aiDifficulty:'standard'});
        out[sid]=hash();
        out[sid+'_cells']=st.game.map.cells.size;
        out[sid+'_name']=st.game.scenario.name;
      });
      return out;
    })()`);
    ok(canvasHash.S3 !== canvasHash.S5, 'S3 与 S5 必须渲染出不同的地图');
    ok(canvasHash.S5 !== canvasHash.S7, 'S5 与 S7 必须渲染出不同的地图');
    eq(canvasHash.S5_name, '滨海走廊', 'S5 战场名应为滨海走廊');
    eq(canvasHash.S7_name, '三角洲水网', 'S7 战场名应为三角洲水网');
    eq(canvasHash.S5_cells, 42 * 26, 'S5 地图应为 42×26');
    eq(canvasHash.S7_cells, 42 * 26, 'S7 地图应为 42×26');

    // 新战场的地形骨架需要肉眼确认（截图供人工复核）
    for (const sid of ['S3', 'S5', 'S7']) {
      await evaluate(`(function(){ window.__GAME__.newGame({scenario:'${sid}', seed:20261130, playerFaction:'CN', aiFaction:'RF', aiDifficulty:'standard'}); return true; })()`);
      await sleep(250);
      await evaluate(`(function(){ var b=document.querySelector('.modal.deploy .modal-foot .primary'); if(b) b.click(); return true; })()`);
      await sleep(450);
      await shot('13-战场-' + sid);
    }

    // 海战样式：推演数回合后海区才会从迷雾里露出来
    await evaluate(`(function(){ window.__GAME__.newGame({scenario:'S5', seed:20261130, playerFaction:'CN', aiFaction:'RF', aiDifficulty:'standard'}); return true; })()`);
    await sleep(250);
    await evaluate(`(function(){ var b=document.querySelector('.modal.deploy .modal-foot .primary'); if(b) b.click(); return true; })()`);
    await sleep(350);
    const seaPlay = await evaluate(`(function(){
      var st = window.__GAME__;
      for (var i = 0; i < 10; i++) {
        st.autoPlay(); st.endTurn();
        st.skipFx();                             // 跳过战斗回放
        var cont = document.querySelector('.modal.resolve .modal-foot .primary');
        if (cont) cont.click();                 // 关闭回合结算弹窗，露出地图
      }
      var g = st.game;
      var sea = 0, surf = 0, land = 0, seenSea = 0;
      g.map.cells.forEach(function(c){
        if (c.terrain === 'T11') { sea++; if (g.explored.has(c.q + ',' + c.r)) seenSea++; }
        else if (c.terrain === 'T12') surf++;
        else land++;
      });
      return { sea: sea, surf: surf, land: land, seenSea: seenSea, turn: g.turn };
    })()`);
    ok(seaPlay.sea > 0 && seaPlay.surf > 0, 'S5 应存在近海与滩涂地形');
    ok(seaPlay.seenSea > 0, '推演若干回合后应探明部分海区，实际 ' + seaPlay.seenSea + '/' + seaPlay.sea);
    await sleep(300);
    await shot('17-海战样式');

    /* ---------------------------------------------------- 10. 装甲闪击战与射程显示（v1.7） */
    group("13. 装甲闪击战与射程显示（v1.7）");
    await evaluate(`(function(){ window.__GAME__.newGame({scenario:'S1', seed:20261130, playerFaction:'CN', aiFaction:'RF', aiDifficulty:'standard'}); return true; })()`);
    await sleep(300);
    await evaluate(`(function(){ var b=document.querySelector('.modal.deploy .modal-foot .primary'); if(b) b.click(); return true; })()`);
    await sleep(400);

    const armorUi = await evaluate(`(function(){
      var st = window.__GAME__, g = st.game;
      var tank = null;
      for (var i=0;i<g.units.length;i++){ if (g.units[i].side==='A' && g.units[i].uid==='U40'){ tank = g.units[i]; break; } }
      if (!tank) return { ok:false, reason:'无装甲单位' };
      st.selectUnit(tank.id);
      st.pickOrder('O01');
      st.clickHex(tank.q + 1, tank.r);
      var btns = document.querySelectorAll('.maphud button');
      var hasForce = false, labels = [];
      for (var j=0;j<btns.length;j++){ labels.push(btns[j].textContent); if (btns[j].textContent.indexOf('强行军')>=0) hasForce = true; }
      return { ok:true, hasForce: hasForce, labels: labels, mob: tank.mob, forceMove: tank.forceMove };
    })()`);
    ok(armorUi.ok, '应对装甲单位进入机动瞄准：' + (armorUi.reason || ''));
    eq(armorUi.mob, 8, '数字化装甲大队机动值应为 8（v1.20）');
    ok(armorUi.forceMove, '装甲单位应具备强行军能力');
    ok(armorUi.hasForce, '机动瞄准界面应出现「强行军」开关');
    await shot('15-装甲强行军');

    const infUi = await evaluate(`(function(){
      var st = window.__GAME__, g = st.game;
      var inf = null;
      // 找一个**不具备强行军能力**的单位（步兵已被无人机换掉，改用反装甲/防空排）
      for (var i=0;i<g.units.length;i++){
        var u = g.units[i];
        if (u.side==='A' && !u.forceMove && (u.uid==='U42' || u.uid==='U43' || u.uid==='U46' || u.uid==='U01')){ inf = u; break; }
      }
      if (!inf) return { ok:false, reason:'无可用对照单位' };
      st.selectUnit(inf.id);
      st.pickOrder('O01');
      st.clickHex(inf.q + 1, inf.r);
      var btns = document.querySelectorAll('.maphud button');
      var hasForce = false;
      for (var j=0;j<btns.length;j++){ if (btns[j].textContent.indexOf('强行军')>=0) hasForce = true; }
      return { ok:true, hasForce: hasForce, uid: inf.uid };
    })()`);
    ok(infUi.ok, '应对普通单位进入机动瞄准：' + (infUi.reason || ''));
    ok(!infUi.hasForce, '非装甲单位不应出现「强行军」开关（对照单位 ' + infUi.uid + '）');

    const rangeUi = await evaluate(`(function(){
      var st = window.__GAME__, g = st.game;
      var node = null, ad = null;
      for (var i=0;i<g.units.length;i++){
        if (g.units[i].side==='A' && g.units[i].form==='C' && !node) node = g.units[i];
        if (g.units[i].side==='A' && (g.units[i].uid==='U29' || g.units[i].uid==='U28') && !ad) ad = g.units[i];
      }
      if (!node) return { ok:false, reason:'无火力节点' };
      if (!ad) return { ok:false, reason:'无防空单位' };
      st.selectUnit(node.id);
      var detail = document.querySelector('.right').textContent;
      st.selectUnit(ad.id);
      var detail2 = document.querySelector('.right').textContent;
      return { ok:true, nodeText: detail, adText: detail2, nodeRange: node.nodeRange, adCoverage: ad.adCoverage, adUid: ad.uid };
    })()`);
    ok(rangeUi.ok, '应能选中火力节点：' + (rangeUi.reason || ''));
    ok(rangeUi.nodeText.indexOf('打击链闭合') >= 0, '节点详情应显示打击链纵深加成');
    ok(rangeUi.adText.indexOf('防空覆盖') >= 0, '防空单位详情应显示防空覆盖半径');
    eq(rangeUi.adUid, 'U29', '种花家应已换装远程防空（U29）');
    ok(rangeUi.adCoverage >= 40, 'CN 远程防空覆盖应 ≥40 hex，实际 ' + rangeUi.adCoverage);
    await shot('16-射程与打击链');

    /* ---------------------------------------------------- 11. 区域防御 · 战场遮断 · 集群（v1.11） */
    group("15. 区域防御 · 战场遮断 · 集群（v1.11）");
    await evaluate(`(function(){ window.__GAME__.newGame({scenario:'S1', seed:20261130, playerFaction:'CN', aiFaction:'RF', aiDifficulty:'standard'}); return true; })()`);
    await sleep(300);
    await evaluate(`(function(){ var b=document.querySelector('.modal.deploy .modal-foot .primary'); if(b) b.click(); return true; })()`);
    await sleep(400);

    // 防御（O15）：指令坞一键下达（默认半径 2）+ 1/2/3 半径快捷
    const zoneUi = await evaluate(`(function(){
      var st = window.__GAME__, g = st.game;
      var tank = null;
      for (var i=0;i<g.units.length;i++){ if (g.units[i].side==='A' && g.units[i].uid==='U40'){ tank = g.units[i]; break; } }
      if (!tank) return { ok:false, reason:'无装甲单位' };
      st.selectUnit(tank.id);
      var dockTxt = document.querySelector('.right').textContent;
      var chips = [];
      var chipEls = document.querySelectorAll('.right .cl-def-radii .radius-chip');
      for (var j=0;j<chipEls.length;j++) chips.push(chipEls[j].textContent.trim());
      var btns = document.querySelectorAll('.order-dock .obtn');
      var clicked = false;
      for (var k=0;k<btns.length;k++){
        var nm = btns[k].querySelector('.oname');
        if (nm && nm.textContent.indexOf('防御')>=0){ btns[k].click(); clicked = true; break; }
      }
      var ord = tank.orders && tank.orders.length ? tank.orders[tank.orders.length-1] : null;
      var hudShown = !!document.querySelector('.maphud .hud-box');
      return { ok:true, clicked: clicked, hasDock: dockTxt.indexOf('防御')>=0, labels: chips,
               radius0: tank.defendRadius, stance: tank.stance, hudShown: hudShown,
               ordType: ord ? ord.order : null, ordRadius: ord ? ord.radius : null };
    })()`);
    ok(zoneUi.ok, '应能对装甲单位下达防御：' + (zoneUi.reason || ''));
    ok(zoneUi.clicked, '指令坞应有「防御」按钮');
    ok(zoneUi.hasDock, '单位面板应显示防御相关信息');
    eq(zoneUi.labels.length, 3, '防御半径快捷应提供 1 / 2 / 3 三档');
    eq(zoneUi.ordType, 'O15', '点击后应直接记录防御指令');
    eq(zoneUi.ordRadius, 2, '默认防御半径应为 2（无需确认条）');
    eq(zoneUi.radius0, 0, '下令阶段不应立即写防御半径（回合结算时生效）');
    eq(zoneUi.stance, 'still', '下令阶段不应立即改姿态');
    eq(zoneUi.hudShown, false, '一键防御不应弹出确认条');

    // 战场遮断（O14）：空中基地 → 划定遮断区
    const interUi = await evaluate(`(function(){
      var st = window.__GAME__, g = st.game;
      var base = null, anchor = null;
      for (var i=0;i<g.units.length;i++){
        var u = g.units[i];
        if (u.side==='A' && u.role==='airbase' && !base) base = u;
        if (u.side==='A' && u.role!=='airbase' && u.uid!=='U34' && !anchor) anchor = u;
      }
      if (!base) return { ok:false, reason:'无空中基地' };
      st.selectUnit(base.id);
      var rightTxt = document.querySelector('.right').textContent;
      var btn = null, all = document.querySelectorAll('.right button');
      for (var j=0;j<all.length;j++){ if (all[j].textContent.indexOf('遮断')>=0){ btn = all[j]; break; } }
      if (!btn) return { ok:false, reason:'空中基地面板无遮断按钮', txt: rightTxt };
      btn.click();
      st.clickHex(anchor.q, anchor.r);          // 己方单位所在格 = 我方实际控制区
      var hudTxt = document.querySelector('.maphud').textContent;
      var btns = document.querySelectorAll('.maphud button');
      var hasOk = false;
      for (var k=0;k<btns.length;k++){ if (btns[k].textContent.indexOf('确认')>=0){ hasOk = true; btns[k].click(); break; } }
      return { ok:true, hasOk: hasOk, zones: (g.interdictions||[]).length, txt: rightTxt, hud: hudTxt };
    })()`);
    ok(interUi.ok, '空中基地应能划定战场遮断区：' + (interUi.reason || ''));
    ok(interUi.hasOk, '遮断确认条应提供确认按钮');
    eq(interUi.zones, 1, '应生成 1 个遮断区');
    ok(interUi.hud.indexOf('可划定') >= 0, '确认条应说明该处可否划定及依据');
    ok(interUi.hud.indexOf('我方实际控制区') >= 0, '确认条应说明依据为「我方实际控制区」');

    // 遮断区半径为 2 hex、每方最多 3 块
    const interUi2 = await evaluate(`(function(){
      var st = window.__GAME__, g = st.game;
      var base = null, anchors = [];
      for (var i=0;i<g.units.length;i++){
        var u = g.units[i];
        if (u.side==='A' && u.role==='airbase' && !base) base = u;
        if (u.side==='A' && u.role!=='airbase' && u.form!=='C' && anchors.length<5) anchors.push(u);
      }
      if (!base || anchors.length<4) return { ok:false, reason:'缺少可划定的己方单位' };
      st.selectUnit(base.id);
      for (var j=0;j<4;j++){
        var b = document.querySelector('.right button');
        var bs = document.querySelectorAll('.right button');
        for (var k=0;k<bs.length;k++){ if (bs[k].textContent.indexOf('遮断')>=0){ b = bs[k]; break; } }
        if (!b) return { ok:false, reason:'无遮断按钮' };
        b.click();
        st.clickHex(anchors[j].q, anchors[j].r);
        var ok2 = document.querySelector('.maphud button.primary');
        if (ok2) ok2.click();
      }
      return { ok:true, zones: (g.interdictions||[]).length, radius: 2 };
    })()`);
    ok(interUi2.ok, '应能连续划定多块遮断区：' + (interUi2.reason || ''));
    eq(interUi2.zones, 3, '遮断区数量上限为 3 块');

    // 遮断区可取消、可重新布置
    const zoneCancelUi = await evaluate(`(function(){
      var st = window.__GAME__, g = st.game;
      var base = null;
      for (var i=0;i<g.units.length;i++){ if (g.units[i].side==='A' && g.units[i].role==='airbase'){ base = g.units[i]; break; } }
      if (!base) return { ok:false, reason:'无空中基地' };
      st.selectUnit(base.id);
      var items = document.querySelectorAll('.zone-item');
      if (!items.length) return { ok:false, reason:'面板未列出已划定的遮断区' };
      var txt = items[0].textContent;
      var btns = items[0].querySelectorAll('button');
      var labels = [];
      for (var j=0;j<btns.length;j++) labels.push(btns[j].textContent);
      var before = g.interdictions.length;
      // 取消
      var cancelBtn = null, moveBtn = null;
      for (var k=0;k<btns.length;k++){
        if (btns[k].textContent.indexOf('取消')>=0 && btns[k].textContent.indexOf('重新') < 0) cancelBtn = btns[k];
        if (btns[k].textContent.indexOf('重新布置')>=0) moveBtn = btns[k];
      }
      if (!cancelBtn) return { ok:false, reason:'无取消按钮', labels: labels };
      cancelBtn.click();
      var afterCancel = g.interdictions.length;
      // 重新布置：先划一块，再点「重新布置」→ 进入选点流程
      st.selectUnit(base.id);
      var addBtn = null, bs = document.querySelectorAll('.right button');
      for (var m=0;m<bs.length;m++){ if (bs[m].textContent.indexOf('划定遮断区')>=0){ addBtn = bs[m]; break; } }
      if (!addBtn) return { ok:false, reason:'无划定按钮' };
      addBtn.click();
      var own = null;
      for (var n=0;n<g.units.length;n++){ if (g.units[n].side==='A' && g.units[n].role!=='airbase'){ own = g.units[n]; break; } }
      st.clickHex(own.q, own.r);
      var okBtn = document.querySelector('.maphud button.primary');
      if (okBtn) okBtn.click();
      var zones2 = g.interdictions.length;
      st.selectUnit(base.id);
      var item2 = document.querySelector('.zone-item');
      var mv = null, btns2 = item2 ? item2.querySelectorAll('button') : [];
      for (var q=0;q<btns2.length;q++){ if (btns2[q].textContent.indexOf('重新布置')>=0){ mv = btns2[q]; break; } }
      if (!mv) return { ok:false, reason:'无重新布置按钮' };
      mv.click();
      var hudTxt = document.querySelector('.maphud').textContent;
      return { ok:true, txt: txt, labels: labels, before: before, afterCancel: afterCancel, zones2: zones2, hud: hudTxt };
    })()`);
    ok(zoneCancelUi.ok, '遮断区应可取消 / 重新布置：' + (zoneCancelUi.reason || ''));
    ok(String(zoneCancelUi.txt).indexOf('取消') >= 0, '遮断区条目应提供「取消」');
    ok(zoneCancelUi.labels.join('|').indexOf('重新布置') >= 0, '遮断区条目应提供「重新布置」');
    eq(zoneCancelUi.afterCancel, zoneCancelUi.before - 1, '点击取消后遮断区应减少一块');
    ok(zoneCancelUi.zones2 >= 1, '取消后应能重新划定遮断区');
    ok(String(zoneCancelUi.hud).indexOf('重新布置') >= 0, '重新布置应进入选点流程');

    // 集群：多选 → 组建 → 集群面板
    const clusterUi = await evaluate(`(function(){
      var st = window.__GAME__, g = st.game;
      var picks = [];
      for (var i=0;i<g.units.length && picks.length<2;i++){
        var u = g.units[i];
        if (u.side==='A' && u.role!=='airbase' && u.form!=='C' && !u.orders.length) picks.push(u.id);
      }
      if (picks.length<2) return { ok:false, reason:'可选单位不足' };
      for (var j=0;j<picks.length;j++){
        var row = document.querySelector('.left .unit-row[data-uid="'+picks[j]+'"]');
        if (!row) return { ok:false, reason:'左栏找不到单位行' };
        row.dispatchEvent(new MouseEvent('click', {bubbles:true, ctrlKey:true}));
      }
      var bar = document.querySelector('.left .cluster-bar');
      if (!bar) return { ok:false, reason:'未出现集群组建栏' };
      var mk = null, bs = bar.querySelectorAll('button');
      for (var k=0;k<bs.length;k++){ if (bs[k].textContent.indexOf('组建')>=0){ mk = bs[k]; break; } }
      if (!mk) return { ok:false, reason:'无组建集群按钮' };
      mk.click();
      var g2 = st.game;
      var cl = (g2.clusters||[])[0];
      var rightTxt = document.querySelector('.right').textContent;
      var crow = document.querySelector('.left .unit-row.cluster');
      var cbadge = crow ? (crow.querySelector('.u-badge')||{}).textContent : '';
      return { ok:true, clusters: (g2.clusters||[]).length, size: cl ? cl.unitIds.length : 0, txt: rightTxt,
               hasRow: !!crow, badge: cbadge, msel: document.querySelectorAll('.left .unit-row.msel').length };
    })()`);
    ok(clusterUi.ok, '应能多选并组建集群：' + (clusterUi.reason || ''));
    eq(clusterUi.clusters, 1, '应生成 1 个集群');
    eq(clusterUi.size, 2, '集群应有 2 个成员');
    ok(clusterUi.txt.indexOf('集群合力') >= 0, '右栏应显示集群面板（合力/机动）');
    ok(clusterUi.txt.indexOf('集群机动') >= 0, '集群面板应提供集群机动');
    ok(clusterUi.hasRow, '左栏应列出作战集群');
    eq(clusterUi.badge, '集', '集群行应带「集」徽标');
    eq(clusterUi.msel, 0, '组建后多选集合应清空');
    await shot('18-集群与遮断');

    // v1.24：集群面板的数字热键 1/2/3 应可用（原先对集群 id 调用 legalOrders 会抛错）
    const clusterKey = await evaluate(`(function(){
      var st = window.__GAME__;
      var crow = document.querySelector('.left .unit-row.cluster');
      if (!crow) return { ok:false, reason:'左栏无集群行' };
      crow.click();
      window.dispatchEvent(new KeyboardEvent('keydown', { key:'1', bubbles:true }));
      var p = st.state.pending;
      var txt = document.querySelector('.right').textContent;
      window.dispatchEvent(new KeyboardEvent('keydown', { key:'Escape', bubbles:true }));
      return { ok:true, order: p, txt: txt };
    })()`);
    ok(clusterKey.ok, '应能选中集群：' + (clusterKey.reason || ''));
    eq(clusterKey.order, 'CLMOVE', '数字键 1 应触发集群机动');
    ok(clusterKey.txt.indexOf('全体成员') >= 0 && clusterKey.txt.indexOf('回合结算时执行') >= 0, '应出现集群机动瞄准提示（回合结算时执行）');
    eq(consoleErrors.length, 0, '集群热键不应产生页面异常，实际 ' + consoleErrors.length + (consoleErrors.length ? '：' + consoleErrors.slice(0, 2).join(' | ') : ''));

    // 结算后：区域防御生效、遮断区开始轰炸
    const resolveUi = await evaluate(`(function(){
      var st = window.__GAME__, g = st.game;
      var tank = null;
      for (var i=0;i<g.units.length;i++){ if (g.units[i].side==='A' && g.units[i].uid==='U40'){ tank = g.units[i]; break; } }
      st.endTurn();
      st.skipFx();                               // 跳过战斗回放，立即进入结算
      var cont = document.querySelector('.modal.resolve .modal-foot .primary');
      if (cont) cont.click();
      var logTxt = (st.state.logAll || []).join('｜');
      var evTypes = (st.state.events || []).map(function(e){ return e.type; });
      return { radius: tank ? tank.defendRadius : -1, stance: tank ? tank.stance : '',
               zones: (g.interdictions||[]).length, log: logTxt, evTypes: evTypes };
    })()`);
    eq(resolveUi.radius, 2, '结算后区域防御半径应生效');
    eq(resolveUi.stance, 'defend', '结算后单位应进入防御姿态');
    ok(resolveUi.zones >= 1, '遮断区应持续存在');
    ok(resolveUi.evTypes.indexOf('interdiction') >= 0, '结算事件应包含遮断事件');

    /* ---------------------------------------------------- 12. 战斗特效与音效（v1.13） */
    group("16. 战斗特效与音效（v1.13）");
    const fxMapAll = await evaluate(`(function(){
      var st = window.__GAME__;
      var evs = [
        { type:'fire', side:'A', kind:'direct', hit:true,  from:{q:5,r:5},  to:{q:8,r:6} },
        { type:'fire', side:'A', kind:'indirect', hit:false, from:{q:5,r:5}, to:{q:12,r:9} },
        { type:'node_fire', side:'A', from:{q:4,r:4}, targetHex:{q:14,r:7}, weapon:'he', nodeUid:'U24' },
        { type:'node_hit', side:'A', to:{q:14,r:7}, hit:true },
        { type:'air_sortie', side:'A', from:{q:2,r:2}, targetHex:{q:18,r:8}, path:null },
        { type:'air_hit', side:'A', to:{q:18,r:8}, hit:true },
        { type:'interdiction_hit', side:'A', to:{q:10,r:6}, hit:true },
        { type:'air_combat', side:'A', targetHex:{q:18,r:8} }
      ];
      return st.fxPreview(evs);
    })()`);
    const fxMap = fxMapAll.filter(x => x.kind !== 'smoke');
    const fxSmoke = fxMapAll.filter(x => x.kind === 'smoke');
    eq(fxMap.length, 8, '8 条战斗事件应生成 8 条特效');
    ok(fxSmoke.length >= 1, '命中事件应附带烟柱特效');
    eq(fxMap[0].kind, 'tracer', '直瞄 → 曳光弹特效');
    eq(fxMap[1].kind, 'shell', '曲射 → 抛物线炮弹特效');
    eq(fxMap[2].kind, 'salvo', '火力节点 → 火箭/导弹齐射特效');
    eq(fxMap[3].kind, 'burst', '节点命中 → 爆炸特效');
    eq(fxMap[4].kind, 'sortie', '空袭 → 飞机航路特效');
    eq(fxMap[5].kind, 'burst', '航弹命中 → 爆炸特效');
    eq(fxMap[6].kind, 'burst', '遮断轰炸 → 空爆特效');
    eq(fxMap[7].kind, 'dogfight', '空战 → 缠斗特效');
    eq(fxMap[0].from.q, 5, '特效应携带射手坐标');
    eq(fxMap[0].to.r, 6, '特效应携带目标坐标');

    // 实际播放：特效进入时间轴并在结束后清空
    const fxRun = await evaluate(`(function(){
      var st = window.__GAME__;
      var n = st.playFx([
        { type:'fire', side:'A', kind:'direct', hit:true, from:{q:5,r:5}, to:{q:10,r:8} },
        { type:'node_fire', side:'A', from:{q:4,r:4}, targetHex:{q:14,r:7}, weapon:'cmissile', nodeUid:'U25' }
      ]);
      return { n: n, fx: st.state.fx, total: st.state.fxTotal };
    })()`);
    ok(fxRun.n >= 2, '应生成特效条目，实际 ' + fxRun.n);
    ok(fxRun.fx >= 2, '特效应进入播放时间轴，实际 ' + fxRun.fx);
    ok(fxRun.total > 9000 && fxRun.total <= 10000, '回放总时长应铺满约 10 秒，实际 ' + fxRun.total);

    // 机动 → 回放里的「移动」特效
    const moveFx = await evaluate(`(function(){
      var st = window.__GAME__;
      var p = st.fxPreview([
        { type:'move', side:'A', unit:'U5', from:{q:5,r:5}, to:{q:8,r:6}, path:[{q:6,r:5},{q:7,r:6},{q:8,r:6}] }
      ]);
      return { n: p.length, kind: p[0] ? p[0].kind : null, from: p[0] ? p[0].from : null, to: p[0] ? p[0].to : null };
    })()`);
    eq(moveFx.n, 1, '机动事件应生成 1 条特效');
    eq(moveFx.kind, 'move', '机动 → 移动特效');
    eq(moveFx.from.q, 5, '移动特效应携带起点');
    eq(moveFx.to.q, 8, '移动特效应携带终点');
    await sleep(320);
    await shot('19-战斗特效');
    await sleep(3000);
    const fxMid = await evaluate('window.__GAME__.state.fx');
    ok(fxMid > 0, '10 秒回放期间特效应仍在播放，实际 ' + fxMid);
    await sleep(8200);
    const fxEnd = await evaluate('window.__GAME__.state.fx');
    eq(fxEnd, 0, '特效播放完毕后应清空时间轴');

    // 音效开关
    const snd = await evaluate(`(function(){
      var st = window.__GAME__;
      var btns = document.querySelectorAll('.topbar button');
      var b = null;
      for (var i=0;i<btns.length;i++){ if (btns[i].textContent.indexOf('音效')>=0){ b = btns[i]; break; } }
      if (!b) return { ok:false, reason:'顶栏无音效开关' };
      var before = st.state.sound;
      b.click();
      var after = st.state.sound;
      b.click();
      return { ok:true, before: before, after: after, restored: st.state.sound, label: b.textContent };
    })()`);
    ok(snd.ok, '顶栏应提供音效开关：' + (snd.reason || ''));
    ok(snd.before === true, '音效默认开启');
    ok(snd.after === false, '点击后应静音');
    ok(snd.restored === true, '再次点击应恢复音效');
    ok(String(snd.label).indexOf('音效') >= 0, '按钮文案应含「音效」');

    /* ---------------------------------------------------- 13. 战斗特效可见性（v1.13） */
    group("17. 战斗特效可见性（v1.13）");
    // 用画布像素探测：特效真的画上去了（而不是只在事件里）
    const fxVis = await evaluate(`(function(){
      var st = window.__GAME__, g = st.game, GC = window.GameCore;
      var own = null, foe = null;
      for (var i=0;i<g.units.length;i++){
        var u = g.units[i];
        if (u.side==='A' && u.uid==='U40' && !own) own = u;
        if (u.side==='B' && u.role!=='airbase' && u.form!=='C' && !foe) foe = u;
      }
      if (!own || !foe) return { ok:false, reason:'缺单位' };
      own.q = 10; own.r = 10; foe.q = 14; foe.r = 10;
      GC.setIntel(g, 'A', foe.id, 3);
      st.selectUnit(own.id); st.pickOrder('O03'); st.clickHex(foe.q, foe.r);
      var dbg = st.fxDebug();
      var p = GC.hexToPixel(foe, dbg.hexSize);
      var cv = document.querySelector('canvas.map');
      var ctx = cv.getContext('2d');
      var cx = Math.round(dbg.originX + p.x), cy = Math.round(dbg.originY + p.y);
      var d = ctx.getImageData(Math.max(0,cx-45), Math.max(0,cy-45), 90, 90).data;
      var warm = 0, red = 0;
      for (var k=0;k<d.length;k+=4){
        if (d[k] > 150 && d[k+1] > 90 && d[k+2] < 150) warm++;
        if (d[k] > 170 && d[k+1] < 120 && d[k+2] < 110) red++;
      }
      return { ok:true, warm: warm, red: red, ordered: own.orders.length };
    })()`);
    ok(fxVis.ok, '应能对敌方目标下达打击：' + (fxVis.reason || ''));
    ok(fxVis.ordered >= 1, '打击指令应已下达');
    ok(fxVis.warm > 20, '指挥阶段目标周围应画出瞄准线/命中徽标（暖色像素），实际 ' + fxVis.warm);
    ok(fxVis.red > 5, '指挥阶段目标应画出锁定框（红色像素），实际 ' + fxVis.red);

    const fxReplay = await evaluate(`(function(){
      var st = window.__GAME__, g = st.game, GC = window.GameCore;
      var foe = null;
      for (var i=0;i<g.units.length;i++){ if (g.units[i].side==='B' && g.units[i].role!=='airbase' && g.units[i].form!=='C'){ foe = g.units[i]; break; } }
      st.endTurn();
      return { ok:true, foeId: foe ? foe.id : null };
    })()`);
    ok(fxReplay.ok, '应能结束回合进入战斗回放');
    let fxWarm = 0;
    for (let i = 0; i < 12; i++) {
      await sleep(90);
      fxWarm = await evaluate(`(function(){
        var st = window.__GAME__, g = st.game, GC = window.GameCore;
        var dbg = st.fxDebug();
        if (!dbg.items.length) return 0;
        var it = dbg.items[0];
        var to = it.to || null; if (!to) return 0;
        var cv = document.querySelector('canvas.map');
        var ctx = cv.getContext('2d');
        var p = GC.hexToPixel(to, dbg.hexSize);
        var cx = Math.round(dbg.originX + p.x), cy = Math.round(dbg.originY + p.y);
        var d = ctx.getImageData(Math.max(0,cx-50), Math.max(0,cy-50), 100, 100).data;
        var warm = 0;
        for (var k=0;k<d.length;k+=4){ if (d[k] > 170 && d[k+1] > 105 && d[k+2] < 155) warm++; }
        return warm;
      })()`);
      if (fxWarm > 40) break;
    }
    ok(fxWarm > 40, '战斗回放时命中点应出现爆炸火光（暖色像素），实际 ' + fxWarm);

    /* ---------------------------------------------------- 13. 布局扩容 · 新战场 · 任务目标（v1.19） */
    group("18. 布局扩容 · 新战场 · 任务目标（v1.19）");
    const panelW = await evaluate(`document.querySelector('.panel.left').getBoundingClientRect().width`);
    ok(panelW <= 215, '左栏宽度应收窄到 215 以内，实际 ' + panelW);
    const layoutUi = await evaluate(`(function(){
      var before = { left: document.querySelector('.panel.left').getBoundingClientRect().width,
                     canvas: document.querySelector('canvas.map').getBoundingClientRect().width };
      var btn = null, bs = document.querySelectorAll('.topbar button');
      for (var i=0;i<bs.length;i++){ if (bs[i].textContent.indexOf('专注')>=0){ btn = bs[i]; break; } }
      if (!btn) return { ok:false, reason:'顶栏无专注按钮' };
      btn.click();
      return { ok:true, before: before };
    })()`);
    ok(layoutUi.ok, '顶栏应提供专注模式开关：' + (layoutUi.reason || ''));
    await sleep(400);                       // 等待面板收起动画完成
    const focusAfter = await evaluate(`(function(){
      return { left: document.querySelector('.panel.left').getBoundingClientRect().width,
               canvas: document.querySelector('canvas.map').getBoundingClientRect().width };
    })()`);
    ok(focusAfter.left < layoutUi.before.left - 100, '专注模式应收起左栏：' + layoutUi.before.left + ' → ' + focusAfter.left);
    ok(focusAfter.canvas > layoutUi.before.canvas + 100, '专注模式应放大地图：' + layoutUi.before.canvas + ' → ' + focusAfter.canvas);
    await evaluate(`(function(){ var bs=document.querySelectorAll('.topbar button'); for (var i=0;i<bs.length;i++){ if (bs[i].textContent.indexOf('退出专注')>=0){ bs[i].click(); return true; } } return false; })()`);
    await sleep(300);

    const newMaps = await evaluate(`(function(){
      var st = window.__GAME__;
      var out = [];
      ['S8','S9'].forEach(function(sid){
        st.newGame({scenario: sid, seed: 20261210, playerFaction:'CN', aiFaction:'JP', aiDifficulty:'standard'});
        var b = document.querySelector('.modal.deploy .modal-foot .primary');
        if (b) b.click();
        var g = st.game;
        out.push({ id: sid, name: g.scenario.name, vps: g.scenario.vps.length, cells: g.map.cells.size, obj: g.scenario.objective });
      });
      return out;
    })()`);
    eq(newMaps.length, 2, '应能载入两个新战场');
    ok(newMaps[0].vps === 5 && newMaps[1].vps === 5, '新战场应有 5 个控制点');
    ok(newMaps[0].obj === 'TIMED' && newMaps[1].obj === 'KILL', '新战场应带任务目标');
    await shot('19-新战场与专注模式');

    /* ---------------------------------------------------- 14. 战损情报（v1.25） */
    group("19. 战损情报（v1.25）");
    const casInit = await evaluate(`(function(){
      var box = document.querySelector('.left .cas-box');
      return { has: !!box, txt: box ? box.textContent : '' };
    })()`);
    ok(casInit.has, '左栏应有「战损通报」区块');
    ok(casInit.txt.indexOf('战损通报') >= 0, '区块标题应为「战损通报」');

    const casFeed = await evaluate(`(function(){
      var st = window.__GAME__;
      st.simulateCasualty({ type:'destroyed', side:'A', name:'数字化装甲大队', q:4, r:7, byName:'装甲排', cause:'direct' });
      st.simulateCasualty({ type:'destroyed', side:'B', name:'敌方装甲排', q:9, r:3, byName:'数字化装甲大队', cause:'air_sortie' });
      var box = document.querySelector('.left .cas-box');
      var rows = document.querySelectorAll('.left .cas-row');
      var feed = st.casualties();
      return { rows: rows.length, txt: box ? box.textContent : '',
               feed: feed.map(function(c){ return { kind:c.kind, name:c.name, by:c.bySide+c.byName, cause:c.cause }; }) };
    })()`);
    eq(casFeed.rows, 2, '战损通报应列出 2 条');
    ok(casFeed.txt.indexOf('我方损失') >= 0, '应标出「我方损失」');
    ok(casFeed.txt.indexOf('我方战果') >= 0, '应标出「我方战果」');
    ok(casFeed.txt.indexOf('数字化装甲大队') >= 0, '应写明单位名');
    ok(casFeed.txt.indexOf('(4,7)') >= 0, '应写明损失位置');
    ok(casFeed.txt.indexOf('敌方装甲排') >= 0, '应写明击杀方');
    ok(casFeed.txt.indexOf('空袭') >= 0, '应写明死因');
    eq(casFeed.feed.length, 2, '战损情报钩子应返回 2 条');
    eq(casFeed.feed[0].kind, 'kill', '最新一条应排在最前');
    eq(casFeed.feed[1].kind, 'loss', '我方损失应归类为 loss');
    eq(casFeed.feed[0].cause, '空袭', '死因应被记录');
    eq(casFeed.feed[1].by, '敌方装甲排', '击杀方应带阵营标注（敌方 + 单位名）');
    const casVis = await evaluate(`(function(){
      var box = document.querySelector('.left .cas-box');
      var panel = document.querySelector('.panel.left');
      if (!box || !panel) return { ok:false };
      var b = box.getBoundingClientRect(), p = panel.getBoundingClientRect();
      return { ok:true, rows: box.querySelectorAll('.cas-row').length,
               boxBottom: Math.round(b.bottom), panelBottom: Math.round(p.bottom),
               boxTop: Math.round(b.top), panelTop: Math.round(p.top) };
    })()`);
    ok(casVis.ok, '应能读取战损通报区块的位置');
    eq(casVis.rows, 2, '战损通报应显示 2 条');
    ok(casVis.boxBottom <= casVis.panelBottom + 4, '战损通报应吸底显示、不溢出左栏：' + casVis.boxBottom + ' / ' + casVis.panelBottom);
    ok(casVis.boxTop >= casVis.panelTop, '战损通报应落在左栏可视范围内：' + casVis.boxTop + ' / ' + casVis.panelTop);
    await shot('20-战损通报');
    const casClip = await evaluate(`(function(){
      var b = document.querySelector('.left .cas-box');
      if (!b) return null;
      var r = b.getBoundingClientRect();
      return { x: Math.max(0, r.left-4), y: Math.max(0, r.top-4), width: Math.round(r.width)+8, height: Math.round(r.height)+8 };
    })()`);
    if (casClip) await shot('20-战损通报-局部', casClip);

    /* ---------------------------------------------------- 15. 电子战模式 · 指挥链（v1.27） */
    group("20. 电子战模式 · 指挥链（v1.27）");
    const ewUi = await evaluate(`(function(){
      var st = window.__GAME__, GC = window.GameCore;
      // 玩家用波斯猫（无电子战载体）→ 己方单位无反制手段，便于验证重度压制
      st.newGame({scenario:'S1', seed:20261212, playerFaction:'IR', aiFaction:'RF', aiDifficulty:'standard'});
      var b = document.querySelector('.modal.deploy .modal-foot .primary'); if (b) b.click();
      var g = st.game;
      var own = null;
      for (var i=0;i<g.units.length;i++){
        var u = g.units[i];
        if (u.side==='A' && u.role!=='airbase' && u.form!=='C'){ own = u; break; }
      }
      if (!own) return { ok:false, reason:'找不到己方单位' };
      // 敌方电子对抗连（俄 70）贴到己方单位旁 → 制造重度压制
      var carrier = GC.spawnUnit(g, 'U49', 'B', own.q + 1, own.r);
      GC.startBattle(g);
      st.selectUnit(own.id);
      var rightTxt = document.querySelector('.right').textContent;
      var leftTxt = document.querySelector('.left').textContent;
      var ew = GC.ewStatus(g, own);
      return { ok:true,
               ratio: ew.ratio, tier: ew.tier, suppress: ew.suppress, counter: ew.counter,
               rightTxt: rightTxt, leftTxt: leftTxt,
               zones: GC.ewZones(g).length,
               chainUp: GC.commandChainState(g,'A').up,
               carrierName: carrier.name };
    })()`);
    ok(ewUi.ok, '应能构造电子压制场景：' + (ewUi.reason || ''));
    eq(ewUi.tier, 'heavy', '无反制手段时应为重度压制');
    eq(ewUi.ratio, 1, '无反制时影响比例应为 100%');
    eq(ewUi.suppress, 70, '应受到俄方电子战 70 压制');
    eq(ewUi.counter, 0, '波斯猫无电子战载体 → 无反制');
    ok(ewUi.rightTxt.indexOf('电子战') >= 0, '右栏应显示电子战状态行');
    ok(ewUi.rightTxt.indexOf('重度压制') >= 0, '右栏应显示压制分级');
    ok(ewUi.rightTxt.indexOf('指挥链') >= 0, '右栏应显示指挥链状态行');
    ok(ewUi.leftTxt.indexOf('电子重度压制') >= 0, '左栏应标记受压制单位');
    ok(ewUi.zones >= 1, '应存在电子战覆盖区');
    eq(ewUi.chainUp, true, '指挥链本身仍畅通（压制只影响被压制单位）');

    // 空中基地：中美应有电子战飞机编队、油储 200
    const ewAir = await evaluate(`(function(){
      var st = window.__GAME__, GC = window.GameCore;
      st.newGame({scenario:'S1', seed:20261213, playerFaction:'CN', aiFaction:'RF', aiDifficulty:'standard'});
      var b = document.querySelector('.modal.deploy .modal-foot .primary'); if (b) b.click();
      var g = st.game;
      var base = GC.aliveUnits(g,'A').filter(function(u){ return u.role==='airbase'; })[0];
      if (!base) return { ok:false, reason:'无空中基地' };
      st.selectUnit(base.id);
      var fs = GC.formationsOf(g, 'A', base.id);
      var rightTxt = document.querySelector('.right').textContent;
      return { ok:true, n: fs.length, plane: fs.some(function(f){ return f.ewPlane; }),
               names: fs.map(function(f){ return GC.UNITS[f.protoId].name; }),
               txt: rightTxt, fuelCap: base.airBase.fuelCap };
    })()`);
    ok(ewAir.ok, '应能读取空中基地编队：' + (ewAir.reason || ''));
    eq(ewAir.n, 5, '中美基地应有 5 支编队（含预警机）');
    ok(ewAir.plane, '中美基地应有电子战飞机编队');
    ok(ewAir.names.indexOf('电子战飞机') >= 0, '编队清单应含电子战飞机');
    ok(ewAir.names.indexOf('预警机') >= 0, '编队清单应含预警机');
    ok(ewAir.txt.indexOf('电子战飞机') >= 0, '右栏编队列表应标注电子战飞机');
    ok(ewAir.txt.indexOf('预警机') >= 0, '右栏编队列表应标注预警机');
    ok(ewAir.txt.indexOf('探测') >= 0, '右栏应显示预警机探测半径');
    eq(ewAir.fuelCap, 200, '中美机场油量储备应为 200');

    // v1.33：O06 电子压制改为自动托管（指令坞不再出现手动按钮），满足条件时自动生成带目标格的指令
    const ewTarget = await evaluate(`(function(){
      var st = window.__GAME__, GC = window.GameCore;
      st.newGame({scenario:'S1', seed:20261214, playerFaction:'CN', aiFaction:'RF', aiDifficulty:'standard'});
      var b = document.querySelector('.modal.deploy .modal-foot .primary'); if (b) b.click();
      var g = st.game;
      var camp = GC.aliveUnits(g,'A').filter(function(u){ return u.uid==='U48'; })[0];
      if (!camp) return { ok:false, reason:'无电子对抗营' };
      GC.startBattle(g);
      // 在电子对抗营视野内放置 2 个已知敌群，触发自动电子压制
      var spots = GC.hneighbors(camp).filter(function(h){
        return g.map.cells.has(h.q + ',' + h.r) && !GC.unitAt(g, h.q, h.r);
      }).slice(0, 2);
      if (spots.length < 2) return { ok:false, reason:'附近无空位' };
      spots.forEach(function(h){ var e = GC.spawnUnit(g, 'U01', 'B', h.q, h.r); GC.setIntel(g, 'A', e.id, 2); });
      st.selectUnit(camp.id);
      var names = [];
      document.querySelectorAll('.order-dock .obtn .oname').forEach(function(n){ names.push(n.textContent.trim()); });
      var rightTxt = document.querySelector('.right').textContent;
      var auto = GC.autoFallbackOrders(g, 'A');
      var ewo = auto.filter(function(o){ return o.unitId===camp.id && o.order==='O06'; })[0] || null;
      var duty = GC.autoDutyLabel(g, camp);
      return { ok:true, names:names, rightTxt:rightTxt, order:ewo, duty:duty };
    })()`);
    ok(ewTarget.ok, '应能检查电子对抗营的自动托管：' + (ewTarget.reason || ''));
    ok(ewTarget.names.join('|').indexOf('指挥控制') < 0 && ewTarget.names.join('|').indexOf('电子压制') < 0, '指令坞不应再出现手动电子压制：' + ewTarget.names.join('|'));
    ok(ewTarget.rightTxt.indexOf('自动托管') >= 0 && ewTarget.duty.indexOf('电子压制') >= 0, '右栏应显示自动电子压制说明');
    ok(!!ewTarget.order, '满足条件时自动兜底应生成 O06 指令');
    eq(ewTarget.order && ewTarget.order.sub, 'EW', '自动电子压制应使用区域压制（EW）');
    ok(ewTarget.order && ewTarget.order.targetHex, '自动电子压制应带目标格');
    ok(ewTarget.order && ewTarget.order.targetHex && ewTarget.order.targetHex.q !== undefined, '目标格应含坐标');

    // v1.29：预警机编队（探测 / 抗干扰 / 指挥接管 / 护航反制）
    const awacsUi = await evaluate(`(function(){
      var st = window.__GAME__, GC = window.GameCore;
      st.newGame({scenario:'S1', seed:20261215, playerFaction:'CN', aiFaction:'RF', aiDifficulty:'standard'});
      var b = document.querySelector('.modal.deploy .modal-foot .primary'); if (b) b.click();
      var g = st.game;
      var base = GC.aliveUnits(g,'A').filter(function(u){ return u.role==='airbase'; })[0];
      var f = GC.formationsOf(g,'A',base.id).filter(function(x){ return x.awacs; })[0];
      if (!f) return { ok:false, reason:'无预警机编队' };
      // 探测：预警机覆盖范围内的敌方单位应被自动侦察
      var foe = GC.aliveUnits(g,'B')[0];
      var src = GC.awacsSources(g,'A');
      var src0 = src[0];
      // 抗干扰：覆盖区内单位受压制影响折减
      var jam = GC.awacsJamAt(g,'A', foe ? {q:foe.q,r:foe.r} : src0);
      st.selectUnit(base.id);
      var txt = document.querySelector('.right').textContent;
      // 点预警机编队的「空袭」→ 出击确认条应出现「护航反制」任务
      var hudTxt = '';
      var rows = document.querySelectorAll('.right .unit-row');
      for (var i=0;i<rows.length;i++){
        if (rows[i].textContent.indexOf('预警机')>=0){
          var btn = rows[i].querySelector('button');
          if (btn){
            btn.click();
            // 空袭需先选目标区，再出现出击确认条
            st.clickHex(base.q + 3, base.r + 2);
            hudTxt = document.querySelector('.maphud').textContent;
          }
          break;
        }
      }
      return { ok:true, name: f.aew.name, detect: f.aew.detect, area: f.aew.area,
               endurance: f.aew.endurance, jam: jam, escort: f.aew.escort, sead: f.aew.sead,
               crews: f.awacsCrews, crew: f.awacsCrew, turnsLeft: f.awacsTurnsLeft,
               sources: src.length, txt: txt, hudTxt: hudTxt,
               foeIntel: foe ? GC.intelOf(g,'A',foe.id) : -1,
               foeDist: foe ? GC.hdist(src0, foe) : -1 };
    })()`);
    ok(awacsUi.ok, '应能读取预警机编队：' + (awacsUi.reason || ''));
    ok(awacsUi.sources >= 1, '预警机应提供探测源');
    eq(awacsUi.area, 'global', '中美预警机应为全域活动');
    eq(awacsUi.detect, 32, '中美预警机探测半径应为 32 hex');
    eq(awacsUi.endurance, 6, '中美预警机制空时间应为 6 回合');
    eq(awacsUi.crews, 2, '中美预警机应为双机组轮换');
    eq(awacsUi.turnsLeft, 6, '中美预警机初始滞空应为 6 回合');
    eq(awacsUi.escort, 'stealth', '中美预警机应自带隐身护航机');
    eq(awacsUi.sead, 'full', '中美预警机应能完全反制敌方防空');
    ok(awacsUi.txt.indexOf('预警机') >= 0, '右栏应列出预警机编队');
    ok(awacsUi.txt.indexOf('探测') >= 0, '右栏应显示预警机探测范围');
    ok(awacsUi.txt.indexOf('机组轮换') >= 0, '右栏应显示预警机机组轮换');
    ok(awacsUi.hudTxt.indexOf('护航反制') >= 0, '预警机应提供护航反制任务（出击确认条）');
    ok(awacsUi.hudTxt.indexOf('滞空') >= 0, '出击确认条应显示预警机滞空时间');
    ok(awacsUi.hudTxt.indexOf('机组轮换') >= 0, '出击确认条应显示预警机机组轮换');
    ok(awacsUi.hudTxt.indexOf('隐身护航机') >= 0, '出击确认条应显示预警机护航机型');

    /* ---------------------------------------------------- 21. 集群修复与操作简化（v1.33） */
    group("21. 集群修复与操作简化（v1.33）");

    // 21.1 集群组建模式 → 组建集群 → 集群面板
    const grpSetup = await evaluate(`(function(){
      var st = window.__GAME__, GC = window.GameCore;
      st.newGame({scenario:'S1', seed:20261220, playerFaction:'CN', aiFaction:'RF', aiDifficulty:'standard'});
      var b = document.querySelector('.modal.deploy .modal-foot .primary'); if (b) b.click();
      var g = st.game;
      GC.startBattle(g);
      var spot = null;
      for (var rr=5; rr<g.scenario.spec.height-5 && !spot; rr++){
        for (var qq=5; qq<g.scenario.spec.width-12; qq++){
          if (!g.map.cells.has(qq+','+rr)) continue;
          if (GC.unitAt(g,qq,rr) || GC.unitAt(g,qq+1,rr) || GC.unitAt(g,qq,rr+1)) continue;
          spot = {q:qq, r:rr}; break;
        }
      }
      if (!spot) return { ok:false, reason:'找不到空位' };
      var a = GC.spawnUnit(g, 'U05', 'A', spot.q, spot.r);
      var b2 = GC.spawnUnit(g, 'U01', 'A', spot.q, spot.r);
      var foe = GC.spawnUnit(g, 'U01', 'B', spot.q + 2, spot.r);
      GC.setIntel(g, 'A', foe.id, 3);
      st.selectUnit(a.id);
      return { ok:true, a:a.id, b:b2.id, foe:foe.id, spot:spot };
    })()`);
    ok(grpSetup.ok, '应能构造集群测试场景：' + (grpSetup.reason || ''));
    await sleep(100);
    const groupModeCheck = await evaluate(`(function(){
      var st = window.__GAME__;
      var gbtn = document.querySelector('.left .left-head .group-btn');
      if (!gbtn) return { ok:false, reason:'无组建集群按钮' };
      var btnLabel = gbtn.textContent.trim();
      gbtn.click();
      var mode1 = st.state.groupMode;
      var bar = document.querySelector('.left .cluster-bar');
      var barTxt = bar ? bar.textContent : '';
      var rowA = document.querySelector('.left .unit-row[data-uid="${grpSetup.a}"]');
      var rowB = document.querySelector('.left .unit-row[data-uid="${grpSetup.b}"]');
      if (!rowA || !rowB) return { ok:false, reason:'找不到单位行', rowA:!!rowA, rowB:!!rowB };
      rowA.click(); rowB.click();
      var msel = st.state.multiSel.slice();
      var btn = null, bs = document.querySelectorAll('.left .cluster-bar button');
      for (var i=0;i<bs.length;i++){ if (bs[i].textContent.indexOf('组建')>=0){ btn = bs[i]; break; } }
      if (!btn) return { ok:false, reason:'无组建集群按钮' };
      btn.click();
      var g2 = st.game;
      var cls = g2.clusters || [];
      var cl = cls[cls.length - 1];
      var rightTxt = document.querySelector('.right').textContent;
      var grouped = document.querySelectorAll('.left .unit-row.grouped').length;
      var flags = document.querySelectorAll('.left .cl-flag').length;
      var cRow = document.querySelector('.left .unit-row.cluster');
      return { ok:true, btnLabel:btnLabel, mode1:mode1, bar:!!bar, barTxt:barTxt, msel:msel,
               clusters: cls.length, size: cl ? cl.unitIds.length : 0, sel: st.state.selected, cid: cl ? cl.id : null,
               rightTxt: rightTxt, grouped: grouped, flags: flags, cRow: !!cRow,
               modeAfter: st.state.groupMode, multiAfter: st.state.multiSel.length };
    })()`);
    ok(groupModeCheck.ok, '集群组建模式与流程应可用：' + (groupModeCheck.reason || ''));
    eq(groupModeCheck.btnLabel, '组建集群', '左栏按钮应称「组建集群」');
    eq(groupModeCheck.mode1, true, '点击「组建集群」应进入组建模式');
    ok(groupModeCheck.bar && groupModeCheck.barTxt.indexOf('组建集群') >= 0, '组建模式应显示提示栏');
    ok(groupModeCheck.barTxt.indexOf('编组') < 0, '提示栏不应再用「编组」');
    eq(groupModeCheck.msel.length, 2, '组建模式下点击单位行即可多选（无需按住 Ctrl）');
    eq(groupModeCheck.clusters, 1, '应生成 1 个集群');
    eq(groupModeCheck.size, 2, '集群应有 2 个成员');
    eq(groupModeCheck.modeAfter, false, '组建后应退出组建模式');
    eq(groupModeCheck.multiAfter, 0, '组建后多选集合应清空');
    ok(groupModeCheck.rightTxt.indexOf('作战集群') >= 0, '右栏应自动打开集群面板');
    ok(groupModeCheck.rightTxt.indexOf('联合作战编队') < 0, '右栏不应再出现「联合作战编队」');
    ok(groupModeCheck.rightTxt.indexOf('已集结') >= 0, '同格集群应显示已集结');
    ok(groupModeCheck.rightTxt.indexOf('集群防御') >= 0, '集群面板应提供一键集群防御');
    eq(groupModeCheck.grouped, 2, '左栏应标记集群成员归属');
    eq(groupModeCheck.flags, 2, '左栏成员行应显示「集」徽标');
    ok(groupModeCheck.cRow, '左栏应列出作战集群');
    await shot('21-集群组建与集群面板');

    // 21.2 集群防御：半径快捷一键下达（整队 1 CP，结算生效）
    const clusterDefUi = await evaluate(`(function(){
      var st = window.__GAME__, GC = window.GameCore;
      var g = st.game;
      var cid = st.state.selected;
      var cl = GC.clusterById(g, cid);
      if (!cl) return { ok:false, reason:'未选中集群：' + cid };
      var cp0 = GC.cpPool(g,'A') - GC.cpSpent(g,'A');
      var chips = document.querySelectorAll('.right .cl-def-radii .radius-chip');
      if (!chips.length) return { ok:false, reason:'无集群防御半径芯片' };
      chips[0].click();
      var m1 = GC.unitById(g, cl.unitIds[0]), m2 = GC.unitById(g, cl.unitIds[1]);
      var o1 = m1.orders && m1.orders[0], o2 = m2.orders && m2.orders[0];
      var offN = document.querySelectorAll('.right .order-dock .obtn.off').length;
      var txtAfter = document.querySelector('.right').textContent;
      var hud = !!document.querySelector('.maphud .hud-box');
      var res = { ok:true, cid:cid, cp0:cp0, spent:GC.cpSpent(g,'A'),
        ord1:o1?o1.order:null, r1:o1?o1.radius:null, ord2:o2?o2.order:null, r2:o2?o2.radius:null,
        sameCluster: !!(o1 && o2 && o1.clusterId===cid && o2.clusterId===cid),
        stance1:m1.stance, radius1:m1.defendRadius, offN:offN, txtAfter:txtAfter, hud:hud };
      st.endTurn(); st.skipFx();
      var cont = document.querySelector('.modal.resolve .modal-foot .primary'); if (cont) cont.click();
      res.afterStance1 = m1.stance; res.afterRadius1 = m1.defendRadius; res.afterAlive1 = m1.alive;
      res.afterStance2 = m2.stance; res.afterRadius2 = m2.defendRadius;
      return res;
    })()`);
    ok(clusterDefUi.ok, '应能在集群面板下达防御：' + (clusterDefUi.reason || ''));
    eq(clusterDefUi.cp0, 3, '开局应剩 3 CP');
    eq(clusterDefUi.spent, 1, '整队集群防御只消耗 1 CP');
    eq(clusterDefUi.ord1, 'O15', '成员 1 应写入防御指令');
    eq(clusterDefUi.ord2, 'O15', '成员 2 应写入防御指令');
    eq(clusterDefUi.r1, 1, '点击 1 hex 芯片后成员 1 半径应为 1');
    eq(clusterDefUi.r2, 1, '点击 1 hex 芯片后成员 2 半径应为 1');
    eq(clusterDefUi.sameCluster, true, '两名成员应带同一 clusterId');
    eq(clusterDefUi.stance1, 'still', '下令阶段不应立即改姿态');
    eq(clusterDefUi.hud, false, '一键集群防御不应弹出确认条');
    ok(clusterDefUi.txtAfter.indexOf('本回合已下达集群指令') >= 0, '面板应提示本回合已执行集群指令');
    ok(clusterDefUi.offN >= 2, '已行动后集群指令按钮应禁用并标出原因');
    eq(clusterDefUi.afterStance1, 'defend', '结算后成员 1 应进入防御姿态');
    eq(clusterDefUi.afterRadius1, 1, '结算后成员 1 防御半径应为 1');
    eq(clusterDefUi.afterStance2, 'defend', '结算后成员 2 应进入防御姿态');
    eq(clusterDefUi.afterRadius2, 1, '结算后成员 2 防御半径应为 1');

    // 21.3 集群打击：地图点击 → 延迟结算 → 只结算一次
    const clAtk = await evaluate(`(function(){
      var st = window.__GAME__, GC = window.GameCore;
      st.newGame({scenario:'S1', seed:20261221, playerFaction:'CN', aiFaction:'RF', aiDifficulty:'standard'});
      var b = document.querySelector('.modal.deploy .modal-foot .primary'); if (b) b.click();
      var g = st.game;
      GC.startBattle(g);
      var spot = null;
      for (var rr=5; rr<g.scenario.spec.height-5 && !spot; rr++){
        for (var qq=5; qq<g.scenario.spec.width-12; qq++){
          if (!g.map.cells.has(qq+','+rr)) continue;
          if (GC.unitAt(g,qq,rr) || GC.unitAt(g,qq+1,rr) || GC.unitAt(g,qq+2,rr)) continue;
          spot = {q:qq, r:rr}; break;
        }
      }
      if (!spot) return { ok:false, reason:'找不到空位' };
      var a = GC.spawnUnit(g, 'U05', 'A', spot.q, spot.r);
      var b2 = GC.spawnUnit(g, 'U01', 'A', spot.q, spot.r);
      var foe = GC.spawnUnit(g, 'U01', 'B', spot.q + 2, spot.r);
      GC.setIntel(g, 'A', foe.id, 3);
      st.selectUnit(a.id);
      document.querySelector('.left .left-head .group-btn').click();
      document.querySelector('.left .unit-row[data-uid="' + a.id + '"]').click();
      document.querySelector('.left .unit-row[data-uid="' + b2.id + '"]').click();
      var bs = document.querySelectorAll('.left .cluster-bar button');
      for (var i=0;i<bs.length;i++){ if (bs[i].textContent.indexOf('组建')>=0){ bs[i].click(); break; } }
      var cl = (g.clusters || [])[0];
      if (!cl) return { ok:false, reason:'集群未创建' };
      var atkBtn = null, all = document.querySelectorAll('.right .order-dock .obtn');
      for (var j=0;j<all.length;j++){ if (all[j].textContent.indexOf('集群打击')>=0){ atkBtn = all[j]; break; } }
      if (!atkBtn) return { ok:false, reason:'无集群打击按钮' };
      atkBtn.click();
      var pending0 = st.state.pending;
      st.clickHex(foe.q, foe.r);
      var oA = a.orders && a.orders[0], oB = b2.orders && b2.orders[0];
      // v1.40：补给基地每回合自动投送会回补弹药，干扰「开火扣弹」断言 → 本回合关停本方基地效率
      GC.aliveUnits(g, 'A').forEach(function(x){ if (x.role === 'logistics') x.tier = 0; });
      var before = { dmg: foe.dmgAcc, alive: foe.alive, ammoA: a.ammo, ammoB: b2.ammo };
      var offN = document.querySelectorAll('.right .order-dock .obtn.off').length;
      var logTxt = (st.state.logAll || []).slice(-4).join('｜');
      var pendingAfter = st.state.pending;
      st.endTurn(); st.skipFx();
      var cont = document.querySelector('.modal.resolve .modal-foot .primary'); if (cont) cont.click();
      var evs = st.state.events || [];
      var ca = evs.filter(function(e){ return e.type === 'cluster_attack'; });
      return { ok:true, pending0:pending0, pendingAfter:pendingAfter,
        ordA:oA?oA.order:null, ordB:oB?oB.order:null, atkFlag:!!(oA && oA.clusterAttack) && !!(oB && oB.clusterAttack),
        sameCluster: !!(oA && oB && oA.clusterId === cl.id && oB.clusterId === cl.id),
        dmgBefore:before.dmg, ammoA:before.ammoA, ammoB:before.ammoB, offN:offN, logTxt:logTxt,
        caCount: ca.length, hit: ca[0] ? !!ca[0].hit : false, dmgAfter: foe.dmgAcc, foeAlive: foe.alive,
        aAmmoAfter: a.ammo, bAmmoAfter: b2.ammo, logAll: (st.state.logAll || []).join('｜') };
    })()`);
    ok(clAtk.ok, '应能通过面板与地图下达集群打击：' + (clAtk.reason || ''));
    eq(clAtk.pending0, 'CLFIRE', '点击集群打击应进入选目标状态');
    eq(clAtk.ordA, 'O03', '成员 A 应写入火力指令');
    eq(clAtk.ordB, 'O03', '成员 B 应写入火力指令');
    eq(clAtk.atkFlag, true, '成员指令应带 clusterAttack 标记');
    eq(clAtk.sameCluster, true, '成员指令应带同一 clusterId');
    eq(clAtk.dmgBefore, 0, '下令阶段不应立即造成伤害');
    eq(clAtk.pendingAfter, null, '下达后应退出选目标状态');
    ok(clAtk.logTxt.indexOf('回合结算时执行') >= 0, '日志应说明集群打击在回合结算时执行');
    ok(clAtk.offN >= 2, '已行动后集群指令按钮应禁用');
    eq(clAtk.caCount, 1, '回合结算应只产生 1 条 cluster_attack 事件');
    ok(clAtk.aAmmoAfter < clAtk.ammoA && clAtk.bAmmoAfter < clAtk.ammoB, '两名成员应各扣一次弹药');
    ok(clAtk.dmgAfter > 0 || !clAtk.foeAlive, '结算应造成伤害或被击毁');
    eq(consoleErrors.length, 0, '集群打击流程不应产生页面异常，实际 ' + consoleErrors.length + (consoleErrors.length ? '：' + consoleErrors.slice(0, 2).join(' | ') : ''));

    // 21.4 加入 / 移出 / 解散 + 实时位置同步
    const clManage = await evaluate(`(function(){
      var st = window.__GAME__, GC = window.GameCore;
      st.newGame({scenario:'S1', seed:20261222, playerFaction:'CN', aiFaction:'RF', aiDifficulty:'standard'});
      var b = document.querySelector('.modal.deploy .modal-foot .primary'); if (b) b.click();
      var g = st.game;
      GC.startBattle(g);
      var spot = null;
      for (var rr=5; rr<g.scenario.spec.height-5 && !spot; rr++){
        for (var qq=5; qq<g.scenario.spec.width-12; qq++){
          if (!g.map.cells.has(qq+','+rr)) continue;
          if (GC.unitAt(g,qq,rr) || GC.unitAt(g,qq+1,rr) || GC.unitAt(g,qq,rr+1)) continue;
          spot = {q:qq, r:rr}; break;
        }
      }
      if (!spot) return { ok:false, reason:'找不到空位' };
      var a = GC.spawnUnit(g, 'U05', 'A', spot.q, spot.r);
      var b2 = GC.spawnUnit(g, 'U01', 'A', spot.q, spot.r);
      var c3 = GC.spawnUnit(g, 'U01', 'A', spot.q, spot.r + 1);
      st.selectUnit(a.id);
      document.querySelector('.left .left-head .group-btn').click();
      document.querySelector('.left .unit-row[data-uid="' + a.id + '"]').click();
      document.querySelector('.left .unit-row[data-uid="' + b2.id + '"]').click();
      var bs = document.querySelectorAll('.left .cluster-bar button');
      for (var i=0;i<bs.length;i++){ if (bs[i].textContent.indexOf('组建')>=0){ bs[i].click(); break; } }
      var cl = (g.clusters || [])[0];
      if (!cl) return { ok:false, reason:'集群未创建' };
      var txt0 = document.querySelector('.right').textContent;
      // 选中第三个单位 → 加入已有集群
      var rowC = document.querySelector('.left .unit-row[data-uid="' + c3.id + '"]');
      rowC.click();
      var rightC = document.querySelector('.right').textContent;
      var joinBtn = null, rb = document.querySelectorAll('.right .cluster-manage button');
      for (var j=0;j<rb.length;j++){ if (rb[j].textContent.indexOf('加入')>=0){ joinBtn = rb[j]; break; } }
      if (!joinBtn) return { ok:false, reason:'无加入集群按钮', right: rightC };
      joinBtn.click();
      var sizeAfterJoin = GC.clusterStats(g, cl).size;
      var rightAfterJoin = document.querySelector('.right').textContent;
      var grouped = document.querySelectorAll('.left .unit-row.grouped').length;
      var memberRows = document.querySelectorAll('.right .cl-member').length;
      // 实时位置：把 c3 移到 a 所在格后，集群应变为已集结
      c3.q = a.q; c3.r = a.r;
      st.selectUnit(cl.id);
      var rightGathered = document.querySelector('.right').textContent;
      // 移出 c3（列表最后一行的按钮）
      var rows = document.querySelectorAll('.right .cl-member');
      var lastRow = rows[rows.length - 1];
      var rmBtn = lastRow ? lastRow.querySelector('button') : null;
      if (!rmBtn) return { ok:false, reason:'无移出按钮' };
      rmBtn.click();
      var sizeAfterLeave = GC.clusterStats(g, cl).size;
      var selAfterLeave = st.state.selected;
      var clusterRows = document.querySelectorAll('.left .unit-row.cluster').length;
      // 重新选中集群并解散
      document.querySelector('.left .unit-row.cluster').click();
      var disBtn = null, db = document.querySelectorAll('.right .cluster-manage button');
      for (var k=0;k<db.length;k++){ if (db[k].textContent.indexOf('解散集群')>=0){ disBtn = db[k]; break; } }
      if (!disBtn) return { ok:false, reason:'无解散集群按钮' };
      disBtn.click();
      var clustersAfterDisband = (g.clusters || []).length;
      var selAfterDisband = st.state.selected;
      // 21.5 单位防御半径快捷（1 hex）+ 自动侦察提示
      var rowA = document.querySelector('.left .unit-row[data-uid="' + a.id + '"]');
      rowA.click();
      var chips = document.querySelectorAll('.right .cl-def-radii .radius-chip');
      if (!chips.length) return { ok:false, reason:'无单位防御半径芯片' };
      chips[0].click();
      var ordA = a.orders && a.orders[0];
      var recon = GC.aliveUnits(g, 'A').filter(function(u){ return GC.isAutoReconUnit(u); })[0];
      var reconTxt = '';
      if (recon){ st.selectUnit(recon.id); reconTxt = document.querySelector('.right').textContent; }
      return { ok:true, cid: cl.id, cId: c3.id, txt0: txt0, sizeAfterJoin: sizeAfterJoin, rightAfterJoin: rightAfterJoin,
        grouped: grouped, memberRows: memberRows, rightGathered: rightGathered,
        sizeAfterLeave: sizeAfterLeave, selAfterLeave: selAfterLeave, clusterRows: clusterRows,
        clustersAfterDisband: clustersAfterDisband, selAfterDisband: selAfterDisband,
        unitOrd: ordA ? ordA.order : null, unitRadius: ordA ? ordA.radius : null,
        cpSpent: GC.cpSpent(g,'A'), reconName: recon ? recon.name : null, reconTxt: reconTxt };
    })()`);
    ok(clManage.ok, '应能加入 / 移出 / 解散集群：' + (clManage.reason || ''));
    ok(clManage.txt0.indexOf('已集结') >= 0, '同格集群应显示已集结');
    eq(clManage.sizeAfterJoin, 3, '点击「加入」后集群应有 3 个成员');
    ok(clManage.rightAfterJoin.indexOf('分散 2 处') >= 0, '加入不同格成员后应实时显示分散 2 处');
    eq(clManage.grouped, 3, '左栏应更新 3 名成员归属标记');
    eq(clManage.memberRows, 3, '集群面板应列出 3 名成员');
    ok(clManage.rightGathered.indexOf('已集结') >= 0, '成员移到同格后集群面板应实时显示已集结');
    eq(clManage.sizeAfterLeave, 2, '点击「移出」后集群应剩 2 人');
    eq(clManage.selAfterLeave, clManage.cId, '移出成员后应自动选中该成员');
    ok(clManage.clusterRows >= 1, '移出后集群仍应保留');
    eq(clManage.clustersAfterDisband, 0, '点击「解散集群」后集群应消失');
    eq(clManage.selAfterDisband, null, '解散后应清空选中');
    eq(clManage.unitOrd, 'O15', '点击半径快捷应直接下达防御');
    eq(clManage.unitRadius, 1, '点击 1 hex 半径快捷应记录半径 1');
    ok(clManage.reconName, '阵营应编有侦察单位');
    ok(clManage.reconTxt.indexOf('自动托管') >= 0 && clManage.reconTxt.indexOf('自动侦察') >= 0, '侦察单位面板应显示自动侦察托管说明');
    await shot('22-集群成员与自动托管');
    eq(consoleErrors.length, 0, '操作简化流程不应产生页面异常，实际 ' + consoleErrors.length + (consoleErrors.length ? '：' + consoleErrors.slice(0, 2).join(' | ') : ''));

    /* ---------------------------------------------------- 22. 战略火箭军支援（v1.35） */
    group("22. 战略火箭军支援（v1.35）");

    const rocketUi = await evaluate(`(function(){
      var st = window.__GAME__, GC = window.GameCore;
      st.newGame({scenario:'S1', seed:20261225, playerFaction:'CN', aiFaction:'RF', aiDifficulty:'standard'});
      var b = document.querySelector('.modal.deploy .modal-foot .primary'); if (b) b.click();
      var g = st.game;
      GC.startBattle(g);
      var box = document.querySelector('.left .rocket-box');
      var boxTxt = box ? box.textContent : '';
      var rows = document.querySelectorAll('.left .unit-row[data-uid]');
      var hqRow = null;
      for (var i=0;i<rows.length;i++){
        var u = GC.unitById(g, Number(rows[i].getAttribute('data-uid')));
        if (u && u.uid === 'U14') { hqRow = rows[i]; break; }
      }
      if (!hqRow) return { ok:false, reason:'无指挥所行' };
      hqRow.click();
      var dockNames = Array.prototype.map.call(document.querySelectorAll('.right .order-dock .obtn .oname'), function(n){ return n.textContent.trim(); });
      var foe = GC.aliveUnits(g, 'B').filter(function(x){ return !x.proto.air && x.role !== 'airbase'; }).sort(function(x,y){ return y.def - x.def; })[0];
      GC.setIntel(g, 'A', foe.id, 3);
      var btns = document.querySelectorAll('.order-dock .obtn');
      var hit = false;
      for (var j=0;j<btns.length;j++){ if (btns[j].textContent.indexOf('火箭军支援')>=0){ btns[j].click(); hit = true; break; } }
      var pend0 = st.state.pending;
      var aimTxt = document.querySelector('.right').textContent;
      st.clickHex(foe.q, foe.r);
      var hud = document.querySelector('.hud-box.rocket-confirm');
      var hudTxt = hud ? hud.textContent : '';
      var okBtn = hud ? hud.querySelector('.primary') : null;
      return { ok:true, boxTxt: boxTxt, dockNames: dockNames.join('|'), clicked: hit, pend0: pend0,
               aimTxt: aimTxt, hudTxt: hudTxt, hudCls: hud ? hud.className : '', okEnabled: !!(okBtn && !okBtn.disabled),
               foeName: foe.name };
    })()`);
    ok(rocketUi.ok, '应能进入战略火箭军支援流程：' + (rocketUi.reason || ''));
    ok(rocketUi.boxTxt.indexOf('战略火箭军支援') >= 0, '左栏应有战略火箭军支援面板，实际 ' + rocketUi.boxTxt.slice(0, 60));
    ok(rocketUi.boxTxt.indexOf('余量 3/3') >= 0, '左栏面板应显示余量 3/3，实际 ' + rocketUi.boxTxt.slice(0, 80));
    ok(rocketUi.boxTxt.indexOf('就绪') >= 0, '左栏面板开局应显示就绪');
    ok(rocketUi.dockNames.indexOf('火箭军支援 (2CP)') >= 0, '指挥所指令坞应含「火箭军支援 (2CP)」，实际 ' + rocketUi.dockNames);
    ok(rocketUi.clicked && rocketUi.pend0 === 'O16', '点击后应进入 O16 瞄准状态，实际 ' + rocketUi.pend0);
    ok(rocketUi.aimTxt.indexOf('选择已侦察的打击目标区') >= 0, '右栏应提示选择已侦察目标区');
    ok(rocketUi.hudCls.indexOf('rocket-confirm') >= 0, '应出现火箭军支援确认条');
    ok(rocketUi.hudTxt.indexOf('齐射 3 发') >= 0, '确认条应显示齐射 3 发，实际 ' + rocketUi.hudTxt.slice(0, 80));
    ok(rocketUi.hudTxt.indexOf('作用半径 2 hex') >= 0, '确认条应显示作用半径 2 hex');
    ok(rocketUi.hudTxt.indexOf('目标坐标已确认') >= 0, '确认条应显示精度链「目标坐标已确认」');
    ok(rocketUi.hudTxt.indexOf('消耗 2 CP') >= 0, '确认条应显示 2 CP 消耗');
    ok(rocketUi.hudTxt.indexOf('呼叫后指挥所位置暴露') >= 0, '确认条应提示指挥所暴露');
    ok(rocketUi.hudTxt.indexOf(rocketUi.foeName) >= 0, '确认条应列出区内已侦察目标');
    ok(rocketUi.okEnabled, '坐标已确认时应可下达齐射');
    await shot('23-火箭军支援瞄准');

    const rocketFire = await evaluate(`(function(){
      var st = window.__GAME__, GC = window.GameCore, g = st.game;
      var btn = document.querySelector('.hud-box.rocket-confirm .primary');
      if (!btn) return { ok:false, reason:'无下达按钮' };
      btn.click();
      var hq = GC.aliveUnits(g, 'A').filter(function(u){ return u.uid === 'U14'; })[0];
      var ord = hq.orders && hq.orders.length ? hq.orders[hq.orders.length - 1] : null;
      var box = document.querySelector('.left .rocket-box');
      return { ok:true, pending: st.state.pending, ord: ord ? ord.order : null, target: ord && ord.targetHex ? ord.targetHex.q + ',' + ord.targetHex.r : '',
               cpSpent: GC.cpSpent(g, 'A'), left: g.rocketSupport.A.left, readyTurn: g.rocketSupport.A.readyTurn,
               boxTxt: box ? box.textContent : '', log: st.state.log.slice(-2).join(' | '),
               hud: document.querySelector('.maphud').textContent };
    })()`);
    ok(rocketFire.ok, '应能点击「下达齐射」：' + (rocketFire.reason || ''));
    eq(rocketFire.pending, null, '下达后应退出瞄准状态');
    eq(rocketFire.ord, 'O16', '指挥所应记录 O16 指令');
    ok(rocketFire.target.length > 0, 'O16 应带目标坐标');
    eq(rocketFire.cpSpent, 2, 'O16 应计入 2 CP');
    eq(rocketFire.left, 2, '提交后火箭军余量应扣至 2');
    eq(rocketFire.readyTurn, 4, 'T=1 呼叫 → 第 4 回合恢复');
    ok(rocketFire.boxTxt.indexOf('余量 2/3') >= 0, '左栏应实时显示余量 2/3，实际 ' + rocketFire.boxTxt.slice(0, 90));
    ok(rocketFire.boxTxt.indexOf('冷却 2 回合') >= 0, '左栏应显示冷却 2 回合，实际 ' + rocketFire.boxTxt.slice(0, 90));
    ok(rocketFire.log.indexOf('火箭军支援') >= 0, '战报应记录已下达火箭军支援，实际 ' + rocketFire.log);
    eq(rocketFire.hud, '', '下达后确认条应清空');

    const rocketResolve = await evaluate(`(function(){
      var st = window.__GAME__, GC = window.GameCore, g = st.game;
      var foe = GC.aliveUnits(g, 'B').filter(function(x){ return !x.proto.air && x.role !== 'airbase'; }).sort(function(x,y){ return y.def - x.def; })[0];
      var dmg0 = foe ? foe.dmgAcc : 0, tier0 = foe ? foe.tier : 4;
      st.endTurn();
      st.skipFx();
      var cl = document.querySelector('.modal.resolve .modal-foot .primary');
      if (cl) cl.click();
      var evs = (g.log[g.log.length - 1] || {}).events || [];
      var rs = evs.filter(function(e){ return e.type === 'rocket_support'; })[0] || null;
      var hits = evs.filter(function(e){ return e.type === 'rocket_hit'; });
      var box = document.querySelector('.left .rocket-box');
      return { ok:true, turn: g.turn, hasRs: !!rs, salvo: rs ? rs.salvo : 0, chain: rs ? rs.chain : '',
               hitCount: hits.length, anyHit: hits.some(function(h){ return h.hit; }),
               dmg0: dmg0, tier0: tier0, dmg1: foe ? foe.dmgAcc : 0, tier1: foe ? foe.tier : 4, alive: foe ? foe.alive : false,
               boxTxt: box ? box.textContent : '', logTxt: st.state.logAll.join(' | ') };
    })()`);
    ok(rocketResolve.ok, '应能结束回合结算火箭军齐射');
    eq(rocketResolve.turn, 2, '应推进到第 2 回合');
    ok(rocketResolve.hasRs, '结算事件应含 rocket_support');
    eq(rocketResolve.salvo, 3, '齐射 3 发');
    eq(rocketResolve.chain, 'confirmed', '目标坐标已确认（全额）');
    eq(rocketResolve.hitCount, 3, '3 发均做命中判定');
    ok(rocketResolve.anyHit, '至少 1 发命中');
    ok(rocketResolve.alive === false || rocketResolve.tier1 < rocketResolve.tier0 || rocketResolve.dmg1 > 0, '目标应承受伤害或降档');
    ok(rocketResolve.boxTxt.indexOf('余量 2/3') >= 0, '结算后左栏仍显示余量 2/3');
    ok(rocketResolve.boxTxt.indexOf('冷却 2 回合') >= 0, '第 2 回合左栏应显示冷却 2 回合，实际 ' + rocketResolve.boxTxt.slice(0, 90));
    ok(rocketResolve.logTxt.indexOf('战略火箭军') >= 0, '战报应记录战略火箭军齐射');
    await shot('24-火箭军支援结算后');

    const noRocket = await evaluate(`(function(){
      var st = window.__GAME__, GC = window.GameCore;
      st.newGame({scenario:'S1', seed:20261225, playerFaction:'US', aiFaction:'RF', aiDifficulty:'standard'});
      var b = document.querySelector('.modal.deploy .modal-foot .primary'); if (b) b.click();
      var g = st.game;
      GC.startBattle(g);
      var rows = document.querySelectorAll('.left .unit-row[data-uid]');
      var hqRow = null;
      for (var i=0;i<rows.length;i++){
        var u = GC.unitById(g, Number(rows[i].getAttribute('data-uid')));
        if (u && u.uid === 'U14') { hqRow = rows[i]; break; }
      }
      if (hqRow) hqRow.click();
      var dockNames = Array.prototype.map.call(document.querySelectorAll('.right .order-dock .obtn .oname'), function(n){ return n.textContent.trim(); });
      return { ok:true, box: !!document.querySelector('.left .rocket-box'), dock: dockNames.join('|') };
    })()`);
    ok(!noRocket.box, '非种花家阵营左栏不应显示战略火箭军支援面板');
    ok(noRocket.dock.indexOf('火箭军支援') < 0, '非种花家阵营指挥所不应出现火箭军支援指令，实际 ' + noRocket.dock);
    eq(consoleErrors.length, 0, '战略火箭军支援流程不应产生页面异常，实际 ' + consoleErrors.length + (consoleErrors.length ? '：' + consoleErrors.slice(0, 2).join(' | ') : ''));

    /* ---------------------------------------------------- 23. 战情通报军语化（v1.36） */
    group('23. 战情通报军语化（v1.36）');
    await evaluate(`(function(){ window.__GAME__.endTurn(); window.__GAME__.skipFx(); })()`);
    let briefFlow = { ok: false, reason: '未弹出战情通报' };
    for (let bi = 0; bi < 50; bi++) {
      briefFlow = await evaluate(`(function(){
        var st = window.__GAME__, g = st.game;
        var m = document.querySelector('.modal.resolve.brief');
        if (!m) return { ok:false, reason:'未弹出战情通报' };
        var secs = [].map.call(m.querySelectorAll('.brief-sec h3'), function(h){ return h.textContent; }).join('|');
        var b = st.state.briefing || null;
        var txt = m.textContent;
        return { ok:true, secs: secs, txt: txt, sums: m.querySelectorAll('.brief-summary .brief-sum li').length,
                 cols: m.querySelectorAll('.bs-col').length, rows: m.querySelectorAll('.bs-row').length,
                 assess: ((m.querySelector('.brief-assess-txt')||{}).textContent||''),
                 sideBlocks: m.querySelectorAll('.brief-side').length,
                 round: g.roundsPlayed, bTurn: b ? b.turn : -1, bOk: !!(b && b.title && b.summary.length >= 4 && b.assessment),
                 bGroups: b ? (b.ours.groups.length + '/' + b.theirs.groups.length) : '' };
      })()`);
      if (briefFlow.ok) break;
      await sleep(100);
    }
    await evaluate(`(function(){ var btn = document.querySelector('.modal.resolve.brief .modal-foot .primary'); if (btn) btn.click(); })()`);
    ok(briefFlow.ok, '结束后应弹出军语化战情通报：' + (briefFlow.reason || ''));
    ok(briefFlow.secs.indexOf('一、战况综述') >= 0 && briefFlow.secs.indexOf('五、态势评估') >= 0, '通报应含综述与评估：' + briefFlow.secs);
    ok(briefFlow.sideBlocks === 2, '应分别列出我军与敌军行动两个板块，实际 ' + briefFlow.sideBlocks);
    ok(briefFlow.sums >= 4 && briefFlow.cols === 2 && briefFlow.rows === 8, '综述/统计结构应完整：' + briefFlow.sums + ' / ' + briefFlow.cols + ' / ' + briefFlow.rows);
    ok(briefFlow.assess.length >= 8 && briefFlow.assess.indexOf('态势') >= 0, '态势评估应给出明确判断：' + briefFlow.assess);
    ok(briefFlow.bOk && briefFlow.bTurn === briefFlow.round, 'state.briefing 应与已结算回合一致：' + briefFlow.bTurn + ' / ' + briefFlow.round);
    ok(briefFlow.txt.indexOf('战情通报') >= 0, '弹层应标明「战情通报」');
    ['arc_vs_air', 'target_moved', '期望命中', '└', '（情报 L', '伤害 '].forEach(bad => ok(briefFlow.txt.indexOf(bad) < 0, '战情通报不应出现程序化字样「' + bad + '」'));
    eq(consoleErrors.length, 0, '战情通报流程不应产生页面异常，实际 ' + consoleErrors.length + (consoleErrors.length ? '：' + consoleErrors.slice(0, 2).join(' | ') : ''));


    /* ---------------------------------------------------- 24. 界面品质优化（v1.37） */
    group('24. 界面品质优化（v1.37）');
    const polish = await evaluate(`(function(){
      var st = window.__GAME__;
      st.newGame({scenario:'S1', seed:20261231, playerFaction:'CN', aiFaction:'RF', aiDifficulty:'standard'});
      var b = document.querySelector('.modal.deploy .modal-foot .primary'); if (b) b.click();
      var $ = function(s){ return document.querySelector(s); };
      var q = function(s){ return document.querySelectorAll(s); };
      var dbg = st.fxDebug(), out = {};
      out.zoom = dbg.zoom; out.hexSize = dbg.hexSize;
      out.hintToggle = (($('.maphint .hint-toggle') || {}).textContent || '');
      out.hintOpen0 = !!$('.hud-box.hint');
      out.legendMini = !!$('.legend.mini .legend-toggle');
      out.lgGrid0 = !!$('.lg-grid');
      out.logH = Math.round($('.logbar').getBoundingClientRect().height);
      out.logLines = q('.log-line').length;
      out.logLabel = (($('.log-label b') || {}).textContent || '');
      out.objTitle = (($('.right .obj-title') || {}).textContent || '');
      var ub = Array.prototype.find.call(q('.topbar button'), function(x){ return x.textContent.indexOf('重来本回合') >= 0; });
      out.undoBtn = !!ub; out.undoDisabled0 = ub ? ub.disabled : null;
      var bad = [];
      q('.left .unit-row[data-uid]').forEach(function(r){
        var bars = r.querySelector('.u-bars'); if (!bars) return;
        var rr = r.getBoundingClientRect(), br = bars.getBoundingClientRect();
        if (br.right > rr.right + 1) bad.push(r.getAttribute('data-uid'));
        if (!r.querySelector('.u-nm')) bad.push('nm' + r.getAttribute('data-uid'));
      });
      out.badRows = bad.length;
      $('.maphint .hint-toggle').click();
      out.hintOpen1 = !!$('.hud-box.hint'); out.hintTips = q('.hint-list .hint-li').length;
      $('.hint-head .sm').click();
      out.hintOpen2 = !!$('.hud-box.hint');
      $('.legend .legend-toggle').click();
      out.lgItems = q('.legend .lg-item').length; out.lgSyms = q('.legend .lg-sym-item').length;
      $('.legend .lg-close').click();
      out.lgGrid2 = !!$('.lg-grid');
      return out;
    })()`);
    ok(polish.zoom >= 1.1, '开局镜头应自动放大并聚焦己方部署区：zoom=' + polish.zoom + ' hex=' + polish.hexSize);
    ok(polish.hintToggle.indexOf('作战目标') >= 0 && polish.hintOpen0 === false, '作战目标默认收起为地图左上角按钮：' + polish.hintToggle);
    ok(polish.legendMini && polish.lgGrid0 === false, '图例默认收起为右下角按钮，不遮挡地图');
    ok(polish.logH <= 92 && polish.logLines <= 4 && polish.logLabel === '战场日志', '日志栏高度与行数受控且不裁切：' + polish.logH + ' / ' + polish.logLines);
    ok(polish.objTitle.indexOf('标准推演') >= 0, '右栏常驻任务目标卡：' + polish.objTitle);
    ok(polish.badRows === 0, '左栏单位行状态条不溢出且名称可截断：bad=' + polish.badRows);
    ok(polish.undoBtn && polish.undoDisabled0 === false, '顶栏应提供可用的「重来本回合」按钮');
    ok(polish.hintOpen1 === true && polish.hintTips >= 10 && polish.hintOpen2 === false, '点击「作战目标」可展开 / 收起完整提示：' + polish.hintTips);
    ok(polish.lgItems === 13 && polish.lgSyms === 8 && polish.lgGrid2 === false, '图例可展开（13 地形 + 8 符号，含 v1.46 地形防御晕染 + v1.48 射界/目标弧/烟幕说明）并可再次收起：' + polish.lgItems + '/' + polish.lgSyms);
    await shot('34-界面优化-初始');
    const polish2 = await evaluate(`(function(){
      var st = window.__GAME__, GC = window.GameCore;
      var rows = document.querySelectorAll('.left .unit-row[data-uid]'), target = null;
      for (var i = 0; i < rows.length; i++){ var u = GC.unitById(st.game, Number(rows[i].getAttribute('data-uid'))); if (u && u.uid === 'U40') { target = rows[i]; break; } }
      if (!target) target = rows[0];
      target.click();
      var dock = document.querySelectorAll('.order-dock .obtn');
      var descs = document.querySelectorAll('.order-dock .obtn .odesc').length;
      var keys = document.querySelectorAll('.order-dock .obtn .okey').length;
      var ordered0 = 0; st.game.units.forEach(function(u){ ordered0 += (u.orders || []).length; });
      var cp0 = st.state.cp;
      var n = st.autoPlay();
      var ordered1 = 0; st.game.units.forEach(function(u){ ordered1 += (u.orders || []).length; });
      var b = Array.prototype.find.call(document.querySelectorAll('.topbar button'), function(x){ return x.textContent.indexOf('重来本回合') >= 0; });
      var disabled1 = b.disabled; b.click();
      var ordered2 = 0; st.game.units.forEach(function(u){ ordered2 += (u.orders || []).length; });
      var g = st.game;
      return { dock: dock.length, descs: descs, keys: keys, n: n, ordered0: ordered0, ordered1: ordered1, ordered2: ordered2,
               cp0: cp0, cp2: st.state.cp, disabled1: disabled1, phase: st.state.phase,
               cells: (g.map && g.map.cells && typeof g.map.cells.size === 'number') ? g.map.cells.size : -1,
               explored: (g.explored && typeof g.explored.size === 'number') ? g.explored.size : -1 };
    })()`);
    ok(polish2.dock >= 1 && polish2.descs === polish2.dock && polish2.keys === polish2.dock, '指令坞每条指令常显说明与热键：' + polish2.descs + '/' + polish2.dock);
    ok(polish2.n > 0 && polish2.ordered1 > 0 && polish2.ordered2 === 0 && polish2.cp2 === polish2.cp0, '「重来本回合」应撤销全部已下指令并恢复指挥点：' + polish2.ordered1 + '→' + polish2.ordered2 + ' CP ' + polish2.cp0 + '→' + polish2.cp2);
    ok(polish2.cells > 100 && polish2.explored >= 0 && polish2.phase === 'command', '重来后地图 Map / 已探索 Set 与阶段完整：cells=' + polish2.cells + ' explored=' + polish2.explored);
    await shot('35-界面优化-重来本回合后');
    eq(consoleErrors.length, 0, '界面品质优化流程不应产生页面异常，实际 ' + consoleErrors.length + (consoleErrors.length ? '：' + consoleErrors.slice(0, 2).join(' | ') : ''));


    /* ---------------------------------------------------- 16. 视口无溢出 */
    group("14. 版面检查");    const layout = await evaluate(`(function(){
      var b = document.body;
      return {
        scrollW: b.scrollWidth, clientW: b.clientWidth,
        scrollH: b.scrollHeight, clientH: b.clientHeight,
        innerW: window.innerWidth
      };
    })()`);
    ok(layout.scrollW <= layout.clientW + 1, '横向无溢出：' + layout.scrollW + ' / ' + layout.clientW);

    /* ---------------------------------------------------- 17. 命题筛选与随机战场（v1.38） */
    group("15. 命题筛选与随机战场（v1.39）");
    await evaluate(`(function(){ window.__GAME__.showBrief(); return true; })()`);
    await sleep(300);
    const filt = await evaluate(`(function(){
      var st = window.__GAME__;
      var chips = document.querySelectorAll('.scen-filter .theme-chip');
      var urban = null, pass = null;
      for (var i = 0; i < chips.length; i++) {
        if (chips[i].getAttribute('data-theme') === 'urban') urban = chips[i];
        if (chips[i].getAttribute('data-theme') === 'pass') pass = chips[i];
      }
      var vis = function(){
        var out = [], cs = document.querySelectorAll('.fac-card[data-scen]');
        for (var j = 0; j < cs.length; j++) if (cs[j].style.display !== 'none') out.push(cs[j].getAttribute('data-scen'));
        return out.join(',');
      };
      var rndCard = document.querySelector('.fac-card.scen-random');
      var out = { chips: chips.length, tags: document.querySelectorAll('.fac-card[data-scen] .fac-tags').length };
      urban.click();
      out.urban = vis();
      var sel1 = document.querySelector('.fac-card.sel-scen');
      out.urbanSel = sel1 && sel1.getAttribute ? sel1.getAttribute('data-scen') : '';
      out.urbanRnd = rndCard.style.display !== 'none';
      out.urbanRndText = rndCard.querySelector('.fac-desc').textContent;
      out.urbanPressed = urban.getAttribute('aria-pressed');
      pass.click();
      out.pass = vis();
      out.passRnd = rndCard.style.display !== 'none';
      document.querySelector('.scen-filter .theme-chip[data-theme="all"]').click();
      out.all = vis();
      out.allPressed = document.querySelector('.scen-filter .theme-chip[data-theme="all"]').getAttribute('aria-pressed');
      rndCard.click();
      out.selRandom = rndCard.classList.contains('sel-scen');
      out.sumRandom = document.querySelector('.cfg-sum').textContent;
      document.querySelector('.modal.brief .modal-foot .primary').click();
      out.scen = st.game && st.game.scenario ? st.game.scenario.id : '';
      return out;
    })()`);
    eq(filt.chips, 10, '命题 chip 应为 10 个（全部 + 9 命题）');
    eq(filt.tags, 18, '每张战场卡应有命题标签行');
    eq(filt.urban, 'S2,S4,S9,S16', '「城区巷战」候选');
    eq(filt.urbanSel, 'S2', '原选中战场被筛掉时应改选候选集首个');
    ok(filt.urbanRnd && filt.urbanRndText.indexOf('4 个战场') >= 0, '随机卡应说明候选数：' + filt.urbanRndText);
    eq(filt.urbanPressed, 'true', '选中 chip 应有 aria-pressed');
    eq(filt.pass, 'S3,S10,S11,S18', '「山隘险道」候选');
    ok(filt.passRnd, '候选 4 个时随机卡应显示');
    eq(filt.all, 'S1,S2,S3,S4,S5,S6,S7,S8,S9,S10,S11,S12,S13,S14,S15,S16,S17,S18', '「全部」应显示 18 个战场');
    eq(filt.allPressed, 'true', '回「全部」后 aria-pressed 应为 true');
    ok(filt.selRandom && filt.sumRandom.indexOf('18 选 1') >= 0, '选中随机卡后摘要应显示 18 选 1：' + filt.sumRandom);
    ok(['S1','S2','S3','S4','S5','S6','S7','S8','S9','S10','S11','S12','S13','S14','S15','S16','S17','S18'].indexOf(filt.scen) >= 0, '随机抽到的战场应在候选集内：' + filt.scen);
    await shot('36-命题筛选与随机战场');
    eq(consoleErrors.length, 0, '命题筛选与随机战场流程不应产生页面异常，实际 ' + consoleErrors.length + (consoleErrors.length ? '：' + consoleErrors.slice(0, 2).join(' | ') : ''));

    /* ---------------------------------------------------- 18. P0 玩法审查修复（v1.44） */
    group("16. P0 玩法审查修复（v1.44）");
    const p0Panel = await evaluate(`(function(){
      var st = window.__GAME__, GC = window.GameCore;
      st.newGame({scenario:'S1', seed: 20261231, playerFaction:'CN', aiFaction:'RF', aiDifficulty:'standard'});
      var b = document.querySelector('.modal.deploy .modal-foot .primary'); if (b) b.click();
      var g = st.game;
      GC.clearUnits(g); g.units = [];
      var arty = GC.spawnUnit(g, 'U08', 'A', 10, 10);      // 曲射火炮：direct 0 / indirect 14
      var tank = GC.spawnUnit(g, 'U05', 'A', 6, 10);
      var foe = GC.spawnUnit(g, 'U01', 'B', 14, 10);
      GC.startBattle(g);
      GC.setIntel(g, 'A', foe.id, 2);
      st.selectUnit(arty.id);
      var rows = document.querySelectorAll('.right .unit-row.foe');
      var row = rows.length ? rows[0] : null;
      var dv = row ? (row.querySelector('.dv') || {}).textContent || '' : '';
      var br = row ? (row.querySelector('.dv-break') || {}).textContent || '' : '';
      var ovArty = st.overlayDebug();
      st.selectUnit(tank.id);
      var ovTank = st.overlayDebug();
      return { artyId: arty.id, tankId: tank.id, foeId: foe.id, rows: rows.length, dv: dv, br: br, ovArty: ovArty, ovTank: ovTank };
    })()`);
    eq(p0Panel.rows, 1, '右栏应列出 L2 可见敌方单位');
    ok(p0Panel.dv.indexOf('曲射命中') >= 0 && p0Panel.dv.indexOf('伤害') >= 0, '炮兵右栏应显示曲射命中与伤害（不再提示超出直瞄条件）：' + p0Panel.dv);
    ok(p0Panel.dv.indexOf('超出直瞄条件') < 0, '炮兵不应再显示「超出直瞄条件」');
    ok(p0Panel.dv.indexOf('预计') >= 0, '命中行应给出战斗预测（预计降档 / 击毁）：' + p0Panel.dv);
    ok(p0Panel.br.indexOf('命中分解') >= 0 && p0Panel.br.indexOf('→') >= 0, '右栏应展示完整命中分解：' + p0Panel.br);
    ok(p0Panel.ovArty && p0Panel.ovArty.indirect > 0, '选中炮兵应绘制曲射射程圈：' + JSON.stringify(p0Panel.ovArty));
    ok(p0Panel.ovArty && p0Panel.ovArty.reachable > 0, '选中炮兵应显示移动可达预览：' + JSON.stringify(p0Panel.ovArty));
    ok(p0Panel.ovTank && p0Panel.ovTank.direct > 0 && p0Panel.ovTank.indirect > 0, '选中坦克应同时绘制直瞄 / 曲射射程圈：' + JSON.stringify(p0Panel.ovTank));
    ok(p0Panel.ovTank && p0Panel.ovTank.reachable > 0 && p0Panel.ovTank.mode === 'ground', '选中坦克应显示地面移动可达预览：' + JSON.stringify(p0Panel.ovTank));
    await shot('37-P0命中分解与射程可达预览');

    // L2 最后已知位置：点击旧位置图标仍可下令，结算按旧位置落空
    const p0L2 = await evaluate(`(function(){
      var st = window.__GAME__, GC = window.GameCore;
      st.newGame({scenario:'S1', seed: 20261232, playerFaction:'CN', aiFaction:'RF', aiDifficulty:'standard'});
      var b = document.querySelector('.modal.deploy .modal-foot .primary'); if (b) b.click();
      var g = st.game;
      GC.clearUnits(g); g.units = [];
      GC.setTerrain(g, 7, 9, 'T01'); GC.setTerrain(g, 7, 10, 'T01'); GC.setTerrain(g, 7, 11, 'T01');
      var tank = GC.spawnUnit(g, 'U05', 'A', 6, 10);
      var foe = GC.spawnUnit(g, 'U01', 'B', 8, 10);
      GC.startBattle(g);
      GC.setIntel(g, 'A', foe.id, 2);          // 最后已知 (8,10)
      foe.q = 20; foe.r = 10;                  // 真实位置已远离
      st.selectUnit(tank.id);
      st.pickOrder('O03');
      st.clickHex(8, 10);                      // 点击最后已知位置图标
      var ord = tank.orders && tank.orders.length ? tank.orders[tank.orders.length - 1] : null;
      var rows = document.querySelectorAll('.right .unit-row.foe');
      var rowTxt = rows.length ? rows[0].textContent : '';
      var hp0 = foe.dmgAcc;
      st.endTurn();
      st.skipFx();
      var ev = (st.state.events || []).filter(function(e){ return e.type === 'fire' && e.target === foe.id; })[0] || null;
      return { ordered: ord ? ord.order : null, targetId: ord ? ord.targetId : null, foeId: foe.id,
               rowTxt: rowTxt, stale: ev ? !!ev.stale : false, to: ev ? ev.to : null, dmg: foe.dmgAcc - hp0 };
    })()`);
    eq(p0L2.ordered, 'O03', '点击 L2 最后已知位置图标应能下达火力打击');
    eq(p0L2.targetId, p0L2.foeId, '打击目标应指向该敌方单位');
    ok(p0L2.rowTxt.indexOf('最后已知') >= 0, '右栏应标明 L2 位置为最后已知：' + p0L2.rowTxt);
    ok(p0L2.stale, 'L2 目标已移动时结算应判情报过时落空');
    ok(p0L2.to && p0L2.to.q === 8 && p0L2.to.r === 10, '落空弹着点应为最后已知位置 (8,10)：' + JSON.stringify(p0L2.to));
    eq(p0L2.dmg, 0, '落空不应造成伤害');

    // 回放控制：暂停 / 慢放 / 逐事件步进 / 跳过
    const rp0 = await evaluate(`(function(){
      var st = window.__GAME__;
      var n = st.playFx([
        { type:'fire', side:'A', kind:'direct', hit:true, from:{q:5,r:5}, to:{q:8,r:6} },
        { type:'node_fire', side:'A', from:{q:4,r:4}, targetHex:{q:14,r:7}, weapon:'he', nodeUid:'U24' },
        { type:'fire', side:'A', kind:'indirect', hit:true, from:{q:5,r:5}, to:{q:12,r:9} }
      ]);
      var box = document.querySelector('.hud-box.fx-cue');
      var btns = box ? Array.prototype.map.call(box.querySelectorAll('button'), function(b){ return b.textContent.trim(); }) : [];
      var pauseBtn = box ? box.querySelector('.fx-pause') : null;
      if (pauseBtn) pauseBtn.click();
      var dbg = st.fxDebug();
      return { n: n, btns: btns, paused: dbg.paused, elapsed: dbg.elapsed, total: dbg.total };
    })()`);
    ok(rp0.n >= 3, '应播放回放动作，实际 ' + rp0.n);
    ok(rp0.btns.length >= 5, '回放控制条应包含暂停 / 倍速 / 上一事件 / 下一事件 / 跳过：' + rp0.btns.join('|'));
    ok(rp0.btns.join('|').indexOf('暂停') >= 0 && rp0.btns.join('|').indexOf('上一事件') >= 0 && rp0.btns.join('|').indexOf('下一事件') >= 0, '控制条按钮文案应完整：' + rp0.btns.join('|'));
    ok(rp0.paused, '点击暂停后回放应暂停');
    await sleep(350);
    const rpPaused = await evaluate(`(function(){ var d = window.__GAME__.fxDebug(); return { elapsed: d.elapsed, paused: d.paused }; })()`);
    ok(rpPaused.paused && Math.abs(rpPaused.elapsed - rp0.elapsed) <= 5, '暂停期间回放时钟应停止：' + rp0.elapsed + ' → ' + rpPaused.elapsed);
    const rpStep = await evaluate(`(function(){
      var st = window.__GAME__;
      var box = document.querySelector('.hud-box.fx-cue');
      box.querySelector('.fx-speed').click();
      var sp1 = st.fxDebug().speed;
      box.querySelector('.fx-next').click();
      var dNext = st.fxDebug();
      box.querySelector('.fx-prev').click();
      var dPrev = st.fxDebug();
      box.querySelector('.fx-speed').click();
      var sp2 = st.fxDebug().speed;
      box.querySelector('.fx-speed').click();
      var sp3 = st.fxDebug().speed;
      // 恢复播放（0.5×）检查慢放时钟推进
      box.querySelector('.fx-speed').click();     // 0.5×
      box.querySelector('.fx-pause').click();     // 继续
      return { sp1: sp1, sp2: sp2, sp3: sp3, tNext: dNext.elapsed, tPrev: dPrev.elapsed,
               pausedAfterStep: dNext.paused, pausedPrev: dPrev.paused, resumedPaused: st.fxDebug().paused,
               speed: st.fxDebug().speed };
    })()`);
    eq(rpStep.sp1, 0.5, '倍速按钮应切到 0.5× 慢放');
    eq(rpStep.sp2, 2, '倍速按钮应循环到 2×');
    eq(rpStep.sp3, 1, '倍速按钮应循环回 1×');
    ok(rpStep.pausedAfterStep && rpStep.pausedPrev, '逐事件步进应保持暂停');
    ok(rpStep.tNext > rp0.elapsed && rpStep.tPrev < rpStep.tNext, '下一事件应前进、上一事件应回退：' + rpStep.tPrev + ' / ' + rpStep.tNext);
    ok(!rpStep.resumedPaused && rpStep.speed === 0.5, '继续播放后应恢复 0.5× 慢放');
    const rpSlow = await evaluate(`(async function(){
      var st = window.__GAME__;
      var t0 = st.fxDebug().elapsed;
      await new Promise(function(r){ setTimeout(r, 500); });
      var d = st.fxDebug();
      return { delta: d.elapsed - t0, paused: d.paused, speed: d.speed };
    })()`);
    ok(rpSlow.delta > 60, '恢复后回放时钟应继续推进，500ms 内推进 ' + rpSlow.delta + 'ms');
    ok(rpSlow.delta < 430, '0.5× 慢放推进应明显慢于真实时间：' + rpSlow.delta + 'ms / 500ms');
    const rpSkip = await evaluate(`(function(){
      var st = window.__GAME__;
      var box = document.querySelector('.hud-box.fx-cue');
      if (box) box.querySelector('.fx-skip').click();
      return { fx: st.state.fx, cue: !!document.querySelector('.hud-box.fx-cue') };
    })()`);
    eq(rpSkip.fx, 0, '点击跳过后应清空回放时间轴');
    ok(!rpSkip.cue, '跳过后控制条应消失');
    await shot('38-P0回放控制与L2语义');
    eq(consoleErrors.length, 0, 'P0 玩法审查修复流程不应产生页面异常，实际 ' + consoleErrors.length + (consoleErrors.length ? '：' + consoleErrors.slice(0, 2).join(' | ') : ''));

    /* ---------------------------------------------------- 19. 信息层级 / 托管透明 / 掩体上图（v1.46 · B4/B8/B9/D-3） */
    group("17. 信息层级 · 托管透明 · 掩体上图（v1.46）");
    const v146 = await evaluate(`(function(){
      var st = window.__GAME__, GC = window.GameCore;
      st.newGame({scenario:'S1', seed: 20261233, playerFaction:'CN', aiFaction:'RF', aiDifficulty:'standard'});
      var b = document.querySelector('.modal.deploy .modal-foot .primary'); if (b) b.click();
      var g = st.game;
      GC.clearUnits(g); g.units = [];
      GC.spawnUnit(g, 'U14', 'A', 4, 4);                 // 指挥所
      GC.spawnUnit(g, 'U15', 'A', 5, 5);                 // 补给基地 → 触发紧急补给（1 CP）
      var tank = GC.spawnUnit(g, 'U05', 'A', 6, 6);      // 缺弹友军（靠近基地，保证走陆运投送）
      tank.ammo = 40;
      var arty = GC.spawnUnit(g, 'U08', 'A', 10, 10);
      var foe = GC.spawnUnit(g, 'U01', 'B', 14, 10);
      GC.startBattle(g);
      g.map.cells.forEach(function(c){ g.explored.add(c.q + ',' + c.r); });   // 便于检查地形防御角标
      arty.deployLeft = 0;
      GC.setIntel(g, 'A', foe.id, 2);
      var plan = GC.autoPlan(g, 'A');
      st.selectUnit(arty.id);
      var right = document.querySelector('.right');
      var card = right.querySelector('.decision-card');
      var planBox = right.querySelector('.plan-box');
      var collapsedDetail = null, secs = right.querySelectorAll('.sec');
      for (var i=0;i<secs.length;i++){
        if (secs[i].classList.contains('collapsed') && secs[i].textContent.indexOf('单位详情')>=0) collapsedDetail = secs[i];
      }
      var foeWrap = right.querySelector('.foe-targets');
      var strip = right.querySelector('.auto-strip');
      var row = right.querySelector('.unit-row.foe');
      var dv = row ? (row.querySelector('.dv')||{}).textContent || '' : '';
      var pos = (window.Node && Node.DOCUMENT_POSITION_FOLLOWING) || 4;
      var orderOk = !!(card && foeWrap && collapsedDetail &&
        (card.compareDocumentPosition(collapsedDetail) & pos) && (foeWrap.compareDocumentPosition(collapsedDetail) & pos));
      var opt = GC.fireOption(g, arty, GC.intelTargetPos(g,'A',foe));
      var calc = GC.computeShot(g, arty, GC.intelTargetView(g,'A',foe), opt.kind);
      var errs = GC.validateOrder(g, arty, {order:'O03', targetId: foe.id, mode: opt.kind});
      var m = dv.match(/命中\\s*([0-9.]+)\\s*·\\s*伤害\\s*([0-9.]+)/);
      // 首屏判定：滚动区未滚动时，决策卡与敌方列表必须落在可视区域内
      var sc = document.querySelector('.right-scroll');
      var scRect = sc ? sc.getBoundingClientRect() : { bottom: 0 };
      var inView = function(n){ return !!(n && n.getBoundingClientRect().top + 6 < scRect.bottom); };
      return { planCp: plan.cpTotal, planRows: right.querySelectorAll('.plan-row').length,
               planTxt: planBox ? planBox.textContent : '', cardTxt: card ? card.textContent : '',
               stripTxt: strip ? strip.textContent : '', stripInView: inView(strip),
               orderOk: orderOk, hasCard: !!card, collapsed: !!collapsedDetail, dv: dv,
               cardInView: inView(card), foeInView: inView(foeWrap),
               foeTop: foeWrap ? Math.round(foeWrap.getBoundingClientRect().top) : null,
               scBottom: Math.round(scRect.bottom), cardTop: card ? Math.round(card.getBoundingClientRect().top) : null,
               uiH: m ? parseFloat(m[1]) : null, uiED: m ? parseFloat(m[2]) : null,
               engH: calc.H, engED: calc.ED, kind: opt.kind, errs: errs.length };
    })()`);
    ok(v146.hasCard, '选中单位首屏应有决策卡');
    ok(v146.cardInView, '决策卡必须落在首屏（无需滚动）：卡顶 ' + v146.cardTop + ' / 滚动区底 ' + v146.scBottom);
    ok(v146.foeInView, '可见敌方列表必须落在首屏（无需滚动）：敌方列表顶 ' + v146.foeTop + ' / 滚动区底 ' + v146.scBottom);
    ok(v146.cardTxt.indexOf('最佳目标') >= 0 && v146.cardTxt.indexOf('掩体') >= 0, '决策卡应给出最佳目标与所栖地形防御：' + v146.cardTxt.slice(0, 80));
    ok(v146.collapsed, '单位属性细表应默认折叠（首屏留给决策信息）');
    ok(v146.orderOk, '决策卡与可见敌方列表必须排在属性细表之前');
    ok(v146.planRows >= 1 && v146.planTxt.indexOf('耗 CP ' + v146.planCp) >= 0, '右栏应列出托管预案与 CP 账单：' + v146.planTxt.slice(0, 80));
    ok(v146.stripTxt.indexOf('托管预算') >= 0 && v146.stripTxt.indexOf(v146.planCp + ' CP') >= 0, '首屏应常驻托管预算：' + v146.stripTxt);
    ok(v146.stripInView, '托管预算必须落在首屏（无需滚动）');
    ok(v146.dv.indexOf('曲射命中') >= 0, '炮兵敌行应显示曲射预览：' + v146.dv);
    eq(v146.kind, 'indirect', 'UI 预览射击方式应与引擎 fireOption 一致（曲射）');
    eq(v146.errs, 0, 'UI 预览可打时引擎 validateOrder 必须放行');
    ok(v146.uiH !== null && Math.abs(v146.uiH - v146.engH) < 0.011, 'UI 曲射预览命中值应与引擎 computeShot 一致：UI ' + v146.uiH + ' / 引擎 ' + v146.engH);
    ok(v146.uiED !== null && Math.abs(v146.uiED - v146.engED) < 0.02, 'UI 曲射预览伤害值应与引擎一致：UI ' + v146.uiED + ' / 引擎 ' + v146.engED);

    // B4：地形防御上图开关 + 图例说明
    const coverUi = await evaluate(`(function(){
      var st = window.__GAME__;
      var btns = document.querySelectorAll('.maptools button');
      var coverBtn = null;
      for (var i=0;i<btns.length;i++){ if (btns[i].textContent.trim()==='掩体') coverBtn = btns[i]; }
      if (!coverBtn) return { ok:false };
      var before = st.overlayDebug().cover;
      coverBtn.click();
      var off = st.overlayDebug().cover, offCls = coverBtn.classList.contains('on');
      coverBtn.click();
      var back = st.overlayDebug().cover, backCls = coverBtn.classList.contains('on');
      var tgl = document.querySelector('.legend-toggle');
      if (tgl) tgl.click();
      var lg = document.querySelector('.legend').textContent;
      var close = document.querySelector('.lg-close');
      if (close) close.click();
      return { ok:true, before:before, off:off, back:back, offCls:offCls, backCls:backCls, lg:lg };
    })()`);
    ok(coverUi.ok, '工具条应有「掩体」开关');
    ok(coverUi.before.on && coverUi.before.marked > 0, '地形掩体晕染应默认上图，实际标出 ' + (coverUi.before && coverUi.before.marked));
    ok(!coverUi.off.on && coverUi.off.marked === 0 && !coverUi.offCls, '关闭后应清除地形掩体晕染');
    ok(coverUi.back.on && coverUi.back.marked > 0 && coverUi.backCls, '再次开启应恢复掩体晕染');
    ok(coverUi.lg.indexOf('地形防御加成') >= 0 && coverUi.lg.indexOf('晕染') >= 0, '图例应说明晕染/斜纹为地形防御加成：' + coverUi.lg.slice(0, 120));
    await shot('39-v146信息层级与托管与掩体');

    // B8 事后账单：结束回合后战报日志应交代托管 CP 与前出
    const v146log = await evaluate(`(function(){
      var st = window.__GAME__;
      st.endTurn();
      st.skipFx();
      var all = (st.state.logAll || []).join(' | ');
      return { hasAuto: all.indexOf('自动托管：') >= 0, txt: all.slice(0, 160) };
    })()`);
    ok(v146log.hasAuto, '回合结算后战报应给出自动托管账单（CP 花在哪 / 谁前出）：' + v146log.txt);
    eq(consoleErrors.length, 0, 'v1.46 信息层级与托管流程不应产生页面异常，实际 ' + consoleErrors.length + (consoleErrors.length ? '：' + consoleErrors.slice(0, 2).join(' | ') : ''));

    // v1.47 · B10 术语统一 / C4+A12 崩溃闭环与逆境反击的状态提示
    group("18. 崩溃闭环 · 逆境反击 · 术语统一（v1.47）");
    const v147crash = await evaluate(`(function(){
      var st = window.__GAME__, GC = window.GameCore;
      st.newGame({scenario:'S1', seed:20261247, playerFaction:'RF', aiFaction:'US', aiDifficulty:'standard'});
      var b = document.querySelector('.modal.deploy .modal-foot .primary'); if (b) b.click();
      var g = st.game;
      GC.clearUnits(g); g.units = [];
      GC.spawnUnit(g, 'U14', 'A', 3, 3);
      GC.spawnUnit(g, 'U15', 'A', 4, 4);
      var rf = GC.spawnUnit(g, 'U01', 'A', 12, 10);
      [[0,1],[1,0],[-1,0]].forEach(function(d){ GC.spawnUnit(g, 'U15', 'B', 12 + d[0], 10 + d[1]); });
      GC.startBattle(g);
      rf.morale = 30; rf.supplyOk = false; rf.chainOk = false; rf.collapseTurns = 1;
      st.selectUnit(rf.id);
      var right = document.querySelector('.right');
      var card = right.querySelector('.decision-card');
      var col = GC.collapseRiskOf(g, rf);
      return { risk: col.risk, triple: col.triple, factors: col.factors.map(function(f){ return f.name; }),
               cardTxt: card ? card.textContent : '', rightTxt: right.textContent };
    })()`);
    ok(v147crash.triple, '三条件成立应判定崩溃边缘：' + v147crash.factors.join('+'));
    eq(v147crash.risk, 100, '崩溃风险应为 100');
    ok(v147crash.cardTxt.indexOf('崩溃边缘') >= 0, '决策卡首屏应写「崩溃边缘」：' + v147crash.cardTxt.slice(0, 100));
    ok(v147crash.cardTxt.indexOf('被 3 倍围困') >= 0, '决策卡应列出触发条件');
    ok(v147crash.rightTxt.indexOf('崩溃风险') >= 0, '属性区应给出崩溃风险');
    // 像素探针：「崩」角标在崩溃边缘时画出、解除后消失
    const v147crashPx = await evaluate(`(function(){
      var st = window.__GAME__, GC = window.GameCore, g = st.game;
      var rf = null;
      for (var i=0;i<g.units.length;i++){ if (g.units[i].side==='A' && g.units[i].uid==='U01') { rf = g.units[i]; break; } }
      if (!rf) return { ok:false, reason:'无大毛单位' };
      rf.supplyOk = true; st.selectUnit(rf.id);              // 解除断供 → 非崩溃边缘
      var dbg = st.fxDebug(), s = dbg.hexSize;
      var p = GC.hexToPixel(rf, s);
      var cv = document.querySelector('canvas.map'), ctx = cv.getContext('2d');
      var bx = Math.round(dbg.originX + p.x - s * 0.58), by = Math.round(dbg.originY + p.y - s * 0.58);
      var box = function(){ return ctx.getImageData(Math.max(0,bx-9), Math.max(0,by-9), 18, 18).data; };
      var a = box();
      rf.supplyOk = false; st.selectUnit(rf.id);
      var b = box();
      var diff = 0;
      for (var k=0;k<a.length;k+=4){ if (Math.abs(a[k]-b[k]) + Math.abs(a[k+1]-b[k+1]) + Math.abs(a[k+2]-b[k+2]) > 60) diff++; }
      return { ok:true, diff: diff };
    })()`);
    ok(v147crashPx.ok, '应能给崩溃边缘单位做像素探针：' + (v147crashPx.reason || ''));
    ok(v147crashPx.diff > 10, '崩溃边缘单位应画出「崩」角标（像素变化 ' + v147crashPx.diff + '）');

    const v147stand = await evaluate(`(function(){
      var st = window.__GAME__, GC = window.GameCore;
      st.newGame({scenario:'S1', seed:20261248, playerFaction:'CN', aiFaction:'US', aiDifficulty:'standard'});
      var b = document.querySelector('.modal.deploy .modal-foot .primary'); if (b) b.click();
      var g = st.game;
      GC.clearUnits(g); g.units = [];
      var cn = GC.spawnUnit(g, 'U40', 'A', 10, 10);
      var foe = GC.spawnUnit(g, 'U05', 'B', 11, 11);
      [[0,1],[1,0],[-1,0]].forEach(function(d){ if (d[0]===0 && d[1]===1) return; GC.spawnUnit(g, 'U15', 'B', 10 + d[0], 10 + d[1]); });
      GC.startBattle(g);
      GC.setIntel(g, 'A', foe.id, 3);
      cn.morale = 30; cn.lastStand = true; cn.supplyOk = false;
      st.selectUnit(cn.id);
      var right = document.querySelector('.right');
      var card = right.querySelector('.decision-card');
      var row = null, rows = right.querySelectorAll('.unit-row.foe');
      for (var i=0;i<rows.length;i++){ if (rows[i].textContent.indexOf(foe.name) >= 0) row = rows[i]; }
      var brk = row ? row.querySelector('.dv-break') : null;
      return { cardTxt: card ? card.textContent : '', rightTxt: right.textContent,
               dv: row ? ((row.querySelector('.dv')||{}).textContent || '') : '',
               brk: brk ? brk.textContent : '',
               col: GC.collapseRiskOf(g, cn) };
    })()`);
    ok(v147stand.col && v147stand.col.lastStand, '逆境反击状态应被 collapseRiskOf 识别');
    ok(v147stand.rightTxt.indexOf('逆境反击') >= 0, '属性区应写明「逆境反击」及其数值');
    ok(v147stand.cardTxt.indexOf('逆境反击') >= 0, '决策卡首屏应提示逆境反击：' + v147stand.cardTxt.slice(0, 100));
    ok(v147stand.brk.indexOf('逆境') >= 0, '命中分解应显示「逆境」项：' + v147stand.brk);
    // 像素探针：单元格左上角的「逆」角标必须真的画上去（切换 lastStand 前后对比）
    const v147standPx = await evaluate(`(function(){
      var st = window.__GAME__, GC = window.GameCore, g = st.game;
      var cn = null;
      for (var i=0;i<g.units.length;i++){ if (g.units[i].side==='A' && g.units[i].uid==='U40') { cn = g.units[i]; break; } }
      if (!cn) return { ok:false, reason:'无种花家单位' };
      cn.lastStand = false; st.selectUnit(cn.id);
      var dbg = st.fxDebug(), s = dbg.hexSize;
      var p = GC.hexToPixel(cn, s);
      var cv = document.querySelector('canvas.map'), ctx = cv.getContext('2d');
      var bx = Math.round(dbg.originX + p.x - s * 0.58), by = Math.round(dbg.originY + p.y - s * 0.58);
      var box = function(){ return ctx.getImageData(Math.max(0,bx-9), Math.max(0,by-9), 18, 18).data; };
      var a = box();
      cn.lastStand = true; st.selectUnit(cn.id);
      var b = box();
      var diff = 0;
      for (var k=0;k<a.length;k+=4){ if (Math.abs(a[k]-b[k]) + Math.abs(a[k+1]-b[k+1]) + Math.abs(a[k+2]-b[k+2]) > 60) diff++; }
      return { ok:true, diff: diff, s: s };
    })()`);
    ok(v147standPx.ok, '应能给逆境部队做像素探针：' + (v147standPx.reason || ''));
    ok(v147standPx.diff > 10, '地图该格左上角应画出「逆」角标（像素变化 ' + v147standPx.diff + '）');
    await evaluate(`(function(){
      var btns = document.querySelectorAll('.maptools button');
      for (var i=0;i<btns.length;i++){ if (btns[i].textContent.trim()==='细节') { btns[i].click(); return true; } }
      return false;
    })()`);
    await sleep(200);
    await shot('40-v147崩溃与逆境状态');

    const v147terms = await evaluate(`(function(){
      var st = window.__GAME__;
      st.selectUnit(null);                       // 回到首页面板（帮助 / 术语所在）
      var right = document.querySelector('.right');
      var txt = right.textContent;
      var sec = null, secs = right.querySelectorAll('.sec');
      for (var i=0;i<secs.length;i++){ if (secs[i].textContent.indexOf('术语（与《09》术语表一致）') >= 0) sec = secs[i]; }
      return { page: document.body.textContent, hasSec: !!sec, secTxt: sec ? sec.textContent : '', rightTxt: txt };
    })()`);
    ok(v147terms.hasSec, '右栏应有「术语（与《09》术语表一致）」分区');
    ['作战集群', '火力节点', '炮火压制', '电子压制', '电子战覆盖区'].forEach(function(w){
      ok(v147terms.secTxt.indexOf(w) >= 0, '术语分区应解释「' + w + '」');
    });
    ['联合作战编队', '电磁压制', '压制区', '编组'].forEach(function(w){
      ok(v147terms.page.indexOf(w) < 0, '页面不应再出现停用词「' + w + '」');
    });
    eq(consoleErrors.length, 0, 'v1.47 状态提示与术语渲染不应产生页面异常，实际 ' + consoleErrors.length + (consoleErrors.length ? '：' + consoleErrors.slice(0, 2).join(' | ') : ''));

    /* ------------------------------------------- 41. v1.48 射界 / 目标弧 / 烟幕 / 体系态势 */
    group('41. v1.48 机动硬规则 · 射界 / 目标弧 / 烟幕 / 体系态势');

    const v148 = await evaluate(`(function(){
      var st = window.__GAME__, G = st.game, GC = st.core;
      var us = G.units.filter(function(x){ return x.side==='A' && x.alive && x.form!=='C' && x.role!=='airbase' && x.proto.direct>0; });
      var u = us[0];
      if (!u) return { ok:false };
      st.selectUnit(u.id);
      var right = document.querySelector('.right');
      var rows = [].map.call(right.querySelectorAll('.d-row'), function(r){ return r.textContent; }).join('|');
      var arcBtns = [].map.call(right.querySelectorAll('.arc-btn'), function(b){ return b.textContent.trim(); });
      var target = null, bs = right.querySelectorAll('.arc-btn');
      for (var i=0;i<bs.length;i++){ if (bs[i].textContent.indexOf('全向')>=0) target = bs[i]; }
      if (target) target.click();
      return { ok:true, facing: GC.facingOf(u), arc:u.arc, rows:rows, arcBtns:arcBtns.join('|') };
    })()`);
    ok(v148.ok, '应能选中己方直瞄单位检查射界 / 目标弧读数');
    ok(v148.arcBtns.indexOf('正面') >= 0 && v148.arcBtns.indexOf('宽') >= 0 && v148.arcBtns.indexOf('全向') >= 0,
      '右栏应提供目标弧三档设置（正面 / 宽 / 全向），实际 ' + v148.arcBtns);
    ok(v148.rows.indexOf('朝向 / 射界') >= 0, '单位详情应能读出「朝向 / 射界」');
    ok(v148.rows.indexOf('目标弧') >= 0, '单位详情应能读出「目标弧」');
    ok(v148.rows.indexOf('疲劳') >= 0, '单位详情应能读出「疲劳」');
    eq(v148.arc, 'full', '点击「全向」后目标弧应切换为 full，实际 ' + v148.arc);

    const v148smoke = await evaluate(`(function(){
      var st = window.__GAME__, G = st.game, GC = st.core;
      var art = G.units.filter(function(x){ return x.side==='A' && x.alive && GC.smokeCapable(x); })[0];
      // 当前编成可能没有炮兵 / 工兵：直接用测试钩子补一个自走炮连，保证回归口径确定
      if (!art) {
        var spot = null, cells = Array.from(G.map.cells.values());
        for (var i=0;i<cells.length;i++){
          var c = cells[i];
          if (c.terrain === 'T07' || c.terrain === 'T11' || c.terrain === 'T12') continue;
          if (GC.foreignOccupant(G, c.q, c.r, null)) continue;
          if (c.q > 2 && c.q < G.scenario.spec.width - 3) { spot = c; break; }
        }
        if (!spot) return { ok:false, reason:'无空格可放置炮兵' };
        art = GC.spawnUnit(G, 'U08', 'A', spot.q, spot.r);
      }
      if (!art) return { ok:false, reason:'编成中无发烟单位' };
      st.selectUnit(art.id);
      var dock = document.querySelector('.dock-pin') || document.querySelector('.right');
      var labels = [].map.call(dock.querySelectorAll('button'), function(b){ return b.textContent.trim(); }).join('|');
      return { ok:true, labels: labels };
    })()`);
    ok(v148smoke.ok, '编成中应有具备发烟能力的单位：' + (v148smoke.reason || ''));
    ok((v148smoke.labels || '').indexOf('烟幕') >= 0, '炮兵 / 工兵指令坞应出现「烟幕」：' + v148smoke.labels);

    const v148sys = await evaluate(`(function(){
      var btns = document.querySelectorAll('.maptools button'), b = null;
      for (var i=0;i<btns.length;i++){ if (btns[i].textContent.trim()==='体系') b = btns[i]; }
      if (!b) return { ok:false };
      b.click();
      var legend = document.querySelector('.sys-legend');
      var secs = [].filter.call(document.querySelectorAll('.sec-t'), function(t){ return t.textContent.indexOf('体系态势')>=0; });
      return { ok:true, on: b.classList.contains('on'), hasLegend: !!legend,
               legendTxt: legend ? legend.textContent : '', secs: secs.length };
    })()`);
    ok(v148sys.ok, '地图工具栏应有「体系」图层开关');
    ok(v148sys.on, '点击后「体系」按钮应处于开启态');
    ok(v148sys.hasLegend, '开启后应出现体系态势图例');
    ['制空权', '防空覆盖', '天基覆盖', '电子战覆盖区', '预警窗口'].forEach(function(w){
      ok((v148sys.legendTxt || '').indexOf(w) >= 0, '体系态势图层应在一层里读出「' + w + '」');
    });
    ok(v148sys.secs > 0, '右栏应有「体系态势（多域）」分区');
    await shot('41-v148体系图层与射界');
    eq(consoleErrors.length, 0, 'v1.48 射界 / 体系图层渲染不应产生页面异常，实际 ' + consoleErrors.length + (consoleErrors.length ? '：' + consoleErrors.slice(0, 2).join(' | ') : ''));

    console.log('\n' + '═'.repeat(56));
    console.log('通过 ' + pass + ' / ' + (pass + fail) + (fail ? '   失败 ' + fail : '   全部通过'));
    if (fail) { console.log('\n失败明细：'); failures.forEach(f => console.log('  · ' + f)); }
    console.log('截图目录：' + SHOTS);
  } catch (e) {
    fail++; failures.push('运行异常：' + e.message);
    console.error('\x1b[31m运行异常：\x1b[0m ' + (e && e.stack || e));
  } finally {
    if (cdp) cdp.close();
    try { if (child) child.kill(); } catch (e) { /* ignore */ }
  }
  process.exit(fail ? 1 : 0);
})();
