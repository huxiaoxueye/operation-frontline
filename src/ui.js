/* =========================================================================
 * 《锋线》OPERATION FRONTLINE — 界面层 (ui.js)
 * 依赖：window.GameCore
 * ========================================================================= */
(function () {
  'use strict';
  const GC = window.GameCore;

  const TERRAIN_COLOR = {
    T01: '#6d7d4a', T02: '#9a9284', T03: '#96894f', T04: '#3d6644', T05: '#7a736a',
    T06: '#565249', T07: '#1f4a72', T08: '#8a7243', T09: '#3f7382', T10: '#7b8390',
    T11: '#17364f', T12: '#35607a', T13: '#8a8058', TBR: '#b3a992'
  };
  // 地形纹理标记：让相邻地形在低分辨率小地图上也能区分
  const TERRAIN_MARK = {
    T02: 'road', T03: 'hill', T04: 'tree', T05: 'city', T06: 'fort',
    T07: 'water', T08: 'hill', T09: 'surf', T10: 'airfield', T11: 'sea', T12: 'surf', T13: 'isle', TBR: 'road'
  };
  // v1.43：全阵营作战单位图标去重 / 纠错——每个原型唯一标识，补齐 U54 / U55，
  //   修正 U04 空中突击排误用「侦」、近/中/远防空与反装甲/防空混用、电子战与直升机等歧义
  const UNIT_GLYPH = {
    U01: '机步', U02: '重步', U03: '察', U04: '空突', U05: '坦', U06: '装', U07: '反',
    U08: '炮', U09: '牵', U10: '攻', U11: '侦', U12: '武直', U13: '工', U14: '指', U15: '补',
    U30: '电战',
    U24: '火', U25: '弹', U26: '巡', U27: '近', U28: '中', U29: '远', U31: '察打', U34: '场',
    // v1.20 新增
    U32: '战', U40: '数', U44: '增', U45: '强', U42: '中反', U43: '近反', U46: '机反',
    U38: '步', U41: '卡', U39: '空降', U33: '突直', U35: '突击', U36: '直升', U37: '空步',
    // v1.27 电子战
    U48: '电营', U49: '电连', U50: '电飞',
    // v1.32 五机型空军
    U52: '重', U53: '多', U47: '轰', U51: '警',
    // v1.39 十三阵营扩展（此前缺失导致显示「?」）
    U54: '特', U55: '重火',
    // 通用空中编队（备用原型）
    U21: '空编', U22: '舰载', U23: '无人'
  };
  // 机型徽标（v1.32）：按机型而非原型取字，界面一眼区分职能
  const KIND_GLYPH = { heavy: '重', multi: '多', bomber: '轰', ew: '电', awacs: '警' };
  // 战场骨架类型（《04》§11 场景模板；v1.6 新增 S3~S7）
  const LAYOUT_CN = {
    corridor: '纵贯河谷 · 渡口受限',
    urban: '铁路枢纽 · 路网切割',
    mountain: '山隘走廊 · 三条路',
    city: '街区巷战 · 短射程',
    coastal: '滨海走廊 · 海岸线约束',
    highland: '高原开阔 · 机动受限',
    delta: '三角洲水网 · 桥即要点',
    bridges: '双桥要点 · 一河两桥',
    ring: '环城攻坚 · 四面强攻'
  };
  const DIFF_CN = { easy: '初级', standard: '标准', expert: '专家' };
  // 指令一句话说明（悬停提示 / 激活时展开），帮助玩家判断「这条指令做什么」
  const ORDER_HINT = {
    O01: '移动到目标格，消耗机动点（MP）',
    O02: '待机时自动进入防御姿态（系统托管，无需下令）',
    O03: '对敌方单位开火，目标需情报 ≥2',
    O05: '工兵待机时自动构筑工事（系统托管）',
    O06: '电子战单位待机时自动实施电子压制（系统托管）',
    O09: '补给基地待机时自动派出运输机 / 运输车队为最缺弹药的友军紧急补给（系统托管）',
    O11: '空中编队对目标区实施空袭',
    O12: '火力节点对目标区齐射（打后暴露）',
    O13: '调度天基能力：反卫星 / 迁移覆盖锚点',
    O14: '划定战场遮断区，阻断敌方机动',
    O15: '原地防御并建立防御圈（1CP）：默认半径 2；可改 1 / 3',
    O16: '呼叫战略火箭军：对任意已侦察目标区齐射 3 发常规导弹（2CP · 每局 3 次 · 冷却 2 回合）',
    O17: '投放烟幕（1CP）：遮挡视线、遮蔽区内目标；炮兵打曲射烟幕弹，工兵投发烟手榴弹'
  };

  let G = null;
  let selId = null;
  let pending = null;      // {order, kind, path, targetId}
  let multiSel = [];       // 集群组建的多选集合（单位 id）——《04》§16.15
  let groupMode = false;   // 组建集群模式（v1.33）：点击单位行/地图单位即多选，无需按住 Ctrl/Shift
  let focusMode = false;   // 专注模式：收起侧栏，地图占满视口（v1.19）
  let hover = null;
  let lastEvents = [];
  let lastBriefing = null;
  let overlayKind = 'brief';
  let logLines = [];
  let casualtyLog = [];     // 战损通报（我方损失 / 敌方战果）——《04》§16.16
  let hintDismissed = true;    // 作战目标 / 战术提示默认收起：展开会遮挡西侧部署区
  let coachOff = false;         // 新手指引卡：首回合显示，可关闭并记住（localStorage）
  try { coachOff = window.localStorage.getItem('qf-coach-off') === '1'; } catch (err) { coachOff = false; }
  let legendOpen = false;      // 地图图例默认收起，避免常驻遮挡地图
  let turnSnap = null;         // 本回合开始时的态势快照（支持「重来本回合」）
  let turnSnapLogLen = 0;

  const $ = (s) => document.querySelector(s);
  const el = (tag, cls, txt) => { const n = document.createElement(tag); if (cls) n.className = cls; if (txt !== undefined) n.textContent = txt; return n; };
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

  /* ---------------------------------------------------------------- 启动 */
  function boot() {
    buildStatic();
    showBrief();
    window.__GAME__ = {
      get game() { return G; },
      get state() {
        return {
          phase: G ? G.phase : null, turn: G ? G.turn : null,
          selected: selId, pending: pending ? pending.order : null,
          groupMode: groupMode, multiSel: multiSel.slice(),
          cp: G ? GC.cpPool(G, 'A') - GC.cpSpent(G, 'A') : 0,
          units: G ? G.units.length : 0,
          log: logLines.slice(-5),
          logAll: logLines.slice(),
          events: lastEvents.slice(),
          briefing: lastBriefing,
          fx: fxItems.length,
          fxTotal: fxTotal,
          sound: soundOn(),
          canUndo: !!turnSnap && !!(G && G.phase === 'command'),
          result: G ? G.result : null
        };
      },
      newGame: (opts) => { startGame(opts); },
      showBrief: () => { showBrief(); },
      // 战斗特效（测试与调试钩子）
      fxPreview: (events) => buildFx(events || []).map(it => ({ kind: it.kind, from: it.from || null, to: it.to || it.at || null, dur: Math.round(it.dur), hit: !!it.hit })),
      playFx: (events) => playFx(events || []),
      skipFx: () => skipFx(),
      fxDebug: () => ({
        items: fxItems.map(it => ({ kind: it.kind, from: it.from || null, to: it.to || it.at || null, start: Math.round(it.start || 0), dur: Math.round(it.dur || 0) })),
        elapsed: Math.round(fxTime), total: Math.round(fxTotal),
        paused: !fxPlaying, speed: fxSpeed,
        impacts: impactCount, particles: particles.length, scorch: scorch.length,
        hexSize: hexSize, originX: originX, originY: originY, zoom: cam.zoom, panX: cam.panX, panY: cam.panY,
        cv: (function () { const c = document.querySelector('canvas.map'); return c ? { w: c.width, h: c.height } : null; })()
      }),
      /** 调试：把回放冻结在指定时刻（毫秒），便于逐帧截图检查特效 */
      fxFreeze: (ms) => {
        if (!fxItems.length) return false;
        fxPlaying = false;
        fxTime = clamp(ms, 0, fxTotal + 80);
        if (fxRaf) { cancelAnimationFrame(fxRaf); fxRaf = 0; }
        refreshFxCue();
        draw();
        return true;
      },
      fxStep: (dir) => fxStep(dir),
      /** 调试：地图叠加层（射程圈 / 移动可达预览）最近一次绘制摘要 */
      overlayDebug: () => (lastOverlayInfo ? Object.assign({}, lastOverlayInfo, { cover: coverInfo }) : { cover: coverInfo }),
      selectUnit: (id) => { selId = id; pending = null; const hud0 = $('.maphud'); if (hud0) hud0.innerHTML = ''; render(); },
      toggleGroupMode: () => { groupMode = !groupMode; if (!groupMode) multiSel = []; pending = null; render(); },
      createCluster: () => createClusterFromSelection(),
      casualties: () => casualtyLog.slice(0, 10),
      simulateCasualty: (ev) => { collectCasualties([ev]); render(); },
      pickOrder: (oid) => { pickOrder(oid); },
      clickHex: (q, r) => { onMapClick(q, r); },
      endTurn: () => { doEndTurn(); },
      undoTurn: () => undoTurn(),
      autoPlay: () => {
        if (!G) return 0;
        const orders = GC.aiOrders(G);
        let n = 0;
        for (const o of orders) {
          const u = GC.unitById(G, o.unitId);
          if (!u) continue;
          if (GC.validateOrder(G, u, o).length) continue;
          u.orders = u.orders.filter(x => x.order !== o.order);
          u.orders.push(Object.assign({ unitId: u.id, side: u.side }, o));
          n++;
        }
        return n;
      },
      core: GC,
      // 测试辅助：把己方火力节点直接置为战备（跳过部署期），用于交互回归
      forceReady: () => {
        if (!G) return 0;
        let n = 0;
        G.units.forEach(u => {
          if (u.form === 'C' && u.side === 'A' && u.alive) { u.nodeDeployLeft = 0; u.nodeState = 'ready'; n++; }
        });
        render();
        return n;
      }
    };
  }

  function buildStatic() {
    const app = $('#app');
    app.innerHTML = '';
    app.appendChild(el('header', 'topbar'));
    const main = el('div', 'main');
    main.appendChild(el('aside', 'panel left'));
    const wrap = el('div', 'mapwrap');
    wrap.appendChild(el('canvas', 'map'));
    wrap.appendChild(el('div', 'maphud'));
    wrap.appendChild(el('div', 'maphint'));
    wrap.appendChild(el('div', 'legend'));
    wrap.appendChild(buildMapTools());
    const mm = el('canvas', 'minimap'); mm.width = 180; mm.height = 112; wrap.appendChild(mm);
    wrap.appendChild(el('div', 'maptip'));
    wrap.appendChild(el('div', 'scalebar'));
    main.appendChild(wrap);
    main.appendChild(el('aside', 'panel right'));
    app.appendChild(main);
    app.appendChild(el('footer', 'logbar'));
    app.appendChild(el('div', 'overlay'));

    const cv = document.querySelector('canvas.map');
    cv.addEventListener('mousemove', e => {
      const h = screenToHex(e);
      const k = h ? h.q + ',' + h.r : '';
      if (k !== (hover ? hover.q + ',' + hover.r : '')) { hover = h; draw(); }
      moveTip(e);
    });
    cv.addEventListener('mouseleave', () => { hover = null; hideTip(); draw(); });
    cv.addEventListener('click', e => {
      if (suppressClick) { suppressClick = false; return; }   // 拖拽平移后不触发点击
      if (skipFx()) return;                 // 回放中点击地图 = 跳过
      const h = screenToHex(e); if (h) onMapClick(h.q, h.r);
    });
    cv.addEventListener('contextmenu', e => { e.preventDefault(); cancelPending(); });
    // 滚轮：以光标所在格为锚点缩放（《06》§4.7）
    // 滚轮：每帧合并为一次缩放（连续滚动不再逐事件重绘），手势停住后再按新格径重绘缓存层
    cv.addEventListener('wheel', e => {
      e.preventDefault();
      if (!e.deltaY) return;
      const rect = cv.getBoundingClientRect();
      wheelX = e.clientX - rect.left; wheelY = e.clientY - rect.top;
      wheelFactor *= e.deltaY < 0 ? 1.12 : 1 / 1.12;
      zoomGestureUntil = performance.now() + 220;
      if (!wheelRaf) wheelRaf = requestAnimationFrame(() => {
        wheelRaf = 0;
        const f = wheelFactor; wheelFactor = 1;
        zoomAt(wheelX, wheelY, f);
        clearTimeout(wheelSettle);
        wheelSettle = setTimeout(() => { zoomGestureUntil = 0; draw(); }, 240);
      });
    }, { passive: false });
    // 拖拽平移（任意键按住拖动，超过阈值才算拖拽）
    cv.addEventListener('mousedown', e => {
      drag = { x: e.clientX, y: e.clientY, panX: cam.panX, panY: cam.panY, moved: false };
    });
    window.addEventListener('mousemove', e => {
      if (!drag) return;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (!drag.moved && Math.hypot(dx, dy) < 5) return;
      if (!drag.moved) { drag.moved = true; cv.classList.add('panning'); }
      cam.panX = drag.panX + dx; cam.panY = drag.panY + dy;
      draw();
    });
    window.addEventListener('mouseup', () => {
      if (!drag) return;
      if (drag.moved) { suppressClick = true; setTimeout(() => { suppressClick = false; }, 0); }
      cv.classList.remove('panning');
      drag = null;
    });
    // 小地图：点击直接跳转（不改变缩放档）
    const mmEl = document.querySelector('canvas.minimap');
    if (mmEl) mmEl.addEventListener('click', e => {
      if (!G) return;
      const rect = mmEl.getBoundingClientRect();
      const h = minimapToHex(e.clientX - rect.left, e.clientY - rect.top, rect.width, rect.height);
      if (h) focusHex(h, null);
    });
    // 首次用户手势解锁 Web Audio（浏览器自动播放策略）
    const unlock = () => { if (window.QW_AUDIO) window.QW_AUDIO.unlock(); };
    window.addEventListener('pointerdown', unlock, { once: true });
    window.addEventListener('keydown', unlock, { once: true });
    window.addEventListener('keydown', e => {
      if (e.key === 'Escape') { cancelPending(); }
      if (e.key === 'Enter' && fxItems.length) { skipFx(); return; }   // 跳过战斗回放
      if (fxItems.length) {
        if (e.key === ' ') { e.preventDefault(); fxPlaying = !fxPlaying; fxLast = 0; refreshFxCue(); return; }
        if (e.key === ',' || e.key === '[') { fxStep(-1); return; }
        if (e.key === '.' || e.key === ']') { fxStep(1); return; }
        if (e.key === '-' || e.key === '_') { fxSpeed = fxSpeed === 1 ? 0.5 : fxSpeed === 0.5 ? 2 : 1; refreshFxCue(); return; }
        if (e.key === '+' || e.key === '=') { fxSpeed = fxSpeed === 1 ? 2 : fxSpeed === 2 ? 0.5 : 1; refreshFxCue(); return; }
      }
      if (e.key >= '1' && e.key <= '8') {
        const idx = +e.key - 1;
        if (!G || !selId) return;
        // 集群：1/2/3 = 集群机动 / 集群打击 / 集群区域防御（v1.24 修复：原先对集群 id 调用 legalOrders 会抛错）
        if (GC.clusterById(G, selId)) {
          const cmds = ['CLMOVE', 'CLFIRE', 'CLDEF'];
          if (cmds[idx]) pickClusterCommand(cmds[idx]);
          return;
        }
        const list = GC.legalOrders(G, GC.unitById(G, selId));
        if (list[idx]) pickOrder(list[idx]);
      }
      if (e.key === 'Enter' && pending && pending.path) { confirmPath(); }
      // Tab：切换己方单位并聚焦（QoL）
      if (e.key === 'Tab' && G && G.phase === 'command' && !fxItems.length) { e.preventDefault(); cycleOwnUnit(e.shiftKey ? -1 : 1); }
      // 镜头：方向键 / WASD 平移，+ - 缩放，0 复位，F 聚焦选中单位
      if (G) {
        const pan = 64;
        const k = (e.key || '').toLowerCase();
        if (e.key === 'ArrowLeft' || k === 'a') { cam.panX += pan; draw(); }
        else if (e.key === 'ArrowRight' || k === 'd') { cam.panX -= pan; draw(); }
        else if (e.key === 'ArrowUp' || k === 'w') { cam.panY += pan; draw(); }
        else if (e.key === 'ArrowDown' || k === 's') { cam.panY -= pan; draw(); }
        else if (e.key === '+' || e.key === '=') { zoomAt(cam.W / 2, cam.H / 2, 1.15); }
        else if (e.key === '-' || e.key === '_') { zoomAt(cam.W / 2, cam.H / 2, 1 / 1.15); }
        else if (e.key === '0') { resetCam(); }
        else if (k === 'f' && selId) {
          const u = GC.unitById(G, selId);
          if (u) focusHex(u, null);
          else { const cc = GC.clusterById(G, selId); if (cc) focusHex(GC.clusterStats(G, cc).anchor, null); }
        }
        else if (k === 'g' && G.phase === 'command') { groupMode = !groupMode; if (!groupMode) multiSel = []; pending = null; render(); }
        else if (k === 'z' && G.phase === 'command') { undoTurn(); }
        else if (k === 'h') { hintDismissed = !hintDismissed; drawHint(); }
        else if (k === 'l') { legendOpen = !legendOpen; drawLegend(); }
      }
    });
    window.addEventListener('resize', () => draw());
  }

  /* ---------------------------------------------------------------- 覆盖层 */
  function showOverlay(kind, node) {
    const ov = $('.overlay');
    ov.innerHTML = '';
    ov.className = 'overlay show';
    ov.appendChild(node);
    overlayKind = kind;
  }
  function hideOverlay() { const ov = $('.overlay'); ov.innerHTML = ''; ov.className = 'overlay'; overlayKind = null; }

  function showBrief() {
    const box = el('div', 'modal brief');
    box.appendChild(el('h1', null, '《锋线》OPERATION FRONTLINE'));
    box.appendChild(el('p', 'sub', '现代兵棋推演 · 回合制六角格 · 同时下令 · 战争迷雾'));
    box.appendChild(el('p', 'brief-text',
      '胜负不取决于数值强度，而取决于你把侦察资源投给了哪一个不确定性。'));

    const grid = el('div', 'pick-grid');
    function factionCard(fid, slot) {
      const f = GC.FACTIONS[fid];
      const card = el('div', 'fac-card');
      card.style.setProperty('--fc', f.color);
      card.style.setProperty('--fc2', f.color2);
      card.dataset.fid = fid;
      // 简报必须让「难度 / 战场」在首屏可见：阵营卡只留两行，其余进悬浮提示
      card.title = '短板：' + f.weakness + '\n' + f.doctrine;
      card.appendChild(el('div', 'fac-name', f.name + ' · ' + f.title));
      card.appendChild(el('div', 'fac-desc', '优势：' + f.advantage));
      return card;
    }
    const pWrap = el('div'); pWrap.appendChild(el('h3', 'p', '我方阵营（蓝方）'));
    const pGrid = el('div', 'facs');
    Object.keys(GC.FACTIONS).forEach(id => pGrid.appendChild(factionCard(id, 'p')));
    pWrap.appendChild(pGrid);
    const aWrap = el('div'); aWrap.appendChild(el('h3', 'e', '敌方阵营（红方）'));
    const aGrid = el('div', 'facs');
    Object.keys(GC.FACTIONS).forEach(id => aGrid.appendChild(factionCard(id, 'a')));
    aWrap.appendChild(aGrid);
    // 默认选中项必须可见：否则玩家看不出当前到底是什么配置（《03》§15 简报可追溯）
    pGrid.querySelector('[data-fid="CN"]') && pGrid.querySelector('[data-fid="CN"]').classList.add('sel-p');
    aGrid.querySelector('[data-fid="RF"]') && aGrid.querySelector('[data-fid="RF"]').classList.add('sel-a');
    const diffWrap = el('div', 'diff-wrap'); diffWrap.appendChild(el('h3', null, 'AI 难度'));
    const dGrid = el('div', 'facs diff-grid');
    // 三档难度改的是「决策质量」，不是单位属性（《04》§12.2 / §18 B10）
    [
      ['easy', '初级', '需完全确认坐标才敢开火 · 目标选择粗糙 · 火力节点精度链未闭合也照打'],
      ['standard', '标准', '确认坐标即可交火 · 大多数时候能选中最优目标 · 火力节点要求坐标已确认'],
      ['expert', '专家', '低情报即可判断 · 始终选中最优目标 · 精度链未闭合绝不开火']
    ].forEach(([d, name, desc]) => {
      const c = el('div', 'fac-card diff' + (d === 'standard' ? ' sel' : ''));
      c.dataset.diff = d;
      c.appendChild(el('div', 'fac-name', name));
      c.appendChild(el('div', 'fac-desc', desc));
      dGrid.appendChild(c);
    });
    diffWrap.appendChild(dGrid);

    grid.appendChild(pWrap); grid.appendChild(aWrap); grid.appendChild(diffWrap);
    box.appendChild(grid);

    const scen = el('div', 'scen-pick');
    scen.appendChild(el('h3', null, '战场'));
    // 命题筛选（v1.38）：按《04》§11.1「战术命题」过滤全部战场；「随机战场」从当前筛选集里抽一个
    let curTheme = 'all';
    const chipRow = el('div', 'scen-filter');
    const chipEls = [];
    [['all', '全部']].concat(Object.keys(GC.THEMES).map(k => [k, GC.THEMES[k]])).forEach(([tid, name]) => {
      const chip = el('button', 'theme-chip' + (tid === 'all' ? ' on' : ''), (tid === 'all' ? '✓ ' : '') + name);
      chip.type = 'button';
      chip.dataset.theme = tid;
      chip.title = tid === 'all' ? '显示全部战场' : '只看「' + name + '」命题的战场';
      chip.addEventListener('click', () => { curTheme = tid; applyTheme(); });
      chipRow.appendChild(chip);
      chipEls.push(chip);
    });
    scen.appendChild(chipRow);
    const sGrid = el('div', 'facs');
    const scenCards = [];
    let firstScen = true;
    Object.keys(GC.SCENARIOS).forEach(sid => {
      const s = GC.SCENARIOS[sid];
      const c = el('div', 'fac-card' + (firstScen ? ' sel-scen' : ''));
      firstScen = false;
      c.dataset.scen = sid;
      c.title = s.brief;
      c.appendChild(el('div', 'fac-name', s.name + ' · ' + s.width + '×' + s.height));
      const objTxt = s.objectiveText ? (' · ' + s.objectiveText) : '';
      c.appendChild(el('div', 'fac-desc dim', s.maxTurns + ' 回合 · ' + s.vpCount + ' 控制点 · ' + LAYOUT_CN[s.layout || 'corridor'] + objTxt));
      const tags = (s.themes || []).map(k => GC.THEMES[k]).filter(Boolean);
      if (tags.length) c.appendChild(el('div', 'fac-tags', tags.join(' · ')));
      sGrid.appendChild(c);
      scenCards.push(c);
    });
    // 随机战场卡：不带 data-scen，与固定战场区分；选中后进入战场时抽签
    const rndCard = el('div', 'fac-card scen-random');
    rndCard.dataset.random = '1';
    const rndDesc = el('div', 'fac-desc dim', '');
    rndCard.appendChild(el('div', 'fac-name', '随机战场'));
    rndCard.appendChild(rndDesc);
    sGrid.appendChild(rndCard);
    scen.appendChild(sGrid);
    box.appendChild(scen);
    function poolIds() { return GC.scenariosByTheme(curTheme); }
    function applyTheme() {
      const ids = poolIds();
      chipEls.forEach(ch => {
        const on = ch.dataset.theme === curTheme;
        ch.classList.toggle('on', on);
        ch.setAttribute('aria-pressed', on ? 'true' : 'false');
        ch.textContent = (on ? '✓ ' : '') + (ch.dataset.theme === 'all' ? '全部' : GC.THEMES[ch.dataset.theme]);
      });
      scenCards.forEach(c => { c.style.display = ids.indexOf(c.dataset.scen) >= 0 ? '' : 'none'; });
      // 候选不足 2 个时随机没有意义；当前选中的战场被筛掉时改选第一个可见的
      rndCard.style.display = ids.length >= 2 ? '' : 'none';
      const sel = box.querySelector('.fac-card.sel-scen');
      const selVisible = sel && (sel === rndCard ? ids.length >= 2 : sel.style.display !== 'none');
      if (!selVisible) {
        box.querySelectorAll('.fac-card.sel-scen').forEach(c => c.classList.remove('sel-scen'));
        const first = scenCards.find(c => c.style.display !== 'none');
        if (first) first.classList.add('sel-scen');
      }
      const scope = curTheme === 'all' ? '全部' : '「' + GC.THEMES[curTheme] + '」';
      rndDesc.textContent = '从' + scope + ' ' + ids.length + ' 个战场中随机抽一个';
      rndCard.title = '进入战场时从' + scope + ' ' + ids.length + ' 个战场里等概率抽一个';
      refreshSum();
    }
    // 配置摘要：让玩家在任何时刻都看得见当前选择（难度/战场是本轮 v1.6 的重点）
    const cfgSum = el('div', 'cfg-sum');
    function refreshSum() {
      const p = box.querySelector('.fac-card.sel-p');
      const a = box.querySelector('.fac-card.sel-a');
      const d = box.querySelector('.fac-card.diff.sel');
      const sc = box.querySelector('.fac-card.sel-scen');
      const isRnd = !!(sc && sc.dataset.random);
      const scn = sc && sc.dataset.scen ? GC.SCENARIOS[sc.dataset.scen] : null;
      cfgSum.innerHTML = '';
      const add = (k, v) => {
        const sp = el('span', 'cs-item');
        sp.appendChild(el('b', null, k));
        sp.appendChild(document.createTextNode(' ' + v));
        cfgSum.appendChild(sp);
      };
      add('我方', p ? GC.FACTIONS[p.dataset.fid].name : '—');
      add('敌方', a ? GC.FACTIONS[a.dataset.fid].name : '—');
      add('AI 难度', d ? (DIFF_CN[d.dataset.diff] || d.dataset.diff) : '—');
      const scTags = scn ? (scn.themes || []).map(k => GC.THEMES[k]).filter(Boolean).join(' / ') : '';
      add('战场', scn ? (scn.name + '（' + scn.width + '×' + scn.height + ' · ' + scn.maxTurns + ' 回合' + (scTags ? ' · ' + scTags : '') + '）') : isRnd ? ('随机（' + poolIds().length + ' 选 1）') : '—');
    }
    applyTheme();
    const foot = el('div', 'modal-foot');
    const btn = el('button', 'primary', '进入战场');
    btn.addEventListener('click', () => {
      const p = document.querySelector('.facs .fac-card.sel-p');
      const a = document.querySelector('.facs .fac-card.sel-a');
      const d = document.querySelector('.fac-card.diff.sel') ;
      const sc = document.querySelector('.fac-card.sel-scen');
      const picked = sc && sc.dataset.scen ? sc.dataset.scen : GC.pickRandomScenario(curTheme, Math.random());
      startGame({
        playerFaction: p ? p.dataset.fid : 'CN',
        aiFaction: a ? a.dataset.fid : 'RF',
        aiDifficulty: d ? d.dataset.diff : 'standard',
        scenario: picked || 'S1',
        seed: 20261129
      });
    });
    foot.appendChild(btn);
    // 十三阵营 × 双方 + 十八战场：内容可滚动，配置摘要与「进入战场」吸底常驻（v1.39）
    const bar = el('div', 'brief-bar');
    bar.appendChild(cfgSum);
    bar.appendChild(foot);
    box.appendChild(bar);
    showOverlay('brief', box);

    // 选择交互
    box.addEventListener('click', e => {
      const card = e.target.closest('.fac-card');
      if (!card) return;
      if (card.dataset.diff) {
        box.querySelectorAll('.fac-card.diff').forEach(c => c.classList.remove('sel'));
        card.classList.add('sel');
        refreshSum();
        return;
      }
      if (card.dataset.scen || card.dataset.random) {
        box.querySelectorAll('.fac-card.sel-scen').forEach(c => c.classList.remove('sel-scen'));
        card.classList.add('sel-scen');
        refreshSum();
        return;
      }
      const fid = card.dataset.fid;
      const isP = card.closest('.facs') === pGrid;
      if (isP) { pGrid.querySelectorAll('.fac-card').forEach(c => c.classList.remove('sel-p')); card.classList.add('sel-p'); }
      else { aGrid.querySelectorAll('.fac-card').forEach(c => c.classList.remove('sel-a')); card.classList.add('sel-a'); }
      refreshSum();
    });
  }

  function startGame(opts) {
    G = GC.createGame(opts || {});
    selId = null; pending = null; logLines = []; multiSel = []; groupMode = false; casualtyLog = [];
    hintDismissed = true; legendOpen = false; turnSnap = null; turnSnapLogLen = 0;
    const hud0 = $('.maphud'); if (hud0) hud0.innerHTML = '';
    scorch.length = 0; particles.length = 0; resetLayers();
    cam.zoom = 1; cam.panX = 0; cam.panY = 0;
    showOverlay('deploy', buildDeployBox());
    render();
  }

  function buildDeployBox() {
    const box = el('div', 'modal deploy');
    box.appendChild(el('h2', null, '战斗部署'));
    box.appendChild(el('p', 'sub', GC.FACTIONS[G.playerFaction].name + ' 军 vs ' + GC.FACTIONS[G.aiFaction].name + ' 军 · ' + GC.SCENARIOS[G.scenario.id].brief));
    const cols = el('div', 'deploy-cols');
    [['A', G.playerFaction], ['B', G.aiFaction]].forEach(([side, fid]) => {
      const c = el('div', 'deploy-col');
      c.appendChild(el('h3', null, (side === 'A' ? '我方 ' : '敌方 ') + GC.FACTIONS[fid].name + ' 编成'));
      const ul = el('ul', 'force-list');
      const counts = {};
      G.units.filter(u => u.side === side).forEach(u => { counts[u.uid] = (counts[u.uid] || 0) + 1; });
      Object.keys(counts).forEach(uid => {
        const li = el('li');
        li.appendChild(el('span', 'fn', GC.UNITS[uid].name));
        li.appendChild(el('span', 'fq', '×' + counts[uid]));
        ul.appendChild(li);
      });
      c.appendChild(ul);
      cols.appendChild(c);
    });
    box.appendChild(cols);
    const foot = el('div', 'modal-foot');
    const btn = el('button', 'primary', '开始推演');
    btn.addEventListener('click', () => {
      GC.startBattle(G);
      hideOverlay();
      focusOwnDeploy();            // 开局镜头：框住己方部署区与最近的控制点
      const first = GC.aliveUnits(G, 'A').filter(u => u.role !== 'airbase' && u.form !== 'C')[0];
      selId = first ? first.id : null;      // 开局即选中第一个可行动单位，让指令坞可见
      logLines.push('部署完成：我方 ' + GC.aliveUnits(G, 'A').length + ' 个单位进入阵地，敌方集结区已在图上标出');
      snapshotTurn();              // 记录回合开始态势，支持「重来本回合」
      render();
    });
    foot.appendChild(btn);
    box.appendChild(foot);
    return box;
  }

  /* ---------------------------------------------------------------- 回合快照 / 镜头辅助 */
  /** 深拷贝战场状态：G 内含 Map / Set（地图格、已探索集合），不能用 JSON 序列化 */
  function cloneDeep(v) {
    if (v === null || typeof v !== 'object') return v;
    if (v instanceof Map) { const m = new Map(); v.forEach((val, k) => m.set(k, cloneDeep(val))); return m; }
    if (v instanceof Set) { const s = new Set(); v.forEach(x => s.add(cloneDeep(x))); return s; }
    if (Array.isArray(v)) return v.map(cloneDeep);
    const o = {};
    for (const k in v) { if (Object.prototype.hasOwnProperty.call(v, k)) o[k] = cloneDeep(v[k]); }
    return o;
  }
  /** 记录本回合（指挥阶段）开始时的态势基线 */
  function snapshotTurn() {
    if (!G || G.phase !== 'command' || G.result) { turnSnap = null; turnSnapLogLen = 0; return; }
    turnSnap = cloneDeep(G);
    turnSnapLogLen = logLines.length;
  }
  /** 重来本回合（Z）：恢复指挥官本回合下达全部指令之前的态势 */
  function undoTurn() {
    if (!G || G.phase !== 'command' || !turnSnap) return false;
    G = cloneDeep(turnSnap);
    logLines = logLines.slice(0, turnSnapLogLen);
    selId = null; pending = null; multiSel = []; groupMode = false;
    const hud = $('.maphud'); if (hud) hud.innerHTML = '';
    hideTip();
    render();
    flash('已恢复至本回合开始时的态势');
    return true;
  }
  /** 开局镜头：框住「己方部署区 + 最近的控制点」，并放大到便于辨认棋子的档位 */
  function focusOwnDeploy() {
    if (!G) return;
    const own = GC.aliveUnits(G, 'A');
    if (!own.length) { resetCam(); return; }
    let sx = 0, sy = 0;
    own.forEach(u => { const p = GC.hexToPixel(u, 1); sx += p.x; sy += p.y; });
    sx /= own.length; sy /= own.length;
    // 包围盒（世界坐标，格径 = 1）：己方单位 + 离己方质心最近的控制点
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    const grow = (p, pad) => { x0 = Math.min(x0, p.x - pad); y0 = Math.min(y0, p.y - pad); x1 = Math.max(x1, p.x + pad); y1 = Math.max(y1, p.y + pad); };
    own.forEach(u => grow(GC.hexToPixel(u, 1), 1.2));
    let best = null, bd = Infinity;
    (G.scenario.vps || []).forEach(v => { const p = GC.hexToPixel(v, 1); const d = Math.hypot(p.x - sx, p.y - sy); if (d < bd) { bd = d; best = p; } });
    if (best) grow(best, 1.6);
    cam.zoom = 1;
    computeLayout();
    // 留出顶部工具条与底部比例尺的位置；放大档位限制在 1.15–1.35，兼顾可读与全局
    const insetX = 28, insetT = 62, insetB = 46;
    const availW = Math.max(200, cam.W - insetX * 2), availH = Math.max(160, cam.H - insetT - insetB);
    const fit = Math.min(availW / ((x1 - x0) * cam.base), availH / ((y1 - y0) * cam.base));
    cam.zoom = clamp(fit, 1.15, 1.35);
    computeLayout();
    const c = camCentered(cam.W, cam.H, hexSize);
    cam.panX = cam.W / 2 - (c.ox + (x0 + x1) / 2 * hexSize);
    cam.panY = insetT + availH / 2 - (c.oy + (y0 + y1) / 2 * hexSize);
    clampPan();
    computeLayout();
    draw();
  }
  /** Tab：按单位编号顺序切换己方单位并聚焦 */
  function cycleOwnUnit(dir) {
    if (!G || G.phase !== 'command') return;
    const list = GC.aliveUnits(G, 'A');
    if (!list.length) return;
    let idx = list.findIndex(u => u.id === selId);
    idx = (idx + (dir || 1) + list.length) % list.length;
    selId = list[idx].id; pending = null;
    render();
    focusHex(list[idx], null);
  }

  /** 战场评价区块（六维度 + S/A/B/C）：复盘与战报共用；近似口径与封顶原因随区块展示 */
  function buildRatingBox(ev) {
    if (!ev || !ev.dims) return el('div');
    const box = el('div', 'rating');
    const head = el('div', 'rating-head');
    head.appendChild(el('div', 'rating-grade g-' + ev.grade, ev.grade));
    const ht = el('div', 'rating-ht');
    ht.appendChild(el('div', 'rating-title', '战场评价'));
    ht.appendChild(el('div', 'rating-total', '总分 ' + ev.total + ' / ' + ev.max + ' · 五维度各 0–5 分'));
    head.appendChild(ht);
    box.appendChild(head);
    const dims = el('div', 'rating-dims');
    ev.dims.forEach(d => {
      const row = el('div', 'rating-dim');
      row.appendChild(el('div', 'rating-name', d.name));
      const pips = el('div', 'rating-pips');
      pips.setAttribute('role', 'img');
      pips.setAttribute('aria-label', d.name + ' ' + d.score + ' / 5 分');
      for (let i = 0; i < 5; i++) pips.appendChild(el('i', i < d.score ? 'on' : ''));
      row.appendChild(pips);
      row.appendChild(el('div', 'rating-score', d.score + '/5'));
      row.appendChild(el('div', 'rating-text', d.text));
      dims.appendChild(row);
    });
    box.appendChild(dims);
    const notes = [];
    if (ev.capped === 'loss') notes.push('战败封顶 C 级。');
    else if (ev.capped === 'draw') notes.push('平局按 C 级评级结算。');
    else if (ev.capped === 'unfinished') notes.push('对局尚未结束，暂按 C 级显示。');
    if (ev.sBlocked === 'loss_ratio') notes.push('S 级另需损失比 ≤ 40%（己方降档 ÷ 敌方降档）。');
    notes.push('情报效率维度已移除：侦察全自动且免费，该维度没有可操作抓手（v1.47）。');
    notes.push('档位按 AI 自对弈分位数校准。');
    box.appendChild(el('div', 'rating-note', notes.join('')));
    return box;
  }
  function showDebrief() {
    const box = el('div', 'modal debrief');
    const r = G.result;
    const title = r.winner === 'A' ? '任务达成' : r.winner === 'B' ? '任务失败' : '平局';
    box.appendChild(el('h2', 'result ' + (r.winner === 'A' ? 'win' : r.winner === 'B' ? 'lose' : 'draw'), title));
    box.appendChild(el('p', 'sub', r.reason + ' · 共 ' + G.roundsPlayed + ' 回合'));
    const s = GC.score(G);
    const grid = el('div', 'stat-grid');
    [['控制点', s.A + ' : ' + s.B], ['存活单位', s.surviveA + ' : ' + s.surviveB], ['我方损失', G.units.filter(u => u.side === 'A' && !u.alive).length + ' / ' + G.units.filter(u => u.side === 'A').length], ['敌方损失', G.units.filter(u => u.side === 'B' && !u.alive).length + ' / ' + G.units.filter(u => u.side === 'B').length]]
      .forEach(([k, v]) => { const d = el('div', 'stat'); d.appendChild(el('div', 'sv', v)); d.appendChild(el('div', 'sk', k)); grid.appendChild(d); });
    box.appendChild(grid);
    box.appendChild(buildRatingBox(GC.evaluateBattle(G)));
    const foot = el('div', 'modal-foot');
    const b1 = el('button', 'primary', '查看战报');
    b1.addEventListener('click', () => showReport());
    const b2 = el('button', '', '返回简报');
    b2.addEventListener('click', () => { G = null; showBrief(); render(); });
    foot.appendChild(b1); foot.appendChild(b2);
    box.appendChild(foot);
    showOverlay('debrief', box);
  }

  function showReport() {
    const rep = GC.buildReport(G);
    const box = el('div', 'modal report');
    box.appendChild(el('h2', null, '战后复盘 · ' + rep.scenario));
    box.appendChild(el('p', 'sub', rep.factions.player + ' vs ' + rep.factions.ai + ' · 难度 ' + (DIFF_CN[rep.difficulty] || rep.difficulty) + ' · ' + rep.turns + ' 回合 · ' + rep.reason));
    box.appendChild(buildRatingBox(rep.rating || GC.evaluateBattle(G)));
    const kn = el('div', 'keynodes');
    kn.appendChild(el('h3', null, '关键决策节点'));
    const ul = el('ul');
    if (!rep.keyNodes.length) ul.appendChild(el('li', 'dim', '本局无显著节点'));
    rep.keyNodes.forEach((k, i) => {
      const li = el('li');
      li.appendChild(el('span', 'kn-i', '#' + (i + 1)));
      li.appendChild(el('span', 'kn-t', 'T' + k.turn + ' ' + (k.side === 'A' ? '我方' : '敌方') + '：' + k.text));
      ul.appendChild(li);
    });
    kn.appendChild(ul);
    box.appendChild(kn);
    const tl = el('div', 'timeline');
    tl.appendChild(el('h3', null, '推演时间线'));
    const tlBox = el('div', 'tl-box');
    rep.timeline.forEach(t => {
      const turnBox = el('div', 'tl-turn');
      turnBox.appendChild(el('div', 'tl-head', '第 ' + t.turn + ' 回合'));
      t.lines.forEach(l => {
        const row = el('div', 'tl-line' + (l.key ? ' key' : ''));
        row.appendChild(el('span', 'tl-side', l.side === 'A' ? '我' : '敌'));
        row.appendChild(el('span', 'tl-text', l.text));
        tlBox.appendChild(row);
      });
      tl.appendChild(turnBox);
    });
    tl.appendChild(tlBox);
    box.appendChild(tl);
    const foot = el('div', 'modal-foot');
    const b = el('button', 'primary', '关闭');
    b.addEventListener('click', () => { hideOverlay(); showDebrief(); });
    foot.appendChild(b);
    box.appendChild(foot);
    showOverlay('report', box);
    const ov = $('.overlay');
    if (ov) ov.scrollTop = 0;
  }

  /* ---------------------------------------------------------------- 交互 */
  /** 天基调度：反卫星（直接下达）或迁移锚点（进入选点模式） */
  function submitSpaceCmd(sub, cardId, targetCardId) {
    const order = { order: 'O13', sub: sub };
    if (sub === 'ASAT') order.targetCardId = targetCardId;
    else order.cardId = cardId;
    const res = GC.submitOrder(G, selId, order);
    if (!res.ok) { flash(res.errors[0]); return; }
    logLines.push('已下达：天基调度 ' + (sub === 'ASAT' ? '反卫星打击 → ' + targetCardId : '覆盖调整 → ' + cardId));
    render();
  }
  function beginAnchorPick(cardId) {
    pending = { order: 'O13', kind: 'anchor_pick', sub: 'SET_ANCHOR', cardId: cardId };
    flash('点击地图选择新的覆盖锚点');
    render();
  }

  /** 进入空袭瞄准（O11）：选编队 → 选目标区 → 绕飞/强行突入
   *  mission 缺省时取机型默认任务；突防方式默认由系统自动选择（高级选项可改） */
  function beginAirStrike(formationId, mission) {
    const base = GC.unitById(G, selId);
    if (!base || base.role !== 'airbase') { flash('请先选择空中基地'); return; }
    const f = GC.formationsOf(G, base.side, base.id).find(x => x.id === formationId);
    const allowed = f ? GC.formationMissions(f) : ['strike'];
    const def = mission && allowed.indexOf(mission) >= 0 ? mission
      : (allowed.indexOf(GC.airKindInfo(f).defaultMission) >= 0 ? GC.airKindInfo(f).defaultMission : allowed[0]);
    pending = { order: 'O11', kind: 'air_fire', formationId: formationId, targetHex: null, detour: null, detourMode: false, forceEntry: false, mission: def, standOff: false, manualPen: false };
    render();
  }

  /** 直接下达系统推荐（单条） */
  function execAirPlan(plan) {
    if (!plan || !plan.order) { flash('该机型暂无可执行任务'); return; }
    const res = GC.submitOrder(G, plan.baseId, plan.order);
    if (!res.ok) { flash(res.errors[0]); return; }
    const mname = (GC.K.AIR_MISSION[plan.mission] || {}).name || plan.mission;
    logLines.push('已下达（推荐）：' + plan.name + ' ' + mname + ' → (' + plan.targetHex.q + ',' + plan.targetHex.r + ') ' + plan.modeLabel);
    render();
  }
  /** 一键执行全部推荐 */
  function doAutoAir() {
    if (G.phase !== 'command') { flash('仅指挥阶段可下达'); return; }
    const r = GC.autoAirOrders(G, 'A');
    if (r.submitted.length) {
      r.submitted.forEach(p => {
        const mname = (GC.K.AIR_MISSION[p.mission] || {}).name || p.mission;
        logLines.push('已下达（推荐）：' + p.name + ' ' + mname + ' → (' + p.targetHex.q + ',' + p.targetHex.r + ') ' + p.modeLabel);
      });
    }
    if (!r.submitted.length) {
      const why = r.skipped.length ? r.skipped[0].reason : '没有可用编队';
      flash('未下达任何任务：' + why);
    } else if (r.skipped.length) {
      flash('已下达 ' + r.submitted.length + ' 条；' + r.skipped.length + ' 条未执行（' + r.skipped[0].reason + '）');
    }
    render();
  }

  /** 空中基地瞄准确认条 */
  function renderAirConfirm() {
    const hud = $('.maphud');
    if (!hud) return;
    hud.innerHTML = '';
    const base = GC.unitById(G, selId);
    const f = GC.formationsOf(G, base.side, base.id).find(x => x.id === pending.formationId);
    if (!base || !f) return;
    const box = el('div', 'hud-box node-confirm');
    const scoutedOps = GC.airScoutedOps(G, base.side);
    if (!pending.targetHex) {
      box.appendChild(el('span', null, '选择目标区域（虚线圆为编队覆盖范围）' + (scoutedOps ? '；已侦查区域可作战，未知区域可侦察' : '')));
      const cancel = el('button', 'sm', '取消');
      cancel.addEventListener('click', e => { e.stopPropagation(); cancelPending(); });
      box.appendChild(cancel);
      hud.appendChild(box);
      return;
    }
    const dist = GC.hdist(base, pending.targetHex);
    const detourLen = pending.detour ? pending.detour.length : 0;
    const pathLen = pending.detour ? detourLen : dist;
    // 油料口径：中美为常规的 1/3（所有轰炸选项一致，含防区外投弹与绕飞）
    const fuelFactor = f.fuelFactor || 1;
    const fuelCost = Math.ceil(pathLen * 2 * GC.K.AIR.fuelPerHex * fuelFactor);
    const detected = GC.threatMap(G, base.side, true);
    const inThreat = detected.has(pending.targetHex.q + ',' + pending.targetHex.r);
    const prof = GC.airProfile(G, base.side);
    const mission = pending.mission || 'strike';
    const info = el('div', 'nc-info');
    const zoneTxt = f.zone === 'global' ? '全域（半径不限）' : GC.airZoneName(prof) + '（半径 ' + f.radius + ' hex）' +
      (scoutedOps ? '；已侦查区域可作战，未知区域可侦察' : '');
    info.appendChild(el('div', 'nc-line', '目标 (' + pending.targetHex.q + ',' + pending.targetHex.r + ')　距离 ' + dist + ' / ' + zoneTxt));
    info.appendChild(el('div', 'nc-line dim', '空军能力：' + prof.label + (f.stealth ? '（本编队隐身）' : '')));
    info.appendChild(el('div', 'nc-line', '油料消耗 ' + fuelCost + '（基地余 ' + base.airBase.fuel + '）' + (fuelFactor !== 1 ? '　含 ' + fuelFactor.toFixed(2) + ' 油耗系数' : '') + (pending.detour ? '　绕飞 ' + detourLen + ' 格' : '')));
    info.appendChild(el('div', 'nc-line', '作用半径 ' + (f.blast || GC.K.AIR.airBlast) + ' hex' + (f.strategic ? '（战略隐身轰炸机 · 大规模高强度）' : '')));
    // 预警机能力（《04》§16.18；v1.34：探测扩程 + 双机组无缝轮换）
    if (f.awacs && f.aew) {
      const a = f.aew;
      const crews = f.awacsCrews || 1;
      info.appendChild(el('div', 'nc-line', '预警机：' + a.name + '　探测 ' + a.detect + ' hex　滞空 ' + f.awacsTurnsLeft + '/' + a.endurance + ' 回合' +
        (crews > 1 ? '　' + crews + ' 机组轮换（第 ' + ((f.awacsCrew || 0) + 1) + ' 机组当班）' : '')));
      info.appendChild(el('div', 'nc-line dim', '活动范围：' + (a.area === 'global' ? '全域（可在对方防空火力外巡逻）' : (scoutedOps ? '己方控制区域；已侦查区域可作战、未知区域可侦察' : '仅己方控制区域')) +
        (crews > 1 ? '　轮换值守：当班机组滞空耗尽即由备份机组无缝接替，全天候全时段不空窗' : '') +
        '　抗干扰 ' + Math.round(a.jam * 100) + '%　护航：' + (a.escort === 'stealth' ? '隐身护航机' : '普通护航机') +
        '　反制：' + (a.sead === 'full' ? '完全压制敌方防空' : '部分压制')));
    }
    info.appendChild(el('div', 'nc-line' + (inThreat ? 'warn' : 'ok'), inThreat ? '目标位于已知敌方防空区' : '目标不在已知防空区'));
    // 机型与职能（v1.32）：一眼看清这架飞机能干什么
    const kinfo = GC.airKindInfo(f);
    info.appendChild(el('div', 'nc-line', '机型：' + kinfo.label + '（' + kinfo.roles.join(' / ') + '）'));
    // 制空权影响
    const sup = GC.airSuperiority(G);
    if (sup.holder !== 'none') {
      info.appendChild(el('div', 'nc-line ' + (sup.holder === 'A' ? 'ok' : 'warn'),
        sup.holder === 'A' ? '我方掌握制空权（' + sup.A + ' : ' + sup.B + '）：本次出击损失减少' : '敌方掌握制空权（' + sup.A + ' : ' + sup.B + '）：本次出击额外损失'));
    }
    // 任务类型：全任务列出，本机型不可执行的置灰并给出原因
    const allowed = GC.formationMissions(f);
    const mRow = el('div', 'nc-line');
    mRow.appendChild(el('span', null, '任务：'));
    Object.keys(GC.K.AIR_MISSION).filter(m => m !== 'auto').forEach(mid => {
      const can = allowed.indexOf(mid) >= 0;
      const label = (GC.K.AIR_MISSION[mid] || {}).name || mid;
      // 用 chosen 而非 primary：primary 是「下达」按钮的专属样式，不能复用
      const mb = el('button', 'sm' + (mission === mid ? ' chosen' : '') + (can ? '' : ' off'), label);
      if (!can) { mb.disabled = true; mb.title = (f.name || '') + '（' + kinfo.label + '）不可执行「' + label + '」'; }
      else mb.addEventListener('click', e => { e.stopPropagation(); pending.mission = mid; renderAirConfirm(); });
      mRow.appendChild(mb);
    });
    info.appendChild(mRow);
    const mInfo = GC.K.AIR_MISSION[mission];
    if (mInfo) info.appendChild(el('div', 'nc-line dim', mInfo.desc));
    // 突防方式：默认系统自动；勾选「手动配置突防」后展开绕飞 / 防区外 / 强行突入
    const autoMode = inThreat ? (f.standOff ? 'standOff' : 'force') : 'direct';
    const autoLabel = { direct: '直线突入', standOff: '防区外投弹（不进敌方防空圈，完全不受拦截）', force: '强行突入（承受敌方防空拦截）' }[autoMode];
    const penLine = el('label', 'nc-check');
    const pcb = el('input'); pcb.type = 'checkbox';
    pcb.checked = !!pending.manualPen;
    pcb.addEventListener('change', e => {
      pending.manualPen = e.target.checked;
      if (!e.target.checked) { pending.detour = null; pending.detourMode = false; pending.standOff = false; pending.forceEntry = false; }
      renderAirConfirm(); draw();
    });
    penLine.appendChild(pcb);
    penLine.appendChild(el('span', null, '手动配置突防（高级）'));
    info.appendChild(penLine);
    if (!pending.manualPen) {
      info.appendChild(el('div', 'nc-line ' + (inThreat ? 'warn' : 'ok'), '突防方式（系统自动）：' + autoLabel));
    } else {
      const disLine = el('label', 'nc-check');
      const cb = el('input'); cb.type = 'checkbox';
      cb.checked = pending.detourMode;
      cb.addEventListener('change', e => { pending.detourMode = e.target.checked; if (!e.target.checked) pending.detour = null; renderAirConfirm(); draw(); });
      disLine.appendChild(cb);
      disLine.appendChild(el('span', null, '绕飞' + (pending.detourMode ? '（继续点击格子指定路径）' : '')));
      info.appendChild(disLine);
      if (f.standOff) {
        const sLine = el('label', 'nc-check');
        const sb = el('input'); sb.type = 'checkbox';
        sb.checked = pending.standOff;
        sb.addEventListener('change', e => { pending.standOff = e.target.checked; pending.detourMode = false; pending.detour = null; renderAirConfirm(); });
        sLine.appendChild(sb);
        sLine.appendChild(el('span', null, '防区外投弹（不进敌方防空圈，本次完全不受拦截）'));
        info.appendChild(sLine);
      }
      if (inThreat) {
        const fLine = el('label', 'nc-check');
        const fb = el('input'); fb.type = 'checkbox';
        fb.checked = pending.forceEntry;
        fb.addEventListener('change', e => { pending.forceEntry = e.target.checked; renderAirConfirm(); });
        fLine.appendChild(fb);
        fLine.appendChild(el('span', null, '强行突入（必选）'));
        info.appendChild(fLine);
      }
    }
    box.appendChild(info);
    const mName = (GC.K.AIR_MISSION[mission] || {}).name || '空袭';
    const okBtn = el('button', 'primary sm', '下达' + mName);
    okBtn.addEventListener('click', e => {
      e.stopPropagation();
      const order = { order: 'O11', formationId: pending.formationId, targetHex: pending.targetHex };
      if (mission !== 'strike') order.mission = mission;
      let penTxt = '';
      if (pending.manualPen) {
        if (pending.detour && pending.detour.length) { order.detour = pending.detour; penTxt = ' 绕飞'; }
        if (pending.forceEntry) { order.forceEntry = true; penTxt += ' 强行突入'; }
        if (pending.standOff) { order.standOff = true; penTxt += ' 防区外投弹'; }
      } else {
        if (autoMode === 'standOff') { order.standOff = true; penTxt = ' 防区外投弹'; }
        if (autoMode === 'force') { order.forceEntry = true; penTxt = ' 强行突入'; }
      }
      const res = GC.submitOrder(G, selId, order);
      if (!res.ok) { flash(res.errors[0]); return; }
      logLines.push('已下达：' + f.name + ' ' + mName + ' (' + pending.targetHex.q + ',' + pending.targetHex.r + ')' + penTxt);
      pending = null;
      render();
    });
    const noBtn = el('button', 'sm', '取消');
    noBtn.addEventListener('click', e => { e.stopPropagation(); cancelPending(); });
    box.appendChild(okBtn); box.appendChild(noBtn);
    hud.appendChild(box);
  }

  function onMapClick(q, r) {
    if (!G || G.phase !== 'command') return;
    const own = GC.unitAt(G, q, r);
    if (pending && pending.kind === 'anchor_pick') {
      const order = { order: 'O13', sub: 'SET_ANCHOR', cardId: pending.cardId, anchorHex: { q, r } };
      const res = GC.submitOrder(G, selId, order);
      if (!res.ok) { flash(res.errors[0]); return; }
      logLines.push('已下达：天基调度，覆盖中心调整至 (' + q + ',' + r + ')');
      pending = null;
      render();
      return;
    }
    if (pending && pending.kind === 'air_fire') {
      const base = GC.unitById(G, selId);
      if (!base || base.role !== 'airbase') { cancelPending(); return; }
      if (pending.detourMode) {
        if (!pending.detour) pending.detour = [];
        pending.detour.push({ q, r });
        draw(); renderAirConfirm();
        return;
      }
      pending.targetHex = { q, r };
      draw(); renderAirConfirm();
      return;
    }
    if (pending && pending.kind === 'ew_target') {
      // 区域电子压制：目标格须落在本方单位视野内（v1.27）
      const u = GC.unitById(G, selId);
      if (!u) { cancelPending(); return; }
      const vr = GC.effectiveVision(G, u);
      if (GC.hdist(u, { q, r }) > vr) { flash('目标区超出本方视野（' + Math.round(vr) + ' hex）'); return; }
      const res = GC.submitOrder(G, selId, { order: 'O06', sub: 'EW', targetHex: { q, r } });
      if (!res.ok) { flash(res.errors[0]); return; }
      logLines.push('已下达：' + u.name + ' 在 (' + q + ',' + r + ') 地域实施电子压制');
      pending = null;
      render();
      return;
    }
    if (pending && pending.kind === 'interdict') {
      const base = GC.unitById(G, selId);
      if (!base || base.role !== 'airbase') { cancelPending(); return; }
      pending.targetHex = { q, r };
      draw();
      renderInterdictConfirm();
      return;
    }
    if (pending && pending.kind === 'cluster_move') {
      const c = GC.clusterById(G, selId);
      if (!c) { cancelPending(); return; }
      const res = GC.clusterMove(G, c, { q, r });
      if (!res.ok) { flash(res.errors[0]); return; }
      logLines.push('已下达：集群 ' + c.id + ' 机动至 (' + q + ',' + r + ')（回合结算时执行）');
      pending = null;
      const hud = $('.maphud'); if (hud) hud.innerHTML = '';
      render();
      return;
    }
    if (pending && pending.kind === 'cluster_fire') {
      const c = GC.clusterById(G, selId);
      if (!c) { cancelPending(); return; }
      const tgt = findVisibleEnemy(q, r);
      if (!tgt) { flash('请选择情报等级 ≥2 的敌方单位'); return; }
      const res = GC.clusterAttack(G, c, tgt.id);
      if (!res.ok) { flash(res.errors[0]); return; }
      logLines.push('已下达：集群 ' + c.id + ' 对 ' + tgt.name + ' 实施合力打击（回合结算时执行）');
      pending = null;
      const hud = $('.maphud'); if (hud) hud.innerHTML = '';
      render();
      return;
    }
    if (pending && pending.kind === 'rocket_support') {
      const hq = GC.unitById(G, selId);
      if (!hq || hq.uid !== GC.K.ROCKET_SUPPORT.callerUid) { cancelPending(); return; }
      if (!G.map.cells.has(q + ',' + r)) { flash('目标格不在地图内'); return; }
      pending.targetHex = { q, r };
      draw();
      renderRocketConfirm();
      return;
    }
    if (pending && pending.kind === 'smoke') {
      // v1.48：烟幕投放（炮兵曲射 / 工兵手榴弹），合法性由引擎 validateOrder 统一判定
      const u = GC.unitById(G, selId);
      if (!u || !GC.smokeCapable(u)) { cancelPending(); return; }
      const res = GC.submitOrder(G, selId, { order: 'O17', targetHex: { q, r } });
      if (!res.ok) { flash(res.errors[0]); return; }
      logLines.push('已下达：' + u.name + ' 在 (' + q + ',' + r + ') 投放烟幕');
      pending = null;
      render();
      return;
    }
    if (pending && pending.kind === 'node_fire') {
      const node = GC.unitById(G, selId);
      if (!node || node.form !== 'C') { cancelPending(); return; }
      // 第一次点击：目标区；第二次点击（已选打后撤）：转移落点
      if (pending.disengage && !pending.path) {
        const p = GC.planPath(G, node, { q, r }, node.nodeMp).path;
        if (!p || !p.length) { flash('机动值不足或落点已被占据，无法抵达该格'); return; }
        pending.path = p;
        pending.dest = { q, r };
        draw();
        renderNodeConfirm();
        return;
      }
      pending.targetHex = { q, r };
      draw();
      renderNodeConfirm();
      return;
    }
    if (pending) {
      if (pending.kind === 'fire') {
        const e = findVisibleEnemy(q, r);
        if (e) submitFire(e); else cancelPending();
        return;
      }
      // move：点击目标格 → 预览路径
      const mu = GC.unitById(G, selId);
      if (!mu) { cancelPending(); return; }
      const isMove = pending.kind === 'move';
      const forced = isMove && pending.forced;
      let path = null;
      let zocStopped = false;
      if (GC.isAirAssaultUnit(mu)) {
        // 蛙跳 / 空降：无视地形直接跃进到目标格
        path = GC.jumpPath(mu, { q, r });
        const jr = GC.jumpReachOk(G, mu, { q, r });
        if (!jr.ok) { flash(jr.reason); return; }
        const occ = GC.foreignOccupant(G, q, r, GC.occupancyGroupOf(G, mu));
        if (occ) { flash('该格已有单位（单位不可重叠）：' + occ.name); return; }
      } else {
        // 电子压制削弱机动能力（《04》§16.17）：路径规划按折减后的机动值
        const budget = forced ? mu.mob : GC.ewMoveBudget(G, mu);
        // v1.48：与 validateOrder 同口径——不可重叠 + 敌方控制区（ZOC）硬限制
        //   额外把「本回合已被其他单位预定的落点」一并视为不可进入，预览即校验
        const plan = GC.planPath(G, mu, { q, r }, budget, GC.moveIsFlat(mu, forced), GC.reservedHexSet(G, mu));
        path = plan.path;
        zocStopped = !!plan.zocStopped;
        if (!path || !path.length) {
          if (plan.reason === 'goal_occupied') {
            const occ = GC.foreignOccupant(G, q, r, GC.occupancyGroupOf(G, mu));
            flash('该格已有单位（单位不可重叠）' + (occ ? '：' + occ.name : ''));
            return;
          }
          if (budget < mu.mob) { flash('电子压制下机动能力下降（可用 ' + budget + ' MP，原 ' + mu.mob + '）'); return; }
        }
      }
      if (!path || !path.length) {
        flash(forced ? '强行军也无法抵达该格' : '无法抵达该格');
        return;
      }
      pending.path = path;
      pending.dest = { q: path[path.length - 1].q, r: path[path.length - 1].r };
      pending.zocStopped = zocStopped;
      draw();
      const hud = $('.maphud');
      hud.innerHTML = '';
      const info = el('div', 'hud-box');
      if (GC.isAirAssaultUnit(mu)) {
        const jr = GC.jumpReachOk(G, mu, { q, r });
        info.appendChild(el('span', null, (mu.proto.airdrop ? '空降' : '蛙跳') + '至 (' + q + ',' + r + ')：' + jr.reason + '（不耗机动值与弹药）'));
      } else {
        info.appendChild(el('span', null, (forced ? '强行军消耗 ' : '机动消耗 ') + GC.pathCost(G.map, path, forced) + ' / ' + mu.mob + ' MP'));
      }
      // v1.48：控制区锁定提示——只能推进到控制区边缘
      if (zocStopped) {
        info.classList.add('warn');
        info.appendChild(el('span', null, '　敌方控制区（ZOC）阻挡：本回合只能推进至 (' + pending.dest.q + ',' + pending.dest.r + ')，进入后必须停止'));
      }
      if (isMove && mu.forceMove && (mu.forcedRest || 0) === 0) {
        const fb = el('button', 'sm' + (forced ? ' primary' : ''), forced ? '强行军：开' : '强行军：关');
        fb.addEventListener('click', e => {
          e.stopPropagation();
          pending.forced = !pending.forced;
          pending.path = null; pending.dest = null;
          onMapClick(q, r);
        });
        info.appendChild(fb);
      }
      if (forced) info.appendChild(el('span', null, '　强行军无视地形，下回合整备不可开火'));
      const ok = el('button', 'primary sm', '确认');
      ok.addEventListener('click', e => { e.stopPropagation(); confirmPath(); });
      const no = el('button', 'sm', '取消');
      no.addEventListener('click', e => { e.stopPropagation(); cancelPending(); });
      info.appendChild(ok); info.appendChild(no);
      hud.appendChild(info);
      return;
    }
    if (groupMode) {
      if (own && own.side === 'A') toggleGroupPick(own);
      return;
    }
    // 选中其它单位时一并清掉待命确认条（v1.34：避免旧确认条残留在 HUD 上）
    if (own && own.side === 'A') { selId = own.id; pending = null; const hud0 = $('.maphud'); if (hud0) hud0.innerHTML = ''; render(); return; }
    selId = null; { const hud0 = $('.maphud'); if (hud0) hud0.innerHTML = ''; } render();
  }
  /** 可见敌方（v1.44）：按「最后已知位置」匹配图标所在格，L2 目标移动后仍可点其旧位置下令（结算按旧位置落空） */
  function findVisibleEnemy(q, r) {
    for (const e of GC.aliveUnits(G, 'B')) {
      if (GC.intelOf(G, 'A', e.id) < 2) continue;
      const p = GC.intelTargetPos(G, 'A', e);
      if (p && p.q === q && p.r === r) return e;
    }
    return null;
  }
  /** 命中分解文本（v1.44）：把 computeShot 的完整分解展示为可读的一行 */
  function shotBreakdownText(calc) {
    if (!calc) return '';
    const sg = (v) => (v >= 0 ? '+' : '') + Number(v).toFixed(2);
    const parts = ['基' + Number(calc.breakdown && calc.breakdown.H0 !== undefined ? calc.breakdown.H0 : 0).toFixed(2)];
    const add = (k, v) => { if (v === undefined || v === null) return; parts.push(k + sg(v)); };
    add('攻', calc.dAtk); add('防', calc.dDef); add('距', calc.dDist); add('地', calc.dTerr);
    add('情', calc.dIntel); add('士', calc.dMorale); add('姿', calc.dStance); add('高', calc.dHeight);
    add('态', calc.dState); add('链', calc.scBonus); add('防空', calc.adBonus); add('区', calc.dZone);
    add('弧', calc.dArc); if (calc.dLastStand) add('逆境', calc.dLastStand); if (calc.apBonus) add('弹', calc.apBonus);
    // v1.48：疲劳（射手）与遮蔽（目标处于烟幕中）
    if (calc.dFatigue) add('疲劳', calc.dFatigue);
    if (calc.dObsc) add('遮蔽', calc.dObsc);
    if (calc.arcBlocked) parts.push('【射界外·不可直瞄】');
    else if (calc.smokeBlocked) parts.push('【烟幕遮断视线】');
    return parts.join(' ') + ' → ' + Number(calc.H).toFixed(2);
  }
  /** 战斗预测（v1.44）：按期望伤害估算目标降档 / 击毁 */
  function predictOutcomeText(calc, target) {
    if (!calc || !target) return '';
    const T = GC.K.TOUGHNESS_BASE + target.def * GC.K.TOUGHNESS_DEF_MUL;
    const acc = (target.dmgAcc || 0) + calc.ED;
    if (target.form === 'C') return acc >= T ? '预计击毁' : '预计受损';
    const loss = Math.floor(acc / T);
    if (loss >= target.tier) return '预计击毁';
    if (loss >= 2) return '预计重创（降 ' + loss + ' 档）';
    if (loss === 1) return '预计受创（降 1 档）';
    return '预计轻损';
  }
  function submitFire(target) {
    const u = GC.unitById(G, selId);
    const pos = GC.intelTargetPos(G, 'A', target);
    const opt = GC.fireOption(G, u, pos);
    const kind = opt.kind;
    const res = GC.submitOrder(G, selId, { order: 'O03', targetId: target.id, mode: kind });
    if (!res.ok) { flash(res.errors[0]); return; }
    logLines.push('已下达：' + u.name + ' 对 ' + target.name + ' 实施' + (kind === 'direct' ? '直瞄射击' : '曲射打击') + '（回合结算时执行）');
    pending = null; render();
  }
  function confirmPath() {
    if (!pending || !pending.path) return;
    const u = GC.unitById(G, selId);
    const ord = { order: pending.order, path: pending.path };
    if (pending.forced) ord.forced = true;
    const res = GC.submitOrder(G, selId, ord);
    if (!res.ok) { flash(res.errors[0]); return; }
    logLines.push('已下达：' + u.name + ' ' + ((GC.ORDERS && GC.ORDERS[pending.order]) ? GC.ORDERS[pending.order].name : pending.order) + (pending.forced ? '（强行军）' : '') + (pending.dest ? ' 至 (' + pending.dest.q + ',' + pending.dest.r + ')' : ''));
    pending = null; render();
  }
  function pickOrder(oid) {
    if (!G || G.phase !== 'command' || !selId) return;
    const u = GC.unitById(G, selId);
    if (!u) return;
    const legal = GC.legalOrders(G, u);
    if (!legal.includes(oid)) { flash('该指令当前不可用'); return; }
    if (oid === 'O15') { submitUnitDefend(GC.K.ZONE_DEF_DEFAULT_RADIUS); return; }
    if (oid === 'O14') { pending = { order: 'O14', kind: 'interdict', targetHex: null }; render(); draw(); return; }
    if (oid === 'O03') { pending = { order: 'O03', kind: 'fire', path: null }; render(); return; }
    if (oid === 'O01') { pending = { order: 'O01', kind: 'move', path: null, forced: false }; render(); return; }
    if (oid === 'O12') {
      if (u.form !== 'C') { flash('该单位不是火力节点'); return; }
      pending = { order: 'O12', kind: 'node_fire', targetHex: null, disengage: false, path: null };
      render(); return;
    }
    if (oid === 'O16') {
      if (u.uid !== GC.K.ROCKET_SUPPORT.callerUid) { flash('仅指挥所可呼叫战略火箭军支援'); return; }
      pending = { order: 'O16', kind: 'rocket_support', targetHex: null };
      render(); return;
    }
    if (oid === 'O17') {
      if (!GC.smokeCapable(u)) { flash('该单位不具备发烟能力（仅炮兵 / 工兵可投放烟幕）'); return; }
      pending = { order: 'O17', kind: 'smoke', targetHex: null };
      render(); draw(); return;
    }
  }

  /* ---------------------------------------------------------------- 集群组建 / 自动化辅助（v1.33） */
  function clusterOfUnit(u) {
    if (!G || !u) return null;
    return (G.clusters || []).find(c => (c.unitIds || []).indexOf(u.id) >= 0) || null;
  }
  function clusterEligibility(u) {
    if (!u) return '单位不存在';
    if (!u.alive) return '单位已不可用';
    if (u.role === 'airbase' || u.form === 'C') return '空中基地与火力节点不能编入集群';
    const cl = clusterOfUnit(u);
    if (cl) return '已在集群 ' + cl.id + ' 中';
    if (u.orders && u.orders.length) return '本回合已下令，下回合可组建集群';
    return null;
  }
  function toggleGroupPick(u) {
    if (!u) return;
    const i = multiSel.indexOf(u.id);
    if (i >= 0) { multiSel.splice(i, 1); pending = null; render(); return; }
    const why = clusterEligibility(u);
    if (why) { flash(why); return; }
    if (multiSel.length >= GC.K.CLUSTER_MAX_UNITS) { flash('集群规模上限 ' + GC.K.CLUSTER_MAX_UNITS + ' 个单位'); return; }
    multiSel.push(u.id);
    pending = null;
    render();
  }
  function startGrouping(u) {
    if (!u) return;
    multiSel = [];
    const why = clusterEligibility(u);
    if (!why) multiSel.push(u.id);
    groupMode = true;
    selId = null; pending = null;
    if (why) flash(why + '（可继续选择其他单位）');
    render();
  }
  function createClusterFromSelection() {
    if (!G || G.phase !== 'command') return false;
    if (multiSel.length < GC.K.CLUSTER_MIN_UNITS) { flash('至少选择 2 个单位才能组建集群'); return false; }
    const res = GC.createCluster(G, 'A', multiSel.slice());
    if (!res.ok) { flash(res.errors[0]); return false; }
    const st = GC.clusterStats(G, res.cluster);
    logLines.push('已组建作战集群 ' + res.cluster.id + '：' + st.size + ' 个单位，集群协同已激活（协同 +' + Math.round(GC.K.CLUSTER_JOINT_BONUS * 100) + '%）' +
      (st.coLocated ? '' : '（分散 ' + st.dispersed + ' 处，可用集群机动集结）'));
    multiSel = [];
    groupMode = false;
    selId = res.cluster.id;
    pending = null;
    render();
    return true;
  }
  function joinClusterUI(cid, uid) {
    const res = GC.addToCluster(G, cid, uid);
    if (!res.ok) { flash(res.errors[0]); return; }
    const st = GC.clusterStats(G, res.cluster);
    logLines.push('已加入集群 ' + res.cluster.id + '：现有 ' + st.size + ' 个单位');
    groupMode = false; multiSel = []; selId = res.cluster.id; pending = null; render();
  }
  function leaveClusterUI(cid, uid) {
    const u = GC.unitById(G, uid);
    const res = GC.leaveCluster(G, cid, uid);
    if (!res.ok) { flash(res.errors[0]); return; }
    logLines.push(res.dissolved ? ('已退出集群 ' + cid + '：剩余成员不足 2 人，集群自动解散') : ((u ? u.name : '单位') + ' 已退出集群 ' + cid));
    if (res.dissolved || selId === cid) selId = u ? u.id : null;
    pending = null; render();
  }
  function disbandClusterUI(cid) {
    const res = GC.disbandCluster(G, cid);
    if (!res.ok) { flash(res.errors[0]); return; }
    logLines.push('已解散集群 ' + cid);
    if (selId === cid) selId = null;
    pending = null; render();
  }
  function submitUnitDefend(radius) {
    if (!G || G.phase !== 'command' || !selId) return;
    const u = GC.unitById(G, selId);
    if (!u) return;
    const r = radius || GC.K.ZONE_DEF_DEFAULT_RADIUS;
    const res = GC.submitOrder(G, selId, { order: 'O15', radius: r });
    if (!res.ok) { flash(res.errors[0]); return; }
    logLines.push('已下达：' + u.name + ' 建立区域防御（半径 ' + r + ' 格，1 CP，回合结算时生效）');
    pending = null;
    const hud = $('.maphud'); if (hud) hud.innerHTML = '';
    render();
  }
  function submitClusterDefend(radius) {
    if (!G || G.phase !== 'command' || !selId) return;
    const c = GC.clusterById(G, selId);
    if (!c) return;
    const r = radius || GC.K.ZONE_DEF_DEFAULT_RADIUS;
    const res = GC.clusterDefend(G, c, r);
    if (!res.ok) { flash(res.errors[0]); return; }
    logLines.push('已下达：集群 ' + c.id + ' 建立区域防御（半径 ' + r + ' 格，1 CP，回合结算时生效）');
    pending = null;
    const hud = $('.maphud'); if (hud) hud.innerHTML = '';
    render();
  }

  /** 火力节点瞄准确认条：显示精度链状态、降级倍率、作用半径与打后撤选项 */
  function renderNodeConfirm() {
    const hud = $('.maphud');
    if (!hud) return;
    hud.innerHTML = '';
    const node = GC.unitById(G, selId);
    if (!node) return;
    const box = el('div', 'hud-box node-confirm');
    if (!pending.targetHex) {
      box.appendChild(el('span', null, '选择目标区域（菱形格高亮为可打击范围）'));
      const cancel = el('button', 'sm', '取消');
      cancel.addEventListener('click', e => { e.stopPropagation(); cancelPending(); });
      box.appendChild(cancel);
      hud.appendChild(box);
      return;
    }
    const chain = GC.nodeChainState(G, node.side, pending.targetHex);
    const mult = GC.nodeDegradeMult(chain);
    const radius = GC.nodeBlastRadius(node, chain);
    const chainName = chain === 'confirmed' ? '坐标已确认' : chain === 'unconfirmed_coord' ? '坐标未确认' : '无侦察记录';
    const info = el('div', 'nc-info');
    info.appendChild(el('div', 'nc-line', '目标 (' + pending.targetHex.q + ',' + pending.targetHex.r + ')　本次半径 ' + radius + ' hex'));
    info.appendChild(el('div', 'nc-line' + (chain === 'confirmed' ? 'ok' : 'warn'), chainName + '　伤害 ×' + mult));
    const disLine = el('label', 'nc-check');
    const cb = el('input');
    cb.type = 'checkbox';
    const forced = GC.K.NODE_FORCED_DISENGAGE.indexOf(node.faction) >= 0;
    if (forced) { cb.checked = true; cb.disabled = true; pending.disengage = true; }
    else { cb.checked = pending.disengage; cb.addEventListener('change', e => { pending.disengage = e.target.checked; if (!e.target.checked) { pending.path = null; } renderNodeConfirm(); draw(); }); }
    disLine.appendChild(cb);
    disLine.appendChild(el('span', null, '打后撤' + (forced ? '（英法强制）' : '（开火后立即转移）')));
    info.appendChild(disLine);
    if (pending.disengage) {
      info.appendChild(el('div', 'nc-line', pending.path ? ('转移落点 (' + pending.dest.q + ',' + pending.dest.r + ')，消耗 ' + GC.pathCost(G.map, pending.path) + ' / ' + node.nodeMp + ' 机动值') : '再点击一个格指定转移落点'));
    }
    box.appendChild(info);
    const okBtn = el('button', 'primary sm', '下达打击');
    okBtn.addEventListener('click', e => {
      e.stopPropagation();
      const order = { order: 'O12', targetHex: pending.targetHex };
      if (pending.disengage && pending.path) order.disengage = { path: pending.path };
      const res = GC.submitOrder(G, selId, order);
      if (!res.ok) { flash(res.errors[0]); return; }
      logLines.push('已下达：' + node.name + ' 对 (' + pending.targetHex.q + ',' + pending.targetHex.r + ') 实施火力突击' + (pending.disengage ? '并组织打后撤' : '') + '（回合结算时执行）');
      pending = null;
      render();
    });
    const noBtn = el('button', 'sm', '取消');
    noBtn.addEventListener('click', e => { e.stopPropagation(); cancelPending(); });
    box.appendChild(okBtn); box.appendChild(noBtn);
    hud.appendChild(box);
  }
  /** 战略火箭军支援确认条：显示目标区侦察状态、齐射规模、区内目标预估与 CP / 余量 */
  function renderRocketConfirm() {
    const hud = $('.maphud');
    if (!hud) return;
    hud.innerHTML = '';
    const hq = GC.unitById(G, selId);
    if (!hq || hq.uid !== GC.K.ROCKET_SUPPORT.callerUid) return;
    const rs = GC.K.ROCKET_SUPPORT;
    const box = el('div', 'hud-box node-confirm rocket-confirm');
    if (!pending.targetHex) {
      box.appendChild(el('span', null, '选择打击目标区：可打击任意已侦察区域（半径 ' + rs.blast + ' hex 内需有已侦察的敌方地面单位）'));
      const cancel = el('button', 'sm', '取消');
      cancel.addEventListener('click', e => { e.stopPropagation(); cancelPending(); });
      box.appendChild(cancel);
      hud.appendChild(box);
      return;
    }
    const status = GC.rocketSupportStatus(G, 'A');
    const pv = GC.rocketPreview(G, 'A', pending.targetHex);
    const chain = pv.chain, mult = pv.mult, radius = pv.radius;
    const chainName = chain === 'confirmed' ? '目标坐标已确认' : chain === 'unconfirmed_coord' ? '仅有侦察记录 · 坐标未确认（散布射击）' : '目标区无侦察记录';
    const info = el('div', 'nc-info');
    info.appendChild(el('div', 'nc-line', '目标 (' + pending.targetHex.q + ',' + pending.targetHex.r + ')　齐射 ' + rs.rounds + ' 发 · 作用半径 ' + radius + ' hex'));
    info.appendChild(el('div', 'nc-line ' + (chain === 'confirmed' ? 'ok' : 'warn'), chainName + (chain === 'no_recon' ? '：无法呼叫' : '　伤害 ×' + mult + (chain === 'confirmed' ? '' : '（半径 ×1.5）'))));
    if (pv.targets.length) {
      const shown = pv.targets.slice(0, 4).map(t => t.name + '（命中 ' + Math.round(t.H * 100) + '% · 伤害 ≈' + t.ED + '）');
      info.appendChild(el('div', 'nc-line', '区内已侦察地面目标 ' + pv.targets.length + ' 个：' + shown.join('、') + (pv.targets.length > 4 ? ' 等' : '')));
    }
    info.appendChild(el('div', 'nc-line', '消耗 ' + rs.cpCost + ' CP（当前余 ' + status.cpLeft + '）· 火箭军余量 ' + status.left + '/' + status.max +
      (status.cooldownLeft > 0 ? ' · 冷却 ' + status.cooldownLeft + ' 回合' : '') + ' · 呼叫后指挥所位置暴露'));
    if (status.cooldownLeft > 0 || status.left <= 0 || status.cpLeft < rs.cpCost) {
      const why = status.reasons.length ? status.reasons[0] : '当前无法呼叫';
      info.appendChild(el('div', 'nc-line warn', why));
    }
    box.appendChild(info);
    const canCall = chain !== 'no_recon' && status.cpLeft >= rs.cpCost && status.left > 0;
    const okBtn = el('button', 'primary sm' + (canCall ? '' : ' off'), '下达齐射');
    okBtn.disabled = !canCall;
    okBtn.addEventListener('click', e => {
      e.stopPropagation();
      const res = GC.submitOrder(G, selId, { order: 'O16', targetHex: pending.targetHex });
      if (!res.ok) { flash(res.errors[0]); return; }
      logLines.push('已下达：' + hq.name + ' 呼叫战略火箭军支援，目标区 (' + pending.targetHex.q + ',' + pending.targetHex.r + ')，' + rs.rounds + ' 发齐射（回合结算时执行）');
      pending = null;
      const hd = $('.maphud'); if (hd) hd.innerHTML = '';
      render();
    });
    const noBtn = el('button', 'sm', '取消');
    noBtn.addEventListener('click', e => { e.stopPropagation(); cancelPending(); });
    box.appendChild(okBtn); box.appendChild(noBtn);
    hud.appendChild(box);
  }
  /** 开始划定遮断区；replaceZone 非空表示「重新布置」——先撤旧区再摆新区 */
  function beginInterdict(replaceZone) {
    pending = { order: 'O14', kind: 'interdict', targetHex: null, replaceZone: replaceZone ? replaceZone.id : null };
    render();
    renderInterdictConfirm();
    draw();
  }
  /** 取消一块遮断区（同时撤销尚未结算的下达指令） */
  function doCancelInterdiction(z) {
    const res = GC.cancelInterdiction(G, 'A', z.id);
    if (!res.ok) { flash(res.errors[0]); return; }
    logLines.push('已取消战场遮断区 (' + z.q + ',' + z.r + ')');
    pending = null;
    const hud = $('.maphud'); if (hud) hud.innerHTML = '';
    render();
  }

  /** 战场遮断（O14）确认条：显示划定条件与效果 */
  function renderInterdictConfirm() {
    const hud = $('.maphud');
    if (!hud) return;
    hud.innerHTML = '';
    const base = GC.unitById(G, selId);
    if (!base) return;
    const box = el('div', 'hud-box node-confirm');
    if (!pending.targetHex) {
      box.appendChild(el('span', null, pending.replaceZone ? '重新布置：点击地图指定新的遮断区中心（旧区将在确认时撤销）' : '点击地图指定遮断区中心（半径 ' + GC.K.INTERDICTION_RADIUS + ' hex，共 ' + (1 + 3 * GC.K.INTERDICTION_RADIUS * (GC.K.INTERDICTION_RADIUS + 1)) + ' 格）'));
      box.appendChild(el('span', 'dim', '　可划定条件：我方实际控制区 / 我方有制空权的区域 / 隐身编队可抵近处'));
      const no = el('button', 'sm', '取消');
      no.addEventListener('click', e => { e.stopPropagation(); cancelPending(); });
      box.appendChild(no);
      hud.appendChild(box);
      return;
    }
    const t = pending.targetHex;
    const chk = GC.interdictionAllowed(G, 'A', t);
    box.appendChild(el('span', null, '遮断区中心 (' + t.q + ',' + t.r + ')：' + (chk.ok ? '可划定 · ' + chk.reason : '不可划定 · ' + chk.reason)));
    box.appendChild(el('span', 'dim', '　每回合对区内敌军遮断轰炸，不消耗油料与行动力；每方最多 ' + GC.K.INTERDICTION_MAX + ' 块'));
    const ok = el('button', 'primary sm', pending.replaceZone ? '确认重新布置' : '确认划定');
    ok.addEventListener('click', e => {
      e.stopPropagation();
      // 重新布置：先撤掉旧遮断区，再按新位置建立（数量上限不额外占用）
      if (pending.replaceZone) {
        const old = GC.cancelInterdiction(G, 'A', pending.replaceZone);
        if (!old.ok) { flash(old.errors[0]); return; }
        logLines.push('已取消原战场遮断区 (' + old.zone.q + ',' + old.zone.r + ')，重新布置');
      }
      const res = GC.submitOrder(G, selId, { order: 'O14', targetHex: t });
      if (!res.ok) { flash(res.errors[0]); return; }
      logLines.push('已下达：' + base.name + ' 战场遮断区 (' + t.q + ',' + t.r + ')');
      pending = null;
      hud.innerHTML = '';
      render();
    });
    const no = el('button', 'sm', '取消');
    no.addEventListener('click', e => { e.stopPropagation(); cancelPending(); });
    box.appendChild(ok); box.appendChild(no);
    hud.appendChild(box);
  }

  function cancelPending() { if (pending) { pending = null; const h = $('.maphud'); if (h) h.innerHTML = ''; render(); } }
  function flash(msg) {
    const hud = $('.maphud');
    hud.innerHTML = '';
    const b = el('div', 'hud-box warn', msg);
    hud.appendChild(b);
    setTimeout(() => { if (hud.querySelector('.warn')) { hud.innerHTML = ''; } }, 2200);
  }

  /* ==========================================================================
   * 指挥阶段的打击预告：把「我已经瞄准了谁」画到地图上
   *   目的：回放之外，指挥阶段也能看见火力指向，避免「打完才知道打了谁」
   * ========================================================================== */
  function drawPendingStrikes(ctx, now) {
    if (!G || G.phase !== 'command') return;
    // 区域电子压制选点：画本方视野圈（可选范围）与已下达的电子战覆盖区（v1.27）
    if (pending && pending.kind === 'ew_target') {
      const su = GC.unitById(G, selId);
      if (su) {
        const vr = Math.ceil(GC.effectiveVision(G, su));
        drawCoverage(ctx, su, vr, 'rgba(200,150,255,0.10)', 'rgba(214,175,255,0.7)');
        const p = GC.hexToPixel(su, hexSize);
        ctx.save();
        ctx.font = 'bold ' + Math.round(hexSize * 0.46) + 'px sans-serif';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillStyle = '#e2cdff';
        ctx.fillText('电子战覆盖区', originX + p.x, originY + p.y - hexSize * 0.62);
        ctx.restore();
      }
    }
    const drawnClusterAim = new Set();
    for (const u of GC.aliveUnits(G, 'A')) {
      for (const o of (u.orders || [])) {
        if (o.order === 'O03' && o.targetId) {
          if (o.clusterId) {
            if (drawnClusterAim.has(o.clusterId)) continue;
            drawnClusterAim.add(o.clusterId);
          }
          const t = GC.unitById(G, o.targetId);
          if (t) drawAimLock(ctx, u, t, o.mode, now);
        } else if (o.order === 'O12' && o.targetHex) {
          drawArcMark(ctx, u, o.targetHex, '#ff9d5c', now);
        } else if (o.order === 'O11' && o.targetHex) {
          drawArcMark(ctx, u, o.targetHex, '#8fd0ff', now);
        } else if (o.order === 'O14' && o.targetHex) {
          drawArcMark(ctx, u, o.targetHex, '#ffb27a', now);
        } else if (o.order === 'O06' && o.sub === 'EW' && o.targetHex) {
          drawArcMark(ctx, u, o.targetHex, '#d9b0ff', now);
        }
      }
    }
  }
  /** 直瞄瞄准线 + 目标锁定框 + 命中预期 */
  function drawAimLock(ctx, u, t, mode, now) {
    const tpos = GC.intelTargetPos(G, u.side, t);     // v1.44：L2 瞄准线指向最后已知位置
    const a = fxPix(u), b = fxPix(tpos);
    const pulse = 0.55 + 0.25 * Math.sin(now / 260);
    const ang = Math.atan2(b.y - a.y, b.x - a.x);
    ctx.save();
    // 瞄准线（带辉光的暖色虚线）
    ctx.shadowColor = 'rgba(255,150,60,0.85)';
    ctx.shadowBlur = 6;
    ctx.strokeStyle = 'rgba(255,186,96,' + (0.55 + 0.35 * pulse).toFixed(3) + ')';
    ctx.lineWidth = 2.4;
    ctx.setLineDash([7, 5]);
    ctx.lineDashOffset = -(now / 38) % 12;
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    ctx.setLineDash([]);
    ctx.shadowBlur = 0;
    // 箭头
    const head = Math.min(16, Math.max(9, hexSize * 0.7));
    const hx = b.x - Math.cos(ang) * head * 0.9, hy = b.y - Math.sin(ang) * head * 0.9;
    ctx.fillStyle = 'rgba(255,206,120,' + (0.7 + 0.3 * pulse).toFixed(3) + ')';
    ctx.beginPath();
    ctx.moveTo(b.x - Math.cos(ang) * 2, b.y - Math.sin(ang) * 2);
    ctx.lineTo(hx - Math.sin(ang) * 4.5, hy + Math.cos(ang) * 4.5);
    ctx.lineTo(hx + Math.sin(ang) * 4.5, hy - Math.cos(ang) * 4.5);
    ctx.closePath(); ctx.fill();
    // 目标锁定圈（比单位图标大，确保一眼可见）
    ctx.strokeStyle = 'rgba(255,116,86,' + (0.45 + 0.45 * pulse).toFixed(3) + ')';
    ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.arc(b.x, b.y, hexSize * (0.95 + 0.12 * pulse), 0, 6.2832); ctx.stroke();
    // 四角括号
    const r = hexSize * 0.78;
    ctx.strokeStyle = 'rgba(255,140,100,' + pulse.toFixed(3) + ')';
    ctx.lineWidth = 2;
    const corners = [[-1, -1], [1, -1], [-1, 1], [1, 1]];
    for (const [sx, sy] of corners) {
      ctx.beginPath();
      ctx.moveTo(b.x + sx * r, b.y + sy * r * 0.8);
      ctx.lineTo(b.x + sx * r, b.y + sy * r * 0.42);
      ctx.lineTo(b.x + sx * r * 0.55, b.y + sy * r * 0.8);
      ctx.stroke();
    }
    // 命中徽标（v1.44：命中% + 期望伤害 + 战斗预测 + 命中分解）
    try {
      const kind = mode === 'indirect' ? 'indirect' : 'direct';
      const calc = GC.computeShot(G, u, GC.intelTargetView(G, u.side, t), kind);
      const txt = '命中 ' + Math.round(calc.H * 100) + '% · 伤害 ' + calc.ED + ' · ' + predictOutcomeText(calc, t);
      const btxt = shotBreakdownText(calc);
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.font = 'bold 12px "Cascadia Mono", Consolas, monospace';
      const w1 = ctx.measureText(txt).width;
      ctx.font = '10px "Cascadia Mono", Consolas, monospace';
      const w2 = ctx.measureText(btxt).width;
      const w = Math.max(w1, w2) + 12;
      const ly = b.y - hexSize * 1.35;
      ctx.fillStyle = 'rgba(12,16,22,0.88)';
      ctx.strokeStyle = 'rgba(255,180,90,0.8)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.rect(b.x - w / 2, ly - 10, w, 34);
      ctx.fill(); ctx.stroke();
      ctx.font = 'bold 12px "Cascadia Mono", Consolas, monospace';
      ctx.fillStyle = calc.H >= 0.6 ? '#ffd08a' : calc.H >= 0.35 ? '#e8c070' : '#e88a70';
      ctx.fillText(txt, b.x, ly + 0.5);
      ctx.font = '10px "Cascadia Mono", Consolas, monospace';
      ctx.fillStyle = '#b8c4d4';
      ctx.fillText(btxt, b.x, ly + 14);
    } catch (e) { /* ignore */ }
    ctx.restore();
  }
  /** 曲射 / 空袭 / 遮断的落点预告 */
  function drawArcMark(ctx, u, hex, color, now) {
    const a = fxPix(u), b = fxPix(hex);
    const pulse = 0.5 + 0.3 * Math.sin(now / 300);
    ctx.save();
    ctx.strokeStyle = color;
    ctx.globalAlpha = 0.45 + 0.35 * pulse;
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 6]);
    ctx.lineDashOffset = -(now / 46) % 12;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.quadraticCurveTo((a.x + b.x) / 2, (a.y + b.y) / 2 - hexSize * 2.2, b.x, b.y);
    ctx.stroke();
    ctx.setLineDash([]);
    // 落点标记（双圈 + 十字）
    ctx.globalAlpha = 0.7 + 0.3 * pulse;
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(b.x, b.y, hexSize * (0.7 + 0.12 * pulse), 0, 6.2832); ctx.stroke();
    ctx.beginPath(); ctx.arc(b.x, b.y, hexSize * 0.22, 0, 6.2832); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(b.x - hexSize * 0.4, b.y); ctx.lineTo(b.x + hexSize * 0.4, b.y);
    ctx.moveTo(b.x, b.y - hexSize * 0.4); ctx.lineTo(b.x, b.y + hexSize * 0.4);
    ctx.stroke();
    ctx.restore();
  }

  /* ==========================================================================
   * 战斗特效层：把结算事件翻译成「看得见的战斗」
   *   直瞄 → 曳光弹道　曲射 → 抛物线炮弹　火力节点 → 火箭/导弹齐射
   *   空袭 → 飞机航路 + 航弹　遮断 → 小规模空爆　集群 → 合力齐射
   * ========================================================================== */
  let fxItems = [];        // 当前特效时间轴
  let fxTime = 0;          // 回放时钟（ms，受暂停 / 倍速 / 步进控制，v1.44）
  let fxPlaying = true;    // 是否正在播放（暂停时为 false）
  let fxSpeed = 1;         // 回放倍速（0.5 / 1 / 2）
  let fxRaf = 0;           // RAF 句柄
  let fxTotal = 0;         // 时间轴总长（ms）
  let fxDone = null;       // 回放结束回调
  let fxCue = null;        // 回放控制条 DOM 引用
  const FX_MAX_GAP = 150;  // 相邻特效默认间隔
  const FX_MAX_MS = 10000; // 单回合战斗回放总时长上限（v1.15 由 2.6s 放宽到 10s，便于看清机动与战斗）
  let lastOverlayInfo = null;   // 地图叠加层调试摘要（v1.44）
  let reachCache = { key: '', cells: [] };

  function fxPix(h) {
    const p = GC.hexToPixel(h, hexSize);
    return { x: originX + p.x, y: originY + p.y };
  }
  function sfx(name, opt) {
    try { if (window.QW_AUDIO) window.QW_AUDIO.play(name, opt); } catch (e) { /* ignore */ }
  }
  /** 把结算事件翻译成特效条目（按时间轴顺序排队） */
  function buildFx(events) {
    const list = [];
    const smokes = [];
    let t = 0;
    const push = (it) => { it._s0 = false; it._s1 = false; list.push(it); };
    // 命中后追加烟柱（让战斗在地图上留下痕迹）
    const pushImpact = (it, ratio) => {
      push(it);
      if (it.hit) smokes.push({ owner: it, ratio: ratio });
    };
    for (const ev of events) {
      if (ev.type === 'move' || ev.type === 'force_move') {
        if (!ev.from || !ev.to) continue;
        const route = [ev.from].concat(ev.path || []);
        push({
          kind: 'move', unit: ev.unit, side: ev.side, from: ev.from, to: ev.to, route: route,
          dur: ev.type === 'force_move' ? 1500 : 1300, forced: ev.type === 'force_move', hit: true
        });
      } else if (ev.type === 'fire' || ev.type === 'cluster_attack') {
        if (!ev.from || !ev.to) continue;
        const direct = ev.kind !== 'indirect';
        pushImpact({ kind: direct ? 'tracer' : 'shell', from: ev.from, to: ev.to, hit: ev.hit, side: ev.side, dur: direct ? 620 : 820, weapon: ev.weapon, dmg: ev.damage }, direct ? 0.45 : 0.62);
      } else if (ev.type === 'node_fire') {
        if (!ev.from || !ev.targetHex) continue;
        push({ kind: 'salvo', from: ev.from, to: ev.targetHex, side: ev.side, weapon: ev.weapon, nodeUid: ev.nodeUid, dur: 1500 });
      } else if (ev.type === 'rocket_support') {
        if (!ev.from || !ev.targetHex) continue;
        push({ kind: 'salvo', from: ev.from, to: ev.targetHex, side: ev.side, weapon: ev.weapon || 'cmissile', nodeUid: 'RS', dur: 1500 });
      } else if (ev.type === 'rocket_hit') {
        if (!ev.to) continue;
        pushImpact({ kind: 'burst', at: ev.to, hit: ev.hit, big: true, side: ev.side, dur: 700, gap: 90, dmg: ev.damage }, 0.1);
      } else if (ev.type === 'node_hit') {
        if (!ev.to) continue;
        pushImpact({ kind: 'burst', at: ev.to, hit: ev.hit, big: true, side: ev.side, dur: 700, gap: 90, dmg: ev.damage }, 0.1);
      } else if (ev.type === 'air_sortie') {
        if (!ev.from || !ev.targetHex) continue;
        push({ kind: 'sortie', from: ev.from, to: ev.targetHex, path: ev.path, side: ev.side, dur: 1300 });
      } else if (ev.type === 'air_hit') {
        if (!ev.to) continue;
        pushImpact({ kind: 'burst', at: ev.to, hit: ev.hit, big: true, air: true, side: ev.side, dur: 720, gap: 110, dmg: ev.damage }, 0.1);
      } else if (ev.type === 'interdiction_hit') {
        if (!ev.to) continue;
        pushImpact({ kind: 'burst', at: ev.to, hit: ev.hit, big: false, side: ev.side, dur: 600, gap: 90, dmg: ev.damage }, 0.1);
      } else if (ev.type === 'air_combat') {
        if (!ev.targetHex) continue;
        push({ kind: 'dogfight', at: ev.targetHex, side: ev.side, dur: 950, gap: 120 });
      } else if (ev.type === 'air_intercepted') {
        push({ kind: 'alert', side: ev.side, dur: 800, gap: 110 });
      }
    }
    // 时间轴：把每个动作均匀铺满回放时长（v1.15：上限 10 秒，便于看清机动与战斗）
    if (list.length) {
      const sumDur = list.reduce((s, it) => s + it.dur, 0);
      const gap = list.length > 1 ? Math.max(FX_MAX_GAP, (FX_MAX_MS - sumDur) / (list.length - 1)) : 0;
      let tt = 0;
      list.forEach(it => { it.start = tt; tt += it.dur + gap; });
      let total = tt - gap;
      if (total > FX_MAX_MS) {
        const k = FX_MAX_MS / total;
        list.forEach(it => { it.start *= k; it.dur *= k; });
        total = FX_MAX_MS;
      }
      // 烟柱挂在各自的命中时刻之后
      smokes.forEach(sm => {
        const owner = sm.owner;
        list.push({ kind: 'smoke', at: owner.to || owner.at, dur: Math.min(1400, owner.dur * 0.9), start: owner.start + owner.dur * sm.ratio, _s0: true, _s1: true });
      });
    }
    return list;
  }
  function playFx(events, onDone) {
    const list = buildFx(events);
    fxItems = list;
    fxEnding = false;
    particles.length = 0;
    fxTime = 0;
    fxPlaying = true;
    fxSpeed = 1;
    fxLast = 0;
    fxTotal = 0;
    fxDone = onDone || null;
    list.forEach(it => { fxTotal = Math.max(fxTotal, it.start + it.dur); });
    if (!list.length) { const cb = fxDone; fxDone = null; if (cb) cb(); return 0; }
    showFxCue(list.length);
    if (!fxRaf) fxRaf = requestAnimationFrame(fxTick);
    return list.length;
  }
  /** 回放控制条（v1.44）：暂停 / 慢放 / 逐事件步进 / 跳过 */
  function showFxCue(n) {
    const hud = $('.maphud');
    if (!hud) return;
    hud.innerHTML = '';
    const box = el('div', 'hud-box fx-cue');
    const info = el('span', 'fx-info', '');
    box.appendChild(info);
    const mk = (cls, txt, title, fn) => {
      const b = el('button', 'sm ' + cls, txt);
      b.title = title;
      b.addEventListener('click', e => { e.stopPropagation(); fn(); });
      box.appendChild(b);
      return b;
    };
    fxCue = { info: info, _last: '' };
    fxCue.prev = mk('fx-prev', '◀ 上一事件', '跳到上一个动作（, 或 [）', () => fxStep(-1));
    fxCue.pause = mk('fx-pause', '暂停', '暂停 / 继续回放（空格）', () => {
      fxPlaying = !fxPlaying; fxLast = 0; refreshFxCue();
      if (!fxRaf) fxRaf = requestAnimationFrame(fxTick);
    });
    fxCue.next = mk('fx-next', '下一事件 ▶', '跳到下一个动作（. 或 ]）', () => fxStep(1));
    fxCue.speed = mk('fx-speed', '1×', '切换回放速度 0.5× / 1× / 2×（- / +）', () => {
      fxSpeed = fxSpeed === 1 ? 0.5 : fxSpeed === 0.5 ? 2 : 1; refreshFxCue();
    });
    fxCue.skip = mk('fx-skip', '跳过', '跳过回放（Enter）', () => skipFx());
    hud.appendChild(box);
    refreshFxCue();
  }
  function refreshFxCue() {
    if (!fxCue) return;
    const mains = fxItems.filter(it => it.kind !== 'smoke').sort((a, b) => a.start - b.start);
    let idx = 0;
    for (let i = 0; i < mains.length; i++) if (fxTime >= mains[i].start - 1) idx = i + 1;
    const info = '战斗回放 ' + (fxTime / 1000).toFixed(1) + ' / ' + (fxTotal / 1000).toFixed(1) + ' 秒' +
      (fxPlaying ? '' : ' · 已暂停') + (fxSpeed !== 1 ? ' · ' + fxSpeed + '×' : '') +
      (mains.length ? ' · 事件 ' + Math.min(idx, mains.length) + '/' + mains.length : '');
    if (fxCue._last !== info) { fxCue._last = info; fxCue.info.textContent = info; }
    if (fxCue.pause) fxCue.pause.textContent = fxPlaying ? '暂停' : '继续';
    if (fxCue.speed) fxCue.speed.textContent = fxSpeed + '×';
    if (fxCue.prev) fxCue.prev.disabled = !mains.length;
    if (fxCue.next) fxCue.next.disabled = !mains.length;
  }
  /** 逐事件步进：跳到上一个 / 下一个主动作起点并暂停 */
  function fxStep(dir) {
    if (!fxItems.length) return false;
    const mains = fxItems.filter(it => it.kind !== 'smoke').sort((a, b) => a.start - b.start);
    if (!mains.length) return false;
    let idx = -1;
    for (let i = 0; i < mains.length; i++) if (fxTime >= mains[i].start - 1) idx = i;
    const ni = dir > 0 ? Math.min(mains.length - 1, idx + 1) : Math.max(0, idx - 1);
    fxPlaying = false;
    fxTime = clamp(mains[ni].start + 1, 0, fxTotal + 80);
    particles.length = 0;
    fxItems.forEach(it => { it._imp = false; it._s0 = false; it._s1 = false; });
    fxLast = 0;
    refreshFxCue();
    if (!fxRaf) fxRaf = requestAnimationFrame(fxTick);
    draw();
    return true;
  }
  let fxLast = 0, fxEnding = false;
  function fxTick(now) {
    const dt = fxLast ? Math.min(64, now - fxLast) : 16;
    fxLast = now;
    if (fxPlaying && fxItems.length) fxTime = Math.min(fxTotal + 80, fxTime + dt * fxSpeed);
    stepParticles(fxPlaying ? dt * fxSpeed : 0);
    followFxCam(fxTime);
    const done = fxTime >= fxTotal + 80 || !fxItems.length;
    if (done && !fxEnding) {
      fxEnding = true;
      fxItems = [];
      fxCue = null;
      const hud = $('.maphud'); if (hud) hud.innerHTML = '';
      draw();
      const cb = fxDone; fxDone = null;
      if (cb) cb();
    }
    if (!fxEnding) refreshFxCue();
    if (fxEnding && !particles.length) {          // 粒子散尽后停止帧循环
      fxRaf = 0; fxLast = 0; fxEnding = false;
      draw();
      return;
    }
    draw();
    fxRaf = requestAnimationFrame(fxTick);
  }
  /** 跳过战斗回放（点击地图或按 Enter） */
  function skipFx() {
    if (!fxItems.length) return false;
    fxItems = [];
    fxTotal = 0;
    fxTime = 0;
    fxPlaying = true;
    fxSpeed = 1;
    fxCue = null;
    particles.length = 0;
    const hud = $('.maphud'); if (hud) hud.innerHTML = '';
    return true;
  }

  /* ---------------------------------------------------------------- 冲击反馈：震动 / 粒子 / 焦痕 */
  let shakeT0 = -1e9, shakeAmp = 0;
  let impactCount = 0;          // 本次回放已触发的命中次数（调试/测试用）
  const scorch = [];            // 弹坑焦痕 {q,r,big,turn}
  const particles = [];         // 火花 / 碎土 / 烟团
  function addShake(amp) {
    const now = performance.now();
    shakeAmp = (now - shakeT0 < 260) ? Math.max(shakeAmp, amp) : amp;
    shakeT0 = now;
  }
  function shakeOffset(now) {
    const dt = now - shakeT0;
    if (dt > 420 || shakeAmp <= 0) { shakeAmp = 0; return { x: 0, y: 0 }; }
    const k = 1 - dt / 420, a = shakeAmp * k * k;
    return { x: Math.sin(dt * 0.09) * a, y: Math.cos(dt * 0.11) * a * 0.8 };
  }
  function addScorch(h, big) {
    if (!h) return;
    scorch.push({ q: h.q, r: h.r, big: !!big, turn: G ? G.turn : 0 });
    if (scorch.length > 60) scorch.shift();
  }
  /* 弹坑焦痕贴图：按格径缓存，每帧只贴图，不再逐个弹坑新建径向渐变 */
  let scorchSprites = null, scorchSpriteSize = -1;
  function scorchSprite(big) {
    if (scorchSpriteSize !== hexSize || !scorchSprites) { scorchSprites = {}; scorchSpriteSize = hexSize; }
    const key = big ? 'big' : 'small';
    if (scorchSprites[key]) return scorchSprites[key];
    const r = hexSize * (big ? 0.9 : 0.6), dpr = window.devicePixelRatio || 1;
    const half = r + 1, c = document.createElement('canvas');
    c.width = c.height = Math.max(2, Math.ceil(half * 2 * dpr));
    const x = c.getContext('2d');
    x.setTransform(dpr, 0, 0, dpr, half * dpr, half * dpr);
    const g = x.createRadialGradient(0, 0, 0, 0, 0, r);
    g.addColorStop(0, 'rgba(16,12,9,0.62)');
    g.addColorStop(0.55, 'rgba(30,22,16,0.34)');
    g.addColorStop(1, 'rgba(30,22,16,0)');
    x.fillStyle = g;
    x.beginPath(); x.arc(0, 0, r, 0, 6.2832); x.fill();
    x.strokeStyle = 'rgba(10,8,6,0.35)'; x.lineWidth = 1;
    x.beginPath(); x.arc(0, 0, r * 0.42, 0, 6.2832); x.stroke();
    return (scorchSprites[key] = { cv: c, half: half });
  }
  function drawScorch(ctx) {
    if (!scorch.length || !G) return;
    for (const sc of scorch) {
      if (sc.turn < G.turn - 1) continue;
      const p = GC.hexToPixel(sc, hexSize);
      const sp = scorchSprite(sc.big);
      ctx.drawImage(sp.cv, originX + p.x - sp.half, originY + p.y - sp.half, sp.half * 2, sp.half * 2);
    }
  }
  function spawnBurst(c, big, hit) {
    const n = big ? 22 : 12;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.2832, sp = (big ? 2.6 : 1.8) * (0.4 + Math.random());
      particles.push({ x: c.x, y: c.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 0.6, g: 0.05, life: 0, max: 420 + Math.random() * 420, r: 1.2 + Math.random() * 1.8, kind: hit ? 'spark' : 'dirt' });
    }
    for (let i = 0; i < (big ? 7 : 4); i++) {
      const a = Math.random() * 6.2832, d = Math.random() * hexSize * 0.5;
      particles.push({ x: c.x + Math.cos(a) * d, y: c.y + Math.sin(a) * d, vx: Math.cos(a) * 0.25, vy: -0.35 - Math.random() * 0.4, g: -0.004, life: 0, max: 900 + Math.random() * 700, r: hexSize * (0.28 + Math.random() * 0.3), kind: 'smoke' });
    }
  }
  function stepParticles(dt) {
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life += dt;
      if (p.life >= p.max) { particles.splice(i, 1); continue; }
      p.x += p.vx * (dt / 16); p.y += p.vy * (dt / 16);
      p.vy += p.g * (dt / 16);
      if (p.kind !== 'smoke') { p.vx *= 0.985; p.vy *= 0.985; }
    }
  }
  function drawParticles(ctx) {
    if (!particles.length) return;
    ctx.save();
    for (const p of particles) {
      const k = p.life / p.max;
      if (p.kind === 'smoke') {
        const a = (1 - k) * 0.36, r = p.r * (0.7 + k * 1.5);
        const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r);
        g.addColorStop(0, 'rgba(72,66,58,' + a.toFixed(3) + ')');
        g.addColorStop(1, 'rgba(40,36,32,0)');
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, 6.2832); ctx.fill();
      } else {
        const a = 1 - k;
        ctx.fillStyle = p.kind === 'spark'
          ? 'rgba(255,' + Math.round(210 - 110 * k) + ',110,' + a.toFixed(3) + ')'
          : 'rgba(120,104,84,' + (a * 0.8).toFixed(3) + ')';
        ctx.beginPath(); ctx.arc(p.x, p.y, p.r * (1 - k * 0.5), 0, 6.2832); ctx.fill();
      }
    }
    ctx.restore();
  }
  /** 命中瞬间触发一次：震动 + 粒子 + 焦痕 */
  function impactFx(it, p) {
    if (it._imp) return;
    const th = it.kind === 'tracer' ? 0.40 : it.kind === 'shell' ? 0.58 : it.kind === 'salvo' ? 0.82 : (it.kind === 'burst' ? 0.02 : -1);
    if (th < 0 || p < th) return;
    it._imp = true;
    impactCount++;
    const hex = it.to || it.at;
    if (!hex) return;
    const big = it.kind !== 'tracer';
    const hit = it.hit !== false;
    if (hit) { addShake(big ? 9 : 5); addScorch(hex, big); }
    spawnBurst(fxPix(hex), big, hit);
  }
  /** 回放时镜头跟随当前动作（动作跑到视口边缘外时平滑拉回） */
  function followFxCam(now) {
    if (!followFx || !fxItems.length) return;
    const t = fxTime;
    let cur = null;
    for (const it of fxItems) { if (t >= it.start && t <= it.start + it.dur) { cur = it; break; } }
    if (!cur) return;
    const h = cur.to || cur.at || (cur.route ? cur.route[cur.route.length - 1] : null);
    if (!h) return;
    const p = GC.hexToPixel(h, hexSize);
    const sx = originX + p.x, sy = originY + p.y;
    const mx = cam.W * 0.22, my = cam.H * 0.22;
    let dx = 0, dy = 0;
    if (sx < mx) dx = mx - sx; else if (sx > cam.W - mx) dx = (cam.W - mx) - sx;
    if (sy < my) dy = my - sy; else if (sy > cam.H - my) dy = (cam.H - my) - sy;
    if (dx || dy) { cam.panX += dx * 0.12; cam.panY += dy * 0.12; }
  }

  /* ---------------------------------------------------------------- 绘制 */
  function drawFx(ctx, now) {
    if (!fxItems.length && !particles.length) return;
    const t = fxTime;
    ctx.save();
    for (const it of fxItems) {
      const p = (t - it.start) / it.dur;
      if (p < 0 || p > 1.4) continue;
      impactFx(it, p);
      if (it.kind === 'tracer') drawTracer(ctx, it, p);
      else if (it.kind === 'shell') drawShell(ctx, it, p);
      else if (it.kind === 'salvo') drawSalvo(ctx, it, p);
      else if (it.kind === 'burst') drawBurst(ctx, it, p);
      else if (it.kind === 'smoke') drawSmoke(ctx, it, p);
      else if (it.kind === 'move') drawMoveTrail(ctx, it, p);
      else if (it.kind === 'sortie') drawSortie(ctx, it, p);
      else if (it.kind === 'alert') drawAlert(ctx, it, p);
      else if (it.kind === 'dogfight') drawDogfight(ctx, it, p);
    }
    drawParticles(ctx);
    ctx.restore();
  }

  /** 沿路径取插值点（像素坐标） */
  function routePoint(route, p) {
    const pts = route.map(h => fxPix(h));
    const segs = [];
    let total = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      const d = Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y);
      segs.push(d); total += d;
    }
    if (!total) return { x: pts[0].x, y: pts[0].y, idx: 0 };
    let rest = total * p;
    for (let i = 0; i < segs.length; i++) {
      if (rest <= segs[i] || i === segs.length - 1) {
        const k = segs[i] ? rest / segs[i] : 1;
        return {
          x: pts[i].x + (pts[i + 1].x - pts[i].x) * k,
          y: pts[i].y + (pts[i + 1].y - pts[i].y) * k,
          idx: i + (k > 0.5 ? 1 : 0)
        };
      }
      rest -= segs[i];
    }
    return { x: pts[pts.length - 1].x, y: pts[pts.length - 1].y, idx: pts.length - 1 };
  }
  /** 机动：航迹虚线 + 沿途扬尘 + 行进指示环 */
  function drawMoveTrail(ctx, it, p) {
    const route = it.route || [];
    if (route.length < 2) return;
    ctx.save();
    ctx.strokeStyle = it.forced ? 'rgba(255,170,90,0.5)' : 'rgba(170,205,235,0.4)';
    ctx.lineWidth = 1.8;
    ctx.setLineDash([5, 6]);
    ctx.beginPath();
    route.forEach(function (h, i) { const q = fxPix(h); if (i === 0) ctx.moveTo(q.x, q.y); else ctx.lineTo(q.x, q.y); });
    ctx.stroke();
    ctx.setLineDash([]);
    // 扬尘：沿航迹按进度冒出
    const dust = Math.max(1, Math.floor(p * 10));
    for (let i = 0; i < dust; i++) {
      const s = Math.max(0, p - i * 0.055);
      const pt = routePoint(route, s);
      const a = (1 - i / 11) * 0.46;
      ctx.fillStyle = 'rgba(206,192,166,' + a.toFixed(3) + ')';
      ctx.beginPath(); ctx.arc(pt.x + (i % 2 ? 5 : -5), pt.y + 4, 5 + i * 0.9, 0, 6.2832); ctx.fill();
    }
    // 行进指示环（标出正在移动的单位）
    const cur = routePoint(route, p);
    ctx.strokeStyle = it.forced ? 'rgba(255,178,96,0.75)' : 'rgba(150,205,245,0.7)';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(cur.x, cur.y, hexSize * 0.72, 0, 6.2832); ctx.stroke();
    ctx.restore();
  }
  /** 机动中的单位当前应在的位置（用于覆盖图标实位） */
  function fxAnimPos(unitId, now) {
    if (!fxItems.length) return null;
    const t = fxTime;
    for (const it of fxItems) {
      if (it.kind !== 'move' || it.unit !== unitId) continue;
      const p = (t - it.start) / it.dur;
      if (p < 0 || p > 1) continue;
      const route = it.route || [];
      if (route.length < 2) return null;
      const pt = routePoint(route, p);
      const hex = route[Math.min(route.length - 1, pt.idx)];
      return { hex: hex, px: { x: pt.x, y: pt.y } };
    }
    return null;
  }
  /** 命中闪光：火球 + 冲击环 + 碎片 + 浮动伤害数字 + 全屏余晖 */
  function drawFlash(ctx, c, k, hit, big, dmg) {
    const r = (big ? 30 : 20) * (0.35 + k * 1.5);
    const a = Math.max(0, 1 - k);
    if (hit) {
      const g = ctx.createRadialGradient(c.x, c.y, 0, c.x, c.y, r);
      g.addColorStop(0, 'rgba(255,250,232,' + (0.96 * a).toFixed(3) + ')');
      g.addColorStop(0.35, 'rgba(255,176,64,' + (0.82 * a).toFixed(3) + ')');
      g.addColorStop(0.7, 'rgba(226,86,26,' + (0.42 * a).toFixed(3) + ')');
      g.addColorStop(1, 'rgba(170,40,12,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(c.x, c.y, r, 0, 6.2832); ctx.fill();
      // 全屏余晖：命中瞬间整张地图泛起暖光，确保战斗被「看见」
      if (k < 0.45 && big) {
        const W = ctx.canvas.width, H = ctx.canvas.height;
        const sg = ctx.createRadialGradient(c.x, c.y, 0, c.x, c.y, Math.max(W, H) * 0.7);
        sg.addColorStop(0, 'rgba(255,196,110,' + (0.20 * (1 - k / 0.45)).toFixed(3) + ')');
        sg.addColorStop(1, 'rgba(255,120,40,0)');
        ctx.fillStyle = sg;
        ctx.fillRect(0, 0, W, H);
      }
    } else {
      const g = ctx.createRadialGradient(c.x, c.y, 0, c.x, c.y, r);
      g.addColorStop(0, 'rgba(196,182,158,' + (0.62 * a).toFixed(3) + ')');
      g.addColorStop(1, 'rgba(110,100,86,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(c.x, c.y, r, 0, 6.2832); ctx.fill();
    }
    // 冲击环（扩散更远更明显）
    if (k < 0.85) {
      ctx.strokeStyle = hit ? 'rgba(255,214,140,' + (0.75 * (1 - k / 0.85)).toFixed(3) + ')' : 'rgba(180,170,150,0.3)';
      ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.arc(c.x, c.y, r * (1.2 + k * 1.6), 0, 6.2832); ctx.stroke();
      ctx.strokeStyle = hit ? 'rgba(255,236,190,' + (0.45 * (1 - k / 0.85)).toFixed(3) + ')' : 'rgba(160,150,132,0.16)';
      ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.arc(c.x, c.y, r * (1.6 + k * 2.2), 0, 6.2832); ctx.stroke();
    }
    // 碎片
    if (hit) {
      ctx.strokeStyle = 'rgba(255,202,120,' + (0.7 * a).toFixed(3) + ')';
      ctx.lineWidth = 1.6;
      for (let i = 0; i < 8; i++) {
        const ang = (i / 8) * 6.2832 + it_seed(i);
        const d = r * (1.1 + 0.7 * k);
        ctx.beginPath();
        ctx.moveTo(c.x + Math.cos(ang) * d * 0.45, c.y + Math.sin(ang) * d * 0.45);
        ctx.lineTo(c.x + Math.cos(ang) * d, c.y + Math.sin(ang) * d);
        ctx.stroke();
      }
    }
    // 浮动伤害数字（命中：伤害值；未命中：提示）
    if (k > 0.05 && k < 0.95) {
      const t = (k - 0.05) / 0.9;
      const dy = -20 - t * 22;
      const alpha = 1 - t * t;
      ctx.font = 'bold 15px "Cascadia Mono", Consolas, monospace';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const txt = hit ? ('-' + Math.round(dmg || 0)) : '未命中';
      ctx.fillStyle = 'rgba(0,0,0,' + (0.75 * alpha).toFixed(3) + ')';
      ctx.fillText(txt, c.x + 1.5, c.y + dy + 1.5);
      ctx.fillStyle = hit ? ('rgba(255,228,164,' + alpha.toFixed(3) + ')') : ('rgba(198,190,172,' + alpha.toFixed(3) + ')');
      ctx.fillText(txt, c.x, c.y + dy);
    }
  }
  /** 冲击烟柱：命中后持续升腾的烟团，让战斗留下「痕迹」 */
  function drawSmoke(ctx, it, p) {
    const c = fxPix(it.at);
    ctx.save();
    for (let i = 0; i < 5; i++) {
      const t = p - i * 0.10;
      if (t <= 0 || t >= 1) continue;
      const rise = t * 42;
      const r = 7 + t * 13;
      const alpha = (1 - t) * 0.42;
      const x = c.x + Math.sin((i * 1.7) + t * 3.2) * 7;
      const y = c.y - rise;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, 'rgba(172,162,148,' + Math.min(0.75, alpha * 1.5).toFixed(3) + ')');
      g.addColorStop(0.55, 'rgba(116,108,96,' + (alpha * 0.95).toFixed(3) + ')');
      g.addColorStop(1, 'rgba(60,56,50,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(x, y, r, 0, 6.2832); ctx.fill();
    }
    ctx.restore();
  }
  function it_seed(i) { return (i * 2.399963) % 6.2832; }

  /** 直瞄曳光弹：枪口闪光 + 加粗曳光 + 命中爆炸 */
  function drawTracer(ctx, it, p) {
    const a = fxPix(it.from), b = fxPix(it.to);
    const fly = Math.min(1, p / 0.40);
    const hx = a.x + (b.x - a.x) * fly, hy = a.y + (b.y - a.y) * fly;
    const tail = Math.max(0, fly - 0.42);
    // 枪口闪光
    if (p < 0.22) {
      const k = 1 - p / 0.22;
      const g = ctx.createRadialGradient(a.x, a.y, 0, a.x, a.y, 11 * k + 4);
      g.addColorStop(0, 'rgba(255,246,206,' + (0.9 * k).toFixed(3) + ')');
      g.addColorStop(1, 'rgba(255,150,40,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(a.x, a.y, 11 * k + 4, 0, 6.2832); ctx.fill();
    }
    // 曳光尾迹（加粗 + 辉光）；命中后迅速淡出，不留在场上
    const fade = p > 0.40 ? Math.max(0, 1 - (p - 0.40) / 0.10) : 1;
    if (fade > 0) {
      ctx.save();
      ctx.globalAlpha = fade;
      ctx.shadowColor = 'rgba(255,190,90,0.9)';
      ctx.shadowBlur = 8;
      ctx.strokeStyle = 'rgba(255,228,160,0.95)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(a.x + (b.x - a.x) * tail, a.y + (b.y - a.y) * tail);
      ctx.lineTo(hx, hy);
      ctx.stroke();
      ctx.restore();
      // 弹头
      ctx.fillStyle = '#fff8dc';
      ctx.beginPath(); ctx.arc(hx, hy, 3.4, 0, 6.2832); ctx.fill();
    }
    if (!it._s0 && p > 0) { it._s0 = true; sfx('gun'); }
    if (p > 0.40) {
      const k = Math.min(1, (p - 0.40) / 0.60);
      drawFlash(ctx, b, k, it.hit, false, it.dmg);
      if (!it._s1 && k > 0.05) { it._s1 = true; sfx(it.hit ? 'hit' : 'miss'); }
    }
  }

  /** 曲射炮弹：抛物线 + 烟迹 */
  function drawShell(ctx, it, p) {
    const a = fxPix(it.from), b = fxPix(it.to);
    const fly = Math.min(1, p / 0.58);
    const arc = Math.min(70, Math.hypot(b.x - a.x, b.y - a.y) * 0.42);
    const hx = a.x + (b.x - a.x) * fly;
    const hy = a.y + (b.y - a.y) * fly - Math.sin(fly * Math.PI) * arc;
    // 烟迹
    ctx.strokeStyle = 'rgba(200,196,188,0.32)';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    for (let i = 0; i <= 8; i++) {
      const s = Math.max(0, fly - i * 0.06);
      const px = a.x + (b.x - a.x) * s, py = a.y + (b.y - a.y) * s - Math.sin(s * Math.PI) * arc;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.stroke();
    // 弹体
    ctx.fillStyle = '#2b3038';
    ctx.beginPath(); ctx.ellipse(hx, hy, 3.2, 2.1, 0, 0, 6.2832); ctx.fill();
    ctx.fillStyle = 'rgba(255,200,120,0.85)';
    ctx.beginPath(); ctx.arc(hx, hy - 1.4, 1.2, 0, 6.2832); ctx.fill();
    if (!it._s0 && p > 0) { it._s0 = true; sfx('shell'); }
    if (p > 0.58) {
      const k = Math.min(1, (p - 0.58) / 0.42);
      drawFlash(ctx, b, k, it.hit, true, it.dmg);
      if (!it._s1 && k > 0.05) { it._s1 = true; sfx(it.hit ? 'hit' : 'miss'); }
    }
  }

  /** 火力节点齐射：火箭炮 / 弹道导弹 / 巡航导弹 */
  function drawSalvo(ctx, it, p) {
    const a = fxPix(it.from), b = fxPix(it.to);
    const n = 4;
    const isMissile = it.weapon === 'cmissile';
    for (let i = 0; i < n; i++) {
      const off = i * 0.07;
      const q = (p - off) / (1 - off * 0.8);
      if (q <= 0 || q > 1.05) continue;
      const f = Math.min(1, q);
      const lift = isMissile ? 0.34 : 0.20;
      const arc = Math.min(120, Math.hypot(b.x - a.x, b.y - a.y) * lift);
      const hx = a.x + (b.x - a.x) * f;
      const hy = a.y + (b.y - a.y) * f - Math.sin(f * Math.PI) * arc;
      // 尾焰
      const tailLen = isMissile ? 26 : 16;
      const g = ctx.createLinearGradient(hx, hy, hx, hy + tailLen);
      g.addColorStop(0, 'rgba(255,236,170,0.95)');
      g.addColorStop(0.4, 'rgba(255,140,50,0.6)');
      g.addColorStop(1, 'rgba(255,90,30,0)');
      ctx.strokeStyle = g;
      ctx.lineWidth = isMissile ? 3.2 : 4.2;
      ctx.beginPath(); ctx.moveTo(hx, hy); ctx.lineTo(hx, hy + tailLen); ctx.stroke();
      // 弹头
      ctx.fillStyle = '#f4efe2';
      ctx.beginPath(); ctx.ellipse(hx, hy, isMissile ? 2.2 : 1.8, isMissile ? 3.4 : 2.6, 0, 0, 6.2832); ctx.fill();
    }
    if (!it._s0 && p > 0) { it._s0 = true; sfx('rocket'); }
    if (p > 0.82) {
      const k = Math.min(1, (p - 0.82) / 0.18);
      drawFlash(ctx, b, k, true, true);
      if (!it._s1 && k > 0.05) { it._s1 = true; sfx('boom'); }
    }
  }

  /** 爆炸（火力节点落点 / 航弹 / 遮断空爆） */
  function drawBurst(ctx, it, p) {
    const c = fxPix(it.at);
    drawFlash(ctx, c, Math.min(1, p), it.hit, it.big, it.dmg);
    if (!it._s0 && p > 0) { it._s0 = true; sfx(it.big ? 'boom' : 'hit'); }
  }

  /** 飞机航路：从基地飞向目标（绕飞则沿折线） */
  function drawSortie(ctx, it, p) {
    const f = Math.min(1, p);
    let x, y;
    if (it.path && it.path.length) {
      const pts = [it.from].concat(it.path).concat([it.to]);
      let total = 0; const segs = [];
      for (let i = 0; i < pts.length - 1; i++) {
        const A = fxPix(pts[i]), B = fxPix(pts[i + 1]);
        const d = Math.hypot(B.x - A.x, B.y - A.y);
        segs.push({ A: A, B: B, d: d }); total += d;
      }
      let rest = total * f;
      for (const s of segs) {
        if (rest <= s.d || s.d === 0) {
          const k = s.d === 0 ? 1 : rest / s.d;
          x = s.A.x + (s.B.x - s.A.x) * k; y = s.A.y + (s.B.y - s.A.y) * k;
          break;
        }
        rest -= s.d;
        x = s.B.x; y = s.B.y;
      }
    } else {
      const a = fxPix(it.from), b = fxPix(it.to);
      x = a.x + (b.x - a.x) * f; y = a.y + (b.y - a.y) * f;
    }
    // 航迹
    ctx.strokeStyle = 'rgba(150,205,245,0.32)';
    ctx.lineWidth = 1.2;
    ctx.setLineDash([4, 5]);
    ctx.beginPath();
    const a0 = fxPix(it.from);
    ctx.moveTo(a0.x, a0.y); ctx.lineTo(x, y);
    ctx.stroke();
    ctx.setLineDash([]);
    // 机翼三角
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(Math.PI / 6);
    ctx.fillStyle = '#dceaf6';
    ctx.strokeStyle = '#2b3644';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, -7); ctx.lineTo(5.5, 6); ctx.lineTo(0, 3); ctx.lineTo(-5.5, 6);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.restore();
    if (!it._s0 && p > 0) { it._s0 = true; sfx('aircraft'); }
  }

  /** 被拦截告警 */
  function drawAlert(ctx, it, p) {
    const c = fxPix(G && it.at ? it.at : { q: 0, r: 0 });
    const k = Math.abs(Math.sin(p * 7));
    ctx.strokeStyle = 'rgba(240,120,90,' + (0.5 + 0.4 * k).toFixed(3) + ')';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(c.x, c.y, 10 + 4 * k, 0, 6.2832); ctx.stroke();
    ctx.fillStyle = 'rgba(255,190,160,0.9)';
    ctx.font = 'bold 13px sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('!', c.x, c.y);
    if (!it._s0 && p > 0) { it._s0 = true; sfx('intercept'); }
  }

  /** 空战：两机交错 */
  function drawDogfight(ctx, it, p) {
    const c = fxPix(it.at);
    const r = 16 + 6 * Math.sin(p * 6);
    ctx.strokeStyle = 'rgba(255,170,120,0.85)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 2; i++) {
      const ang = p * 9 + i * 1.57;
      const x = c.x + Math.cos(ang) * r, y = c.y + Math.sin(ang) * r;
      ctx.beginPath();
      ctx.moveTo(x - 4, y - 4); ctx.lineTo(x + 4, y + 4);
      ctx.moveTo(x + 4, y - 4); ctx.lineTo(x - 4, y + 4);
      ctx.stroke();
    }
    if (!it._s0 && p > 0) { it._s0 = true; sfx('intercept'); }
  }

  /** 战损通报：把结算事件中的损失整理成情报条目（《04》§16.16）
   *  我方单位损失 / 敌方单位被我摧毁 → 都要有可读的情报信息 */
  function collectCasualties(events) {
    events.forEach(e => {
      if (e.type !== 'destroyed' && e.type !== 'node_destroyed') return;
      const mine = e.side === 'A';
      const bySide = mine ? '敌方' : '我方';       // 击杀方与损失方必为相反阵营
      const cause = (GC.CAUSE_LABEL && GC.CAUSE_LABEL[e.cause]) || '不明原因';
      const byName = e.byName || '不明单位';
      casualtyLog.unshift({
        turn: G ? G.roundsPlayed : 0,
        kind: mine ? 'loss' : 'kill',
        name: e.name,
        q: e.q, r: e.r,
        byName: byName,
        bySide: bySide,
        cause: cause,
        text: mine
          ? ('我方损失：' + e.name + ' 在 (' + e.q + ',' + e.r + ') 遭 ' + bySide + byName + ' 击毁（' + cause + '）')
          : ('我方战果：我方' + byName + ' 在 (' + e.q + ',' + e.r + ') 击毁敌方 ' + e.name + '（' + cause + '）')
      });
    });
    if (casualtyLog.length > 40) casualtyLog = casualtyLog.slice(0, 40);
  }

  /** 回合战情通报弹层（v1.36）：以规范军语呈现战况综述、敌我行动与战果、统计与评估 */
  function buildTurnBriefingModal(b) {
    const ov = el('div', 'modal resolve brief');
    ov.appendChild(el('h2', null, b.title));
    ov.appendChild(el('p', 'sub', '我军 · ' + b.faction.ours + '　对　敌军 · ' + b.faction.theirs + '　·　第 ' + b.turn + ' 回合结算'));
    const sum = el('div', 'brief-sec brief-summary');
    sum.appendChild(el('h3', null, '一、战况综述'));
    const sul = el('ul', 'brief-sum');
    b.summary.forEach(t => sul.appendChild(el('li', null, t)));
    sum.appendChild(sul);
    const sumSet = new Set(b.summary);
    const extra = [];
    (b.neutral || []).forEach(g => g.items.forEach(it => { if (it.type === 'vp') return; if (!sumSet.has(it.text)) extra.push(it.text); }));
    if (extra.length) {
      const nul = el('ul', 'brief-sum brief-neutral');
      extra.forEach(t => nul.appendChild(el('li', null, t)));
      sum.appendChild(nul);
    }
    ov.appendChild(sum);
    const sideBlock = (title, sideData, fallback) => {
      const sec = el('div', 'brief-sec brief-side');
      sec.appendChild(el('h3', null, title));
      if (!sideData.groups.length) {
        sec.appendChild(el('div', 'brief-empty', fallback));
        return sec;
      }
      sideData.groups.forEach(g => {
        const grp = el('div', 'brief-grp');
        grp.appendChild(el('div', 'bg-name', g.name + '（' + g.items.length + '）'));
        const ul = el('ul', 'resolve-list');
        g.items.forEach(it => {
          const li = el('li');
          li.appendChild(el('span', 'rs', sideData.side === 'A' ? '我' : '敌'));
          li.appendChild(el('span', 'rt', it.text));
          ul.appendChild(li);
        });
        grp.appendChild(ul);
        sec.appendChild(grp);
      });
      return sec;
    };
    ov.appendChild(sideBlock('二、我军行动与战果', b.ours, '本回合我军未实施新的作战行动。'));
    ov.appendChild(sideBlock('三、敌军行动与战果', b.theirs, '本回合敌军未见明显行动。'));
    const statSec = el('div', 'brief-sec brief-stats');
    statSec.appendChild(el('h3', null, '四、战果与损失统计'));
    const grid = el('div', 'brief-stat-grid');
    const statCol = (title, t, killLabel, lossLabel) => {
      const c = el('div', 'bs-col');
      c.appendChild(el('h4', null, title));
      const rows = [
        ['命中', t.hits + ' 次'],
        [killLabel, t.kills.length + (t.kills.length ? '（' + t.kills.join('、') + '）' : '')],
        ['重创 / 受创', t.heavy + ' / ' + t.light],
        [lossLabel, t.losses.length + (t.losses.length ? '（' + t.losses.join('、') + '）' : '')]
      ];
      rows.forEach(r => {
        const row = el('div', 'bs-row');
        row.appendChild(el('span', 'bs-k', r[0]));
        row.appendChild(el('span', 'bs-v', r[1]));
        c.appendChild(row);
      });
      return c;
    };
    grid.appendChild(statCol('我军战果', b.stats.ours, '击毁敌方目标', '我方损失'));
    grid.appendChild(statCol('敌军战果', b.stats.theirs, '击毁我方目标', '敌方损失'));
    statSec.appendChild(grid);
    ov.appendChild(statSec);
    const ass = el('div', 'brief-sec brief-assess');
    ass.appendChild(el('h3', null, '五、态势评估'));
    ass.appendChild(el('p', 'brief-assess-txt', b.assessment));
    ov.appendChild(ass);
    const foot = el('div', 'modal-foot');
    const btn = el('button', 'primary', '继续');
    btn.addEventListener('click', () => { hideOverlay(); snapshotTurn(); render(); });
    foot.appendChild(btn);
    ov.appendChild(foot);
    return ov;
  }

  function doEndTurn() {
    if (!G || G.phase !== 'command') return;
    turnSnap = null; turnSnapLogLen = 0;   // 结算开始后不可再重来本回合
    // v1.46（B8）：结算前先取托管预案，结算后把「CP 花在哪 / 谁前出暴露」写进战报日志
    const plan = GC.autoPlan ? GC.autoPlan(G, 'A') : null;
    const res = GC.endCommandPhase(G);
    lastEvents = res.events;
    collectCasualties(res.events);
    if (plan) {
      const summary = autoPlanSummary(plan);
      if (summary) logLines.push('我｜' + summary);
    }
    res.events.forEach(e => { if (e.text) logLines.push((e.side === 'A' ? '我' : '敌') + '｜' + e.text); });
    if (logLines.length > 60) logLines = logLines.slice(-60);
    const showResult = () => {
      if (res.result) { showDebrief(); }
      else {
        const brief = GC.buildTurnBriefing(G, res.events);
        lastBriefing = brief;
        showOverlay('resolve', buildTurnBriefingModal(brief));
      }
    };
    render();
    // 战斗特效回放：回放结束后再弹结算面板（可点击地图或按 Enter 跳过）
    const fxCount = playFx(res.events, showResult);
    if (!fxCount) showResult();
  }

  /* ---------------------------------------------------------------- 渲染 */
  function drawLegend() {
    const box = $('.legend');
    if (!box) return;
    box.innerHTML = '';
    box.classList.toggle('mini', !legendOpen);
    // 默认收起为右下角小按钮，不再常驻遮挡地图；按 L 或点击展开
    if (!legendOpen) {
      const t = el('button', 'legend-toggle', '图例 ▸');
      t.title = '展开地形与符号图例（L）';
      t.addEventListener('click', e => { e.stopPropagation(); legendOpen = true; drawLegend(); });
      box.appendChild(t);
      return;
    }
    const head = el('div', 'lg-head');
    head.appendChild(el('div', 'lg-title', '图例'));
    const close = el('button', 'lg-close', '收起');
    close.title = '收起图例（L）';
    close.addEventListener('click', e => { e.stopPropagation(); legendOpen = false; drawLegend(); });
    head.appendChild(close);
    box.appendChild(head);
    const grid = el('div', 'lg-grid');
    // 图例必须覆盖实际可能出现的全部地形：水域（T07 河流 / T11 近海 / T12 滩涂）与桥
    ['T01', 'T02', 'T03', 'T04', 'T05', 'T06', 'T07', 'T08', 'T09', 'T10', 'T11', 'T12', 'TBR'].forEach(id => {
      const item = el('div', 'lg-item');
      const sw = el('span', 'lg-sw');
      sw.style.background = (TERRAIN_BASE[id] || [TERRAIN_COLOR[id]])[0];
      item.appendChild(sw);
      item.appendChild(el('span', 'lg-name', GC.TERRAIN[id].name));
      grid.appendChild(item);
    });
    box.appendChild(grid);
    const sym = el('div', 'lg-sym');
    const vp = el('span', 'lg-sym-item');
    const vpd = el('i', 'lg-vp'); vp.appendChild(vpd);
    vp.appendChild(el('span', null, '控制点'));
    sym.appendChild(vp);
    const al = el('span', 'lg-sym-item');
    const ald = el('i', 'lg-ally'); ald.textContent = '坦'; al.appendChild(ald);
    al.appendChild(el('span', null, '己方单位'));
    sym.appendChild(al);
    const en = el('span', 'lg-sym-item');
    const end = el('i', 'lg-enemy'); end.textContent = '坦'; en.appendChild(end);
    en.appendChild(el('span', null, '敌方（虚线=情报未精确）'));
    sym.appendChild(en);
    const dz = el('span', 'lg-sym-item');
    const dzd = el('i', 'lg-zone'); dz.appendChild(dzd);
    dz.appendChild(el('span', null, '敌集结区'));
    sym.appendChild(dz);
    const nd = el('span', 'lg-sym-item');
    const ndd = el('i', 'lg-node'); ndd.textContent = '火'; nd.appendChild(ndd);
    nd.appendChild(el('span', null, '火力节点（矩形）'));
    sym.appendChild(nd);
    // v1.46（B4）：地形掩体晕染——一眼看出哪里好守（v1.47 弱化为色晕/斜纹，不用数字块）
    const cv = el('span', 'lg-sym-item');
    cv.appendChild(el('i', 'lg-cover'));
    cv.appendChild(el('span', null, '淡色晕染 + 格内点 = 地形防御加成（点越多越好守）'));
    sym.appendChild(cv);
    // v1.48：朝向 / 射界 / 目标弧 / 烟幕（A7 · A6/J）
    const fc = el('span', 'lg-sym-item');
    const fcd = el('i', 'lg-cover');
    fcd.style.background = 'linear-gradient(90deg,rgba(255,185,110,.85),rgba(140,225,255,.85))';
    fc.appendChild(fcd);
    fc.appendChild(el('span', null, '单位外缺口=朝向；橙扇区=射界（±120°）；青虚线扇区=目标弧（自动交战）'));
    sym.appendChild(fc);
    const sk = el('span', 'lg-sym-item');
    const skd = el('i', 'lg-cover');
    skd.style.background = 'rgba(200,206,216,.7)';
    sk.appendChild(skd);
    sk.appendChild(el('span', null, '灰色云雾=烟幕（遮断直瞄视线 / 遮蔽区内目标）'));
    sym.appendChild(sk);
    box.appendChild(sym);
  }

  function drawSpacePanel() {
    const p = $('.left');
    const box = el('div', 'space-box');
    box.appendChild(el('h4', null, '天基能力'));
    const mine = GC.spaceCardsOf(G, 'A');
    const anyGlobal = mine.some(c => c.global);
    if (anyGlobal) {
      box.appendChild(el('div', 'sc-badge', '全域天基体系 · 强抗电子干扰（瘫痪减半）'));
    }
    if (!mine.length) box.appendChild(el('div', 'dim', '本方无天基能力'));
    mine.forEach(c => {
      const row = el('div', 'space-card' + (c.state === 'jammed' ? ' jammed' : ''));
      const nm = el('div', 'sc-name', c.capabilityId + ' · ' + GC.spaceCapName(c.capabilityId));
      row.appendChild(nm);
      row.appendChild(el('div', 'sc-meta', c.orbitBand + ' · 重访 ' + c.revisitTurns + ' · ' + (c.global ? '全域覆盖' : '半径 ' + c.coverageRadius) +
        (c.global ? ' · 抗干扰 ' + Math.round((c.jamResist || 0) * 100) + '%' : '')));
      row.appendChild(el('div', 'sc-meta', c.state === 'jammed'
        ? ('已瘫痪 ' + c.jamTurnsLeft + ' 回合' + (c.global ? '（抗干扰：较标准档减半）' : ''))
        : ('下次过顶 ' + Math.max(0, c.lastPassRound + c.revisitTurns - G.turn) + ' 回合' + (c.capabilityId === 'SPACE_INTERCEPT' ? ' · 余量 ' + c.interceptCharges : ''))));
      box.appendChild(row);
    });
    // 敌方能力卡：仅在探测到敌方天基计划后可见（《03》§20.2.7 不得盲反卫）
    if ((G.spaceProgramIntel.A || 0) >= GC.K.SPACE.programIntelForDetection) {
      box.appendChild(el('h4', null, '敌方天基（已探测）'));
      GC.spaceCardsOf(G, 'B').forEach(c => {
        const row = el('div', 'space-card enemy' + (c.state === 'jammed' ? ' jammed' : ''));
        row.appendChild(el('div', 'sc-name', c.capabilityId + ' · ' + GC.spaceCapName(c.capabilityId)));
        row.appendChild(el('div', 'sc-meta', c.orbitBand + ' · ' + (c.global ? '全域覆盖' : '覆盖半径 ' + c.coverageRadius) + (c.state === 'jammed' ? ' · 已瘫痪' : '')));
        box.appendChild(row);
      });
    } else {
      box.appendChild(el('div', 'dim', '敌方天基计划：未探测'));
    }
    p.appendChild(box);
  }

  /** 战略火箭军支援状态面板（v1.35，仅种花家阵营显示）：余量 / 冷却 / 呼叫入口提示 */
  function drawRocketPanel() {
    const p = $('.left');
    if (!G || !GC.rocketHasSupport(G, 'A')) return;
    const info = GC.rocketSupportStatus(G, 'A');
    const rs = GC.K.ROCKET_SUPPORT;
    const box = el('div', 'rocket-box');
    box.appendChild(el('h4', null, '战略火箭军支援'));
    box.appendChild(el('div', 'rb-badge', '可呼叫战略导弹齐射 · ' + info.cpCost + ' CP/次 · 射程全域'));
    box.appendChild(el('div', 'sc-meta', '余量 ' + info.left + '/' + info.max + ' · ' + (info.cooldownLeft > 0 ? '冷却 ' + info.cooldownLeft + ' 回合' : '就绪') + ' · 齐射 ' + rs.rounds + ' 发'));
    let st, cls = 'sc-meta';
    if (!info.caller) { st = '指挥所已被摧毁，无法呼叫'; cls += ' rb-off'; }
    else if (info.left <= 0) { st = '本局支援次数已用尽'; cls += ' rb-off'; }
    else if (info.cooldownLeft > 0) { st = '冷却中：' + info.cooldownLeft + ' 回合后恢复'; cls += ' rb-off'; }
    else if (!info.chainUp) { st = '指挥链中断，无法呼叫'; cls += ' rb-off'; }
    else if (info.cpLeft < info.cpCost) { st = '指挥点不足（当前余 ' + info.cpLeft + '），可先下达其他指令后再看'; cls += ' rb-off'; }
    else { st = '已就绪：选中指挥所 → 指令「火箭军支援」→ 选已侦察目标区'; cls += ' rb-ok'; }
    box.appendChild(el('div', cls, st));
    p.appendChild(box);
  }

  function render() {
    if (!G) { $('.topbar').innerHTML = ''; $('.left').innerHTML = ''; $('.right').innerHTML = ''; $('.logbar').innerHTML = ''; return; }
    roadSigCache = '';                      // 对局状态可能已变（工兵开路等），下次取地形层时重算道路签名
    drawTop();
    drawLeft();
    drawRight();
    drawLog();
    drawHint();
    drawLegend();
    drawSpacePanel();
    drawRocketPanel();
    if (pending && pending.kind === 'node_fire') renderNodeConfirm();
    if (pending && pending.kind === 'air_fire') renderAirConfirm();
    if (pending && pending.kind === 'rocket_support') renderRocketConfirm();
    draw();
    renderSystemLegend();
  }

  const HINT_TIPS = [
    '侦察班前出摸清敌情，情报 L2 才能开火（L0/L1 选不中）',
    '火力打击优先于机动结算：先开火，后移动',
    '控制点占领即锁定，但得走过去才守得住',
    '斜线阴影区＝敌方集结区（只有区域，没有位置）',
    '装甲可「强行军」无视地形，代价是下回合整备不能开火',
    '察打一体无人机视野最大、机动最快，但很脆（DEF 35）',
    '右栏敌方列表直接给出命中与伤害，开火前先看那行数',
    '空军半自动：选机场后每架飞机已按机型推荐任务与目标，「执行」或「一键执行推荐」即可；种花家与鹰酱的预警机 32 hex 探测、双机组无缝轮换全天候值守',
    '镜头：滚轮缩放 · 按住拖动平移 · F 聚焦选中 · Tab 切换单位 · 0 复位 · 点击右上小地图跳转',
    '种花家战略火箭军支援：选中指挥所 →「火箭军支援」，2 CP 呼叫 3 发齐射，可打任意已侦察目标区（每局 3 次 · 冷却 2 回合）',
    '快捷键：H 作战目标 · L 图例 · Z 重来本回合 · G 组建集群 · Enter 结束回合 / 跳过回放'
  ];
  function drawHint() {
    const hud = $('.maphint');
    if (!hud) return;
    hud.innerHTML = '';
    if (G.phase !== 'command') return;
    // 默认收起：展开的提示面板会盖住西侧部署区，玩家第一回合看不到自己的部队；完整条目按 H 或点击按钮展开
    if (hintDismissed) {
      const t = el('button', 'hint-toggle', '作战目标 · 提示 ▸');
      t.title = '展开作战目标与战术提示（H）';
      t.addEventListener('click', e => { e.stopPropagation(); hintDismissed = false; drawHint(); });
      hud.appendChild(t);
      return;
    }
    const box = el('div', 'hud-box hint');
    const head = el('div', 'hint-head');
    head.appendChild(el('b', null, '作战目标与战术提示'));
    const close = el('button', 'sm', '收起');
    close.title = '收起（H）';
    close.addEventListener('click', e => { e.stopPropagation(); hintDismissed = true; drawHint(); });
    head.appendChild(close);
    box.appendChild(head);
    const ul = el('div', 'hint-list');
    HINT_TIPS.forEach((t, i) => {
      const row = el('div', 'hint-li');
      row.appendChild(el('span', 'hint-no', String(i + 1)));
      row.appendChild(el('span', 'hint-tx', t));
      ul.appendChild(row);
    });
    box.appendChild(ul);
    hud.appendChild(box);
  }

  function drawTop() {
    const t = $('.topbar');
    t.innerHTML = '';
    const sc = GC.score(G);
    const cp = GC.cpPool(G, 'A') - GC.cpSpent(G, 'A');
    t.appendChild(el('div', 'tb-title', G.scenario.name));
    t.appendChild(el('div', 'tb-item tb-turn', '回合 ' + Math.min(G.turn, G.scenario.spec.maxTurns) + '/' + G.scenario.spec.maxTurns));
    // 回合四阶段指示（《06》§6：情报 → 指挥 → 结算 → 补员）；已完成阶段淡显、当前阶段高亮，不再重复写一遍「阶段」
    const steps = el('div', 'tb-steps');
    const inPlay = G.phase === 'command' || G.phase === 'resolve' || G.phase === 'debrief';
    const curIdx = G.phase === 'command' ? 1 : (G.phase === 'resolve' || G.phase === 'debrief') ? 2 : -1;
    [['情报', 'intel'], ['指挥', 'command'], ['结算', 'resolve'], ['补员', 'supply']].forEach(([nm, key], i) => {
      const on = i === curIdx;
      const done = inPlay && curIdx > i;
      steps.appendChild(el('span', 'tb-step' + (on ? ' on' : '') + (done ? ' done' : ''), nm));
    });
    t.appendChild(steps);
    t.appendChild(el('span', 'tb-sep'));
    // 控制点比分：我方 / 敌方分色显示
    const scoreBox = el('div', 'tb-item tb-score');
    scoreBox.appendChild(el('span', 'tb-k', '控制点'));
    scoreBox.appendChild(el('b', 'tb-a', String(sc.A)));
    scoreBox.appendChild(el('span', 'tb-colon', ' : '));
    scoreBox.appendChild(el('b', 'tb-b', String(sc.B)));
    t.appendChild(scoreBox);
    // 制空权对比条（v1.32）：一眼看清谁掌握制空权
    const sup = GC.airSuperiority(G);
    const supCls = sup.holder === 'A' ? ' hold' : sup.holder === 'B' ? ' lost' : '';
    const supLabel = sup.holder === 'A' ? '我方掌握' : sup.holder === 'B' ? '敌方掌握' : (sup.contested ? '争夺中' : '无');
    const airBox = el('div', 'tb-air' + supCls);
    airBox.appendChild(el('span', 'tb-air-label', '制空权'));
    const airBar = el('div', 'tb-air-bar');
    const total = sup.A + sup.B;
    const minePct = total > 0 ? Math.round((sup.A / total) * 100) : 50;
    const mineBar = el('i', 'mine'); mineBar.style.width = minePct + '%';
    const foeBar = el('i', 'foe'); foeBar.style.width = (100 - minePct) + '%';
    airBar.appendChild(mineBar); airBar.appendChild(foeBar);
    airBox.appendChild(airBar);
    airBox.appendChild(el('span', 'tb-air-txt', supLabel + ' ' + sup.A + ':' + sup.B));
    airBox.title = '制空权：一方空中战力 ≥ 对方 1.5 倍即掌握。掌握制空权可减少己方出击损失，并使对方地面单位暴露。';
    t.appendChild(airBox);
    t.appendChild(el('span', 'tb-sep'));
    // 指挥点：文字 + 刻度，剩余 / 总量一眼可读
    t.appendChild(el('div', 'tb-item tb-cp-txt', '指挥点 ' + cp));
    const cpBox = el('div', 'tb-cp');
    const cpMax = Math.max(cp, GC.cpPool(G, 'A') || 0);
    for (let i = 0; i < cpMax; i++) cpBox.appendChild(el('i', i < cp ? 'on' : null));
    t.appendChild(cpBox);
    t.appendChild(el('div', 'tb-item small tb-fac', GC.FACTIONS[G.playerFaction].name + ' ⚔ ' + GC.FACTIONS[G.aiFaction].name + ' · ' + (DIFF_CN[G.aiDifficulty] || G.aiDifficulty)));
    // 右侧操作区：次要操作（重来 / 音效 / 专注）与主操作（结束回合）分组排布
    const actions = el('div', 'tb-actions');
    const undoBtn = el('button', 'sm tb-undo', '重来本回合 (Z)');
    undoBtn.disabled = !(turnSnap && G.phase === 'command');
    undoBtn.title = '撤销本回合已下达的全部指令，恢复回合开始时的态势（Z）';
    undoBtn.addEventListener('click', () => { undoTurn(); });
    actions.appendChild(undoBtn);
    // 音效开关（程序化合成，无外部音频资源）
    const sndBtn = el('button', 'sm', soundOn() ? '音效 开' : '音效 关');
    sndBtn.addEventListener('click', () => {
      toggleSound();
      sndBtn.textContent = soundOn() ? '音效 开' : '音效 关';
    });
    actions.appendChild(sndBtn);
    // 专注模式：收起两侧面板，地图占满视口（v1.19 布局扩容）
    const focusBtn = el('button', 'sm', focusMode ? '退出专注' : '专注');
    focusBtn.addEventListener('click', () => {
      focusMode = !focusMode;
      const app = $('#app');
      if (app) app.classList.toggle('focus-mode', focusMode);
      draw();
      drawTop();
    });
    actions.appendChild(focusBtn);
    if (G.phase === 'command') {
      const b = el('button', 'primary', '结束回合 (Enter)');
      b.addEventListener('click', doEndTurn);
      actions.appendChild(b);
    }
    t.appendChild(actions);
  }
  function soundOn() { return !!(window.QW_AUDIO && window.QW_AUDIO.enabled); }
  function toggleSound() {
    if (!window.QW_AUDIO) return false;
    return window.QW_AUDIO.toggle();
  }

  function drawLeft() {
    const p = $('.left');
    p.innerHTML = '';
    const head = el('div', 'left-head');
    head.appendChild(el('h3', null, '己方部队 (' + GC.aliveUnits(G, 'A').length + ')'));
    const gb = el('button', 'group-btn' + (groupMode ? ' on' : ''), groupMode ? '退出组建' : '组建集群');
    gb.title = '组建集群（快捷键 G）：多选 2–4 个己方地面单位合并为作战集群（空军的“编队”是另一概念）';
    gb.addEventListener('click', (e) => {
      e.stopPropagation();
      if (!G || G.phase !== 'command') { flash('仅在指挥阶段可组建集群'); return; }
      groupMode = !groupMode;
      if (!groupMode) multiSel = [];
      pending = null;
      render();
    });
    head.appendChild(gb);
    p.appendChild(head);
    // 集群组建栏：组建模式（点击行/地图单位即多选）或 Ctrl/Shift 多选（《04》§16.15）
    if (groupMode || multiSel.length) {
      const bar = el('div', 'cluster-bar');
      bar.appendChild(el('div', 'cb-line', groupMode
        ? '组建集群：点击单位加入 / 移出（已选 ' + multiSel.length + ' / ' + GC.K.CLUSTER_MAX_UNITS + '）'
        : '已选 ' + multiSel.length + ' 个单位（上限 ' + GC.K.CLUSTER_MAX_UNITS + '）'));
      const btns = el('div', 'btn-row');
      const mk = el('button', 'primary sm', '组建集群');
      mk.disabled = multiSel.length < GC.K.CLUSTER_MIN_UNITS;
      if (mk.disabled) mk.title = '至少选择 ' + GC.K.CLUSTER_MIN_UNITS + ' 个单位';
      mk.addEventListener('click', e => { e.stopPropagation(); createClusterFromSelection(); });
      const cl = el('button', 'sm', '清空');
      cl.addEventListener('click', e => { e.stopPropagation(); multiSel = []; render(); });
      const cc = el('button', 'sm', groupMode ? '退出组建' : '取消');
      cc.addEventListener('click', e => { e.stopPropagation(); groupMode = false; multiSel = []; pending = null; render(); });
      btns.appendChild(mk); btns.appendChild(cl); btns.appendChild(cc);
      bar.appendChild(btns);
      p.appendChild(bar);
    }
    const list = el('div', 'unit-list');
    const clByUnit = new Map();
    (G.clusters || []).forEach(c => (c.unitIds || []).forEach(id => clByUnit.set(id, c)));
    // 空中基地置顶：它是空中维度的唯一来源，需始终可见（《03》§18.2.6）
    G.units.filter(u => u.side === 'A')
      .sort((a, b) => (a.role === 'airbase' ? -1 : b.role === 'airbase' ? 1 : a.id - b.id))
      .forEach(u => {
      const row = el('div', 'unit-row' + (u.id === selId ? ' sel' : '') + (u.alive ? '' : ' dead') + (multiSel.indexOf(u.id) >= 0 ? ' msel' : '') + (clByUnit.has(u.id) ? ' grouped' : ''));
      row.setAttribute('data-uid', u.id);
      row.title = u.name + (u.alive ? '' : '（已损失）');
      const glyph = UNIT_GLYPH[u.uid] || '?';
      const badge = el('span', 'u-badge' + (glyph.length > 1 ? ' wide' : ''), glyph);
      badge.title = u.name;
      badge.style.setProperty('--fc', GC.FACTIONS[G.playerFaction].color);
      row.appendChild(badge);
      const info = el('div', 'u-info');
      if (u.role === 'airbase') {
        const b = u.airBase;
        const fs = GC.formationsOf(G, u.side, u.id);
        info.appendChild(el('div', 'u-name', u.name + ' ' + (u.orders.length ? '·已下令' : '')));
        const bar = el('div', 'u-bars');
        bar.appendChild(meter('波次', (b.wavesReady / b.wavesPerTurn) * 100, '#5aa8e0'));
        bar.appendChild(meter('油料', (b.fuel / b.fuelCap) * 100, '#e0b44f'));
        info.appendChild(bar);
        info.appendChild(el('div', 'u-sub', '编队 ' + fs.filter(f => f.state === 'ready').length + '/' + fs.length + ' 可用 · 维护 ' + b.maintenanceQueue.length + '/' + b.maintenanceSlots));
        const prof = GC.airProfile(G, u.side);
        info.appendChild(el('div', 'u-sub dim', '空军：' + GC.airZoneName(prof) + ' · ' + prof.label));
      } else if (u.form === 'C') {
        const stateName = { deploying: '部署中 ' + u.nodeDeployLeft, ready: '战备', empty: '弹药打空', reloading: '装填中 ' + u.nodeReloadLeft, destroyed: '已摧毁' }[u.nodeState] || u.nodeState;
        info.appendChild(el('div', 'u-name', u.name + ' ' + (u.orders.length ? '·已下令' : '') + (u.nodeExposure === 'located' ? '·已暴露' : '')));
        const bar = el('div', 'u-bars');
        bar.appendChild(meter('状态', u.nodeState === 'ready' ? 100 : 35, u.nodeState === 'ready' ? '#63c493' : '#e0b44f'));
        bar.appendChild(meter('弹药', (u.nodeRounds / u.nodeRoundsMax) * 100, '#e08a4f'));
        info.appendChild(bar);
        const depth = GC.strikeChainBonus(u).depth;
        info.appendChild(el('div', 'u-sub', stateName + ' · ' + u.nodeRounds + '/' + u.nodeRoundsMax + ' 发 · 射程 ' + Math.round(u.nodeRange) + (depth ? '（链闭合 +' + depth + '）' : '') + ' hex'));
      } else {
        info.appendChild(el('div', 'u-name', u.name + ' ' + (u.orders.length ? '·已下令' : '')));
        const bar = el('div', 'u-bars');
        bar.appendChild(meter('兵力', (u.tier / 4) * 100, '#e0b44f'));
        bar.appendChild(meter('士气', u.morale, u.morale < 40 ? '#e06a55' : '#63c493'));
        bar.appendChild(meter('弹药', (u.ammo / u.ammoMax) * 100, '#5aa8e0'));
        info.appendChild(bar);
        // 电子压制 / 脱链标记（v1.27）
        const ewS = GC.ewStatus(G, u);
        const tags = [];
        if (ewS.tier !== 'none') tags.push('电子' + GC.EW_TIER_LABEL[ewS.tier]);
        if (u.chainOk === false) tags.push('脱链');
        if (tags.length) info.appendChild(el('div', 'u-sub ew-flag', '【' + tags.join(' · ') + '】'));
      }
      // 名称独立成可截断文本，标记（集 / 自动）不被挤出或挤占名称
      const nameEl = info.querySelector('.u-name');
      if (nameEl) {
        const rawName = nameEl.textContent;
        nameEl.textContent = '';
        nameEl.appendChild(el('span', 'u-nm', rawName));
      }
      // 集群归属 / 自动托管标记（聚焦列表时一眼可见）
      const cl = clByUnit.get(u.id);
      if (nameEl && u.alive) {
        if (cl) {
          const flag = el('span', 'cl-flag', '集');
          flag.title = '所属集群 ' + cl.id + '（在右侧面板查看 / 退出）';
          nameEl.appendChild(flag);
        }
        if (u.role !== 'airbase' && u.form !== 'C' && (!u.orders || !u.orders.length)) {
          const duty = GC.autoDutyLabel(G, u);
          if (duty) {
            const ap = el('span', 'auto-pill', '自动');
            ap.title = '自动托管：' + duty;
            nameEl.appendChild(ap);
          }
        }
      }
      info.querySelectorAll('.u-sub').forEach(s => { s.title = s.textContent; });   // 单行省略后，悬浮仍可看全
      row.appendChild(info);
      row.addEventListener('click', (e) => {
        if (!u.alive) return;
        if (groupMode) { toggleGroupPick(u); return; }
        if (e.ctrlKey || e.shiftKey) { toggleGroupPick(u); return; }
        selId = u.id; pending = null; render();
      });
      list.appendChild(row);
    });
    p.appendChild(list);
    // 集群清单
    const cls = (G.clusters || []).filter(c => c.side === 'A');
    if (cls.length) {
      p.appendChild(el('h3', null, '作战集群 (' + cls.length + ')'));
      const clist = el('div', 'unit-list');
      cls.forEach(c => {
        const st = GC.clusterStats(G, c);
        if (!st.size) return;
        const row = el('div', 'unit-row cluster' + (c.id === selId ? ' sel' : '') + (st.acted ? ' acted' : ''));
        row.setAttribute('data-cid', c.id);
        row.appendChild(el('span', 'u-badge', '集'));
        const info = el('div', 'u-info');
        info.appendChild(el('div', 'u-name', '集群 ' + c.id + ' · ' + st.size + ' 个单位' + (st.acted ? ' ·已下令' : st.individual ? ' ·成员已单独下令' : '')));
        info.appendChild(el('div', 'u-sub', '联合作战 合力 ' + st.effAtk + ' · 防御 ' + st.effDef + ' · 机动 ' + st.mob + ' MP'));
        info.appendChild(el('div', 'u-sub ' + (st.coLocated ? 'ok' : 'warn'), st.coLocated
          ? ('已集结 (' + st.anchor.q + ',' + st.anchor.r + ')')
          : ('分散 ' + st.dispersed + ' 处 · 用集群机动集结')));
        info.appendChild(el('div', 'u-sub dim', st.members.map(u => u.name).join('、')));
        row.appendChild(info);
        row.addEventListener('click', () => { selId = c.id; pending = null; render(); });
        clist.appendChild(row);
      });
      p.appendChild(clist);
    }
    const intel = el('div', 'intel-box');
    intel.appendChild(el('h4', null, '战场情报'));
    const seen = GC.aliveUnits(G, 'B').map(e => ({ e, lv: GC.intelOf(G, 'A', e.id) })).filter(x => x.lv > 0);
    if (!seen.length) intel.appendChild(el('div', 'dim', '尚无敌方情报'));
    seen.forEach(x => {
      const row = el('div', 'intel-row lv' + x.lv);
      row.appendChild(el('span', 'ilv', 'L' + x.lv));
      row.appendChild(el('span', 'iname', x.e.name));
      row.appendChild(el('span', 'ipos', x.lv >= 3 ? '精确' : x.lv === 2 ? '最后已知' : '过时'));
      intel.appendChild(row);
    });
    p.appendChild(intel);
    // 战损通报：我方损失 / 我方战果（《04》§16.16；v1.36 统一军语）
    const cas = el('div', 'cas-box' + (casualtyLog.length ? ' has' : ' empty'));
    cas.appendChild(el('h4', null, '战损通报' + (casualtyLog.length ? '（' + casualtyLog.length + '）' : '')));
    if (!casualtyLog.length) {
      cas.appendChild(el('div', 'dim', '尚无战损通报'));
    } else {
      casualtyLog.slice(0, 8).forEach(c => {
        const row = el('div', 'cas-row ' + c.kind);
        const l1 = el('div', 'cas-l1');
        l1.appendChild(el('span', 'cas-tag', c.kind === 'loss' ? '我方损失' : '我方战果'));
        l1.appendChild(el('span', 'cas-name', c.name));
        l1.appendChild(el('span', 'cas-pos', '(' + c.q + ',' + c.r + ')'));
        l1.appendChild(el('span', 'cas-turn', 'T' + c.turn));
        row.appendChild(l1);
        row.appendChild(el('div', 'cas-l2', (c.kind === 'loss' ? '遭' : '由') + c.bySide + c.byName + ' 击毁（' + c.cause + '）'));
        cas.appendChild(row);
      });
    }
    p.appendChild(cas);
  }
  function meter(label, pct, color) {
    const m = el('div', 'meter');
    m.appendChild(el('span', 'ml', label));
    const track = el('div', 'track');
    const fill = el('div', 'fill');
    fill.style.width = Math.max(0, Math.min(100, pct)) + '%';
    fill.style.background = color;
    track.appendChild(fill);
    m.appendChild(track);
    return m;
  }

  /** 补给状态行（v1.40）：基地显示投送方式与效率，其余单位显示本回合可否获得补给 */
  function supplyRows(u) {
    const S = GC.K.SUPPLY;
    const modes = GC.supplyModesOf(G, u.side);
    const describe = (mode) => mode === 'air'
      ? '全域投送；接收格在敌方防空覆盖区效率 ×' + S.air.adMult + '（本方掌握制空权时不受影响），敌方掌握制空权或目标区被敌方遮断区覆盖即断供'
      : '陆路投送；里程 ≤' + S.ground.fullCost + ' 全额，≤' + S.ground.maxCost + ' 递减至 ' + Math.round(S.ground.minMult * 100) + '%，跨海、被敌方单位或敌方遮断区切断即断供';
    if (u.role === 'logistics') {
      const eff = GC.supplyBaseEfficiency(G, u);
      return [['投送方式', modes.map(m => GC.supplyCarrierName(G, u.side, m) + '（' + describe(m) + '）').join('；') +
        (modes.length > 1 ? '；按效率择优' : '')],
        ['补给效率', Math.round(eff * 100) + '%（受打击按剩余兵力、被电子压制按压制比例同比下降）']];
    }
    if (u.form === 'C') return [];
    const st = GC.supplyStatusOf(G, u);
    if (st.self) return [['补给', '自带弹药（不依赖投送）']];
    if (!st.ok) return [['补给', '断供：' + st.reason], ['断供惩罚', '士气 −6/回合、弹药 −' + S.cut.ammoDecay + '/回合、机动 ×' + S.cut.moveMult + '、防御 ×' + S.cut.defMult]];
    const d = st.delivery || {};
    const mode = d.mode || modes[0];
    const why = [];
    if (mode === 'air' && d.notes && d.notes.length) why.push(d.notes.join('、'));
    if (mode === 'ground' && d.cost !== undefined) why.push('陆路里程 ' + d.cost);
    return [['补给', GC.supplyCarrierName(G, u.side, mode) + '投送，效率 ' + Math.round(st.eff * 100) + '%' + (why.length ? '（' + why.join('；') + '）' : '') + '（地图上已绘出补给线）']];
  }

  /** 电子战与指挥链状态行（《04》§16.17 / §9，v1.27） */
  function ewRows(u) {
    const rows = [];
    const chain = GC.commandChainState(G, u.side);
    rows.push(['指挥链', u.chainOk === false ? '脱链（' + chain.reason + '）' : '链上（' + chain.reason + '）']);
    if (u.form !== 'C' && u.role !== 'airbase' && GC.commandLinkFor) {
      const link = GC.commandLinkFor(G, u);
      const txt = link.delay > 0
        ? '延迟 ' + link.delay + ' 回合' + (link.degraded ? ' + 降级（命中 −8%）' : '') + '（' + link.reason + '）'
        : (link.degraded ? '降级（命中 −8%）（' + link.reason + '）' : '即时（' + link.reason + '）');
      rows.push(['命令链路', txt]);
    }
    const ew = GC.ewStatus(G, u);
    if (ew.tier === 'none') {
      rows.push(['电子压制', '未受电子压制']);
    } else {
      rows.push(['电子压制', GC.EW_TIER_LABEL[ew.tier] + '　压制 ' + ew.suppress + ' / 反制 ' + ew.counter + '　影响 ' + Math.round(ew.ratio * 100) + '%' + (ew.source ? '　来源：' + ew.source : '')]);
      if (ew.tier === 'heavy') rows.push(['电子压制后果', '脱离指挥链；命令延迟并降级（命中 −8%）、机动大幅折减、视野归零（不再二元禁用）']);
      else if (ew.tier === 'moderate') rows.push(['电子压制后果', '失去指挥链；命令延迟 + 降级；命中与视野按比例折减']);
      else rows.push(['电子压制后果', '命中与视野轻度折减']);
    }
    return rows;
  }

  /** 右栏任务目标卡：把胜利条件与当前进度常驻显示，玩家不必回看简报 */
  function buildObjectiveBox() {
    const sc = G.scenario, s = GC.score(G), obj = sc.objective || 'T1';
    const left = Math.max(0, sc.spec.maxTurns - G.turn + 1);
    const box = el('div', 'obj-box');
    let title, prog;
    if (obj === 'TIMED') {
      const need = sc.needVPs || 3;
      title = sc.objectiveText || ('限时夺点：占领 ' + need + ' 个据点');
      prog = '我方已占 ' + s.A + ' / ' + need + ' · 敌方 ' + s.B + ' / ' + need + ' · 剩余 ' + left + ' 回合';
    } else if (obj === 'KILL') {
      const n = GC.aliveUnits(G, 'B').filter(u => u.form !== 'C' && u.role !== 'airbase' && u.uid !== 'U14').length;
      title = sc.objectiveText || '歼灭任务：消灭敌方全部战斗单位';
      prog = '敌方剩余战斗单位 ' + n + ' · 我方须至少保留 1 个战斗单位';
    } else {
      title = '标准推演：' + sc.spec.maxTurns + ' 回合内夺取控制点，或摧毁敌方指挥部 / 歼灭其有生力量';
      prog = '控制点 ' + s.A + ' : ' + s.B + ' / ' + sc.vps.length + ' · 剩余 ' + left + ' 回合';
    }
    box.appendChild(el('div', 'obj-title', title));
    box.appendChild(el('div', 'obj-prog', prog));
    return box;
  }

  /** 新手指引卡：首回合在右栏顶部给出 3 条最关键的操作路径，可关闭并记住 */
  function buildCoachBox() {
    const box = el('div', 'coach-box');
    box.appendChild(el('div', 'coach-title', '新手指引'));
    ['① 已选中第一个单位：在下方「指令」里下达 火力打击 / 机动 / 防御',
     '② 侦察、待机、工兵、补给、电子战 自动托管，无需下令',
     '③ 安排好后点右上角「结束回合」；按 Z 可重来本回合'
    ].forEach(t => box.appendChild(el('div', 'coach-line', t)));
    const btn = el('button', 'coach-close', '不再提示');
    btn.addEventListener('click', e => {
      e.stopPropagation();
      coachOff = true;
      try { window.localStorage.setItem('qf-coach-off', '1'); } catch (err) { /* 存储不可用时仅本次有效 */ }
      render();
    });
    box.appendChild(btn);
    return box;
  }
  /** 上回合敌方动向：把回合通报里的敌军行动压成两行常驻右栏，避免「不知道对手在干什么」 */
  function buildFoeIntentBox() {
    const b = lastBriefing;
    if (!b || !b.theirs || !b.stats || !b.stats.theirs) return null;
    const box = el('div', 'foe-box');
    box.appendChild(el('div', 'foe-title', '上回合敌方动向 · 第 ' + b.turn + ' 回合'));
    const acts = (b.theirs.groups || []).map(g => g.name + ' ' + g.items.length);
    box.appendChild(el('div', 'foe-line', acts.length ? acts.join(' · ') : '未见明显行动'));
    const t = b.stats.theirs;
    box.appendChild(el('div', 'foe-line', '命中我方 ' + t.hits + ' 次 · 击毁我方 ' + t.kills.length + ' · 敌方损失 ' + t.losses.length));
    // v1.45：敌方意图模糊提示（仅方向 / 区间 / 置信度，不做完全公开）
    if (G && GC.enemyIntentHints) {
      const hints = GC.enemyIntentHints(G, 'A').slice(0, 3);
      if (hints.length) {
        box.appendChild(el('div', 'foe-line', '敌方意图（模糊）：' + hints.map(h => h.unitName + ' ' + h.text).join('；')));
      }
    }
    return box;
  }

  /* ── v1.46 右栏信息层级（B9）与自动托管透明化（B8） ─────────────────────
   *  B9：首屏只留「任务目标 → 决策卡 → 可见敌方 → 交战规则 → 指令坞」，
   *      属性细表 / 自动托管说明 / 集群组建收进可折叠分区（规则长文不再挤占首屏）。
   *  B8：托管不再是黑箱——结束回合前给出「本回合托管会做什么、花多少 CP、
   *      哪个单位会自行前出以及是否会暴露」，与引擎 autoPlan() 同口径。
   * ------------------------------------------------------------------- */
  const secOpen = { 'unit-detail': false, 'unit-auto': false, 'auto-help': false, 'unit-cluster': false, 'tips': false, 'terms': false, 'foe-intent': false };
  /** 可折叠分区：标题常显，正文默认收起（收起只影响显示，内容仍在 DOM，便于回归与检索） */
  function secCollapse(title, body, key, hint) {
    const sec = el('div', 'sec' + (secOpen[key] ? '' : ' collapsed'));
    const head = el('button', 'sec-head');
    const arrow = el('span', 'sec-arrow', secOpen[key] ? '▾' : '▸');
    head.appendChild(arrow);
    head.appendChild(el('span', 'sec-t', title));
    if (hint) head.appendChild(el('span', 'sec-hint', hint));
    head.addEventListener('click', (ev) => {
      ev.stopPropagation();
      secOpen[key] = !secOpen[key];
      sec.classList.toggle('collapsed', !secOpen[key]);
      arrow.textContent = secOpen[key] ? '▾' : '▸';
    });
    sec.appendChild(head);
    const b = el('div', 'sec-body');
    b.appendChild(body);
    sec.appendChild(b);
    return sec;
  }
  /** 当前格地形防御（与地图掩体上图、hover tooltip 同口径：都取 TERRAIN.defBonus） */
  function coverOf(unit) {
    if (!unit || !G) return null;
    const t = GC.TERRAIN[GC.cellTerrainId(G.map, unit)];
    if (!t) return null;
    return { id: t.id, name: t.name, def: t.defBonus || 0, cover: t.cover };
  }
  /** 最佳目标预览：与「可见敌方单位」列表、引擎 validateOrder 同一套 fireOption / computeShot 口径 */
  function bestTargetFor(u) {
    if (!u || u.form === 'C' || !G) return null;
    let best = null;
    GC.aliveUnits(G, 'B').forEach(e => {
      if (GC.intelOf(G, 'A', e.id) < 2) return;
      const opt = GC.fireOption(G, u, GC.intelTargetPos(G, 'A', e));
      if (!opt.ok) return;
      const calc = GC.computeShot(G, u, GC.intelTargetView(G, 'A', e), opt.kind);
      const score = calc.H * calc.ED;
      if (!best || score > best.score) best = { enemy: e, kind: opt.kind, calc: calc, score: score };
    });
    return best;
  }
  /** 托管预案中属于某单位的条目（前出侦察在前，兜底指令在后） */
  function planForUnit(plan, unit) {
    if (!plan || !unit) return [];
    return plan.recon.filter(r => r.unitId === unit.id).concat(plan.items.filter(i => i.unitId === unit.id));
  }
  /** 决策卡（v1.46 · B9）：首屏只给「这回合要做什么决定」所必需的数 */
  function buildDecisionCard(u) {
    const card = el('div', 'decision-card');
    const head = el('div', 'dc-head');
    // v1.48：单位名与决策状态合并为同一条头行，守住 v1.46（B9）的首屏版面预算
    head.appendChild(el('span', 'dc-t', u.name + ' · ' + GC.FACTIONS[u.faction].name));
    const ord = (u.orders || []).find(o => GC.ORDERS[o.order] && GC.ORDERS[o.order].active);
    head.appendChild(el('span', 'dc-state ' + (ord ? 'done' : 'todo'),
      ord ? ('已下令：' + GC.ORDERS[ord.order].name + (ord.delayLeft > 0 ? '（在途 ' + ord.delayLeft + ' 回合）' : ''))
        : '未下令 · 可下达 1 条主动指令'));
    card.appendChild(head);
    const cov = coverOf(u);
    const r1 = v => Math.round(v * 10) / 10;              // 去掉 16.099999999999998 这类浮点尾巴
    const rows = [
      ['位置 / 掩体', '(' + u.q + ',' + u.r + ') ' + (cov ? cov.name + (cov.def > 0 ? ' +' + Math.round(cov.def * 100) + '%' : '') : '—')],
      ['弹药 / 士气', Math.round(u.ammo) + '/' + u.ammoMax + ' · ' + Math.round(u.morale) + ' · ' + GC.K.STR_TIER_NAME[u.tier]],
      // v1.48：压缩成单行，守住 v1.46（B9）「决策卡 + 敌方列表必须在首屏」的版面预算
      ['射程 / 视野', '直' + r1(GC.directRange(G, u)) + '·曲' + r1(GC.indirectRange(G, u)) + '·视' + r1(GC.effectiveVision(G, u)) + '·' + r1(GC.ewMoveBudget(G, u)) + 'MP']
    ];
    const bt = bestTargetFor(u);
    if (bt) rows.push(['最佳目标', bt.enemy.name + ' · ' + (bt.kind === 'direct' ? '直瞄' : '曲射') + ' ' + bt.calc.H.toFixed(2) + '·伤 ' + bt.calc.ED.toFixed(1)]);
    else if (u.proto.direct > 0 || u.proto.indirect > 0) rows.push(['最佳目标', '暂无可打目标（需 L2 情报且在射程内）']);
    // v1.47：绝境状态直接上首屏（崩溃边缘 / 逆境反击）
    const colSt = GC.collapseRiskOf(G, u);
    if (colSt && colSt.lastStand) rows.push(['绝境状态', '逆境反击 · 火力/防御/命中提升，被命中即还击（免疫溃退与投降）']);
    else if (colSt && colSt.triple) rows.push(['绝境状态', '崩溃边缘（' + colSt.factors.map(f => f.name).join(' + ') + '）· 再过 1 回合未解除即崩溃/投降']);
    rows.forEach(([k, v]) => {
      const r = el('div', 'dc-row');
      const kk = el('span', 'dc-k', k);
      kk.title = '直=直瞄射程 · 曲=曲射射程 · 视=视野 · MP=本回合机动点';
      r.appendChild(kk);
      r.appendChild(el('span', 'dc-v', v));
      card.appendChild(r);
    });
    return card;
  }
  /** 自动托管预案（v1.46 · B8）：CP 花在哪、谁会自动前出 / 暴露 */
  function buildAutoPlanBox(plan, unit) {
    if (!plan) return null;
    const box = el('div', 'plan-box');
    const head = el('div', 'plan-head');
    head.appendChild(el('span', 'plan-title', unit ? '托管预案（本回合不下令时）' : '自动托管预案（本回合）'));
    head.appendChild(el('span', 'plan-cp' + (plan.cpTotal > 0 ? ' spend' : ''),
      '耗 CP ' + plan.cpTotal + ' · 剩余 ' + plan.cpLeft));
    box.appendChild(head);
    const items = unit ? planForUnit(plan, unit) : plan.recon.concat(plan.items);
    if (!items.length) {
      box.appendChild(el('div', 'plan-empty', unit ? '该单位本回合已手动下令，托管不再介入' : '本回合无自动托管行为'));
      return box;
    }
    items.slice(0, unit ? 6 : 12).forEach(it => {
      const row = el('div', 'plan-row' + (it.scope === 'recon' ? ' recon' : '') + (it.exposed ? ' risk' : ''));
      row.appendChild(el('span', 'plan-k', it.unitName));
      row.appendChild(el('span', 'plan-v', it.text));
      if (it.cp > 0) row.appendChild(el('span', 'plan-cp2', it.cp + ' CP'));
      box.appendChild(row);
    });
    if (!unit) {
      const rest = items.length - 12;
      if (rest > 0) box.appendChild(el('div', 'plan-empty', '另有 ' + rest + ' 项自动行为（详见回合结算后的战报）'));
      const kinds = Object.keys(plan.byKind).map(k => AUTO_KIND_CN[k] || k).filter(Boolean);
      if (kinds.length) box.appendChild(el('div', 'plan-foot', '构成：' + kinds.join(' · ')));
      const mv = plan.recon.filter(r => r.steps > 0);
      if (mv.length) box.appendChild(el('div', 'plan-foot warn', '自动前出：' + mv.map(r => r.unitName + '（' + r.steps + ' 格，' + (r.exposed ? '可能暴露' : '未暴露') + '）').join('；')));
    }
    return box;
  }
  const AUTO_KIND_CN = { defend: '待机防御', recon: '前出侦察', resupply: '紧急补给', ew: '电子压制', fortify: '自动筑垒', roe: '交战规则自动开火' };
  /** 托管预算条（v1.46 · B8）：常驻首屏的一行账单——「这回合会自动花多少 CP、几队前出、有没有暴露」 */
  function buildAutoBudgetStrip(plan) {
    const strip = el('div', 'auto-strip');
    strip.appendChild(el('span', 'as-k', '托管预算'));
    const parts = [];
    const spendKinds = ['resupply', 'ew'].filter(k => plan.byKind[k]);
    if (plan.cpTotal > 0) parts.push(plan.cpTotal + ' CP（' + spendKinds.map(k => AUTO_KIND_CN[k] + ' ×' + plan.byKind[k]).join(' · ') + '）');
    else parts.push('0 CP');
    const mv = plan.recon.filter(r => r.steps > 0);
    if (mv.length) parts.push('前出 ' + mv.length + ' 队' + (mv.some(r => r.exposed) ? '（有暴露）' : ''));
    strip.appendChild(el('span', 'as-v', parts.join(' ｜ ')));
    strip.title = '本回合结束时会自动执行的托管指令与前出侦察；右栏「自动托管（无需下令）」可看逐条明细';
    return strip;
  }
  /** 托管账单（v1.46 · B8）：一行为玩家交代「CP 花在哪、谁自动前出、是否暴露」 */
  function autoPlanSummary(plan) {
    if (!plan) return '';
    const parts = Object.keys(plan.byKind).map(k => (AUTO_KIND_CN[k] || k) + ' ×' + plan.byKind[k]);
    const mv = plan.recon.filter(r => r.steps > 0);
    if (mv.length) parts.push('前出侦察 ×' + mv.length);
    if (!parts.length && !plan.recon.length) return '';
    let s = '自动托管：' + parts.join(' · ') + (plan.cpTotal ? '｜耗 ' + plan.cpTotal + ' CP' : '｜不耗 CP');
    if (mv.length) {
      s += '；前出：' + mv.map(r => r.unitName + ' → (' + r.to.q + ',' + r.to.r + ')' + (r.exposed ? '（暴露于 ' + r.exposureBy + '）' : '')).join('；');
    }
    return s;
  }
  /** 可见敌方单位列表（v1.44 命中分解 / L2 最后已知；v1.46 上移到首屏） */
  function buildFoeTargetList(u) {
    const foes = GC.aliveUnits(G, 'B').filter(e => GC.intelOf(G, 'A', e.id) >= 2);
    if (!foes.length) return null;
    const wrap = el('div', 'foe-targets');
    wrap.appendChild(el('h3', null, '可见敌方单位 (' + foes.length + ')'));
    const fl = el('div', 'unit-list');
    foes.forEach(e => {
      const lv = GC.intelOf(G, 'A', e.id);
      const tpos = GC.intelTargetPos(G, 'A', e);
      const tview = GC.intelTargetView(G, 'A', e);
      const row = el('div', 'unit-row foe');
      if (u.form === 'C') {
        const chain = GC.nodeChainState(G, 'A', tpos);
        row.appendChild(el('span', 'u-name', e.name + '  情报L' + lv + (lv < 3 ? ' · 最后已知' : '')));
        row.appendChild(el('span', 'dv', chain === 'confirmed' ? '可精确打击' : chain === 'unconfirmed_coord' ? '坐标未确认·散布×0.40' : '无侦察记录·散布×0.40'));
      } else {
        const opt = GC.fireOption(G, u, tpos);
        const calc = opt.ok ? GC.computeShot(G, u, tview, opt.kind) : null;
        row.appendChild(el('span', 'u-name', e.name + '  情报L' + lv + (lv < 3 ? ' · 最后已知' : '')));
        let dvText = '超出射程 / 无视线';
        if (calc) dvText = (opt.kind === 'direct' ? '直瞄' : '曲射') + '命中 ' + calc.H.toFixed(2) + ' · 伤害 ' + calc.ED.toFixed(1) + ' · ' + predictOutcomeText(calc, e);
        else if (opt.reason === 'los') dvText = '无视线（无法直瞄）';
        else if (opt.reason === 'smoke') dvText = '烟幕遮断视线：直瞄不可用，可改用曲射或等烟幕消散';
        else if (opt.reason === 'arc') dvText = '目标在射界外（正后方 60° 盲区）：需先机动转向';
        row.appendChild(el('span', 'dv', dvText));
        if (calc) {
          const br = el('div', 'dv-break', '命中分解：' + shotBreakdownText(calc));
          br.title = '基=基础 攻=火力 防=目标防御 距=距离 地=地形 情=情报 士=士气 姿=姿态 高=高地 态=电子战 链=打击链 防空 区=区域防御 弧=曲射 疲劳 遮蔽 逆境=逆境反击';
          row.appendChild(br);
        }
        const canFire = G.phase === 'command' && GC.legalOrders(G, u).indexOf('O03') >= 0;
        if (canFire) {
          row.classList.add('aim');
          row.title = '点击直接对 ' + e.name + ' 下达火力打击（L2 按最后已知位置结算）';
          row.appendChild(el('span', 'foe-go', '开火 ▸'));
        }
        row.addEventListener('click', () => {
          if (pending && pending.kind === 'rocket_support') { const rp = GC.intelTargetPos(G, 'A', e); pending.targetHex = { q: rp.q, r: rp.r }; draw(); renderRocketConfirm(); return; }
          if (canFire) submitFire(e); else if (pending && pending.kind === 'fire') submitFire(e);
        });
        fl.appendChild(row);
        return;
      }
      row.addEventListener('click', () => {
        if (pending && pending.kind === 'rocket_support') { const rp = GC.intelTargetPos(G, 'A', e); pending.targetHex = { q: rp.q, r: rp.r }; draw(); renderRocketConfirm(); return; }
        if (pending && pending.kind === 'fire') submitFire(e);
      });
      fl.appendChild(row);
    });
    wrap.appendChild(fl);
    return wrap;
  }

  function drawRight() {
    const host = $('.right');
    host.innerHTML = '';
    const p = el('div', 'right-scroll');      // 滚动区：任务目标、单位详情、提示与敌方列表
    host.appendChild(p);
    drawRightInto(p);
    // 指令坞移出滚动区，固定在右栏底部：任何视口、任何滚动位置都看得见三个指令（v1.38）
    const pin = p.querySelector('.dock-pin');
    if (pin && p.isConnected) host.appendChild(pin);
  }
  /**
   * 多域统一「体系态势」面板（v1.48 · C3）
   *   把制空权 / 防空覆盖 / 天基覆盖 / 电子战覆盖区 / 预警窗口 收进同一个区块，
   *   每域只给一行结论 + 一行依据，避免四个面板各说各话。
   *   v1.46（B9）信息层级优先：默认折叠，标题行即一行读完全局体系结论。
   */
  function buildSystemBox() {
    const sit = GC.systemSituation(G, 'A');
    const box = el('div', 'sys-box');
    const head = el('div', 'sys-head');
    head.appendChild(el('span', 'sys-title', '体系态势（多域）'));
    const tg = el('button', 'obtn sm' + (showSystem ? ' active' : ''), showSystem ? '图层：开' : '图层：关');
    tg.title = '在图上叠加统一的体系态势图层（制空 / 防空 / 天基 / 电子战 / 预警）';
    tg.addEventListener('click', (ev) => {
      ev.stopPropagation();
      showSystem = !showSystem;
      draw();
      renderSystemLegend();
      render();
    });
    head.appendChild(tg);
    box.appendChild(head);
    const tone = { own: '#8fd6a8', foe: '#e06a55', none: '#9aa4b2' };
    sit.lines.forEach(l => {
      const r = el('div', 'd-row');
      const k = el('span', 'dk', l.name);
      k.style.color = tone[l.state] || '#dfe8f4';
      r.appendChild(k);
      r.appendChild(el('span', 'dv', l.text));
      r.title = l.detail;
      box.appendChild(r);
      box.appendChild(el('div', 'sys-detail', l.detail));
    });
    // 折叠标题行直接给出一行五域结论（首屏不展开也能读）
    const hint = sit.lines[0].text + ' · 防空' + sit.adOwn.length + ' · 天基' + sit.space.length +
      ' · EW' + sit.ewOwn.length + ' · 预警' + (sit.awacs.length ? '在位' : (sit.mda.length ? '天基' : '无'));
    return secCollapse('体系态势（多域）', box, 'system-sit', hint);
  }

  function drawRightInto(p) {
    const live = G.phase !== 'debrief';
    // v1.46：托管预案每帧只算一次（只读推演），决策卡与托管分区共用
    const autoPlan = (G.phase === 'command' && GC.autoPlan) ? GC.autoPlan(G, 'A') : null;
    if (live) {
      // 任务目标与上回合敌方动向常驻右栏顶部：选中单位时也看得到
      // v1.46（B9）：选中单位时任务目标压成两行、新手指引让位，保证决策卡与敌方列表落在首屏
      if (!selId && !coachOff && G.turn === 1 && G.phase === 'command') p.appendChild(buildCoachBox());
      p.appendChild(el('h3', null, '任务目标'));
      const objBox = buildObjectiveBox();
      if (selId) objBox.classList.add('compact');
      p.appendChild(objBox);
      // v1.46（B8）：常驻一行托管预算，CP 花在哪 / 谁前出 一眼可见
      if (autoPlan && (autoPlan.cpTotal > 0 || autoPlan.recon.some(r => r.steps > 0))) p.appendChild(buildAutoBudgetStrip(autoPlan));
      const foe = buildFoeIntentBox();
      if (foe) {
        // v1.46（B9）：选中单位时敌方动向折叠为一行标题，把首屏让给决策卡与敌方列表
        if (selId) p.appendChild(secCollapse('上回合敌方动向', foe, 'foe-intent', '第 ' + (lastBriefing ? lastBriefing.turn : '-') + ' 回合'));
        else p.appendChild(foe);
      }
      // v1.48（C3）：多域统一「体系态势」——制空 / 防空 / 天基 / 电子战 / 预警 一处读完
      //   放在任务目标与托管预算之后、且默认折叠成一行：不挤占 v1.46（B9）规定的首屏决策卡 / 敌方列表
      if (!selId) p.appendChild(buildSystemBox());
    }
    if (!selId) {
      p.appendChild(el('h3', null, live ? '战场态势' : '战局结果'));
      const known = GC.aliveUnits(G, 'B').filter(e => GC.intelOf(G, 'A', e.id) > 0);
      const sc = GC.score(G);
      const cp = GC.cpPool(G, 'A') - GC.cpSpent(G, 'A');
      const box = el('div', 'u-detail');
      const rows = G.phase === 'debrief'
        ? [['推演结果', G.result ? (G.result.winner === 'A' ? '任务达成' : G.result.winner === 'B' ? '任务失败' : '平局') : '—'],
           ['判定依据', G.result ? G.result.reason : '—'],
           ['控制点终局', sc.A + ' : ' + sc.B],
           ['我方存活', GC.aliveUnits(G, 'A').length + ' / ' + G.units.filter(u => u.side === 'A').length],
           ['敌方存活', GC.aliveUnits(G, 'B').length + ' / ' + G.units.filter(u => u.side === 'B').length],
            ['累计回合', String(G.roundsPlayed)]]
        : [['已探明敌方', known.length + ' / ' + GC.aliveUnits(G, 'B').length],
           ['控制点', sc.A + ' : ' + sc.B],
           ['剩余指挥点', String(cp)],
           ['剩余回合', String(Math.max(0, G.scenario.spec.maxTurns - G.turn + 1))],
           ['我方存活', String(GC.aliveUnits(G, 'A').length) + ' / ' + G.units.filter(u => u.side === 'A').length],
           ['敌方存活', String(GC.aliveUnits(G, 'B').length) + ' / ' + G.units.filter(u => u.side === 'B').length],
           ['电子压制', G.ewEffect && G.ewEffect.side !== 'A' ? '敌方生效 ' + G.ewEffect.duration + ' 回合' : '无']];
      rows.forEach(([k, v]) => { const r = el('div', 'd-row'); r.appendChild(el('span', 'dk', k)); r.appendChild(el('span', 'dv', v)); box.appendChild(r); });
      p.appendChild(box);
      p.appendChild(el('h3', null, '自动托管（无需下令）'));
      const planBox = buildAutoPlanBox(autoPlan, null);
      if (planBox) p.appendChild(planBox);
      const autoBox = el('div', 'auto-box');
      [['侦察', '侦察 / 无人机单位自动前出（移动消耗 MP 与弹药，可能暴露行踪）并扫描半径内敌情'],
       ['待机', '未下令单位自动转入防御姿态（免费；防御姿态含警戒射击，每回合 1 次、耗弹）'],
       ['工兵', '未下令时自动在当前格构筑工事（免费）'],
       ['补给', '补给基地每回合自动向己方探测区内的单位投送（' + GC.supplyCarrierNames(G, 'A') + '，按效率择优）；与指挥部失联即断供，基地受打击 / 被压制时效率下降；待机时自动为最缺弹友军紧急补给（1 CP）'],
       ['电子战', '电子战载体待机时自动对视野内敌群实施电子压制（1 CP）'],
       ['集群', '组建集群后以集群机动 / 打击 / 防御统一行动，回合结算时执行']
      ].forEach(([k, v]) => {
        const row = el('div', 'auto-row');
        row.appendChild(el('span', 'auto-k', k));
        row.appendChild(el('span', 'auto-v', v));
        autoBox.appendChild(row);
      });
      p.appendChild(secCollapse('托管规则说明', autoBox, 'auto-help', '什么情况下会自动做'));
      if (G.phase !== 'debrief') {
        const tips = el('div', 'tips-box');
        tips.appendChild(el('div', 'tip', '点选左侧单位，在「指令」中只需选择：火力打击、机动、防御（默认半径 2，可改 1 / 3）。'));
        tips.appendChild(el('div', 'tip', '点右侧「可见敌方单位」中的敌行可直接开火；或选「火力打击」后在图上点目标。'));
        tips.appendChild(el('div', 'tip', '组建集群：点左栏「组建集群」或按 G，逐一点选 2–4 个单位后「组建集群」；集群在右侧面板统一指挥（空军「编队」是另一概念，不参与组建）。'));
        tips.appendChild(el('div', 'tip', '敌方单位仅在情报等级 ≥2 时可见并可作为目标；L2 图标为其「最后已知位置」，目标已移动则火力落空；L3 为精确位置。'));
        tips.appendChild(el('div', 'tip', '地图格角的「+20%」等地形数值即防御加成（工具条「掩体」可开关）；火力打击优先于机动结算。'));
        const terms = el('div', 'tips-box');
        terms.appendChild(el('div', 'tip', '作战集群：2–4 个己方地面单位合并的合成部队（左栏「组建集群」/ G）。「空中编队」指空军的机型编成，两者不是一回事。'));
        terms.appendChild(el('div', 'tip', '火力节点：接入形态 C 的远程曲射单元，含战术火箭炮营、战术弹道导弹连、陆基/岸基巡航导弹队、战役导弹营；「战略火箭军支援」是种花家指挥所专属的额外呼叫，不属于火力节点。'));
        terms.appendChild(el('div', 'tip', '三种「压制」：炮火压制＝被曲射/炮兵命中后的战力下降状态；电子压制＝处在敌方电子战覆盖区内受到的干扰；电子战覆盖区＝地图上那圈干扰范围。'));
        p.appendChild(secCollapse('指挥提示', tips, 'tips', '新手要点'));
        p.appendChild(secCollapse('术语（与《09》术语表一致）', terms, 'terms', '易混词'));
      }
      return;
    }
    const u = GC.unitById(G, selId);
    if (!u) {
      // 选中的是集群 → 渲染集群面板
      const c = GC.clusterById(G, selId);
      if (c) { drawClusterPanel(p, c); return; }
      // 单位已阵亡 / 集群已解散：清空选择并重绘态势面板
      selId = null;
      drawRight();
      return;
    }
    // v1.46（B9）：首屏先给决策卡（卡内即单位名），属性细表默认折叠
    if (u.role !== 'airbase' && u.form !== 'C') p.appendChild(buildDecisionCard(u));
    else p.appendChild(el('h3', null, u.name + ' · ' + GC.FACTIONS[u.faction].name));
    const info = el('div', 'u-detail');
    if (u.role === 'airbase') {
      const b = u.airBase;
      const fs = GC.formationsOf(G, u.side, u.id);
      [['基地类型', b.kind === 'AIRFIELD' ? '岸基机场' : b.kind],
       ['剩余波次', b.wavesReady + ' / ' + b.wavesPerTurn + '（每波 ' + b.sortiesPerWave + ' 架次）'],
       ['基地油料', b.fuel + ' / ' + b.fuelCap],
       ['维护槽', b.maintenanceQueue.length + ' / ' + b.maintenanceSlots],
       ['位置', '(' + u.q + ',' + u.r + ')'],
       ['基地防御', 'DEF ' + u.def]
      ].concat(ewRows(u)).forEach(([k, v]) => { const r = el('div', 'd-row'); r.appendChild(el('span', 'dk', k)); r.appendChild(el('span', 'dv', v)); info.appendChild(r); });
      p.appendChild(info);
      // ── 五机型与半自动指挥（v1.32）──
      const sup = GC.airSuperiority(G);
      const supTxt = sup.holder === 'A' ? '我方掌握制空权' : sup.holder === 'B' ? '敌方掌握制空权' : (sup.contested ? '制空权争夺中' : '双方均无空中力量');
      [['制空权', supTxt + '（' + sup.A + ' : ' + sup.B + '）'],
       ['制空影响', sup.holder === 'A' ? '敌方地面单位暴露；我方出击损失减少' : sup.holder === 'B' ? '我方地面单位暴露；出击额外损失' : '无制空权倾斜']
      ].forEach(([k, v]) => { const r = el('div', 'd-row'); r.appendChild(el('span', 'dk', k)); r.appendChild(el('span', 'dv', v)); info.appendChild(r); });
      p.appendChild(el('h3', null, '机型与任务'));
      const plans = GC.airPlan(G, u.side).filter(pl => pl.baseId === u.id);
      const autoBar = el('div', 'air-auto');
      autoBar.appendChild(el('span', 'dim', '半自动：系统已按机型职能推荐任务、目标与突防方式；可一键执行，也可逐条改。'));
      const allBtn = el('button', 'primary sm', '一键执行推荐');
      allBtn.disabled = G.phase !== 'command';
      allBtn.addEventListener('click', ev => { ev.stopPropagation(); doAutoAir(); });
      autoBar.appendChild(allBtn);
      p.appendChild(autoBar);
      const fl = el('div', 'unit-list');
      fs.forEach(f => {
        const plan = plans.find(pl => pl.formationId === f.id);
        const kinfo = GC.airKindInfo(f);
        const row = el('div', 'unit-row air' + (f.state === 'ready' ? ' sel' : ''));
        const st = { ready: '可用', engaged: '出击中', maintenance: '维护 ' + f.maintTurnsLeft, lost: '已全失', returning: '返航中', exhausted: '返场补充 ' + f.maintTurnsLeft }[f.state] || f.state;
        row.appendChild(el('span', 'u-badge', KIND_GLYPH[GC.airKindOf(f)] || '机'));
        const fi = el('div', 'u-info');
        fi.appendChild(el('div', 'u-name', (f.name || GC.UNITS[f.protoId].name) + (f.threatFlag ? ' ·已暴露' : '')));
        fi.appendChild(el('div', 'u-sub', kinfo.label + ' · ' + kinfo.roles.join(' / ')));
        fi.appendChild(el('div', 'u-sub dim', st + ' · 架次 ' + f.sorties + ' · ' + (f.radius >= 99 ? '全域作战' : '半径 ' + f.radius + ' hex') +
          (f.strategic ? ' · 战略轰炸（作用半径 ' + (f.blast || GC.K.AIR.airBlast) + ' hex）' : '') +
          (f.ewPlane ? ' · 电子战飞机（投射电子战覆盖）' : '') +
          (f.awacs && f.aew ? ' · 探测 ' + f.aew.detect + ' hex · 滞空 ' + f.awacsTurnsLeft + '/' + f.aew.endurance +
            ((f.awacsCrews || 1) > 1 ? ' · ' + f.awacsCrews + ' 机组轮换（第 ' + ((f.awacsCrew || 0) + 1) + ' 机组当班）' : '') : '')));
        if (plan) {
          const mname = (GC.K.AIR_MISSION[plan.mission] || {}).name || plan.mission;
          const done = (u.orders || []).find(o => o.order === 'O11' && o.formationId === f.id);
          if (done) {
            const dm = (GC.K.AIR_MISSION[done.mission || 'strike'] || {}).name || '精确对地打击';
            fi.appendChild(el('div', 'u-sub ok', '已下达：' + dm + ' → (' + done.targetHex.q + ',' + done.targetHex.r + ')' +
              (done.standOff ? ' 防区外投弹' : done.forceEntry ? ' 强行突入' : '') + (done.detour ? ' 绕飞' : '')));
          } else if (plan.auto) {
            fi.appendChild(el('div', 'u-sub ok', '自动值守：' + plan.reason));
          } else if (plan.targetHex) {
            fi.appendChild(el('div', 'u-sub ' + (plan.ok ? 'ok' : 'warn'),
              '推荐：' + mname + ' → (' + plan.targetHex.q + ',' + plan.targetHex.r + ')' + (plan.targetName ? ' ' + plan.targetName : '') + ' · ' + plan.modeLabel + ' · 油料 ' + plan.fuel));
            fi.appendChild(el('div', 'u-sub dim', '理由：' + plan.reason + (plan.errors.length ? '（' + plan.errors[0] + '）' : '')));
          } else {
            fi.appendChild(el('div', 'u-sub warn', '暂无可执行任务：' + plan.reason));
          }
        }
        row.appendChild(fi);
        const btns = el('div', 'u-btns');
        if (f.state === 'ready') {
          // 「空袭」= 手动瞄准（保留完整手动流程）；「执行」= 直接下达系统推荐
          const aim = el('button', 'obtn sm', '空袭');
          aim.addEventListener('click', (ev) => { ev.stopPropagation(); beginAirStrike(f.id, plan && !plan.auto ? plan.mission : null); });
          btns.appendChild(aim);
          if (plan && !plan.auto && plan.ok && G.phase === 'command' &&
              !(u.orders || []).some(o => o.order === 'O11' && o.formationId === f.id)) {
            const go = el('button', 'obtn sm', '执行');
            go.addEventListener('click', (ev) => { ev.stopPropagation(); execAirPlan(plan); });
            btns.appendChild(go);
          }
        }
        row.appendChild(btns);
        fl.appendChild(row);
      });
      p.appendChild(fl);
      // 战场遮断（O14）：遮断区划定与可见状态
      const zones = (G.interdictions || []).filter(z => z.side === 'A');
      const zrow = el('div', 'sc-row');
      zrow.appendChild(el('span', 'sc-label', '战场遮断'));
      zrow.appendChild(el('span', 'dim', zones.length ? ('已划 ' + zones.length + '/' + GC.K.INTERDICTION_MAX + ' 块') : '未划定'));
      const zbtn = el('button', 'obtn sm', '划定遮断区');
      zbtn.addEventListener('click', ev => { ev.stopPropagation(); beginInterdict(null); });
      zrow.appendChild(zbtn);
      p.appendChild(zrow);
      // 已划定的遮断区：可取消 / 可重新布置
      if (zones.length) {
        const zlist = el('div', 'zone-list');
        zones.forEach(z => {
          const row = el('div', 'zone-item');
          row.appendChild(el('span', 'zi-pos', '(' + z.q + ',' + z.r + ')'));
          const mv = el('button', 'obtn sm', '重新布置');
          mv.disabled = G.phase !== 'command';
          mv.addEventListener('click', ev => { ev.stopPropagation(); beginInterdict(z); });
          const rm = el('button', 'obtn sm', '取消');
          rm.disabled = G.phase !== 'command';
          rm.addEventListener('click', ev => { ev.stopPropagation(); doCancelInterdiction(z); });
          row.appendChild(mv); row.appendChild(rm);
          zlist.appendChild(row);
        });
        p.appendChild(zlist);
      }
      p.appendChild(el('div', 'tip', '半自动：每架飞机按机型职能自动推荐任务、目标与突防方式，「执行」直接下达，「一键执行推荐」下达全部；「空袭」进入手动瞄准（突防方式默认自动，勾选「手动配置突防」可指定绕飞 / 防区外 / 强行突入）。'));
      p.appendChild(el('div', 'tip', '制空权：一方空中战力 ≥ 对方 1.5 倍即掌握。掌握制空权可减少己方出击损失，并使对方地面单位暴露（情报 ≥ L2）。预警机自动侦察、指挥并带护航机伴随，无需指令；种花家与鹰酱的预警机双机组轮换，当班滞空耗尽即由备份机组无缝接替，全天候在位。'));
      p.appendChild(el('div', 'tip', '战场遮断：可划定于**我方实际控制区**、**我方有制空权的区域**（敌方空军抵近不了）或**隐身编队可抵近**处；每回合对区内敌军遮断轰炸，不耗油料。已划定的遮断区可**取消**或**重新布置**。'));
      return;
    }
    if (u.form === 'C') {
      const stateName = { deploying: '部署中', ready: '战备', empty: '弹药打空', reloading: '装填中', destroyed: '已摧毁' }[u.nodeState] || u.nodeState;
      const depth = GC.strikeChainBonus(u).depth;
      const blastBonus = GC.strikeChainBonus(u).blast;
      [['形态', 'C 火力节点'],
       ['状态', stateName + (u.nodeState === 'deploying' ? '（剩 ' + u.nodeDeployLeft + ' 回合）' : u.nodeState === 'reloading' || u.nodeState === 'empty' ? '（剩 ' + u.nodeReloadLeft + ' 回合）' : '')],
       ['剩余发数', u.nodeRounds + ' / ' + u.nodeRoundsMax],
       ['曲射射程', Math.round(u.nodeRange) + ' hex' + (depth ? '（打击链闭合 +' + depth + '）' : '')],
       ['作用半径', '基础 ' + u.nodeBlast + ' hex（散布时 ' + Math.ceil(u.nodeBlast * GC.K.NODE_DEGRADE_RADIUS_MULT) + '）' + (blastBonus ? '，链闭合 +' + blastBonus : '')],
       ['机动值', u.nodeMp + ' / ' + u.nodeMpMax],
       ['阵地暴露', u.nodeExposure === 'located' ? '是（敌方掌握坐标）' : '否'],
       ['位置', '(' + u.q + ',' + u.r + ')']
      ].forEach(([k, v]) => { const r = el('div', 'd-row'); r.appendChild(el('span', 'dk', k)); r.appendChild(el('span', 'dv', v)); info.appendChild(r); });
      // 天基调度（O13）：反卫星 / 迁移锚点（《03》§20.3）
      const sb = el('div', 'space-cmd');
      sb.appendChild(el('h4', null, '天基调度'));
      const asatRow = el('div', 'sc-row');
      asatRow.appendChild(el('span', 'sc-label', '反卫星'));
      const detected = (G.spaceProgramIntel.A || 0) >= GC.K.SPACE.programIntelForDetection;
      if (u.uid !== GC.K.SPACE.asatNodeUid) {
        asatRow.appendChild(el('span', 'dim', '需战术弹道导弹连'));
      } else if (!detected) {
        asatRow.appendChild(el('span', 'dim', '未探测到敌方天基计划'));
      } else {
        GC.spaceCardsOf(G, 'B').forEach(ec => {
          const b = el('button', 'obtn sm', '瘫痪 ' + ec.capabilityId);
          b.addEventListener('click', (ev) => { ev.stopPropagation(); submitSpaceCmd('ASAT', null, ec.id); });
          asatRow.appendChild(b);
        });
      }
      sb.appendChild(asatRow);
      const anchorRow = el('div', 'sc-row');
      anchorRow.appendChild(el('span', 'sc-label', '迁移锚点'));
      GC.spaceCardsOf(G, 'A').forEach(c => {
        const b = el('button', 'obtn sm', c.capabilityId);
        b.addEventListener('click', (ev) => { ev.stopPropagation(); beginAnchorPick(c.id); });
        anchorRow.appendChild(b);
      });
      sb.appendChild(anchorRow);
      p.appendChild(sb);
    } else {
      const rows = [['位置', '(' + u.q + ',' + u.r + ')'], ['火力/防御', u.atk + ' / ' + u.def],
        ['机动力', u.proto.fixed ? '固定设施（不可机动）' : u.mob + ' MP' + (u.forceMove ? '（可强行军）' : '')],
        ['视野', GC.effectiveVision(G, u)], ['弹药', Math.round(u.ammo) + '/' + u.ammoMax], ['兵力', GC.K.STR_TIER_NAME[u.tier]],
        ['士气', Math.round(u.morale)], ['姿态', stanceName(u.stance)], ['直瞄/曲射', u.direct + ' / ' + u.indirect]];
      supplyRows(u).forEach(([k, v]) => rows.push([k, v]));
      const ewSt = GC.ewStatus(G, u);
      if (ewSt.tier !== 'none') {
        const budget = GC.ewMoveBudget(G, u);
        rows.push(['机动力（受电子压制）', budget === 0 ? '不可机动' : budget + ' MP（原 ' + u.mob + '）']);
        rows.push(['视野（受电子压制）', GC.effectiveVision(G, u) + '（原 ' + u.vis + '）']);
      }
      if (GC.isSuppressed(u)) rows.push(['炮火压制', '被炮火压制（剩 ' + u.pinnedTurns + ' 回合）：火力 ×' + GC.K.SUPPRESS.atkMult + '、防御 ×' + GC.K.SUPPRESS.defMult + '、命中 −' + GC.K.SUPPRESS.hitPenalty + '，无法有效反击 / 不可警戒射击']);
      // v1.47：崩溃闭环 / 逆境反击（C4 / A12）——把「快崩了」与「越打越强」都写清楚
      const colSt = GC.collapseRiskOf(G, u);
      if (colSt && colSt.lastStand) {
        const lk = GC.K.COLLAPSE.lastStand;
        rows.push(['逆境反击', '已激活：火力 ×' + lk.atkMult + '、防御 ×' + lk.defMult + '、命中 +' + Math.round(lk.hitBonus * 100) + '%，被命中即还击；免疫溃退与投降（士气下限 ' + lk.moraleFloor + '）']);
      } else if (colSt && (colSt.triple || colSt.risk >= 66)) {
        rows.push(['崩溃风险', colSt.risk + '%' + (colSt.triple
          ? '（崩溃边缘：' + (colSt.turns > 0 ? '再过 1 回合仍未解除即' : '') + '崩溃/投降）'
          : '（' + colSt.factors.map(f => f.name).join(' + ') + '；三条同时成立才会崩溃）')]);
      }
      if (u.orders && u.orders.length) {
        const pend = u.orders.filter(o => o.delayLeft > 0);
        if (pend.length) rows.push(['在途命令', pend.map(o => (GC.ORDERS[o.order] ? GC.ORDERS[o.order].name : o.order) + '（剩 ' + o.delayLeft + ' 回合生效' + (o.cmdDegraded ? '，降级' : '') + '）').join('；')]);
      }
      if (u.forcedRest > 0) rows.push(['强行军整备', '剩 ' + u.forcedRest + ' 回合（无法开火）']);
      if (u.adCoverage) rows.push(['防空覆盖', Math.round(u.adCoverage) + ' hex']);
      if (u.proto.jump) rows.push(['蛙跳半径', u.proto.jump + ' hex（脱离指挥链、自带弹药）']);
      if (u.proto.airdrop) rows.push(['空降能力', '可空降至任何已侦察位置']);
      if (u.proto.clearing) rows.push(['开路作业', '移动时自动开辟复杂地形']);
      if (u.proto.ap) rows.push(['战役导弹营', '对营级以下单位命中 +15%、伤害 ×2']);
      if (u.proto.extended) rows.push(['增程弹', '曲射射程 ' + u.indirect + ' hex']);
      if (u.defendRadius) rows.push(['区域防御', '半径 ' + u.defendRadius + ' hex（区内对敌命中 +' + Math.round(GC.K.ZONE_DEF_HIT_BONUS * 100) + '%）']);
      if (u.proto.assault) rows.push(['攻坚特性', '对区域防御中的目标命中 +' + Math.round(GC.K.ASSAULT_BONUS * 100) + '%']);
      // v1.48：朝向 / 射界 / 目标弧 / 疲劳 / 烟幕遮蔽（A7 · A6/J）——压成两行，不挤占首屏
      if (u.form !== 'C') {
        const DIRS_CN = ['东', '东北', '北', '西', '西南', '南'];
        const wide = GC.firingArcHalf('direct', u, null) >= 3;
        rows.push(['朝向 / 射界 / 目标弧',
          DIRS_CN[GC.facingOf(u)] + ' · ' + (wide ? '射界全向 360°' : '射界 ±120°（正后方 60° 盲区不可直瞄）') +
          ' · 目标弧 ' + GC.K.FACING.arcName[u.arc]]);
        const fat = u.fatigue || 0;
        const smokeTxt = GC.inSmoke(G, u) ? ' · 烟幕遮蔽中（命中 −' + Math.round(GC.K.SMOKE.hitPenalty * 100) + '%、防御 ×' + GC.K.SMOKE.defMult + '）' : '';
        rows.push(['疲劳 / 遮蔽', '疲劳 ' + fat + '/' + GC.K.FATIGUE.max +
          (fat > 0 ? '（命中 −' + Math.min(GC.K.FATIGUE.hitCap, fat * GC.K.FATIGUE.hitPerPoint).toFixed(3) +
            '、火力 −' + Math.round(Math.min(GC.K.FATIGUE.atkCap, fat * GC.K.FATIGUE.atkPerPoint) * 100) + '%' +
            (fat >= GC.K.FATIGUE.moraleThreshold ? '、每回合额外士气 −' + Math.abs(GC.K.FATIGUE.moraleHit) : '') + '）' : '') + smokeTxt]);
      }
      ewRows(u).forEach(([k, v]) => rows.push([k, v]));
      rows.forEach(([k, v]) => { const r = el('div', 'd-row'); r.appendChild(el('span', 'dk', k)); r.appendChild(el('span', 'dv', v)); info.appendChild(r); });
    }
    // v1.46（B9）：属性细表默认折叠，首屏留给决策信息
    let detailSec = null;
    if (u.form === 'C') p.appendChild(info);
    else detailSec = secCollapse('单位详情（属性 / 补给 / 电子战）', info, 'unit-detail', '展开看全部数值');
    // v1.46（B9）：可见敌方单位紧跟决策卡，是「这回合打谁」的直接入口
    if (u.form !== 'C') {
      const foeSec = buildFoeTargetList(u);
      if (foeSec) p.appendChild(foeSec);
    }
    // v1.45：交战规则 ROE（自动交战纪律，逐单位常驻设置）—— 设置项，排在决策信息之后
    if (u.form !== 'C' && u.role !== 'airbase' && G.phase !== 'debrief') {
      const curRoe = GC.roeOf(u);
      const rb = el('div', 'roe-box');
      const head = el('div', 'roe-title');
      head.appendChild(el('span', null, '交战规则'));
      head.appendChild(el('span', 'roe-cur', '当前：' + GC.K.ROE_OPTIONS[curRoe].name));
      head.title = GC.K.ROE_OPTIONS[curRoe].desc;
      rb.appendChild(head);
      const row = el('div', 'btn-row');
      Object.keys(GC.K.ROE_OPTIONS).forEach(k => {
        const opt = GC.K.ROE_OPTIONS[k];
        const b = el('button', 'obtn sm roe-btn' + (k === curRoe ? ' active' : ''), opt.name);
        b.title = opt.desc;
        b.addEventListener('click', (ev) => { ev.stopPropagation(); GC.setRoe(G, u.id, k); render(); });
        row.appendChild(b);
      });
      rb.appendChild(row);
      p.appendChild(rb);
      // v1.48（A7）：目标弧——自动交战纪律扇区，免费设置（不占指令位）
      const ab = el('div', 'roe-box');
      const ahead = el('div', 'roe-title');
      ahead.appendChild(el('span', null, '目标弧'));
      ahead.appendChild(el('span', 'roe-cur', '当前：' + GC.K.FACING.arcName[u.arc]));
      ahead.title = '自动交战纪律：警戒射击与 ROE 自动开火只在目标弧内触发；窄弧适合伏击，全向适合警戒';
      ab.appendChild(ahead);
      const arow = el('div', 'btn-row');
      Object.keys(GC.K.FACING.arc).forEach(k => {
        const b = el('button', 'obtn sm arc-btn' + (k === u.arc ? ' active' : ''), GC.K.FACING.arcName[k]);
        b.title = '设定目标弧：' + GC.K.FACING.arcName[k] + '（朝向 ' + ['东', '东北', '北', '西', '西南', '南'][GC.facingOf(u)] + ' 为中线）';
        b.addEventListener('click', (ev) => { ev.stopPropagation(); GC.setArc(G, u.id, k); render(); });
        arow.appendChild(b);
      });
      ab.appendChild(arow);
      p.appendChild(ab);
      // v1.48（C3）：体系态势在选中单位时也常驻（折叠成一行，排在上面的决策卡与敌方列表之后）
      p.appendChild(buildSystemBox());
    }
    if (u.form !== 'C' && detailSec) p.appendChild(detailSec);
    if (u.form !== 'C') {
      const cl = clusterOfUnit(u);
      if (cl) {
        // 已编入集群：统一由集群面板指挥，避免成员单独下令与集群指令冲突
        const cst = GC.clusterStats(G, cl);
        const cb = el('div', 'cluster-manage');
        cb.appendChild(el('div', 'cm-title', '所属集群 ' + cl.id + ' · ' + cst.size + ' 个单位' + (cst.coLocated ? '（已集结）' : '（分散 ' + cst.dispersed + ' 处）')));
        const row = el('div', 'btn-row');
        const view = el('button', 'obtn sm', '进入集群指挥');
        view.addEventListener('click', () => { selId = cl.id; pending = null; render(); });
        row.appendChild(view);
        const canEdit = !(cst.acted || cst.individual) && G.phase === 'command';
        const lv = el('button', 'obtn sm', '退出集群');
        lv.disabled = !canEdit;
        if (!canEdit) lv.title = '本回合已下令，下回合可退出 / 解散';
        lv.addEventListener('click', () => leaveClusterUI(cl.id, u.id));
        row.appendChild(lv);
        const ds = el('button', 'obtn sm', '解散集群');
        ds.disabled = !canEdit;
        if (!canEdit) ds.title = '本回合已下令，下回合可解散';
        ds.addEventListener('click', () => disbandClusterUI(cl.id, u.id));
        row.appendChild(ds);
        cb.appendChild(row);
        cb.appendChild(el('div', 'tip', '已编入集群：请用集群面板统一下达机动 / 打击 / 防御；集群指令在回合结算时执行。'));
        p.appendChild(cb);
        const pin = el('div', 'dock-pin');
        pin.appendChild(el('h3', null, '指令'));
        pin.appendChild(el('div', 'tip active', '该单位隶属集群 ' + cl.id + '：请到「集群指挥」统一下达指令。'));
        p.appendChild(pin);
        return;
      }
    }
    // 指令坞吸底（v1.38）：任何视口下三个指令都可见，上方内容在它下面滚动
    const pin = el('div', 'dock-pin');
    pin.appendChild(el('h3', null, '指令'));
    const legal = GC.legalOrders(G, u);
    const dock = el('div', 'order-dock');
    legal.forEach((oid, i) => {
      const o = GC.ORDERS[oid];
      const active = !!(pending && pending.order === oid);
      const b = el('button', 'obtn' + (active ? ' active' : ''));
      b.appendChild(el('span', 'okey', String(i + 1)));
      b.appendChild(el('span', 'oname', o.name + (o.cp ? ' (' + o.cp + 'CP)' : '')));
      if (ORDER_HINT[oid]) {
        b.title = ORDER_HINT[oid];
        b.appendChild(el('span', 'odesc', ORDER_HINT[oid]));   // 指令说明常显：玩家不必先点开才知道这条指令做什么
      }
      b.disabled = G.phase !== 'command';
      b.addEventListener('click', () => pickOrder(oid));
      dock.appendChild(b);
    });
    if (!legal.length) dock.appendChild(el('div', 'dim', '本回合指令已下达完毕'));
    pin.appendChild(dock);
    if (u.form !== 'C' && legal.indexOf('O15') >= 0 && G.phase === 'command') {
      const rr = el('div', 'cl-def-radii');
      rr.appendChild(el('span', 'dim', '防御半径（默认 2，单单位 1CP）：'));
      for (let r = 1; r <= GC.K.ZONE_DEF_MAX_RADIUS; r++) {
        const rb = el('button', 'radius-chip' + (r === GC.K.ZONE_DEF_DEFAULT_RADIUS ? ' primary' : ''), r + ' hex');
        rb.title = '一键下达防御：半径 ' + r + ' hex，回合结算时生效';
        rb.addEventListener('click', (e) => { e.stopPropagation(); submitUnitDefend(r); });
        rr.appendChild(rb);
      }
      pin.appendChild(rr);
    }
    if (pending) {
      const hint = el('div', 'tip active');
      hint.textContent = pending.kind === 'fire' ? '点击地图上的敌方单位或右侧敌方行直接开火'
        : pending.kind === 'move' ? '点击目标格规划路径，再按「确认」'
          : pending.kind === 'node_fire' ? '点击地图选择目标区域'
            : pending.kind === 'interdict' ? '点击地图指定战场遮断区中心'
              : pending.kind === 'rocket_support' ? '点击地图（或右侧敌方行）选择已侦察的打击目标区'
              : '按提示在地图上选择目标';
      pin.appendChild(hint);
    }
    p.appendChild(pin);
    if (u.form !== 'C') {
      // 自动托管透明化（v1.46 · B8）：本回合若不下令，托管会替它做什么、花多少 CP、是否会前出暴露
      const duty = GC.autoDutyLabel(G, u);
      const autoWrap = el('div', 'auto-wrap');
      const uPlan = buildAutoPlanBox(autoPlan, u);
      if (uPlan) autoWrap.appendChild(uPlan);
      if (duty) {
        const ab = el('div', 'auto-box unit-auto');
        const row = el('div', 'auto-row');
        row.appendChild(el('span', 'auto-k', '自动托管'));
        row.appendChild(el('span', 'auto-v', (u.orders && u.orders.length)
          ? '本回合已手动下令，未覆盖的待机行为下回合生效（' + duty + '）'
          : duty));
        ab.appendChild(row);
        autoWrap.appendChild(ab);
      }
      if (autoWrap.childNodes.length) {
        // 「不下令时会发生什么」放进分区标题的常显提示里，首屏卡片再省一行
        const mine = planForUnit(autoPlan, u);
        const hint = mine.length ? ('不下令时：' + mine.map(x => x.text).join('；')) : '已下令，托管不介入';
        p.appendChild(secCollapse('自动托管（本回合预案）', autoWrap, 'unit-auto', hint));
      }
      if (u.alive && u.role !== 'airbase' && G.phase === 'command') {
        const cb = el('div', 'cluster-manage');
        const row = el('div', 'btn-row');
        const ng = el('button', 'obtn sm', '新建集群（组建）');
        ng.disabled = u.orders.length > 0;
        ng.title = ng.disabled ? '本回合已下令，下回合可组建集群' : '进入组建模式并以该单位为第一个成员';
        ng.addEventListener('click', () => startGrouping(u));
        row.appendChild(ng);
        const others = (G.clusters || []).filter(c => c.side === 'A' && GC.clusterStats(G, c).size < GC.K.CLUSTER_MAX_UNITS && !GC.clusterStats(G, c).acted && !GC.clusterStats(G, c).individual);
        others.forEach(c => {
          const jb = el('button', 'obtn sm', '加入 ' + c.id);
          jb.disabled = u.orders.length > 0;
          jb.title = jb.disabled ? '本回合已下令，下回合可加入集群' : '把该单位加入集群 ' + c.id;
          jb.addEventListener('click', () => joinClusterUI(c.id, u.id));
          row.appendChild(jb);
        });
        cb.appendChild(row);
        if (!others.length) cb.appendChild(el('div', 'tip', '组建集群：点击「新建集群（组建）」或左栏「组建集群」（快捷键 G），点选 2–4 个单位后组建。'));
        p.appendChild(secCollapse('集群组建（2–4 个单位）', cb, 'unit-cluster', '集群协同 +15%'));
      }
    }
    // 敌方目标列表（v1.46：非节点单位的列表已上移到首屏；节点在此给出精度链判定）
    if (u.form === 'C') {
      const foeSec = buildFoeTargetList(u);
      if (foeSec) p.appendChild(foeSec);
    }
  }
  function stanceName(s) { return { moving: '机动中', still: '静止', defend: '防御', concealed: '隐蔽' }[s] || s; }

  /** 集群指令：1 机动 / 2 打击 / 3 防御（面板按钮与数字热键共用；防御直接按默认半径下达） */
  function pickClusterCommand(cmd) {
    if (!G || G.phase !== 'command') return;
    const c = GC.clusterById(G, selId);
    if (!c) return;
    if (cmd === 'CLMOVE') {
      const chk = GC.clusterCanAct(G, c, 'move');
      if (!chk.ok) { flash(chk.reason); return; }
      pending = { order: 'CLMOVE', kind: 'cluster_move' };
      render();
    } else if (cmd === 'CLFIRE') {
      const chk = GC.clusterCanAct(G, c, 'fire');
      if (!chk.ok) { flash(chk.reason); return; }
      pending = { order: 'CLFIRE', kind: 'cluster_fire' };
      render();
    } else if (cmd === 'CLDEF') {
      submitClusterDefend(GC.K.ZONE_DEF_DEFAULT_RADIUS);
    }
  }

  /** 集群面板：实时状态、成员管理、合力、机动 / 打击 / 防御（《04》§16.15） */
  function drawClusterPanel(p, c) {
    const st = GC.clusterStats(G, c);
    p.appendChild(el('h3', null, '作战集群 · ' + st.size + ' 个单位'));
    const info = el('div', 'u-detail');
    const posTxt = st.coLocated ? ('(' + st.anchor.q + ',' + st.anchor.r + ') · 已集结') : ('分散 ' + st.dispersed + ' 处 · 尚未集结');
    const stateTxt = st.acted ? '本回合已下达集群指令' : st.individual ? (st.individual + ' 已单独下令，本回合不可集群行动') : '可行动（每回合限 1 次集群指令）';
    const jointTxt = '已激活 · 协同攻击 / 防御 +' + Math.round(GC.K.CLUSTER_JOINT_BONUS * 100) + '%' +
      (st.arms.length > 1 ? ' · 多兵种协同（' + st.arms.length + ' 类）' : '');
    [['集群协同', jointTxt],
     ['集群位置', posTxt],
     ['集群合力', st.effAtk + '（合力 ' + st.atk + ' × 协同）'],
     ['集群防御', st.effDef + '（成员防御合计 ' + st.def + ' × 协同）'],
     ['集群机动', st.mob + ' MP（取成员最高机动值）'],
     ['直瞄 / 曲射', st.direct + ' / ' + st.indirect],
     ['视野', st.vis],
     ['行动状态', stateTxt]
    ].forEach(([k, v]) => { const r = el('div', 'd-row'); r.appendChild(el('span', 'dk', k)); r.appendChild(el('span', 'dv', v)); info.appendChild(r); });
    p.appendChild(info);

    // 成员管理：逐人移出 / 解散（本回合已下令则锁定，下回合可整编）
    const mb = el('div', 'cluster-manage');
    mb.appendChild(el('div', 'cm-title', '成员（点击姓名查看单位）'));
    st.members.forEach(m => {
      const row = el('div', 'cl-member');
      const nm = el('span', 'cl-m-name', m.name + ' (' + m.q + ',' + m.r + ')');
      nm.title = '点击查看 ' + m.name;
      nm.addEventListener('click', (e) => { e.stopPropagation(); selId = m.id; pending = null; render(); });
      row.appendChild(nm);
      row.appendChild(el('span', 'cl-m-stat', '攻' + m.atk + ' / 防' + m.def + ' / 弹' + Math.round(m.ammo)));
      const out = el('button', 'sm', '移出');
      const locked = !!(st.acted || st.individual) || G.phase !== 'command';
      out.disabled = locked;
      if (locked) out.title = '本回合已下令或非指挥阶段，下回合可整编';
      out.addEventListener('click', (e) => { e.stopPropagation(); leaveClusterUI(c.id, m.id); });
      row.appendChild(out);
      mb.appendChild(row);
    });
    const mrow = el('div', 'btn-row');
    const dis = el('button', 'sm', '解散集群');
    const locked = !!(st.acted || st.individual) || G.phase !== 'command';
    dis.disabled = locked;
    if (locked) dis.title = '本回合已下令或非指挥阶段，下回合可解散';
    dis.addEventListener('click', (e) => { e.stopPropagation(); disbandClusterUI(c.id); });
    mrow.appendChild(dis);
    mb.appendChild(mrow);
    p.appendChild(mb);

    const pin = el('div', 'dock-pin');
    pin.appendChild(el('h3', null, '集群指令'));
    const dock = el('div', 'order-dock');
    const canCmd = G.phase === 'command';
    const mvChk = GC.clusterCanAct(G, c, 'move');
    const atChk = GC.clusterCanAct(G, c, 'fire');
    const dfChk = GC.clusterCanAct(G, c, 'defend');
    function cbtn(key, label, hint, active, chk, cmd) {
      const b = el('button', 'obtn' + (active ? ' active' : '') + (chk.ok && canCmd ? '' : ' off'));
      b.appendChild(el('span', 'okey', key));
      b.appendChild(el('span', 'oname', label));
      if (!chk.ok) b.appendChild(el('span', 'odesc', chk.reason));
      else if (!canCmd) b.appendChild(el('span', 'odesc', '非指挥阶段'));
      b.title = chk.ok ? hint : chk.reason;
      b.disabled = !chk.ok || !canCmd;
      b.addEventListener('click', () => pickClusterCommand(cmd));
      return b;
    }
    dock.appendChild(cbtn('1', '集群机动', '点击地图目标格：全体成员各按自身机动前往（回合结算时执行）', pending && pending.order === 'CLMOVE', mvChk, 'CLMOVE'));
    dock.appendChild(cbtn('2', '集群打击', '点击敌方单位合力打击（需全员同格、情报 ≥2；回合结算时执行）', pending && pending.order === 'CLFIRE', atChk, 'CLFIRE'));
    dock.appendChild(cbtn('3', '集群防御', '一键下达防御（默认半径 2 hex；整队 1CP，回合结算时生效）', false, dfChk, 'CLDEF'));
    pin.appendChild(dock);
    if (canCmd) {
      const rr = el('div', 'cl-def-radii');
      rr.appendChild(el('span', 'dim', '防御半径（整队 1CP）：'));
      for (let r = 1; r <= GC.K.ZONE_DEF_MAX_RADIUS; r++) {
        const rb = el('button', 'radius-chip' + (r === GC.K.ZONE_DEF_DEFAULT_RADIUS ? ' primary' : ''), r + ' hex');
        rb.disabled = !dfChk.ok;
        if (!dfChk.ok) rb.title = dfChk.reason;
        else rb.title = '一键下达集群防御：半径 ' + r + ' hex（整队 1CP）';
        rb.addEventListener('click', (e) => { e.stopPropagation(); submitClusterDefend(r); });
        rr.appendChild(rb);
      }
      pin.appendChild(rr);
    }
    if (pending) {
      const hint = el('div', 'tip active');
      hint.textContent = pending.kind === 'cluster_move' ? '点击目标格：全体成员各按自身机动前往，回合结算时执行'
        : pending.kind === 'cluster_fire' ? '点击敌方单位（或下方敌方行）合力打击，回合结算时执行'
          : '';
      if (hint.textContent) pin.appendChild(hint);
    }
    p.appendChild(pin);
    // 可见敌方列表：点击直接下达集群打击
    const foes = GC.aliveUnits(G, 'B').filter(e => GC.intelOf(G, 'A', e.id) >= 2);
    if (foes.length) {
      p.appendChild(el('h3', null, '可见敌方单位 (' + foes.length + ')'));
      const fl = el('div', 'unit-list');
      foes.forEach(e => {
        const row = el('div', 'unit-row foe' + (atChk.ok && canCmd ? ' aim' : ''));
        const tpos = GC.intelTargetPos(G, 'A', e);
        row.appendChild(el('span', 'u-name', e.name + '  情报L' + GC.intelOf(G, 'A', e.id)));
        row.appendChild(el('span', 'dv', '(' + tpos.q + ',' + tpos.r + ')' + (GC.intelOf(G, 'A', e.id) < 3 ? ' · 最后已知' : '')));
        if (atChk.ok && canCmd) {
          row.appendChild(el('span', 'foe-go', '集群打击 ▸'));
          row.title = '点击下达集群打击';
          row.addEventListener('click', () => {
            const res = GC.clusterAttack(G, c, e.id);
            if (!res.ok) { flash(res.errors[0]); return; }
            logLines.push('已下达：集群 ' + c.id + ' 对 ' + e.name + ' 实施合力打击（回合结算时执行）');
            pending = null;
            render();
          });
        }
        fl.appendChild(row);
      });
      p.appendChild(fl);
    }
    p.appendChild(el('div', 'tip', '作战集群已获得协同能力：攻击力合计并 +15% 协同加成、防御按成员合力防御共享并 +15%、机动与射程取最高、攻坚/多兵种特点合并继承。集群指令每回合限 1 次并在回合结算时统一执行；集群打击需全员位于同一格，分散时先用「集群机动」集结。'));
  }


  let logExpanded = false;       // 日志历史：默认只显示最新 4 行，点「历史」展开
  function drawLog() {
    const l = $('.logbar');
    l.innerHTML = '';
    l.classList.toggle('expanded', logExpanded);
    // 左侧固定标题，右侧只保留最新 4 行（4 × 18px + 内边距 ≤ 88px，保证不裁切）
    const lab = el('div', 'log-label');
    lab.appendChild(el('b', null, '战场日志'));
    lab.appendChild(el('span', null, logLines.length ? (logLines.length + ' 条记录') : '待记录'));
    const tg = el('button', 'log-toggle', logExpanded ? '收起' : '历史');
    tg.title = '展开 / 收起战场日志历史';
    tg.addEventListener('click', e => { e.stopPropagation(); logExpanded = !logExpanded; drawLog(); });
    lab.appendChild(tg);
    l.appendChild(lab);
    const body = el('div', 'log-lines');
    const lines = logLines.slice(logExpanded ? -40 : -4).reverse();
    if (!lines.length) body.appendChild(el('div', 'log-line dim', '尚无战况记录：下令、侦察与回合结算的结果将在此滚动显示。'));
    lines.forEach(t => {
      // 按阵营与关键词着色：我方 / 敌方 / 关键事件一眼可分
      const cls = t.indexOf('我｜') === 0 ? ' mine' : t.indexOf('敌｜') === 0 ? ' foe' : '';
      const key = /摧毁|命中|占领|崩溃|压制|击毁|击落/.test(t) ? ' key' : '';
      const row = el('div', 'log-line' + cls + key);
      const m = t.match(/^(我｜|敌｜)/);
      if (m) {
        row.appendChild(el('span', 'lg-side' + (m[1] === '我｜' ? ' mine' : ' foe'), m[1].slice(0, 1)));
        row.appendChild(el('span', 'lg-text', t.slice(2)));
      } else row.appendChild(el('span', 'lg-text', t));
      body.appendChild(row);
    });
    l.appendChild(body);
  }

  /* -------------------------------------------------------------- 镜头与布局 */
  let hexSize = 18, originX = 0, originY = 0;
  const cam = { zoom: 1, panX: 0, panY: 0, base: 18, W: 0, H: 0 };
  const ZOOM_MIN = 0.55, ZOOM_MAX = 3.4;
  let drag = null, suppressClick = false;
  let wheelFactor = 1, wheelRaf = 0, wheelX = 0, wheelY = 0, wheelSettle = 0;
  let showGrid = false;          // 六角格辅助线（默认关闭，《06》§4.1）
  let showSystem = false;        // v1.48：多域统一「体系态势」图层（C3）
  let followFx = true;           // 战斗回放时镜头跟随动作
  const NB = [[1, 0], [1, -1], [0, -1], [-1, 0], [-1, 1], [0, 1]];   // 轴向六邻
  const HEX_COS = [], HEX_SIN = [];             // 单位六边形的六个顶点方向（预计算，绘制时不再算三角函数）
  for (let i = 0; i < 6; i++) { const a = Math.PI / 180 * (60 * i - 30); HEX_COS.push(Math.cos(a)); HEX_SIN.push(Math.sin(a)); }
  const HEX_CORNERS = HEX_COS.map((c, i) => [c, HEX_SIN[i]]);

  function camCentered(W, H, hs) {
    const spec = G.scenario.spec;
    const mapW = (spec.width + spec.height / 2) * Math.sqrt(3) * hs;
    const mapH = spec.height * 1.5 * hs + hs;
    return { mapW: mapW, mapH: mapH, ox: (W - mapW) / 2 + hs * Math.sqrt(3) / 2, oy: (H - mapH) / 2 + hs };
  }
  function clampPan() {
    const c = camCentered(cam.W, cam.H, hexSize);
    const margin = hexSize * 2;                     // 允许外扩 2 hex，避免迷失方向（《06》§4.7）
    const mx = Math.max(0, (c.mapW - cam.W) / 2) + margin;
    const my = Math.max(0, (c.mapH - cam.H) / 2) + margin;
    cam.panX = clamp(cam.panX, -mx, mx);
    cam.panY = clamp(cam.panY, -my, my);
  }
  function computeLayout() {
    const cv = document.querySelector('canvas.map');
    const wrap = cv.parentElement;
    const W = wrap.clientWidth, H = wrap.clientHeight;
    const dpr = window.devicePixelRatio || 1;
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) {
      cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
      cv.style.width = W + 'px'; cv.style.height = H + 'px';
    }
    const spec = G.scenario.spec;
    const wUnits = spec.width + spec.height / 2;
    const hUnits = spec.height * 1.5;
    const s = Math.min((W - 40) / (wUnits * Math.sqrt(3)), (H - 40) / (hUnits + 1));
    cam.base = Math.max(8, Math.min(28, s));
    cam.W = W; cam.H = H;
    hexSize = clamp(cam.base * cam.zoom, 6, 72);
    clampPan();
    const c = camCentered(W, H, hexSize);
    originX = c.ox + cam.panX; originY = c.oy + cam.panY;
  }
  /** 以屏幕点为锚点缩放：锚点下的地图位置保持不动 */
  function zoomAt(sx, sy, factor) {
    if (!G) return;
    const wx = (sx - originX) / hexSize, wy = (sy - originY) / hexSize;
    cam.zoom = clamp(cam.zoom * factor, ZOOM_MIN, ZOOM_MAX);
    computeLayout();
    const c = camCentered(cam.W, cam.H, hexSize);
    cam.panX = sx - wx * hexSize - c.ox;
    cam.panY = sy - wy * hexSize - c.oy;
    clampPan();
    const c2 = camCentered(cam.W, cam.H, hexSize);
    originX = c2.ox + cam.panX; originY = c2.oy + cam.panY;
    draw();
  }
  function setZoom(z) { if (!G) return; cam.zoom = clamp(z, ZOOM_MIN, ZOOM_MAX); cam.panX = 0; cam.panY = 0; draw(); }
  function resetCam() { if (!G) return; cam.zoom = 1; cam.panX = 0; cam.panY = 0; draw(); }
  /** 镜头聚焦到某一格（zoom 为空则保持当前缩放档） */
  function focusHex(h, zoom) {
    if (!G || !h) return;
    if (zoom) cam.zoom = clamp(zoom, ZOOM_MIN, ZOOM_MAX);
    computeLayout();
    const c = camCentered(cam.W, cam.H, hexSize);
    const p = GC.hexToPixel(h, hexSize);
    cam.panX = cam.W / 2 - (c.ox + p.x);
    cam.panY = cam.H / 2 - (c.oy + p.y);
    clampPan();
    computeLayout();
    draw();
  }

  /* -------------------------------------------------------------- 写实地图层 */
  // 地形基色（哑光军事地图色；相邻两色用于逐格明度抖动，避免色块死板）
  const TERRAIN_BASE = {
    T01: ['#66744a', '#5c6a43'], T02: ['#8f8873', '#857e6a'], T03: ['#857a57', '#79704f'],
    T04: ['#455d3c', '#3a5134'], T05: ['#787369', '#6c675e'], T06: ['#67635a', '#5b574f'],
    T07: ['#3f6d88', '#37627b'], T08: ['#8f8464', '#82775a'], T09: ['#4b8093', '#437488'],
    T10: ['#72787f', '#676d74'], T11: ['#254c6a', '#1f435e'], T12: ['#3b6c85', '#336177'],
    T13: ['#807c5d', '#747053'], TBR: ['#9d957f', '#928a75']
  };
  const WATER = { T07: 1, T09: 1, T11: 1, T12: 1 };
  const ROADISH = { T02: 1, TBR: 1, T05: 1, T10: 1 };

  function h2(q, r) {
    let x = Math.imul(q | 0, 374761393) ^ Math.imul(r | 0, 668265263);
    x = Math.imul(x ^ (x >>> 13), 1274126177);
    return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
  }
  function hexToRgb(hex) {
    const n = parseInt(hex.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  function mixHex(a, b, k) {
    const A = hexToRgb(a), B = hexToRgb(b);
    return 'rgb(' + Math.round(A[0] + (B[0] - A[0]) * k) + ',' + Math.round(A[1] + (B[1] - A[1]) * k) + ',' + Math.round(A[2] + (B[2] - A[2]) * k) + ')';
  }
  function cellPx(c) {
    const p = GC.hexToPixel(c, hexSize);
    return { x: originX + p.x, y: originY + p.y };
  }
  /* 裁剪矩形（屏幕坐标）：默认取视口；渲染缓存层时临时换成该层的范围 */
  let cull = null;
  function onScreen(x, y, pad) {
    const m = pad === undefined ? hexSize * 2 : pad;
    const x0 = cull ? cull.x0 : 0, y0 = cull ? cull.y0 : 0;
    const x1 = cull ? cull.x1 : cam.W, y1 = cull ? cull.y1 : cam.H;
    return x > x0 - m && y > y0 - m && x < x1 + m && y < y1 + m;
  }

  /* ---------- 缓存层：视口 + 边距 ----------
     地形与迷雾各渲染成一张比视口大一圈的位图。镜头平移时只做贴图（不重绘），
     视口移出层的范围、或内容/格径变化时才重绘；滚轮缩放手势期间先用旧位图缩放贴图，
     停手后再按新格径重绘，避免每次滚轮都整幅重画。 */
  const LAYER_MARGIN = 0.55;                    // 边距占视口比例
  const LAYER_MAX_PX = 9e6;                     // 单层像素预算（高分屏自动收窄边距，控制内存）
  let zoomGestureUntil = 0;                     // 缩放手势窗口：期间允许用旧格径的层做缩放贴图
  function layerCovers(L) {                     // 层在世界坐标（格径=1 的像素）里是否盖住当前视口
    const e = 0.02;
    return L.wx0 <= -originX / hexSize + e && L.wy0 <= -originY / hexSize + e &&
           L.wx1 >= (cam.W - originX) / hexSize - e && L.wy1 >= (cam.H - originY) / hexSize - e;
  }
  function makeLayerRect() {                    // 以当前视口为中心的层范围；屏幕像素取整，贴图不重采样
    const dpr = window.devicePixelRatio || 1;
    let M = LAYER_MARGIN;
    while (M > 0.15 && cam.W * (1 + 2 * M) * cam.H * (1 + 2 * M) * dpr * dpr > LAYER_MAX_PX) M -= 0.05;
    const mx = Math.round(cam.W * M), my = Math.round(cam.H * M);
    const R = { x: -mx, y: -my, w: cam.W + mx * 2, h: cam.H + my * 2, s: hexSize, ox: originX, oy: originY };
    R.wx0 = (R.x - originX) / hexSize; R.wy0 = (R.y - originY) / hexSize;
    R.wx1 = (R.x + R.w - originX) / hexSize; R.wy1 = (R.y + R.h - originY) / hexSize;
    return R;
  }
  /** 取得（或重建）一层。render(ctx) 以「渲染时刻的屏幕坐标」作画，contentKey 标识内容是否变化 */
  function fetchLayer(L, contentKey, render) {
    if (L.cv && L.key === contentKey && (L.s === hexSize || performance.now() < zoomGestureUntil) && layerCovers(L)) return L;
    const dpr = window.devicePixelRatio || 1;
    const R = makeLayerRect();
    if (!L.cv) L.cv = document.createElement('canvas');
    L.cv.width = Math.max(1, Math.round(R.w * dpr));
    L.cv.height = Math.max(1, Math.round(R.h * dpr));
    const lctx = L.cv.getContext('2d');
    lctx.setTransform(dpr, 0, 0, dpr, -R.x * dpr, -R.y * dpr);
    const keepOx = originX, keepOy = originY, keepCull = cull;
    originX = R.ox; originY = R.oy; cull = { x0: R.x, y0: R.y, x1: R.x + R.w, y1: R.y + R.h };
    try { render(lctx); } finally { originX = keepOx; originY = keepOy; cull = keepCull; }
    L.x = R.x; L.y = R.y; L.w = R.w; L.h = R.h; L.s = R.s; L.ox = R.ox; L.oy = R.oy;
    L.wx0 = R.wx0; L.wy0 = R.wy0; L.wx1 = R.wx1; L.wy1 = R.wy1; L.key = contentKey;
    return L;
  }
  function blitLayer(ctx, L) {                  // 把层贴到当前镜头：格径相同则 1:1 整张贴图，否则按比例缩放
    // （实测：按源矩形裁剪后再贴图反而更慢，软件渲染下整张贴图走的是快速路径）
    const k = hexSize / L.s;
    ctx.drawImage(L.cv, originX + (L.x - L.ox) * k, originY + (L.y - L.oy) * k, L.w * k, L.h * k);
  }
  /** 新对局开始：清空所有渲染缓存 */
  function resetLayers() {
    terrainL.cv = null; terrainL.key = '';
    fogL.cv = null; fogL.key = '';
    visCache = null; visKey = ''; visFor = null;
    mmBase = null; mmBaseKey = ''; mmBaseFor = null;
    roadSigCache = ''; roadSigFor = null;
    scorchSprites = null; scorchSpriteSize = -1;
    sbHexSize = -1;
  }
  let roadSigCache = '', roadSigFor = null;
  function roadSig() {                          // 道路网签名：随对局状态变化（render 时失效），不在每帧遍历全图
    if (roadSigFor === G && roadSigCache) return roadSigCache;
    let n = 0, s = 0;
    for (const c of G.map.cells.values()) if (c.road) { n++; s += c.q * 31 + c.r; }
    roadSigFor = G; roadSigCache = n + ':' + s;
    return roadSigCache;
  }
  const terrainL = { cv: null, key: '' };
  /** 地形底图缓存层 */
  function terrainLayer() {
    return fetchLayer(terrainL, G.scenario.id + '|' + (showGrid ? 1 : 0) + '|' + roadSig(), renderTerrain);
  }

  function renderTerrain(ctx) {
    const cells = G.map.cells, s = hexSize, spec = G.scenario.spec;
    const fine = s >= 13;                       // 太小则省略细节，避免噪点
    // ① 底色 + 西北受光的起伏渐变
    for (const c of cells.values()) {
      const q = cellPx(c);
      if (!onScreen(q.x, q.y)) continue;
      const base = TERRAIN_BASE[c.terrain] || ['#666666', '#5c5c5c'];
      hexPath(ctx, q.x, q.y, s + 0.6);
      ctx.fillStyle = mixHex(base[0], base[1], h2(c.q, c.r));
      ctx.fill();
      const g = ctx.createLinearGradient(q.x - s * 0.9, q.y - s * 0.9, q.x + s * 0.9, q.y + s * 0.9);
      g.addColorStop(0, 'rgba(255,255,255,0.05)');
      g.addColorStop(0.5, 'rgba(255,255,255,0)');
      g.addColorStop(1, 'rgba(0,0,0,0.20)');
      ctx.fillStyle = g; ctx.fill();
    }
    // ② 水系连通：相邻水域用宽笔连成一体
    ctx.save();
    ctx.lineCap = 'round';
    for (const c of cells.values()) {
      if (!WATER[c.terrain]) continue;
      const a = cellPx(c);
      for (const [dq, dr] of NB) {
        const n = cells.get((c.q + dq) + ',' + (c.r + dr));
        if (!n || !WATER[n.terrain]) continue;
        if (n.q < c.q || (n.q === c.q && n.r <= c.r)) continue;      // 每条边只画一次
        const b = cellPx(n);
        const river = c.terrain === 'T07' || n.terrain === 'T07';
        ctx.strokeStyle = mixHex((TERRAIN_BASE[c.terrain])[0], (TERRAIN_BASE[n.terrain])[0], 0.5);
        ctx.lineWidth = s * (river ? 0.92 : 1.5);
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
      }
    }
    ctx.restore();
    // ③ 道路网：路基 → 路面 → 中线虚线
    const edges = [];
    for (const c of cells.values()) {
      if (c.terrain !== 'T02' && c.terrain !== 'TBR') continue;
      for (const [dq, dr] of NB) {
        const n = cells.get((c.q + dq) + ',' + (c.r + dr));
        if (!n || !ROADISH[n.terrain]) continue;
        if (n.q < c.q || (n.q === c.q && n.r <= c.r)) continue;
        edges.push([cellPx(c), cellPx(n)]);
      }
    }
    ctx.save();
    ctx.lineCap = 'round';
    const strokeEdges = (style, w, dash) => {
      ctx.strokeStyle = style; ctx.lineWidth = w;
      if (dash) ctx.setLineDash(dash); else ctx.setLineDash([]);
      edges.forEach(([a, b]) => { ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); });
      ctx.setLineDash([]);
    };
    strokeEdges('rgba(38,34,26,0.60)', s * 0.38);
    strokeEdges('#b7ac90', s * 0.24);
    if (fine) strokeEdges('rgba(255,255,255,0.38)', Math.max(1, s * 0.05), [s * 0.2, s * 0.18]);
    ctx.restore();
    // ④ 地物细节
    for (const c of cells.values()) {
      const q = cellPx(c);
      if (!onScreen(q.x, q.y)) continue;
      drawTerrainFeature(ctx, c, q.x, q.y, s, fine);
      if (c.road) {                                   // 工兵开路痕迹（v1.20）
        ctx.save();
        ctx.strokeStyle = 'rgba(214,196,150,0.6)'; ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.moveTo(q.x - s * 0.45, q.y + s * 0.2); ctx.lineTo(q.x + s * 0.45, q.y - s * 0.2); ctx.stroke();
        ctx.restore();
      }
    }
    // ⑤ 格线与受光/背光棱边（水域只画暗缝，避免白色高光把水面切成瓷砖）
    for (const c of cells.values()) {
      const q = cellPx(c);
      if (!onScreen(q.x, q.y)) continue;
      const water = !!WATER[c.terrain];
      hexPath(ctx, q.x, q.y, s - 0.4);
      ctx.strokeStyle = showGrid ? 'rgba(255,255,255,0.20)' : (water ? 'rgba(8,22,36,0.42)' : 'rgba(0,0,0,0.30)');
      ctx.lineWidth = showGrid ? 1.1 : 1;
      ctx.stroke();
      if (!fine || water) continue;
      for (const [ang, col] of [[180, 'rgba(255,255,255,0.08)'], [240, 'rgba(255,255,255,0.10)'], [0, 'rgba(0,0,0,0.18)'], [60, 'rgba(0,0,0,0.22)']]) {
        const a0 = (ang - 30) * Math.PI / 180, a1 = (ang + 30) * Math.PI / 180;
        ctx.strokeStyle = col; ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(q.x + (s - 1) * Math.cos(a0), q.y + (s - 1) * Math.sin(a0));
        ctx.lineTo(q.x + (s - 1) * Math.cos(a1), q.y + (s - 1) * Math.sin(a1));
        ctx.stroke();
      }
    }
    // ⑥ 图廓：外框 + 坐标刻度（军事地图读图习惯）
    const pt = (qq, rr) => { const p = GC.hexToPixel({ q: qq, r: rr }, s); return [originX + p.x, originY + p.y]; };
    const c0 = pt(0, 0), c1 = pt(spec.width - 1, 0), c2 = pt(spec.width - 1, spec.height - 1), c3 = pt(0, spec.height - 1);
    const mx = (c0[0] + c1[0] + c2[0] + c3[0]) / 4, my = (c0[1] + c1[1] + c2[1] + c3[1]) / 4;
    const out = (p, k) => { const dx = p[0] - mx, dy = p[1] - my, d = Math.hypot(dx, dy) || 1; return [p[0] + dx / d * s * k, p[1] + dy / d * s * k]; };
    const F = [out(c0, 1.15), out(c1, 1.15), out(c2, 1.15), out(c3, 1.15)];
    ctx.save();
    ctx.beginPath();
    F.forEach((p, i) => { i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]); });
    ctx.closePath();
    ctx.strokeStyle = 'rgba(9,12,17,0.92)'; ctx.lineWidth = 7; ctx.stroke();
    ctx.strokeStyle = 'rgba(176,198,224,0.78)'; ctx.lineWidth = 2; ctx.stroke();
    ctx.font = '10px "Cascadia Mono", Consolas, monospace';
    ctx.fillStyle = 'rgba(176,198,224,0.72)';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const tick = (p, label, dx, dy) => {
      ctx.strokeStyle = 'rgba(176,198,224,0.6)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.lineTo(p[0] + dx * s * 0.28, p[1] + dy * s * 0.28); ctx.stroke();
      ctx.fillText(label, p[0] + dx * s * 0.62, p[1] + dy * s * 0.62);
    };
    for (let qq = 0; qq < spec.width; qq += 5) { const p = pt(qq, 0); tick(out(p, 1.15), String(qq), 0, -1); }
    for (let rr = 0; rr < spec.height; rr += 5) { const p = pt(0, rr); tick(out(p, 1.15), String(rr), -0.87, 0.5); }
    ctx.restore();
  }

  function drawTerrainFeature(ctx, c, cx, cy, s, fine) {
    const j = h2(c.q, c.r), j2 = h2(c.r + 7, c.q + 3);
    ctx.save();
    switch (c.terrain) {
      case 'T01': {                                   // 平原：稀疏草丛
        if (!fine) break;
        ctx.strokeStyle = 'rgba(40,54,28,0.35)'; ctx.lineWidth = 1;
        for (let i = 0; i < 4; i++) {
          const a = h2(c.q * 7 + i, c.r * 3 - i) * 6.2832, d = s * (0.15 + 0.5 * h2(c.q - i, c.r + i * 5));
          const x = cx + Math.cos(a) * d, y = cy + Math.sin(a) * d * 0.8;
          ctx.beginPath(); ctx.moveTo(x - 2, y + 2); ctx.lineTo(x, y - 2.5); ctx.lineTo(x + 2, y + 2); ctx.stroke();
        }
        break;
      }
      case 'T03': case 'T08': {                       // 起伏地 / 高地：等高线 + 晕渲
        const high = c.terrain === 'T08';
        const rings = high ? 3 : 2;
        const ox = cx + (j - 0.5) * s * 0.22, oy = cy + (j2 - 0.5) * s * 0.22;
        ctx.lineWidth = Math.max(1, s * 0.06);
        for (let i = 0; i < rings; i++) {
          const rr = s * (0.74 - i * 0.22);
          const a0 = j * 6.2832 + i * 1.1;
          // 起伏地只画断续弧（避免满屏「靶心」），高地画完整等高线
          const span = high ? 6.2832 : 2.2 + 0.8 * h2(c.q + i, c.r - i);
          ctx.strokeStyle = 'rgba(46,38,22,0.55)';
          ctx.beginPath(); ctx.ellipse(ox, oy, rr, rr * 0.72, (j - 0.5) * 0.8, a0, a0 + span); ctx.stroke();
          ctx.strokeStyle = 'rgba(255,246,214,0.20)';               // 受光侧亮线
          ctx.beginPath(); ctx.ellipse(ox - 1, oy - 1, rr, rr * 0.72, (j - 0.5) * 0.8, Math.PI * 0.95, Math.PI * 1.65); ctx.stroke();
        }
        if (fine && c.terrain === 'T08') {             // 高地：岩石点
          ctx.fillStyle = 'rgba(60,52,36,0.4)';
          for (let i = 0; i < 5; i++) {
            const a = h2(c.q + i * 3, c.r - i) * 6.2832, d = s * 0.55 * h2(c.q - i, c.r + i * 2);
            ctx.fillRect(cx + Math.cos(a) * d, cy + Math.sin(a) * d * 0.8, 2, 2);
          }
        }
        break;
      }
      case 'T04': {                                   // 林地：树冠 + 投影
        const n = fine ? 6 : 3;
        for (let i = 0; i < n; i++) {
          const a = (i / n) * 6.2832 + j * 6.2832, d = s * (i === 0 ? 0 : 0.42 + 0.16 * h2(c.q + i, c.r - i));
          const x = cx + Math.cos(a) * d, y = cy + Math.sin(a) * d * 0.82, r = s * (0.24 + 0.06 * h2(c.r + i, c.q));
          ctx.fillStyle = 'rgba(14,24,12,0.55)';
          ctx.beginPath(); ctx.arc(x + r * 0.3, y + r * 0.34, r, 0, 6.2832); ctx.fill();
          ctx.fillStyle = mixHex('#4f7a44', '#6b9a55', h2(c.q + i * 2, c.r + i));
          ctx.beginPath(); ctx.arc(x, y, r, 0, 6.2832); ctx.fill();
          ctx.fillStyle = 'rgba(210,232,180,0.30)';
          ctx.beginPath(); ctx.arc(x - r * 0.3, y - r * 0.3, r * 0.5, 0, 6.2832); ctx.fill();
        }
        break;
      }
      case 'T05': {                                   // 居民区：街区建筑 + 投影
        const n = fine ? 5 : 3;
        for (let i = 0; i < n; i++) {
          const a = (i / n) * 6.2832 + j * 6.2832, d = s * (i === 0 ? 0.05 : 0.42 + 0.14 * h2(c.q + i, c.r + i * 3));
          const x = cx + Math.cos(a) * d, y = cy + Math.sin(a) * d * 0.8;
          const w = s * (0.26 + 0.12 * h2(c.q - i, c.r + i)), hh = s * (0.2 + 0.1 * h2(c.r - i, c.q + i));
          ctx.fillStyle = 'rgba(20,18,16,0.45)'; ctx.fillRect(x - w / 2 + 2, y - hh / 2 + 2, w, hh);
          ctx.fillStyle = mixHex('#8e877c', '#a39c90', h2(c.q + i, c.r - i * 2));
          ctx.fillRect(x - w / 2, y - hh / 2, w, hh);
          ctx.fillStyle = 'rgba(255,255,255,0.18)'; ctx.fillRect(x - w / 2, y - hh / 2, w, Math.max(1, hh * 0.25));
        }
        break;
      }
      case 'T06': {                                   // 工事：围墙 + 角堡
        ctx.strokeStyle = 'rgba(28,26,22,0.75)'; ctx.lineWidth = Math.max(1.5, s * 0.12);
        const r = s * 0.52;
        ctx.strokeRect(cx - r, cy - r * 0.8, r * 2, r * 1.6);
        ctx.fillStyle = 'rgba(28,26,22,0.75)';
        [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([sx, sy]) => { ctx.fillRect(cx + sx * r - s * 0.1, cy + sy * r * 0.8 - s * 0.1, s * 0.2, s * 0.2); });
        break;
      }
      case 'T07': {                                   // 河流：流向线
        if (!fine) break;
        ctx.strokeStyle = 'rgba(190,225,245,0.32)'; ctx.lineWidth = Math.max(1, s * 0.06);
        for (const dy of [-0.22, 0.18]) {
          ctx.beginPath();
          ctx.moveTo(cx - s * 0.5, cy + s * dy);
          ctx.quadraticCurveTo(cx - s * 0.15, cy + s * (dy - 0.18), cx + s * 0.12, cy + s * dy);
          ctx.quadraticCurveTo(cx + s * 0.34, cy + s * (dy + 0.16), cx + s * 0.52, cy + s * dy);
          ctx.stroke();
        }
        break;
      }
      case 'T09': case 'T12': {                       // 滩涂 / 浅海：浪花
        ctx.strokeStyle = 'rgba(214,238,248,0.45)'; ctx.lineWidth = Math.max(1, s * 0.06);
        ctx.beginPath(); ctx.arc(cx - s * 0.2, cy - s * 0.06, s * 0.1, 0, 6.2832); ctx.stroke();
        ctx.beginPath(); ctx.arc(cx + s * 0.22, cy + s * 0.16, s * 0.08, 0, 6.2832); ctx.stroke();
        ctx.fillStyle = 'rgba(225,242,250,0.38)';
        ctx.beginPath(); ctx.arc(cx + s * 0.04, cy - s * 0.24, s * 0.05, 0, 6.2832); ctx.fill();
        break;
      }
      case 'T11': {                                   // 近海：双层波纹
        ctx.strokeStyle = 'rgba(160,212,240,0.30)'; ctx.lineWidth = Math.max(1, s * 0.06);
        for (const dy of [-0.2, 0.2]) {
          ctx.beginPath();
          ctx.moveTo(cx - s * 0.55, cy + s * dy);
          ctx.quadraticCurveTo(cx - s * 0.18, cy + s * (dy - 0.2), cx + s * 0.1, cy + s * dy);
          ctx.quadraticCurveTo(cx + s * 0.32, cy + s * (dy + 0.18), cx + s * 0.55, cy + s * dy);
          ctx.stroke();
        }
        break;
      }
      case 'T13': {                                   // 海岛：沙岸 + 植被
        ctx.fillStyle = 'rgba(206,192,140,0.75)';
        ctx.beginPath(); ctx.ellipse(cx, cy, s * 0.52, s * 0.38, 0, 0, 6.2832); ctx.fill();
        ctx.fillStyle = 'rgba(96,122,74,0.85)';
        ctx.beginPath(); ctx.ellipse(cx, cy, s * 0.36, s * 0.25, 0, 0, 6.2832); ctx.fill();
        break;
      }
      case 'T10': {                                   // 机场工业区：跑道 + 机坪
        ctx.fillStyle = 'rgba(40,44,50,0.85)';
        ctx.fillRect(cx - s * 0.62, cy - s * 0.12, s * 1.24, s * 0.24);
        ctx.strokeStyle = 'rgba(235,240,248,0.7)'; ctx.lineWidth = Math.max(1, s * 0.05);
        ctx.setLineDash([s * 0.16, s * 0.14]);
        ctx.beginPath(); ctx.moveTo(cx - s * 0.56, cy); ctx.lineTo(cx + s * 0.56, cy); ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = 'rgba(140,146,154,0.75)';
        ctx.fillRect(cx - s * 0.42, cy + s * 0.24, s * 0.3, s * 0.2);
        ctx.fillRect(cx + s * 0.08, cy + s * 0.24, s * 0.34, s * 0.2);
        break;
      }
      case 'TBR': {                                   // 桥：护栏
        ctx.strokeStyle = 'rgba(30,26,20,0.7)'; ctx.lineWidth = Math.max(1.5, s * 0.1);
        ctx.beginPath(); ctx.moveTo(cx - s * 0.5, cy - s * 0.26); ctx.lineTo(cx + s * 0.5, cy - s * 0.26); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(cx - s * 0.5, cy + s * 0.26); ctx.lineTo(cx + s * 0.5, cy + s * 0.26); ctx.stroke();
        break;
      }
      default: break;
    }
    ctx.restore();
  }

  /* -------------------------------------------------------------- 迷雾三态 */
  let hatchPat = null, diagPat = null;
  function fogPatterns(ctx) {
    if (hatchPat) return;
    const mk = (draw) => {
      const c = document.createElement('canvas'); c.width = 8; c.height = 8;
      const x = c.getContext('2d'); draw(x); return ctx.createPattern(c, 'repeat');
    };
    hatchPat = mk(x => {                                    // 未知：交叉网格
      x.strokeStyle = 'rgba(120,134,150,0.16)'; x.lineWidth = 1;
      x.beginPath(); x.moveTo(0, 0); x.lineTo(8, 8); x.moveTo(8, 0); x.lineTo(0, 8); x.stroke();
    });
    diagPat = mk(x => {                                     // 已探索但当前不可见：45° 斜纹
      x.strokeStyle = 'rgba(8,10,14,0.30)'; x.lineWidth = 2;
      x.beginPath(); x.moveTo(-2, 10); x.lineTo(10, -2); x.moveTo(-2, 2); x.lineTo(2, -2); x.moveTo(6, 10); x.lineTo(10, 6); x.stroke();
    });
  }
  function visibleSet() {
    const vis = new Set();
    for (const u of GC.aliveUnits(G, 'A')) {
      const vr = Math.ceil(GC.effectiveVision(G, u));
      for (const h of GC.hrings(u, vr)) vis.add(h.q + ',' + h.r);
    }
    return vis;
  }
  /* 可见集缓存：单位位置与视野没变就不重算；同时把可见格记入「已探索」（迷雾记忆） */
  let visCache = null, visKey = '', visFor = null;
  function currentVis() {
    let k = '';
    for (const u of GC.aliveUnits(G, 'A')) k += u.id + '@' + u.q + ',' + u.r + '/' + Math.ceil(GC.effectiveVision(G, u)) + ';';
    if (visCache && visFor === G && visKey === k) return visCache;
    visKey = k; visFor = G; visCache = visibleSet();
    for (const h of visCache) G.explored.add(h);
    return visCache;
  }
  const fogL = { cv: null, key: '' };
  /** 迷雾缓存层：可见集、已探索范围或回合阶段变化时才重绘 */
  function fogLayer() {
    currentVis();
    return fetchLayer(fogL, [visKey, G.explored.size, G.turn, G.phase].join('|'), drawFog);
  }
  function drawFog(ctx) {
    fogPatterns(ctx);
    const s = hexSize, vis = currentVis();
    const unknown = [], memory = [];
    for (const c of G.map.cells.values()) {
      const k = c.q + ',' + c.r;
      if (!G.explored.has(k)) unknown.push(c);
      else if (!vis.has(k)) memory.push(c);
    }
    const unkSet = new Set(unknown.map(c => c.q + ',' + c.r));
    const corners = HEX_CORNERS;
    const EDGE = [[0, 1], [5, 0], [4, 5], [3, 4], [2, 3], [1, 2]];   // 六条边与 NB 邻格方向一一对应
    ctx.save();
    if (unknown.length) {
      // 未侦察区：双色调微差 + 交叉网纹 + 虚线格缘；只表现「未侦察」，不透露任何真实地形
      for (const c of unknown) {
        const q = cellPx(c); if (!onScreen(q.x, q.y)) continue;
        ctx.fillStyle = h2(c.q, c.r) > 0.5 ? '#1f2833' : '#242e3b';
        hexPath(ctx, q.x, q.y, s + 0.6); ctx.fill();
      }
      ctx.fillStyle = hatchPat;
      for (const c of unknown) { const q = cellPx(c); if (onScreen(q.x, q.y)) { hexPath(ctx, q.x, q.y, s + 0.6); ctx.fill(); } }
      ctx.strokeStyle = 'rgba(90,104,120,0.28)'; ctx.lineWidth = 1; ctx.setLineDash([2, 3]);
      for (const c of unknown) { const q = cellPx(c); if (onScreen(q.x, q.y)) { hexPath(ctx, q.x, q.y, s - 0.5); ctx.stroke(); } }
      ctx.setLineDash([]);
      // 侦察前沿：未侦察格与已探明格的交界描一条冷色细线，信息边界清晰可辨
      ctx.strokeStyle = 'rgba(112,170,206,0.46)'; ctx.lineWidth = Math.max(1.1, s * 0.085); ctx.lineCap = 'round';
      for (const c of unknown) {
        const q0 = cellPx(c); if (!onScreen(q0.x, q0.y)) continue;
        for (let i = 0; i < 6; i++) {
          const nb = NB[i], nk = (c.q + nb[0]) + ',' + (c.r + nb[1]);
          if (!G.map.cells.has(nk) || unkSet.has(nk)) continue;
          const e = EDGE[i];
          ctx.beginPath();
          ctx.moveTo(q0.x + corners[e[0]][0] * (s - 0.5), q0.y + corners[e[0]][1] * (s - 0.5));
          ctx.lineTo(q0.x + corners[e[1]][0] * (s - 0.5), q0.y + corners[e[1]][1] * (s - 0.5));
          ctx.stroke();
        }
      }
      // 大片未侦察区中央标注「未侦察区域」，避免整片深色被误读为空地
      if (unknown.length >= 24) {
        let ax = 0, ay = 0, n = 0;
        for (const c of unknown) { const q = cellPx(c); if (!onScreen(q.x, q.y)) continue; ax += q.x; ay += q.y; n++; }
        if (n) {
          ax /= n; ay /= n;
          const fs = Math.max(11, Math.round(s * 0.66)), label = '未 侦 察 区 域';
          ctx.font = 'bold ' + fs + 'px sans-serif';
          ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          const tw = ctx.measureText(label).width;
          ctx.fillStyle = 'rgba(10,14,20,0.52)';
          ctx.fillRect(ax - tw / 2 - 10, ay - fs * 0.95, tw + 20, fs * 1.9);
          ctx.fillStyle = 'rgba(142,164,188,0.62)';
          ctx.fillText(label, ax, ay + 1);
        }
      }
    }
    if (memory.length) {
      ctx.fillStyle = 'rgba(9,12,17,0.32)';
      for (const c of memory) { const q = cellPx(c); if (onScreen(q.x, q.y)) { hexPath(ctx, q.x, q.y, s + 0.6); ctx.fill(); } }
      ctx.fillStyle = diagPat;
      for (const c of memory) { const q = cellPx(c); if (onScreen(q.x, q.y)) { hexPath(ctx, q.x, q.y, s + 0.6); ctx.fill(); } }
      // 记忆区与当前可见区的分界：淡蓝细线
      ctx.strokeStyle = 'rgba(140,196,226,0.26)'; ctx.lineWidth = Math.max(1, s * 0.07); ctx.lineCap = 'round';
      for (const c of memory) {
        const q0 = cellPx(c); if (!onScreen(q0.x, q0.y)) continue;
        for (let i = 0; i < 6; i++) {
          const nb = NB[i], nk = (c.q + nb[0]) + ',' + (c.r + nb[1]);
          if (!G.map.cells.has(nk) || !vis.has(nk)) continue;
          const e = EDGE[i];
          ctx.beginPath();
          ctx.moveTo(q0.x + corners[e[0]][0] * (s - 0.5), q0.y + corners[e[0]][1] * (s - 0.5));
          ctx.lineTo(q0.x + corners[e[1]][0] * (s - 0.5), q0.y + corners[e[1]][1] * (s - 0.5));
          ctx.stroke();
        }
      }
    }
    ctx.restore();
  }

  /* -------------------------------------------------------------- 工具条 / 小地图 / 提示 */
  function buildMapTools() {
    const box = el('div', 'maptools');
    const add = (label, title, fn, on) => {
      const b = el('button', on ? 'on' : null, label);
      b.title = title;
      b.addEventListener('click', e => { e.stopPropagation(); fn(b); });
      box.appendChild(b);
      return b;
    };
    add('＋', '放大（滚轮 / +）', () => zoomAt(cam.W / 2, cam.H / 2, 1.2));
    add('－', '缩小（滚轮 / -）', () => zoomAt(cam.W / 2, cam.H / 2, 1 / 1.2));
    add('概览', 'L1 概览档：看全局态势', () => setZoom(0.7));
    add('标准', 'L2 标准档：默认', () => setZoom(1));
    add('细节', 'L3 细节档：看角标与状态', () => setZoom(1.7));
    add('复位', '镜头复位（0）', resetCam);
    box.appendChild(el('span', 'mt-sep'));
    add('网格', '显示 / 隐藏六角格辅助线', b => { showGrid = !showGrid; b.classList.toggle('on', showGrid); draw(); });
    // v1.46（B4）：地形防御 / 掩体上图开关（默认开）
    add('掩体', '地形防御 / 掩体上图：格角 +25% / +20% / +15% 即该格防御加成', b => {
      showCover = !showCover;
      b.classList.toggle('on', showCover);
      draw();
    }, showCover);
    add('跟随', '战斗回放时镜头跟随动作', b => { followFx = !followFx; b.classList.toggle('on', followFx); }, true);
    box.appendChild(el('span', 'mt-sep'));
    // v1.48（C3）：多域统一「体系态势」图层——制空 / 防空 / 天基 / 电子战 / 预警 画在一层里读
    add('体系', '多域统一「体系态势」图层：制空权 + 防空覆盖 + 天基覆盖 + 电子战覆盖区 + 预警窗口 一次读完', b => {
      showSystem = !showSystem;
      b.classList.toggle('on', showSystem);
      draw();
      renderSystemLegend();
    }, showSystem);
    return box;
  }
  /** 体系态势图层图例（图层开启时显示在地图左下；按签名缓存避免逐帧重建 DOM） */
  let sysLegendKey = '';
  function renderSystemLegend() {
    const host = $('.maphud');
    if (!host) return;
    if (!showSystem || !G) {
      const old0 = host.querySelector('.sys-legend');
      if (old0) old0.remove();
      sysLegendKey = '';
      return;
    }
    const sit = GC.systemSituation(G, 'A');
    const key = G.turn + '|' + sit.lines.map(l => l.text + l.detail).join('|');
    const exist = host.querySelector('.sys-legend');
    if (exist && sysLegendKey === key) return;
    if (exist) exist.remove();
    sysLegendKey = key;
    const box = el('div', 'hud-box sys-legend');
    box.appendChild(el('div', 'lg-title', '体系态势图层'));
    const row = (color, name, text) => {
      const r = el('div', 'd-row');
      const k = el('span', 'dk', name);
      k.style.color = color;
      r.appendChild(k);
      r.appendChild(el('span', 'dv', text));
      box.appendChild(r);
    };
    row('#7fd1ff', '制空权', sit.lines[0].text + '（' + sit.lines[0].detail + '）');
    row('#e8a05a', '防空覆盖', sit.adOwn.length ? sit.adOwn.map(a => a.radius + '格').join(' / ') : '无');
    row('#8fc8ff', '天基覆盖', sit.space.length ? sit.space.length + ' 项' : '无');
    row('#c8a0ff', '电子战覆盖区', sit.ewOwn.length ? sit.ewOwn.length + ' 区' : (sit.ewFoe.length ? '仅敌方 ' + sit.ewFoe.length + ' 区' : '无'));
    row('#9fe4ff', '预警窗口', sit.awacs.length ? '预警机在位' : (sit.mda.length ? '天基预警' : '无'));
    host.appendChild(box);
  }
  function minimapGeom(w, h) {
    const spec = G.scenario.spec;
    const wUnits = spec.width + spec.height / 2, hUnits = spec.height * 1.5 + 1;
    const k = Math.min(w / (wUnits * Math.sqrt(3)), h / hUnits);
    return { k: k, ox: (w - wUnits * Math.sqrt(3) * k) / 2 + k * Math.sqrt(3) / 2, oy: (h - hUnits * k) / 2 + k };
  }
  function minimapToHex(mx, my, w, h) {
    const g = minimapGeom(w, h);
    const hx = GC.pixelToHex((mx - g.ox) / g.k, (my - g.oy) / g.k, 1);
    return G.map.cells.has(hx.q + ',' + hx.r) ? hx : null;
  }
  let mmBase = null, mmBaseKey = '', mmBaseFor = null;
  function drawMinimap() {
    const mm = document.querySelector('canvas.minimap');
    if (!mm || !G) return;
    const ctx = mm.getContext('2d'), w = mm.width, h = mm.height;
    const g = minimapGeom(w, h);
    // 底图（地形着色 + 未侦察暗格）缓存：只在已探索范围变化时重画
    const key = [G.scenario.id, w, h, G.explored.size].join('|');
    if (!mmBase || mmBaseKey !== key || mmBaseFor !== G) {
      if (!mmBase) mmBase = document.createElement('canvas');
      mmBase.width = w; mmBase.height = h;
      const b = mmBase.getContext('2d');
      b.clearRect(0, 0, w, h);
      for (const c of G.map.cells.values()) {
        const p = GC.hexToPixel(c, 1);
        const x = g.ox + p.x * g.k, y = g.oy + p.y * g.k;
        b.fillStyle = G.explored.has(c.q + ',' + c.r) ? (TERRAIN_BASE[c.terrain] || ['#666666'])[0] : '#222b36';
        b.fillRect(x - g.k * 0.95, y - g.k * 0.95, g.k * 1.9, g.k * 1.9);
      }
      mmBaseKey = key; mmBaseFor = G;
    }
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(mmBase, 0, 0);
    const dot = (u, col) => {
      const p = GC.hexToPixel(u, 1);
      ctx.fillStyle = col;
      ctx.beginPath(); ctx.arc(g.ox + p.x * g.k, g.oy + p.y * g.k, Math.max(1.6, g.k * 0.9), 0, 6.2832); ctx.fill();
    };
    for (const e of GC.aliveUnits(G, 'B')) if (GC.intelOf(G, 'A', e.id) > 0) dot(GC.intelTargetPos(G, 'A', e), GC.FACTIONS[G.aiFaction].color);
    for (const u of GC.aliveUnits(G, 'A')) dot(u, GC.FACTIONS[G.playerFaction].color);
    // 当前视口框
    const vx0 = (0 - originX) / hexSize, vy0 = (0 - originY) / hexSize;
    const vx1 = (cam.W - originX) / hexSize, vy1 = (cam.H - originY) / hexSize;
    ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 1;
    ctx.strokeRect(g.ox + vx0 * g.k, g.oy + vy0 * g.k, (vx1 - vx0) * g.k, (vy1 - vy0) * g.k);
  }
  let sbHexSize = -1;
  function updateScaleBar() {
    const sb = document.querySelector('.scalebar');
    if (!sb || sbHexSize === hexSize) return;          // 只在格径变化时重建
    sbHexSize = hexSize;
    const w = hexSize * Math.sqrt(3);                  // 1 hex = 500 m（《04》§3.1）
    const n = hexSize >= 30 ? 1 : 2;
    sb.innerHTML = '';
    const bar = el('span', 'sb-bar');
    bar.style.width = Math.round(w * n) + 'px';
    sb.appendChild(bar);
    sb.appendChild(el('span', null, (n * 500) + ' m · 1 格 = 500 m'));
  }
  let tipKey = '';
  function tipHtml(h) {
    const c = G.map.cells.get(h.q + ',' + h.r);
    if (!c) return '';
    const t = GC.TERRAIN[c.terrain];
    let s = '<div class="tt-h">' + t.name + ' <span class="tt-k">(' + h.q + ',' + h.r + ')</span></div>';
    s += '<div><span class="tt-k">机动</span> ' + t.mp + ' MP　<span class="tt-k">掩护</span> ×' + t.cover.toFixed(2) +
      (t.defBonus ? '　<span class="tt-k">防御</span> +' + Math.round(t.defBonus * 100) + '%' : '') + '</div>';
    if (t.blocksLOS) s += '<div class="tt-k">遮蔽视线</div>';
    if (c.road) s += '<div class="tt-k">工兵已开路</div>';
    const u = GC.unitAt(G, h.q, h.r);
    if (u) {
      if (u.side === 'A') {
        s += '<div class="tt-u">' + u.name + '</div>';
        if (u.form !== 'C') s += '<div>强度 ' + u.tier + '/4　士气 ' + Math.round(u.morale) + '　弹药 ' + Math.round(u.ammo) + '</div>';
      } else {
        const lv = GC.intelOf(G, 'A', u.id);
        if (lv >= 3) s += '<div class="tt-e">' + u.name + '</div><div>强度 ' + u.tier + '/4　士气 ' + Math.round(u.morale) + '</div>';
        else if (lv >= 1) s += '<div class="tt-e">敌方接触（情报 ' + lv + '）</div>';
      }
    }
    return s;
  }
  function refreshTip() {
    const tip = document.querySelector('.maptip');
    if (!tip) return;
    if (!G || !hover) { tip.style.display = 'none'; tipKey = ''; return; }
    const html = tipHtml(hover);
    if (html !== tipKey) { tip.innerHTML = html; tipKey = html; }
    tip.style.display = html ? 'block' : 'none';
  }
  function moveTip(e) {
    const tip = document.querySelector('.maptip');
    if (!tip || tip.style.display !== 'block') return;
    const wrap = tip.parentElement.getBoundingClientRect();
    let x = e.clientX - wrap.left + 16, y = e.clientY - wrap.top + 16;
    const tw = tip.offsetWidth, th = tip.offsetHeight;
    if (x + tw > wrap.width - 8) x = e.clientX - wrap.left - tw - 12;
    if (y + th > wrap.height - 8) y = e.clientY - wrap.top - th - 12;
    tip.style.left = Math.max(6, x) + 'px';
    tip.style.top = Math.max(6, y) + 'px';
  }
  function hideTip() { const tip = document.querySelector('.maptip'); if (tip) { tip.style.display = 'none'; tipKey = ''; } }

  function screenToHex(e) {
    const cv = document.querySelector('canvas.map');
    const rect = cv.getBoundingClientRect();
    const x = e.clientX - rect.left - originX;
    const y = e.clientY - rect.top - originY;
    const h = GC.pixelToHex(x, y, hexSize);
    if (!G.map.cells.has(h.q + ',' + h.r)) return null;
    return h;
  }
  function hexPath(ctx, cx, cy, s) {
    ctx.beginPath();
    ctx.moveTo(cx + s * HEX_COS[0], cy + s * HEX_SIN[0]);
    for (let i = 1; i < 6; i++) ctx.lineTo(cx + s * HEX_COS[i], cy + s * HEX_SIN[i]);
    ctx.closePath();
  }

  /** 补给线（v1.45）：己方补给线常显（绿=通畅，红虚线=被切断），敌方补给线仅在基地被侦察到时显示 */
  let supplyLineCache = { key: '', A: [], B: [] };
  function drawSupplyLines(ctx) {
    const key = G.turn + '|' + (G.roundsPlayed || 0) + '|' + G.phase + '|' +
      G.units.map(u => u.id + ':' + u.q + ',' + u.r + ':' + (u.alive ? 1 : 0)).join(',') + '|' +
      (G.interdictions || []).map(z => z.side + z.q + ',' + z.r).join(';') + '|' +
      (G.scenario.vps || []).map(v => v.owner).join('');
    if (supplyLineCache.key !== key) {
      let A = [], B = [];
      try { A = GC.supplyLines(G, 'A'); } catch (e) { A = []; }
      try { B = GC.supplyLines(G, 'B'); } catch (e) { B = []; }
      supplyLineCache = { key: key, A: A, B: B };
    }
    const drawSide = (lines, own) => {
      for (const ln of lines) {
        if (!ln || !ln.basePos || !ln.path || !ln.path.length) continue;
        if (!own && GC.intelOf(G, 'A', ln.baseId) < 1) continue;
        const pts = [ln.basePos].concat(ln.path);
        ctx.save();
        ctx.beginPath();
        pts.forEach((h, i) => {
          const p = GC.hexToPixel(h, hexSize);
          const x = originX + p.x, y = originY + p.y;
          if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        });
        if (ln.cut) {
          ctx.strokeStyle = own ? 'rgba(255,96,86,0.9)' : 'rgba(255,150,130,0.65)';
          ctx.lineWidth = 2.0; ctx.setLineDash([6, 4]);
        } else {
          ctx.strokeStyle = own ? 'rgba(108,232,170,0.58)' : 'rgba(255,178,140,0.42)';
          ctx.lineWidth = 1.5;
        }
        ctx.stroke();
        ctx.setLineDash([]);
        // 断供端点标记
        if (ln.cut) {
          const p = GC.hexToPixel({ q: ln.q, r: ln.r }, hexSize);
          ctx.fillStyle = own ? 'rgba(255,86,76,0.95)' : 'rgba(255,140,120,0.8)';
          ctx.beginPath(); ctx.arc(originX + p.x, originY + p.y, Math.max(2.5, hexSize * 0.16), 0, 6.2832); ctx.fill();
        }
        ctx.restore();
      }
    };
    drawSide(supplyLineCache.A, true);
    drawSide(supplyLineCache.B, false);
  }

  /* 地形掩体晕染（v1.46 · B4；v1.47 弱化，不画数字）：
   *   只画「已探明」格子：一层很淡的同色系晕染表示「这格有防御加成」，
   *   ≥20% 的强掩体再加格内三点（点数越多越好守）。不做斜纹（地形自带斜纹会混淆），
   *   不写数字，强度始终低于单位/控制点。
   *   分档：≥20% 晕染+三点；15% 只晕染；10% 仅最近视角一个小点；5% 起伏地不上图。
   *   与 hover tooltip、右栏决策卡同口径（都取 TERRAIN[id].defBonus）。 */
  let showCover = true;
  let coverInfo = { on: true, marked: 0 };
  const COVER_TINT = { T06: '198,208,222', T08: '210,186,140', T05: '190,180,204', T04: '152,188,148' };
  function drawCoverBadges(ctx) {
    coverInfo = { on: showCover, marked: 0 };
    if (!showCover || !G) return;
    const s = hexSize;
    if (s < 6) return;
    const nearest = s >= 16;
    ctx.save();
    for (const c of G.map.cells.values()) {
      const t = GC.TERRAIN[c.terrain];
      if (!t || !(t.defBonus > 0)) continue;
      if (!G.explored.has(c.q + ',' + c.r)) continue;
      const p = cellPx(c);
      if (!onScreen(p.x, p.y)) continue;
      const b = t.defBonus;
      const tint = COVER_TINT[t.id];
      if (!tint) continue;                       // 5% 起伏地不上图：本来也看不出来，画了只是噪点
      if (b < 0.15 && !nearest) continue;        // 10% 林地只在最近视角提示
      if (b >= 0.15) {
        // 只用一层很淡的晕染表态「这格好守」，强弱再靠格内点数区分；不做斜纹（地形自带斜纹会混淆）
        const a = b >= 0.20 ? 0.105 : 0.075;
        hexPath(ctx, p.x, p.y, s * 0.96);
        ctx.fillStyle = 'rgba(' + tint + ',' + a.toFixed(3) + ')';
        ctx.fill();
        if (b >= 0.20) {                         // 强掩体：格内三点（点数越多越好守），远小于单位图标
          const r = Math.max(1.1, s * 0.05), gap = r * 2.7, cy2 = p.y + s * 0.42;
          ctx.fillStyle = 'rgba(16,22,30,0.55)';
          for (let k = -1; k <= 1; k++) { ctx.beginPath(); ctx.arc(p.x + k * gap, cy2, r + 0.6, 0, 6.2832); ctx.fill(); }
          ctx.fillStyle = 'rgba(' + tint + ',0.95)';
          for (let k = -1; k <= 1; k++) { ctx.beginPath(); ctx.arc(p.x + k * gap, cy2, r, 0, 6.2832); ctx.fill(); }
        }
        coverInfo.marked++;
      } else {                                   // 10% 林地：一个小点，不写字
        ctx.fillStyle = 'rgba(' + tint + ',0.55)';
        ctx.beginPath();
        ctx.arc(p.x, p.y + s * 0.42, Math.max(1, s * 0.045), 0, 6.2832);
        ctx.fill();
        coverInfo.marked++;
      }
    }
    ctx.restore();
  }

  function draw() {
    if (!G) return;
    const cv = document.querySelector('canvas.map');
    if (!cv) return;
    computeLayout();
    const ctx = cv.getContext('2d');
    const dpr = window.devicePixelRatio || 1;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const now = performance.now();
    const W = cam.W, H = cam.H;
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#0d1117';
    ctx.fillRect(0, 0, W, H);

    const spec = G.scenario.spec;

    // 屏幕震动：爆炸冲击时整幅画面短促位移
    const sh = shakeOffset(now);
    ctx.save();
    ctx.translate(sh.x, sh.y);

    // 地形底图（缓存层）+ 迷雾三态（未知 / 已探索记忆 / 当前可见）
    blitLayer(ctx, terrainLayer());
    blitLayer(ctx, fogLayer());

    // 空战痕迹（画在地形之上、单位之下）
    drawAirCombatMarks(ctx);
    // 焦痕：本回合爆炸留下的弹坑
    drawScorch(ctx, now);

    // 敌方集结区（只暴露区域，不暴露具体位置）
    const dz = G.deployZone && G.deployZone.B;
    if (dz && G.phase === 'command') {
      ctx.save();
      ctx.strokeStyle = 'rgba(242,176,102,0.72)';
      ctx.lineWidth = 2.2;
      for (let r = dz.minR; r <= dz.maxR; r++) {
        for (let q = dz.minQ; q <= dz.maxQ; q++) {
          const p = GC.hexToPixel({ q, r }, hexSize);
          const cx = originX + p.x, cy = originY + p.y;
          ctx.beginPath();
          ctx.moveTo(cx - hexSize * 0.75, cy + hexSize * 0.65);
          ctx.lineTo(cx + hexSize * 0.75, cy - hexSize * 0.65);
          ctx.stroke();
        }
      }
      const mid = GC.hexToPixel({ q: Math.round((dz.minQ + dz.maxQ) / 2), r: Math.round((dz.minR + dz.maxR) / 2) }, hexSize);
      const cw = cv.width / (window.devicePixelRatio || 1), ch = cv.height / (window.devicePixelRatio || 1);
      const mx = clamp(originX + mid.x, 60, cw - 60);
      const my = clamp(originY + mid.y, 24, ch - 24);
      const label = '敌集结区';
      ctx.font = 'bold ' + Math.round(hexSize * 0.58) + 'px sans-serif';
      const w = ctx.measureText(label).width + 18;
      ctx.fillStyle = 'rgba(18,12,7,0.96)';
      ctx.strokeStyle = 'rgba(255,190,110,0.95)'; ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.rect(mx - w / 2, my - hexSize * 0.5, w, hexSize);
      ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#ffd7ab';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(label, mx, my + 0.5);
      ctx.restore();
    }

    // 战场遮断区（己方常显；敌方仅在其中心格已探明时显示）
    for (const z of (G.interdictions || [])) {
      const known = z.side === 'A' || G.explored.has(z.q + ',' + z.r);
      if (!known) continue;
      const own = z.side === 'A';
      drawCoverage(ctx, { q: z.q, r: z.r }, GC.K.INTERDICTION_RADIUS,
        own ? 'rgba(255,142,88,0.16)' : 'rgba(226,90,70,0.12)',
        own ? 'rgba(255,175,115,0.85)' : 'rgba(236,120,100,0.5)', 'diag');
      const p = GC.hexToPixel({ q: z.q, r: z.r }, hexSize);
      ctx.save();
      ctx.font = 'bold ' + Math.round(hexSize * 0.52) + 'px sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = own ? '#ffc79a' : '#f0a89a';
      ctx.fillText('遮断', originX + p.x, originY + p.y - hexSize * 0.52);
      ctx.restore();
    }

    // 烟幕（v1.48 · A6/J）：遮挡视线并遮蔽区内目标；双方均可见（对空遮蔽同样可见）
    for (const s of (G.smokes || [])) {
      if (!(s.turnsLeft > 0)) continue;
      drawCoverage(ctx, { q: s.q, r: s.r }, s.radius || 0,
        'rgba(190,196,206,0.30)', 'rgba(226,232,240,0.65)', 'dots');
      const p = GC.hexToPixel({ q: s.q, r: s.r }, hexSize);
      ctx.save();
      ctx.font = 'bold ' + Math.round(hexSize * 0.46) + 'px sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = '#e8eef6';
      ctx.fillText('烟幕 ' + s.turnsLeft, originX + p.x, originY + p.y - hexSize * 0.58);
      ctx.restore();
    }

    // v1.48（C3）：多域统一「体系态势」图层——开启后用一层替代以下各域独立图层
    drawSystemLayer(ctx);

    // 预警机探测覆盖（v1.29，《04》§16.18）：己方常显（青蓝虚线）
    for (const s of (showSystem ? [] : GC.awacsSources(G, 'A'))) {
      drawCoverage(ctx, s, s.radius, 'rgba(120,220,255,0.07)', 'rgba(140,225,255,0.45)', 'dots', true);
      const p = GC.hexToPixel({ q: s.q, r: s.r }, hexSize);
      ctx.save();
      ctx.font = 'bold ' + Math.round(hexSize * 0.44) + 'px sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = '#9fe4ff';
      ctx.fillText('预警 ' + s.radius, originX + p.x, originY + p.y - hexSize * 0.6);
      ctx.restore();
    }

    // 电子战覆盖区（《04》§16.17，v1.27）
    //   己方覆盖常显；敌方覆盖仅在其载体已被我方侦察到时显示（战争迷雾）
    for (const z of (showSystem ? [] : GC.ewZones(G))) {
      let known = z.side === 'A';
      if (!known && z.kind === 'unit') known = GC.intelOf(G, 'A', z.sourceId) >= 1;
      if (!known && z.kind === 'air') known = GC.intelOf(G, 'A', z.sourceId) >= 1;
      if (!known) continue;
      const own = z.side === 'A';
      drawCoverage(ctx, { q: z.q, r: z.r }, z.radius,
        own ? 'rgba(190,140,255,0.10)' : 'rgba(226,90,200,0.09)',
        own ? 'rgba(200,160,255,0.6)' : 'rgba(226,120,205,0.45)', 'cross');
      const p = GC.hexToPixel({ q: z.q, r: z.r }, hexSize);
      ctx.save();
      ctx.font = 'bold ' + Math.round(hexSize * 0.46) + 'px sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = own ? '#d9c2ff' : '#e7a6dc';
      ctx.fillText('EW' + z.power, originX + p.x, originY + p.y - hexSize * 0.55);
      ctx.restore();
    }

    // 区域防御半径（己方单位）
    for (const u of GC.aliveUnits(G, 'A')) {
      if (!u.defendRadius) continue;
      drawCoverage(ctx, u, u.defendRadius, 'rgba(120,200,255,0.09)', 'rgba(150,215,255,0.42)', 'dots');
    }

    // 补给线（v1.45）：地图上可见、可被切断
    drawSupplyLines(ctx);
    // 地形防御 / 掩体角标（v1.46 · B4）：一眼看出哪里好守
    drawCoverBadges(ctx);

    // 控制点（菱形 + 编号，避免与单位圆点混淆）
    for (const vp of G.scenario.vps) {
      const p = GC.hexToPixel(vp, hexSize);
      const cx = originX + p.x, cy = originY + p.y;
      const owned = vp.owner;
      const col = owned === 'A' ? GC.FACTIONS[G.playerFaction].color : owned === 'B' ? GC.FACTIONS[G.aiFaction].color : '#dfe6ef';
      ctx.save();
      ctx.beginPath();
      const vr = hexSize * 0.62;
      ctx.moveTo(cx, cy - vr); ctx.lineTo(cx + vr, cy);
      ctx.lineTo(cx, cy + vr); ctx.lineTo(cx - vr, cy);
      ctx.closePath();
      ctx.fillStyle = owned ? col : 'rgba(58,72,92,0.95)';
      ctx.fill();
      // 未占领控制点用金色描边：从地形与单位圆点中一眼可辨
      ctx.strokeStyle = owned ? '#f4f8ff' : '#e8c46a';
      ctx.lineWidth = 2.8;
      ctx.shadowColor = owned ? 'rgba(255,255,255,0.55)' : 'rgba(232,196,106,0.75)';
      ctx.shadowBlur = 8;
      ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.fillStyle = owned ? '#0d1117' : '#f4e3b4';
      ctx.font = 'bold ' + Math.round(hexSize * 0.66) + 'px sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(vp.id.replace('VP', ''), cx, cy + 0.5);
      ctx.restore();
    }

    // 天基能力卡覆盖圈（己方蓝 / 已探测敌方红）
    // v1.34：全域覆盖（中美）不再画半径 10 的小圈，改为全图边界虚线，表示全图均在覆盖内
    let ownGlobal = false, foeGlobal = false;
    for (const c of (showSystem ? [] : GC.spaceCardsOf(G, 'A'))) {
      if (c.state === 'jammed') continue;
      if (c.global) { ownGlobal = true; continue; }
      drawCoverage(ctx, c.anchor, c.coverageRadius, 'rgba(120,200,255,0.10)', 'rgba(140,210,255,0.30)', 'dots', true);
    }
    if ((G.spaceProgramIntel.A || 0) >= GC.K.SPACE.programIntelForDetection) {
      for (const c of GC.spaceCardsOf(G, 'B')) {
        if (c.state === 'jammed') continue;
        if (c.global) { foeGlobal = true; continue; }
        drawCoverage(ctx, c.anchor, c.coverageRadius, 'rgba(226,90,70,0.10)', 'rgba(236,120,100,0.32)', 'cross', true);
      }
    }
    if (ownGlobal || foeGlobal) {
      const allCells = Array.from(G.map.cells.values());
      if (ownGlobal) drawHexOutline(ctx, allCells, 'rgba(140,210,255,0.55)', [5, 5], 1.6);
      if (foeGlobal) drawHexOutline(ctx, allCells, 'rgba(236,120,100,0.50)', [3, 5], 1.4);
    }

    // 敌方防空覆盖（仅显示已被侦察到的，遵守三态显示契约）
    for (const aa of (showSystem ? [] : GC.aliveUnits(G, 'B'))) {
      if (!aa.proto.aa || GC.intelOf(G, 'A', aa.id) < 1) continue;
      ctx.save();
      ctx.globalAlpha = 0.32;
      ctx.fillStyle = coverPattern(ctx, 'rgba(226,110,90,0.55)', 'cross');
      for (const h of GC.hrings(aa, aa.adCoverage)) {
        if (!G.map.cells.has(h.q + ',' + h.r)) continue;
        const p = GC.hexToPixel(h, hexSize);
        hexPath(ctx, originX + p.x, originY + p.y, hexSize - 1.5);
        ctx.fill();
      }
      ctx.restore();
    }

    // 空中基地的编队覆盖范围 + 空袭目标区
    const selUnit = selId ? GC.unitById(G, selId) : null;
    if (selUnit && selUnit.role === 'airbase') {
      const fs = GC.formationsOf(G, selUnit.side, selUnit.id).filter(f => f.state === 'ready');
      const rad = fs.length ? fs[0].radius : 10;
      const ring = GC.hrings(selUnit, rad);
      ctx.save();
      for (const h of ring) {
        if (!G.map.cells.has(h.q + ',' + h.r)) continue;
        const p = GC.hexToPixel(h, hexSize);
        hexPath(ctx, originX + p.x, originY + p.y, hexSize - 2);
        ctx.fillStyle = 'rgba(90,168,224,0.20)'; ctx.fill();
        ctx.strokeStyle = 'rgba(130,200,245,0.45)'; ctx.lineWidth = 0.8; ctx.stroke();
      }
      ctx.restore();
      drawHexOutline(ctx, ring, 'rgba(140,210,255,0.9)', [8, 6], 2);
    }
    if (pending && pending.kind === 'air_fire' && pending.targetHex) {
      const area = GC.hrings(pending.targetHex, GC.K.AIR.airBlast);
      for (const h of area) {
        if (!G.map.cells.has(h.q + ',' + h.r)) continue;
        const p = GC.hexToPixel(h, hexSize);
        hexPath(ctx, originX + p.x, originY + p.y, hexSize - 1.2);
        ctx.fillStyle = 'rgba(232,78,54,0.42)'; ctx.fill();
        ctx.strokeStyle = 'rgba(255,140,100,0.95)'; ctx.lineWidth = 1.6; ctx.stroke();
      }
      drawHexOutline(ctx, area, 'rgba(255,150,110,0.95)', null, 2);
      if (pending.detour && pending.detour.length) {
        const base = GC.unitById(G, selId);
        ctx.beginPath();
        let prev = base;
        for (const step of pending.detour) {
          const a = GC.hexToPixel(prev, hexSize), b = GC.hexToPixel(step, hexSize);
          ctx.moveTo(originX + a.x, originY + a.y);
          ctx.lineTo(originX + b.x, originY + b.y);
          prev = step;
        }
        ctx.strokeStyle = '#7fd1ff'; ctx.lineWidth = 2; ctx.setLineDash([6, 4]); ctx.stroke(); ctx.setLineDash([]);
      }
    }

    if (pending && pending.kind === 'rocket_support' && pending.targetHex) {
      const rchain = GC.rocketChainState(G, 'A', pending.targetHex);
      const rrad = GC.rocketRadius(rchain);
      const rconf = rchain === 'confirmed';
      const rarea = GC.hrings(pending.targetHex, rrad);
      for (const h of rarea) {
        if (!G.map.cells.has(h.q + ',' + h.r)) continue;
        const p = GC.hexToPixel(h, hexSize);
        hexPath(ctx, originX + p.x, originY + p.y, hexSize - 1.2);
        ctx.fillStyle = rconf ? 'rgba(232,78,54,0.38)' : 'rgba(255,176,40,0.30)';
        ctx.fill();
        ctx.strokeStyle = rconf ? 'rgba(255,120,86,0.95)' : 'rgba(255,214,96,0.95)';
        ctx.lineWidth = 1.8; ctx.stroke();
      }
      // 目标中心十字准星
      const rtp = GC.hexToPixel(pending.targetHex, hexSize);
      ctx.save();
      ctx.strokeStyle = rconf ? '#ff8a66' : '#ffd166';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(originX + rtp.x - hexSize * 0.45, originY + rtp.y);
      ctx.lineTo(originX + rtp.x + hexSize * 0.45, originY + rtp.y);
      ctx.moveTo(originX + rtp.x, originY + rtp.y - hexSize * 0.45);
      ctx.lineTo(originX + rtp.x, originY + rtp.y + hexSize * 0.45);
      ctx.stroke();
      ctx.restore();
    }

    // 选中单位的射程/视野（v1.44：视野圈 + 直瞄/曲射射程圈 + 移动可达预览）
    const sel2 = selUnit;
    if (sel2) {
      const overlay = { unitId: sel2.id, vision: 0, direct: 0, indirect: 0, reachable: 0, mode: '' };
      const vr = Math.ceil(GC.effectiveVision(G, sel2));
      overlay.vision = vr;
      for (const h of GC.hrings(sel2, vr)) {
        if (!G.map.cells.has(h.q + ',' + h.r)) continue;
        const p = GC.hexToPixel(h, hexSize);
        hexPath(ctx, originX + p.x, originY + p.y, hexSize - 1.2);
        ctx.strokeStyle = 'rgba(110,180,255,0.32)'; ctx.lineWidth = 1.2; ctx.stroke();
      }
      if (sel2.form !== 'C') {
        const fillReach = (h, alpha) => {
          if (!G.map.cells.has(h.q + ',' + h.r)) return false;
          const p = GC.hexToPixel(h, hexSize);
          hexPath(ctx, originX + p.x, originY + p.y, hexSize - 2.2);
          ctx.fillStyle = 'rgba(120,220,170,' + alpha + ')'; ctx.fill();
          return true;
        };
        // 移动可达预览（低对比填充，位于单位图标之下）
        if (sel2.role !== 'airbase' && sel2.mob > 0) {
          if (GC.isAirAssaultUnit(sel2)) {
            if (sel2.proto.jump) {
              overlay.mode = 'jump';
              const jr = GC.hrings(sel2, sel2.proto.jump);
              let n = 0;
              for (const h of jr) { if (h.q === sel2.q && h.r === sel2.r) continue; if (fillReach(h, 0.10)) n++; }
              overlay.reachable = n;
              drawHexOutline(ctx, jr, 'rgba(120,220,190,0.55)', [5, 4], 1.4);
            } else if (sel2.proto.airdrop) {
              overlay.mode = 'airdrop';
              let n = 0;
              for (const k of G.explored) {
                const parts = k.split(',');
                const h = { q: +parts[0], r: +parts[1] };
                if (h.q === sel2.q && h.r === sel2.r) continue;
                if (fillReach(h, 0.06)) n++;
              }
              overlay.reachable = n;
            }
          } else {
            const forced = !!(pending && pending.kind === 'move' && pending.forced);
            const budget = forced ? sel2.mob : GC.ewMoveBudget(G, sel2);
            const flat = GC.moveIsFlat(sel2, forced);
            const rkey = [G.turn, G.roundsPlayed, sel2.id, sel2.q, sel2.r, budget, flat ? 1 : 0].join('|');
            if (reachCache.key !== rkey) reachCache = { key: rkey, cells: GC.reachableHexes(G, sel2, budget, flat) };
            const reach = reachCache.cells;
            overlay.mode = forced ? 'forced' : 'ground';
            overlay.budget = budget;
            for (const h of reach) fillReach(h, 0.09);
            overlay.reachable = reach.length;
            if (reach.length) drawHexOutline(ctx, [{ q: sel2.q, r: sel2.r }].concat(reach), 'rgba(130,225,175,0.55)', [5, 4], 1.4);
          }
        }
        // 射程圈：直瞄（橙虚线）/ 曲射（紫虚线）
        if (sel2.proto.direct > 0) {
          const dr = GC.directRange(G, sel2);
          overlay.direct = dr;
          drawHexOutline(ctx, GC.hrings(sel2, dr), 'rgba(255,180,90,0.62)', [6, 5], 1.6);
        }
        if (sel2.proto.indirect > 0) {
          const ir = GC.indirectRange(G, sel2);
          overlay.indirect = ir;
          drawHexOutline(ctx, GC.hrings(sel2, ir), 'rgba(190,150,255,0.58)', [3, 5], 1.6);
        }
        // v1.48 射界 / 目标弧 / 朝向：橙色扇区 = 射界（后方 60° 盲区），青色虚线扇区 = 目标弧（自动交战）
        if (sel2.form !== 'C') {
          const pp = GC.hexToPixel(sel2, hexSize);
          const ux = originX + pp.x, uy = originY + pp.y;
          const fa = -GC.facingOf(sel2) * Math.PI / 3;
          const halfFire = GC.firingArcHalf('direct', sel2, null) * Math.PI / 3;
          const halfArc = GC.arcHalfOf(sel2.arc) * Math.PI / 3;
          if (halfFire < Math.PI - 0.01) {
            ctx.beginPath(); ctx.moveTo(ux, uy);
            ctx.arc(ux, uy, hexSize * 2.25, fa - halfFire, fa + halfFire);
            ctx.closePath();
            ctx.fillStyle = 'rgba(255,170,90,0.10)'; ctx.fill();
            ctx.strokeStyle = 'rgba(255,185,110,0.55)'; ctx.lineWidth = 1; ctx.stroke();
          }
          ctx.beginPath(); ctx.moveTo(ux, uy);
          ctx.arc(ux, uy, hexSize * 1.5, fa - halfArc, fa + halfArc);
          ctx.closePath();
          ctx.fillStyle = 'rgba(120,220,255,0.10)'; ctx.fill();
          ctx.strokeStyle = 'rgba(140,225,255,0.62)'; ctx.lineWidth = 1;
          ctx.setLineDash([3, 3]); ctx.stroke(); ctx.setLineDash([]);
        }
      }
      lastOverlayInfo = overlay;
      // 火力节点：可打击范围 + 目标区作用半径
      if (sel2.form === 'C') {
        for (const h of GC.hrings(sel2, sel2.nodeRange)) {
          if (!G.map.cells.has(h.q + ',' + h.r)) continue;
          const p = GC.hexToPixel(h, hexSize);
          hexPath(ctx, originX + p.x, originY + p.y, hexSize - 1.5);
          ctx.fillStyle = 'rgba(224,150,60,0.20)'; ctx.fill();
          ctx.strokeStyle = 'rgba(240,180,90,0.55)'; ctx.lineWidth = 1; ctx.stroke();
        }
        // 射程边界（虚线六边形轮廓）
        drawHexOutline(ctx, GC.hrings(sel2, sel2.nodeRange), 'rgba(255,196,96,0.85)', [7, 5], 2);
        if (pending && pending.kind === 'node_fire' && pending.targetHex) {
          const chain = GC.nodeChainState(G, sel2.side, pending.targetHex);
          const radius = GC.nodeBlastRadius(sel2, chain);
          const confirmed = chain === 'confirmed';
          for (const h of GC.hrings(pending.targetHex, radius)) {
            if (!G.map.cells.has(h.q + ',' + h.r)) continue;
            const p = GC.hexToPixel(h, hexSize);
            hexPath(ctx, originX + p.x, originY + p.y, hexSize - 1.2);
            ctx.fillStyle = confirmed ? 'rgba(232,78,54,0.38)' : 'rgba(255,176,40,0.34)';
            ctx.fill();
            ctx.strokeStyle = confirmed ? 'rgba(255,120,86,0.95)' : 'rgba(255,214,96,0.95)';
            ctx.lineWidth = 1.8; ctx.stroke();
          }
          // 目标中心十字准星
          const tp = GC.hexToPixel(pending.targetHex, hexSize);
          ctx.save();
          ctx.strokeStyle = confirmed ? '#ff8a66' : '#ffd166';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(originX + tp.x - hexSize * 0.45, originY + tp.y);
          ctx.lineTo(originX + tp.x + hexSize * 0.45, originY + tp.y);
          ctx.moveTo(originX + tp.x, originY + tp.y - hexSize * 0.45);
          ctx.lineTo(originX + tp.x, originY + tp.y + hexSize * 0.45);
          ctx.stroke();
          ctx.restore();
        }
      }
    }

    // 路径预览
    if (pending && pending.path) {
      ctx.beginPath();
      let first = true;
      const from = GC.unitById(G, selId);
      let prev = from;
      for (const step of pending.path) {
        const a = GC.hexToPixel(prev, hexSize), b = GC.hexToPixel(step, hexSize);
        if (first) { ctx.moveTo(originX + a.x, originY + a.y); first = false; }
        ctx.lineTo(originX + b.x, originY + b.y);
        prev = step;
      }
      ctx.strokeStyle = '#e0c060'; ctx.lineWidth = 2.5; ctx.setLineDash([6, 4]); ctx.stroke(); ctx.setLineDash([]);
      for (const step of pending.path) {
        const p = GC.hexToPixel(step, hexSize);
        hexPath(ctx, originX + p.x, originY + p.y, hexSize - 2);
        ctx.fillStyle = 'rgba(224,192,96,0.22)'; ctx.fill();
      }
    }

    // 敌方（情报 ≥1）
    for (const e of GC.aliveUnits(G, 'B')) {
      const lv = GC.intelOf(G, 'A', e.id);
      if (lv <= 0) continue;
      const pos = GC.intelTargetPos(G, 'A', e);
      if (lv < 3 && !GC.intelPos(G, 'A', e.id) && !(e.form === 'C' && e.nodeExposure === 'located')) continue;
      const an = fxAnimPos(e.id, now);          // 回放中的机动：图标沿路径滑动
      if (an) drawUnit(ctx, an.hex, e, GC.FACTIONS[G.aiFaction], lv, 'enemy', an.px);
      else drawUnit(ctx, pos, e, GC.FACTIONS[G.aiFaction], lv, 'enemy');
    }
    // 己方
    for (const u of GC.aliveUnits(G, 'A')) {
      const an = fxAnimPos(u.id, now);
      if (an) drawUnit(ctx, an.hex, u, GC.FACTIONS[G.playerFaction], 3, 'ally', an.px);
      else drawUnit(ctx, u, u, GC.FACTIONS[G.playerFaction], 3, 'ally');
    }
    // 战损痕迹：最近两回合的战损在地图上留标记（我方损失红 / 敌方战果绿，v1.25）
    const casTurn = (G.roundsPlayed || 0) - 1;
    casualtyLog.forEach((c, i) => {
      if (c.turn < casTurn) return;
      if (c.q === undefined || c.r === undefined) return;
      const p = GC.hexToPixel({ q: c.q, r: c.r }, hexSize);
      const cx = originX + p.x, cy = originY + p.y;
      ctx.save();
      ctx.globalAlpha = i === 0 ? 0.95 : 0.6;
      ctx.beginPath();
      ctx.arc(cx, cy, hexSize * 0.3, 0, Math.PI * 2);
      ctx.fillStyle = c.kind === 'loss' ? 'rgba(224,106,85,0.92)' : 'rgba(99,196,147,0.92)';
      ctx.fill();
      ctx.strokeStyle = '#0b0f15'; ctx.lineWidth = 1.2; ctx.stroke();
      ctx.fillStyle = '#0b0f15';
      ctx.font = 'bold ' + Math.round(hexSize * 0.42) + 'px sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('×', cx, cy + hexSize * 0.02);
      ctx.restore();
    });

    // 集群标记：在成员实时所在格显示「集」徽标（不再读取过期缓存；分散时各成员格均显示）
    for (const c of (G.clusters || [])) {
      if (c.side !== 'A') continue;
      const st = GC.clusterStats(G, c);
      if (!st.size) continue;
      const seenHex = new Set();
      for (const m of st.members) {
        const hk = m.q + ',' + m.r;
        if (seenHex.has(hk)) continue;
        seenHex.add(hk);
        const p = GC.hexToPixel({ q: m.q, r: m.r }, hexSize);
        const cx = originX + p.x, cy = originY + p.y;
        ctx.save();
        ctx.beginPath();
        ctx.arc(cx + hexSize * 0.52, cy - hexSize * 0.46, hexSize * 0.34, 0, Math.PI * 2);
        ctx.fillStyle = '#e0b44f'; ctx.fill();
        ctx.strokeStyle = '#241c08'; ctx.lineWidth = 1.4; ctx.stroke();
        ctx.fillStyle = '#241c08';
        ctx.font = 'bold ' + Math.round(hexSize * 0.46) + 'px sans-serif';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText('集', cx + hexSize * 0.52, cy - hexSize * 0.44);
        ctx.restore();
      }
    }

    // 战斗特效层（开火 / 炮击 / 轰炸 / 飞行）
    drawFx(ctx, now);

    // 指挥阶段的「已下达打击」可视化：瞄准线 / 目标锁定 / 命中预期
    drawPendingStrikes(ctx, now);

    // 悬停：目标格描边（《06》§4.2 Hover）
    if (hover) {
      const p = GC.hexToPixel(hover, hexSize);
      hexPath(ctx, originX + p.x, originY + p.y, hexSize - 0.8);
      ctx.strokeStyle = 'rgba(111,227,255,0.75)'; ctx.lineWidth = 1.6; ctx.stroke();
    }
    ctx.restore();                                   // 结束震动位移

    drawMinimap();
    updateScaleBar();
    refreshTip();
    if (showSystem) renderSystemLegend();
  }

  /** 空战痕迹：在交战位置画一个逐渐淡去的交战标记 */
  function drawAirCombatMarks(ctx) {
    if (!G.airMarks || !G.airMarks.length) return;
    ctx.save();
    for (const m of G.airMarks) {
      const age = G.turn - (m.turn || G.turn);
      if (age > 2) continue;
      const p = GC.hexToPixel({ q: m.q, r: m.r }, hexSize);
      const cx = originX + p.x, cy = originY + p.y;
      const alpha = age === 0 ? 0.95 : 0.42;
      const s = hexSize;
      ctx.strokeStyle = 'rgba(255,196,120,' + alpha + ')';
      ctx.lineWidth = Math.max(1.5, s * 0.11);
      ctx.shadowColor = 'rgba(255,170,80,' + (alpha * 0.8) + ')';
      ctx.shadowBlur = 7;
      // 交叉的双翼剪影
      ctx.beginPath();
      ctx.moveTo(cx - s * 0.42, cy - s * 0.42); ctx.lineTo(cx + s * 0.42, cy + s * 0.42);
      ctx.moveTo(cx + s * 0.42, cy - s * 0.42); ctx.lineTo(cx - s * 0.42, cy + s * 0.42);
      ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = 'rgba(255,214,150,' + (alpha * 0.55) + ')';
      ctx.lineWidth = Math.max(1, s * 0.07);
      ctx.beginPath();
      ctx.arc(cx, cy, s * 0.62, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  /** 覆盖区纹理（军事地图惯例：范围用纹理表示，不把底图整片染色） */
  const coverPats = {};
  function coverPattern(ctx, color, kind) {
    const key = color + '|' + kind;
    if (coverPats[key]) return coverPats[key];
    const c = document.createElement('canvas'); c.width = 8; c.height = 8;
    const x = c.getContext('2d');
    if (kind === 'cross') {
      x.strokeStyle = color; x.lineWidth = 1.1;
      x.beginPath(); x.moveTo(0, 0); x.lineTo(8, 8); x.moveTo(8, 0); x.lineTo(0, 8); x.stroke();
    } else if (kind === 'dots') {
      x.fillStyle = color; x.fillRect(1, 1, 2, 2); x.fillRect(5, 5, 2, 2);
    } else {
      x.strokeStyle = color; x.lineWidth = 1.2;
      x.beginPath(); x.moveTo(-2, 10); x.lineTo(10, -2); x.moveTo(-2, 2); x.lineTo(2, -2); x.moveTo(6, 10); x.lineTo(10, 6); x.stroke();
    }
    const p = ctx.createPattern(c, 'repeat');
    coverPats[key] = p;
    return p;
  }

  /** 天基覆盖圈绘制（outlineOnly：大范围覆盖只描边，避免整片纹理压住地形） */
  /**
   * 多域统一「体系态势」图层（v1.48 · C3）
   *   一层画完五域：制空权（全图边界标示）、防空覆盖、天基覆盖、电子战覆盖区、预警窗口。
   *   同一层统一配色与统一标签，取代原先各域分别上图、各说各话。
   */
  function drawSystemLayer(ctx) {
    if (!showSystem || !G) return;
    const sit = GC.systemSituation(G, 'A');
    const allCells = Array.from(G.map.cells.values());
    // ① 制空权：全图边界色（绿=我方 / 红=敌方 / 黄=争夺）
    const airCol = sit.air.holder === 'A' ? 'rgba(130,225,175,0.75)'
      : sit.air.holder === 'B' ? 'rgba(232,90,70,0.75)' : 'rgba(230,196,90,0.75)';
    drawHexOutline(ctx, allCells, airCol, [10, 6], 2.4);
    // ② 防空覆盖：橙（我方实线 / 已侦察敌方红虚线）
    for (const a of sit.adOwn) {
      drawCoverage(ctx, a, a.radius, 'rgba(232,160,90,0.10)', 'rgba(240,180,110,0.62)', 'diag');
      const p = GC.hexToPixel(a, hexSize);
      ctx.save();
      ctx.font = 'bold ' + Math.round(hexSize * 0.42) + 'px sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = '#ffc99a';
      ctx.fillText('防空 ' + a.radius, originX + p.x, originY + p.y + hexSize * 0.74);
      ctx.restore();
    }
    for (const a of sit.adFoe) {
      drawCoverage(ctx, a, a.radius, 'rgba(226,110,90,0.08)', 'rgba(236,130,110,0.45)', 'cross');
      const p = GC.hexToPixel(a, hexSize);
      ctx.save();
      ctx.font = 'bold ' + Math.round(hexSize * 0.40) + 'px sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = '#f0a89a';
      ctx.fillText('敌防空 ' + a.radius, originX + p.x, originY + p.y + hexSize * 0.74);
      ctx.restore();
    }
    // ③ 天基覆盖：蓝（全域卡以全图虚线表示）
    for (const c of sit.space) {
      if (c.global) continue;
      drawCoverage(ctx, { q: c.q, r: c.r }, c.radius, 'rgba(120,200,255,0.08)', 'rgba(140,210,255,0.42)', 'dots', true);
    }
    if (sit.space.some(c => c.global)) drawHexOutline(ctx, allCells, 'rgba(140,210,255,0.32)', [4, 8], 1.2);
    // ④ 电子战覆盖区：紫（我方亮 / 已侦察敌方暗）
    for (const z of sit.ewOwn) drawCoverage(ctx, { q: z.q, r: z.r }, z.radius, 'rgba(190,140,255,0.10)', 'rgba(200,160,255,0.60)', 'cross');
    for (const z of sit.ewFoe) drawCoverage(ctx, { q: z.q, r: z.r }, z.radius, 'rgba(226,90,200,0.08)', 'rgba(226,120,205,0.42)', 'cross');
    // ⑤ 预警窗口：青（预警机在位 = 持续窗口）
    for (const s of sit.awacs) drawCoverage(ctx, s, s.radius, 'rgba(120,220,255,0.06)', 'rgba(140,225,255,0.42)', 'dots', true);
    // 图层条：一行读完五域结论
    const label = '体系态势｜制空 ' + sit.lines[0].text + '｜防空 ' + sit.adOwn.length + '｜天基 ' + sit.space.length +
      '｜EW ' + sit.ewOwn.length + '｜预警 ' + (sit.awacs.length ? '在位' : (sit.mda.length ? '天基' : '无'));
    ctx.save();
    ctx.font = 'bold 13px sans-serif';
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    const w = ctx.measureText(label).width + 18;
    ctx.fillStyle = 'rgba(9,13,19,0.80)';
    ctx.fillRect(originX + 4, originY - 2, w, 24);
    ctx.strokeStyle = airCol; ctx.lineWidth = 1.2;
    ctx.strokeRect(originX + 4, originY - 2, w, 24);
    ctx.fillStyle = '#dfe8f4';
    ctx.fillText(label, originX + 13, originY + 10);
    ctx.restore();
  }

  function drawCoverage(ctx, anchor, radius, fill, stroke, kind, outlineOnly) {
    const cells = GC.hrings(anchor, radius);
    if (!outlineOnly) {
      ctx.save();
      ctx.globalAlpha = 0.32;
      ctx.fillStyle = coverPattern(ctx, stroke, kind || 'diag');
      for (const h of cells) {
        if (!G.map.cells.has(h.q + ',' + h.r)) continue;
        const p = GC.hexToPixel(h, hexSize);
        hexPath(ctx, originX + p.x, originY + p.y, hexSize - 1.5);
        ctx.fill();
      }
      ctx.restore();
    }
    drawHexOutline(ctx, cells, stroke, [4, 6], 1.4);
  }

  /** 覆盖范围边界：逐格判断「邻格不在集合内」并画出共享边
   *  （旧实现按角度排序格心连成多边形，大半径时会产生横跨全图的斜线） */
  const EDGE_NB = [[1, 0], [0, 1], [-1, 1], [-1, 0], [0, -1], [1, -1]];   // 边中点方向 0/60/120/180/240/300°
  function drawHexOutline(ctx, hexes, strokeStyle, dash, width) {
    if (!hexes.length) return;
    const set = new Set();
    for (const h of hexes) set.add(h.q + ',' + h.r);
    const s = hexSize;
    ctx.beginPath();
    for (const h of hexes) {
      if (!G.map.cells.has(h.q + ',' + h.r)) continue;      // 轮廓不越出地图范围
      const p = GC.hexToPixel(h, s), cx = originX + p.x, cy = originY + p.y;
      for (let i = 0; i < 6; i++) {
        const d = EDGE_NB[i];
        if (set.has((h.q + d[0]) + ',' + (h.r + d[1]))) continue;
        const a0 = (-30 + 60 * i) * Math.PI / 180, a1 = (30 + 60 * i) * Math.PI / 180;
        ctx.moveTo(cx + s * Math.cos(a0), cy + s * Math.sin(a0));
        ctx.lineTo(cx + s * Math.cos(a1), cy + s * Math.sin(a1));
      }
    }
    if (dash) ctx.setLineDash(dash);
    ctx.strokeStyle = strokeStyle; ctx.lineWidth = width || 2; ctx.stroke();
    ctx.setLineDash([]);
  }

  function shapePath(ctx, shape, cx, cy, s) {
    ctx.beginPath();
    switch (shape) {
      case 'circle': ctx.arc(cx, cy, s * 0.8, 0, Math.PI * 2); break;
      case 'square': ctx.rect(cx - s * 0.72, cy - s * 0.72, s * 1.44, s * 1.44); break;
      case 'triangle': ctx.moveTo(cx, cy - s * 0.85); ctx.lineTo(cx + s * 0.8, cy + s * 0.7); ctx.lineTo(cx - s * 0.8, cy + s * 0.7); ctx.closePath(); break;
      case 'hex': for (let i = 0; i < 6; i++) { const a = Math.PI / 180 * (60 * i); const px = cx + s * Math.cos(a), py = cy + s * Math.sin(a); i ? ctx.lineTo(px, py) : ctx.moveTo(px, py); } ctx.closePath(); break;
      case 'diamond': ctx.moveTo(cx, cy - s * 0.9); ctx.lineTo(cx + s * 0.8, cy); ctx.lineTo(cx, cy + s * 0.9); ctx.lineTo(cx - s * 0.8, cy); ctx.closePath(); break;
      case 'star': for (let i = 0; i < 10; i++) { const r = i % 2 ? s * 0.42 : s * 0.95; const a = Math.PI / 5 * i - Math.PI / 2; const px = cx + r * Math.cos(a), py = cy + r * Math.sin(a); i ? ctx.lineTo(px, py) : ctx.moveTo(px, py); } ctx.closePath(); break;
      case 'pentagon': for (let i = 0; i < 5; i++) { const a = Math.PI / 180 * (72 * i - 90); const px = cx + s * 0.95 * Math.cos(a), py = cy + s * 0.95 * Math.sin(a); i ? ctx.lineTo(px, py) : ctx.moveTo(px, py); } ctx.closePath(); break;
      case 'octagon': for (let i = 0; i < 8; i++) { const a = Math.PI / 180 * (45 * i + 22.5); const px = cx + s * 0.9 * Math.cos(a), py = cy + s * 0.9 * Math.sin(a); i ? ctx.lineTo(px, py) : ctx.moveTo(px, py); } ctx.closePath(); break;
      case 'cross': { const a = s * 0.42, b = s * 0.9; ctx.moveTo(cx - a, cy - b); ctx.lineTo(cx + a, cy - b); ctx.lineTo(cx + a, cy - a); ctx.lineTo(cx + b, cy - a); ctx.lineTo(cx + b, cy + a); ctx.lineTo(cx + a, cy + a); ctx.lineTo(cx + a, cy + b); ctx.lineTo(cx - a, cy + b); ctx.lineTo(cx - a, cy + a); ctx.lineTo(cx - b, cy + a); ctx.lineTo(cx - b, cy - a); ctx.lineTo(cx - a, cy - a); ctx.closePath(); break; }
      case 'chevron': ctx.moveTo(cx, cy - s * 0.9); ctx.lineTo(cx + s * 0.85, cy + s * 0.75); ctx.lineTo(cx + s * 0.35, cy + s * 0.75); ctx.lineTo(cx, cy + s * 0.1); ctx.lineTo(cx - s * 0.35, cy + s * 0.75); ctx.lineTo(cx - s * 0.85, cy + s * 0.75); ctx.closePath(); break;
      case 'ring': ctx.arc(cx, cy, s * 0.9, 0, Math.PI * 2); ctx.moveTo(cx - s * 0.42, cy); ctx.arc(cx, cy, s * 0.42, 0, Math.PI * 2, true); break;
      case 'shield': ctx.moveTo(cx - s * 0.78, cy - s * 0.82); ctx.lineTo(cx + s * 0.78, cy - s * 0.82); ctx.lineTo(cx + s * 0.78, cy + s * 0.05); ctx.quadraticCurveTo(cx + s * 0.55, cy + s * 0.7, cx, cy + s * 0.95); ctx.quadraticCurveTo(cx - s * 0.55, cy + s * 0.7, cx - s * 0.78, cy + s * 0.05); ctx.closePath(); break;
      default: roundRect(ctx, cx - s * 0.9, cy - s * 0.55, s * 1.8, s * 1.1, s * 0.2); break;
    }
  }

  /** 单位图标：投影 + 选中框 + 本体 + 状态层（《06》§4.4 图层顺序） */
  function drawUnit(ctx, pos, u, fac, lv, kind, posPx) {
    const p = posPx || GC.hexToPixel(pos, hexSize);
    const cx = originX + p.x, cy = originY + p.y;
    // 投影
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.36)';
    ctx.beginPath();
    ctx.ellipse(cx, cy + hexSize * 0.6, hexSize * 0.6, hexSize * 0.2, 0, 0, 6.2832);
    ctx.fill();
    ctx.restore();
    // 敌方情报 1（痕迹）：仅形状轮廓 + 误差椭圆，不着色（《06》§8.2.5 P3）
    if (kind === 'enemy' && lv === 1) {
      ctx.save();
      ctx.setLineDash([4, 3]);
      ctx.strokeStyle = 'rgba(224,168,60,0.92)'; ctx.lineWidth = 1.6;
      shapePath(ctx, fac.shape, cx, cy, hexSize * 0.62);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.strokeStyle = 'rgba(224,168,60,0.32)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.ellipse(cx, cy, hexSize * 1.5, hexSize * 1.1, 0, 0, 6.2832); ctx.stroke();
      ctx.fillStyle = 'rgba(224,168,60,0.9)';
      ctx.font = 'bold ' + Math.round(hexSize * 0.42) + 'px sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('L1', cx + hexSize * 0.62, cy - hexSize * 0.62);
      ctx.restore();
      return;
    }
    // 选中框：阵营主色 2px + 呼吸脉冲；选中集群时所有成员用金色框
    const inSelCluster = !!(selId && G && (G.clusters || []).some(cl => cl.id === selId && (cl.unitIds || []).indexOf(u.id) >= 0));
    if (u.id === selId || inSelCluster) {
      const pulse = 0.5 + 0.5 * Math.sin(performance.now() / 260);
      ctx.save();
      ctx.strokeStyle = inSelCluster ? '#ffd166' : fac.color; ctx.lineWidth = inSelCluster ? 2.6 : 2.2;
      hexPath(ctx, cx, cy, hexSize - 1.2); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,' + (0.3 + 0.45 * pulse).toFixed(3) + ')'; ctx.lineWidth = 1.2;
      hexPath(ctx, cx, cy, hexSize - 3.4 - pulse * 1.6); ctx.stroke();
      ctx.restore();
    }
    drawUnitBody(ctx, pos, u, fac, lv, kind, posPx);
    drawUnitStatus(ctx, cx, cy, u, fac, lv, kind);
  }

  /** 状态层：强度 4 格 + 士气 5 段 + 右上状态角标 */
  function drawUnitStatus(ctx, cx, cy, u, fac, lv, kind) {
    if (u.role === 'airbase' || u.form === 'C') return;
    if (kind === 'enemy' && lv < 3) return;                 // 情报不足不暴露强度/士气
    const s = hexSize;
    const w = s * 1.02, h = Math.max(2, s * 0.12), y = cy + s * 0.56, seg = w / 4;
    for (let i = 0; i < 4; i++) {
      ctx.fillStyle = i < (u.tier || 0) ? (kind === 'ally' ? '#e9f1fa' : fac.color) : 'rgba(8,11,16,0.72)';
      ctx.fillRect(cx - w / 2 + i * seg + 0.6, y, seg - 1.2, h);
    }
    ctx.strokeStyle = 'rgba(0,0,0,0.78)'; ctx.lineWidth = 1;
    ctx.strokeRect(cx - w / 2, y, w, h);
    if (s < 14) return;
    const m = u.morale === undefined ? 70 : u.morale;
    const lvl = m >= 80 ? 5 : m >= 60 ? 4 : m >= 40 ? 3 : m >= 20 ? 2 : 1;
    const col = m >= 60 ? '#8fd6a8' : m >= 40 ? '#e0b44f' : '#e06a55';
    const mw = s * 0.9, my = y + h + 1.5, ms = mw / 5;
    for (let i = 0; i < 5; i++) {
      ctx.fillStyle = i < lvl ? col : 'rgba(8,11,16,0.6)';
      ctx.fillRect(cx - mw / 2 + i * ms + 0.5, my, ms - 1, Math.max(1.5, s * 0.07));
    }
    if (kind !== 'ally') return;
    const badge = (txt, bg, fg) => {
      const r = Math.max(5, s * 0.26), bx = cx + s * 0.58, by = cy - s * 0.58;
      ctx.fillStyle = bg; ctx.beginPath(); ctx.arc(bx, by, r, 0, 6.2832); ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.8)'; ctx.lineWidth = 1; ctx.stroke();
      ctx.fillStyle = fg || '#0d1117';
      ctx.font = 'bold ' + Math.round(r * 1.2) + 'px sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(txt, bx, by + 0.5);
    };
    if (u.ammo !== undefined && u.ammo <= 0) badge('弹', '#e06a55', '#ffffff');
    else if (u.supplyOk === false) badge('补', '#e0b44f');
    if (u.orders && u.orders.length) badge('令', '#e0c060');
    // v1.48：疲劳 / 烟幕遮蔽角标（右上，与「令」错开）
    if ((u.fatigue || 0) >= GC.K.FATIGUE.moraleThreshold) {
      const r = Math.max(5, s * 0.24), bx = cx + s * 0.58, by = cy + s * 0.02;
      ctx.fillStyle = '#8a8f98'; ctx.beginPath(); ctx.arc(bx, by, r, 0, 6.2832); ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.8)'; ctx.lineWidth = 1; ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold ' + Math.round(r * 1.2) + 'px sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('疲', bx, by + 0.5);
    }
    // v1.48：朝向缺口（朝向前方的小三角，读射界的依据）
    {
      const fa = -GC.facingOf(u) * Math.PI / 3;
      const rr = s * 0.92;
      const ax = cx + Math.cos(fa) * rr, ay = cy + Math.sin(fa) * rr;
      const px = Math.cos(fa + Math.PI / 2) * s * 0.16, py = Math.sin(fa + Math.PI / 2) * s * 0.16;
      const bx2 = cx + Math.cos(fa) * (rr - s * 0.2), by2 = cy + Math.sin(fa) * (rr - s * 0.2);
      ctx.beginPath();
      ctx.moveTo(ax, ay); ctx.lineTo(bx2 + px, by2 + py); ctx.lineTo(bx2 - px, by2 - py);
      ctx.closePath();
      ctx.fillStyle = 'rgba(255,240,180,0.92)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.7)'; ctx.lineWidth = 1; ctx.stroke();
    }
    // v1.47：崩溃边缘 / 逆境反击角标（左上；与炮火压制同侧时上下错开）
    const colSt = GC.collapseRiskOf(G, u);
    if (colSt && (colSt.lastStand || colSt.triple)) {
      const r = Math.max(5, s * 0.26);
      const down = GC.isSuppressed(u) ? 0.34 : 0;
      const bx = cx - s * 0.58, by = cy - s * 0.58 + s * down;
      ctx.fillStyle = colSt.lastStand ? '#e8c15a' : '#e06a55';
      ctx.beginPath(); ctx.arc(bx, by, r, 0, 6.2832); ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.8)'; ctx.lineWidth = 1; ctx.stroke();
      ctx.fillStyle = colSt.lastStand ? '#2a1f05' : '#ffffff';
      ctx.font = 'bold ' + Math.round(r * 1.2) + 'px sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(colSt.lastStand ? '逆' : '崩', bx, by + 0.5);
    }
    // v1.45：压制状态角标（左上）
    if (GC.isSuppressed(u)) {
      const r = Math.max(5, s * 0.26), bx = cx - s * 0.58, by = cy - s * 0.58;
      ctx.fillStyle = '#c26bd8'; ctx.beginPath(); ctx.arc(bx, by, r, 0, 6.2832); ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.8)'; ctx.lineWidth = 1; ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold ' + Math.round(r * 1.2) + 'px sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('压', bx, by + 0.5);
    }
  }

  /** 单位图标文字：单字大字、双字缩小以适配底板 */
  function drawUnitGlyph(ctx, glyph, cx, cy, base) {
    const txt = glyph || '?';
    ctx.fillStyle = '#0d1117';
    ctx.font = 'bold ' + Math.round(base * (txt.length > 1 ? 0.68 : 1)) + 'px sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(txt, cx, cy + 0.5);
  }
  function unitGlyphOf(u) { return UNIT_GLYPH[u.uid] || (KIND_GLYPH[GC.airKindOf && u.airKind] || '?'); }

  function drawUnitBody(ctx, pos, u, fac, lv, kind, posPx) {
    const p = posPx || GC.hexToPixel(pos, hexSize);
    const cx = originX + p.x, cy = originY + p.y;
    const s = hexSize * 0.76;
    // 空中基地：跑道形状 + 波次角标
    if (u.role === 'airbase') {
      ctx.save();
      const w = hexSize * 1.7, h = hexSize * 0.78;
      ctx.beginPath();
      ctx.rect(cx - w / 2, cy - h / 2, w, h);
      ctx.fillStyle = '#5b6472'; ctx.fill();
      ctx.strokeStyle = '#0a0d12'; ctx.lineWidth = 1.6; ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,.75)'; ctx.lineWidth = 1;
      ctx.setLineDash([3, 3]);
      ctx.beginPath(); ctx.moveTo(cx - w / 2 + 3, cy); ctx.lineTo(cx + w / 2 - 3, cy); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = '#dfe6ef';
      ctx.font = 'bold ' + Math.round(hexSize * 0.46) + 'px sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('机场', cx, cy - h / 2 - hexSize * 0.28);
      ctx.fillStyle = '#7fd1ff';
      ctx.fillText('波' + u.airBase.wavesReady, cx + hexSize * 0.92, cy + hexSize * 0.55);
      ctx.restore();
      return;
    }
    // 防空单位：方括号 + 拦截弹角标
    if (u.proto.aa) {
      ctx.save();
      const r = hexSize * 0.62;
      ctx.beginPath();
      ctx.moveTo(cx - r, cy - r); ctx.lineTo(cx + r, cy - r);
      ctx.lineTo(cx + r, cy + r); ctx.lineTo(cx - r, cy + r);
      ctx.closePath();
      ctx.fillStyle = fac.color; ctx.fill();
      ctx.strokeStyle = '#0a0d12'; ctx.lineWidth = 1.5; ctx.stroke();
      drawUnitGlyph(ctx, UNIT_GLYPH[u.uid] || '防', cx, cy, hexSize * 0.58);
      ctx.fillStyle = u.interceptAmmo > 0 ? '#ffd166' : '#7a828e';
      ctx.font = 'bold ' + Math.round(hexSize * 0.4) + 'px sans-serif';
      ctx.fillText('拦' + u.interceptAmmo, cx + hexSize * 0.8, cy - hexSize * 0.62);
      ctx.restore();
      return;
    }
    // 火力节点：矩形阵地标记 + 弹药/部署角标
    if (u.form === 'C') {
      ctx.save();
      if (lv < 3) ctx.globalAlpha = 0.8;
      const w = hexSize * 1.5, h = hexSize * 1.05;
      ctx.beginPath();
      ctx.rect(cx - w / 2, cy - h / 2, w, h);
      ctx.fillStyle = u.nodeState === 'destroyed' ? '#3a3a3a' : fac.color;
      ctx.fill();
      ctx.strokeStyle = '#0a0d12'; ctx.lineWidth = 1.6; ctx.stroke();
      ctx.strokeStyle = u.nodeExposure === 'located' ? '#f0c060' : 'rgba(255,255,255,.35)';
      ctx.lineWidth = u.nodeExposure === 'located' ? 2.2 : 1;
      ctx.stroke();
      drawUnitGlyph(ctx, UNIT_GLYPH[u.uid] || '炮', cx, cy, hexSize * 0.6);
      // 角标：部署剩余 / 剩余发数
      ctx.globalAlpha = 1;
      ctx.font = 'bold ' + Math.round(hexSize * 0.42) + 'px sans-serif';
      if (u.nodeState === 'deploying') {
        ctx.fillStyle = '#f0c060'; ctx.fillText('D' + u.nodeDeployLeft, cx + hexSize * 0.85, cy - hexSize * 0.62);
      } else if (u.nodeState === 'empty' || u.nodeState === 'reloading') {
        ctx.fillStyle = '#e06a55'; ctx.fillText('R' + u.nodeReloadLeft, cx + hexSize * 0.85, cy - hexSize * 0.62);
      } else {
        ctx.fillStyle = '#eaf2ff'; ctx.fillText(String(u.nodeRounds), cx + hexSize * 0.85, cy - hexSize * 0.62);
      }
      ctx.restore();
      return;
    }
    // 空中单位（察打一体无人机 / 直升机）：上三角翼形 + 虚线航迹环，与地面单位一眼可分
    if (u.proto.air) {
      ctx.save();
      if (lv < 3) ctx.globalAlpha = 0.78;
      const r = hexSize * 0.72;
      ctx.beginPath();
      ctx.moveTo(cx, cy - r * 1.15);
      ctx.lineTo(cx + r, cy + r * 0.72);
      ctx.lineTo(cx, cy + r * 0.26);
      ctx.lineTo(cx - r, cy + r * 0.72);
      ctx.closePath();
      ctx.fillStyle = fac.color; ctx.fill();
      ctx.strokeStyle = '#0a0d12'; ctx.lineWidth = 1.5; ctx.stroke();
      ctx.setLineDash([2, 2]);
      ctx.strokeStyle = 'rgba(180,220,255,.6)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(cx, cy, hexSize * 0.98, 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([]);
      drawUnitGlyph(ctx, UNIT_GLYPH[u.uid] || '空', cx, cy - 0.35, hexSize * 0.56);
      ctx.restore();
      return;
    }
    ctx.save();
    if (lv < 3) ctx.globalAlpha = 0.78;
    shapePath(ctx, fac.shape, cx, cy, s);
    ctx.fillStyle = fac.color; ctx.fill();
    ctx.strokeStyle = '#0a0d12'; ctx.lineWidth = 1.8; ctx.stroke();
    if (hexSize >= 15) {                             // 内缘高光：让底板有厚度感
      ctx.save();
      ctx.clip();
      ctx.strokeStyle = 'rgba(255,255,255,0.28)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(cx - s, cy - s * 0.2); ctx.lineTo(cx - s * 0.2, cy - s); ctx.stroke();
      ctx.strokeStyle = 'rgba(0,0,0,0.28)';
      ctx.beginPath(); ctx.moveTo(cx + s, cy + s * 0.2); ctx.lineTo(cx + s * 0.2, cy + s); ctx.stroke();
      ctx.restore();
      shapePath(ctx, fac.shape, cx, cy, s);
    }
    drawUnitGlyph(ctx, UNIT_GLYPH[u.uid] || '?', cx, cy, hexSize * 0.62);
    ctx.restore();
    // 状态标记
    if (kind === 'ally' && u.stance === 'defend') {
      ctx.strokeStyle = '#8fd0ff'; ctx.lineWidth = 1.4;
      hexPath(ctx, cx, cy, hexSize - 1); ctx.stroke();
    }
    if (kind === 'ally' && u.orders.length) {
      ctx.fillStyle = '#e0c060';
      ctx.beginPath(); ctx.arc(cx + hexSize * 0.55, cy - hexSize * 0.55, 2.4, 0, Math.PI * 2); ctx.fill();
    }
    if (kind === 'enemy' && lv < 3) {
      ctx.setLineDash([3, 3]); ctx.strokeStyle = '#f0c060'; ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.arc(cx, cy, hexSize * 0.95, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
      // 情报等级角标：L1 过时 / L2 大致 / L3 精确
      ctx.fillStyle = '#f0c060';
      ctx.font = 'bold ' + Math.round(hexSize * 0.42) + 'px sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('L' + lv, cx + hexSize * 0.62, cy - hexSize * 0.62);
    }
    // 电子压制标记：紫色电弧（《04》§16.17）
    if (kind === 'ally') {
      const ewS = GC.ewStatus(G, u);
      if (ewS.tier !== 'none') {
        ctx.save();
        ctx.strokeStyle = ewS.tier === 'heavy' ? '#e07ae0' : ewS.tier === 'moderate' ? '#c9a6ff' : '#9d8fd0';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(cx - hexSize * 0.34, cy - hexSize * 0.72);
        ctx.lineTo(cx - hexSize * 0.08, cy - hexSize * 0.48);
        ctx.lineTo(cx - hexSize * 0.2, cy - hexSize * 0.44);
        ctx.lineTo(cx + hexSize * 0.06, cy - hexSize * 0.86);
        ctx.stroke();
        ctx.restore();
      }
    }
  }
  function roundRect(ctx, x, y, w, h, r) {
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  document.addEventListener('DOMContentLoaded', boot);
  if (document.readyState !== 'loading') boot();
})();
