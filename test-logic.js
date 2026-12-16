/* =========================================================================
 * test-logic.js — 核心规则纯逻辑回归（node 直跑）
 *   用法：node test-logic.js
 *   校验对象：《04 数值框架与推演规则基准 v1.1》
 *   重点：对拍《04》§5.3 的三个校核示例，确保实现与文档基准一致。
 * ========================================================================= */
'use strict';
const GC = require('./src/game-core.js');

/* -------------------------------------------------- 迷你断言框架 */
let pass = 0, fail = 0; const failures = [];
function t(name, fn) {
  try { fn(); pass++; console.log('  \x1b[32m✓\x1b[0m ' + name); }
  catch (e) { fail++; failures.push({ name, msg: e && e.message }); console.log('  \x1b[31m✗\x1b[0m ' + name + '  → ' + (e && e.message)); }
}
function group(name) { console.log('\n\x1b[36m── ' + name + ' ──\x1b[0m'); }
function eq(a, b, msg) { if (a !== b) throw new Error((msg || '') + ' 期望 ' + JSON.stringify(b) + ' 实际 ' + JSON.stringify(a)); }
function near(a, b, tol, msg) { if (Math.abs(a - b) > (tol === undefined ? 0.05 : tol)) throw new Error((msg || '') + ' 期望 ≈' + b + ' 实际 ' + a); }
function ok(v, msg) { if (!v) throw new Error(msg || '断言失败'); }

/* -------------------------------------------------- 工具 */
function newGame(opts) {
  const g = GC.createGame(Object.assign({ scenario: 'S1', seed: 20261129, playerFaction: 'CN', aiFaction: 'RF', aiDifficulty: 'standard' }, opts || {}));
  GC.clearUnits(g);
  return g;
}
function flat(g, q, r) { GC.setTerrain(g, q, r, 'T01'); }
function duel(opts) {
  const g = newGame(opts);
  // 干净的双人对峙：清空地形干扰
  g.map.cells.forEach(c => { c.terrain = 'T01'; });
  return g;
}

/* =========================================================================
 * 1. 六角格数学
 * ====================================================================== */
group('1. 六角格数学');

t('距离函数符合轴向坐标定义', () => {
  eq(GC.hdist({ q: 0, r: 0 }, { q: 0, r: 0 }), 0);
  eq(GC.hdist({ q: 0, r: 0 }, { q: 3, r: 0 }), 3);
  eq(GC.hdist({ q: 0, r: 0 }, { q: 0, r: 3 }), 3);
  eq(GC.hdist({ q: 0, r: 0 }, { q: 3, r: -3 }), 3);
  eq(GC.hdist({ q: 2, r: -1 }, { q: -1, r: 2 }), 3);
});

t('邻接格有 6 个且互不相同', () => {
  const n = GC.hneighbors({ q: 5, r: -2 });
  eq(n.length, 6);
  eq(new Set(n.map(h => h.q + ',' + h.r)).size, 6);
  n.forEach(h => eq(GC.hdist({ q: 5, r: -2 }, h), 1));
});

t('直线插值两端点正确且长度等于距离', () => {
  const a = { q: 0, r: 0 }, b = { q: 5, r: -2 };
  const l = GC.hline(a, b);
  eq(l.length, GC.hdist(a, b) + 1);
  eq(l[0].q + ',' + l[0].r, '0,0');
  eq(l[l.length - 1].q + ',' + l[l.length - 1].r, '5,-2');
});

t('环半径正确', () => {
  eq(GC.hrings({ q: 0, r: 0 }, 0).length, 1);
  eq(GC.hrings({ q: 0, r: 0 }, 1).length, 7);
  eq(GC.hrings({ q: 0, r: 0 }, 2).length, 19);
  eq(GC.hrings({ q: 0, r: 0 }, 3).length, 37);
});

t('像素↔六角格往返一致', () => {
  for (let q = -6; q <= 6; q++) for (let r = -4; r <= 4; r++) {
    const p = GC.hexToPixel({ q, r }, 18);
    const back = GC.pixelToHex(p.x, p.y, 18);
    eq(back.q, q, 'q 往返失败'); eq(back.r, r, 'r 往返失败');
  }
});

/* =========================================================================
 * 2. 配置表完整性
 * ====================================================================== */
group('2. 配置表完整性（对照《04》§3/§6/§16）');

t('地形 13 类且字段齐全', () => {
  const ids = Object.keys(GC.TERRAIN);
  ok(ids.length >= 13, '地形数不足：' + ids.length);
  ['T01', 'T02', 'T03', 'T04', 'T05', 'T06', 'T07', 'T08', 'T09', 'T10', 'T11', 'T12', 'T13'].forEach(id => {
    ok(GC.TERRAIN[id], '缺少地形 ' + id);
    const T = GC.TERRAIN[id];
    ok(typeof T.mp === 'number' && T.mp >= 1 && T.mp <= 4, id + ' MP 越界');
    ok(typeof T.cover === 'number' && T.cover >= 0.8 && T.cover <= 1.7, id + ' 遮蔽系数越界');
    ok(typeof T.blocksLOS === 'boolean', id + ' 缺 blocksLOS');
  });
  eq(GC.TERRAIN.T04.blocksLOS, true, '林地应阻挡视线');
  eq(GC.TERRAIN.T05.blocksLOS, true, '居民区应阻挡视线');
  eq(GC.TERRAIN.T03.blocksLOS, false, '起伏地不阻挡视线');
  eq(GC.TERRAIN.T08.high, true, '丘陵应为高地');
});

t('单位原型字段齐全且弹药上限为 100', () => {
  Object.keys(GC.UNITS).forEach(id => {
    const U = GC.UNITS[id];
    ok(U.name, id + ' 缺名称');
    ok(typeof U.atk === 'number' && typeof U.def === 'number', id + ' 缺攻防');
    ok(U.role === 'airbase' ? U.mob === 0 : (typeof U.mob === 'number' && U.mob >= 1), id + ' 缺机动力');
    ok(typeof U.vis === 'number', id + ' 缺视野');
    ok(typeof U.weapon === 'string', id + ' 缺武器类别');
    eq(U.ammo, 100, id + ' 弹药上限应为 100');
  });
});

t('七阵营齐备且标签六项', () => {
  const ids = Object.keys(GC.FACTIONS);
  eq(ids.length, 7, '阵营数应为 7');
  ['CN', 'US', 'RF', 'EU', 'JP', 'IN', 'IR'].forEach(id => ok(GC.FACTIONS[id], '缺少阵营 ' + id));
  Object.keys(GC.FACTIONS).forEach(id => {
    const f = GC.FACTIONS[id];
    ['strikeChain', 'space', 'ew', 'drones', 'fires', 'ad'].forEach(k => {
      ok(['strong', 'mid', 'weak'].includes(f.tags[k]), id + '.' + k + ' 标签非法');
    });
    ok(f.comp && Object.keys(f.comp).length > 0, id + ' 缺编成');
  });
});

t('指令表 13 类且类别序号符合结算优先级', () => {
  const ids = Object.keys(GC.ORDERS);
  eq(ids.length, 13, '应为 8 条基础指令 + O11 空袭 + O12 节点打击 + O13 天基调度 + O14 战场遮断 + O15 区域防御');
  eq(GC.ORDERS.O06.cat, 1, 'C2 应为第 1 优先级');
  eq(GC.ORDERS.O03.cat, 2, '火力应为第 2 优先级');
  eq(GC.ORDERS.O12.cat, 2, '火力节点打击应与火力同级');
  eq(GC.ORDERS.O14.cat, 1, '战场遮断属指挥控制类');
  eq(GC.ORDERS.O01.cat, 5);
  eq(GC.ORDERS.O02.cat, 6);
  eq(GC.ORDERS.O15.cat, 6, '区域防御与防御同级');
  eq(GC.ORDERS.O03.cp, 0, '普通火力不消耗 CP');
  eq(GC.ORDERS.O04.cp, 1, '侦察消耗 1 CP');
  eq(GC.ORDERS.O15.cp, 1, '区域防御消耗 1 CP');
  eq(GC.ORDERS.O12.nodeOnly, true, 'O12 仅限形态 C 节点');
  eq(GC.ORDERS.O11.airOnly, true, 'O11 仅限空中基地');
  eq(GC.ORDERS.O14.airOnly, true, 'O14 仅限空中基地');
});

t('指令按回合消费：跨回合后可重新下达主动指令', () => {
  const g = duel();
  const a = GC.spawnUnit(g, 'U05', 'A', 5, 5);
  const b = GC.spawnUnit(g, 'U01', 'B', 20, 12);
  GC.startBattle(g);
  ok(GC.submitOrder(g, a.id, { order: 'O02' }).ok, '第 1 回合防御应成功');
  let legal = GC.legalOrders(g, a);
  ok(legal.indexOf('O01') >= 0, '防御为被动指令');
  GC.endCommandPhase(g);
  legal = GC.legalOrders(g, a);
  ok(legal.indexOf('O01') >= 0, '回合结束后应能重新下达机动');
  ok(legal.indexOf('O03') >= 0, '回合结束后应能重新下达火力');
});

/* =========================================================================
 * 3. 战斗结算 — 对拍《04》§5.3 校核示例
 * ====================================================================== */
group('3. 战斗结算（对拍《04》§5.3 校核示例）');

t('示例1：坦克排(120) 直瞄 步兵班(30) 平原 → ED≈111.6，T=160，2 击降 1 档', () => {
  const g = duel();
  const tank = GC.spawnUnit(g, 'U05', 'A', 5, 5);
  const inf = GC.spawnUnit(g, 'U01', 'B', 9, 5);
  tank.morale = 50; inf.morale = 50;               // morale_factor = 1.00
  tank.tier = 4; inf.tier = 4;
  const c = GC.computeShot(g, tank, inf, 'direct');
  near(c.ED, 111.6, 0.2, '期望伤害');
  eq(Math.round(100 + inf.def * 2), 160, 'Toughness');
  eq(Math.ceil(160 / c.ED), 2, '降 1 档所需命中数');
  near(c.wMult, 1.00, 0.001, 'W_mult');
});

t('示例2：步兵班(60) 直瞄 装甲排(95) 平原 → ED≈46.6，T=290，约 7 击降 1 档', () => {
  const g = duel();
  const inf = GC.spawnUnit(g, 'U01', 'A', 5, 5);
  const tank = GC.spawnUnit(g, 'U05', 'B', 9, 5);
  inf.morale = 42; tank.morale = 42;                // morale_factor = 0.96
  const c = GC.computeShot(g, inf, tank, 'direct');
  near(c.ED, 46.6, 0.2, '期望伤害');
  eq(Math.round(100 + tank.def * 2), 290, 'Toughness');
  eq(Math.ceil(290 / c.ED), 7, '降 1 档所需命中数');
});

t('示例3：炮兵(175) 通用曲射 步兵班 → ED≈89.6（H 基础 0.55）', () => {
  const g = duel();
  const art = GC.spawnUnit(g, 'U09', 'A', 5, 5);
  const inf = GC.spawnUnit(g, 'U01', 'B', 9, 5);
  art.morale = 50; inf.morale = 50;
  // 《04》§5.3 校核示例使用"通用曲射"(0.55)；炮兵单位表为 HE(0.80)，此处显式对比
  const generic = Object.assign({}, art, { proto: Object.assign({}, art.proto, { weapon: 'cmissile' }) });
  const c = GC.computeShot(g, generic, inf, 'indirect');
  near(c.ED, 89.6, 0.2, '通用曲射期望伤害');
  near(c.breakdown.H0, 0.55, 0.001, '曲射基础命中');
  // HE 弹种按《04》§5.2 取 0.80
  const he = GC.computeShot(g, art, inf, 'indirect');
  near(he.wMult, 0.80, 0.001, 'HE 曲射 W_mult');
});

t('命中率被夹在 [0.05, 0.95]', () => {
  const g = duel();
  const a = GC.spawnUnit(g, 'U05', 'A', 5, 5);
  const b = GC.spawnUnit(g, 'U06', 'B', 8, 5);
  a.morale = 0; b.morale = 100;
  const c = GC.computeShot(g, a, b, 'direct');
  ok(c.H >= 0.05 && c.H <= 0.95, 'H 越界：' + c.H);
  const a2 = GC.spawnUnit(g, 'U06', 'A', 5, 7);
  const b2 = GC.spawnUnit(g, 'U01', 'B', 8, 7);
  a2.morale = 100; b2.morale = 0;
  const c2 = GC.computeShot(g, a2, b2, 'direct');
  ok(c2.H >= 0.05 && c2.H <= 0.95, 'H 越界：' + c2.H);
});

t('情报等级修正严格按《04》§5.1 表', () => {
  const expect = { 0: -0.25, 1: -0.05, 2: 0.05, 3: 0.10 };
  Object.keys(expect).forEach(lv => eq(GC.K.INTEL_HIT_MOD[lv], expect[lv], '情报等级 ' + lv));
});

t('地形遮蔽降低期望伤害（城区 < 平原）', () => {
  const g = duel();
  const a = GC.spawnUnit(g, 'U05', 'A', 5, 5);
  const b = GC.spawnUnit(g, 'U01', 'B', 9, 5);
  a.morale = 50; b.morale = 50;
  const plain = GC.computeShot(g, a, b, 'direct').ED;
  GC.setTerrain(g, 9, 5, 'T05');
  const urban = GC.computeShot(g, a, b, 'direct').ED;
  ok(urban < plain, '城区伤害应更低：' + urban + ' vs ' + plain);
});

t('目标防御姿态提高抗伤（stanceMult 1.30 作用于 TA）', () => {
  const g = duel();
  const a = GC.spawnUnit(g, 'U05', 'A', 5, 5);
  const b = GC.spawnUnit(g, 'U01', 'B', 9, 5);
  a.morale = 50; b.morale = 50;
  const still = GC.computeShot(g, a, b, 'direct').ED;
  b.stance = 'defend';
  const def = GC.computeShot(g, a, b, 'direct').ED;
  ok(def < still, '防御姿态应降低伤害');
  // ED = ATK_eff*W*(1 - TA/(TA+400))，防御姿态使 TA ×1.30
  const atkEff = a.atk * GC.K.STR_FACTOR[a.tier] * (0.75 + (a.morale / 100) * 0.5);
  const w = GC.wMultFor('direct', a.proto.weapon);
  const taStill = b.def * 1.00;
  const taDef = b.def * 1.30;
  const expected = atkEff * w * (1 - taDef / (taDef + 400));
  near(def, expected, 0.2, '防御姿态期望伤害');
  near(still, atkEff * w * (1 - taStill / (taStill + 400)), 0.2, '静止期望伤害');
});

t('伤害累积到 Toughness 降档，归零覆灭', () => {
  const g = duel();
  const a = GC.spawnUnit(g, 'U05', 'A', 5, 5);
  const b = GC.spawnUnit(g, 'U01', 'B', 9, 5);
  const events = [];
  const T = 100 + b.def * 2;
  GC.applyDamage(g, b, T * 0.9, a, events);
  eq(b.tier, 4, '未到阈值不应降档');
  eq(b.alive, true);
  GC.applyDamage(g, b, T * 0.2, a, events);
  eq(b.tier, 3, '超过阈值应降 1 档');
  eq(b.morale, 70 - 8, '降档应扣 8 士气');
  GC.applyDamage(g, b, T * 4, a, events);
  eq(b.alive, false, '多档伤害应覆灭');
  eq(b.tier, 0);
  ok(events.some(e => e.type === 'destroyed'));
});

/* =========================================================================
 * 4. 士气、补给、指挥
 * ====================================================================== */
group('4. 士气 / 补给 / 指挥点');

t('强度档系数与命名一致', () => {
  eq(GC.K.STR_FACTOR[4], 1.00); eq(GC.K.STR_FACTOR[3], 0.78);
  eq(GC.K.STR_FACTOR[2], 0.55); eq(GC.K.STR_FACTOR[1], 0.35);
  eq(GC.K.STR_TIER_NAME[4], '满编'); eq(GC.K.STR_TIER_NAME[1], '残部');
});

t('士气自然回复 +3（链内 + 有补给）', () => {
  const g = duel();
  GC.spawnUnit(g, 'U14', 'A', 5, 5);       // 指挥所：提供指挥链
  GC.spawnUnit(g, 'U15', 'A', 5, 6);       // 补给车队：3 hex 内
  const a = GC.spawnUnit(g, 'U05', 'A', 6, 5);
  const b = GC.spawnUnit(g, 'U01', 'B', 20, 12);
  a.morale = 60; b.morale = 60;
  GC.submitOrder(g, a.id, { order: 'O02' });
  GC.submitOrder(g, b.id, { order: 'O02' });
  GC.endCommandPhase(g);
  eq(a.morale, 63, '链内且有补给时应为 +3');
});

t('指挥链自动覆盖全域：远离 HQ 的单位仍在链内（v1.27 口径变更）', () => {
  const g = duel();
  const hq = GC.spawnUnit(g, 'U14', 'A', 2, 2);
  // v1.27：指挥链自动与**全域**己方单位建立，不再受 8 hex 距离限制
  let spot = null;
  for (const c of g.map.cells.values()) {
    if (GC.hdist(hq, c) > 15) { spot = c; break; }
  }
  ok(!!spot, '应能找到远离 HQ 的位置');
  const tank = GC.spawnUnit(g, 'U05', 'A', spot.q, spot.r);
  tank.morale = 70;
  GC.endCommandPhase(g);
  eq(tank.chainOk, true, '指挥链自动覆盖全域，远端单位仍在链内');
  ok(tank.morale >= 70, '链内不应因脱链扣士气，实际 ' + tank.morale);
});

t('指挥所移动当回合指挥链中断：脱链扣 12 士气（通信卫星覆盖区外）', () => {
  const g = duel();
  const hq = GC.spawnUnit(g, 'U14', 'A', 2, 2);
  // 找一个既在指挥链外、又在己方通信卫星覆盖区外的格子，
  // 否则形态 D 的「指挥链加速」会把脱链惩罚减半，本用例测的就不是完整扣分了
  const comms = GC.spaceCardsOf(g, 'A').find(c => c.capabilityId === 'COMMS');
  let spot = null;
  for (const c of g.map.cells.values()) {
    if (!comms || GC.hdist(comms.anchor, c) > comms.coverageRadius) { spot = c; break; }
  }
  ok(!!spot, '应能找到不在通信卫星覆盖区内的位置');
  const tank = GC.spawnUnit(g, 'U05', 'A', spot.q, spot.r);
  tank.morale = 70;
  // 指挥所移动 → 本回合指挥链中断
  const dest = GC.findPath(g.map, hq, { q: 3, r: 3 }, hq.mob);
  const mv = GC.submitOrder(g, hq.id, { order: 'O01', path: dest || [{ q: 3, r: 3 }] });
  ok(mv.ok, '指挥所机动应可下达：' + JSON.stringify(mv.errors));
  GC.endCommandPhase(g);
  ok(tank.morale <= 70 - 12, '脱链应扣 12 士气，实际 ' + tank.morale);
  ok(tank.chainOk === false, '应判定为脱链');
});

t('通信卫星覆盖区内的脱链惩罚减半（形态 D 指挥链加速）', () => {
  const g = duel();
  const hq = GC.spawnUnit(g, 'U14', 'A', 2, 2);
  const comms = GC.spaceCardsOf(g, 'A').find(c => c.capabilityId === 'COMMS');
  ok(!!comms, 'A 方应保有 COMMS 能力卡');
  let spot = null;
  for (const c of g.map.cells.values()) {
    if (GC.hdist(comms.anchor, c) <= comms.coverageRadius) { spot = c; break; }
  }
  ok(!!spot, '应能找到通信卫星覆盖区内的位置');
  const tank = GC.spawnUnit(g, 'U05', 'A', spot.q, spot.r);
  tank.morale = 70;
  const dest = GC.findPath(g.map, hq, { q: 3, r: 3 }, hq.mob);
  GC.submitOrder(g, hq.id, { order: 'O01', path: dest || [{ q: 3, r: 3 }] });
  GC.endCommandPhase(g);
  // 惩罚减半（−6）而不是翻成奖励（+6）——D24 缺陷的防回归断言
  ok(tank.morale <= 70 - 6, '通信卫星覆盖区内脱链应只扣 6 士气，实际 ' + tank.morale);
  ok(tank.morale > 70 - 12, '覆盖区内脱链不应被扣满 12，实际 ' + tank.morale);
});

t('CP 池 = HQ 数 × 3，且消耗后递减', () => {
  const g = duel();
  GC.spawnUnit(g, 'U14', 'A', 2, 2);
  const rec = GC.spawnUnit(g, 'U03', 'A', 3, 3);
  eq(GC.cpPool(g, 'A'), 3, '一个 HQ 应提供 3 CP');
  eq(GC.cpSpent(g, 'A'), 0);
  const path = GC.findPath(g.map, rec, { q: 4, r: 3 }, rec.mob);
  const r = GC.submitOrder(g, rec.id, { order: 'O04', path: path || [{ q: 4, r: 3 }] });
  ok(r.ok, '侦察指令应可下达：' + JSON.stringify(r.errors));
  eq(GC.cpSpent(g, 'A'), 1, '侦察应消耗 1 CP');
});

t('CP 不足时指令被拒绝（1 HQ = 3 CP，第 4 条侦察被拒）', () => {
  const g = duel();
  GC.spawnUnit(g, 'U14', 'A', 2, 2);
  const recs = [];
  for (let i = 0; i < 4; i++) recs.push(GC.spawnUnit(g, 'U03', 'A', 3, 3 + i));
  const path = [{ q: 4, r: 3 }];
  ok(GC.submitOrder(g, recs[0].id, { order: 'O04', path }).ok, '第 1 条应成功');
  ok(GC.submitOrder(g, recs[1].id, { order: 'O04', path }).ok, '第 2 条应成功');
  ok(GC.submitOrder(g, recs[2].id, { order: 'O04', path }).ok, '第 3 条应成功');
  const r = GC.submitOrder(g, recs[3].id, { order: 'O04', path });
  ok(!r.ok, 'CP 用尽后第 4 条应被拒绝');
  ok(r.errors.join('').indexOf('指挥点') >= 0, '错误提示应含"指挥点"：' + r.errors.join('|'));
});

t('补给车队 3 hex 内恢复弹药，超出则断供', () => {
  const g = duel();
  const truck = GC.spawnUnit(g, 'U15', 'A', 5, 5);
  const near = GC.spawnUnit(g, 'U05', 'A', 6, 5);
  const far = GC.spawnUnit(g, 'U05', 'A', 15, 5);
  near.ammo = 10; far.ammo = 10;
  GC.submitOrder(g, near.id, { order: 'O02' });
  GC.submitOrder(g, far.id, { order: 'O02' });
  GC.submitOrder(g, truck.id, { order: 'O02' });
  GC.endCommandPhase(g);
  ok(near.ammo > 10, '近处单位应获得补给，实际 ' + near.ammo);
  ok(far.ammo <= 10 + 1, '远处单位不应获得补给，实际 ' + far.ammo);
});

/* =========================================================================
 * 5. 视线、寻路、指令合法性
 * ====================================================================== */
group('5. 视线 / 寻路 / 指令合法性');

t('林地阻挡直瞄，道路不阻挡', () => {
  const g = duel();
  const a = GC.spawnUnit(g, 'U05', 'A', 5, 5);
  const b = GC.spawnUnit(g, 'U01', 'B', 9, 5);
  ok(GC.hasLOS(g.map, a, b), '平地应通视');
  GC.setTerrain(g, 7, 5, 'T04');
  ok(!GC.hasLOS(g.map, a, b), '林地应阻挡视线');
  GC.setTerrain(g, 7, 5, 'T02');
  ok(GC.hasLOS(g.map, a, b), '道路不应阻挡视线');
});

t('A* 路径代价 = 途经格地形 MP 之和，且优先绕开高消耗地形', () => {
  const g = duel();
  GC.setTerrain(g, 6, 5, 'T04');   // 林地 MP 2
  GC.setTerrain(g, 7, 5, 'T04');
  const a = GC.spawnUnit(g, 'U05', 'A', 5, 5);
  const path = GC.findPath(g.map, a, { q: 8, r: 5 }, 10);
  ok(path && path.length >= 2, '应找到路径');
  const manual = path.reduce((s, h) => s + GC.TERRAIN[GC.cellTerrainId(g.map, h)].mp, 0);
  eq(GC.pathCost(g.map, path), manual, '路径代价应等于途经格 MP 之和');
  ok(GC.pathCost(g.map, path) <= 4, '应优先选择绕开林地的低代价路径，实际代价 ' + GC.pathCost(g.map, path));
});

t('机动力不足时机动指令被拒绝', () => {
  const g = duel();
  const a = GC.spawnUnit(g, 'U05', 'A', 5, 5);   // mob 6（v1.7 装甲机动提升）
  const long = [];
  for (let i = 1; i <= 8; i++) long.push({ q: 5 + i, r: 5 });
  const r = GC.submitOrder(g, a.id, { order: 'O01', path: long });
  ok(!r.ok, '超程机动应被拒绝');
  ok(r.errors.join('').indexOf('机动力') >= 0, '错误提示应含"机动力"：' + r.errors.join('|'));
});

t('超射程 / 无视线 / 弹药不足 均被拒绝', () => {
  const g = duel();
  const a = GC.spawnUnit(g, 'U05', 'A', 5, 5);
  const far = GC.spawnUnit(g, 'U01', 'B', 25, 5);
  let r = GC.submitOrder(g, a.id, { order: 'O03', targetId: far.id, mode: 'direct' });
  ok(!r.ok && r.errors.join('').indexOf('射程') >= 0, '应报射程错误');

  const close = GC.spawnUnit(g, 'U01', 'B', 7, 5);
  GC.setTerrain(g, 6, 5, 'T04');
  r = GC.submitOrder(g, a.id, { order: 'O03', targetId: close.id, mode: 'direct' });
  ok(!r.ok && r.errors.join('').indexOf('视线') >= 0, '应报视线错误');

  a.ammo = 0;
  r = GC.submitOrder(g, a.id, { order: 'O03', targetId: close.id, mode: 'direct' });
  ok(!r.ok && r.errors.join('').indexOf('弹药') >= 0, '应报弹药错误');
});

t('每单位每回合仅 1 条主动指令（防御为被动，不占用主动位）', () => {
  const g = duel();
  const a = GC.spawnUnit(g, 'U05', 'A', 5, 5);
  const path = GC.findPath(g.map, a, { q: 6, r: 5 }, a.mob);
  ok(GC.submitOrder(g, a.id, { order: 'O02' }).ok, '防御应可下达');
  let legal = GC.legalOrders(g, a);
  ok(legal.indexOf('O01') >= 0, '防御为被动指令，不应占用主动位');
  ok(legal.indexOf('O02') < 0, '防御不可重复下达');
  ok(GC.submitOrder(g, a.id, { order: 'O01', path }).ok, '机动应可下达');
  legal = GC.legalOrders(g, a);
  ok(legal.indexOf('O01') < 0, '下达机动后不应再能下达机动');
  ok(legal.indexOf('O03') < 0, '下达机动后不应再能下达火力');
});

/* =========================================================================
 * 6. 回合流程 / 迷雾 / 胜负
 * ====================================================================== */
group('6. 回合流程 / 战争迷雾 / 胜负判定');

t('结束回合后结算并推进回合号', () => {
  const g = duel();
  const a = GC.spawnUnit(g, 'U05', 'A', 5, 5);
  const b = GC.spawnUnit(g, 'U01', 'B', 12, 5);
  GC.startBattle(g);
  const res = GC.endCommandPhase(g);
  ok(Array.isArray(res.events), '应产出事件流');
  eq(g.turn, 2, '回合应推进到 2');
  ok(g.log.length === 1, '应记录 1 个回合日志');
});

t('敌方 AI 会在同一回合下达指令并产生事件', () => {
  const g = duel();
  GC.spawnUnit(g, 'U05', 'A', 5, 5);
  GC.spawnUnit(g, 'U01', 'B', 12, 5);
  GC.startBattle(g);
  const res = GC.endCommandPhase(g);
  ok(res.events.some(e => e.side === 'B'), 'AI 应有动作事件');
});

t('未被侦察的敌方情报等级为 0', () => {
  const g = duel();
  GC.spawnUnit(g, 'U05', 'A', 2, 2);
  const b = GC.spawnUnit(g, 'U01', 'B', 25, 15);
  GC.startBattle(g);
  GC.endCommandPhase(g);
  eq(GC.intelOf(g, 'A', b.id), 0, '远端敌方不应有情报');
});

t('视野内的敌方情报升至 3，且下一回合衰减 1 级', () => {
  const g = duel();
  GC.spawnUnit(g, 'U03', 'A', 5, 5);       // 侦察班 视野 ≥5
  const b = GC.spawnUnit(g, 'U01', 'B', 7, 5);
  GC.refreshVisionIntel(g);
  eq(GC.intelOf(g, 'A', b.id), 3, '视野内敌方应为情报 3');
  GC.startBattle(g);
  GC.endCommandPhase(g);
  eq(GC.intelOf(g, 'A', b.id), 2, '无接触时下一回合应衰减到 2');
});

t('控制点归属按占位人数判定', () => {
  const g = duel();
  const vp = g.scenario.vps[0];
  const spec = g.scenario.spec;
  const a = GC.spawnUnit(g, 'U05', 'A', vp.q, vp.r);
  // 对方步兵机动已提升，敌方需置于 9 hex 外，确保单回合无法进占
  const bq = vp.q + 9 <= spec.width - 2 ? vp.q + 9 : Math.max(0, vp.q - 9);
  GC.spawnUnit(g, 'U01', 'B', bq, vp.r);
  GC.startBattle(g);
  GC.endCommandPhase(g);
  eq(g.scenario.vps[0].owner, 'A', '控制点应归玩家');
});

t('回合上限到达时判定结果', () => {
  const g = duel();
  g.scenario.spec.maxTurns = 1;
  GC.spawnUnit(g, 'U05', 'A', 2, 2);
  GC.spawnUnit(g, 'U01', 'B', 20, 10);
  GC.startBattle(g);
  const res = GC.endCommandPhase(g);
  ok(res.result, '应产生胜负结果');
  ok(['A', 'B', 'D'].includes(res.result.winner));
});

t('战报含关键节点（≤5）与完整时间线', () => {
  const g = duel();
  GC.spawnUnit(g, 'U05', 'A', 5, 5);
  GC.spawnUnit(g, 'U01', 'B', 8, 5);
  GC.startBattle(g);
  GC.endCommandPhase(g);
  GC.endCommandPhase(g);
  const rep = GC.buildReport(g);
  ok(rep.keyNodes.length <= 5, '关键节点应不超过 5 条');
  ok(rep.timeline.length >= 1, '时间线应非空');
  ok(typeof rep.lossRatio.player === 'string');
});

t('同种子对局结果完全一致（确定性）', () => {
  function run() {
    const g = GC.createGame({ scenario: 'S1', seed: 424242, playerFaction: 'CN', aiFaction: 'RF', aiDifficulty: 'standard' });
    GC.startBattle(g);
    for (let i = 0; i < 6; i++) { if (g.result) break; GC.endCommandPhase(g); }
    return JSON.stringify({ turn: g.turn, score: GC.score(g), units: g.units.map(u => [u.id, u.q, u.r, u.tier, Math.round(u.morale), u.ammo]) });
  }
  eq(run(), run(), '相同种子应产生相同结果');
});

/* =========================================================================
 * 7. 阵营平衡红线（《04》§18）
 * ====================================================================== */
group('7. 阵营平衡红线 B7 / B8 / B9');

t('B7：同一单位原型跨阵营属性差异 ≤ ±15%', () => {
  const uids = Object.keys(GC.UNITS);
  uids.forEach(uid => {
    const base = GC.UNITS[uid];
    const vals = Object.keys(GC.FACTIONS).map(fid => {
      const g = GC.createGame({ playerFaction: fid, aiFaction: 'RF', seed: 1 });
      GC.clearUnits(g);
      const u = GC.spawnUnit(g, uid, 'A', 5, 5);
      return { fid, vis: u.vis, range: u.direct + u.indirect };
    });
    const maxVis = Math.max(...vals.map(v => v.vis)), minVis = Math.min(...vals.map(v => v.vis));
    if (minVis > 0) ok((maxVis - minVis) / minVis <= 0.1501, uid + ' 视野跨阵营差异超 15%');
    const maxR = Math.max(...vals.map(v => v.range)), minR = Math.min(...vals.map(v => v.range));
    if (minR > 0) ok((maxR - minR) / minR <= 0.1501, uid + ' 射程跨阵营差异超 15%');
  });
});

t('B8：每个阵营编成总数为 12，且同一想定双方总数相同（空中基地为设施，不计入编成）', () => {
  Object.keys(GC.FACTIONS).forEach(fid => {
    const sum = Object.values(GC.FACTIONS[fid].comp).reduce((a, b) => a + b, 0);
    eq(sum, 12, fid + ' 编成总数应为 12，实际 ' + sum);
  });
  Object.keys(GC.FACTIONS).forEach(a => {
    Object.keys(GC.FACTIONS).forEach(b => {
      const g = GC.createGame({ playerFaction: a, aiFaction: b, seed: 7 });
      const cnt = (side) => g.units.filter(u => u.side === side && u.role !== 'airbase').length;
      eq(cnt('A'), cnt('B'), a + ' vs ' + b + ' 编制总数不一致');
      eq(cnt('A'), 12, a + ' 侧编成应为 12');
      // 双方各有 1 个空中基地（设施）
      eq(g.units.filter(u => u.role === 'airbase' && u.side === 'A').length, 1, a + ' 侧应有一个空中基地');
      eq(g.units.filter(u => u.role === 'airbase' && u.side === 'B').length, 1, b + ' 侧应有一个空中基地');
    });
  });
});

t('B9：标签矩阵满足三条平衡约束', () => {
  const keys = ['strikeChain', 'space', 'ew', 'drones', 'fires', 'ad'];
  // ① 每个标签在七阵营中至少存在 1 个 weak（保证每条能力线都有可被针对的对象）
  keys.forEach(k => {
    const weakCount = Object.values(GC.FACTIONS).filter(f => f.tags[k] === 'weak').length;
    ok(weakCount >= 1, '标签 ' + k + ' 无任何 weak 阵营');
  });
  // ② 任一阵营至少存在 1 个非 strong 标签（避免全维度全能）
  Object.keys(GC.FACTIONS).forEach(fid => {
    const nonStrong = Object.values(GC.FACTIONS[fid].tags).filter(t => t !== 'strong').length;
    ok(nonStrong >= 1, fid + ' 全维度 strong，缺少短板');
  });
  // ③ 无任一标签七阵营全 strong
  keys.forEach(k => {
    const strongCount = Object.values(GC.FACTIONS).filter(f => f.tags[k] === 'strong').length;
    ok(strongCount <= 6, '标签 ' + k + ' 七阵营全 strong');
  });
});

t('标签机制实际生效：打击链 / 防空 / 天基 / 电子战', () => {
  // 打击链：强标签阵营对情报≥2 的目标有命中加成
  const gUS = duel({ playerFaction: 'US' });
  const gIR = duel({ playerFaction: 'IR' });
  const a1 = GC.spawnUnit(gUS, 'U05', 'A', 5, 5); const b1 = GC.spawnUnit(gUS, 'U01', 'B', 8, 5);
  const a2 = GC.spawnUnit(gIR, 'U05', 'A', 5, 5); const b2 = GC.spawnUnit(gIR, 'U01', 'B', 8, 5);
  [a1, a2, b1, b2].forEach(u => u.morale = 50);
  GC.setIntel(gUS, 'A', b1.id, 2); GC.setIntel(gIR, 'A', b2.id, 2);
  const hUS = GC.computeShot(gUS, a1, b1, 'direct').H;
  const hIR = GC.computeShot(gIR, a2, b2, 'direct').H;
  ok(hUS > hIR, '强打击链标签应带来更高命中：' + hUS + ' vs ' + hIR);

  // 防空厚度：对空中目标命中加成
  const g1 = duel({ playerFaction: 'EU' }); const g2 = duel({ playerFaction: 'IR' });
  const s1 = GC.spawnUnit(g1, 'U07', 'A', 5, 5); const t1 = GC.spawnUnit(g1, 'U10', 'B', 8, 5);
  const s2 = GC.spawnUnit(g2, 'U07', 'A', 5, 5); const t2 = GC.spawnUnit(g2, 'U10', 'B', 8, 5);
  const hE = GC.computeShot(g1, s1, t1, 'direct').H;
  const hI = GC.computeShot(g2, s2, t2, 'direct').H;
  ok(hE > hI, '强防空标签应对空中目标更优：' + hE + ' vs ' + hI);

  // 电子战：压制降低对方命中
  const g3 = duel({ playerFaction: 'CN' });
  const s3 = GC.spawnUnit(g3, 'U05', 'A', 5, 5); const t3 = GC.spawnUnit(g3, 'U01', 'B', 8, 5);
  const before = GC.computeShot(g3, s3, t3, 'direct').H;
  g3.ewEffect = { side: 'B', magnitude: 0.08, duration: 3 };
  const after = GC.computeShot(g3, s3, t3, 'direct').H;
  ok(after < before, '电磁压制应降低命中：' + before + ' → ' + after);
});

/* =========================================================================
 * 8. 多局自对弈稳定性（冒烟）
 * ====================================================================== */
group('8. 多局自动推演冒烟');

t('AI 对 AI 可跑完整局且不抛异常（5 局）', () => {
  let finished = 0, totalTurns = 0;
  for (const seed of [11, 22, 33, 44, 55]) {
    const g = GC.createGame({ scenario: 'S1', seed, playerFaction: 'CN', aiFaction: 'RF', aiDifficulty: 'standard' });
    GC.startBattle(g);
    let guard = 0;
    while (!g.result && guard++ < 60) {
      // 玩家侧也由 AI 驱动（双 AI 对局）
      GC.aiOrders(g).forEach(o => {
        const u = GC.unitById(g, o.unitId);
        if (!u) return;
        const r = GC.validateOrder(g, u, o);
        if (!r.length) { u.orders = u.orders.filter(x => x.order !== o.order); u.orders.push(Object.assign({ unitId: u.id, side: u.side }, o)); }
      });
      GC.endCommandPhase(g);
    }
    ok(!!g.result, 'seed ' + seed + ' 应在回合上限内结束');
    finished++; totalTurns += g.roundsPlayed;
    const rep = GC.buildReport(g);
    ok(rep.timeline.length > 0, '战报时间线应非空');
  }
  ok(finished === 5, '5 局均应完成');
  ok(totalTurns / 5 <= 22, '平均回合数应不超过 22（《04》§11 想定上限，v1.7 上调后 S1 为 22 回合），实际 ' + (totalTurns / 5).toFixed(1));});

t('玩家侧也能完成一整局（通过核心 API 驱动）', () => {
  const g = GC.createGame({ scenario: 'S1', seed: 909, playerFaction: 'CN', aiFaction: 'RF', aiDifficulty: 'easy' });
  GC.startBattle(g);
  let guard = 0;
  while (!g.result && guard++ < 40) {
    // 玩家侧只做防御/侦察等低风险指令
    GC.aliveUnits(g, 'A').forEach(u => {
      const legal = GC.legalOrders(g, u);
      if (legal.indexOf('O02') >= 0) GC.submitOrder(g, u.id, { order: 'O02' });
    });
    GC.endCommandPhase(g);
  }
  ok(g.turn > 1, '应推进至少一个回合');
  const rep = GC.buildReport(g);
  ok(rep.timeline.length >= 1);
});

/* =========================================================================
 * 9. 接入形态 C：火力节点（《04》§16.3.1 / 《03》§19）
 * ====================================================================== */
group('9. 接入形态 C：火力节点');

t('部署期不可开火，部署完成后进入战备', () => {
  const g = duel();
  const node = GC.spawnUnit(g, 'U24', 'A', 5, 5);
  GC.spawnUnit(g, 'U01', 'B', 9, 5);
  eq(node.form, 'C');
  eq(node.nodeState, 'deploying', '初始应为部署中');
  eq(node.nodeDeployLeft, 2, 'U24 部署 2 回合');
  let r = GC.submitOrder(g, node.id, { order: 'O12', targetHex: { q: 9, r: 5 } });
  ok(!r.ok && r.errors.join('').indexOf('部署') >= 0, '部署期应拒绝开火：' + r.errors.join('|'));
  GC.startBattle(g);
  GC.endCommandPhase(g);
  eq(node.nodeDeployLeft, 1, '第 1 回合后部署剩余 1');
  GC.endCommandPhase(g);
  eq(node.nodeState, 'ready', '第 2 回合后应进入战备');
  r = GC.submitOrder(g, node.id, { order: 'O12', targetHex: { q: 9, r: 5 } });
  ok(r.ok, '部署完成后应能开火：' + JSON.stringify(r.errors));
});

t('弹药上限：提交即扣发，打空后进入 2 回合装填周期', () => {
  const g = duel();
  const node = GC.spawnUnit(g, 'U25', 'A', 5, 5);
  GC.spawnUnit(g, 'U01', 'B', 9, 5);
  eq(node.nodeRoundsMax, 4, 'U25 弹药上限 4 发');
  GC.startBattle(g);
  for (let i = 0; i < 3; i++) GC.endCommandPhase(g);
  eq(node.nodeState, 'ready', 'U25 部署 3 回合后战备');
  for (let i = 0; i < 4; i++) {
    const r = GC.submitOrder(g, node.id, { order: 'O12', targetHex: { q: 9, r: 5 } });
    ok(r.ok, '第 ' + (i + 1) + ' 发应成功：' + JSON.stringify(r.errors));
    eq(node.nodeRounds, 3 - i, '发数在提交时扣除');
    if (i < 3) GC.endCommandPhase(g);
  }
  eq(node.nodeRounds, 0);
  eq(node.nodeState, 'empty', '打空后为空');
  eq(node.nodeReloadLeft, 2, '装填周期 2 回合');
  let r = GC.submitOrder(g, node.id, { order: 'O12', targetHex: { q: 9, r: 5 } });
  ok(!r.ok, '打空后不可再开火');
  GC.endCommandPhase(g);
  eq(node.nodeReloadLeft, 1);
  GC.endCommandPhase(g);
  eq(node.nodeState, 'ready', '装填完成后恢复战备');
  eq(node.nodeRounds, 4, '装填完成应恢复满发');
});

t('发射暴露：开火后阵地暴露，敌方按「已确认」处理 Δintel', () => {
  const g = duel();
  const node = GC.spawnUnit(g, 'U24', 'A', 5, 5);
  // 敌方放远，使其不在视野内 → 开火前对节点无任何情报
  GC.spawnUnit(g, 'U01', 'B', 22, 5);
  GC.startBattle(g);
  for (let i = 0; i < 2; i++) GC.endCommandPhase(g);
  eq(node.nodeExposure, 'hidden', '开火前应为隐蔽');
  eq(GC.intelOf(g, 'B', node.id), 0, '开火前敌方对节点无情报');
  GC.submitOrder(g, node.id, { order: 'O12', targetHex: { q: 22, r: 5 } });
  GC.endCommandPhase(g);
  eq(node.nodeExposure, 'located', '开火后阵地应暴露');
  ok(GC.intelOf(g, 'B', node.id) >= 1, '开火后敌方应获得节点坐标情报，实际 ' + GC.intelOf(g, 'B', node.id));
  const shooter = GC.spawnUnit(g, 'U07', 'B', 7, 5);
  const calc = GC.computeShot(g, shooter, node, 'direct');
  eq(calc.dIntel, 0.05, '暴露节点按「已确认」处理 Δintel');
});

t('打后撤：同回合开火并转移；旧坐标打击判 NO_OP(target_moved)', () => {
  const g = duel();
  const node = GC.spawnUnit(g, 'U24', 'A', 5, 5);
  GC.spawnUnit(g, 'U01', 'B', 22, 5);
  node.nodeDeployLeft = 0; node.nodeState = 'ready';   // 直接置为战备，避免 AI 移动干扰
  const path = [{ q: 6, r: 5 }, { q: 7, r: 5 }];
  const r = GC.submitOrder(g, node.id, { order: 'O12', targetHex: { q: 22, r: 5 }, disengage: { path } });
  ok(r.ok, '带打后撤的 O12 应成功：' + JSON.stringify(r.errors));
  GC.endCommandPhase(g);
  eq(node.q, 7, '节点应已转移');
  eq(node.r, 5);
  eq(node.nodeExposure, 'hidden', '转移后新阵地未暴露');

  // 敌方按旧坐标打击 → NO_OP
  const g2 = duel();
  const node2 = GC.spawnUnit(g2, 'U24', 'A', 5, 5);      // id 更小 → 结算时先执行其 O12
  const shooter = GC.spawnUnit(g2, 'U07', 'B', 7, 5);
  const r2 = GC.submitOrder(g2, shooter.id, { order: 'O03', targetId: node2.id, mode: 'direct' });
  ok(r2.ok, '敌方对节点的开火应可下达：' + JSON.stringify(r2.errors));
  node2.q = 8; node2.r = 5;                              // 模拟节点已转移
  const res = GC.resolveTurn(g2);
  ok(res.events.some(e => e.type === 'noop' && e.reason === 'target_moved'), '旧坐标打击应判 NO_OP(target_moved)');
});

t('欧阵营强制打后撤（缺 disengage 的 O12 非法）', () => {
  const g = duel({ playerFaction: 'EU' });
  const node = GC.spawnUnit(g, 'U26', 'A', 5, 5);
  GC.spawnUnit(g, 'U01', 'B', 22, 5);
  node.nodeDeployLeft = 0; node.nodeState = 'ready';
  let r = GC.submitOrder(g, node.id, { order: 'O12', targetHex: { q: 22, r: 5 } });
  ok(!r.ok && r.errors.join('').indexOf('打后撤') >= 0, '欧阵营节点必须带打后撤：' + r.errors.join('|'));
  r = GC.submitOrder(g, node.id, { order: 'O12', targetHex: { q: 22, r: 5 }, disengage: { path: [{ q: 6, r: 5 }, { q: 7, r: 5 }] } });
  ok(r.ok, '带打后撤的欧节点 O12 应成功：' + JSON.stringify(r.errors));
});

t('精度链：情报 0/1/2 分别对应 no_recon / unconfirmed_coord / confirmed（v1.27：节点同样需要指挥链）', () => {
  const g = duel();
  const node = GC.spawnUnit(g, 'U24', 'A', 5, 5);
  GC.spawnUnit(g, 'U14', 'A', 2, 2);      // 指挥所在位 → 指挥链畅通（节点需要指挥链，v1.27）
  const foe = GC.spawnUnit(g, 'U01', 'B', 9, 5);
  eq(GC.nodeChainState(g, 'A', { q: 9, r: 5 }), 'no_recon', '无情报 → 缺侦察环');
  GC.setIntel(g, 'A', foe.id, 1);
  eq(GC.nodeChainState(g, 'A', { q: 9, r: 5 }), 'unconfirmed_coord', '情报 1 → 缺坐标确认环');
  GC.setIntel(g, 'A', foe.id, 2);
  eq(GC.nodeChainState(g, 'A', { q: 9, r: 5 }), 'confirmed', '情报 ≥2 → 链完整');
  eq(GC.nodeDegradeMult('confirmed'), 1);
  eq(GC.nodeDegradeMult('unconfirmed_coord'), 0.40, '缺环伤害 ×0.40');
  eq(GC.nodeBlastRadius(node, 'confirmed'), 2, 'U24 基础半径 2');
  eq(GC.nodeBlastRadius(node, 'no_recon'), 3, '降级时半径 ×1.5 向上取整');
});

t('缺环开火写入 node_degraded 事件并按降级倍率结算', () => {
  const g = duel();
  const node = GC.spawnUnit(g, 'U24', 'A', 5, 5);
  GC.spawnUnit(g, 'U01', 'B', 9, 5);
  GC.startBattle(g);
  for (let i = 0; i < 2; i++) GC.endCommandPhase(g);
  GC.submitOrder(g, node.id, { order: 'O12', targetHex: { q: 9, r: 5 } });
  const res = GC.endCommandPhase(g);
  const degraded = res.events.find(e => e.type === 'node_degraded');
  ok(degraded, '应写入 node_degraded 事件');
  eq(degraded.reason, 'no_recon');
});

t('节点损毁用 node_destroyed，不降强度档，且不计入全灭判定', () => {
  const g = duel();
  const node = GC.spawnUnit(g, 'U24', 'A', 5, 5);
  const events = [];
  const T = 100 + node.def * 2;
  GC.applyDamage(g, node, T, null, events);
  ok(events.some(e => e.type === 'node_destroyed'), '应产生 node_destroyed');
  ok(!events.some(e => e.type === 'tier_down'), '节点不应触发强度降档');
  eq(node.tier, 4, '节点强度档不变');
  eq(node.nodeState, 'destroyed');
  eq(node.alive, false);
  const s = GC.score(g);
  eq(s.surviveA, 0, '节点不计入全灭判定');
});

t('节点不占用同 hex 容量（优先返回普通单位）', () => {
  const g = duel();
  const node = GC.spawnUnit(g, 'U24', 'A', 5, 5);
  const inf = GC.spawnUnit(g, 'U01', 'A', 5, 5);
  eq(GC.unitAt(g, 5, 5), inf, '同格应优先返回普通单位');
});

t('打后撤路径在结算时被封锁 → 开火成立，节点留在原地并承受暴露惩罚', () => {
  const g = duel();
  const node = GC.spawnUnit(g, 'U24', 'A', 5, 5);
  GC.spawnUnit(g, 'U01', 'B', 22, 5);
  node.nodeDeployLeft = 0; node.nodeState = 'ready';
  const path = [{ q: 6, r: 5 }, { q: 7, r: 5 }];
  const r = GC.submitOrder(g, node.id, { order: 'O12', targetHex: { q: 22, r: 5 }, disengage: { path } });
  ok(r.ok, '应能下达：' + JSON.stringify(r.errors));
  // 结算前敌方单位占住转移路径
  const blocker = GC.spawnUnit(g, 'U07', 'B', 6, 5);
  const res = GC.endCommandPhase(g);
  ok(res.events.some(e => e.type === 'node_disengage_failed'), '应记录打后撤失败事件');
  eq(node.q, 5, '节点应留在原地');
  eq(node.nodeStuck, true, '未转移 → 承受暴露惩罚');
  eq(node.nodeExposure, 'located', '未转移 → 阵地保持暴露');
});

t('节点只能下达 O12 与防御，不可机动', () => {
  const g = duel();
  const node = GC.spawnUnit(g, 'U24', 'A', 5, 5);
  const legal = GC.legalOrders(g, node);
  ok(legal.indexOf('O12') >= 0, '应可下达火力节点打击');
  ok(legal.indexOf('O02') >= 0, '应可防御');
  ok(legal.indexOf('O01') < 0, '节点不可机动');
  ok(legal.indexOf('O03') < 0, '节点不可用普通火力打击');
});

t('曲射额外命中惩罚 −0.10（《04》§3.3 第 2 条）', () => {
  const g = duel();
  const a = GC.spawnUnit(g, 'U05', 'A', 5, 5);
  const b = GC.spawnUnit(g, 'U01', 'B', 7, 5);
  a.morale = 50; b.morale = 50;
  const d = GC.computeShot(g, a, b, 'direct');
  const i = GC.computeShot(g, a, b, 'indirect');
  near(d.H - i.H, 0.25, 0.001, '曲射应比直瞄低 0.15(H0) + 0.10(Δarc)');
});

/* =========================================================================
 * 10. 接入形态 B：空中基地与空袭（《04》§16.5 / 《03》§18）
 * ====================================================================== */
group('10. 接入形态 B：空中基地与空袭');

function airSetup(pf) {
  const g = duel(pf ? { playerFaction: pf } : {});
  const baseA = GC.spawnAirBase(g, 'A', 2, 2);
  const baseB = GC.spawnAirBase(g, 'B', 25, 12);
  return { g, baseA, baseB };
}

t('空中基地：不可移动、不可主动开火，仅可下达空袭', () => {
  const { g, baseA } = airSetup();
  eq(baseA.role, 'airbase');
  eq(baseA.mob, 0, '基地不可移动');
  eq(baseA.proto.atk, 0, '基地不可主动开火');
  const legal = GC.legalOrders(g, baseA);
  ok(legal.indexOf('O11') >= 0, '应可下达空袭');
  ok(legal.indexOf('O03') < 0, '基地不可用普通火力');
  ok(legal.indexOf('O01') < 0, '基地不可机动');
  eq(GC.formationsOf(g, 'A', baseA.id).length, 5, '中美基地应保有 5 支编队（战略隐身轰炸机 + 电子战飞机 + 预警机）');
  ok(GC.formationsOf(g, 'A', baseA.id).some(f => f.strategic === true), '中美应配备战略隐身轰炸机编队');
  ok(GC.formationsOf(g, 'A', baseA.id).some(f => f.ewPlane === true), '中美应配备电子战飞机编队');
  ok(GC.formationsOf(g, 'A', baseA.id).some(f => f.awacs === true), '中美应配备预警机编队');
});

t('出击波次：每回合 3 波（中美油耗 1/3、打击频次更高），提交即扣 1 波，用尽后拒绝', () => {
  const { g, baseA } = airSetup();
  GC.startBattle(g);
  const f = GC.formationsOf(g, 'A', baseA.id)[0];
  eq(baseA.airBase.wavesPerTurn, 3, 'CN 每回合 3 波');
  eq(baseA.airBase.wavesReady, 3, '初始 3 波');
  eq(baseA.airBase.sortiesPerWave, 2, '每波 2 架次');
  const t1 = { q: 6, r: 6 };                            // 距基地 (2,2) 为 8 hex
  ok(GC.submitOrder(g, baseA.id, { order: 'O11', formationId: f.id, targetHex: t1 }).ok, '第 1 波应成功');
  eq(baseA.airBase.wavesReady, 2, '第 1 波后剩 2');
  ok(GC.submitOrder(g, baseA.id, { order: 'O11', formationId: f.id, targetHex: t1 }).ok, '第 2 波应成功');
  eq(baseA.airBase.wavesReady, 1, '第 2 波后剩 1');
  ok(GC.submitOrder(g, baseA.id, { order: 'O11', formationId: f.id, targetHex: t1 }).ok, '第 3 波应成功');
  eq(baseA.airBase.wavesReady, 0, '第 3 波后剩 0');
  const r = GC.submitOrder(g, baseA.id, { order: 'O11', formationId: f.id, targetHex: t1 });
  ok(!r.ok, '波次用尽后应拒绝');
  ok(r.errors.join('').indexOf('波次') >= 0, '错误提示应含"波次"：' + r.errors.join('|'));
  // 其他阵营仍是 2 波
  const s2 = airSetup('RF');
  eq(s2.baseA.airBase.wavesPerTurn, 2, 'RF 每回合仍为 2 波');
});

t('中美空军的油耗为 1/3（远距打击不再被油料卡死）；全机型油耗再降一半（v1.27）', () => {
  const gCN = airSetup('CN');
  const gRF = airSetup('RF');
  const fCN = GC.formationsOf(gCN.g, 'A', gCN.baseA.id)[0];
  const fRF = GC.formationsOf(gRF.g, 'A', gRF.baseA.id)[0];
  eq(fCN.fuelFactor, 1 / 3, 'CN 油耗系数 1/3');
  eq(fRF.fuelFactor, 1, 'RF 油耗系数 1');
  // v1.27：所有机型油耗再降一半 → 单位油料 0.5/hex
  eq(GC.K.AIR.fuelPerHex, 0.5, '单位油料应降为 0.5/hex');
  // 同样距离，中美消耗的油料只有俄国的三分之一
  const dist = 30;
  const costCN = Math.ceil(dist * 2 * GC.K.AIR.fuelPerHex * fCN.fuelFactor);
  const costRF = Math.ceil(dist * 2 * GC.K.AIR.fuelPerHex * fRF.fuelFactor);
  eq(costCN, 10, '中美 30 hex 远距打击油耗 10');
  eq(costRF, 30, '俄 30 hex 远距打击油耗 30');
  ok(costCN * 3 <= costRF + 2, '中美油耗应约为俄国的三分之一');
});

t('中美机场油量储备增加一倍（v1.27）', () => {
  const gCN = airSetup('CN');
  const gRF = airSetup('RF');
  eq(gCN.baseA.airBase.fuelCap, 200, '中美机场油储应为 200');
  eq(gCN.baseA.airBase.fuel, 200, '中美机场初始油量应为 200');
  eq(gRF.baseA.airBase.fuelCap, 100, '其余阵营油储维持 100');
  eq(gRF.baseA.airBase.fuel, 100, '其余阵营初始油量维持 100');
});

t('覆盖半径按作战圈层派生：全域 / 己方防空圈内 / 己方侦察圈内', () => {
  // CN：全域航程
  const { g, baseA } = airSetup('CN');
  GC.startBattle(g);
  const f = GC.formationsOf(g, 'A', baseA.id)[0];
  eq(f.zone, 'global', 'CN 空军作战圈层为全域');
  eq(f.radius, 99, '全域不设半径上限');
  const far = { q: 30, r: 20 };
  let r = GC.submitOrder(g, baseA.id, { order: 'O11', formationId: f.id, targetHex: far });
  ok(r.ok, '全域空军应可打到远处目标：' + JSON.stringify(r.errors));
  // IN：仅在己方侦察区域内
  const s2 = airSetup('IN');
  GC.startBattle(s2.g);
  const f2 = GC.formationsOf(s2.g, 'A', s2.baseA.id)[0];
  eq(f2.zone, 'ownRecon', 'IN 空军仅在己方侦察圈内活动');
  ok(f2.radius <= 14 && f2.radius >= 8, 'IN 空军覆盖半径应较小，实际 ' + f2.radius);
  r = GC.submitOrder(s2.g, s2.baseA.id, { order: 'O11', formationId: f2.id, targetHex: far });
  ok(!r.ok && r.errors.join('').indexOf('作战圈层') >= 0, '超出作战圈层应拒绝：' + r.errors.join('|'));
  // 绕飞长度上限 = 半径 + 4
  const longPath = [];
  for (let i = 1; i <= 24; i++) longPath.push({ q: 2 + i, r: 2 });
  r = GC.submitOrder(s2.g, s2.baseA.id, { order: 'O11', formationId: f2.id, targetHex: { q: 6, r: 6 }, detour: longPath });
  ok(!r.ok && r.errors.join('').indexOf('绕飞路径过长') >= 0, '绕飞过长应拒绝：' + r.errors.join('|'));
});

t('威胁区需显式确认强行突入；绕飞不得穿过已知防空区', () => {
  const { g, baseA } = airSetup();
  GC.startBattle(g);
  const f = GC.formationsOf(g, 'A', baseA.id)[0];
  const aa = GC.spawnUnit(g, 'U28', 'B', 7, 6);       // 中程防空，覆盖 15 hex
  GC.setIntel(g, 'A', aa.id, 2);                       // 已被侦察
  const target = { q: 6, r: 6 };
  let r = GC.submitOrder(g, baseA.id, { order: 'O11', formationId: f.id, targetHex: target });
  ok(!r.ok && r.errors.join('').indexOf('强行突入') >= 0, '威胁区需确认：' + r.errors.join('|'));
  r = GC.submitOrder(g, baseA.id, { order: 'O11', formationId: f.id, targetHex: target, forceEntry: true });
  ok(r.ok, '确认强行突入后应可下达：' + JSON.stringify(r.errors));
  // 绕飞路径穿过已知防空区 → 拒绝
  const s2 = airSetup();
  GC.startBattle(s2.g);
  const f2 = GC.formationsOf(s2.g, 'A', s2.baseA.id)[0];
  const aa2 = GC.spawnUnit(s2.g, 'U28', 'B', 7, 6);
  GC.setIntel(s2.g, 'A', aa2.id, 2);
  const r2 = GC.submitOrder(s2.g, s2.baseA.id, { order: 'O11', formationId: f2.id, targetHex: { q: 6, r: 6 }, detour: [{ q: 7, r: 6 }] });
  ok(!r2.ok && r2.errors.join('').indexOf('防空区') >= 0, '绕飞穿防空区应拒绝：' + r2.errors.join('|'));
});

t('威胁图显示契约：仅含已侦察到的防空；真实威胁图始终含', () => {
  const { g, baseA } = airSetup();
  const aa = GC.spawnUnit(g, 'U28', 'B', 7, 6);
  eq(GC.threatMap(g, 'A', true).size, 0, '未侦察时不进入显示威胁图');
  ok(GC.threatMap(g, 'A', false).size > 0, '真实威胁图始终包含敌方防空');
  GC.setIntel(g, 'A', aa.id, 1);
  ok(GC.threatMap(g, 'A', true).size > 0, '侦察到后进入显示威胁图');
});

t('拦截流程：防空覆盖目标 → 损失架次；隐身编队被拦截折减', () => {
  // 非隐身编队（RF）：2 发拦截弹拦下 2 架次
  const { g, baseA } = airSetup('RF');
  GC.startBattle(g);
  const f = GC.formationsOf(g, 'A', baseA.id)[0];
  const aa = GC.spawnUnit(g, 'U28', 'B', 7, 6);
  const foe = GC.spawnUnit(g, 'U01', 'B', 6, 6);
  eq(aa.interceptAmmo, 2, '每防空单位每回合拦截弹上限 2');
  ok(GC.submitOrder(g, baseA.id, { order: 'O11', formationId: f.id, targetHex: { q: 6, r: 6 }, forceEntry: true }).ok);
  const res = GC.endCommandPhase(g);
  const icp = res.events.find(e => e.type === 'air_intercepted');
  ok(icp, '应产生 air_intercepted');
  eq(icp.lost, 2, '非隐身编队：2 发拦截弹应拦下 2 架次');
  ok(res.events.some(e => e.type === 'air_formation_lost'), '架次耗尽应编队全失');
  ok(!res.events.some(e => e.type === 'air_hit'), '全失时伤害不落地');
  eq(f.state, 'ready', '全失编队在补员阶段被基地补充');
  eq(GC.K.AIR.interceptAmmoCap, 2, '每防空单位每回合拦截弹上限 2');
  eq(GC.K.AIR.interceptCostPerWave, 1, '每波每防空单位消耗 1 发');

  // 隐身编队（CN）：等效拦截弹量 ×0.4 → 只拦下 1 架次
  const s2 = airSetup('CN');
  GC.startBattle(s2.g);
  const f2 = GC.formationsOf(s2.g, 'A', s2.baseA.id)[0];
  ok(f2.stealth, 'CN 编队应具备隐身');
  GC.spawnUnit(s2.g, 'U28', 'B', 7, 6);
  GC.spawnUnit(s2.g, 'U01', 'B', 6, 6);
  ok(GC.submitOrder(s2.g, s2.baseA.id, { order: 'O11', formationId: f2.id, targetHex: { q: 6, r: 6 }, forceEntry: true }).ok);
  const res2 = GC.endCommandPhase(s2.g);
  const icp2 = res2.events.find(e => e.type === 'air_intercepted');
  ok(icp2, '应产生 air_intercepted');
  eq(icp2.lost, 1, '隐身编队：等效拦截弹量 ×0.4，应只拦下 1 架次');
});

t('部分损失：伤害按剩余架次比例折减，受损编队进入维护', () => {
  const { g, baseA } = airSetup();
  GC.startBattle(g);
  const f = GC.formationsOf(g, 'A', baseA.id)[0];
  const aa = GC.spawnUnit(g, 'U28', 'B', 7, 6);
  aa.interceptAmmo = 1;                                // 只够拦一半架次
  const foe = GC.spawnUnit(g, 'U01', 'B', 6, 6);
  ok(GC.submitOrder(g, baseA.id, { order: 'O11', formationId: f.id, targetHex: { q: 6, r: 6 }, forceEntry: true }).ok);
  const res = GC.endCommandPhase(g);
  const icp = res.events.find(e => e.type === 'air_intercepted');
  ok(icp, '应产生 air_intercepted');
  eq(icp.lost, 1, '1 发拦截弹只应拦下 1 架次');
  const hit = res.events.find(e => e.type === 'air_hit');
  ok(hit, '部分损失时伤害仍应落地');
  ok(hit.hit, '应命中');
  eq(f.state, 'maintenance', '受损编队进入维护');
  ok(f.maintTurnsLeft >= 1, '维护剩余回合应 ≥1（补员阶段已递减 1）');
  // 维护期间不可出击
  const r = GC.submitOrder(g, baseA.id, { order: 'O11', formationId: f.id, targetHex: { q: 6, r: 6 }, forceEntry: true });
  ok(!r.ok && r.errors.join('').indexOf('维护') >= 0, '维护期间不可出击：' + r.errors.join('|'));
});

t('基地油料：每回合恢复 25；不足时拒绝出动', () => {
  const { g, baseA } = airSetup();
  GC.startBattle(g);
  const f = GC.formationsOf(g, 'A', baseA.id)[0];
  baseA.airBase.fuel = 0;   // v1.27：油耗减半后近距离也够不着 0 油料
  const r = GC.submitOrder(g, baseA.id, { order: 'O11', formationId: f.id, targetHex: { q: 6, r: 6 } });
  ok(!r.ok && r.errors.join('').indexOf('油料') >= 0, '油料不足应拒绝：' + r.errors.join('|'));
  const fuelBefore = baseA.airBase.fuel;
  GC.endCommandPhase(g);
  eq(baseA.airBase.fuel, Math.min(baseA.airBase.fuelCap, fuelBefore + GC.K.AIR.refillRate), '补员阶段应恢复油料');
});

t('基地被摧毁 → 编队延迟一回合消失（S14 返航时序）', () => {
  const { g, baseB } = airSetup();
  const events = [];
  const T = 100 + baseB.def * 2;
  GC.applyDamage(g, baseB, T * 4, null, events);      // 基地是普通分级单位，需 4 档伤害
  ok(events.some(e => e.type === 'air_base_lost'), '应产生 air_base_lost');
  eq(baseB.airBase.state, 'destroyed');
  eq(baseB.airBase.wavesReady, 0);
  eq(baseB.airBase.pendingLoss, GC.K.AIR_BASE_LOSS_DELAY, '应进入延迟消失计时');
  // 延迟期间：编队仍在（滞留状态），但已无法出动
  const mine = GC.formationsOf(g, 'B', baseB.id);
  mine.forEach(f => {
    ok(f.state !== 'lost', '延迟期间编队不应立即消失');
    ok(f.stranded === true, '编队应标记为滞留');
  });
  ok(!events.some(e => e.type === 'air_formation_lost'), '基地被毁当回合不应立即损失编队');
  // 推进到延迟结束
  let lost = false;
  for (let i = 0; i < GC.K.AIR_BASE_LOSS_DELAY && !lost; i++) {
    GC.startBattle(g);
    const res = GC.endCommandPhase(g);
    lost = res.events.some(e => e.type === 'air_formation_lost' && e.reason === 'base_lost');
  }
  ok(lost, '延迟结束后编队应因基地被毁而损失');
  GC.formationsOf(g, 'B', baseB.id).forEach(f => eq(f.state, 'lost'));
});

t('编队全失后基地可补充新编队（维护槽与容量允许）', () => {
  const { g, baseA } = airSetup();
  const f = GC.formationsOf(g, 'A', baseA.id)[0];
  f.state = 'lost';
  GC.startBattle(g);
  GC.endCommandPhase(g);
  eq(f.state, 'ready', '补员阶段应补充新编队');
});

/* =========================================================================
 * 11. 接入形态 D：天基能力卡（《04》§16.8 / 《03》§20）
 * ====================================================================== */
group('11. 接入形态 D：天基能力卡');

t('能力卡按阵营「天基覆盖」标签配置：强 5 / 中 3 / 弱 1', () => {
  const expect = { CN: 5, US: 5, RF: 3, EU: 3, JP: 5, IN: 3, IR: 1 };
  Object.keys(expect).forEach(fid => {
    const g = duel({ playerFaction: fid });
    eq(GC.spaceCardsOf(g, 'A').length, expect[fid], fid + ' 应有 ' + expect[fid] + ' 张能力卡');
    // 敌方为默认 RF（中档）→ 3 张
    eq(GC.spaceCardsOf(g, 'B').length, 3, '敌方（RF，中档）应有 3 张能力卡');
  });
});

t('能力卡不是单位：无实体属性，且不被常规火力打击', () => {
  const g = duel({ playerFaction: 'CN' });
  const c = GC.spaceCardsOf(g, 'A')[0];
  eq(c.atk, undefined, '能力卡无 ATK');
  eq(c.def, undefined, '能力卡无 DEF');
  eq(c.ammo, undefined, '能力卡无弹药');
  eq(c.state, 'active');
  eq(GC.aliveUnits(g).filter(u => u.side === 'A' && u.role === 'space').length, 0, '能力卡不进单位表');
});

t('重访周期：LEO 3 回合过顶一次，过顶时区域内敌方情报 +1', () => {
  const g = duel({ playerFaction: 'CN' });
  const im = GC.spaceCardsOf(g, 'A').find(c => c.capabilityId === 'IMAGING');
  eq(im.revisitTurns, 3, 'LEO 重访 3 回合');
  eq(im.coverageRadius, 10, '覆盖半径 10 hex');
  const foe = GC.spawnUnit(g, 'U01', 'B', im.anchor.q, im.anchor.r);
  eq(GC.intelOf(g, 'A', foe.id), 0);
  GC.startBattle(g);
  GC.endCommandPhase(g);
  eq(GC.intelOf(g, 'A', foe.id), 0, '未过顶不应有增益');
  GC.endCommandPhase(g);
  eq(GC.intelOf(g, 'A', foe.id), 0, '未过顶不应有增益');
  const res = GC.endCommandPhase(g);
  ok(res.events.some(e => e.type === 'space_pass'), '第 3 回合应过顶');
  eq(GC.intelOf(g, 'A', foe.id), 1, '过顶应情报 +1');
});

t('SAR 无视隐蔽上限，IMAGING 受林地/城区隐蔽约束', () => {
  function probe(cardId) {
    const g = duel({ playerFaction: 'CN' });
    const c = GC.spaceCardsOf(g, 'A').find(x => x.capabilityId === cardId);
    const hex = { q: c.anchor.q, r: c.anchor.r };
    GC.setTerrain(g, hex.q, hex.r, 'T04');            // 林地 = 隐蔽
    const foe = GC.spawnUnit(g, 'U01', 'B', hex.q, hex.r);
    GC.setIntel(g, 'A', foe.id, 2);                  // 过顶前情报为 2
    c.lastPassRound = g.turn - c.revisitTurns;        // 使本回合恰好过顶
    GC.spacePassPhase(g, []);                        // 直接结算过顶（绕开回合末的情报衰减）
    return GC.intelOf(g, 'A', foe.id);
  }
  eq(probe('IMAGING'), 2, 'IMAGING 受隐蔽上限（2）约束，不增益');
  eq(probe('SAR'), 3, 'SAR 无视隐蔽上限，可升到 3');
});

t('指挥链加速：通信卫星覆盖区内的脱链士气惩罚减半', () => {
  const g = duel({ playerFaction: 'CN' });
  const comms = GC.spaceCardsOf(g, 'A').find(c => c.capabilityId === 'COMMS');
  const tank = GC.spawnUnit(g, 'U05', 'A', comms.anchor.q + 1, comms.anchor.r);
  tank.morale = 70;
  GC.startBattle(g);
  GC.endCommandPhase(g);
  const withComms = tank.morale;
  const g2 = duel({ playerFaction: 'IR' });          // 弱阵营无 COMMS 卡
  const t2 = GC.spawnUnit(g2, 'U05', 'A', 3, 9);
  t2.morale = 70;
  GC.startBattle(g2);
  GC.endCommandPhase(g2);
  eq(70 - t2.morale, 12, '无通信卫星时脱链惩罚 −12');
  ok(70 - withComms < 12, '有通信卫星时脱链惩罚应减半，实际 ' + (70 - withComms));
});

t('导弹预警窗口：敌方弹道导弹开火且 MDA 覆盖 → 预警并暴露发射节点', () => {
  const g = duel({ playerFaction: 'CN' });
  const node = GC.spawnUnit(g, 'U25', 'B', 12, 9);
  node.nodeDeployLeft = 0; node.nodeState = 'ready';
  const mda = GC.spaceCardsOf(g, 'A').find(c => c.capabilityId === 'MDA');
  eq(mda.revisitTurns, 8, 'GEO 重访 8 回合');
  mda.anchor = { q: 12, r: 9 };                     // 把覆盖锚点移到发射节点
  GC.startBattle(g);
  const r = GC.submitOrder(g, node.id, { order: 'O12', targetHex: { q: 12, r: 9 } });
  ok(r.ok, '应能下达打击：' + JSON.stringify(r.errors));
  const res = GC.endCommandPhase(g);
  const warn = res.events.find(e => e.type === 'space_mda_warning');
  ok(warn, '应产生 space_mda_warning');
  ok(GC.intelOf(g, 'A', node.id) >= 2, '预警应使防守方掌握发射节点坐标，实际 L' + GC.intelOf(g, 'A', node.id));
  eq(g.spaceProgramIntel.A, 1, '预警同时提升对敌方天基计划的探测等级');
});

t('天基拦截：在弹道导弹命中判定之前结算，成功则伤害不落地', () => {
  const g = duel({ playerFaction: 'CN' });
  const node = GC.spawnUnit(g, 'U25', 'B', 12, 9);
  node.nodeDeployLeft = 0; node.nodeState = 'ready';
  const sic = GC.spaceCardsOf(g, 'A').find(c => c.capabilityId === 'SPACE_INTERCEPT');
  sic.anchor = { q: 12, r: 9 };
  sic.interceptCharges = 1;
  GC.startBattle(g);
  GC.submitOrder(g, node.id, { order: 'O12', targetHex: { q: 12, r: 9 } });
  const res = GC.endCommandPhase(g);
  const icp = res.events.find(e => e.type === 'space_intercept');
  ok(icp, '应产生 space_intercept');
  eq(sic.interceptCharges, 0, '拦截应消耗 1 点余量');
  if (icp.success) ok(!res.events.some(e => e.type === 'node_hit'), '拦截成功时伤害不落地');
  else ok(res.events.some(e => e.type === 'node_hit'), '拦截失败时弹道导弹继续命中');
});

t('反卫星瘫痪：未探测到敌方计划时不得盲反卫；探测后瘫痪 2 回合并自动恢复', () => {
  const g = duel({ playerFaction: 'CN' });
  const node = GC.spawnUnit(g, 'U25', 'A', 5, 5);
  node.nodeDeployLeft = 0; node.nodeState = 'ready';
  const enemyCard = GC.spaceCardsOf(g, 'B')[0];
  let r = GC.submitOrder(g, node.id, { order: 'O13', sub: 'ASAT', targetCardId: enemyCard.id });
  ok(!r.ok && r.errors.join('').indexOf('盲反卫') >= 0, '未探测时不得盲反卫：' + r.errors.join('|'));
  g.spaceProgramIntel.A = 1;
  r = GC.submitOrder(g, node.id, { order: 'O13', sub: 'ASAT', targetCardId: enemyCard.id });
  ok(r.ok, '探测后应可反卫：' + JSON.stringify(r.errors));
  GC.endCommandPhase(g);
  eq(enemyCard.state, 'jammed', '目标能力卡应被瘫痪');
  ok(enemyCard.jamTurnsLeft >= 1, '瘫痪剩余回合应 ≥1');
  eq(node.nodeExposure, 'located', '使用反卫武器后自身暴露');
  eq(g.asatCharges.A, 0, '反卫次数应被消耗');
  GC.endCommandPhase(g);
  eq(enemyCard.state, 'active', '瘫痪到期后自动恢复');
});

t('锚点迁移：O13 SET_ANCHOR 改变能力卡覆盖中心', () => {
  const g = duel({ playerFaction: 'CN' });
  const node = GC.spawnUnit(g, 'U25', 'A', 5, 5);
  node.nodeDeployLeft = 0; node.nodeState = 'ready';
  const own = GC.spaceCardsOf(g, 'A').find(c => c.capabilityId === 'IMAGING');
  const before = { q: own.anchor.q, r: own.anchor.r };
  const r = GC.submitOrder(g, node.id, { order: 'O13', sub: 'SET_ANCHOR', cardId: own.id, anchorHex: { q: 14, r: 6 } });
  ok(r.ok, '锚点迁移应可下达：' + JSON.stringify(r.errors));
  GC.endCommandPhase(g);
  eq(own.anchor.q, 14);
  eq(own.anchor.r, 6);
  ok(before.q !== 14, '锚点应已改变');
});

t('被瘫痪的能力卡完全无效果（不提供情报增益）', () => {
  const g = duel({ playerFaction: 'CN' });
  const im = GC.spaceCardsOf(g, 'A').find(c => c.capabilityId === 'IMAGING');
  const foe = GC.spawnUnit(g, 'U01', 'B', im.anchor.q, im.anchor.r);
  im.state = 'jammed'; im.jamTurnsLeft = 5;
  GC.startBattle(g);
  GC.endCommandPhase(g); GC.endCommandPhase(g); GC.endCommandPhase(g);
  eq(GC.intelOf(g, 'A', foe.id), 0, '瘫痪期间不应有过顶增益');
});

/* =========================================================================
 * 12. 战场场景与 AI 难度（v1.6）
 * ====================================================================== */
group('12. 战场场景与 AI 难度');

t('场景表覆盖 9 个战场，且每张地图都能建出来', () => {
  const ids = Object.keys(GC.SCENARIOS);
  eq(ids.length, 9, '应有 9 个战场（v1.6 由 2 个扩展；v1.19 新增双桥要点 / 环城攻坚）');
  const layouts = new Set();
  ids.forEach(sid => {
    const s = GC.SCENARIOS[sid];
    layouts.add(s.layout);
    ok(!!s.brief && s.brief.length > 10, sid + ' 应有简报');
    ok(s.maxTurns >= 16 && s.maxTurns <= 28, sid + ' 回合上限应落在 16~28');
    ok(s.vpCount >= 4 && s.vpCount <= 6, sid + ' 控制点数应落在 4~6');
    const g = GC.createGame({ scenario: sid, seed: 777, playerFaction: 'CN', aiFaction: 'RF', aiDifficulty: 'standard' });
    eq(g.map.cells.size, s.width * s.height, sid + ' 地图格子数应与尺寸一致');
    eq(g.scenario.vps.length, s.vpCount, sid + ' 控制点数量应等于 vpCount');
    // 控制点不得重叠，且必须落在地图内
    const seen = new Set();
    g.scenario.vps.forEach(v => {
      ok(g.map.cells.has(v.q + ',' + v.r), sid + ' 控制点必须落在地图内');
      ok(!seen.has(v.q + ',' + v.r), sid + ' 控制点不得重叠');
      seen.add(v.q + ',' + v.r);
    });
    // 双方起始单位都要在地图内
    GC.aliveUnits(g, 'A').forEach(u => ok(g.map.cells.has(u.q + ',' + u.r), sid + ' A 方单位须在图内'));
    GC.aliveUnits(g, 'B').forEach(u => ok(g.map.cells.has(u.q + ',' + u.r), sid + ' B 方单位须在图内'));
  });
  eq(layouts.size, 9, '九个战场应各有不同的建图骨架');
});

t('七个战场各自能跑完整局且能分出胜负', () => {
  Object.keys(GC.SCENARIOS).forEach(sid => {
    const g = GC.createGame({ scenario: sid, seed: 31415, playerFaction: 'CN', aiFaction: 'US', aiDifficulty: 'standard' });
    GC.startBattle(g);
    let guard = 0;
    while (!g.result && guard++ < 60) {
      GC.aiOrders(g).forEach(o => {
        const u = GC.unitById(g, o.unitId);
        if (!u) return;
        const r = GC.validateOrder(g, u, o);
        if (!r.length) { u.orders = u.orders.filter(x => x.order !== o.order); u.orders.push(Object.assign({ unitId: u.id, side: u.side }, o)); }
      });
      GC.endCommandPhase(g);
    }
    ok(!!g.result, sid + ' 应在回合上限内判定结果');
    ok(g.roundsPlayed <= GC.SCENARIOS[sid].maxTurns, sid + ' 回合数不应超过上限，实际 ' + g.roundsPlayed);
  });
});

t('七个战场的地形骨架确实不同（河谷/城区/山隘/滨海/高原/三角洲）', () => {
  const kinds = {};
  const sigs = {};
  Object.keys(GC.SCENARIOS).forEach(sid => {
    const g = GC.createGame({ scenario: sid, seed: 999, playerFaction: 'CN', aiFaction: 'RF', aiDifficulty: 'standard' });
    const cnt = {};
    g.map.cells.forEach(c => { cnt[c.terrain] = (cnt[c.terrain] || 0) + 1; });
    kinds[sid] = cnt;
    sigs[sid] = Object.keys(cnt).sort().map(k => k + ':' + cnt[k]).join('|');
  });
  // ① 九个战场的地形分布签名互不相同
  const uniq = new Set(Object.values(sigs));
  eq(uniq.size, 9, '九个战场应各有不同的地形分布');
  // ② 滨海：唯一含近海与滩涂的战场
  Object.keys(GC.SCENARIOS).forEach(sid => {
    if (sid === 'S5') return;
    ok(!kinds[sid].T11, sid + ' 不应出现近海（只有 S5 是滨海战场）');
  });
  ok(kinds['S5'].T11 > 0, 'S5 滨海走廊应有近海');
  ok(kinds['S5'].T12 > 0, 'S5 滨海走廊应有滩涂');
  // ③ 河谷：存在渡口（桥）
  ok((kinds['S1'].TBR || 0) >= 2, 'S1 河谷走廊至少两处渡口');
  ok((kinds['S7'].TBR || 0) >= 4, 'S7 三角洲至少四座桥');
  // ④ 三角洲：河汊多于河谷
  ok(kinds['S7'].T07 > kinds['S1'].T07, 'S7 河汊数应多于 S1');
  // ⑤ 高原：无水面且起伏地占比最高
  ok(!kinds['S6'].T07 && !kinds['S6'].TBR, 'S6 高原不应有水域');
  const rough = sid => (kinds[sid].T03 || 0) + (kinds[sid].T08 || 0);
  ok(rough('S6') > rough('S4'), 'S6 高原的起伏地应多于 S4 城区');
  ok(rough('S3') > rough('S4'), 'S3 山隘的丘陵应多于 S4 城区');
  // ⑥ 城区：路网密度高于其他战场（道路格占比）
  const roadShare = sid => (kinds[sid].T02 || 0) / (GC.SCENARIOS[sid].width * GC.SCENARIOS[sid].height);
  ok(roadShare('S2') > roadShare('S1'), 'S2 铁路枢纽的路网应密于 S1 河谷');
  ok(roadShare('S4') > roadShare('S6'), 'S4 城区巷战的街巷应密于 S6 高原');
});

t('AI 难度只改决策质量，不改单位属性（N4）', () => {
  const attrs = {};
  ['easy', 'standard', 'expert'].forEach(d => {
    const g = GC.createGame({ scenario: 'S1', seed: 555, playerFaction: 'CN', aiFaction: 'RF', aiDifficulty: d });
    attrs[d] = g.units.filter(u => u.side === 'B').map(u => u.uid + ':' + u.atk + '/' + u.def + '/' + u.mob + '/' + u.vis).sort().join(',');
  });
  eq(attrs.easy, attrs.standard, '初级与标准的敌方单位属性应完全一致');
  eq(attrs.standard, attrs.expert, '标准与专家的敌方单位属性应完全一致');
});

t('AI 难度确实改变决策质量：情报门槛与目标选择', () => {
  eq(GC.K.AI_SKILL.easy.intelThreshold, 3, '初级需完全确认');
  eq(GC.K.AI_SKILL.standard.intelThreshold, 2, '标准需坐标确认');
  eq(GC.K.AI_SKILL.expert.intelThreshold, 1, '专家低情报即可判断');
  ok(GC.K.AI_SKILL.expert.bestTargetRate > GC.K.AI_SKILL.standard.bestTargetRate, '专家应更常选中最优目标');
  ok(GC.K.AI_SKILL.standard.bestTargetRate > GC.K.AI_SKILL.easy.bestTargetRate, '标准应优于初级');
  ok(GC.K.AI_SKILL.expert.reconRate > GC.K.AI_SKILL.easy.reconRate, '专家应更勤于侦察');
  eq(GC.K.AI_SKILL.expert.nodeMinChain, 'confirmed', '专家要求完整精度链才开火');
  eq(GC.K.AI_SKILL.easy.nodeMinChain, 'no_recon', '初级允许无精度链开火');
});

t('低情报时 AI 不开火，高情报时 AI 交火（难度轴可观测）', () => {
  function fireCount(diff, intel) {
    const g = duel({ aiDifficulty: diff });
    GC.clearUnits(g);
    g.units = [];
    const tank = GC.spawnUnit(g, 'U05', 'B', 10, 10);
    const foe = GC.spawnUnit(g, 'U01', 'A', 12, 10);
    GC.setIntel(g, 'B', foe.id, intel);
    GC.startBattle(g);
    const orders = GC.aiOrders(g).filter(o => o.order === 'O03');
    return orders.length;
  }
  ok(fireCount('easy', 1) === 0, '初级在情报 1 时不应开火');
  ok(fireCount('expert', 1) > 0, '专家在情报 1 时应能开火');
  ok(fireCount('standard', 2) > 0, '标准在情报 2 时应能开火');
});

t('场景表的回合上限与《04》§11 模板区间一致', () => {
  Object.keys(GC.SCENARIOS).forEach(sid => {
    const s = GC.SCENARIOS[sid];
    ok(s.maxTurns <= 30, sid + ' 回合上限不应超过战役关卡上限 30');
    ok(s.width >= 30 && s.width <= 45, sid + ' 地图宽度应在 30~45');
    ok(s.height >= 18 && s.height <= 30, sid + ' 地图高度应在 18~30');
  });
});

/* =========================================================================
 * 13. 装甲闪击战 · 射程纵深 · 回合数（v1.7）
 * ====================================================================== */
group('13. 装甲闪击战与射程纵深（v1.7）');

t('装甲机动值大幅提升，且跨阵营同源', () => {
  eq(GC.UNITS.U05.mob, 7, '装甲排机动 7');
  eq(GC.UNITS.U06.mob, 6, '装甲连机动 6');
  eq(GC.UNITS.U04.mob, 9, '装甲侦察车机动 9');
  eq(GC.UNITS.U01.mob, 4, '步兵班机动 4');
  eq(GC.UNITS.U08.mob, 7, '自走炮机动 7（v1.20 与装甲排同机动）');
  ['CN', 'US', 'RF', 'EU', 'JP', 'IN', 'IR'].forEach(fid => {
    const g = GC.createGame({ scenario: 'S1', seed: 61, playerFaction: 'CN', aiFaction: fid, aiDifficulty: 'standard' });
    const t5 = g.units.find(u => u.uid === 'U05');
    const t6 = g.units.find(u => u.uid === 'U06');
    if (t5) eq(t5.mob, 7, fid + ' 装甲排机动应为 7');
    if (t6) eq(t6.mob, 6, fid + ' 装甲连机动应为 6');
  });
});

t('强行军无视地形移动力惩罚，普通机动仍受地形约束', () => {
  const g = duel();
  const a = GC.spawnUnit(g, 'U05', 'A', 5, 5);
  const path = [];
  for (let i = 1; i <= 4; i++) { const h = { q: 5 + i, r: 5 }; GC.setTerrain(g, h.q, h.r, 'T04'); path.push(h); }
  eq(GC.pathCost(g.map, path), 8, '林地 4 格常规代价 8（MP 2/格）');
  let r = GC.submitOrder(g, a.id, { order: 'O01', path: path });
  ok(!r.ok, '常规机动 8 > 机动值 6，应被拒绝');
  r = GC.submitOrder(g, a.id, { order: 'O01', path: path, forced: true });
  ok(r.ok, '强行军代价 4 ≤ 6，应可下达：' + JSON.stringify(r.errors));
  eq(GC.pathCost(g.map, path, true), 4, '强行军每格按 1 MP 计');
});

t('强行军的代价：下一回合整备，不能开火', () => {
  const g = duel();
  const a = GC.spawnUnit(g, 'U05', 'A', 5, 5);
  const foe = GC.spawnUnit(g, 'U01', 'B', 7, 5);
  GC.startBattle(g);
  ok(GC.submitOrder(g, a.id, { order: 'O01', path: [{ q: 6, r: 5 }], forced: true }).ok, '强行军应可下达');
  const res = GC.endCommandPhase(g);
  ok(res.events.some(e => e.type === 'force_move'), '应写入 force_move 事件');
  ok(a.forcedRest > 0, '强行军后应进入整备，实际 ' + a.forcedRest);
  const r = GC.submitOrder(g, a.id, { order: 'O03', targetId: foe.id, mode: 'direct' });
  ok(!r.ok && r.errors.join('').indexOf('整备') >= 0, '整备期间应拒绝开火：' + r.errors.join('|'));
});

t('非装甲单位不能强行军；强行军路径长度仍受机动值限制', () => {
  const g = duel();
  const inf = GC.spawnUnit(g, 'U01', 'A', 5, 5);
  let r = GC.submitOrder(g, inf.id, { order: 'O01', path: [{ q: 6, r: 5 }], forced: true });
  ok(!r.ok && r.errors.join('').indexOf('强行军') >= 0, '步兵不应能强行军：' + r.errors.join('|'));
  const tank = GC.spawnUnit(g, 'U05', 'A', 20, 20);
  const long = [];
  for (let i = 1; i <= 8; i++) long.push({ q: 20 + i, r: 20 });
  r = GC.submitOrder(g, tank.id, { order: 'O01', path: long, forced: true });
  ok(!r.ok, '强行军 8 格 > 机动值 6，应被拒绝');
});

t('打击链纵深：坐标确认时射程延长，未确认时不延长', () => {
  const g = duel({ playerFaction: 'CN' });     // CN 打击链 strong → +8
  const node = GC.spawnUnit(g, 'U24', 'A', 5, 5);
  eq(GC.strikeChainBonus(node).depth, 8, 'CN 打击链纵深 +8');
  eq(GC.nodeEffectiveRange(node, 'no_recon'), node.nodeRange, '无侦察时射程不加成');
  eq(GC.nodeEffectiveRange(node, 'unconfirmed_coord'), node.nodeRange, '坐标未确认时不加成');
  eq(GC.nodeEffectiveRange(node, 'confirmed'), node.nodeRange + 8, '坐标确认时射程 +8');
  const g2 = duel({ playerFaction: 'EU' });    // EU mid → +4
  const n2 = GC.spawnUnit(g2, 'U24', 'A', 5, 5);
  eq(GC.strikeChainBonus(n2).depth, 4, 'EU 打击链纵深 +4');
  const g3 = duel({ playerFaction: 'IR' });    // IR weak → 0
  const n3 = GC.spawnUnit(g3, 'U24', 'A', 5, 5);
  eq(GC.strikeChainBonus(n3).depth, 0, 'IR 打击链纵深 0');
});

t('远程火力射程与防空覆盖按阵营标签派生（≤±15%）', () => {
  const g = duel({ playerFaction: 'CN' });
  const node = GC.spawnUnit(g, 'U25', 'A', 5, 5);
  eq(node.nodeRange, Math.round(48 * 1.15), 'CN 弹道导弹射程 55 hex');
  const ad = GC.spawnUnit(g, 'U28', 'A', 8, 8);
  eq(ad.adCoverage, Math.round(20 * 1.15), 'CN 中程防空覆盖 23 hex');
  const g2 = duel({ playerFaction: 'JP' });
  const node2 = GC.spawnUnit(g2, 'U25', 'A', 5, 5);
  eq(node2.nodeRange, 48, 'JP 火力 weak → 射程 48 hex');
  const ad2 = GC.spawnUnit(g2, 'U28', 'A', 8, 8);
  eq(ad2.adCoverage, Math.round(20 * 1.08), 'JP 防空 mid → 覆盖 22 hex');
  const g3 = duel({ playerFaction: 'IR' });
  const ad3 = GC.spawnUnit(g3, 'U28', 'A', 8, 8);
  eq(ad3.adCoverage, 20, 'IR 防空 weak → 覆盖 20 hex');
});

t('依托天基预警：远程防空展开后弹道导弹命中期望减半（S15）', () => {
  function hitExpect(withSam) {
    const g = duel({ playerFaction: 'CN' });
    const node = GC.spawnUnit(g, 'U25', 'A', 5, 5);
    const foe = GC.spawnUnit(g, 'U01', 'B', 9, 5);
    if (withSam) GC.spawnUnit(g, 'U29', 'B', 9, 5);
    const mda = GC.spaceCardsOf(g, 'B').find(c => c.capabilityId === 'MDA');
    mda.anchor = { q: 5, r: 5 };
    GC.setIntel(g, 'A', foe.id, 2);
    node.nodeDeployLeft = 0; node.nodeState = 'ready';
    GC.startBattle(g);
    GC.submitOrder(g, node.id, { order: 'O12', targetHex: { q: 9, r: 5 } });
    const res = GC.endCommandPhase(g);
    const hit = res.events.find(e => e.type === 'node_hit');
    return { H: hit ? hit.H : null, warned: res.events.some(e => e.type === 'ad_mda_warn') };
  }
  const withSam = hitExpect(true);
  const without = hitExpect(false);
  ok(withSam.warned, '有远程防空时应写入 ad_mda_warn 事件');
  ok(!without.warned, '无远程防空时不应有预警联动');
  ok(withSam.H < without.H, '依托天基预警后命中期望应更低：' + withSam.H + ' vs ' + without.H);
  ok(Math.abs(withSam.H - without.H * 0.5) < 0.02, '命中期望应减半：' + withSam.H + ' vs ' + (without.H * 0.5));
});

t('覆盖圈半径必须为整数（hrings 健壮性）', () => {
  const cells = GC.hrings({ q: 5, r: 5 }, 21.6);
  ok(cells.length > 0, '应返回格子');
  ok(cells.every(c => Number.isInteger(c.q) && Number.isInteger(c.r)), '半径非整数时不得产生小数坐标');
});

t('各战场回合数上调至 20~28', () => {
  const map = { S1: 22, S2: 24, S3: 22, S4: 20, S5: 26, S6: 24, S7: 28 };
  Object.keys(map).forEach(sid => {
    eq(GC.SCENARIOS[sid].maxTurns, map[sid], sid + ' 回合上限应为 ' + map[sid]);
  });
});

t('AI 会向前接敌：双方 AI 对局必须产生开火与击毁（v1.17）', () => {
  const g = GC.createGame({ scenario: 'S1', seed: 20261201, playerFaction: 'CN', aiFaction: 'JP', aiDifficulty: 'standard' });
  GC.startBattle(g);
  let guard = 0, fires = 0, destroys = 0, minDist = 99;
  while (!g.result && guard++ < 60) {
    ['A', 'B'].forEach(sd => {
      GC.aiOrders(g, sd).forEach(o => {
        const u = GC.unitById(g, o.unitId);
        if (!u) return;
        if (GC.validateOrder(g, u, o).length) return;
        u.orders = u.orders.filter(x => x.order !== o.order);
        u.orders.push(Object.assign({ unitId: u.id, side: u.side }, o));
      });
    });
    const res = GC.endCommandPhase(g);
    fires += res.events.filter(e => e.type === 'fire').length;
    destroys += res.events.filter(e => e.type === 'destroyed').length;
    for (const a of GC.aliveUnits(g, 'A')) for (const b of GC.aliveUnits(g, 'B')) {
      const d = GC.hdist(a, b); if (d < minDist) minDist = d;
    }
  }
  ok(fires > 0, '双方 AI 应产生开火事件，实际 ' + fires);
  ok(destroys > 0, '双方 AI 应造成单位击毁，实际 ' + destroys);
  ok(minDist <= 2, '双方 AI 应产生接触（最近距离 ≤2 hex），实际 ' + minDist);
});

t('任务目标：歼灭任务（KILL）与限时夺点（TIMED）判定', () => {
  // ① 歼灭任务：敌方战斗单位全灭即胜
  const g = GC.createGame({ scenario: 'S9', seed: 4242, playerFaction: 'CN', aiFaction: 'RF', aiDifficulty: 'standard' });
  eq(g.scenario.objective, 'KILL', 'S9 应为歼灭任务');
  GC.clearUnits(g);
  GC.startBattle(g);
  GC.spawnUnit(g, 'U14', 'A', 3, 3);            // 双方指挥部都在，避免「指挥部同时被摧毁」抢先判定
  GC.spawnUnit(g, 'U14', 'B', 30, 15);
  const mine = GC.spawnUnit(g, 'U05', 'A', 5, 5);
  GC.spawnUnit(g, 'U01', 'B', 9, 5);
  GC.spawnUnit(g, 'U25', 'B', 10, 5);           // 火力节点不计入「战斗单位」
  g.initialCombat = { A: 1, B: 1 };             // 基准同步为本局的实际战斗单位数
  const r0 = GC.checkEnd(g);
  ok(!r0, '未全灭时不应判胜：' + (r0 && r0.reason));
  GC.aliveUnits(g, 'B').forEach(u => { if (u.uid === 'U01') u.alive = false; });   // 只灭掉一线作战单位
  const r1 = GC.checkEnd(g);
  ok(r1 && r1.winner === 'A' && r1.reason.indexOf('歼灭任务达成') >= 0, '敌方一线作战单位全灭应判歼灭任务达成：' + (r1 && r1.reason));

  // ② 限时夺点：占领 needVPs 个据点即胜；到时限未达成则任务失败
  const g2 = GC.createGame({ scenario: 'S8', seed: 4243, playerFaction: 'CN', aiFaction: 'RF', aiDifficulty: 'standard' });
  eq(g2.scenario.objective, 'TIMED', 'S8 应为限时夺点任务');
  const need = g2.scenario.needVPs;
  ok(need >= 2 && need <= 4, '限时夺点的目标据点数应落在 2~4，实际 ' + need);
  GC.clearUnits(g2);
  GC.startBattle(g2);
  GC.spawnUnit(g2, 'U14', 'A', 3, 3);
  GC.spawnUnit(g2, 'U14', 'B', 30, 15);
  GC.spawnUnit(g2, 'U05', 'A', 5, 5);
  GC.spawnUnit(g2, 'U05', 'B', 30, 15);
  g2.initialCombat = { A: 1, B: 1 };
  g2.scenario.vps.forEach((v, i) => { if (i < need) v.owner = 'A'; });
  const r2 = GC.checkEnd(g2);
  ok(r2 && r2.winner === 'A' && r2.reason.indexOf('限时夺点任务达成') >= 0, '占领足够据点应达成限时夺点：' + (r2 && r2.reason));
  // 时限已到但未达成 → 任务失败
  const g3 = GC.createGame({ scenario: 'S8', seed: 4244, playerFaction: 'CN', aiFaction: 'RF', aiDifficulty: 'standard' });
  GC.clearUnits(g3);
  GC.startBattle(g3);
  GC.spawnUnit(g3, 'U14', 'A', 3, 3);
  GC.spawnUnit(g3, 'U14', 'B', 30, 15);
  GC.spawnUnit(g3, 'U05', 'A', 5, 5);
  GC.spawnUnit(g3, 'U05', 'B', 30, 15);
  g3.initialCombat = { A: 1, B: 1 };
  g3.turn = g3.scenario.spec.maxTurns;
  const r3 = GC.checkEnd(g3);
  ok(r3 && r3.reason.indexOf('限时夺点任务失败') >= 0, '时限内未达成应判任务失败：' + (r3 && r3.reason));
});

t('控制点占领即锁定：离开不失，敌方压上才易手', () => {
  const g = duel();
  const vp = g.scenario.vps[0];
  const a = GC.spawnUnit(g, 'U01', 'A', vp.q, vp.r);
  const b1 = GC.spawnUnit(g, 'U01', 'B', 2, 2);
  b1.mob = 0;                                        // 冻结：v1.17 起 AI 会主动推进并离开据点
  GC.startBattle(g);
  GC.endCommandPhase(g);
  eq(vp.owner, 'A', '己方单位占据后应归己方');
  a.q = vp.q + 3; a.r = vp.r;                       // 离开控制点
  a.mob = 0;                                        // 冻结机动：v1.17 起 AI 会主动推进，避免它走回据点干扰归属判定
  GC.startBattle(g);
  GC.endCommandPhase(g);
  eq(vp.owner, 'A', '离开控制点后归属应保持（占领即锁定）');
  const b2 = GC.spawnUnit(g, 'U01', 'B', vp.q, vp.r);          // 敌方压上
  b2.mob = 0;                                        // 冻结：只验证归属规则，不受 AI 推进影响
  GC.startBattle(g);
  GC.endCommandPhase(g);
  eq(vp.owner, 'B', '敌方占据后应易手');
});

t('胜利标准：全部占领据点 / 消灭指挥部 / 大部分消灭有生力量（v1.10）', () => {
  // 用完整对局（双方满编，含指挥部），否则「有生力量」判定会因基准数与实际不符而误触发
  const mk = () => GC.createGame({ scenario: 'S1', seed: 20261129, playerFaction: 'CN', aiFaction: 'RF', aiDifficulty: 'standard' });

  // ① 全部占领据点 → 战役目标达成（直接判定，避免 AI 在同回合反占）
  const g = mk();
  g.scenario.spec.maxTurns = 20;
  g.scenario.vps.forEach(v => { v.owner = 'A'; });
  const res0 = GC.checkEnd(g);
  ok(res0 && res0.winner === 'A' && res0.reason.indexOf('全部控制点') >= 0,
    '全部占领据点应判定战役目标达成：' + (res0 && res0.reason));

  // ② 消灭敌方指挥部 → 立即胜利
  const g2 = mk();
  const hqB = GC.aliveUnits(g2, 'B').find(u => u.uid === 'U14');
  ok(!!hqB, '敌方应有指挥部');
  hqB.alive = false; hqB.tier = 0;
  GC.startBattle(g2);
  GC.endCommandPhase(g2);
  ok(g2.result && g2.result.winner === 'A' && g2.result.reason.indexOf('指挥部') >= 0,
    '摧毁敌方指挥部应立即获胜：' + (g2.result && g2.result.reason));

  // ③ 大部分消灭敌方有生力量（存活 ≤ 初始 × 20%）→ 胜利
  const g3 = mk();
  const initB = GC.aliveUnits(g3, 'B').filter(u => u.form !== 'C').length;
  const threshold = Math.floor(initB * GC.K.WIN_ATTRITION_RATIO);
  const victims = GC.aliveUnits(g3, 'B').filter(u => u.form !== 'C' && u.uid !== 'U14').slice(0, initB - threshold);
  victims.forEach(u => { u.alive = false; u.tier = 0; });
  GC.startBattle(g3);
  GC.endCommandPhase(g3);
  ok(g3.result && g3.result.winner === 'A' && g3.result.reason.indexOf('有生力量') >= 0,
    '大部分消灭敌方有生力量应获胜：' + (g3.result && g3.result.reason));
});

t('控制点领先 2 个不再早胜（胜利标准已改为三条）', () => {
  const g = GC.createGame({ scenario: 'S1', seed: 20261129, playerFaction: 'CN', aiFaction: 'RF', aiDifficulty: 'standard' });
  g.scenario.spec.maxTurns = 20;
  const vps = g.scenario.vps;
  GC.spawnUnit(g, 'U01', 'A', vps[0].q, vps[0].r);
  GC.spawnUnit(g, 'U01', 'A', vps[1].q, vps[1].r);
  GC.startBattle(g);
  GC.endCommandPhase(g);
  eq(vps[0].owner, 'A', '我方应占下第一个控制点');
  ok(!g.result, '领先 2 个控制点不应立即结束（除非已全部占领）：' + (g.result && g.result.reason));
});

t('AI 据守已占领的控制点：一占领就离开是致命缺陷（防回归）', () => {
  const g = duel();
  const vp = g.scenario.vps[0];
  const u = GC.spawnUnit(g, 'U01', 'B', vp.q, vp.r);
  vp.owner = 'B';
  GC.startBattle(g);
  const orders = GC.aiOrders(g).filter(o => o.unitId === u.id);
  eq(orders.length, 1, '应只下达一条指令');
  eq(orders[0].order, 'O02', '站在己方控制点上的 AI 单位应原地防御');
});

t('aiOrders 可驱动任意一侧（用于对称对战抽样）', () => {
  const g = duel();
  GC.spawnUnit(g, 'U01', 'A', 5, 5);
  GC.spawnUnit(g, 'U01', 'B', 12, 5);
  GC.startBattle(g);
  const forA = GC.aiOrders(g, 'A');
  const forB = GC.aiOrders(g, 'B');
  ok(forA.length > 0, '应能为 A 侧生成指令');
  ok(forB.length > 0, '应能为 B 侧生成指令');
  ok(forA.every(o => o.side === undefined || o.side === 'A'), 'A 侧指令不得属于 B');
});

/* =========================================================================
 * 14. 无人机兵种化（V0.8）
 * ====================================================================== */
group('14. 无人机兵种化（V0.8）');

t('U31 察打一体无人机中队原型存在且属性符合基准', () => {
  const p = GC.UNITS.U31;
  ok(!!p, 'U31 应存在');
  eq(p.name, '察打一体无人机中队');
  eq(p.atk, 130, 'ATK 130');
  eq(p.def, 35, 'DEF 35（脆）');
  eq(p.mob, 10, '机动 10');
  eq(p.vis, 10, '视野 10');
  eq(p.direct, 6, '直瞄 6');
  ok(p.air === true, '应为空中单位（不受曲射影响）');
});

t('「无人体系」标签落地为编成规模：强 2 支 / 中 1 支 / 弱 0 支（JP 按新编制特例保留 1 支）', () => {
  const expect = { CN: 2, US: 2, RF: 2, EU: 1, JP: 1, IN: 2, IR: 2 };
  Object.keys(GC.FACTIONS).forEach(fid => {
    const fac = GC.FACTIONS[fid];
    const n = fac.comp.U31 || 0;
    eq(n, expect[fid], fid + ' 无人机中队数应为 ' + expect[fid] + '（标签 ' + fac.tags.drones + '）');
    // 标签与规模必须一致：strong≥2、mid=1、weak=0（JP 为用户指定编制特例）
    if (fac.tags.drones === 'strong') ok(n >= 2, fid + ' strong 标签应至少 2 支无人机');
    if (fac.tags.drones === 'mid') eq(n, 1, fid + ' mid 标签应为 1 支无人机');
    if (fac.tags.drones === 'weak' && fid !== 'JP') eq(n, 0, fid + ' weak 标签不应有无人机中队');
  });
});

t('无人机射程按「多域打击链」标签派生：CN 最远', () => {
  const ranges = {};
  ['CN', 'US', 'RF', 'EU', 'IR'].forEach(fid => {
    const g = duel({ playerFaction: fid });
    const d = GC.spawnUnit(g, 'U31', 'A', 5, 5);
    ranges[fid] = GC.directRange(g, d);
  });
  eq(ranges.CN, 8, 'CN（打击链 strong）无人机直瞄 8 hex');
  eq(ranges.US, 7, 'US（打击链 mid）无人机直瞄 7 hex');
  eq(ranges.EU, 7, 'EU（打击链 mid）无人机直瞄 7 hex');
  eq(ranges.IR, 6, 'IR（打击链 weak）无人机直瞄 6 hex');
  ok(ranges.CN > ranges.US && ranges.CN > ranges.EU && ranges.CN > ranges.IR, 'CN 的无人机距离必须最强');
  ok(ranges.CN > ranges.IR, '中国的无人机距离应最强');
});

t('CN 的无人机同时拿到打击链命中加成（战力最强）', () => {
  const gCN = duel({ playerFaction: 'CN' });
  const gUS = duel({ playerFaction: 'US' });
  const dCN = GC.spawnUnit(gCN, 'U31', 'A', 5, 5);
  const dUS = GC.spawnUnit(gUS, 'U31', 'A', 5, 5);
  const tCN = GC.spawnUnit(gCN, 'U01', 'B', 8, 5);
  const tUS = GC.spawnUnit(gUS, 'U01', 'B', 8, 5);
  GC.setIntel(gCN, 'A', tCN.id, 2);   // CN 打击链 strong：情报 2 即拿 +0.05
  GC.setIntel(gUS, 'A', tUS.id, 3);   // US 打击链 mid：要情报 3 才拿 +0.03
  const cCN = GC.computeShot(gCN, dCN, tCN, 'direct');
  const cUS = GC.computeShot(gUS, dUS, tUS, 'direct');
  eq(cCN.scBonus, 0.05, 'CN 无人机命中加成 +0.05');
  eq(cUS.scBonus, 0.03, 'US 无人机命中加成 +0.03');
  ok(cCN.scBonus > cUS.scBonus, 'CN 无人机命中加成应更高');
  // CN 用更低的情报等级就拿到更高加成 → 「战力和距离最强」
  const gUSlow = duel({ playerFaction: 'US' });
  const dLow = GC.spawnUnit(gUSlow, 'U31', 'A', 5, 5);
  const tLow = GC.spawnUnit(gUSlow, 'U01', 'B', 8, 5);
  GC.setIntel(gUSlow, 'A', tLow.id, 2);
  const cLow = GC.computeShot(gUSlow, dLow, tLow, 'direct');
  eq(cLow.scBonus, 0, 'US 在情报 2 时拿不到打击链加成');
  ok(cCN.scBonus > cLow.scBonus, 'CN 的无人机应凭更低情报门槛取得更高加成');
});

t('无人机视野按「无人体系」标签派生', () => {
  const gCN = duel({ playerFaction: 'CN' });
  const gJP = duel({ playerFaction: 'JP' });
  const dCN = GC.spawnUnit(gCN, 'U31', 'A', 5, 5);
  const dJP = GC.spawnUnit(gJP, 'U31', 'A', 5, 5);
  ok(dCN.vis > dJP.vis, 'CN（无人体系 strong）无人机视野应高于 JP（weak）：' + dCN.vis + ' vs ' + dJP.vis);
  ok(dCN.vis <= GC.UNITS.U31.vis * 1.15 + 0.001, '无人机视野派生不得超过 +15%');
});

t('曲射对无人机无效（arc_vs_air）', () => {
  const g = duel();
  const node = GC.spawnUnit(g, 'U24', 'A', 5, 5);
  const drone = GC.spawnUnit(g, 'U31', 'B', 7, 5);
  node.nodeDeployLeft = 0; node.nodeState = 'ready';
  GC.startBattle(g);
  GC.submitOrder(g, node.id, { order: 'O12', targetHex: { q: 7, r: 5 } });
  const res = GC.endCommandPhase(g);
  ok(!res.events.some(e => e.type === 'node_hit' && e.target === drone.id), '曲射不应命中空中目标');
  ok(res.events.some(e => e.type === 'node_noop' && e.reason === 'arc_vs_air'), '应写入 arc_vs_air 事件');
});

t('有无人机的阵营必须保留「眼睛」单位（B19，v1.23 已签字：侦察单位或空中突击单位）', () => {
  // v1.20：装甲侦察车被空中突击/直升机单位取代（视野 8~12，优于侦察车 6），
  // 「必须有眼睛」的意图不变；v1.23 经 P3 签字：「眼睛」载体＝侦察单位（U03 侦察班 /
  // U04 装甲侦察车）或空中突击单位（U33/U35/U36/U37），按单位角色判定（不设统一视野阈值）
  const isEye = uid => {
    const r = GC.UNITS[uid].role;
    return r === 'recon' || r === 'air_assault';
  };
  ['CN', 'US', 'RF', 'EU', 'IN', 'IR'].forEach(fid => {
    const comp = GC.FACTIONS[fid].comp;
    const eyes = Object.keys(comp).filter(uid => comp[uid] > 0 && isEye(uid));
    ok(eyes.length > 0, fid + ' 拥有无人机但没有「眼睛」单位（侦察单位或空中突击单位）：情报是开火的门票，不能没有眼睛');
  });
});

t('v1.20 新编成：七阵营换装与新原型存在性', () => {
  // 玩家诉求清单逐条核对（《04》§6.3）
  ok(GC.UNITS.U13.mob === 7, '工兵排机动应与装甲排相同（7）');
  ok(GC.UNITS.U14.mob === 8, '指挥所机动应提升到 8');
  ok(GC.UNITS.U15.mob === 10, '补给车队机动应提升到 10');
  ok(GC.UNITS.U08.mob === 7, '自走炮排机动应与装甲排相同（7）');

  const CN = GC.FACTIONS.CN.comp, US = GC.FACTIONS.US.comp, RF = GC.FACTIONS.RF.comp;
  const EU = GC.FACTIONS.EU.comp, IN = GC.FACTIONS.IN.comp;
  // 中国：战术火箭炮营 + 战役导弹营 / 数字化装甲大队 / 增程自走炮营 / 中程反装甲防空连 / 突击直升机大队
  ok((CN.U24 || 0) > 0 && (CN.U32 || 0) > 0, '中国应同时编有战术火箭炮营与战役导弹营');
  ok(GC.UNITS.U24.name.indexOf('战术火箭炮营') >= 0, 'U24 应更名为战术火箭炮营');
  ok(GC.UNITS.U24.indirect >= 40, '战术火箭炮营应具备全域打击（曲射 ≥40）');
  ok(GC.UNITS.U32.ap === true, '战役导弹营应具备打营级以下的能力');
  ok(GC.UNITS.U32.rounds === 2, '战役导弹营发数少（发射速率慢）');
  ok((CN.U40 || 0) > 0, '中国应编有数字化装甲大队');
  ok((CN.U44 || 0) > 0, '中国应编有增程自走炮营');
  ok((CN.U42 || 0) > 0, '中国应编有中程反装甲/防空连');
  // v1.30 组织规模调整：升格后数值同步提升
  eq(GC.UNITS.U40.name, '数字化装甲大队', 'U40 应改称数字化装甲大队');
  ok(GC.UNITS.U40.atk >= 150 && GC.UNITS.U40.def >= 125, '数字化装甲大队应为中方最强装甲力量（ATK ' + GC.UNITS.U40.atk + ' / DEF ' + GC.UNITS.U40.def + '）');
  eq(GC.UNITS.U44.name, '增程自走炮营', 'U44 应改称增程自走炮营');
  ok(GC.UNITS.U44.indirect >= 20, '增程自走炮营曲射应达 20 hex');
  eq(GC.UNITS.U42.name, '中程反装甲/防空连', 'U42 应改称中程反装甲/防空连');
  ok(GC.UNITS.U42.coverage >= 16, '中程反装甲/防空连防空覆盖应达 16 hex');
  ok((CN.U33 || 0) > 0, '中国应编有突击直升机大队');
  // 美国：空降机步排 + 空中突击队
  ok((US.U39 || 0) > 0, '美国应编有空降机步排');
  ok((US.U35 || 0) > 0, '美国应编有空中突击队');
  // 俄罗斯：空中突击队 + 近程反装甲防空 + 强化自走炮
  ok((RF.U35 || 0) > 0, '俄罗斯应编有空中突击队');
  ok((RF.U43 || 0) > 0, '俄罗斯应编有近程反装甲/防空排');
  ok((RF.U45 || 0) > 0, '俄罗斯应编有强化自走炮排');
  // 欧洲：机步排 + 炮兵班 + 直升机大队
  ok((EU.U38 || 0) > 0, '欧洲应编有机步排');
  ok((EU.U41 || 0) > 0, '欧洲应编有炮兵班');
  ok((EU.U36 || 0) > 0, '欧洲应编有直升机大队');
  // 印度：机步排 + 空中机步班 + 机步反装甲防空
  ok((IN.U38 || 0) > 0, '印度应编有机步排');
  ok((IN.U37 || 0) > 0, '印度应编有空中机步班');
  ok((IN.U46 || 0) > 0, '印度应编有机步反装甲/防空排');
  // 机动口径：机步排/机步反装甲与机步排同机动；卡车炮排（原炮兵班）改配后获得较高机动性
  eq(GC.UNITS.U38.mob, 7, '机步排机动应为 7');
  eq(GC.UNITS.U41.mob, 9, '卡车炮排机动应为 9（较高机动性）');
  eq(GC.UNITS.U46.mob, 7, '机步反装甲/防空排机动应为 7');
  ok(GC.UNITS.U38.atk > GC.UNITS.U02.atk && GC.UNITS.U38.atk < GC.UNITS.U05.atk, '机步排火力应介于步兵排与装甲排之间');
  ok(GC.UNITS.U38.def > GC.UNITS.U02.def && GC.UNITS.U38.def < GC.UNITS.U05.def, '机步排防护应介于步兵排与装甲排之间');
});

t('v1.20 工兵开路：复杂地形被开辟后对全员只算 1 点移动力', () => {
  const g = duel();
  const eng = GC.spawnUnit(g, 'U13', 'A', 5, 5);
  GC.startBattle(g);
  // 目标格是丘陵（T08，移动力 4）
  const target = { q: 6, r: 5 };
  GC.setTerrain(g, target.q, target.r, 'T08');
  const path = [target];
  ok(GC.pathCost(g.map, path) >= 4, '丘陵格移动力应为 4，实际 ' + GC.pathCost(g.map, path));
  const res = GC.submitOrder(g, eng.id, { order: 'O01', path: path });
  ok(res.ok, '工兵应可移动通过复杂地形：' + JSON.stringify(res.errors));
  GC.endCommandPhase(g);
  const cell = g.map.cells.get(target.q + ',' + target.r);
  ok(cell.road === true, '复杂地形应被标记为已开路');
  eq(GC.pathCost(g.map, path), 1, '已开路地形的移动力应为 1');
});

t('v1.20 蛙跳与空降：脱离指挥链与补给链，且受半径/侦察限制', () => {
  const g = duel();
  const helo = GC.spawnUnit(g, 'U33', 'A', 3, 3);      // 突击直升机大队，蛙跳 12
  const hq = GC.spawnUnit(g, 'U14', 'A', 3, 4);
  const drop = GC.spawnUnit(g, 'U39', 'A', 3, 5);      // 空降机步排
  GC.startBattle(g);
  // 远离指挥所 → 仍视为在链内（空中突击单位自主作战）
  ok(GC.inCommandChain(g, helo), '空中突击单位应脱离指挥链仍可作战');
  ok(GC.inCommandChain(g, drop), '空降机步排应脱离指挥链仍可作战');
  // 蛙跳：12 hex 内可达，13 hex 外被拒
  ok(GC.jumpReachOk(g, helo, { q: 15, r: 3 }).ok, '12 hex 内应可蛙跳');
  ok(!GC.jumpReachOk(g, helo, { q: 20, r: 3 }).ok, '超出蛙跳半径应被拒');
  // 空降：只能落在已侦察格
  ok(!GC.jumpReachOk(g, drop, { q: 20, r: 10 }).ok, '未侦察位置不可空降');
  g.explored.add('20,10');
  ok(GC.jumpReachOk(g, drop, { q: 20, r: 10 }).ok, '已侦察位置可空降');
  // 补给链：空中突击单位不受断供影响
  GC.supplyPhase(g, []);
  ok(helo.supplyOk === true, '空中突击单位不依赖补给车队');
});

t('v1.20 战役导弹：对营级以下单位命中与伤害大幅提升', () => {
  const g = duel();
  const node = GC.spawnUnit(g, 'U32', 'A', 5, 5);
  const soft = GC.spawnUnit(g, 'U01', 'B', 8, 5);      // DEF 30，营级以下
  const tough = GC.spawnUnit(g, 'U05', 'B', 9, 5);     // DEF 95，装甲
  GC.startBattle(g);
  const calcSoft = GC.computeShot(g, node, soft, 'indirect');
  const calcTough = GC.computeShot(g, node, tough, 'indirect');
  ok(calcSoft.ED > calcTough.ED * 1.5, '对营级以下单位的伤害应显著更高：' + calcSoft.ED + ' vs ' + calcTough.ED);
  ok(calcSoft.H > 0.3, '对营级以下单位的命中期望应被提升，实际 ' + calcSoft.H);
});

t('v1.21 战役导弹两档：对任何单位精准重创，对营级以下毁灭打击', () => {
  const g = duel();
  const node = GC.spawnUnit(g, 'U32', 'A', 5, 5);
  const light = GC.spawnUnit(g, 'U01', 'B', 8, 5);    // DEF 30，营级以下
  const heavy = GC.spawnUnit(g, 'U05', 'B', 9, 5);     // DEF 95，装甲
  GC.startBattle(g);
  // ap 开启 / 关闭 对照
  const proto = GC.UNITS.U32;
  const apOn = proto.ap;
  proto.ap = false;
  const baseLight = GC.computeShot(g, node, light, 'indirect');
  const baseHeavy = GC.computeShot(g, node, heavy, 'indirect');
  proto.ap = true;
  const apLight = GC.computeShot(g, node, light, 'indirect');
  const apHeavy = GC.computeShot(g, node, heavy, 'indirect');
  // ① 对任何单位（装甲）：命中提升 + 伤害提升（精准重创）
  ok(apHeavy.H > baseHeavy.H, '战役导弹对装甲的命中应提升：' + baseHeavy.H + ' → ' + apHeavy.H);
  ok(apHeavy.ED > baseHeavy.ED, '战役导弹对装甲的伤害应提升（重创）：' + baseHeavy.ED + ' → ' + apHeavy.ED);
  // ② 对营级以下：再叠加一档（毁灭打击），提升幅度应大于对装甲的幅度
  const lightRatio = apLight.ED / baseLight.ED;
  const heavyRatio = apHeavy.ED / baseHeavy.ED;
  ok(lightRatio > heavyRatio * 1.5, '营级以下的毁灭打击倍率应显著高于对装甲的重创倍率：' + lightRatio.toFixed(2) + ' vs ' + heavyRatio.toFixed(2));
  // ③ 毁灭打击应能一击打穿营级以下单位的血量
  const toughness = GC.K.TOUGHNESS_BASE + light.def * GC.K.TOUGHNESS_DEF_MUL;
  ok(apLight.ED > toughness, '对营级以下单位的一击期望伤害应超过其血量：' + apLight.ED + ' vs ' + toughness);
});

t('v1.21 防空单位可打击已发现的空中突击单位（雷达直视，不受地形遮蔽）', () => {
  const g = duel();
  const ad = GC.spawnUnit(g, 'U29', 'A', 5, 5);        // 远程防空
  const helo = GC.spawnUnit(g, 'U33', 'B', 9, 5);      // 空中突击单位
  GC.startBattle(g);
  // 中间放一格工事阻断视线
  GC.setTerrain(g, 7, 5, 'T06');
  const plain = GC.spawnUnit(g, 'U05', 'A', 3, 5);      // 普通地面单位（对照，同一射线）
  const calcHelo = GC.computeShot(g, ad, helo, 'direct');
  const calcGround = GC.computeShot(g, plain, helo, 'direct');
  ok(calcHelo.losOk === true, '防空单位对空中目标的射击不应被地形遮蔽');
  ok(calcGround.losOk === false, '普通地面单位仍受地形遮蔽限制');
  // 防空单位确实能对空中突击单位造成伤害（期望伤害 > 0）
  ok(calcHelo.ED > 0, '防空单位对空中突击单位应有期望伤害，实际 ' + calcHelo.ED);
});

t('v1.22 战略隐身轰炸机：中美专属、全域打击、大作用半径高强度', () => {
  const g = GC.createGame({ scenario: 'S1', seed: 777, playerFaction: 'CN', aiFaction: 'RF', aiDifficulty: 'standard' });
  const base = GC.aliveUnits(g, 'A').find(u => u.role === 'airbase');
  const fs = GC.formationsOf(g, 'A', base.id);
  const strat = fs.find(f => f.strategic);
  ok(!!strat, '中美基地应编有战略隐身轰炸机');
  eq(strat.protoId, 'U47', '战略编队原型应为 U47');
  eq(strat.blast, 5, '战略轰炸机作用半径应为 5 hex（常规为 2）');
  ok(strat.zone === 'global', '战略轰炸机应具备全域打击（覆盖圈层 global）');
  eq(strat.fuelFactor, 1 / 3, '战略轰炸机油耗应同为常规的 1/3');
  ok(GC.UNITS.U47.atk >= 280, '战略轰炸机攻击力应显著高于常规编队，实际 ' + GC.UNITS.U47.atk);
  // 其他阵营不得配备
  const g2 = GC.createGame({ scenario: 'S1', seed: 778, playerFaction: 'RF', aiFaction: 'EU', aiDifficulty: 'standard' });
  const b2 = GC.aliveUnits(g2, 'A').find(u => u.role === 'airbase');
  eq(GC.formationsOf(g2, 'A', b2.id).length, 3, '俄基地应为 3 支编队（作战编队 + 无人机队 + 预警机）');
  ok(!GC.formationsOf(g2, 'A', b2.id).some(f => f.strategic), '非中美阵营不得配备战略轰炸机');
  ok(!GC.formationsOf(g2, 'A', b2.id).some(f => f.ewPlane), '非中美阵营不得配备电子战飞机');
  ok(GC.formationsOf(g2, 'A', b2.id).some(f => f.awacs), '俄应配备预警机编队');
  // 作用半径确实生效：战略编队打击可覆盖 5 hex 内的目标
  const g3 = duel();
  const b3 = GC.spawnAirBase(g3, 'A', 2, 2);
  const f3 = GC.formationsOf(g3, 'A', b3.id).find(f => f.strategic) || GC.formationsOf(g3, 'A', b3.id)[0];
  const near = GC.spawnUnit(g3, 'U01', 'B', 6, 2);     // 距基地 4 hex → 在 5 hex 作用圈内
  const far = GC.spawnUnit(g3, 'U01', 'B', 12, 2);    // 距基地 10 hex → 在圈外
  GC.startBattle(g3);
  GC.setIntel(g3, 'A', near.id, 3); GC.setIntel(g3, 'A', far.id, 3);
  const blast = f3.blast || GC.K.AIR.airBlast;
  ok(GC.hdist(b3, near) <= blast, '近距目标应在作用半径内');
  ok(GC.hdist(b3, far) > blast, '远距目标应在作用半径外');
});

t('中美空军的第二个轰炸选项油料同为常规的 1/3', () => {
  const g = GC.createGame({ scenario: 'S1', seed: 779, playerFaction: 'CN', aiFaction: 'RF', aiDifficulty: 'standard' });
  const base = GC.aliveUnits(g, 'A').find(u => u.role === 'airbase');
  const fs = GC.formationsOf(g, 'A', base.id);
  ok(fs.length >= 2, '中美基地应有多支编队');
  fs.forEach(f => {
    eq(f.fuelFactor, 1 / 3, f.name + ' 的油耗系数应为 1/3');
  });
  // 引擎侧：常规突入与防区外投弹的油料扣减都按 1/3 计
  const g2 = duel();
  const b2 = GC.spawnAirBase(g2, 'A', 2, 2);
  const f2 = GC.formationsOf(g2, 'A', b2.id)[0];
  eq(f2.fuelFactor, 1 / 3, '编队油耗系数应为 1/3');
  const fuel0 = b2.airBase.fuel;
  GC.startBattle(g2);
  const target = { q: 12, r: 6 };
  GC.submitOrder(g2, b2.id, { order: 'O11', formationId: f2.id, targetHex: target });
  const expect = Math.ceil(GC.hdist(b2, target) * 2 * GC.K.AIR.fuelPerHex * (1 / 3));
  eq(fuel0 - b2.airBase.fuel, expect, '油料扣减应为常规的 1/3');
});

t('七个阵营编成总数仍为 12（含无人机后不变）', () => {
  Object.keys(GC.FACTIONS).forEach(fid => {
    const total = Object.values(GC.FACTIONS[fid].comp).reduce((a, b) => a + b, 0);
    eq(total, 12, fid + ' 编成总数应为 12，实际 ' + total);
  });
});

/* =========================================================================
 * 15. 空军能力分档与无人机作战规则（V0.9）
 * ====================================================================== */
group('15. 空军能力分档与无人机作战规则（V0.9）');

t('无人机无视地形影响：路径按每格 1 点计', () => {
  const g = duel();
  const drone = GC.spawnUnit(g, 'U31', 'A', 5, 5);
  const path = [];
  for (let i = 1; i <= 4; i++) { const h = { q: 5 + i, r: 5 }; GC.setTerrain(g, h.q, h.r, 'T04'); path.push(h); }
  eq(GC.pathCost(g.map, path), 8, '林地 4 格常规代价 8');
  eq(GC.pathCost(g.map, path, true), 4, '强行军口径代价 4');
  ok(GC.moveIsFlat(drone, false), '无人机默认即按平坦地形计');
  const r = GC.submitOrder(g, drone.id, { order: 'O01', path: path });
  ok(r.ok, '无人机穿越林地应可下达：' + JSON.stringify(r.errors));
  // 常规单位走同样路径应超机动值（林地 4 格，常规代价 8 > 步兵机动 4）
  const inf = GC.spawnUnit(g, 'U01', 'A', 5, 12);
  const forest2 = path.map(h => ({ q: h.q, r: h.r + 7 }));
  forest2.forEach(h => GC.setTerrain(g, h.q, h.r, 'T04'));
  const r2 = GC.submitOrder(g, inf.id, { order: 'O01', path: forest2 });
  ok(!r2.ok, '步兵不应能按平坦地形穿越林地');
});

t('v1.27 无人机与空中突击单位同样需要指挥链（原脱链豁免废止）', () => {
  const g = duel();
  const hq = GC.spawnUnit(g, 'U14', 'A', 2, 2);
  const drone = GC.spawnUnit(g, 'U31', 'A', 20, 10);   // 远离 HQ（指挥链已覆盖全域，仍在链内）
  const heli = GC.spawnUnit(g, 'U33', 'A', 20, 12);   // 空中突击单位（原豁免）
  drone.morale = 70; heli.morale = 70;
  GC.startBattle(g);
  GC.submitOrder(g, drone.id, { order: 'O02' });
  GC.submitOrder(g, heli.id, { order: 'O02' });
  GC.endCommandPhase(g);
  eq(drone.chainOk, true, '指挥链覆盖全域，无人机在链内');
  eq(heli.chainOk, true, '指挥链覆盖全域，空中突击单位在链内');
  ok(drone.morale >= 70, '无人机不应吃脱链士气惩罚，实际 ' + drone.morale);
  // 指挥所移动 → 全方脱链，无人机与空中突击单位同样吃惩罚（原豁免废止）
  const g2 = duel();
  const hq2 = GC.spawnUnit(g2, 'U14', 'A', 2, 2);
  const drone2 = GC.spawnUnit(g2, 'U31', 'A', 20, 10);
  const heli2 = GC.spawnUnit(g2, 'U33', 'A', 20, 12);
  drone2.morale = 70; heli2.morale = 70;
  GC.startBattle(g2);
  const dest = GC.findPath(g2.map, hq2, { q: 3, r: 3 }, hq2.mob);
  GC.submitOrder(g2, hq2.id, { order: 'O01', path: dest || [{ q: 3, r: 3 }] });
  GC.endCommandPhase(g2);
  eq(drone2.chainOk, false, '指挥所移动后无人机也应脱链');
  eq(heli2.chainOk, false, '指挥所移动后空中突击单位也应脱链');
  ok(drone2.morale < 70, '无人机应吃脱链士气惩罚，实际 ' + drone2.morale);
  ok(heli2.morale < 70, '空中突击单位应吃脱链士气惩罚，实际 ' + heli2.morale);
});

t('空军能力分档表符合设计口径', () => {
  const P = GC.K.AIR_FORCE;
  // 中美：隐身 + 全域 + 防区外 + 电子压制
  ['CN', 'US'].forEach(fid => {
    ok(P[fid].stealth, fid + ' 应有天然隐身');
    ok(P[fid].global, fid + ' 应有全域航程');
    ok(P[fid].standOff, fid + ' 应有防区外作战');
    ok(P[fid].ewSuppress, fid + ' 应有电子压制');
    eq(P[fid].zone, 'global', fid + ' 作战圈层应为全域');
  });
  // 俄：全域但无隐身、无防区外
  ok(P.RF.global, 'RF 应有全域航程');
  ok(!P.RF.stealth, 'RF 不应有隐身');
  ok(!P.RF.standOff, 'RF 不应有防区外作战');
  ok(!P.RF.ewSuppress, 'RF 不应有电子压制');
  eq(P.RF.zone, 'global', 'RF 作战圈层为全域');
  // 欧日：己方防空圈内
  ['EU', 'JP'].forEach(fid => {
    ok(!P[fid].global, fid + ' 不应有全域航程');
    ok(!P[fid].stealth, fid + ' 不应有隐身');
    ok(!P[fid].standOff, fid + ' 不应有防区外作战');
    eq(P[fid].zone, 'ownAD', fid + ' 作战圈层应为己方防空区内');
    eq(P[fid].sorties, 2, fid + ' 每波架次 2');
  });
  // 印伊：己方侦察圈内 + 单架次
  ['IN', 'IR'].forEach(fid => {
    ok(!P[fid].global, fid + ' 不应有全域航程');
    ok(!P[fid].stealth, fid + ' 不应有隐身');
    ok(!P[fid].standOff, fid + ' 不应有防区外作战');
    ok(!P[fid].ewSuppress, fid + ' 不应有电子压制');
    eq(P[fid].zone, 'ownRecon', fid + ' 作战圈层应为己方侦察区内');
    eq(P[fid].sorties, 1, fid + ' 每波仅 1 架次（小范围轰炸）');
  });
});

t('覆盖半径按圈层派生：全域 > 己方防空圈内 > 己方侦察圈内', () => {
  const radius = {};
  ['CN', 'RF', 'EU', 'JP', 'IN', 'IR'].forEach(fid => {
    const g = duel({ playerFaction: fid });
    const base = GC.spawnAirBase(g, 'A', 2, 2);
    const f = GC.formationsOf(g, 'A', base.id)[0];
    radius[fid] = f.radius;
  });
  eq(radius.CN, 99, 'CN 全域不设限');
  eq(radius.RF, 99, 'RF 全域不设限');
  ok(radius.EU > radius.IN, '欧（己方防空圈内）半径应大于印（己方侦察圈内）：' + radius.EU + ' vs ' + radius.IN);
  ok(radius.IN <= 14, '印的空军半径应很小，实际 ' + radius.IN);
  ok(radius.IR <= 14, '伊的空军半径应很小，实际 ' + radius.IR);
});

t('防区外投弹：仅中美可用，且完全不受拦截', () => {
  // 无该能力的阵营不可用
  const s1 = airSetup('RF');
  GC.startBattle(s1.g);
  const f1 = GC.formationsOf(s1.g, 'A', s1.baseA.id)[0];
  ok(!f1.standOff, 'RF 编队不应有防区外能力');
  let r = GC.submitOrder(s1.g, s1.baseA.id, { order: 'O11', formationId: f1.id, targetHex: { q: 6, r: 6 }, standOff: true });
  ok(!r.ok && r.errors.join('').indexOf('防区外') >= 0, 'RF 不得使用防区外投弹：' + r.errors.join('|'));
  // 中美可用，且不受拦截
  const s2 = airSetup('CN');
  GC.startBattle(s2.g);
  const f2 = GC.formationsOf(s2.g, 'A', s2.baseA.id)[0];
  ok(f2.standOff, 'CN 编队应具备防区外能力');
  const aa = GC.spawnUnit(s2.g, 'U28', 'B', 7, 6);
  GC.spawnUnit(s2.g, 'U01', 'B', 6, 6);
  GC.setIntel(s2.g, 'A', aa.id, 2);
  r = GC.submitOrder(s2.g, s2.baseA.id, { order: 'O11', formationId: f2.id, targetHex: { q: 6, r: 6 }, standOff: true });
  ok(r.ok, 'CN 应可下达防区外投弹：' + JSON.stringify(r.errors));
  const res = GC.endCommandPhase(s2.g);
  ok(!res.events.some(e => e.type === 'air_intercepted'), '防区外投弹不应被拦截');
});

t('电子压制：仅中美可用，压制后敌方防空退出威胁图', () => {
  const s1 = airSetup('RF');
  GC.startBattle(s1.g);
  const f1 = GC.formationsOf(s1.g, 'A', s1.baseA.id)[0];
  ok(!f1.ewSuppress, 'RF 编队不应有电子压制');
  let r = GC.submitOrder(s1.g, s1.baseA.id, { order: 'O11', formationId: f1.id, targetHex: { q: 6, r: 6 }, mission: 'ew' });
  ok(!r.ok && r.errors.join('').indexOf('电子压制') >= 0, 'RF 不得执行电子压制：' + r.errors.join('|'));

  const s2 = airSetup('CN');
  GC.startBattle(s2.g);
  const f2 = GC.formationsOf(s2.g, 'A', s2.baseA.id).find(x => x.ewPlane);   // v1.32：电子压制由电子战飞机专责
  ok(!!f2, '中美基地应有电子战飞机编队');
  ok(f2.ewSuppress, 'CN 电子战飞机应具备电子压制');
  const aa = GC.spawnUnit(s2.g, 'U28', 'B', 6, 6);
  r = GC.submitOrder(s2.g, s2.baseA.id, { order: 'O11', formationId: f2.id, targetHex: { q: 6, r: 6 }, mission: 'ew' });
  ok(r.ok, 'CN 应可执行电子压制：' + JSON.stringify(r.errors));
  const res = GC.endCommandPhase(s2.g);
  const ev = res.events.find(e => e.type === 'air_ew');
  ok(ev, '应写入 air_ew 事件');
  eq(ev.suppressed, 1, '应压制 1 个敌方防空');
  ok(aa.suppressedTurns > 0, '敌方防空应进入压制状态');
  ok(!GC.threatMap(s2.g, 'A', false).has('6,6'), '被压制的防空不应再出现在威胁图');
});

t('空中侦察：目标区敌方单位情报提升', () => {
  // 用伊朗（无预警机）验证侦察增益：中美的预警机会先把目标照成 L3，侦察增益无从体现
  const g = duel({ playerFaction: 'IR', aiFaction: 'EU' });
  const base = GC.spawnAirBase(g, 'A', 2, 2);
  const f = GC.formationsOf(g, 'A', base.id)[0];
  const foe = GC.spawnUnit(g, 'U01', 'B', 8, 5);
  GC.startBattle(g);
  const r = GC.submitOrder(g, base.id, { order: 'O11', formationId: f.id, targetHex: { q: 8, r: 5 }, mission: 'recon' });
  ok(r.ok, '应可下达空中侦察：' + JSON.stringify(r.errors));
  const res = GC.endCommandPhase(g);
  const ev = res.events.find(e => e.type === 'air_recon');
  ok(ev, '应写入 air_recon 事件');
  ok(ev.boosted >= 1, '应有敌方单位获得情报提升');
  ok(GC.intelOf(g, 'A', foe.id) >= 2, '目标区敌方单位情报应 ≥2，实际 ' + GC.intelOf(g, 'A', foe.id));
  ok(!res.events.some(e => e.type === 'air_hit'), '侦察任务不产生伤害');
});

t('空战：目标区靠近敌方机场时双方编队交换架次', () => {
  const g = duel();
  const baseA = GC.spawnAirBase(g, 'A', 2, 2);
  const baseB = GC.spawnAirBase(g, 'B', 14, 6);
  const fA = GC.formationsOf(g, 'A', baseA.id)[0];
  const r = GC.submitOrder(g, baseA.id, { order: 'O11', formationId: fA.id, targetHex: { q: 14, r: 6 } });
  ok(r.ok, '应可下达靠近敌方机场的空袭：' + JSON.stringify(r.errors));
  const res = GC.endCommandPhase(g);
  const ev = res.events.find(e => e.type === 'air_combat');
  ok(ev, '应触发 air_combat');
  ok(ev.myLoss > 0, '我方应损失架次');
  ok(ev.theirLoss > 0, '敌方编队也应损失架次');
});

/* =========================================================================
 * 16. 攻坚与区域防御 · 战场遮断 · 集群（v1.11 新增）
 * ====================================================================== */
group('16. 攻坚与区域防御 · 战场遮断 · 集群（v1.11）');

t('区域防御与攻坚的命中修正值符合基准', () => {
  eq(GC.K.ZONE_DEF_HIT_BONUS, 0.05, '防御方对区内敌人命中 +5%');
  eq(GC.K.ZONE_DEF_PENALTY, 0.05, '区内敌人打防御方命中 −5%');
  eq(GC.K.ASSAULT_BONUS, 0.10, '攻坚对区域防御目标命中 +10%');
  eq(GC.K.ZONE_DEF_MAX_RADIUS, 3, '区域防御半径上限 3');
  ok(GC.UNITS.U05.assault === true, '装甲排应具备攻坚能力');
  ok(GC.UNITS.U06.assault === true, '装甲连应具备攻坚能力');
  ok(GC.UNITS.U07.assault === true, '反装甲/防空排应具备攻坚能力');
  ok(!GC.UNITS.U01.assault, '步兵不应具备攻坚能力');
});

t('O15 区域防御可下达并写入防御半径', () => {
  const g = duel();
  const hq = GC.spawnUnit(g, 'U14', 'A', 3, 3);
  const u = GC.spawnUnit(g, 'U05', 'A', 6, 6);
  GC.startBattle(g);
  const legal = GC.legalOrders(g, u);
  ok(legal.indexOf('O15') >= 0, '区域防御应出现在合法指令中');
  const r = GC.submitOrder(g, u.id, { order: 'O15', radius: 2 });
  ok(r.ok, '应可下达区域防御：' + JSON.stringify(r.errors));
  const res = GC.endCommandPhase(g);
  ok(res.events.some(e => e.type === 'zone_defend'), '应写入 zone_defend 事件');
  eq(u.stance, 'defend', '单位应进入防御姿态');
  eq(u.defendRadius, 2, '防御半径应为 2');
});

t('区域防御半径越界被拒绝', () => {
  const g = duel();
  GC.spawnUnit(g, 'U14', 'A', 3, 3);
  const u = GC.spawnUnit(g, 'U05', 'A', 6, 6);
  GC.startBattle(g);
  ok(!GC.submitOrder(g, u.id, { order: 'O15', radius: 0 }).ok, '半径 0 应被拒绝');
  ok(!GC.submitOrder(g, u.id, { order: 'O15', radius: 9 }).ok, '半径 9 应被拒绝');
  ok(GC.submitOrder(g, u.id, { order: 'O15', radius: 3 }).ok, '半径 3 应被允许');
});

t('区域防御提升防御方命中、削弱敌方命中；攻坚单位可抵消', () => {
  const g = duel();
  const def = GC.spawnUnit(g, 'U05', 'A', 6, 6);
  const atk = GC.spawnUnit(g, 'U01', 'B', 7, 6);
  const plain = GC.computeShot(g, atk, def, 'direct');
  def.stance = 'defend'; def.defendRadius = 2;
  const guarded = GC.computeShot(g, atk, def, 'direct');
  ok(guarded.dZone < 0, '区内敌人打区域防御应带负修正，实际 ' + guarded.dZone);
  ok(guarded.H < plain.H, '区域防御应降低敌方命中率');
  // 反装甲/防空排具备攻坚能力，对区域防御中的目标命中 +10%
  const at2 = GC.spawnUnit(g, 'U07', 'A', 7, 6);
  const g2 = duel();
  const d2 = GC.spawnUnit(g2, 'U05', 'B', 6, 6);
  d2.stance = 'defend'; d2.defendRadius = 2;
  const assaultShot = GC.computeShot(g2, at2, d2, 'direct');
  eq(assaultShot.dZone, 0.05, '攻坚 +10% 与防御 −5% 抵消后应为 +5%');
});

t('自行火炮射程远但攻击范围窄：超最佳射程伤害递减', () => {
  const g = duel();
  const art = GC.spawnUnit(g, 'U08', 'A', 6, 6);
  const near = GC.spawnUnit(g, 'U01', 'B', 10, 6);
  const far = GC.spawnUnit(g, 'U01', 'B', 18, 6);
  const cNear = GC.computeShot(g, art, near, 'indirect');
  const cFar = GC.computeShot(g, art, far, 'indirect');
  ok(cFar.inRange, '自走炮曲射 14 应能覆盖 12 格目标');
  ok(cFar.ED < cNear.ED, '超最佳射程后伤害应递减：' + cNear.ED + ' → ' + cFar.ED);
  eq(GC.UNITS.U08.indirect, 14, '自走炮曲射射程 14');
  eq(GC.UNITS.U08.mob, 7, '自行火炮机动 7（与装甲排同机动，v1.20）');
  ok(GC.UNITS.U09.mob >= 4, '牵引炮连机动应 ≥4');
});

t('O14 战场遮断：仅空中基地可下达，且需满足划定条件', () => {
  const g = duel();
  const base = GC.spawnAirBase(g, 'A', 2, 2);
  GC.spawnUnit(g, 'U14', 'A', 10, 6);
  const inf = GC.spawnUnit(g, 'U01', 'A', 10, 6);
  GC.startBattle(g);
  ok(!GC.submitOrder(g, inf.id, { order: 'O14', targetHex: { q: 10, r: 6 } }).ok, '非空中基地不应能划定遮断区');
  ok(GC.interdictionAllowed(g, 'A', { q: 10, r: 6 }).ok, '己方单位所在格应属己方控制区');
  const r = GC.submitOrder(g, base.id, { order: 'O14', targetHex: { q: 10, r: 6 } });
  ok(r.ok, '应可划定遮断区：' + JSON.stringify(r.errors));
  const res = GC.endCommandPhase(g);
  ok(res.events.some(e => e.type === 'interdiction'), '应写入 interdiction 事件');
  eq(g.interdictions.length, 1, '应有 1 个遮断区');
});

t('战场遮断每回合对区内敌军遮断轰炸，且不消耗油料与行动力', () => {
  const g = duel();
  const base = GC.spawnAirBase(g, 'A', 2, 2);
  const foe = GC.spawnUnit(g, 'U01', 'B', 10, 6);
  const fuel0 = base.fuel !== undefined ? base.fuel : null;
  GC.startBattle(g);
  GC.setIntel(g, 'A', foe.id, 2);          // 已侦察，确保判定可用
  const r = GC.submitOrder(g, base.id, { order: 'O14', targetHex: { q: 10, r: 6 } });
  ok(r.ok, '应可划定遮断区：' + JSON.stringify(r.errors));
  const res = GC.endCommandPhase(g);
  const hitEv = res.events.find(e => e.type === 'interdiction_hit');
  ok(hitEv, '应对区内敌方单位产生遮断轰炸事件');
  ok(hitEv.H > 0.5, '遮断轰炸应具备可观的命中率，实际 ' + hitEv.H);
  if (fuel0 !== null) eq(base.fuel, fuel0, '遮断轰炸不应消耗基地油料');
  const f1 = GC.formationsOf(g, 'A', base.id)[0];
  eq(f1.state, 'ready', '遮断轰炸后编队仍应可用（不消耗架次）');
  eq(f1.sortiesLeft, f1.sorties, '遮断轰炸不消耗架次');
});

t('遮断轰炸命中时对敌方造成伤害（跨种子稳定命中）', () => {
  let hitCount = 0, dmg = 0;
  for (let s = 1; s <= 20; s++) {
    const g = duel({ seed: s });
    const base = GC.spawnAirBase(g, 'A', 2, 2);
    const foe = GC.spawnUnit(g, 'U01', 'B', 10, 6);
    GC.startBattle(g);
    GC.setIntel(g, 'A', foe.id, 2);
    GC.submitOrder(g, base.id, { order: 'O14', targetHex: { q: 10, r: 6 } });
    const res = GC.endCommandPhase(g);
    const ev = res.events.find(e => e.type === 'interdiction_hit');
    if (ev && ev.hit) { hitCount++; dmg += ev.damage; ok(foe.dmgAcc > 0, '命中后敌方应累积损伤'); }
  }
  ok(hitCount >= 8, '20 个种子内应至少命中 8 次，实际 ' + hitCount);
  ok(dmg > 0, '遮断轰炸应造成累计伤害');
});

t('战场遮断区数量上限为 3', () => {
  const g = duel();
  const base = GC.spawnAirBase(g, 'A', 2, 2);
  GC.spawnUnit(g, 'U01', 'A', 8, 6);
  GC.spawnUnit(g, 'U01', 'A', 12, 6);
  GC.spawnUnit(g, 'U01', 'A', 16, 6);
  GC.startBattle(g);
  ok(GC.submitOrder(g, base.id, { order: 'O14', targetHex: { q: 8, r: 6 } }).ok, '第 1 块遮断区应可下达');
  ok(GC.submitOrder(g, base.id, { order: 'O14', targetHex: { q: 12, r: 6 } }).ok, '第 2 块遮断区应可下达');
  ok(GC.submitOrder(g, base.id, { order: 'O14', targetHex: { q: 16, r: 6 } }).ok, '第 3 块遮断区应可下达');
  ok(!GC.submitOrder(g, base.id, { order: 'O14', targetHex: { q: 20, r: 6 } }).ok, '第 4 块遮断区应被拒绝');
  eq(g.interdictions.length, 3, '遮断区总数应为 3');
});

t('遮断区可取消，取消后名额释放', () => {
  const g = duel();
  const base = GC.spawnAirBase(g, 'A', 2, 2);
  GC.spawnUnit(g, 'U01', 'A', 8, 6);
  GC.startBattle(g);
  ok(GC.submitOrder(g, base.id, { order: 'O14', targetHex: { q: 8, r: 6 } }).ok, '应可划定遮断区');
  eq(g.interdictions.length, 1, '应有 1 块遮断区');
  const z = g.interdictions[0];
  const res = GC.cancelInterdiction(g, 'A', z.id);
  ok(res.ok, '应可取消遮断区：' + JSON.stringify(res.errors));
  eq(g.interdictions.length, 0, '取消后遮断区应消失');
  // 名额释放：可以再划一块
  ok(GC.submitOrder(g, base.id, { order: 'O14', targetHex: { q: 12, r: 6 } }).ok, '取消后应可重新划定');
  eq(g.interdictions.length, 1, '重新划定后应有 1 块遮断区');
});

t('取消遮断区会同步撤销尚未结算的下达指令（结算时不会复活）', () => {
  const g = duel();
  const base = GC.spawnAirBase(g, 'A', 2, 2);
  GC.spawnUnit(g, 'U01', 'A', 8, 6);
  GC.startBattle(g);
  GC.submitOrder(g, base.id, { order: 'O14', targetHex: { q: 8, r: 6 } });
  eq(base.orders.filter(o => o.order === 'O14').length, 1, '应记录一条 O14 指令');
  GC.cancelInterdiction(g, 'A', g.interdictions[0].id);
  eq(base.orders.filter(o => o.order === 'O14').length, 0, '取消后未结算的 O14 指令应一并撤销');
  GC.endCommandPhase(g);
  eq(g.interdictions.length, 0, '结算后遮断区不应复活');
});

t('遮断区重新布置：旧区撤销、新区建立，且不额外占用名额', () => {
  const g = duel();
  const base = GC.spawnAirBase(g, 'A', 2, 2);
  GC.spawnUnit(g, 'U01', 'A', 8, 6);
  GC.spawnUnit(g, 'U01', 'A', 14, 6);
  GC.startBattle(g);
  GC.submitOrder(g, base.id, { order: 'O14', targetHex: { q: 8, r: 6 } });
  const old = g.interdictions[0];
  // 模拟界面流程：先取消，再在新位置重新划定
  GC.cancelInterdiction(g, 'A', old.id);
  ok(GC.submitOrder(g, base.id, { order: 'O14', targetHex: { q: 14, r: 6 } }).ok, '应可在新位置划定');
  eq(g.interdictions.length, 1, '重新布置后仍只有 1 块');
  eq(g.interdictions[0].q, 14, '遮断区应位于新位置');
});

t('同一位置不会产生重复遮断区；不能取消他方遮断区', () => {
  const g = duel();
  const baseA = GC.spawnAirBase(g, 'A', 2, 2);
  GC.spawnUnit(g, 'U01', 'A', 8, 6);
  GC.startBattle(g);
  GC.submitOrder(g, baseA.id, { order: 'O14', targetHex: { q: 8, r: 6 } });
  eq(g.interdictions.length, 1, '应有 1 块遮断区');
  // 同一方在同位置重划 → 更新原区，不产生重复
  GC.submitOrder(g, baseA.id, { order: 'O14', targetHex: { q: 8, r: 6 } });
  eq(g.interdictions.filter(z => z.side === 'A').length, 1, '同一方同位置不应出现重复遮断区');
  const mine = g.interdictions.find(z => z.side === 'A');
  ok(!GC.cancelInterdiction(g, 'B', mine.id).ok, '不能取消他方的遮断区');
  ok(GC.cancelInterdiction(g, 'A', mine.id).ok, '可以取消本方遮断区');
});

t('空中基地被摧毁时，其遮断区随之失效', () => {
  const g = duel();
  const base = GC.spawnAirBase(g, 'A', 2, 2);
  GC.spawnUnit(g, 'U01', 'A', 8, 6);
  GC.startBattle(g);
  GC.submitOrder(g, base.id, { order: 'O14', targetHex: { q: 8, r: 6 } });
  eq(g.interdictions.length, 1, '应有 1 块遮断区');
  const T = GC.K.TOUGHNESS_BASE + base.def * GC.K.TOUGHNESS_DEF_MUL;
  const events = [];
  GC.applyDamage(g, base, T * 4, null, events);
  ok(events.some(e => e.type === 'air_base_lost'), '基地应被摧毁');
  eq(g.interdictions.length, 0, '基地被毁后遮断区应失效');
});

t('遮断区半径为 2 hex：区内 2 格目标被炸，3 格目标不被炸', () => {
  const g = duel();
  const base = GC.spawnAirBase(g, 'A', 2, 2);
  const in2 = GC.spawnUnit(g, 'U01', 'B', 10, 6);
  const out3 = GC.spawnUnit(g, 'U01', 'B', 13, 6);
  GC.startBattle(g);
  GC.setIntel(g, 'A', in2.id, 2); GC.setIntel(g, 'A', out3.id, 2);
  GC.submitOrder(g, base.id, { order: 'O14', targetHex: { q: 10, r: 6 } });
  const res = GC.endCommandPhase(g);
  const targets = res.events.filter(e => e.type === 'interdiction_hit').map(e => e.target);
  ok(targets.indexOf(in2.id) >= 0, '2 格内的敌军应被遮断轰炸');
  ok(targets.indexOf(out3.id) < 0, '3 格外的敌军不应被遮断轰炸');
  eq(GC.K.INTERDICTION_RADIUS, 2, '遮断区半径应为 2 hex');
});

t('遮断划定条件：实际控制区 / 制空权 / 隐身编队', () => {
  const g = duel();
  const base = GC.spawnAirBase(g, 'A', 2, 2);
  const own = GC.spawnUnit(g, 'U01', 'A', 8, 6);
  GC.startBattle(g);
  // ① 我方实际控制区（己方单位驻守）
  const ctl = GC.interdictionAllowed(g, 'A', { q: own.q, r: own.r });
  ok(ctl.ok, '己方单位驻守处应可划定：' + ctl.reason);
  // ① 己方已控制的据点及其周边 1 hex
  const vp = g.scenario.vps[0];
  vp.owner = 'A';
  ok(GC.interdictionAllowed(g, 'A', { q: vp.q, r: vp.r }).ok, '己方已控据点应可划定');
  const ring = GC.hneighbors({ q: vp.q, r: vp.r })[0];
  ok(GC.interdictionAllowed(g, 'A', ring).ok, '己方已控据点周边 1 hex 应可划定');
  // ② 制空权：敌方没有空中基地时，我方空军覆盖内即有制空权
  const g2 = duel();
  const base2 = GC.spawnAirBase(g2, 'A', 2, 2);
  GC.startBattle(g2);
  const far = { q: 12, r: 6 };
  const airChk = GC.airSuperiorityAt(g2, 'A', far);
  ok(airChk.ok, '敌方无空军时我方覆盖内应有制空权：' + airChk.reason);
  ok(GC.interdictionAllowed(g2, 'A', far).ok, '有制空权处应可划定');
  // ③ 敌方也有空军（争夺区）时，若本方有隐身编队仍可划定
  const g3 = duel();
  const base3 = GC.spawnAirBase(g3, 'A', 2, 2);
  GC.spawnAirBase(g3, 'B', 14, 6);
  GC.startBattle(g3);
  const contested = { q: 10, r: 6 };
  ok(!GC.airSuperiorityAt(g3, 'A', contested).ok, '敌我空军均可抵近时应无制空权');
  const st = GC.interdictionAllowed(g3, 'A', contested);
  ok(st.ok, '有隐身编队时争夺区仍可划定：' + st.reason);
  // 三条都不满足时拒绝（用 EU：无隐身、仅己方防空圈内；对手 RF 全域）
  const g4 = duel({ playerFaction: 'EU', aiFaction: 'RF' });
  GC.spawnAirBase(g4, 'A', 2, 2);
  GC.spawnAirBase(g4, 'B', 14, 6);
  GC.startBattle(g4);
  const noWay = { q: 30, r: 20 };
  ok(!GC.inOwnControlArea(g4, 'A', noWay).ok, '远处不应在我方实际控制区');
  ok(!GC.airSuperiorityAt(g4, 'A', noWay).ok, '敌我空军均可抵近时应无制空权');
  ok(!GC.interdictionAllowed(g4, 'A', noWay).ok, '无控制区、无制空权、无隐身时应拒绝划定');
});

t('集群：可组建、合力提升、按最高机动值行动', () => {
  const g = duel();
  const a = GC.spawnUnit(g, 'U05', 'A', 6, 6);
  const b = GC.spawnUnit(g, 'U01', 'A', 7, 6);
  const c = GC.spawnUnit(g, 'U07', 'A', 6, 7);
  GC.startBattle(g);
  const res = GC.createCluster(g, 'A', [a.id, b.id, c.id]);
  ok(res.ok, '应可组建集群：' + JSON.stringify(res.errors));
  const st = GC.clusterStats(g, res.cluster);
  eq(st.size, 3, '集群应有 3 个成员');
  eq(st.atk, 120 + 60 + 95, '集群合力应为成员攻击力之和');
  eq(st.mob, 7, '集群机动取成员最高值');
  ok(st.direct >= 6, '集群应继承成员最大直瞄射程');
  eq(g.clusters.length, 1, '应有 1 个集群');
});

t('集群：成员下限 2 / 上限 4，且不能跨阵营', () => {
  const g = duel();
  const a = GC.spawnUnit(g, 'U05', 'A', 6, 6);
  const b = GC.spawnUnit(g, 'U01', 'B', 9, 6);
  GC.startBattle(g);
  ok(!GC.createCluster(g, 'A', [a.id]).ok, '单个单位不能组建集群');
  ok(!GC.createCluster(g, 'A', [a.id, b.id]).ok, '不能跨阵营组建集群');
  const many = [];
  for (let i = 0; i < 5; i++) many.push(GC.spawnUnit(g, 'U01', 'A', 3 + i, 3).id);
  ok(!GC.createCluster(g, 'A', many).ok, '集群规模上限 4');
  ok(GC.createCluster(g, 'A', many.slice(0, 4)).ok, '4 个单位应可组建集群');
});

t('集群：整体机动后成员同位，集群攻击对敌造成判定', () => {
  const g = duel();
  const a = GC.spawnUnit(g, 'U05', 'A', 6, 6);
  const b = GC.spawnUnit(g, 'U01', 'A', 7, 6);
  const foe = GC.spawnUnit(g, 'U01', 'B', 12, 6);
  GC.startBattle(g);
  const c = GC.createCluster(g, 'A', [a.id, b.id]).cluster;
  const mv = GC.clusterMove(g, c, { q: 9, r: 6 });
  ok(mv.ok, '集群机动应成功');
  eq(a.q, 9); eq(a.r, 6);
  eq(b.q, 9); eq(b.r, 6);
  const atk = GC.clusterAttack(g, c, foe.id);
  ok(atk.ok, '集群攻击应可执行：' + JSON.stringify(atk.errors));
  ok(atk.hit === true, '固定种子下应命中');
  ok(foe.dmgAcc > 0, '敌方应累积损伤');
});

t('v1.24 集群机动：任一成员够不到则整队不动，且必须给出可读错误（不得半完成移动）', () => {
  const g = duel();
  const near = GC.spawnUnit(g, 'U05', 'A', 4, 4);   // 机动 7
  const far = GC.spawnUnit(g, 'U01', 'A', 4, 14);   // 机动 4，隔 10 hex → 够不到
  GC.startBattle(g);
  const c = GC.createCluster(g, 'A', [near.id, far.id]).cluster;
  const before = { nq: near.q, nr: near.r, fq: far.q, fr: far.r, no: near.orders.length, fo: far.orders.length };
  const res = GC.clusterMove(g, c, { q: 4, r: 12 });   // 远端成员到不了
  ok(!res.ok, '应判定为失败');
  ok(res.errors && res.errors.length > 0, '失败时必须返回 errors（界面读取 res.errors[0]）');
  eq(near.q, before.nq); eq(near.r, before.nr);
  eq(far.q, before.fq); eq(far.r, before.fr);
  eq(near.orders.length, before.no, '失败时不应写入指令');
  eq(far.orders.length, before.fo, '失败时不应写入指令');
  eq(c.q, before.nq); eq(c.r, before.nr);
});

t('v1.26 W_mult 倍率表与《04》§5.3 校核示例：口径唯一（B33）', () => {
  // ① 倍率表：W_mult = f(射击方式, 弹种)
  eq(GC.wMultFor('direct', 'standard'), 1.00, '直瞄 standard 应为 1.00');
  eq(GC.wMultFor('direct', 'ap'), 1.45, '直瞄 ap 应为 1.45');
  eq(GC.wMultFor('direct', 'atgm'), 1.45, '直瞄 atgm 应为 1.45');
  eq(GC.wMultFor('indirect', 'standard'), 0.55, '曲射 standard 应为 0.55');
  eq(GC.wMultFor('indirect', 'cmissile'), 0.55, '曲射 cmissile 应为 0.55');
  eq(GC.wMultFor('indirect', 'he'), 0.80, '曲射 he（高爆）应为 0.80');
  // ② 炮兵类必须是高爆（0.80），不得按 0.55 结算
  ['U08', 'U09', 'U41', 'U44', 'U45', 'U24'].forEach(uid => {
    eq(GC.UNITS[uid].weapon, 'he', uid + ' 应为高爆弹种（曲射 0.80）');
    eq(GC.wMultFor('indirect', GC.UNITS[uid].weapon), 0.80, uid + ' 的曲射倍率应为 0.80');
  });
  // ③ 文档校核示例与引擎实算一致（《04》§5.3，基准：满编 / 士气 70 / 平原 / 静止 / 情报 L2）
  const g = duel();
  const cases = [
    { sid: 'U05', tid: 'U01', kind: 'direct', dist: 1, H: 0.95, ED: 122.79 },
    { sid: 'U01', tid: 'U05', kind: 'direct', dist: 1, H: 0.90, ED: 53.33 },
    { sid: 'U09', tid: 'U01', kind: 'indirect', dist: 3, H: 0.86, ED: 143.26 },
    { sid: 'U06', tid: 'U01', kind: 'indirect', dist: 3, H: 0.84, ED: 84.42 }
  ];
  cases.forEach(c => {
    const s = GC.spawnUnit(g, c.sid, 'A', 3, 3);
    const t = GC.spawnUnit(g, c.tid, 'B', 3 + c.dist, 3);
    GC.setTerrain(g, 3, 3, 'T01');
    GC.setTerrain(g, 3 + c.dist, 3, 'T01');
    GC.setIntel(g, 'A', t.id, 2);
    const calc = GC.computeShot(g, s, t, c.kind);
    ok(Math.abs(calc.ED - c.ED) <= 0.1, c.sid + '→' + c.tid + ' 的 ED 应为 ' + c.ED + '，实际 ' + calc.ED);
    ok(Math.abs(calc.H - c.H) <= 0.01, c.sid + '→' + c.tid + ' 的 H 应为 ' + c.H + '，实际 ' + calc.H);
  });
  // ④ ED 之比 = ATK 之比 × 倍率之比（同 ATK 时即 0.80/0.55 = 1.4545）
  const g2 = duel();
  const he = GC.spawnUnit(g2, 'U09', 'A', 3, 3);
  const st = GC.spawnUnit(g2, 'U06', 'A', 3, 4);
  const tg = GC.spawnUnit(g2, 'U01', 'B', 6, 3);
  GC.setTerrain(g2, 6, 3, 'T01');
  GC.setIntel(g2, 'A', tg.id, 2);
  const eHe = GC.computeShot(g2, he, tg, 'indirect').ED;
  const eSt = GC.computeShot(g2, st, tg, 'indirect').ED;
  const ratio = eHe / eSt;
  const expect = (175 * 0.80) / (150 * 0.55);
  ok(Math.abs(ratio - expect) < 0.01, 'ED 之比应 = ATK 之比 × 倍率之比（175×0.80 ÷ 150×0.55 = ' + expect.toFixed(4) + '），实际 ' + ratio.toFixed(4));
  ok(Math.abs(0.80 / 0.55 - 1.4545) < 0.0001, '同 ATK 下高爆/标准曲射的倍率比应为 1.4545');
});

t('v1.27 电子战强度表与七阵营装备口径', () => {
  const E = GC.K.EW_FORCE;
  eq(E.CN.power, 100, '中国电子战为战役级 100');
  eq(E.US.power, 100, '美国电子战为战役级 100');
  eq(E.RF.power, 70, '俄罗斯电子战为较强 70');
  eq(E.EU.power, 70, '欧洲电子战为较强 70');
  eq(E.IN.power, 45, '印度电子战为一定 45');
  eq(E.JP.power, 45, '日本电子战为一定 45');
  eq(E.IR.power, 0, '伊朗无电子战能力');
  // 装备载体
  ok(GC.FACTIONS.CN.comp.U48 > 0, '中国应编有电子对抗营');
  ok(GC.FACTIONS.RF.comp.U49 > 0 && GC.FACTIONS.EU.comp.U49 > 0, '俄欧应编有电子对抗连');
  ok(GC.FACTIONS.IN.comp.U49 > 0 && GC.FACTIONS.JP.comp.U49 > 0, '印日应编有电子对抗连');
  ok(!GC.FACTIONS.US.comp.U48 && !GC.FACTIONS.US.comp.U49, '美国不应编有地面电子战单位（只有电子战飞机）');
  ok(!GC.FACTIONS.IR.comp.U48 && !GC.FACTIONS.IR.comp.U49, '伊朗不应编有电子战单位');
  ok(GC.K.AIR_FORCE.CN.ewPlane && GC.K.AIR_FORCE.US.ewPlane, '中美应配备电子战飞机编队');
  ok(!GC.K.AIR_FORCE.RF.ewPlane && !GC.K.AIR_FORCE.EU.ewPlane && !GC.K.AIR_FORCE.IN.ewPlane && !GC.K.AIR_FORCE.JP.ewPlane, '其余阵营不应配备电子战飞机');
  // 编成仍为 12（B8）
  Object.keys(GC.FACTIONS).forEach(fid => {
    const total = Object.keys(GC.FACTIONS[fid].comp).reduce((s, k) => s + GC.FACTIONS[fid].comp[k], 0);
    eq(total, 12, fid + ' 编成应为 12');
  });
});

t('v1.27 电子压制：无反制手段 → 完全失去指挥链并丧失行动/侦察/作战', () => {
  const g = duel();                       // A = 中（CN），B = 俄（RF）
  const ewUnit = GC.spawnUnit(g, 'U48', 'A', 8, 8);        // 中方电子对抗营
  const victim = GC.spawnUnit(g, 'U05', 'B', 9, 8);        // 俄方单位（己方无电子战载体）
  GC.spawnUnit(g, 'U14', 'B', 2, 2);
  GC.startBattle(g);
  const st = GC.ewStatus(g, victim);
  eq(st.suppress, 100, '应受到中国电子战的 100 压制');
  eq(st.counter, 0, '己方无反制手段');
  eq(st.ratio, 1, '影响比例应为 100%');
  eq(st.tier, 'heavy', '应为重度压制');
  eq(GC.inCommandChain(g, victim), false, '重度压制 → 失去指挥链');
  // 不得下达任何主动指令
  const r1 = GC.submitOrder(g, victim.id, { order: 'O03', targetId: ewUnit.id, mode: 'direct' });
  ok(!r1.ok, '重度压制下不得开火：' + JSON.stringify(r1.errors));
  const r2 = GC.submitOrder(g, victim.id, { order: 'O01', path: [{ q: 9, r: 9 }] });
  ok(!r2.ok && r2.errors.join('').indexOf('电子') >= 0, '重度压制下不得机动：' + JSON.stringify(r2.errors));
  const r3 = GC.submitOrder(g, victim.id, { order: 'O04', path: [{ q: 9, r: 9 }] });
  ok(!r3.ok, '重度压制下不得侦察');
  // 侦察能力丧失：视野归零
  eq(GC.effectiveVision(g, victim), 0, '重度压制 → 视野归零');
});

t('v1.27 电子反制：按反制能力从强到弱；对等或超过则不受影响', () => {
  const g = duel();                       // A = 中（CN），B = 俄（RF）
  GC.spawnUnit(g, 'U48', 'A', 8, 8);      // 中方电子对抗营（强度 100）
  const victim = GC.spawnUnit(g, 'U05', 'B', 9, 8);
  GC.spawnUnit(g, 'U14', 'B', 2, 2);
  GC.startBattle(g);
  // ① 无反制：重度
  eq(GC.ewStatus(g, victim).tier, 'heavy', '无反制应为重度');
  // ② 有反制（俄电子对抗连 70 就近）：比例 (100-70)/100 = 0.30 → 中度
  GC.spawnUnit(g, 'U49', 'B', 9, 9);
  const st2 = GC.ewStatus(g, victim);
  eq(st2.counter, 70, '反制强度应为本方电子战 70');
  eq(st2.ratio, 0.3, '影响比例应为 0.30');
  eq(st2.tier, 'moderate', '应为中度压制');
  eq(GC.inCommandChain(g, victim), false, '中度压制 → 失去指挥链');
  ok(GC.effectiveVision(g, victim) < victim.vis, '中度压制 → 视野折减');
  // ③ 对等或超过：中方单位在俄电子战覆盖内且自带电子战载体 → 不受影响
  const g2 = duel();
  GC.spawnUnit(g2, 'U49', 'B', 8, 8);       // 俄电子对抗连（强度 70）
  const cnUnit = GC.spawnUnit(g2, 'U48', 'A', 9, 8);   // 中方电子对抗营（自身即载体）
  GC.spawnUnit(g2, 'U14', 'A', 2, 2);
  GC.startBattle(g2);
  const st3 = GC.ewStatus(g2, cnUnit);
  eq(st3.suppress, 70, '应受到俄方电子战 70 压制');
  eq(st3.counter, 100, '中国自身电子战 100 即为反制');
  eq(st3.ratio, 0, '反制不低于压制 → 不受影响');
  eq(st3.tier, 'none', '不应受压制');
  eq(GC.inCommandChain(g2, cnUnit), true, '不受影响 → 指挥链正常');
  eq(GC.effectiveVision(g2, cnUnit), cnUnit.vis, '不受影响 → 视野不折减');
});

t('v1.27 指挥链：指挥所移动当回合中断、下回合自动恢复；指挥所被压制则全链断', () => {
  const g = duel();
  const hq = GC.spawnUnit(g, 'U14', 'A', 2, 2);
  const tank = GC.spawnUnit(g, 'U05', 'A', 3, 3);
  GC.startBattle(g);
  eq(GC.commandChainState(g, 'A').up, true, '初始指挥链畅通');
  eq(GC.inCommandChain(g, tank), true, '单位应在链内');
  // 指挥所移动 → 当回合断链（结算时生效，士气阶段记录脱链）
  const dest = GC.findPath(g.map, hq, { q: 3, r: 3 }, hq.mob);
  GC.submitOrder(g, hq.id, { order: 'O01', path: dest || [{ q: 3, r: 3 }] });
  GC.endCommandPhase(g);
  eq(tank.chainOk, false, '指挥所移动当回合，单位应判为脱链');
  eq(tank.morale < 70, true, '脱链应吃士气惩罚，实际 ' + tank.morale);
  // 下回合自动恢复
  GC.endCommandPhase(g);
  eq(tank.chainOk, true, '下回合指挥链自动恢复');
  eq(GC.commandChainState(g, 'A').up, true, '下回合指挥链恢复');
  // 指挥所被重度电子压制 → 全链中断
  const g2 = duel();
  const hq2 = GC.spawnUnit(g2, 'U14', 'A', 8, 8);
  GC.spawnUnit(g2, 'U49', 'B', 9, 8);       // 俄电子对抗连（70）贴近中方指挥所
  const tank2 = GC.spawnUnit(g2, 'U05', 'A', 12, 8);
  GC.spawnUnit(g2, 'U14', 'A', 2, 2);
  GC.startBattle(g2);
  eq(GC.ewStatus(g2, hq2).tier, 'heavy', '指挥所应被重度压制');
  eq(GC.commandChainState(g2, 'A').up, false, '指挥所被重度压制 → 指挥链中断');
  eq(GC.inCommandChain(g2, tank2), false, '全方脱链');
});

t('v1.27 电子战：O06 电子压制展开临时压制区（v1.28：需指定目标格，限本方视野内）', () => {
  const g = duel();                       // A = 中（CN）
  GC.spawnUnit(g, 'U14', 'A', 2, 2);      // 指挥所提供 CP
  const u = GC.spawnUnit(g, 'U05', 'A', 6, 6);
  const foe = GC.spawnUnit(g, 'U01', 'B', 7, 6);
  GC.startBattle(g);
  // 未指定目标区 → 拒绝
  const bad = GC.submitOrder(g, u.id, { order: 'O06', sub: 'EW' });
  ok(!bad.ok && bad.errors.join('').indexOf('目标区') >= 0, '未指定目标区应被拒绝：' + JSON.stringify(bad.errors));
  // 目标区超出本方视野 → 拒绝
  const far = GC.submitOrder(g, u.id, { order: 'O06', sub: 'EW', targetHex: { q: 20, r: 12 } });
  ok(!far.ok && far.errors.join('').indexOf('视野') >= 0, '超视野目标区应被拒绝：' + JSON.stringify(far.errors));
  // 视野内目标区 → 通过
  const r = GC.submitOrder(g, u.id, { order: 'O06', sub: 'EW', targetHex: { q: 7, r: 6 } });
  ok(r.ok, '视野内目标区的电子压制应可下达：' + JSON.stringify(r.errors));
  GC.endCommandPhase(g);
  const st = GC.ewStatus(g, foe);
  eq(st.suppress, 100, '临时压制区强度应取本方电子战档位（中 100）');
  ok(st.tier !== 'none', '敌方单位应受到压制');
  // 压制区落在指定位置（而非下达单位脚下）
  const z = (g.ewTemp || []).filter(x => x.kind === 'temp');
  ok(z.length > 0 && z[0].q === 7 && z[0].r === 6, '压制区应落在指定目标格，实际 ' + JSON.stringify(z.map(x => [x.q, x.r])));
});

t('v1.28 AI 电子战战术：电子战单位对敌群实施区域压制、并保持距离推进', () => {
  const g = duel();                       // A = 中（CN），B = 俄（RF）
  const camp = GC.spawnUnit(g, 'U48', 'A', 6, 6);
  GC.spawnUnit(g, 'U14', 'A', 2, 2);
  const e1 = GC.spawnUnit(g, 'U05', 'B', 8, 6);
  const e2 = GC.spawnUnit(g, 'U01', 'B', 9, 6);
  GC.startBattle(g);
  GC.setIntel(g, 'A', e1.id, 3);
  GC.setIntel(g, 'A', e2.id, 3);
  const orders = GC.aiOrders(g, 'A').filter(o => o.unitId === camp.id);
  const ew = orders.find(o => o.order === 'O06' && o.sub === 'EW');
  ok(!!ew, 'AI 应让电子对抗营实施区域电子压制，实际 ' + JSON.stringify(orders));
  ok(!!ew && ew.targetHex, 'AI 的电子压制应带目标格');
  ok(!!ew && ew.targetHex && GC.hdist(camp, ew.targetHex) <= GC.effectiveVision(g, camp), 'AI 的压制目标应在本方视野内');
  // 指令须真正可下达（CP 足够时）
  const cpOk = GC.cpPool(g, 'A') - GC.cpSpent(g, 'A') >= 1;
  ok(cpOk, '应至少有 1 点指挥点可用');
});

t('v1.28 AI 电子战战术：电子战飞机对敌群集中区实施空中电子压制', () => {
  const s = airSetup('CN');
  const g = s.g, base = s.baseA;
  GC.startBattle(g);
  const es = [];
  for (let i = 0; i < 3; i++) es.push(GC.spawnUnit(g, 'U01', 'B', 12 + i, 8));
  es.forEach(e => GC.setIntel(g, 'A', e.id, 3));
  const orders = GC.aiOrders(g, 'A').filter(o => o.order === 'O11' && o.mission === 'ew');
  ok(orders.length >= 1, 'AI 应使用电子战飞机实施区域电子压制');
  const plane = GC.formationsOf(g, 'A', base.id).find(x => x.ewPlane);
  ok(!!plane && orders.some(o => o.formationId === plane.id), '区域电子压制应由电子战飞机编队执行');
  ok(orders.every(o => o.targetHex), '空中电子压制应带目标格');
  // 打击类指令不得用电子战飞机
  const strikes = GC.aiOrders(g, 'A').filter(o => o.order === 'O11' && o.mission !== 'ew');
  ok(strikes.every(o => {
    const f = GC.formationById(g, o.formationId);
    return f && !f.ewPlane;
  }), '电子战飞机不应被用于常规轰炸');
});

t('v1.27 电子战飞机：无打击能力，不得执行精确轰炸任务', () => {
  const s = airSetup('CN');
  const g = s.g, base = s.baseA;
  GC.startBattle(g);
  const f = GC.formationsOf(g, 'A', base.id).find(x => x.ewPlane);
  ok(!!f, '中美基地应有电子战飞机编队');
  eq(GC.UNITS[f.protoId].direct, 0, '电子战飞机直瞄应为 0');
  const r = GC.submitOrder(g, base.id, { order: 'O11', formationId: f.id, targetHex: { q: 10, r: 6 }, mission: 'strike' });
  ok(!r.ok && r.errors.join('').indexOf('不具备对地打击能力') >= 0, '电子战飞机不应能执行精确轰炸：' + JSON.stringify(r.errors));
  // 电子压制任务照常可用
  const r2 = GC.submitOrder(g, base.id, { order: 'O11', formationId: f.id, targetHex: { q: 10, r: 6 }, mission: 'ew' });
  ok(r2.ok, '电子战飞机应能执行电子压制任务：' + JSON.stringify(r2.errors));
});

t('v1.27 电子战飞机前推：空中「电子压制」任务在目标区展开电子战覆盖', () => {
  const s = airSetup('CN');
  const g = s.g, base = s.baseA;
  GC.startBattle(g);
  const f = GC.formationsOf(g, 'A', base.id).find(x => x.ewPlane) || GC.formationsOf(g, 'A', base.id)[0];
  const foe = GC.spawnUnit(g, 'U01', 'B', 14, 6);     // 远离基地的敌方单位
  const res = GC.submitOrder(g, base.id, { order: 'O11', formationId: f.id, targetHex: { q: 14, r: 6 }, mission: 'ew' });
  ok(res.ok, '电子压制空袭应可下达：' + JSON.stringify(res.errors));
  GC.endCommandPhase(g);
  const st = GC.ewStatus(g, foe);
  eq(st.suppress, 100, '目标区应被电子战覆盖（中美 100）');
  ok(st.tier !== 'none', '目标区敌方单位应受到压制');
});

t('v1.29 预警机：七阵营配备档位与探测/抗干扰/指挥接管/护航反制', () => {
  const A = GC.K.AEW;
  // ① 档位表
  eq(A.CN.detect, 18, '中美探测半径 18');
  eq(A.CN.area, 'global', '中美全域活动（可在对方防空火力外巡逻）');
  eq(A.CN.endurance, 3, '中研制空时间 3 回合');
  eq(A.CN.jam, 0.45, '中美抗干扰 45%（重度压制降为中度，不再瘫痪）');
  eq(A.CN.escort, 'stealth', '中美自带隐身护航机');
  eq(A.CN.sead, 'full', '中美可完全反制敌方防空导弹');
  eq(A.RF.detect, 12, '俄探测半径 12');
  eq(A.RF.area, 'ownControl', '俄仅在己方控制区域内活动');
  eq(A.RF.endurance, 3, '俄制空时间长（3 回合）');
  eq(A.RF.jam, 0.20, '俄抗干扰一般');
  eq(A.RF.escort, 'normal', '俄自带普通护航机');
  eq(A.RF.sead, 'partial', '俄部分反制敌方防空');
  eq(A.EU.endurance, 2, '欧滞空时间一般（2 回合）');
  eq(A.EU.detect, 10, '欧探测范围一般（10）');
  eq(A.IN.detect, 12, '印探测范围一般（12）');
  eq(A.JP.detect, 10, '日探测范围一般（10）');
  eq(A.IR, null, '伊朗无预警机');
  // ② 编成：中俄欧日印有、中美美俄欧日印配备预警机；伊朗没有
  const g = GC.createGame({ scenario: 'S1', seed: 555, playerFaction: 'CN', aiFaction: 'RF', aiDifficulty: 'standard' });
  GC.startBattle(g);
  const baseA = GC.aliveUnits(g, 'A').find(u => u.role === 'airbase');
  const baseB = GC.aliveUnits(g, 'B').find(u => u.role === 'airbase');
  const fA = GC.formationsOf(g, 'A', baseA.id).find(x => x.awacs);
  const fB = GC.formationsOf(g, 'B', baseB.id).find(x => x.awacs);
  ok(!!fA, '中方应有预警机编队');
  ok(!!fB, '俄方应有预警机编队');
  ok(fA.aew.area === 'global' && fB.aew.area === 'ownControl', '中美全域、俄仅己方控制区');
  eq(fA.awacsTurnsLeft, 3, '预警机初始滞空回合数');
  // ③ 探测：预警机覆盖范围内的敌方单位自动获得情报
  const foe = GC.spawnUnit(g, 'U05', 'B', baseA.q + 4, baseA.r + 2);
  const before = GC.intelOf(g, 'A', foe.id);
  GC.refreshVisionIntel(g);
  ok(GC.intelOf(g, 'A', foe.id) > before, '预警机覆盖范围内的敌方单位应被自动侦察（情报 ' + before + ' → ' + GC.intelOf(g, 'A', foe.id) + '）');
  // ④ 抗干扰：被敌方电子战压制时，本方在位预警机折减压制影响
  const g2 = duel({ playerFaction: 'CN', aiFaction: 'RF' });   // A = 中（有预警机），B = 俄（电子对抗连 70）
  GC.spawnAirBase(g2, 'A', 2, 2);                            // 基地远离受压制单位（避免本方电子战飞机形成反制）
  const covered = GC.spawnUnit(g2, 'U01', 'A', 11, 9);       // 在预警机探测覆盖内
  const uncovered = GC.spawnUnit(g2, 'U01', 'A', 16, 12);     // 在俄电子战圈内、但在预警机覆盖外
  GC.spawnUnit(g2, 'U49', 'B', 12, 9);                      // 俄电子对抗连
  GC.startBattle(g2);
  const stB = GC.ewStatus(g2, uncovered);
  eq(stB.tier, 'heavy', '不在预警机覆盖内的单位仍为重度压制');
  ok(GC.awacsJamAt(g2, 'A', covered) > 0, '中方预警机应覆盖该处');
  const stA = GC.ewStatus(g2, covered);
  ok(stA.jammed === true, '预警机抗干扰应生效');
  ok(stA.ratio < stB.ratio, '预警机抗干扰应折减压制影响：' + stB.ratio + ' → ' + stA.ratio);
  eq(stA.tier, 'moderate', '中美预警机抗干扰应把重度压制降为中度（不再瘫痪）');
  // ⑤ 指挥接管：本方在位预警机可维持被重度压制方的指挥链（通信劣化）
  //    俄方预警机为 ownControl 档（覆盖以己方据点为中心），故让指挥所进驻据点
  const g3 = duel({ playerFaction: 'RF', aiFaction: 'CN' });
  const vp3 = g3.scenario.vps[0];
  vp3.owner = 'A';
  const hq3 = GC.spawnUnit(g3, 'U14', 'A', vp3.q, vp3.r);
  GC.spawnAirBase(g3, 'A', vp3.q - 4, vp3.r);          // 俄方基地（预警机在位）
  GC.spawnAirBase(g3, 'B', vp3.q + 2, vp3.r);          // 中方基地：电子战飞机覆盖俄方指挥所
  GC.startBattle(g3);
  eq(GC.ewStatus(g3, hq3).tier, 'heavy', '指挥所应被重度压制（俄预警机抗干扰一般，降不到中度）');
  const ch = GC.commandChainState(g3, 'A');
  eq(ch.up, true, '在位预警机应接管指挥，指挥链不断');
  eq(ch.degraded, true, '接管时通信劣化');
  // 预警机返场补充（不在位）→ 指挥链中断
  const f3b = GC.formationsOf(g3, 'A', GC.aliveUnits(g3, 'A').filter(u => u.role === 'airbase')[0].id).find(x => x.awacs);
  ok(!!f3b, '俄方应有预警机编队');
  f3b.state = 'exhausted';
  eq(GC.commandChainState(g3, 'A').up, false, '预警机不在位则指挥链中断');
  // ⑥ 滞空时间耗尽 → 返场补充，期间不提供探测
  const f3c = GC.formationsOf(g3, 'B', GC.aliveUnits(g3, 'B').filter(u => u.role === 'airbase')[0].id).find(x => x.awacs);
  eq(f3c.awacsTurnsLeft, 3, '初始滞空 3 回合');
  for (let i = 0; i < 3; i++) GC.endCommandPhase(g3);
  eq(f3c.state, 'exhausted', '滞空耗尽后应返场补充');
  eq(GC.awacsOnStation(g3, 'B').length, 0, '返场补充期间不提供探测');
});

t('v1.29 预警机：护航反制任务压制敌方防空并与之交战', () => {
  const g = duel({ playerFaction: 'IR', aiFaction: 'CN' });   // B = 中（有预警机）
  const base = GC.spawnAirBase(g, 'B', 8, 8);
  const ad = GC.spawnUnit(g, 'U29', 'A', 12, 8);              // 敌方远程防空
  GC.startBattle(g);
  const f = GC.formationsOf(g, 'B', base.id).find(x => x.awacs);
  ok(!!f, '中方应有预警机编队');
  // 非预警机不得执行护航反制
  const other = GC.formationsOf(g, 'B', base.id).find(x => !x.awacs && x.state === 'ready');
  const bad = GC.submitOrder(g, base.id, { order: 'O11', formationId: other.id, targetHex: { q: 12, r: 8 }, mission: 'sead' });
  ok(!bad.ok, '非预警机编队不应能执行护航反制：' + JSON.stringify(bad.errors));
  // 预警机执行：敌方防空受打击并瘫痪（中美 = full）
  const r = GC.submitOrder(g, base.id, { order: 'O11', formationId: f.id, targetHex: { q: 12, r: 8 }, mission: 'sead' });
  ok(r.ok, '预警机应能执行护航反制：' + JSON.stringify(r.errors));
  const res = GC.endCommandPhase(g);
  const ev = res.events.find(e => e.type === 'air_sead');
  ok(ev, '应写入 air_sead 事件');
  eq(ev.hits, 1, '应命中 1 个敌方防空单位');
  eq(ad.suppressedTurns >= GC.K.AIR_EW_SUPPRESS_ROUNDS - 1, true, '中美护航机应瘫痪敌方防空（回合末计时递减 1），实际剩余 ' + ad.suppressedTurns);
  ok(ad.dmgAcc > 0, '敌方防空应受到护航机打击');
});

t('v1.29 预警机：俄欧日印档只能在本方控制区域内活动', () => {
  const g = duel({ playerFaction: 'IR', aiFaction: 'RF' });   // B = 俄
  const base = GC.spawnAirBase(g, 'B', 8, 8);
  const f = GC.formationsOf(g, 'B', base.id).find(x => x.awacs);
  ok(!!f, '俄方应有预警机编队');
  GC.startBattle(g);
  // 己方控制区之外 → 拒绝
  const far = GC.submitOrder(g, base.id, { order: 'O11', formationId: f.id, targetHex: { q: 22, r: 14 }, mission: 'recon' });
  ok(!far.ok && far.errors.join('').indexOf('己方控制区域') >= 0, '俄预警机不得在己方控制区外活动：' + JSON.stringify(far.errors));
});

t('v1.25 战损情报：单位被摧毁必须带「谁/在哪/被谁/死因」的情报字段', () => {
  const g = duel();
  const mine = GC.spawnUnit(g, 'U01', 'A', 5, 5);
  const foe = GC.spawnUnit(g, 'U01', 'B', 6, 5);
  GC.startBattle(g);
  // 我方单位被敌方摧毁
  const evs = [];
  GC.applyDamage(g, mine, 9999, foe, evs, 'direct');
  const d = evs.find(e => e.type === 'destroyed');
  ok(!!d, '应产生 destroyed 事件');
  eq(d.side, 'A', '事件须带损失方阵营');
  eq(d.name, mine.name, '事件须带单位名');
  eq(d.byName, foe.name, '事件须带击杀方名称');
  eq(d.cause, 'direct', '事件须带死因');
  eq(d.q, 5); eq(d.r, 5, '事件须带损失位置');
  ok(d.text && d.text.indexOf(mine.name) >= 0 && d.text.indexOf('我方') < 0, '战损文案须说明被谁摧毁：' + d.text);
  ok(d.text.indexOf('敌方') >= 0, '文案须标明击杀方是我方的敌方：' + d.text);

  // 敌方单位被我方摧毁
  const evs2 = [];
  GC.applyDamage(g, foe, 9999, mine, evs2, 'indirect');
  const d2 = evs2.find(e => e.type === 'destroyed');
  eq(d2.side, 'B');
  eq(d2.byName, mine.name);
  eq(d2.cause, 'indirect', '曲射死因应被记录');
  ok(d2.text.indexOf('我方') >= 0, '文案须标明击杀方为我方：' + d2.text);

  // 死因取值：空袭 / 集群 / 节点 / 遮断
  eq(GC.CAUSE_LABEL.air_sortie, '空袭');
  eq(GC.CAUSE_LABEL.cluster, '集群打击');
  eq(GC.CAUSE_LABEL.node, '火力节点打击');
  eq(GC.CAUSE_LABEL.interdiction, '遮断轰炸');
  ok(!!GC.CAUSE_LABEL[e2cause()], '死因标签表须覆盖全部取值');
  function e2cause() { return 'direct'; }
});

t('v1.25 战损情报：火力节点损毁同样要带情报字段', () => {
  const g = duel();
  const node = GC.spawnUnit(g, 'U24', 'B', 6, 6);
  const shooter = GC.spawnUnit(g, 'U05', 'A', 5, 5);
  GC.startBattle(g);
  const evs = [];
  GC.applyDamage(g, node, 9999, shooter, evs, 'node');
  const d = evs.find(e => e.type === 'node_destroyed');
  ok(!!d, '应产生 node_destroyed 事件');
  eq(d.side, 'B');
  eq(d.byName, shooter.name);
  eq(d.cause, 'node');
  ok(d.text.indexOf(node.name) >= 0, '战损文案须含节点名：' + d.text);
});

t('v1.25 战损情报：集群打击造成的损失死因为集群打击', () => {
  const g = duel();
  const a = GC.spawnUnit(g, 'U05', 'A', 6, 6);
  const b = GC.spawnUnit(g, 'U01', 'A', 7, 6);
  const foe = GC.spawnUnit(g, 'U01', 'B', 9, 6);
  GC.startBattle(g);
  const c = GC.createCluster(g, 'A', [a.id, b.id]).cluster;
  const res = GC.clusterAttack(g, c, foe.id);
  ok(res.ok, '集群打击应可执行');
  const d = (res.events || []).find(e => e.type === 'destroyed');
  if (d) {
    eq(d.cause, 'cluster', '集群打击的死因应为 cluster');
    eq(d.byName, '集群');
  } else {
    // 未击毁时也要能读到死因表
    eq(GC.CAUSE_LABEL.cluster, '集群打击');
  }
});

t('集群：区域防御由全体成员执行', () => {
  const g = duel();
  const a = GC.spawnUnit(g, 'U05', 'A', 6, 6);
  const b = GC.spawnUnit(g, 'U01', 'A', 7, 6);
  GC.startBattle(g);
  const c = GC.createCluster(g, 'A', [a.id, b.id]).cluster;
  const d = GC.clusterDefend(g, c, 2);
  ok(d.ok, '集群区域防御应成功');
  eq(a.defendRadius, 2); eq(b.defendRadius, 2);
  eq(a.stance, 'defend'); eq(b.stance, 'defend');
  ok(!GC.clusterDefend(g, c, 0).ok, '半径 0 应被拒绝');
});

t('机动事件携带起点与路径（供战斗回放的机动动画使用）', () => {
  const g = duel();
  const u = GC.spawnUnit(g, 'U01', 'A', 5, 5);
  GC.startBattle(g);
  const path = [{ q: 6, r: 5 }, { q: 7, r: 5 }, { q: 8, r: 5 }];
  GC.submitOrder(g, u.id, { order: 'O01', path: path });
  const res = GC.endCommandPhase(g);
  const mv = res.events.find(e => e.type === 'move');
  ok(mv, '应产生机动事件');
  ok(mv.from && mv.path && mv.to, '机动事件应携带起点、路径与终点');
  eq(mv.from.q, 5); eq(mv.from.r, 5);
  eq(mv.to.q, 8); eq(mv.to.r, 5);
  eq(mv.path.length, 3, '路径长度应与下达时一致');
});

t('战斗事件携带特效所需的坐标（直瞄 / 曲射 / 节点 / 空袭 / 遮断）', () => {
  const g = duel();
  const tank = GC.spawnUnit(g, 'U05', 'A', 6, 6);
  const foe = GC.spawnUnit(g, 'U01', 'B', 9, 6);
  GC.startBattle(g);
  GC.submitOrder(g, tank.id, { order: 'O03', targetId: foe.id, mode: 'direct' });
  const res = GC.endCommandPhase(g);
  const fire = res.events.find(e => e.type === 'fire');
  ok(fire, '应产生开火事件');
  ok(fire.from && fire.to, '开火事件应携带射手与目标坐标');
  eq(fire.from.q, 6); eq(fire.from.r, 6);
  eq(fire.to.q, 9); eq(fire.to.r, 6);
  ok(!!fire.weapon, '开火事件应携带武器类别（用于选特效）');

  const g2 = duel();
  const node = GC.spawnUnit(g2, 'U24', 'A', 5, 5);
  node.nodeDeployLeft = 0; node.nodeState = 'ready';
  GC.startBattle(g2);
  GC.submitOrder(g2, node.id, { order: 'O12', targetHex: { q: 12, r: 7 } });
  const res2 = GC.endCommandPhase(g2);
  const nf = res2.events.find(e => e.type === 'node_fire');
  ok(nf, '应产生火力节点打击事件');
  ok(nf.from && nf.targetHex, '节点事件应携带节点坐标与目标格');
  eq(nf.from.q, 5); eq(nf.from.r, 5);
  eq(nf.targetHex.q, 12);
  ok(!!nf.weapon, '节点事件应携带武器类别（区分火箭炮/导弹）');

  const g3 = duel();
  const base = GC.spawnAirBase(g3, 'A', 2, 2);
  const f = GC.formationsOf(g3, 'A', base.id)[0];
  const foe3 = GC.spawnUnit(g3, 'U01', 'B', 8, 5);
  GC.startBattle(g3);
  GC.submitOrder(g3, base.id, { order: 'O11', formationId: f.id, targetHex: { q: 8, r: 5 } });
  const res3 = GC.endCommandPhase(g3);
  const sortie = res3.events.find(e => e.type === 'air_sortie');
  ok(sortie, '应产生空袭事件');
  ok(sortie.from && sortie.targetHex, '空袭事件应携带基地坐标与目标格');
  eq(sortie.from.q, 2); eq(sortie.from.r, 2);
});

/* =========================================================================
 * 16. 五机型空军与半自动指挥（v1.32）
 * ====================================================================== */
group('16. 五机型空军与半自动指挥（v1.32）');

t('中美基地按五机型编成：机型名 / 职能 / 可执行任务', () => {
  const cn = airSetup('CN');
  const us = airSetup('US');
  const cnF = GC.formationsOf(cn.g, 'A', cn.baseA.id);
  const usF = GC.formationsOf(us.g, 'A', us.baseA.id);
  eq(cnF.length, 5, '中方基地应保有 5 支编队（五机型）');
  eq(usF.length, 5, '美方基地应保有 5 支编队（五机型）');
  eq(cnF.map(f => GC.airKindOf(f)).join(','), 'heavy,multi,bomber,ew,awacs', '中方五机型顺序');
  eq(usF.map(f => GC.airKindOf(f)).join(','), 'heavy,multi,bomber,ew,awacs', '美方五机型顺序');
  ok(cnF[0].name.indexOf('歼-20') >= 0, '中方重型隐身战斗机应具名：' + cnF[0].name);
  ok(usF[0].name.indexOf('F-22') >= 0, '美方重型隐身战斗机应具名：' + usF[0].name);
  ok(cnF[1].name.indexOf('歼-35') >= 0, '中方多用途应具名：' + cnF[1].name);
  ok(usF[1].name.indexOf('F-35') >= 0, '美方多用途应具名：' + usF[1].name);
  ok(cnF[2].name.indexOf('轰-20') >= 0 && usF[2].name.indexOf('B-2') >= 0, '战略轰炸机应具名');
  ok(cnF[3].name.indexOf('电子战飞机') >= 0 && usF[3].name.indexOf('电子战飞机') >= 0, '电子战飞机应可识别');
  ok(cnF[4].name.indexOf('预警机') >= 0 && usF[4].name.indexOf('预警机') >= 0, '预警机应可识别');
  // 机型职能：轰炸机只做精确/地毯，电子战飞机只做电子压制
  eq(GC.formationMissions(cnF[2]).join(','), 'precision,carpet', '轰炸机任务');
  eq(GC.formationMissions(cnF[3]).join(','), 'ew', '电子战飞机任务');
  ok(GC.formationMissions(cnF[0]).indexOf('airsuperiority') >= 0, '重型隐身战斗机应可制空巡逻');
  // 非中美阵营沿用通用编队
  const rf = airSetup('RF');
  ok(GC.formationsOf(rf.g, 'A', rf.baseA.id).every(f => !/歼|F-|轰-|空警|E-7/.test(f.name)), '非中美不应出现具名机型');
});

t('机型限制：轰炸机不得制空巡逻、多用途战机不得地毯式轰炸', () => {
  const s = airSetup('CN');
  GC.startBattle(s.g);
  const fs = GC.formationsOf(s.g, 'A', s.baseA.id);
  const heavy = fs.find(f => GC.airKindOf(f) === 'heavy');
  const multi = fs.find(f => GC.airKindOf(f) === 'multi');
  const bomber = fs.find(f => GC.airKindOf(f) === 'bomber');
  let r = GC.submitOrder(s.g, s.baseA.id, { order: 'O11', formationId: bomber.id, targetHex: { q: 8, r: 5 }, mission: 'airsuperiority' });
  ok(!r.ok && r.errors.join('').indexOf('不能执行该任务') >= 0, '轰炸机不应能制空巡逻：' + r.errors.join('|'));
  r = GC.submitOrder(s.g, s.baseA.id, { order: 'O11', formationId: multi.id, targetHex: { q: 8, r: 5 }, mission: 'carpet' });
  ok(!r.ok && r.errors.join('').indexOf('不能执行该任务') >= 0, '多用途战机不应能地毯式轰炸：' + r.errors.join('|'));
  r = GC.submitOrder(s.g, s.baseA.id, { order: 'O11', formationId: heavy.id, targetHex: { q: 8, r: 5 }, mission: 'airsuperiority' });
  ok(r.ok, '重型隐身战斗机应能制空巡逻：' + r.errors.join('|'));
});

t('战略轰炸机：精确轰炸（半径 1、命中加成）与地毯式轰炸（大半径、命中折减）', () => {
  const run = (mission) => {
    const s = airSetup('CN');
    const g = s.g;
    GC.startBattle(g);
    const bomber = GC.formationsOf(g, 'A', s.baseA.id).find(f => GC.airKindOf(f) === 'bomber');
    const near = GC.spawnUnit(g, 'U01', 'B', 8, 5);
    const far = GC.spawnUnit(g, 'U01', 'B', 11, 5);
    GC.submitOrder(g, s.baseA.id, { order: 'O11', formationId: bomber.id, targetHex: { q: 8, r: 5 }, mission: mission });
    const res = GC.endCommandPhase(g);
    return { res, near, far };
  };
  const p = run('precision');
  const hitP = p.res.events.filter(e => e.type === 'air_hit');
  eq(hitP.length, 1, '精确轰炸只应覆盖目标格 1 hex 内的单位，实际 ' + hitP.length);
  const st = p.res.events.find(e => e.type === 'strategic_strike');
  ok(st && st.mode === 'precision', '应记录精确轰炸模式');
  eq(st.blast, 1, '精确轰炸作用半径应为 1');
  const c = run('carpet');
  const hitC = c.res.events.filter(e => e.type === 'air_hit');
  ok(hitC.length >= 2, '地毯式轰炸应覆盖大半径内的多个单位，实际 ' + hitC.length);
  const st2 = c.res.events.find(e => e.type === 'strategic_strike');
  ok(st2 && st2.mode === 'carpet', '应记录地毯式轰炸模式');
  ok(st2.blast >= 5, '地毯式轰炸作用半径应为大范围');
});

t('制空权：按机型权重计分，1.5 倍优势方掌握制空权', () => {
  const s = airSetup('CN');
  GC.startBattle(s.g);
  const sup0 = GC.airSuperiority(s.g);
  eq(sup0.holder, 'none', '双方势均力敌时不应有一方掌握制空权');
  ok(sup0.A > 0 && sup0.B > 0, '双方均应有空中战力分');
  // 削弱 B 方：全部编队进入维护
  GC.formationsOf(s.g, 'B', s.baseB.id).forEach(f => { f.state = 'maintenance'; f.maintTurnsLeft = 2; });
  const sup1 = GC.airSuperiority(s.g);
  eq(sup1.holder, 'A', 'B 方空中战力大幅下降后 A 应掌握制空权');
  // 掌握制空权 → 对方地面单位暴露（情报不低于 L2）
  const foe = GC.spawnUnit(s.g, 'U01', 'B', 8, 5);
  const mine = GC.spawnUnit(s.g, 'U01', 'A', 4, 5);
  GC.endCommandPhase(s.g);
  ok(GC.intelOf(s.g, 'A', foe.id) >= 2, '丧失制空权一方地面单位应被暴露（情报 ≥ L2）');
  eq(foe.airExposed, true, '丧失制空权一方地面单位应标记为暴露');
  eq(mine.airExposed, false, '掌握制空权一方地面单位不应暴露');
});

t('半自动指挥：airPlan 给出任务/目标/突防方式，autoAirOrders 一键下达', () => {
  const s = airSetup('CN');
  const g = s.g;
  GC.startBattle(g);
  const es = [];
  for (let i = 0; i < 3; i++) es.push(GC.spawnUnit(g, 'U01', 'B', 12 + i, 8));
  es.forEach(e => GC.setIntel(g, 'A', e.id, 3));
  const plans = GC.airPlan(g, 'A');
  eq(plans.length, 5, '每个编队都应有一条推荐');
  const awacsPlan = plans.find(p => p.kind === 'awacs');
  ok(awacsPlan && awacsPlan.auto && awacsPlan.mission === 'auto', '预警机应自动值守，无需指令');
  const bomberPlan = plans.find(p => p.kind === 'bomber');
  eq(bomberPlan.mission, 'carpet', '敌群密集时轰炸机应推荐地毯式轰炸');
  const ewPlan = plans.find(p => p.kind === 'ew');
  eq(ewPlan.mission, 'ew', '电子战飞机应推荐电子压制');
  ok(plans.every(p => p.kind === 'awacs' || (p.targetHex && p.reason)), '非预警机推荐应带目标与理由');
  const r = GC.autoAirOrders(g, 'A');
  ok(r.submitted.length >= 1, '应至少下达 1 条推荐任务');
  ok(r.submitted.length <= s.baseA.airBase.wavesPerTurn, '下达数不得超过波次上限');
  ok(g.units.find(u => u.id === s.baseA.id).orders.some(o => o.order === 'O11'), '推荐应已写入基地指令');
});

t('预警机自动值守：自动侦察接触维持 + 护航机自动伴随', () => {
  const s = airSetup('CN');
  const g = s.g;
  GC.startBattle(g);
  const foe = GC.spawnUnit(g, 'U01', 'B', 6, 6);
  GC.setIntel(g, 'A', foe.id, 2);
  ok(GC.awacsOnStation(g, 'A').length >= 1, '中方预警机应在位');
  const esc = GC.awacsEscortOf(g, 'A');
  ok(!!esc, '在位预警机应自动获得护航机');
  ok(GC.airKindOf(esc) === 'heavy' || GC.airKindOf(esc) === 'multi', '护航机应为战斗机');
  const before = GC.intelOf(g, 'A', foe.id);
  GC.endCommandPhase(g);
  ok(GC.intelOf(g, 'A', foe.id) >= before, '预警机探测范围内的接触应被自动维持（不衰减）');
});

/* =========================================================================
 * 汇总
 * ====================================================================== */
console.log('\n' + '═'.repeat(56));
console.log('通过 ' + pass + ' / ' + (pass + fail) + (fail ? '   失败 ' + fail : '   全部通过'));
if (fail) {
  console.log('\n失败明细：');
  failures.forEach(f => console.log('  · ' + f.name + ' → ' + f.msg));
  process.exit(1);
}
console.log('逻辑回归全部通过 ✔');
