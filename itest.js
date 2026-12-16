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
    eq(brief.cards, 14, '七阵营 × 双方 = 14 张阵营卡片');
    eq(brief.diffs, 3, '应有 3 档 AI 难度');
    eq(brief.scens, 9, '应有 9 个战场可选');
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
      var btns = document.querySelectorAll('.order-dock .obtn');
      for (var i=0;i<btns.length;i++){
        var nm = btns[i].querySelector('.oname');
        if (nm && nm.textContent.trim() === '防御'){ btns[i].click(); return {clicked:true}; }
      }
      return {clicked:false};
    })()`);
    ok(defRes.clicked, '应能找到"防御"指令按钮');
    await sleep(150);
    const afterDef = await evaluate(`(function(){
      var rows = document.querySelectorAll('.left .unit-row');
      var marked = 0;
      rows.forEach(function(r){ if(r.textContent.indexOf('已下令')>=0) marked++; });
      return { marked: marked };
    })()`);
    ok(afterDef.marked >= 1, '左栏应标记已下令单位');

    const reconRes = await evaluate(`(function(){
      var btns = document.querySelectorAll('.order-dock .obtn');
      for (var i=0;i<btns.length;i++){ if(btns[i].textContent.indexOf('侦察')>=0){ btns[i].click(); return {clicked:true}; } }
      return {clicked:false};
    })()`);
    ok(reconRes.clicked, '应能找到"侦察"指令按钮');
    await sleep(120);
    const pendingState = await evaluate('window.__GAME__.state.pending');
    ok(pendingState === 'O04', '应进入侦察瞄准状态，实际 ' + pendingState);
    await shot('05-侦察瞄准');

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
      return { count: cards.length, first: first, enemyHidden: enemyHidden,
               title: (document.querySelector('.space-box h4')||{}).textContent || '' };
    })()`);
    ok(spaceUI.title.indexOf('天基') >= 0, '左栏应有天基能力面板');
    ok(spaceUI.count >= 1, '应列出本方能力卡，实际 ' + spaceUI.count);
    ok(spaceUI.first.indexOf('IMAGING') >= 0 || spaceUI.first.indexOf('SAR') >= 0, '能力卡应显示类型，实际 ' + spaceUI.first.slice(0, 30));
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
    eq(pick.scens.length, 9, '应有 9 个战场');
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

    // 七个战场都能真正开局，且难度确实进入对局状态
    const play = await evaluate(`(function(){
      var st = window.__GAME__;
      var out = [];
      ['S1','S2','S3','S4','S5','S6','S7'].forEach(function(sid){
        st.newGame({scenario:sid, seed:20261130, playerFaction:'CN', aiFaction:'RF', aiDifficulty:'expert'});
        var g = st.game;
        out.push({ sid: sid, name: g.scenario.name, turns: g.scenario.spec.maxTurns,
                   cells: g.map.cells.size, vps: g.scenario.vps.length, diff: g.aiDifficulty,
                   mapW: g.scenario.spec.width, mapH: g.scenario.spec.height });
      });
      return out;
    })()`);
    eq(play.length, 7, '应逐个开出 7 局');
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
    eq(rangeUi.adUid, 'U29', '中国应已换装远程防空（U29）');
    ok(rangeUi.adCoverage >= 40, 'CN 远程防空覆盖应 ≥40 hex，实际 ' + rangeUi.adCoverage);
    await shot('16-射程与打击链');

    /* ---------------------------------------------------- 11. 区域防御 · 战场遮断 · 集群（v1.11） */
    group("15. 区域防御 · 战场遮断 · 集群（v1.11）");
    await evaluate(`(function(){ window.__GAME__.newGame({scenario:'S1', seed:20261130, playerFaction:'CN', aiFaction:'RF', aiDifficulty:'standard'}); return true; })()`);
    await sleep(300);
    await evaluate(`(function(){ var b=document.querySelector('.modal.deploy .modal-foot .primary'); if(b) b.click(); return true; })()`);
    await sleep(400);

    // 区域防御（O15）：指令坞 → 半径选择 → 确认
    const zoneUi = await evaluate(`(function(){
      var st = window.__GAME__, g = st.game;
      var tank = null;
      for (var i=0;i<g.units.length;i++){ if (g.units[i].side==='A' && g.units[i].uid==='U40'){ tank = g.units[i]; break; } }
      if (!tank) return { ok:false, reason:'无装甲单位' };
      st.selectUnit(tank.id);
      var dockTxt = document.querySelector('.right').textContent;
      st.pickOrder('O15');
      var btns = document.querySelectorAll('.maphud button');
      var labels = [];
      for (var j=0;j<btns.length;j++) labels.push(btns[j].textContent);
      // 选择 2 hex 半径
      for (var k=0;k<btns.length;k++){ if (btns[k].textContent.indexOf('2 hex')>=0){ btns[k].click(); break; } }
      var btns2 = document.querySelectorAll('.maphud button');
      for (var m=0;m<btns2.length;m++){ if (btns2[m].textContent.indexOf('确认')>=0){ btns2[m].click(); break; } }
      var ord = tank.orders && tank.orders.length ? tank.orders[tank.orders.length-1] : null;
      return { ok:true, hasDock: dockTxt.indexOf('区域防御')>=0, labels: labels, radius: tank.defendRadius, stance: tank.stance,
               ordType: ord ? ord.order : null, ordRadius: ord ? ord.radius : null };
    })()`);
    ok(zoneUi.ok, '应能对装甲单位下达区域防御：' + (zoneUi.reason || ''));
    ok(zoneUi.hasDock, '指令坞应出现「区域防御」');
    ok(zoneUi.labels.length >= 3, '区域防御确认条应提供半径选项');
    eq(zoneUi.ordType, 'O15', '确认后应记录区域防御指令');
    eq(zoneUi.ordRadius, 2, '确认后防御半径应为 2');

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
    ok(clusterKey.txt.indexOf('集群按最高机动值整体机动') >= 0, '应出现集群机动瞄准提示');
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
    ok(casFeed.txt.indexOf('敌方战果') >= 0, '应标出「敌方战果」');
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
      // 玩家用伊朗（无电子战载体）→ 己方单位无反制手段，便于验证重度压制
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
    eq(ewUi.counter, 0, '伊朗无电子战载体 → 无反制');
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

    // v1.28：O06 电磁压制改为选目标格（限本方视野内）
    const ewTarget = await evaluate(`(function(){
      var st = window.__GAME__, GC = window.GameCore;
      st.newGame({scenario:'S1', seed:20261214, playerFaction:'CN', aiFaction:'RF', aiDifficulty:'standard'});
      var b = document.querySelector('.modal.deploy .modal-foot .primary'); if (b) b.click();
      var g = st.game;
      var camp = GC.aliveUnits(g,'A').filter(function(u){ return u.uid==='U48'; })[0];
      if (!camp) return { ok:false, reason:'无电子对抗营' };
      st.selectUnit(camp.id);
      var btns = document.querySelectorAll('.order-dock .obtn');
      var clicked = false;
      for (var i=0;i<btns.length;i++){ if (btns[i].textContent.indexOf('指挥控制')>=0){ btns[i].click(); clicked = true; break; } }
      if (!clicked) return { ok:false, reason:'无指挥控制按钮' };
      var pendingKind = st.state.pending;
      var hint = document.querySelector('.right').textContent;
      // 选一个视野内的目标格
      st.clickHex(camp.q, camp.r);
      var camp2 = GC.unitById(g, camp.id);
      var hasOrder = (camp2.orders||[]).some(function(o){ return o.order==='O06' && o.sub==='EW' && o.targetHex; });
      return { ok:true, pendingKind: pendingKind, hint: hint, hasOrder: hasOrder,
               order: (camp2.orders||[]).filter(function(o){ return o.order==='O06'; })[0] || null };
    })()`);
    ok(ewTarget.ok, '应能对电子对抗营下达区域电子压制：' + (ewTarget.reason || ''));
    eq(ewTarget.pendingKind, 'O06', '点击指挥控制应进入 O06 选目标状态');
    ok(ewTarget.hint.indexOf('电磁压制区') >= 0 || ewTarget.hint.indexOf('视野') >= 0, '应提示选择目标区与视野范围');
    ok(ewTarget.hasOrder, '应成功下达带目标格的电子压制指令');
    ok(ewTarget.order && ewTarget.order.targetHex, '指令应携带目标格');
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
               sources: src.length, txt: txt, hudTxt: hudTxt,
               foeIntel: foe ? GC.intelOf(g,'A',foe.id) : -1,
               foeDist: foe ? GC.hdist(src0, foe) : -1 };
    })()`);
    ok(awacsUi.ok, '应能读取预警机编队：' + (awacsUi.reason || ''));
    ok(awacsUi.sources >= 1, '预警机应提供探测源');
    eq(awacsUi.area, 'global', '中美预警机应为全域活动');
    eq(awacsUi.detect, 18, '中美预警机探测半径应为 18 hex');
    eq(awacsUi.endurance, 3, '中美预警机制空时间应为 3 回合');
    eq(awacsUi.escort, 'stealth', '中美预警机应自带隐身护航机');
    eq(awacsUi.sead, 'full', '中美预警机应能完全反制敌方防空');
    ok(awacsUi.txt.indexOf('预警机') >= 0, '右栏应列出预警机编队');
    ok(awacsUi.txt.indexOf('探测') >= 0, '右栏应显示预警机探测范围');
    ok(awacsUi.hudTxt.indexOf('护航反制') >= 0, '预警机应提供护航反制任务（出击确认条）');
    ok(awacsUi.hudTxt.indexOf('滞空') >= 0, '出击确认条应显示预警机滞空时间');
    ok(awacsUi.hudTxt.indexOf('隐身护航机') >= 0, '出击确认条应显示预警机护航机型');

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
