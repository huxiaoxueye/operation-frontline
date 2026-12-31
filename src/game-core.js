/* =========================================================================
 * 《锋线》OPERATION FRONTLINE — 核心规则引擎 (game-core.js)
 * 纯逻辑，无 DOM 依赖。浏览器 <script> 与 Node require 双端可用。
 *
 * 数值真值源：《04 数值框架与推演规则基准 v1.1》
 * 阵营与军兵种接入：《10 七阵营体系与多域规则框架 v1.0》
 * 规则细则：《03 核心系统设计 v1.1》
 * ========================================================================= */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.GameCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* =========================================================================
   * 0. 常量表
   * ====================================================================== */

  // 《04》§3.2 地形表
  const TERRAIN = {
    T01: { id: 'T01', name: '平原', mp: 1, cover: 1.00, blocksLOS: false, defBonus: 0.00, kind: 'land' },
    T02: { id: 'T02', name: '铺装道路', mp: 1, cover: 0.90, blocksLOS: false, defBonus: 0.00, kind: 'land' },
    T03: { id: 'T03', name: '起伏地', mp: 2, cover: 1.15, blocksLOS: false, defBonus: 0.05, kind: 'land', high: true },
    T04: { id: 'T04', name: '林地', mp: 2, cover: 1.25, blocksLOS: true, defBonus: 0.10, kind: 'land' },
    T05: { id: 'T05', name: '居民区', mp: 2, cover: 1.40, blocksLOS: true, defBonus: 0.15, kind: 'land' },
    T06: { id: 'T06', name: '工事', mp: 3, cover: 1.60, blocksLOS: true, defBonus: 0.25, kind: 'land' },
    T07: { id: 'T07', name: '河流', mp: 3, cover: 1.20, blocksLOS: false, defBonus: 0.00, kind: 'land' },
    T08: { id: 'T08', name: '丘陵', mp: 4, cover: 1.35, blocksLOS: false, defBonus: 0.20, kind: 'land', high: true },
    T09: { id: 'T09', name: '海岸浅滩', mp: 3, cover: 1.10, blocksLOS: false, defBonus: 0.00, kind: 'land' },
    T10: { id: 'T10', name: '机场工业区', mp: 1, cover: 1.00, blocksLOS: false, defBonus: 0.00, kind: 'land' },
    T11: { id: 'T11', name: '近海', mp: 3, cover: 0.85, blocksLOS: false, defBonus: 0.00, kind: 'sea' },
    T12: { id: 'T12', name: '浅海滩涂', mp: 3, cover: 0.95, blocksLOS: false, defBonus: 0.00, kind: 'sea' },
    T13: { id: 'T13', name: '海岛', mp: 1, cover: 1.00, blocksLOS: false, defBonus: 0.00, kind: 'land' },
    TBR: { id: 'TBR', name: '道路桥', mp: 1, cover: 0.95, blocksLOS: false, defBonus: 0.00, kind: 'land' }
  };

  // 《04》§5.2 武器倍率：直瞄 standard 1.00 / ap·atgm 1.45；曲射 standard·cmissile 0.55 / he 0.80
  const WEAPON_WMULT = {
    direct: { standard: 1.00, ap: 1.45, atgm: 1.45 },
    indirect: { standard: 0.55, cmissile: 0.55, he: 0.80 }
  };
  function wMultFor(kind, weapon) {
    // kind 允许传布尔值或 'direct'/'indirect' 字符串
    const isDirect = (kind === true || kind === 'direct');
    const tbl = isDirect ? WEAPON_WMULT.direct : WEAPON_WMULT.indirect;
    const v = tbl[weapon];
    return v !== undefined ? v : (isDirect ? 1.00 : 0.55);
  }

  // 《04》§6 单位职能表（陆 U01~U15）+ §16（海/空/火箭/防空/电子）
  // ammo: 弹药基线(100)；deploy: 火力节点部署回合；weapon: 武器类别
  // v1.11：全体机动值上调（重点：指挥部 / 补给中心 / 防空反装甲）；坦克集群射程提升；
  //        assault = 攻坚能力（对区域防御中的目标有命中加成）；falloff = 远程衰减（自行火炮「攻击范围较窄」）
  const UNITS = {
    // v1.42：机步营机动 4 → 7（与装甲排 / 机步排同速，可伴随装甲机动力量协同）
    U01: { id: 'U01', name: '机步营', cat: 'infantry', atk: 60, def: 30, mob: 7, vis: 2, direct: 1, indirect: 3, ammo: 100, tiers: 4, weapon: 'standard', deploy: 0, art: false, air: false, role: 'assault' },
    U02: { id: 'U02', name: '机步营', cat: 'infantry', atk: 85, def: 45, mob: 7, vis: 2, direct: 1, indirect: 3, ammo: 100, tiers: 4, weapon: 'standard', deploy: 0, art: false, air: false, role: 'assault' },
    U03: { id: 'U03', name: '无人机侦察班', cat: 'recon', atk: 25, def: 25, mob: 11, vis: 7, direct: 1, indirect: 0, ammo: 100, tiers: 4, weapon: 'standard', deploy: 0, art: false, air: false, role: 'recon' },
    U04: { id: 'U04', name: '空中突击排', cat: 'av', atk: 95, def: 40, mob: 9, vis: 10, direct: 4, indirect: 0, ammo: 100, tiers: 4, weapon: 'standard', deploy: 0, art: false, air: true, role: 'air_assault', jump: 8 },
    U05: { id: 'U05', name: '装甲排', cat: 'armor', atk: 120, def: 95, mob: 7, vis: 3, direct: 6, indirect: 7, ammo: 100, tiers: 4, weapon: 'standard', deploy: 0, art: false, air: false, role: 'armor', forceMove: true, assault: true },
    U06: { id: 'U06', name: '装甲连', cat: 'armor', atk: 150, def: 120, mob: 6, vis: 3, direct: 6, indirect: 7, ammo: 100, tiers: 4, weapon: 'standard', deploy: 0, art: false, air: false, role: 'armor', forceMove: true, assault: true },
    // v1.40：火炮（U08/U09/U41/U44/U45/U55）与反坦克（U07/U42/U43/U46）机动上调 —— 下限 = 装甲排（7），
    //   自走 / 机步 / 连级型 = 8（与最快装甲 U40 持平），卡车炮 9 不变，使炮兵与反坦克能伴随装甲突进
    // v1.42：防空（U27/U28/U29）、电子战（U30/U48/U49）与机步营（U01/U02）机动上调，使合成化支援力量与装甲协同
    //   车载 / 自行 / 防空 / 电子战 = 8（与最快装甲 U40 持平）；机步营 = 7（与装甲排 / 机步排同速）
    U07: { id: 'U07', name: '反装甲/防空排', cat: 'at', atk: 95, def: 55, mob: 7, vis: 3, direct: 6, indirect: 0, ammo: 100, tiers: 4, weapon: 'atgm', deploy: 0, art: false, air: false, role: 'antiarmor', assault: true },
    U08: { id: 'U08', name: '自走炮连', cat: 'artillery', atk: 130, def: 60, mob: 8, vis: 2, direct: 0, indirect: 14, ammo: 100, tiers: 4, weapon: 'he', deploy: 2, art: true, air: false, role: 'artillery', falloff: { from: 6, per: 0.04, min: 0.5 } },
    U09: { id: 'U09', name: '牵引炮连', cat: 'artillery', atk: 175, def: 55, mob: 7, vis: 2, direct: 0, indirect: 12, ammo: 100, tiers: 4, weapon: 'he', deploy: 3, art: true, air: false, role: 'artillery' },
    U10: { id: 'U10', name: '攻击无人机', cat: 'uav', atk: 70, def: 20, mob: 7, vis: 4, direct: 3, indirect: 0, ammo: 100, tiers: 4, weapon: 'standard', deploy: 0, art: false, air: true, role: 'uav' },
    U11: { id: 'U11', name: '侦察无人机', cat: 'uav', atk: 0, def: 15, mob: 9, vis: 8, direct: 0, indirect: 0, ammo: 100, tiers: 4, weapon: 'standard', deploy: 0, art: false, air: true, role: 'recon' },
    U12: { id: 'U12', name: '武装直升机', cat: 'av', atk: 160, def: 60, mob: 9, vis: 6, direct: 4, indirect: 0, ammo: 100, tiers: 4, weapon: 'standard', deploy: 0, art: false, air: true, role: 'av' },
    // ── 察打一体无人机（《04》§16.10 / v1.8 新增，「无人体系」标签的载体）──
    U31: { id: 'U31', name: '察打一体无人机中队', cat: 'uav', atk: 130, def: 35, mob: 10, vis: 10, direct: 6, indirect: 0, ammo: 100, tiers: 4, weapon: 'standard', deploy: 0, art: false, air: true, role: 'drone', form: 'A' },
    U13: { id: 'U13', name: '工兵排', cat: 'engineer', atk: 15, def: 30, mob: 7, vis: 2, direct: 1, indirect: 0, ammo: 100, tiers: 4, weapon: 'standard', deploy: 0, art: false, air: false, role: 'engineer', clearing: true },
    U14: { id: 'U14', name: '指挥所', cat: 'hq', atk: 0, def: 70, mob: 8, vis: 3, direct: 0, indirect: 0, ammo: 100, tiers: 4, weapon: 'standard', deploy: 0, art: false, air: false, role: 'hq', cp: 3, cmdRange: 8 },
    // v1.40：补给车队 → 补给基地（固定设施，同机场口径：不可机动、防御较高），投送由运输机 / 运输车队自动完成
    U15: { id: 'U15', name: '补给基地', cat: 'logistics', atk: 0, def: 40, mob: 0, vis: 3, direct: 0, indirect: 0, ammo: 100, tiers: 4, weapon: 'standard', deploy: 0, art: false, air: false, role: 'logistics', fixed: true },
    U30: { id: 'U30', name: '电子战单位', cat: 'ew', atk: 20, def: 33, mob: 8, vis: 8, direct: 0, indirect: 0, ammo: 100, tiers: 4, weapon: 'standard', deploy: 0, art: false, air: false, role: 'ew' },
    // ── 形态 C：火力节点（《04》§16.3 / 《03》§19 S17）─────────────────
    U24: { id: 'U24', name: '战术火箭炮营', cat: 'rocket', atk: 150, def: 50, mob: 4, vis: 3, direct: 0, indirect: 40, ammo: 100, tiers: 4, weapon: 'he', deploy: 2, art: true, air: false, role: 'fire_node', form: 'C', rounds: 12, blast: 2, nodeMp: 2, globalStrike: true },
    U25: { id: 'U25', name: '战术弹道导弹连', cat: 'rocket', atk: 260, def: 40, mob: 4, vis: 2, direct: 0, indirect: 48, ammo: 100, tiers: 4, weapon: 'cmissile', deploy: 3, art: true, air: false, role: 'fire_node', form: 'C', rounds: 4, blast: 1, nodeMp: 2 },
    U26: { id: 'U26', name: '陆基/岸基巡航导弹队', cat: 'rocket', atk: 200, def: 45, mob: 4, vis: 3, direct: 0, indirect: 34, ammo: 100, tiers: 4, weapon: 'cmissile', deploy: 2, art: true, air: false, role: 'fire_node', form: 'C', rounds: 8, blast: 1, nodeMp: 2 },
    // ── v1.20 新增原型（玩家诉求：工兵开路 / 数字化与机步化 / 战役导弹 / 空中突击与蛙跳）──
    U32: { id: 'U32', name: '战役导弹营', cat: 'rocket', atk: 280, def: 45, mob: 4, vis: 2, direct: 0, indirect: 48, ammo: 100, tiers: 4, weapon: 'cmissile', deploy: 4, art: true, air: false, role: 'fire_node', form: 'C', rounds: 2, blast: 2, nodeMp: 2, ap: true },
    U40: { id: 'U40', name: '数字化装甲大队', cat: 'armor', atk: 150, def: 125, mob: 8, vis: 4, direct: 8, indirect: 7, ammo: 100, tiers: 4, weapon: 'standard', deploy: 0, art: false, air: false, role: 'armor', forceMove: true, assault: true },
    U44: { id: 'U44', name: '增程自走炮营', cat: 'artillery', atk: 150, def: 65, mob: 8, vis: 3, direct: 0, indirect: 20, ammo: 100, tiers: 4, weapon: 'he', deploy: 2, art: true, air: false, role: 'artillery', extended: true },
    U45: { id: 'U45', name: '强化自走炮连', cat: 'artillery', atk: 135, def: 62, mob: 8, vis: 3, direct: 0, indirect: 15, ammo: 100, tiers: 4, weapon: 'he', deploy: 2, art: true, air: false, role: 'artillery' },
    U42: { id: 'U42', name: '中程反装甲/防空连', cat: 'at', atk: 112, def: 60, mob: 8, vis: 5, direct: 8, indirect: 0, ammo: 100, tiers: 4, weapon: 'atgm', deploy: 0, art: false, air: false, role: 'antiarmor', aa: true, coverage: 16 },
    U43: { id: 'U43', name: '近程反装甲/防空排', cat: 'at', atk: 100, def: 58, mob: 7, vis: 4, direct: 5, indirect: 0, ammo: 100, tiers: 4, weapon: 'atgm', deploy: 0, art: false, air: false, role: 'antiarmor', aa: true, coverage: 8 },
    U38: { id: 'U38', name: '机步排', cat: 'infantry', atk: 95, def: 60, mob: 7, vis: 3, direct: 2, indirect: 3, ammo: 100, tiers: 4, weapon: 'standard', deploy: 0, art: false, air: false, role: 'assault' },
    U41: { id: 'U41', name: '卡车炮排', cat: 'artillery', atk: 70, def: 45, mob: 9, vis: 3, direct: 1, indirect: 6, ammo: 100, tiers: 4, weapon: 'he', deploy: 1, art: true, air: false, role: 'artillery' },
    U39: { id: 'U39', name: '空降机步排', cat: 'infantry', atk: 110, def: 60, mob: 7, vis: 4, direct: 4, indirect: 3, ammo: 100, tiers: 4, weapon: 'standard', deploy: 0, art: false, air: false, role: 'assault', airdrop: true },
    U33: { id: 'U33', name: '突击直升机大队', cat: 'av', atk: 170, def: 65, mob: 9, vis: 12, direct: 5, indirect: 0, ammo: 100, tiers: 4, weapon: 'standard', deploy: 0, art: false, air: true, role: 'air_assault', jump: 12 },
    U35: { id: 'U35', name: '空中突击队', cat: 'av', atk: 165, def: 60, mob: 9, vis: 11, direct: 5, indirect: 0, ammo: 100, tiers: 4, weapon: 'standard', deploy: 0, art: false, air: true, role: 'air_assault', jump: 11 },
    U36: { id: 'U36', name: '直升机大队', cat: 'av', atk: 130, def: 55, mob: 8, vis: 10, direct: 4, indirect: 0, ammo: 100, tiers: 4, weapon: 'standard', deploy: 0, art: false, air: true, role: 'air_assault', jump: 7 },
    U37: { id: 'U37', name: '空中机步班', cat: 'av', atk: 45, def: 32, mob: 10, vis: 8, direct: 3, indirect: 0, ammo: 100, tiers: 4, weapon: 'standard', deploy: 0, art: false, air: true, role: 'air_assault', jump: 8 },
    U46: { id: 'U46', name: '机步反装甲/防空排', cat: 'at', atk: 95, def: 55, mob: 8, vis: 3, direct: 5, indirect: 0, ammo: 100, tiers: 4, weapon: 'atgm', deploy: 0, art: false, air: false, role: 'antiarmor', aa: true, coverage: 9 },
    // ── 形态 B：空中编队原型（《04》§16.2）─────────────────────────────
    U21: { id: 'U21', name: '空军作战编队', cat: 'air', atk: 140, def: 55, mob: 8, vis: 12, direct: 10, indirect: 0, ammo: 100, tiers: 4, weapon: 'standard', deploy: 0, art: false, air: true, role: 'air_formation', form: 'B', airKind: 'multi' },
    U22: { id: 'U22', name: '舰载机联队', cat: 'air', atk: 130, def: 50, mob: 7, vis: 10, direct: 9, indirect: 0, ammo: 100, tiers: 4, weapon: 'standard', deploy: 0, art: false, air: true, role: 'air_formation', form: 'B', airKind: 'multi' },
    U23: { id: 'U23', name: '攻击/侦察无人机队', cat: 'air', atk: 70, def: 20, mob: 10, vis: 14, direct: 8, indirect: 0, ammo: 100, tiers: 4, weapon: 'standard', deploy: 0, art: false, air: true, role: 'air_formation', form: 'B', airKind: 'multi' },
    // ── 五机型空军（v1.32）：重型隐身战斗机 / 隐身中型多用途战机（中美专用具名机型）──
    U52: { id: 'U52', name: '重型隐身战斗机', cat: 'air', atk: 170, def: 70, mob: 9, vis: 12, direct: 10, indirect: 0, ammo: 100, tiers: 4, weapon: 'standard', deploy: 0, art: false, air: true, role: 'air_formation', form: 'B', airKind: 'heavy' },
    U53: { id: 'U53', name: '隐身中型多用途战机', cat: 'air', atk: 140, def: 58, mob: 9, vis: 11, direct: 9, indirect: 0, ammo: 100, tiers: 4, weapon: 'standard', deploy: 0, art: false, air: true, role: 'air_formation', form: 'B', airKind: 'multi' },
    U47: { id: 'U47', name: '大型战略隐身轰炸机', cat: 'air', atk: 300, def: 65, mob: 8, vis: 12, direct: 10, indirect: 0, ammo: 100, tiers: 4, weapon: 'standard', deploy: 0, art: false, air: true, role: 'air_formation', form: 'B', blast: 5, strategic: true, airKind: 'bomber' },
    U50: { id: 'U50', name: '电子战飞机', cat: 'air', atk: 30, def: 50, mob: 9, vis: 12, direct: 0, indirect: 0, ammo: 100, tiers: 4, weapon: 'standard', deploy: 0, art: false, air: true, role: 'air_formation', form: 'B', ewPlane: true, airKind: 'ew' },
    // ── 预警机（《04》§16.18，v1.29 新增）────────────────────────────
    //   不承担对地打击；作为**持续性**空中平台提供探测、指挥与护航反制
    U51: { id: 'U51', name: '预警机', cat: 'air', atk: 0, def: 60, mob: 6, vis: 14, direct: 0, indirect: 0, ammo: 100, tiers: 4, weapon: 'standard', deploy: 0, art: false, air: true, role: 'air_formation', form: 'B', awacs: true, airKind: 'awacs' },
    // ── 电子战单位（《04》§16.17，v1.27 新增）────────────────────────
    // ewCarrier：电子战覆盖载体——在自身周围投射本方电子战覆盖区（强度取阵营档位）
    U48: { id: 'U48', name: '电子对抗营', cat: 'ew', atk: 15, def: 50, mob: 8, vis: 8, direct: 0, indirect: 0, ammo: 100, tiers: 4, weapon: 'standard', deploy: 0, art: false, air: false, role: 'ew', ewCarrier: true },
    U49: { id: 'U49', name: '电子对抗连', cat: 'ew', atk: 10, def: 40, mob: 8, vis: 6, direct: 0, indirect: 0, ammo: 100, tiers: 4, weapon: 'standard', deploy: 0, art: false, air: false, role: 'ew', ewCarrier: true },
    // ── 防空单位（A 形，含拦截能力）——《04》§16.4 ─────────────────────
    // v1.42：防空机动 → 8（车载 / 自行，与最快装甲 U40 持平，可伴随装甲编队行进）
    U27: { id: 'U27', name: '近程防空', cat: 'ad', atk: 60, def: 55, mob: 8, vis: 6, direct: 4, indirect: 0, ammo: 100, tiers: 4, weapon: 'standard', deploy: 0, art: false, air: false, role: 'air_defense', form: 'A', aa: true, coverage: 9 },
    U28: { id: 'U28', name: '中程防空', cat: 'ad', atk: 110, def: 60, mob: 8, vis: 10, direct: 8, indirect: 0, ammo: 100, tiers: 4, weapon: 'standard', deploy: 0, art: false, air: false, role: 'air_defense', form: 'A', aa: true, coverage: 20 },
    U29: { id: 'U29', name: '远程防空/反导', cat: 'ad', atk: 160, def: 70, mob: 8, vis: 14, direct: 12, indirect: 0, ammo: 100, tiers: 4, weapon: 'standard', deploy: 0, art: false, air: false, role: 'air_defense', form: 'A', aa: true, coverage: 38 },
    // ── 空中基地载体（形态 B 的来源，不可移动/不可主动开火）───────────
    U34: { id: 'U34', name: '前沿机场', cat: 'airbase', atk: 0, def: 40, mob: 0, vis: 8, direct: 0, indirect: 0, ammo: 100, tiers: 4, weapon: 'standard', deploy: 0, art: false, air: false, role: 'airbase', form: 'B' },
    // ── 十三阵营扩展（v1.39）：特种侦察组 / 重型火箭炮连 ─────────────────
    U54: { id: 'U54', name: '特种侦察组', cat: 'recon', atk: 40, def: 30, mob: 10, vis: 12, direct: 2, indirect: 0, ammo: 100, tiers: 4, weapon: 'standard', deploy: 0, art: false, air: false, role: 'recon' },
    U55: { id: 'U55', name: '重型火箭炮连', cat: 'artillery', atk: 160, def: 42, mob: 7, vis: 2, direct: 0, indirect: 18, ammo: 100, tiers: 4, weapon: 'he', deploy: 3, art: true, air: false, role: 'artillery', falloff: { from: 6, per: 0.05, min: 0.45 } },
  };

  // 《04》§17.2 十三阵营标签矩阵（strong/mid/weak）
  // 属性类偏移严格限制在 ±15% 以内（《04》§18 B7）
  const TAG_POWER = { strong: 1.15, mid: 1.08, weak: 1.00 };

  const FACTIONS = {
    CN: {
      id: 'CN', name: '种花家', short: '花', color: '#3FA9C9', color2: '#1B4F63', shape: 'circle',
      title: '系统化 · 多域精确', advantage: '多域打击链完整、无人体系规模、远程火力纵深', weakness: '后勤与夜战、基层数字化落地不均',
      tags: { strikeChain: 'strong', space: 'strong', ew: 'mid', drones: 'strong', fires: 'strong', ad: 'strong' },
      comp: { U31: 2, U40: 1, U24: 1, U32: 1, U44: 1, U42: 1, U33: 1, U48: 1, U14: 1, U15: 1, U29: 1 },
      doctrine: '先瘫痪雷达/防空/指挥节点，再歼灭部队'
    },
    US: {
      id: 'US', name: '鹰酱', short: '鹰', color: '#6E86A8', color2: '#2E3D52', shape: 'square',
      title: '分布式 · 传感器优先', advantage: '情报/后勤/精确打击/指挥控制', weakness: '基层规模小、拦截弹昂贵导致弹药经济脆弱',
      tags: { strikeChain: 'mid', space: 'strong', ew: 'strong', drones: 'strong', fires: 'strong', ad: 'strong' },
      comp: { U31: 2, U06: 1, U05: 1, U39: 2, U25: 1, U35: 1, U07: 1, U14: 1, U15: 1, U29: 1 },
      doctrine: '传感器前推 + 精确火力，靠后勤维持节奏'
    },
    RF: {
      id: 'RF', name: '大毛', short: '毛', color: '#A8763F', color2: '#4A3018', shape: 'triangle',
      title: '数量 · 炮兵纵深', advantage: '炮兵与火箭炮密度、装甲数量、电子战压制', weakness: '情报与后勤、防空消耗战、指挥链脆弱',
      tags: { strikeChain: 'mid', space: 'mid', ew: 'strong', drones: 'mid', fires: 'strong', ad: 'mid' },
      comp: { U31: 1, U03: 1, U05: 1, U38: 2, U01: 1, U24: 1, U07: 1, U49: 1, U14: 1, U15: 1, U28: 1 },
      doctrine: '炮兵前推 + 无人机前沿，密集弹幕消耗对手弹药池'
    },
    UK: {
      id: 'UK', name: '约翰牛', short: '牛', color: '#C06A7A', color2: '#5A2C36', shape: 'pentagon',
      title: '精干职业 · 海空联动', advantage: '职业化精锐、电子战与预警、远程防空', weakness: '陆军规模小、远程火力存量薄、久战依赖盟友',
      tags: { strikeChain: 'mid', space: 'mid', ew: 'strong', drones: 'mid', fires: 'weak', ad: 'mid' },
      comp: { U31: 1, U54: 1, U38: 1, U05: 1, U07: 1, U26: 1, U04: 1, U36: 1, U48: 1, U14: 1, U15: 1, U29: 1 },
      doctrine: '特种侦察引导 + 电子压制致盲，远火点穴后由精锐突击收口'
    },
    FR: {
      id: 'FR', name: '高卢鸡', short: '鸡', color: '#7A8FE0', color2: '#2E3B6B', shape: 'octagon',
      title: '独立军工 · 快速反应', advantage: '自成体系的军工、远程精确火力、快速投送', weakness: '兵力规模有限、后勤依赖海外节点、体系协同偏慢',
      tags: { strikeChain: 'mid', space: 'mid', ew: 'mid', drones: 'mid', fires: 'strong', ad: 'strong' },
      comp: { U31: 1, U54: 1, U05: 1, U38: 2, U41: 1, U26: 1, U07: 1, U49: 1, U14: 1, U15: 1, U28: 1 },
      doctrine: '快速反应部队前推 + 远程精确火力与分层防空，独立遂行打击'
    },
    DE: {
      id: 'DE', name: '汉斯猫', short: '猫', color: '#9AA3AD', color2: '#3A3F47', shape: 'cross',
      title: '重甲 · 严密防空', advantage: '重型装甲集群、密集防空网、工程与后勤组织', weakness: '兵力规模小、无战略纵深、远程投送与太空侦察薄弱',
      tags: { strikeChain: 'mid', space: 'weak', ew: 'mid', drones: 'mid', fires: 'mid', ad: 'strong' },
      comp: { U06: 2, U38: 1, U45: 1, U24: 1, U48: 1, U28: 2, U31: 1, U54: 1, U14: 1, U15: 1 },
      doctrine: '装甲集群正面突击 + 密集防空掩护，工兵开路、逐点碾压'
    },
    JP: {
      id: 'JP', name: '脚盆鸡', short: '脚', color: '#D8DCE4', color2: '#4A5260', shape: 'diamond',
      title: '离岛链式 · 反击', advantage: '离岛部署与火控、反舰与防空纵深', weakness: '兵源薄弱、阵地固定脆弱、政治授权闸门',
      tags: { strikeChain: 'mid', space: 'strong', ew: 'mid', drones: 'weak', fires: 'weak', ad: 'mid' },
      comp: { U05: 1, U49: 1, U02: 1, U26: 2, U03: 1, U04: 1, U07: 1, U14: 1, U15: 1, U28: 1, U31: 1 },
      doctrine: '岸基导弹封锁岛链，航空快速反应'
    },
    IN: {
      id: 'IN', name: '白象', short: '象', color: '#C08A3C', color2: '#5A3B14', shape: 'star',
      title: '数量 · 国产化纵深', advantage: '兵力规模、战略纵深、高原山地作战', weakness: '多源后勤割裂、尖端缺位、战斗机中队缺口',
      tags: { strikeChain: 'mid', space: 'mid', ew: 'mid', drones: 'strong', fires: 'strong', ad: 'strong' },
      comp: { U31: 2, U05: 1, U01: 1, U24: 1, U38: 1, U37: 1, U46: 1, U49: 1, U14: 1, U15: 1, U29: 1 },
      doctrine: '高原据守 + 远程炮火覆盖 + 分层拦截'
    },
    IR: {
      id: 'IR', name: '波斯猫', short: '波', color: '#8B9A5B', color2: '#3B4426', shape: 'stripe',
      title: '非对称 · 廉价蜂群', advantage: '弹道导弹与无人机规模、成本不对称、岸基拒止', weakness: '装备老旧且来源混杂、防空脆弱、制空缺失',
      tags: { strikeChain: 'weak', space: 'weak', ew: 'weak', drones: 'strong', fires: 'strong', ad: 'mid' },
      comp: { U31: 2, U05: 1, U28: 1, U25: 1, U24: 1, U03: 1, U07: 1, U13: 1, U14: 1, U15: 1, U27: 1 },
      doctrine: '廉价蜂群 + 简易工事 + 岸基拒止，拖垮对手拦截弹药池'
    },
    PK: {
      id: 'PK', name: '巴巴羊', short: '羊', color: '#6FB05A', color2: '#2C4A22', shape: 'chevron',
      title: '中械体系 · 敢战', advantage: '成体系中械装备、弹道导弹与远火、实战经验', weakness: '规模与纵深有限、经济与后勤承压、海空力量偏弱',
      tags: { strikeChain: 'mid', space: 'weak', ew: 'weak', drones: 'mid', fires: 'mid', ad: 'mid' },
      comp: { U05: 2, U38: 1, U07: 1, U24: 1, U25: 1, U41: 1, U28: 1, U03: 1, U31: 1, U14: 1, U15: 1 },
      doctrine: '远火与弹道导弹压制 + 装甲机动防御，擅长在劣势中周旋'
    },
    KR: {
      id: 'KR', name: '泡菜国', short: '菜', color: '#4FB3A5', color2: '#1E4A44', shape: 'hex',
      title: '现代化重兵 · 快反', advantage: '大规模现代化陆军、自行火炮与火箭炮密度、分层防空', weakness: '纵深浅、核心区暴露在远程火力下、战时体系依赖外部',
      tags: { strikeChain: 'mid', space: 'mid', ew: 'mid', drones: 'mid', fires: 'mid', ad: 'strong' },
      comp: { U06: 1, U03: 1, U38: 2, U45: 1, U24: 1, U07: 1, U28: 1, U31: 1, U48: 1, U14: 1, U15: 1 },
      doctrine: '重兵集团正面抗击 + 炮兵与远程火力反制，快打快收'
    },
    KP: {
      id: 'KP', name: '小虎', short: '虎', color: '#9E3F3F', color2: '#3E1616', shape: 'ring',
      title: '超大规模炮兵 · 非对称', advantage: '炮兵与火箭炮数量庞大、特战精锐、弹道导弹', weakness: '装备老旧缺油缺弹、制空与电子战近乎空白、后勤脆弱',
      tags: { strikeChain: 'weak', space: 'weak', ew: 'weak', drones: 'weak', fires: 'mid', ad: 'weak' },
      comp: { U01: 2, U55: 1, U24: 1, U25: 3, U07: 1, U28: 1, U54: 1, U14: 1, U15: 1 },
      doctrine: '炮兵先声夺人 + 工事与预备队消耗，导弹与特战撕开缺口'
    },
    SA: {
      id: 'SA', name: '骆驼', short: '驼', color: '#C9B37E', color2: '#57492A', shape: 'shield',
      title: '昂贵精锐 · 空中与防空', advantage: '高端进口装备、远程防空与空中力量、财力雄厚', weakness: '兵力密度低、维护与协同短板、地面作战意志薄弱',
      tags: { strikeChain: 'weak', space: 'mid', ew: 'weak', drones: 'mid', fires: 'mid', ad: 'mid' },
      comp: { U06: 2, U38: 1, U45: 1, U24: 1, U29: 1, U28: 2, U31: 1, U03: 1, U14: 1, U15: 1 },
      doctrine: '防空与空中力量撑起保护伞，精锐装甲在火力支援下有限反击'
    }
  };

  // 《04》§4 指令表（cat = 结算类别序号）
  const ORDERS = {
    O01: { id: 'O01', name: '机动', cat: 5, catName: '机动', cp: 0, active: true, passive: false },
    // v1.33 操作简化：O02/O05/O06/O09 不再出现在玩家指令坞，改为「自动托管」内部指令；
    // O04 侦察改为全自动情报扫描；O10 撤退整条移除。
    O02: { id: 'O02', name: '自动防御', cat: 6, catName: '防御', cp: 0, active: false, passive: true, autoOnly: true },
    O03: { id: 'O03', name: '火力打击', cat: 2, catName: '火力打击', cp: 0, active: true, passive: false },
    O05: { id: 'O05', name: '自动筑垒', cat: 4, catName: '工程', cp: 0, active: true, passive: false, autoOnly: true },
    O06: { id: 'O06', name: '自动电子压制', cat: 1, catName: '指挥控制', cp: 1, active: true, passive: false, autoOnly: true },
    O09: { id: 'O09', name: '紧急补给', cat: 4, catName: '补给', cp: 1, active: true, passive: false, autoOnly: true },
    O12: { id: 'O12', name: '火力节点打击', cat: 2, catName: '火力打击', cp: 0, active: true, passive: false, nodeOnly: true },
    O11: { id: 'O11', name: '空袭', cat: 2, catName: '火力打击', cp: 0, active: true, passive: false, airOnly: true },
    O13: { id: 'O13', name: '天基调度', cat: 1, catName: '指挥控制', cp: 0, active: true, passive: false, spaceOnly: true },
    O14: { id: 'O14', name: '战场遮断', cat: 1, catName: '指挥控制', cp: 0, active: true, passive: false, airOnly: true },
    O15: { id: 'O15', name: '防御', cat: 6, catName: '防御', cp: 1, active: true, passive: false },
    // v1.35 战略火箭军支援：种花家专属、指挥所呼叫的可呼叫战略导弹齐射（2 CP · 每局 3 次 · 冷却 2 回合）
    O16: { id: 'O16', name: '火箭军支援', cat: 2, catName: '火力打击', cp: 2, active: true, passive: false, hqOnly: true },
    // v1.48 烟幕：炮兵 / 工兵投放烟幕，遮挡视线并遮蔽区内目标（A6/J）
    O17: { id: 'O17', name: '烟幕', cat: 4, catName: '工程', cp: 1, active: true, passive: false, smokeOnly: true }
  };

  // 《04》§4.1 弹药消耗
  const AMMO_COST = { direct: 10, ap: 15, indirect: 20 };

  // 《04》§15 速查 + §16/§17 补充
  const K = {
    H0_DIRECT: 0.70, H0_INDIRECT: 0.55,
    H_MIN: 0.05, H_MAX: 0.95,
    DECAY: 400,
    TOUGHNESS_BASE: 100, TOUGHNESS_DEF_MUL: 2,
    STR_FACTOR: [0, 0.35, 0.55, 0.78, 1.00],   // 下标 = 强度档位 0覆灭 1残部 2寡不敌 3减员 4满编
    STR_TIER_NAME: ['覆灭', '残部', '寡不敌', '减员', '满编'],
    MORALE_MIN: 0, MORALE_MAX: 100,
    MORALE_NATURAL: 3,
    MORALE_HIT: -2,
    MORALE_TIER: -8,
    MORALE_SUPPRESSED: -6,
    MORALE_ENEMY_NEAR: -4,
    MORALE_OFFCHAIN: -12,
    MORALE_NO_AMMO: -5,
    MORALE_NO_SUPPLY: -6,          // v1.45：断供惩罚加重（原 -3）
    // v1.43：防御姿态防御力加成；被 3 倍及以上兵力打击 / 围困时士气大幅下降
    DEFEND_DEF_MUL: 1.25,
    MORALE_OUTNUMBERED: -20,
    OUTNUMBER_RATIO: 3,
    OUTNUMBER_RADIUS: 1,
    // 作战集群协同加成：攻击 / 防御 +15%
    CLUSTER_JOINT_BONUS: 0.15,
    AMMO_MAX: 100,
    // ── 补给体系（v1.40）：补给基地（固定设施）+ 运输机 / 运输车队自动投送 ──────
    //   投送范围 = 己方已探测区域（不再由基地半径决定）
    //   单位与指挥部失联（脱离指挥链）→ 无法获得补给
    //   基地受打击（强度档位下降）或被电子压制 → 补给效率同比下降
    SUPPLY: {
      rate: 15,                 // 每回合自动补给量（弹药点，按基地效率折算）
      emergency: 30,            // O09 紧急补给量（弹药点，按基地效率折算）
      threshold: 70,            // 自动紧急补给只照顾弹药 ≤ 该值的友军
      air: {                    // 运输机空中投送：不受距离与地形限制，但受敌方防空与制空权制约
        name: '运输机',
        adMult: 0.6,            // 接收格位于敌方防空覆盖区 → 效率 ×0.6（本方掌握制空权时不受此影响）
        noSuperiorityMult: 0.5  // 敌方掌握制空权 → 效率 ×0.5
      },
      ground: {                 // 运输车队地面前送：须有陆路通道（不跨海、不穿过敌方单位），效率随里程衰减
        name: '运输车队',
        fullCost: 24,           // 里程 ≤ 该值（按移动力代价累计）全额投送
        maxCost: 60,            // 里程上限，超出即断供
        minMult: 0.5            // 里程达到上限时效率降至该值
      },
      // v1.45 断供惩罚：弹药持续流失、机动与防御同步下降、士气惩罚加重
      cut: {
        ammoDecay: 5,           // 每回合断供额外损失弹药
        moveMult: 0.75,         // 可用机动值折减
        defMult: 0.85           // 防御效能折减
      }
    },
    // ── 命令延迟 / 指挥链梯度（v1.45）：距离 + 电子战 + 通信卫星 / 预警机 → 渐进延迟 / 降级 ──
    //   cost 0 → 即时；cost 1 → 延迟 1 回合；cost 2 → 延迟 1 回合 + 命令降级；cost ≥3 → 延迟 2 回合 + 降级
    CMD_LINK: {
      range: 8,               // 指挥所直接指挥半径（与 U14.cmdRange 一致）
      hqLost: 2,              // 指挥链中断的基础代价（延迟 + 降级）
      satRelief: 1,           // 通信卫星覆盖补偿
      awacsRelief: 1,         // 预警机覆盖补偿
      degradedHitPenalty: 0.08  // 命令降级：命中率 −8%
    },
    // ── 压制状态（v1.45）：被炮火 / 曲射 / 火力节点 / 遮断 / 火箭军命中后进入压制 ──
    SUPPRESS: {
      turns: 1,               // 压制持续到下一回合结束（施加当回合不递减）
      hitPenalty: 0.15,       // 被压制方命中率 −0.15
      atkMult: 0.70,          // 被压制方火力 ×0.70（战力下降）
      defMult: 0.80,          // 被压制方防御 ×0.80
      vulnBonus: 0.05,        // 攻击被压制目标命中 +0.05
      assaultBonus: 0.08,     // 攻坚单位对被压制目标命中 +0.08
      assaultDmgMult: 1.15    // 攻坚单位对被压制目标伤害 ×1.15
    },
    // ── 士气崩溃闭环（v1.47 · C4/A12）────────────────────────────────
    //   三条负循环（被 3 倍围困 / 断供 / 士气低）同时成立 → 进入「崩溃边缘」，
    //   连续 COLLAPSE.turns 回合仍成立 → 崩溃：可退格 ≥2 则溃退（不计战损），≤1 则投降（计战损）。
    //   种花家（CN）不参与崩溃判定，改为「逆境反击」：战力/命中/防御提升 + 被命中即反击 + 士气下限。
    COLLAPSE: {
      moraleThreshold: 40,      // 低士气门槛（士气 ≤ 该值计入崩溃风险）
      turns: 2,                 // 三条件连续成立的回合数（第 1 回合只预警，第 2 回合执行）
      warnMoraleHit: -4,        // 进入崩溃边缘当回合的额外士气打击
      surrenderGaps: 1,         // 可退格 ≤ 该值即视为合围 → 投降（仅剩的唯一缺口在敌方火力控制下，不算退路）
      lastStand: {
        factions: ['CN'],       // 逆境反击阵营（种花家：越打越强，免疫崩溃/投降）
        moraleFloor: 20,        // 士气下限（永不归零 → 永不溃退）
        atkMult: 1.15,          // 火力 ×1.15
        defMult: 1.20,          // 防御 ×1.20
        hitBonus: 0.05,         // 命中 +0.05
        counterMult: 0.6,       // 被命中后的反击当量系数
        counterAmmo: 5          // 每次反击耗弹
      }
    },
    // ── 警戒射击（v1.45）：并入防御姿态，敌方机动进入射程时自动反应射击（每回合 1 次、耗弹） ──
    OVERWATCH: {
      enabled: true,
      maxPerTurn: 1
    },
    // ── 单位不可重叠 + 敌方控制区（ZOC）硬限制（v1.48 · A7 前置）──────────
    //   ① 同一格只允许一个「占据体」：单个单位，或一个作战集群（整队算 1 个占据体，成员共享一格）
    //   ② 火力节点（形态 C）是分散阵地，不占格（《03》§19.2.7）
    //   ③ ZOC = 敌方地面作战单位的相邻格；**进入即锁定**——本次机动立即停止，不能贴敌穿行
    //   ④ 蛙跳 / 空降从空中越过，无视 ZOC，但仍不得落到已被占据的格
    STACKING: { enabled: true },
    ZOC: { enabled: true, ignoreAir: true, jumpIgnores: true, pathPenalty: 1000 },
    // ── 朝向 / 射界 / 目标弧（v1.48 · A7）────────────────────────────
    //   朝向 facing：0~5（与 DIRS 同序），机动后取最后一步方向；直瞄开火后转向目标
    //   射界（武器可转范围）：直瞄 = 朝向 ±2 方向步（±120°），仅正后方 60° 为盲区；
    //     曲射 / 防空对空 / 火力节点 / 固定设施 = 全向
    //   目标弧（自动交战纪律）：警戒射击与 ROE 自动开火只在弧内触发（可设为正面 / 宽 / 全向）
    FACING: {
      rearBlindHalf: 2,
      aaHalf: 3,
      arc: { front: 1, wide: 2, full: 3 },
      arcName: { front: '正面 ±60°', wide: '宽 ±120°', full: '全向 360°' },
      defaultArc: 'wide'
    },
    // ── 烟幕 / 遮蔽（v1.48 · A6/J）────────────────────────────────────
    //   烟幕遮挡视线（直瞄不可穿透）、覆盖区内的目标获得遮蔽（命中下降、防御提升）
    SMOKE: {
      turns: 2,               // 持续回合数
      radius: 1,              // 覆盖半径（hex）
      losBlock: true,         // 遮挡直瞄视线
      hitPenalty: 0.15,       // 目标处于烟幕中：命中 −0.15
      defMult: 1.20,          // 目标处于烟幕中：防御效能 ×1.20
      cp: 1,                  // 指挥点消耗
      engineerRadius: 1       // 工兵只能在自身相邻投送（发烟手榴弹）
    },
    // ── 疲劳（v1.48 · A6/J）──────────────────────────────────────────
    //   连续作战累积疲劳：机动 / 开火 +1，待机 / 防御 −2；疲劳降低命中与火力，过高还会持续扣士气
    FATIGUE: {
      max: 10,
      perActive: 1,           // 每回合有主动指令（机动 / 开火等）+1
      restRecover: 2,         // 待机 / 防御 −2
      moraleThreshold: 6,     // 疲劳 ≥ 该值 → 每回合额外扣士气
      moraleHit: -2,
      hitPerPoint: 0.015,     // 每点疲劳命中 −0.015（上限 hitCap）
      hitCap: 0.09,
      atkPerPoint: 0.02,      // 每点疲劳火力 −2%（上限 atkCap）
      atkCap: 0.12
    },
    // ── 侦察落地（v1.45）：未下令侦察单位自动前出（移动消耗 MP / 弹药，可能暴露） ──
    AUTO_RECON_MOVE: true,
    AUTO_RECON_MOVE_ROLES: ['recon', 'uav'],   // 自动前出的兵种（察打无人机 / 空中突击保留扫描但不自动前出，避免偏离侦察定位）
    // ── 自动交战规则 ROE（v1.45）：默认手动开火，可选常设自动交战纪律 ──
    ROE_OPTIONS: {
      hold: { id: 'hold', name: '手动开火', desc: '仅在手动下令时开火（默认）' },
      free: { id: 'free', name: '见敌即打', desc: '待机时自动对最佳可见目标开火' },
      l3: { id: 'l3', name: '只打精确目标', desc: '仅对情报 L3 的目标自动开火' },
      armor: { id: 'armor', name: '优先装甲/高价值', desc: '仅自动打击装甲、火力节点、指挥部、防空与炮兵' },
      return: { id: 'return', name: '被攻击才还击', desc: '仅在本单位近回合遭攻击或敌近距离时自动还击' }
    },
    // 各阵营的投送方式（按现实后勤特点）：air 运输机 / ground 运输车队
    //   鹰酱 / 约翰牛 / 高卢鸡 / 脚盆鸡 / 骆驼：空运体系完备或战场被海陆分割 → 运输机
    //   其余阵营：大陆纵深、陆路（公路 / 铁路）前送为主 → 运输车队
    //   数组 = 多种手段兼备，按顺序优先，结算时取效率最高的一种（陆路不通或里程过远时自动改空运）
    SUPPLY_MODE: {
      CN: ['ground', 'air'], US: 'air', RF: 'ground', UK: 'air', FR: 'air', DE: 'ground', JP: 'air',
      IN: 'ground', IR: 'ground', PK: 'ground', KR: 'ground', KP: 'ground', SA: 'air'
    },
    AMMO_MOVE_PER_MP: 1,
    CP_COMPANY: 3, CP_BATTALION: 4,
    CMD_RANGE_COMPANY: 6, CMD_RANGE_BATTALION: 8,
    INTEL_MAX: 3,
    INTEL_DECAY: -1,
    INTEL_HIT_MOD: { 0: -0.25, 1: -0.05, 2: 0.05, 3: 0.10 },
    DEF_BONUS_HIT_PENALTY: true,   // 《03》T-2 待 P3 签字口径：地形防御加成折算为防御姿态命中惩罚
    AI_RANDOM_WEIGHT: { easy: 0.40, standard: 0.15, expert: 0.05 },
    AI_SUPPORT_RATE: { easy: 0.0, standard: 0.60, expert: 0.90 },
    // ── AI 决策质量轴（《04》§12.2，v1.6 新增）────────────────────────
    // N4 铁律：难度只改「决策质量」，绝不改单位属性（《04》§18 B10）。
    // intelThreshold  : AI 需要多高的情报才把敌方当目标（看得清 = 决策质量高）
    // bestTargetRate   : 命中「最优目标」的概率，其余取次优（选得准 = 决策质量高）
    // nodeMinChain     : 火力节点开火所需的最低精度链（省不省弹药）
    // airMinIntel      : 空袭目标所需的最低情报等级
    // 注：侦察（原 reconRate）自 v1.33 起改为全自动情报扫描，不再作为难度旋钮。
    AI_SKILL: {
      easy: { intelThreshold: 3, bestTargetRate: 0.45, nodeMinChain: 'no_recon', airMinIntel: 1 },
      standard: { intelThreshold: 2, bestTargetRate: 0.80, nodeMinChain: 'unconfirmed_coord', airMinIntel: 1 },
      expert: { intelThreshold: 1, bestTargetRate: 1.00, nodeMinChain: 'confirmed', airMinIntel: 2 }
    },
    // AI 多回合推进：规划路线的回合数（v1.17）——原实现只按单回合机动寻路，
    // 目标超出一步可达范围时 findPath 返回 null，单位「想走却走不动」→ 双方永不接敌。
    AI_ADVANCE_TURNS: 4,
    // AI 接触半径口径：'weapon' = 只在火力射程 +2 内视为受威胁；'vision' = 视野 +3（更敏感）
    AI_CONTACT_MODE: 'weapon',
    CHAIN_RANK: { no_recon: 0, unconfirmed_coord: 1, confirmed: 2 },
    // ── 攻坚与区域防御（v1.11 新增，《04》§16.13）──────────────────
    ZONE_DEF_HIT_BONUS: 0.05,      // 区域防御：防御方对区内敌人命中加成
    ZONE_DEF_PENALTY: 0.05,        // 区域防御：区内敌人对防御方命中惩罚
    ASSAULT_BONUS: 0.10,            // 攻坚：对处于区域防御中的目标命中加成
    ZONE_DEF_MAX_RADIUS: 3,         // 区域防御半径上限（hex）
    ZONE_DEF_DEFAULT_RADIUS: 2,     // 一键「防御」的默认半径（v1.33 合并 O02/O15 后的快捷值）
    // ── 自动托管（v1.33 操作简化）──────────────────────────────────
    AUTO_RECON_MP: 4,               // 自动侦察前探的最大机动预算（实际还受单位可用机动限制）
    AUTO_RECON_STEPS: 3,            // 自动侦察最多沿路径前探的格数
    AUTO_RECON_RADIUS: 2,           // 自动侦察沿路径每步扫描半径（hex）
    // ── 战场遮断（v1.11 新增，《04》§16.14）──────────────────────
    INTERDICTION_RADIUS: 2,         // 遮断区半径（目标格 + 周围 18 格，共 19 格）
    INTERDICTION_MAX: 3,            // 每方最多同时划定的遮断区数
    INTERDICTION_CONTROL_RING: 1,   // 「我方实际控制区」= 已控据点及其周围 1 hex
    INTERDICTION_STRIKE_SCALE: 0.5, // 遮断轰炸伤害系数（是常规出击的一半火力）
    // ── 集群（v1.11 新增，《04》§16.15）──────────────────────────
    CLUSTER_MIN_UNITS: 2,           // 组建集群的最少单位数
    CLUSTER_MAX_UNITS: 4,           // 集群规模上限
    // ── 装甲闪击战机制（v1.7 新增）──────────────────────────────────
    // 强行军：装甲单位无视地形移动力惩罚推进，代价是下一回合进入整备、无法开火
    FORCE_MOVE_MP: 1,          // 强行军时每个 hex 的移动力消耗（无视地形惩罚）
    FORCE_MOVE_REST: 2,        // 强行军后需整备的回合计数（开火被锁直到归零）
    // ── 射程纵深（v1.7 新增）────────────────────────────────────────
    // 打击链纵深：火力节点在精度链「坐标已确认」时获得额外射程（纵深 ≠ 面杀伤）
    STRIKE_CHAIN_DEPTH: { strong: 8, mid: 4, weak: 0 },
    // 作用半径不加成：否则 U24「已确认」半径会与「散布降级」半径打平，降级机制形同虚设
    STRIKE_CHAIN_BLAST: { strong: 0, mid: 0, weak: 0 },
    // ── 无人机打击链纵深（v1.8 新增）────────────────────────────────
    // 察打一体无人机沿用本方「多域打击链」标签：CN 是唯一 strikeChain strong，
    // 因此只有种花家的无人机能同时拿到「更远」与「更准」
    DRONE_CHAIN_DEPTH: { strong: 2, mid: 1, weak: 0 },
    // 依托天基预警：MDA 预警生效且防守方远程防空（U29）已展开 → 弹道导弹命中期望减半
    // （等价于《11》U29「依托天基预警 +50%」：防御方防御效能 +50%）（关闭《12》S15）
    AD_MDA_HIT_MULT: 0.5,
    SPACE_REFRESH: { strong: 3, mid: 5, weak: 0 },   // 天基重访周期（回合）
    EW_DURATION: { strong: 3, mid: 2, weak: 1 },
    EW_EFFECT: { strong: -0.08, mid: -0.05, weak: -0.03 },
    AD_HIT_BONUS: { strong: 0.10, mid: 0.05, weak: 0.00 },
    STRIKE_CHAIN_BONUS: { strong: 0.05, mid: 0.03, weak: 0.00 },
    STRIKE_CHAIN_INTEL: { strong: 2, mid: 3, weak: 99 },
    // ── 形态 C 火力节点（《04》§16.3.1 / 《03》§19）─────────────────────
    NODE_DEPLOY_TURNS: { U24: 2, U25: 3, U26: 2, U32: 4 },
    NODE_ROUNDS_CAP: { U24: 12, U25: 4, U26: 8, U32: 2 },
    NODE_RELOAD_TURNS: 2,
    NODE_RELOAD_BY_UID: { U32: 5 },          // 战役导弹营：发射速率慢（装填 5 回合）
    NODE_MP: 2,
    NODE_ARC_RANGE: { U24: 40, U25: 48, U26: 34, U32: 48 },
    NODE_BLAST: { U24: 2, U25: 1, U26: 1, U32: 2 },
    NODE_DEGRADE_MULT: 0.40,          // 缺环降级伤害系数
    NODE_DEGRADE_RADIUS_MULT: 1.5,    // 缺环时作用半径放大（向上取整）
    NODE_COORD_INTEL: 2,              // 坐标确认所需情报等级
    NODE_RECON_INTEL: 1,              // 侦察环所需情报等级
    NODE_EXPOSURE_INTEL_DELTA: 0.05,  // 暴露后按"已确认"处理的 Δintel
    NODE_STUCK_HIT_MULT: 1.5,         // 暴露且未打后撤 → 敌方对其命中倍率
    NODE_STUCK_HIT_MULT_EU: 2.0,      // 英法阵营专属强化（《04》§17.3）
    NODE_FORCED_DISENGAGE: ['UK', 'FR'],    // 强制打后撤的阵营（英法：精确远程打击后脱离）
    // ── 战略火箭军支援（v1.35）：种花家专属可呼叫战略导弹齐射 ──────────────
    //   由指挥所（U14）下令：消耗指挥点、每局限次、带冷却；可打击任意已侦察目标区。
    //   精度链与火力节点同口径：坐标已确认 → 全额；仅有侦察 → 散布（×0.40，半径 ×1.5）。
    ROCKET_SUPPORT: {
      factions: ['CN'],         // 仅种花家编设战略火箭军支援
      callerUid: 'U14',         // 由指挥所呼叫
      cpCost: 2,                // 每次呼叫消耗指挥点（与 ORDERS.O16.cp 一致）
      charges: 3,               // 每局可呼叫次数
      cooldownTurns: 2,         // 间隔冷却：T 回合呼叫 → T+3 回合恢复可用
      rounds: 3,                // 每次齐射发数（逐发分配至目标区内已侦察敌方地面单位）
      atk: 280,                 // 单发当量（与 战役导弹营 同档）
      blast: 2,                 // 目标区半径（hex）
      minIntel: 2,              // 坐标确认所需情报等级
      reconIntel: 1,            // 目标分配所需的最低侦察情报等级
      degradedMult: 0.40,       // 仅有侦察记录、坐标未确认时的伤害倍率
      exposeIntel: 3            // 呼叫后指挥所被敌方测定的情报等级
    },
    VP_WIN_MARGIN: 2,                  // 控制点「战役目标达成」的领先门槛（v1.45 起用于连续领先早胜）
    VP_WIN_HOLD_TURNS: 2,              // 连续领先达到该回合数 → 控制点优势达成战役目标（v1.45）
    WIN_ATTRITION_RATIO: 0.30,         // 「大部分消灭有生力量」的判定：存活 ≤ 初始 × 30%（v1.45 由 20% 上调，经平衡校准）
    ARC_HIT_PENALTY: -0.10,           // 《04》§3.3 第 2 条：曲射额外命中惩罚
    // ── 形态 B 空中编队（《04》§16.5 / 《03》§18）────────────────────
    AIR: {
      wavesPerTurn: { AIRFIELD: 2, CARRIER_CATAPULT: 3, CARRIER_SKI_JUMP: 2, ISLAND_STRIP: 1 },
      sortiesPerWave: { AIRFIELD: 2, CARRIER_CATAPULT: 2, CARRIER_SKI_JUMP: 2, ISLAND_STRIP: 1 },
      launchPrepTurns: { AIRFIELD: 0, CARRIER_CATAPULT: 0, CARRIER_SKI_JUMP: 1, ISLAND_STRIP: 0 },
      capacityFormations: 2,
      fuelCap: 100,
      refillRate: 25,
      baseDef: 40,
      maintenanceSlots: { AIRFIELD: 3, CARRIER: 2, ISLAND_STRIP: 1 },
      maintenanceTurns: 2,
      fuelPerHex: 0.5,          // 往返油料（点/hex）—— v1.27：全机型油耗再降一半（原 1）
      detourAllowance: 4,       // 绕飞额外路径上限（hex）
      coverageRadius: { AIRFIELD: 18, CARRIER: 14, ISLAND_STRIP: 10 },  // v1.6：10/8/6 → 18/14/10
      interceptAmmoCap: 2,      // 每防空单位每回合拦截弹上限
      interceptCostPerWave: 1,  // 每波每防空单位消耗
      airBlast: 2,              // 空袭作用半径（hex）—— v1.6：1 → 2，让"轰炸"有实际面杀伤
      baseFormationProtos: ['U21', 'U23'],
      strategicFormationProto: 'U47',   // 大型战略隐身轰炸机（仅中美配备，v1.22）
      ewFormationProto: 'U50',          // 电子战飞机编队（仅中美配备，v1.27）
      awacsFormationProto: 'U51'         // 预警机编队（中美俄欧日印配备，v1.29）
    },
    // ── 五机型空军（v1.32）：机型职能 / 可执行任务 / 制空权权重 ──────────
    //   missions 为该机型可执行的任务；default 为半自动模式下的默认任务
    //   weight 为制空权计分权重（重型隐身战斗机最高，轰炸机几乎不贡献）
    AIR_KIND: {
      heavy:  { label: '重型隐身战斗机', roles: ['制空权', '精确对地打击'], weight: 3.0, missions: ['airsuperiority', 'strike', 'recon'], defaultMission: 'airsuperiority' },
      multi:  { label: '隐身中型多用途战机', roles: ['多用途对空/对地'], weight: 2.0, missions: ['strike', 'airsuperiority', 'recon'], defaultMission: 'strike' },
      bomber: { label: '隐身战略轰炸机', roles: ['战役/战略轰炸'], weight: 0.5, missions: ['precision', 'carpet'], defaultMission: 'precision' },
      ew:     { label: '电子战飞机', roles: ['电子压制'], weight: 0.5, missions: ['ew'], defaultMission: 'ew' },
      awacs:  { label: '空中预警机', roles: ['侦察指挥', '护航伴随'], weight: 1.0, missions: ['sead', 'recon'], defaultMission: 'auto' }
    },
    // 任务说明（界面与战报共用）
    AIR_MISSION: {
      airsuperiority: { name: '制空巡逻', desc: '夺取目标空域制空权，与敌方编队空战，不对地打击' },
      strike:         { name: '精确对地打击', desc: '对目标区实施精确对地打击（作用半径 2 hex）' },
      precision:      { name: '精确轰炸', desc: '战略轰炸机对单一目标精确投弹（作用半径 1 hex，命中与伤害提高）' },
      carpet:         { name: '地毯式轰炸', desc: '战略轰炸机对目标区大面积覆盖轰炸（作用半径 5 hex，命中与伤害降低，士气打击加倍）' },
      recon:          { name: '空中侦察', desc: '提升目标区敌方单位情报等级' },
      ew:             { name: '电子压制', desc: '瘫痪目标区敌方防空并展开电子战覆盖' },
      sead:           { name: '护航反制', desc: '压制/摧毁目标区敌方防空，并与敌方编队交战' },
      auto:           { name: '自动值守', desc: '预警机自动侦察、指挥与护航伴随，无需下达指令' }
    },
    // 中美具名五机型（v1.32）：其余阵营沿用通用编队
    AIR_AIRFRAME: {
      CN: {
        protos: ['U52', 'U53', 'U47', 'U50', 'U51'],
        names: {
          U52: '歼-20 重型隐身战斗机',
          U53: '歼-35 隐身中型多用途战机',
          U47: '轰-20 隐身战略轰炸机',
          U50: '歼-16D 电子战飞机',
          U51: '空警-3000 预警机'
        }
      },
      US: {
        protos: ['U52', 'U53', 'U47', 'U50', 'U51'],
        names: {
          U52: 'F-22 重型隐身战斗机',
          U53: 'F-35 隐身中型多用途战机',
          U47: 'B-2 隐身战略轰炸机',
          U50: 'EA-18G 电子战飞机',
          U51: 'E-7 预警机'
        }
      }
    },
    // 制空权（v1.32）：一方空中战力 ≥ 对方 1.5 倍即掌握制空权
    AIR_SUPERIORITY_RATIO: 1.5,
    AIR_SUPERIORITY_LOSS: 0.25,       // 无制空权一方出击时额外损失架次比例
    AIR_SUPERIORITY_EXPOSURE_INTEL: 2, // 丧失制空权一方地面单位被对方掌握到的最低情报等级
    AIR_PRECISION_HIT_BONUS: 0.15,     // 精确轰炸命中加成
    AIR_PRECISION_DMG_MULT: 1.2,       // 精确轰炸伤害倍率
    AIR_CARPET_HIT_MULT: 0.75,         // 地毯式轰炸命中倍率
    AIR_CARPET_DMG_MULT: 0.85,         // 地毯式轰炸伤害倍率
    AIR_CARPET_MORALE_MULT: 2,         // 地毯式轰炸士气打击倍率
    AIR_ESCORT_EXTRA_LOSS: 1,          // 预警机护航机拦截敌方编队时造成的额外架次损失
    // ── 按阵营改称 / 改配（《04》§6.2c，v1.31 新增）────────────────
    //   同一原型在不同阵营可不同名称与参数（原型 ID 与出生位不变 → 平衡可比）
    //   FACTION_UNIT_MOD 的参数覆盖到原型的**副本**，不影响其它阵营
    FACTION_UNIT_NAME: {
      CN: { U31: '察打一体无人机大队' },
      US: { U05: '空降装甲连', U06: '装甲营' },
      RF: { U05: '装甲营', U45: '强化自走炮连' },
      UK: { U05: '挑战者2 主战坦克排', U38: '皇家机步营', U26: '风暴阴影巡航导弹连', U29: '天空之剑远程防空连', U04: '突击队空中突击排', U36: '阿帕奇直升机大队', U48: '电子对抗营', U54: '特别空勤侦察组' },
      FR: { U05: '勒克莱尔主战坦克排', U38: '外籍军团机步营', U41: '凯撒卡车炮连', U26: '风暴阴影巡航导弹连', U29: '紫菀远程防空连', U49: '电子对抗连', U54: '特种侦察引导组' },
      DE: { U06: '豹2 主战坦克连', U38: '美洲狮机步营', U45: 'PzH2000 自行火炮连', U24: 'MARS II 火箭炮营', U28: '中程防空导弹连', U48: '电子对抗营', U31: '苍鹭察打无人机队', U54: '特种侦察组' },
      JP: { U05: '装甲连' },
      IN: { U05: '装甲营', U38: '机步营' },
      IR: { U05: '装甲营' },
      PK: { U05: '哈立德主战坦克营', U38: '机步营', U24: '远程火箭炮营', U25: '沙欣弹道导弹连', U41: 'SH-15 卡车炮连', U28: '中程防空导弹连' },
      KR: { U06: 'K2 主战坦克连', U05: 'K1 主战坦克排', U38: 'K21 机步营', U45: 'K9 自行火炮连', U24: '天舞火箭炮营', U28: '天弓中程防空连', U48: '电子对抗营' },
      KP: { U01: '预备步兵营', U08: '自行火炮连', U55: '重型火箭炮连', U24: '火箭炮群', U25: '弹道导弹连', U54: '侦察总局特战组', U28: '中程防空导弹连' },
      SA: { U06: 'M1A2S 主战坦克连', U38: '国民卫队机步营', U45: 'M109 自行火炮连', U24: '火箭炮营', U29: '远程防空反导连', U28: '中程防空导弹连', U31: '翼龙察打无人机队' }
    },
    FACTION_UNIT_MOD: {
      US: { U05: { atk: 135, def: 100, airdrop: true } },      // 空降装甲连：机动同空降机步排、战斗力强悍、可空降
      RF: { U24: { atk: 128 } },                               // 火箭炮营密度高但火控与自动化一般（−15%）
      IN: { U24: { atk: 138 }, U31: { atk: 118 } },            // 多源后勤与弹药保障承压（U24 −8% / U31 −9%）
      IR: { U03: { mob: 11, vis: 7 }, U24: { atk: 172, def: 57 }, U25: { atk: 298, def: 46 }, U31: { atk: 149 }, U28: { def: 66 } }, // 导弹与无人机规模、分散隐蔽（≤±15%）
      JP: { U03: { mob: 11, vis: 7 }, U26: { atk: 215, def: 50 } }, // 岸基导弹火控与防护（≤+11%）
      UK: { U04: { atk: 105, def: 44 }, U38: { def: 66 } },    // 突击队与职业化步兵：精锐加成
      FR: { U05: { atk: 126 }, U41: { atk: 78 } },             // 勒克莱尔火力 / 凯撒快打
      DE: { U06: { atk: 168, def: 138 }, U05: { atk: 128, def: 108 } }, // 豹2 重甲重炮（≤+15%）
      PK: { U05: { atk: 126 }, U41: { atk: 75 } },             // 中械装甲与卡车炮
      KR: { U06: { atk: 158, def: 126 }, U45: { atk: 142 } },  // K2 火力防护 / K9 火力
      KP: { U01: { atk: 68, def: 33 }, U55: { atk: 180 }, U07: { atk: 106, def: 60 }, U28: { atk: 120, def: 66 } }, // 预备队、炮兵火力与防空（≤+15%）
      SA: { U06: { atk: 168, def: 132 }, U29: { atk: 168 } }   // 昂贵精锐装备（≤+15%）
    },
    // ── 预警机档位（《04》§16.18，v1.29 新增；v1.34 中美扩程 + 轮换）──
    //   detect    探测半径（hex）
    //   area      活动范围：global 全域（可在对方防空火力外巡逻）/ ownControl 仅己方控制区
    //   endurance 单班制空（滞空）回合数
    //   jam       抗干扰：覆盖区内单位受电子压制的影响折减比例
    //   escort    护航机型：stealth 隐身护航机 / normal 普通护航机
    //   sead      反制防空导弹：full 完全压制 / partial 部分压制
    //   crews     机组数（v1.34）：>1 时当班机组滞空耗尽后由休整完毕的备份机组无缝接替（全天候全时段滞空）
    //   shiftRest 机组换班后的休整回合数（备用机组休整完毕才可接替；少于 endurance 即无空窗）
    AEW: {
      CN: { name: '大型预警机（先进）', detect: 32, area: 'global', endurance: 6, jam: 0.45, escort: 'stealth', sead: 'full', escortAtk: 90, crews: 2, shiftRest: 2 },
      US: { name: '大型预警机（先进）', detect: 32, area: 'global', endurance: 6, jam: 0.45, escort: 'stealth', sead: 'full', escortAtk: 90, crews: 2, shiftRest: 2 },
      RF: { name: '大型预警机（标准）', detect: 12, area: 'ownControl', endurance: 3, jam: 0.20, escort: 'normal', sead: 'partial', escortAtk: 60 },
      UK: { name: '中型预警机（较先进）', detect: 10, area: 'ownControl', endurance: 2, jam: 0.20, escort: 'normal', sead: 'partial', escortAtk: 60 },
      FR: { name: '中型预警机（较先进）', detect: 10, area: 'ownControl', endurance: 2, jam: 0.20, escort: 'normal', sead: 'partial', escortAtk: 60 },
      DE: { name: '中型预警机（较先进）', detect: 10, area: 'ownControl', endurance: 2, jam: 0.20, escort: 'normal', sead: 'partial', escortAtk: 60 },
      JP: { name: '中型预警机（较先进）', detect: 10, area: 'ownControl', endurance: 2, jam: 0.20, escort: 'normal', sead: 'partial', escortAtk: 60 },
      IN: { name: '大型预警机（标准）', detect: 12, area: 'ownControl', endurance: 3, jam: 0.20, escort: 'normal', sead: 'partial', escortAtk: 60 },
      IR: null,
      PK: { name: '中型预警机（标准）', detect: 8, area: 'ownControl', endurance: 2, jam: 0.15, escort: 'normal', sead: 'partial', escortAtk: 60 },
      KR: { name: '中型预警机（较先进）', detect: 10, area: 'ownControl', endurance: 2, jam: 0.20, escort: 'normal', sead: 'partial', escortAtk: 60 },
      KP: null,
      SA: { name: '大型预警机（标准）', detect: 12, area: 'ownControl', endurance: 3, jam: 0.20, escort: 'normal', sead: 'partial', escortAtk: 60 }
    },
    // ── 电子战模式（《04》§16.17，v1.27 新增）──────────────────────
    // 阵营电子战强度：压制强度（power）与电子战覆盖半径（radius）
    //   战役级 100 / 较强 70 / 一定 45 / 无 0
    // 反制规则：影响比例 ratio = (敌方压制 − 己方反制) ÷ 敌方压制
    //   ratio ≤ 0 → 对等或超过，不受影响；ratio 越高影响越强
    EW_FORCE: {
      CN: { power: 100, radius: 10, tier: '战役级' },
      US: { power: 100, radius: 10, tier: '战役级' },
      RF: { power: 70, radius: 8, tier: '较强' },
      UK: { power: 70, radius: 8, tier: '较强' },
      FR: { power: 45, radius: 6, tier: '一定' },
      DE: { power: 45, radius: 6, tier: '一定' },
      JP: { power: 45, radius: 6, tier: '一定' },
      IN: { power: 45, radius: 6, tier: '一定' },
      IR: { power: 0, radius: 0, tier: '无' },
      PK: { power: 0, radius: 0, tier: '无' },
      KR: { power: 45, radius: 6, tier: '一定' },
      KP: { power: 0, radius: 0, tier: '无' },
      SA: { power: 0, radius: 0, tier: '无' }
    },
    EW_TIER_HEAVY: 0.60,       // 重度压制阈值：完全失去指挥链 + 丧失行动/侦察/作战
    EW_TIER_MODERATE: 0.30,    // 中度压制阈值：失去指挥链 + 命中/视野折减
    EW_HIT_PENALTY: 0.20,      // 命中惩罚系数（按 ratio 线性折减）
    EW_CMD_PENALTY: 0.05,      // 指挥所中度受压制时的通信劣化（全方命中折减）
    EW_PLANE_RADIUS_BONUS: 4,   // 电子战飞机（空中基地编队）比地面电子战单位多覆盖的半径
    // ── 空军能力分档（v1.9 新增，《04》§16.11）────────────────────
    // 五项能力决定一个阵营空军的作战方式：
    //   stealth    天然隐身：被拦截时的等效拦截弹量大幅折减
    //   global     全域航程：可飞到战场任意角落
    //   standOff   防区外作战：可在敌方防空圈**外**实施空战/侦察/精确轰炸（不受拦截）
    //   ewSuppress 电子压制：可瘫痪敌方防空若干回合
    //   zone       作战圈层：global 全域 / ownAD 己方防空圈内 / ownRecon 己方侦察圈内
    AIR_FORCE: {
      CN: { stealth: true, global: true, standOff: true, ewSuppress: true, zone: 'global', sorties: 2, waves: 3, fuelFactor: 1 / 3, strategic: true, formations: 5, fuelCap: 200, ewPlane: true, awacs: true, label: '隐身 · 全域 · 防区外空战/侦察/精确轰炸/电子压制 · 战略隐身轰炸机 · 电子战飞机 · 先进大型预警机 · 油耗 1/3 · 油储 ×2' },
      US: { stealth: true, global: true, standOff: true, ewSuppress: true, zone: 'global', sorties: 2, waves: 3, fuelFactor: 1 / 3, strategic: true, formations: 5, fuelCap: 200, ewPlane: true, awacs: true, label: '隐身 · 全域 · 防区外空战/侦察/精确轰炸/电子压制 · 战略隐身轰炸机 · 电子战飞机 · 先进大型预警机 · 油耗 1/3 · 油储 ×2' },
      RF: { stealth: false, global: true, standOff: false, ewSuppress: false, zone: 'global', sorties: 2, waves: 2, fuelFactor: 1, awacs: true, formations: 3, label: '全域航程与作战，无隐身、无防区外 · 已侦查区域可作战、未知区域可侦察 · 预警机（标准型）' },
      UK: { stealth: false, global: false, standOff: false, ewSuppress: false, zone: 'ownAD', sorties: 2, waves: 2, fuelFactor: 1, awacs: true, formations: 3, label: '己方防空圈内空战/侦察/精确轰炸 · 已侦查区域可作战、未知区域可侦察 · 预警机（较先进）' },
      FR: { stealth: false, global: false, standOff: false, ewSuppress: false, zone: 'ownAD', sorties: 2, waves: 2, fuelFactor: 1, awacs: true, formations: 3, label: '己方防空圈内空战/侦察/精确轰炸 · 已侦查区域可作战、未知区域可侦察 · 预警机（较先进）' },
      DE: { stealth: false, global: false, standOff: false, ewSuppress: false, zone: 'ownAD', sorties: 2, waves: 2, fuelFactor: 1, awacs: true, formations: 3, label: '己方防空圈内空战/侦察/精确轰炸 · 已侦查区域可作战、未知区域可侦察 · 预警机（较先进）' },
      JP: { stealth: false, global: false, standOff: false, ewSuppress: false, zone: 'ownAD', sorties: 2, waves: 2, fuelFactor: 1, awacs: true, formations: 3, label: '己方防空圈内空战/侦察/精确轰炸 · 已侦查区域可作战、未知区域可侦察 · 预警机（中型）' },
      IN: { stealth: false, global: false, standOff: false, ewSuppress: false, zone: 'ownRecon', sorties: 1, waves: 2, fuelFactor: 1, awacs: true, formations: 3, label: '己方侦察圈内小范围轰炸 · 已侦查区域可作战、未知区域可侦察 · 预警机（标准型）' },
      IR: { stealth: false, global: false, standOff: false, ewSuppress: false, zone: 'ownRecon', sorties: 1, waves: 2, fuelFactor: 1, label: '己方侦察圈内小范围轰炸 · 已侦查区域可作战、未知区域可侦察（无预警机）' },
      PK: { stealth: false, global: false, standOff: false, ewSuppress: false, zone: 'ownRecon', sorties: 1, waves: 2, fuelFactor: 1, awacs: true, formations: 3, label: '己方侦察圈内小范围轰炸 · 已侦查区域可作战、未知区域可侦察 · 预警机（标准型）' },
      KR: { stealth: false, global: false, standOff: false, ewSuppress: false, zone: 'ownAD', sorties: 2, waves: 2, fuelFactor: 1, awacs: true, formations: 3, label: '己方防空圈内空战/侦察/精确轰炸 · 已侦查区域可作战、未知区域可侦察 · 预警机（较先进）' },
      KP: { stealth: false, global: false, standOff: false, ewSuppress: false, zone: 'ownRecon', sorties: 1, waves: 2, fuelFactor: 1, formations: 2, label: '己方侦察圈内小范围轰炸 · 已侦查区域可作战、未知区域可侦察（无预警机，可用编队少）' },
      SA: { stealth: false, global: false, standOff: false, ewSuppress: false, zone: 'ownAD', sorties: 2, waves: 2, fuelFactor: 1, awacs: true, formations: 3, label: '己方防空圈内空战/侦察/精确轰炸 · 已侦查区域可作战、未知区域可侦察 · 预警机（标准型）' }
    },
    // 中美空军的油耗系数（1/3）与波次上限：远距打击不再被油料卡死
    AIR_STEALTH_INTERCEPT: 0.4,   // 隐身编队被拦截时的等效拦截弹量系数
    AIR_EW_SUPPRESS_ROUNDS: 3,     // 电子压制持续回合
    AIR_RECON_INTEL: 2,            // 空中侦察提供的情报等级提升
    AIR_RECON_RADIUS: 2,            // 空中侦察的情报覆盖半径（hex）
    AIR_AIRCOMBAT_RATIO: 0.5,       // 空战中双方编队交换的架次比例
    AIR_AIRCOMBAT_RANGE: 10,         // 敌方机场周边多少 hex 内会触发空战
    AIR_BASE_LOSS_DELAY: 2,           // 基地被毁后编队延迟几回合才消失（S14）
    AIR_ZONE_RADIUS: {
      global: 99,      // 全域（实际不设限）
      ownAD: 0,        // 由本方防空单位覆盖派生
      ownRecon: 0      // 由本方侦察/无人机视野派生
    },
    // v1.43：各阵营空军作战半径（hex，按现实航空兵作战半径 / 加油保障能力校准；中美维持全域不变）
    //   英法具备加油机与远程投送能力；德日韩为现代化区域空军；印伊巴朝受装备与保障限制依次递减。
    AIR_OPERATING_RADIUS: {
      UK: 60, FR: 50, DE: 36, JP: 40, KR: 34, IN: 34, IR: 30, PK: 26, KP: 20, SA: 50
    },
    // v1.41：除中美外，各阵营空军按「已侦查 / 未知区域」行动
    //   作战任务（制空巡逻 / 对地打击 / 轰炸 / 电子压制 / 护航反制）可在**己方已侦查区域**实施，不再受作战圈层半径限制；
    //   空中侦察可进入**未知区域**（同样不受圈层限制），并把目标区标记为已侦查 → 侦察打开作战纵深。
    AIR_SCOUTED_OPS: {
      factions: ['RF', 'UK', 'FR', 'DE', 'JP', 'IN', 'IR', 'PK', 'KR', 'KP', 'SA']   // 中美维持原口径
    },
    SPACE: {
      revisitTurns: { LEO: 3, MEO: 5, GEO: 8 },
      coverageRadius: 10,
      intelGain: 1,
      cmdTurnReduction: 1,       // 指挥链加速：脱链士气惩罚减半
      commImmunity: true,        // 通信卫星覆盖区免疫电子战（通信类）影响
      mdaWarningRounds: 1,
      interceptCharges: 1,       // 天基拦截余量，每次过顶 +1
      interceptH: 0.55,          // 曲射口径（H0 0.55 + Δarc −0.10 + Δintel 0.10）
      jamDurationTurns: 2,
      asatCharges: 1,            // 每方反卫星次数
      asatNodeUid: 'U25',        // 反卫星由该 C 类节点执行
      programIntelForDetection: 1, // 探测到敌方天基计划所需的 spaceProgramIntel 等级
      // 全域天基体系（v1.34）：卫星数量多、体系完整的大国，能力卡全域覆盖且抗电子干扰
      globalPowers: ['CN', 'US'],  // 享全域覆盖 + 强抗干扰的阵营（按阵营 ID）
      jamResist: 0.5               // 强抗干扰：反卫星/干扰瘫痪时长折减比例（2 回合 → 至少 1 回合）
    }
  };

  /* =========================================================================
   * 1. 工具：确定性随机
   * ====================================================================== */
  function makeRng(seed) {
    let s = (seed >>> 0) || 1;
    const r = {
      seed: s,
      next() { s |= 0; s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; },
      reset(newSeed) { s = (newSeed >>> 0) || 1; r.seed = s; }
    };
    return r;
  }
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const round2 = (v) => Math.round(v * 100) / 100;

  /* =========================================================================
   * 2. 六角格数学（轴向坐标 pointy-top）
   * ====================================================================== */
  const DIRS = [[1, 0], [1, -1], [0, -1], [-1, 0], [-1, 1], [0, 1]];
  const hkey = (q, r) => q + ',' + r;
  function hdist(a, b) {
    const dq = a.q - b.q, dr = a.r - b.r;
    return (Math.abs(dq) + Math.abs(dq + dr) + Math.abs(dr)) / 2;
  }
  function hneighbors(h) {
    return DIRS.map(d => ({ q: h.q + d[0], r: h.r + d[1] }));
  }
  function hline(a, b) {
    const N = hdist(a, b);
    if (N === 0) return [{ q: a.q, r: a.r }];
    // 线性插值 + 立方体取整
    const x = a.q, z = a.r, y = -x - z;
    const x2 = b.q, z2 = b.r, y2 = -x2 - z2;
    const out = [];
    for (let i = 0; i <= N; i++) {
      const t = i / N;
      let rx = x + (x2 - x) * t, ry = y + (y2 - y) * t, rz = z + (z2 - z) * t;
      let rxr = Math.round(rx), ryr = Math.round(ry), rzr = Math.round(rz);
      const dx = Math.abs(rxr - rx), dy = Math.abs(ryr - ry), dz = Math.abs(rzr - rz);
      if (dx > dy && dx > dz) rxr = -ryr - rzr;
      else if (dy > dz) ryr = -rxr - rzr;
      else rzr = -rxr - ryr;
      out.push({ q: rxr, r: rzr });
    }
    return out;
  }
  function hrings(a, radius) {
    // 半径必须是整数：非整数会生成小数坐标，hex key 全部失配（威胁图/覆盖圈会整体失效）
    const R = Math.max(0, Math.ceil(radius));
    const out = [];
    for (let dq = -R; dq <= R; dq++) {
      const lo = Math.max(-R, -dq - R), hi = Math.min(R, -dq + R);
      for (let dr = lo; dr <= hi; dr++) out.push({ q: a.q + dq, r: a.r + dr });
    }
    return out;
  }
  function hexToPixel(h, size) {
    return { x: size * Math.sqrt(3) * (h.q + h.r / 2), y: size * 1.5 * h.r };
  }
  function pixelToHex(x, y, size) {
    const qf = (Math.sqrt(3) / 3 * x - y / 3) / size;
    const rf = (2 / 3 * y) / size;
    return cubeRound(qf, -qf - rf, rf);
  }
  function cubeRound(x, y, z) {
    let rx = Math.round(x), ry = Math.round(y), rz = Math.round(z);
    const dx = Math.abs(rx - x), dy = Math.abs(ry - y), dz = Math.abs(rz - z);
    if (dx > dy && dx > dz) rx = -ry - rz; else if (dy > dz) ry = -rx - rz; else rz = -rx - ry;
    return { q: rx, r: rz };
  }

  /* =========================================================================
   * 3. 地图
   * ====================================================================== */
  // 场景模板（《04》§11 M1~M5；v1.6 扩展为 S1~S7；v1.38 增 S8/S9；v1.39 扩充至 S1~S18，每个命题 ≥4 张）
  // layout 决定建图骨架（九种布局）：corridor 纵贯河谷 / urban 铁路枢纽 / mountain 山隘 / city 街区巷战
  //   coastal 滨海走廊 / highland 高原开阔 / delta 三角洲水网 / bridges 双桥要点 / ring 环城攻坚
  //   corridor 纵贯河谷（渡口受限） / urban 铁路枢纽（路网切割）/ mountain 山隘（隘口受限）
  //   city     街区巷战（短射程口袋）  / coastal 滨海走廊（海岸线约束）/
  //   highland 高原开阔（机动受限）   / delta   三角洲水网（桥即绞肉机）
  const SCENARIOS = {
    S1: {
      id: 'S1', name: '河谷走廊', brief: '一条纵贯南北的河谷走廊连接两侧高地，中部有两处渡口与一座铁路枢纽。谁先控制枢纽并切断对方补给，谁就掌握主动。',
      layout: 'corridor', width: 36, height: 22, maxTurns: 22, vpCount: 4,
      terrainWeights: { T01: 30, T02: 8, T03: 18, T04: 14, T05: 8, T06: 5, T07: 6, T08: 11 },
      objective: 'T1', themes: ['crossing', 'supply']
    },
    S2: {
      id: 'S2', name: '铁路枢纽', brief: '工业区的中央车站是双方后勤的心脏。枢纽四周是开阔地与残破街区，正面推进代价极高。',
      layout: 'urban', width: 40, height: 24, maxTurns: 24, vpCount: 6,
      terrainWeights: { T01: 14, T02: 24, T03: 6, T04: 8, T05: 34, T06: 6, T07: 2, T08: 6 },
      objective: 'T1', themes: ['urban', 'siege']
    },
    S3: {
      id: 'S3', name: '山隘走廊', brief: '两侧山体夹出一条南北隘道，只有三条路能过车。山脊上的观察哨让任何机动都暴露在对方视野里。',
      layout: 'mountain', width: 36, height: 22, maxTurns: 22, vpCount: 4,
      terrainWeights: { T01: 18, T02: 4, T03: 26, T04: 16, T05: 5, T06: 7, T07: 3, T08: 21 },
      objective: 'T1', themes: ['pass']
    },
    S4: {
      id: 'S4', name: '城区巷战', brief: '老城区的街巷把战场切成无数短射程口袋。步战优势在这里被放大，但补给线一旦被切断，谁也撑不过三个回合。',
      layout: 'city', width: 36, height: 22, maxTurns: 20, vpCount: 5,
      terrainWeights: { T01: 10, T02: 20, T03: 4, T04: 4, T05: 46, T06: 8, T07: 2, T08: 6 },
      objective: 'T1', themes: ['urban', 'supply']
    },
    S5: {
      id: 'S5', name: '滨海走廊', brief: '沿海公路串起滩头、机场与后方工业园。北面是海，任何侧翼机动都会把自己送进滩涂；内陆丘陵能俯瞰整条公路。',
      layout: 'coastal', width: 42, height: 26, maxTurns: 26, vpCount: 5,
      terrainWeights: { T01: 26, T02: 10, T03: 18, T04: 12, T05: 8, T06: 5, T07: 4, T08: 10, T09: 4, T10: 3 },
      objective: 'T1', themes: ['coast']
    },
    S6: {
      id: 'S6', name: '高原争夺', brief: '起伏的高原几乎没有天然屏障，双方都能看到彼此。机动距离被地形吃掉，谁先把部队铺开谁就先挨打。',
      layout: 'highland', width: 40, height: 24, maxTurns: 24, vpCount: 5,
      terrainWeights: { T01: 18, T02: 4, T03: 30, T04: 16, T05: 4, T06: 6, T07: 2, T08: 20 },
      objective: 'T1', themes: ['open']
    },
    S7: {
      id: 'S7', name: '三角洲水网', brief: '河汊把战区切成一片片岛。没有桥的地方过不去，有桥的地方就是绞肉机——控制桥梁比控制地面更重要。',
      layout: 'delta', width: 42, height: 26, maxTurns: 28, vpCount: 6,
      terrainWeights: { T01: 24, T02: 8, T03: 12, T04: 24, T05: 8, T06: 5, T07: 14, T08: 5 },
      objective: 'T1', themes: ['crossing', 'supply']
    },
    S8: {
      id: 'S8', name: '双桥要点', brief: '一条贯穿南北的宽河把战区切成东西两块，只有两座桥能过。桥头就是战场——夺桥、守桥、还是绕过去抢要点，全看你怎么下决心。',
      layout: 'bridges', width: 40, height: 24, maxTurns: 24, vpCount: 5,
      terrainWeights: { T01: 26, T02: 8, T03: 20, T04: 16, T05: 8, T06: 4, T07: 12, T08: 6, T10: 4 },
      objective: 'TIMED', needVPs: 3, objectiveText: '限时夺点：24 回合内占领 3 个据点', themes: ['crossing', 'timed']
    },
    S9: {
      id: 'S9', name: '环城攻坚', brief: '中央要塞被一圈开阔地包住，四个城区入口各成一路。开阔地利于机动，城区利于固守——是围点打援，还是四面强攻？',
      layout: 'ring', width: 38, height: 24, maxTurns: 26, vpCount: 5,
      terrainWeights: { T01: 22, T02: 8, T03: 14, T04: 18, T05: 22, T06: 8, T08: 8 },
      objective: 'KILL', objectiveText: '歼灭任务：消灭敌方全部战斗单位', themes: ['urban', 'siege', 'kill']
    },
    S10: {
      id: 'S10', name: '雪线隘口', brief: '终年积雪的隘口两侧都是陡坡，只有三条盘山道路能通过。隘口中央筑有永备工事，正面强攻代价高昂；谁能先拿下两侧高地，谁就能压制整个隘口。',
      layout: 'mountain', width: 36, height: 22, maxTurns: 24, vpCount: 4,
      terrainWeights: { T01: 12, T02: 6, T03: 22, T04: 12, T05: 4, T06: 12, T07: 3, T08: 29 },
      objective: 'T1', themes: ['pass', 'siege']
    },
    S11: {
      id: 'S11', name: '峡谷急袭', brief: '狭长峡谷把两支部队逼进同一条通道。没有绕行的余地，也没有体面的撤退——只有把对方彻底打光，峡谷才会安静下来。',
      layout: 'mountain', width: 38, height: 22, maxTurns: 22, vpCount: 4,
      terrainWeights: { T01: 16, T02: 5, T03: 20, T04: 20, T05: 5, T06: 6, T07: 4, T08: 24 },
      objective: 'KILL', objectiveText: '歼灭任务：消灭敌方全部战斗单位', themes: ['pass', 'kill']
    },
    S12: {
      id: 'S12', name: '高原奔袭', brief: '高原上没有遮蔽，机动距离被起伏地形拉长。限时拿下 3 个据点——比的是谁先把部队展开到位，而不是谁的炮更密。',
      layout: 'highland', width: 40, height: 24, maxTurns: 20, vpCount: 5,
      terrainWeights: { T01: 20, T02: 5, T03: 30, T04: 12, T05: 3, T06: 5, T07: 2, T08: 23 },
      objective: 'TIMED', needVPs: 3, objectiveText: '限时夺点：20 回合内占领 3 个据点', themes: ['open', 'timed']
    },
    S13: {
      id: 'S13', name: '丘陵合围', brief: '连绵起伏的丘陵让双方都能看见彼此，也让任何一侧都无法隐藏兵力。开阔地适合装甲展开，但只有把对手合围歼灭才算结束。',
      layout: 'highland', width: 40, height: 24, maxTurns: 24, vpCount: 5,
      terrainWeights: { T01: 26, T02: 6, T03: 26, T04: 14, T05: 5, T06: 5, T07: 2, T08: 16 },
      objective: 'KILL', objectiveText: '歼灭任务：消灭敌方全部战斗单位', themes: ['open', 'kill']
    },
    S14: {
      id: 'S14', name: '滩头决战', brief: '一侧是海，一侧是低丘，滩头是唯一的通道。背水一战的登陆方没有退路，防守方也退无可退——这一仗只能打到一方彻底失去战斗力。',
      layout: 'coastal', width: 42, height: 26, maxTurns: 26, vpCount: 5,
      terrainWeights: { T01: 24, T02: 10, T03: 16, T04: 12, T05: 6, T06: 8, T07: 4, T08: 10, T09: 7, T10: 3 },
      objective: 'KILL', objectiveText: '歼灭任务：消灭敌方全部战斗单位', themes: ['coast', 'kill']
    },
    S15: {
      id: 'S15', name: '群岛登陆', brief: '海岸线被河汊与浅滩切碎，渡口和登陆点就是补给线的咽喉。谁控制了渡口，谁就掐住了对方的后勤——这是一场围绕补给线展开的登陆战。',
      layout: 'coastal', width: 44, height: 26, maxTurns: 28, vpCount: 6,
      terrainWeights: { T01: 20, T02: 8, T03: 14, T04: 14, T05: 8, T06: 6, T07: 12, T08: 8, T09: 7, T10: 3 },
      objective: 'T1', themes: ['coast', 'crossing', 'supply']
    },
    S16: {
      id: 'S16', name: '港城闪击', brief: '港口城市把街区、码头与仓库挤在一起，每一栋楼都是防御支点。限时拿下 3 个据点——巷战打的是速度，也是耐心。',
      layout: 'city', width: 38, height: 24, maxTurns: 22, vpCount: 5,
      terrainWeights: { T01: 8, T02: 22, T03: 4, T04: 4, T05: 42, T06: 12, T07: 2, T08: 6 },
      objective: 'TIMED', needVPs: 3, objectiveText: '限时夺点：22 回合内占领 3 个据点', themes: ['urban', 'timed', 'siege']
    },
    S17: {
      id: 'S17', name: '跨海大桥', brief: '海峡上只有两座跨海大桥，桥的另一端就是滨海城区。限时夺点，绕不过去也拖不起——要么抢下桥头，要么被堵在大桥上。',
      layout: 'bridges', width: 42, height: 24, maxTurns: 24, vpCount: 5,
      terrainWeights: { T01: 22, T02: 10, T03: 16, T04: 12, T05: 10, T06: 6, T07: 12, T08: 8, T10: 4 },
      objective: 'TIMED', needVPs: 3, objectiveText: '限时夺点：24 回合内占领 3 个据点', themes: ['coast', 'crossing', 'timed']
    },
    S18: {
      id: 'S18', name: '高原隘口', brief: '高原上的开阔台地被一道隘口切开：隘口内是险道，隘口外是毫无遮蔽的荒原。守方想守住隘口，攻方想绕到荒原上——视野与机动比火力更重要。',
      layout: 'mountain', width: 40, height: 24, maxTurns: 24, vpCount: 5,
      terrainWeights: { T01: 20, T02: 5, T03: 24, T04: 8, T05: 4, T06: 8, T07: 2, T08: 29 },
      objective: 'T1', themes: ['pass', 'open']
    }
  };

  /** 战术命题标签（《04》§11.1「战术命题」列）：简报按命题筛选战场与随机战场的依据 */
  const THEMES = {
    urban: '城区巷战', crossing: '渡口桥梁', pass: '山隘险道', open: '开阔机动',
    coast: '海岸侧翼', siege: '攻坚要点', supply: '补给线', timed: '限时夺点', kill: '歼灭任务'
  };
  /** 某命题下的战场 id 列表；themeId 为空或 'all' 时返回全部 */
  function scenariosByTheme(themeId) {
    const ids = Object.keys(SCENARIOS);
    if (!themeId || themeId === 'all') return ids;
    return ids.filter(id => (SCENARIOS[id].themes || []).indexOf(themeId) >= 0);
  }
  /** 随机战场：从当前命题筛选集里等概率抽一个战场 id；rand 为 [0,1) 的随机数（由调用方给出，便于测试复现） */
  function pickRandomScenario(themeId, rand) {
    const ids = scenariosByTheme(themeId);
    if (!ids.length) return null;
    const x = (typeof rand === 'number' && isFinite(rand)) ? rand : Math.random();
    return ids[Math.min(ids.length - 1, Math.max(0, Math.floor(x * ids.length)))];
  }

  function createMap(spec, rng) {
    const map = { w: spec.width, h: spec.height, cells: new Map(), vps: [], spec };
    const keys = Object.keys(spec.terrainWeights);
    const weights = keys.map(k => spec.terrainWeights[k]);
    const total = weights.reduce((a, b) => a + b, 0);
    function pickTerrain() {
      let t = rng.next() * total;
      for (let i = 0; i < keys.length; i++) { t -= weights[i]; if (t <= 0) return keys[i]; }
      return keys[0];
    }
    for (let r = 0; r < map.h; r++) {
      for (let q = 0; q < map.w; q++) {
        map.cells.set(hkey(q, r), { q, r, terrain: pickTerrain() });
      }
    }
    const setT = (q, r, id) => { const c = map.cells.get(hkey(q, r)); if (c) c.terrain = id; };
    function fillRect(q0, r0, w, h, id, p) {
      for (let r = r0; r < r0 + h; r++) for (let q = q0; q < q0 + w; q++) {
        if (q < 0 || r < 0 || q >= map.w || r >= map.h) continue;
        if (p !== undefined && rng.next() > p) continue;
        setT(q, r, id);
      }
    }
    function townAt(cq, cr, radius) {
      for (let r = cr - radius; r <= cr + radius; r++) {
        for (let q = cq - radius; q <= cq + radius; q++) {
          const c = map.cells.get(hkey(q, r));
          if (!c) continue;
          if (c.terrain === 'T07' || c.terrain === 'TBR') continue;
          c.terrain = 'T05';
        }
      }
    }
    function fortAt(cq, cr) {
      const c = map.cells.get(hkey(cq, cr));
      if (c && c.terrain !== 'T07' && c.terrain !== 'TBR') c.terrain = 'T06';
    }
    const vpSpots = [];
    const layout = spec.layout || 'corridor';

    if (layout === 'corridor') {
      // 纵贯南北的河谷：一条 2 格宽的河流把战场切成东西两半，仅两处渡口可过
      const cx = Math.floor(map.w * 0.5);
      const centers = [];
      for (let r = 0; r < map.h; r++) {
        const off = Math.round(Math.sin(r / map.h * Math.PI * 1.6) * 1.6);
        const c0 = cx + off;
        setT(c0, r, 'T07'); setT(c0 + 1, r, 'T07');
        centers.push(c0);
        for (let d = 3; d <= 5; d++) { setT(c0 - d, r, 'T03'); setT(c0 + 2 + d, r, 'T03'); }
      }
      const fordRows = [Math.floor(map.h * 0.30), Math.floor(map.h * 0.70)];
      fordRows.forEach(fr => { setT(centers[fr], fr, 'TBR'); setT(centers[fr] + 1, fr, 'TBR'); });
      townAt(cx - 7, Math.floor(map.h * 0.20), 2);
      townAt(cx + 9, Math.floor(map.h * 0.44), 2);
      townAt(cx - 8, Math.floor(map.h * 0.80), 2);
      fortAt(cx - 3, Math.floor(map.h * 0.50)); fortAt(cx + 4, Math.floor(map.h * 0.50));
      vpSpots.push({ q: centers[fordRows[0]], r: fordRows[0] });
      vpSpots.push({ q: centers[fordRows[1]], r: fordRows[1] });
      vpSpots.push({ q: cx - 7, r: Math.floor(map.h * 0.20) });
      vpSpots.push({ q: cx + 9, r: Math.floor(map.h * 0.44) });
    } else if (layout === 'bridges') {
      // 双桥要点（v1.19 新增骨架）：一条贯穿南北的宽河把战场切成东西两块，
      // 只有两座桥能过——桥头即要点，夺桥与守桥决定全局。
      const cx = Math.floor(map.w * 0.5);
      const centers = [];
      for (let r = 0; r < map.h; r++) {
        const off = Math.round(Math.sin(r / map.h * Math.PI * 1.1) * 1.2);
        const c0 = cx + off;
        setT(c0, r, 'T07'); setT(c0 + 1, r, 'T07'); setT(c0 + 2, r, 'T07');
        centers.push(c0);
        for (let d = 4; d <= 6; d++) { setT(c0 - d, r, 'T03'); setT(c0 + 3 + d, r, 'T03'); }
      }
      const bridgeRows = [Math.floor(map.h * 0.28), Math.floor(map.h * 0.72)];
      bridgeRows.forEach(br => {
        for (let k = 0; k < 3; k++) setT(centers[br] + k, br, 'TBR');
        fortAt(centers[br] - 1, br); fortAt(centers[br] + 3, br);
      });
      townAt(cx - 8, Math.floor(map.h * 0.16), 2);
      townAt(cx + 10, Math.floor(map.h * 0.40), 2);
      townAt(cx - 9, Math.floor(map.h * 0.84), 2);
      fillRect(Math.floor(map.w * 0.06), Math.floor(map.h * 0.50), 5, 4, 'T10');
      fillRect(Math.floor(map.w * 0.88), Math.floor(map.h * 0.30), 5, 4, 'T10');
      vpSpots.push({ q: centers[bridgeRows[0]] + 1, r: bridgeRows[0] });
      vpSpots.push({ q: centers[bridgeRows[1]] + 1, r: bridgeRows[1] });
      vpSpots.push({ q: cx - 8, r: Math.floor(map.h * 0.16) });
      vpSpots.push({ q: cx + 10, r: Math.floor(map.h * 0.40) });
      vpSpots.push({ q: Math.floor(map.w * 0.5), r: Math.floor(map.h * 0.5) });
    } else if (layout === 'ring') {
      // 环城攻坚（v1.19 新增骨架）：中央要塞被环形开阔地包住，四个城区入口各成一路
      const pcx = Math.floor(map.w * 0.5), pcy = Math.floor(map.h * 0.5);
      const ringR = Math.min(map.w, map.h) * 0.24;
      for (const c of map.cells.values()) {
        const d = Math.hypot((c.q - pcx) * 0.87, (c.r - pcy) * 1.0);
        if (d < ringR * 0.42) continue;               // 中心留空
        if (d < ringR) c.terrain = 'T01';            // 环形开阔地（机动战）
        else if (d < ringR * 1.5) c.terrain = rng.next() < 0.55 ? 'T05' : 'T04';  // 外圈街区
      }
      fillRect(pcx - 2, pcy - 2, 5, 5, 'T06');       // 中央要塞
      const gates = [[0, -1], [0, 1], [-1, 0], [1, 0]];
      gates.forEach(gd => {
        const gx = pcx + gd[0] * Math.round(ringR * 0.8), gy = pcy + gd[1] * Math.round(ringR * 0.8);
        fortAt(gx, gy);
        vpSpots.push({ q: gx, r: gy });
      });
      vpSpots.push({ q: pcx, r: pcy });
      townAt(Math.floor(map.w * 0.12), Math.floor(map.h * 0.12), 2);
      townAt(Math.floor(map.w * 0.86), Math.floor(map.h * 0.20), 2);
      townAt(Math.floor(map.w * 0.14), Math.floor(map.h * 0.84), 2);
      townAt(Math.floor(map.w * 0.84), Math.floor(map.h * 0.82), 2);
      fillRect(Math.floor(map.w * 0.44), Math.floor(map.h * 0.06), 5, 3, 'T10');
      fillRect(Math.floor(map.w * 0.52), Math.floor(map.h * 0.90), 5, 3, 'T10');
    } else if (layout === 'urban') {
      // 铁路枢纽：规则路网把城区切成街区，中央车站是唯一枢纽
      for (let q = 0; q < map.w; q++) if (q % 5 === 2) for (let r = 0; r < map.h; r++) setT(q, r, 'T02');
      for (let r = 0; r < map.h; r++) if (r % 5 === 2) for (let q = 0; q < map.w; q++) setT(q, r, 'T02');
      const railRow = Math.floor(map.h * 0.5);
      for (let q = 0; q < map.w; q++) setT(q, railRow, 'T02');
      const scx = Math.floor(map.w * 0.5);
      fillRect(scx - 3, railRow - 2, 7, 5, 'T05');
      fillRect(scx - 1, railRow - 1, 3, 3, 'T06');
      for (let i = 0; i < 5; i++) {
        townAt(4 + Math.floor(rng.next() * (map.w - 8)), 2 + Math.floor(rng.next() * (map.h - 4)), 2);
      }
      fortAt(scx - 6, railRow - 3); fortAt(scx + 6, railRow + 3);
      vpSpots.push({ q: scx, r: railRow });
      vpSpots.push({ q: scx - 6, r: railRow - 3 });
      vpSpots.push({ q: scx + 6, r: railRow + 3 });
      vpSpots.push({ q: Math.floor(map.w * 0.20), r: Math.floor(map.h * 0.22) });
      vpSpots.push({ q: Math.floor(map.w * 0.80), r: Math.floor(map.h * 0.78) });
      vpSpots.push({ q: Math.floor(map.w * 0.50), r: Math.floor(map.h * 0.14) });
    } else if (layout === 'mountain') {
      // 山隘：两侧山体夹出一条南北隘道，仅三条路可通
      const cx = Math.floor(map.w * 0.5);
      const centers = [];
      for (let r = 0; r < map.h; r++) {
        const off = Math.round(Math.sin(r / map.h * Math.PI * 1.2) * 1.2);
        centers.push(cx + off);
        for (let q = 0; q < map.w; q++) {
          const d = Math.abs(q - (cx + off));
          if (d >= 5 && d <= 8) setT(q, r, 'T08');
          else if (d > 8) setT(q, r, rng.next() < 0.45 ? 'T03' : 'T08');
        }
      }
      const passRows = [Math.floor(map.h * 0.18), Math.floor(map.h * 0.48), Math.floor(map.h * 0.80)];
      passRows.forEach(pr => {
        for (let q = 0; q < map.w; q++) if (Math.abs(q - centers[pr]) <= 4) setT(q, pr, 'T01');
      });
      for (let i = 0; i < 4; i++) {
        fillRect(3 + Math.floor(rng.next() * (map.w - 8)), 2 + Math.floor(rng.next() * (map.h - 6)), 5, 5, 'T04', 0.7);
      }
      fortAt(cx - 3, Math.floor(map.h * 0.48)); fortAt(cx + 3, Math.floor(map.h * 0.48));
      passRows.forEach(pr => vpSpots.push({ q: centers[pr], r: pr }));
      vpSpots.push({ q: cx - 9, r: Math.floor(map.h * 0.66) });
    } else if (layout === 'city') {
      // 城区巷战：4 格一格的窄街网络 + 高密度街区
      for (let q = 0; q < map.w; q++) if (q % 4 === 1) for (let r = 0; r < map.h; r++) setT(q, r, 'T02');
      for (let r = 0; r < map.h; r++) if (r % 4 === 1) for (let q = 0; q < map.w; q++) setT(q, r, 'T02');
      for (let i = 0; i < 10; i++) {
        townAt(3 + Math.floor(rng.next() * (map.w - 6)), 3 + Math.floor(rng.next() * (map.h - 6)), 2);
      }
      const pcx = Math.floor(map.w * 0.5), pcy = Math.floor(map.h * 0.5);
      fillRect(pcx - 3, pcy - 3, 7, 7, 'T05');
      fortAt(pcx, pcy);
      vpSpots.push({ q: pcx, r: pcy });
      vpSpots.push({ q: Math.floor(map.w * 0.25), r: Math.floor(map.h * 0.25) });
      vpSpots.push({ q: Math.floor(map.w * 0.75), r: Math.floor(map.h * 0.75) });
      vpSpots.push({ q: Math.floor(map.w * 0.18), r: Math.floor(map.h * 0.80) });
      vpSpots.push({ q: Math.floor(map.w * 0.82), r: Math.floor(map.h * 0.20) });
    } else if (layout === 'coastal') {
      // 滨海走廊：北面是海，海岸线把战场压成一条东西向的带
      const seaRows = 5;
      for (let r = 0; r < seaRows; r++) for (let q = 0; q < map.w; q++) setT(q, r, 'T11');
      for (let q = 0; q < map.w; q++) setT(q, seaRows, 'T12');
      const shore = seaRows + 1;
      for (let q = 0; q < map.w; q++) setT(q, shore, 'T02');   // 沿海公路
      const beachCols = [Math.floor(map.w * 0.22), Math.floor(map.w * 0.74)];
      beachCols.forEach(bc => {
        for (let q = bc - 1; q <= bc + 1; q++) for (let r = shore; r <= shore + 3; r++) setT(q, r, 'T12');
      });
      for (let q = 0; q < map.w; q++) for (let r = shore + 4; r < shore + 8; r++) if (rng.next() < 0.55) setT(q, r, 'T08');
      fillRect(Math.floor(map.w * 0.06), shore - 0, 5, 3, 'T10');
      fillRect(Math.floor(map.w * 0.86), shore - 0, 5, 3, 'T10');
      townAt(Math.floor(map.w * 0.44), Math.floor(map.h * 0.80), 2);
      fortAt(beachCols[0], shore + 2); fortAt(beachCols[1], shore + 2);
      vpSpots.push({ q: beachCols[0], r: shore + 2 });
      vpSpots.push({ q: beachCols[1], r: shore + 2 });
      vpSpots.push({ q: Math.floor(map.w * 0.5), r: shore });
      vpSpots.push({ q: Math.floor(map.w * 0.08), r: shore + 1 });
      vpSpots.push({ q: Math.floor(map.w * 0.44), r: Math.floor(map.h * 0.80) });
    } else if (layout === 'highland') {
      // 高原：无水，两条山脊把开阔地切成三段
      for (const c of map.cells.values()) if (c.terrain === 'T07' || c.terrain === 'TBR') c.terrain = 'T03';
      const ridgeCols = [Math.floor(map.w * 0.32), Math.floor(map.w * 0.68)];
      const ridgeCenters = [];
      ridgeCols.forEach(rc => {
        const centers = [];
        for (let r = 0; r < map.h; r++) {
          const off = Math.round(Math.sin(r / map.h * Math.PI * 1.4) * 2);
          centers.push(rc + off);
          for (let d = -1; d <= 1; d++) setT(rc + off + d, r, 'T08');
        }
        ridgeCenters.push(centers);
      });
      for (let i = 0; i < 5; i++) {
        fillRect(3 + Math.floor(rng.next() * (map.w - 8)), 2 + Math.floor(rng.next() * (map.h - 6)), 5, 5, 'T04', 0.65);
      }
      fortAt(ridgeCenters[0][Math.floor(map.h * 0.35)], Math.floor(map.h * 0.35));
      fortAt(ridgeCenters[1][Math.floor(map.h * 0.65)], Math.floor(map.h * 0.65));
      vpSpots.push({ q: ridgeCenters[0][Math.floor(map.h * 0.30)], r: Math.floor(map.h * 0.30) });
      vpSpots.push({ q: ridgeCenters[1][Math.floor(map.h * 0.62)], r: Math.floor(map.h * 0.62) });
      vpSpots.push({ q: Math.floor(map.w * 0.5), r: Math.floor(map.h * 0.45) });
      vpSpots.push({ q: Math.floor(map.w * 0.16), r: Math.floor(map.h * 0.78) });
      vpSpots.push({ q: Math.floor(map.w * 0.84), r: Math.floor(map.h * 0.22) });
    } else if (layout === 'delta') {
      // 三角洲：三条南北河汊，每条两座桥
      const chCols = [Math.floor(map.w * 0.28), Math.floor(map.w * 0.50), Math.floor(map.w * 0.72)];
      const chCenters = chCols.map((cc, ci) => {
        const centers = [];
        for (let r = 0; r < map.h; r++) {
          const off = Math.round(Math.sin(r / map.h * Math.PI * 2 + ci * 1.1) * 1.8);
          const c0 = cc + off;
          setT(c0, r, 'T07');
          if (ci === 1) setT(c0 + 1, r, 'T07');
          centers.push(c0);
        }
        return centers;
      });
      const brRows = [0.26, 0.62];
      chCenters.forEach((centers, ci) => {
        brRows.forEach(br => {
          const r = Math.floor(map.h * br);
          setT(centers[r], r, 'TBR');
          if (ci === 1) setT(centers[r] + 1, r, 'TBR');
        });
      });
      for (let i = 0; i < 6; i++) {
        fillRect(3 + Math.floor(rng.next() * (map.w - 8)), 2 + Math.floor(rng.next() * (map.h - 6)), 5, 5, 'T04', 0.65);
      }
      townAt(Math.floor(map.w * 0.40), Math.floor(map.h * 0.50), 2);
      fortAt(Math.floor(map.w * 0.50), Math.floor(map.h * 0.26));
      chCenters.forEach(centers => brRows.forEach(br => {
        const r = Math.floor(map.h * br);
        vpSpots.push({ q: centers[r], r: r });
      }));
      vpSpots.push({ q: Math.floor(map.w * 0.50), r: Math.floor(map.h * 0.50) });
    }

    // 控制点：优先取布局给出的战术要点，不足时用通用分布补齐
    const vpCount = spec.vpCount;
    const seen = new Set();
    for (const s of vpSpots) {
      if (map.vps.length >= vpCount) break;
      const c = map.cells.get(hkey(s.q, s.r));
      if (!c) continue;
      const k = hkey(s.q, s.r);
      if (seen.has(k)) continue;
      seen.add(k);
      map.vps.push({ q: c.q, r: c.r, owner: null, id: 'VP' + (map.vps.length + 1) });
    }
    for (let i = 0; map.vps.length < vpCount; i++) {
      const cq = Math.floor(map.w * (0.3 + 0.4 * (i / Math.max(1, vpCount - 1)))) + (i % 2 === 0 ? -2 : 2);
      const cr = Math.floor(map.h * (0.28 + 0.44 * ((i * 7 % 5) / 4)));
      const c = map.cells.get(hkey(cq, cr));
      if (!c) continue;
      const k = hkey(cq, cr);
      if (seen.has(k)) continue;
      seen.add(k);
      map.vps.push({ q: c.q, r: c.r, owner: null, id: 'VP' + (map.vps.length + 1) });
    }
    return map;
  }
  function cellAt(map, q, r) { return map.cells.get(hkey(q, r)); }
  function terrainAt(map, h) { const c = map.cells.get(hkey(h.q, h.r)); return c ? TERRAIN[c.terrain] : null; }
  function cellTerrainId(map, h) { const c = map.cells.get(hkey(h.q, h.r)); return c ? c.terrain : null; }

  /* =========================================================================
   * 4. 单位与阵营实例
   * ====================================================================== */
  /** 某阵营的初始有生力量：战斗单位数（不含火力节点与空中基地） */
  function countCombatUnits(fid) {
    const fac = FACTIONS[fid];
    if (!fac) return 0;
    let n = 0;
    for (const uid of Object.keys(fac.comp)) {
      const p = UNITS[uid];
      if (!p) continue;
      if (p.form === 'C') continue;        // 火力节点是阵地，不是有生力量
      if (p.role === 'airbase') continue;  // 机场是设施
      n += fac.comp[uid];
    }
    return n;
  }

  function spawnUnits(game, factionId, side, sideTag) {
    const fac = FACTIONS[factionId];
    const spec = game.scenario.spec;
    const startCol = sideTag === 'A' ? 1 : spec.width - 2;
    const dir = sideTag === 'A' ? 1 : -1;
    const list = [];
    let idx = 0;
    for (const uid of Object.keys(fac.comp)) {
      const count = fac.comp[uid];
      const proto = UNITS[uid];
      for (let i = 0; i < count; i++) {
        const row = 3 + (idx % (spec.height - 6));
        const col = startCol + dir * Math.floor(idx / (spec.height - 6)) * 1;
        const q = clamp(col, 0, spec.width - 1);
        const r = clamp(row, 0, spec.height - 1);
        let spot = { q, r };
        if (!game.map.cells.has(hkey(spot.q, spot.r))) spot = { q: clamp(startCol, 0, spec.width - 1), r: clamp(row, 0, spec.height - 1) };
        list.push(makeUnit(game, uid, fac, side, spot, idx));
        idx++;
      }
    }
    return list;
  }

  function makeUnit(game, uid, fac, side, pos, idx) {
    const baseProto = UNITS[uid];
    // 按阵营改称 / 改配（v1.31）：同一原型在不同阵营可不同名称与参数
    //   名称取 FACTION_UNIT_NAME；参数取 FACTION_UNIT_MOD（覆盖到原型的**副本**，不影响其它阵营）
    const nameOv = (K.FACTION_UNIT_NAME[fac.id] || {})[uid];
    const modOv = (K.FACTION_UNIT_MOD[fac.id] || {})[uid];
    const proto = modOv ? Object.assign({}, baseProto, modOv) : baseProto;
    const tag = fac.tags;
    // 「无人体系」标签同时作用于侦察单位与无人机单位：规模靠编成表，视野靠派生
    const isDrone = proto.role === 'recon' || proto.role === 'uav' || proto.role === 'drone';
    const visMul = isDrone ? TAG_POWER[tag.drones] : 1;
    const rangeMul = proto.art ? TAG_POWER[tag.fires] : 1;
    const u = {
      id: game.nextUnitId++,
      uid, proto, side, faction: fac.id,
      name: nameOv || proto.name,
      role: proto.role,
      q: pos.q, r: pos.r,
      atk: proto.atk, def: proto.def,
      mob: proto.mob,
      // 视野与射程保留精确值（不四舍五入），避免跨阵营 ±15% 校验被舍入误差推高
      vis: proto.vis * visMul,
      direct: proto.direct, indirect: proto.indirect * rangeMul,
      ammo: proto.ammo, ammoMax: proto.ammo,
      tier: 4, morale: 70, dmgAcc: 0,
      stance: 'still',            // moving | still | defend | concealed
      defendRadius: 0,            // 区域防御半径（0 = 普通防御姿态）
      // v1.48：朝向 / 目标弧 / 疲劳（A7 · A6/J）
      facing: side === 'A' ? 0 : 3,   // 朝向（与 DIRS 同序）：A 方朝 +q，B 方朝 −q
      arc: K.FACING.defaultArc,       // 目标弧（自动交战纪律）：front / wide / full
      fatigue: 0,                     // 疲劳（0~K.FATIGUE.max）
      movedThisTurn: false,       // 指挥所本回合是否移动（移动则当回合指挥链中断，v1.27）
      orders: [],
      deployLeft: proto.deploy,
      exposed: false,
      chainOk: true,              // 是否在指挥链内
      supplyOk: true,
      supplyEff: 1,               // 本回合实际补给效率（0 = 断供）
      alive: true, withdrawn: false,
      heat: 0,                    // 暴露计数
      kills: 0, losses: 0,
      form: proto.form || 'A',
      // 装甲闪击战：可下达「强行军」，强行军后需整备（v1.7）
      forceMove: !!proto.forceMove,
      forcedRest: 0,
      // v1.45：压制状态 / 警戒射击 / ROE 自动交战规则
      pinnedTurns: 0,             // >0 = 被炮火压制
      pinnedTurn: -1,             // 最近一次被压制的回合（施加当回合不递减）
      lastHitTurn: -1,            // 最近一次遭命中回合（ROE「被攻击才还击」用）
      overwatchUsedTurn: -1,      // 最近一次警戒射击回合（每回合限 1 次）
      roe: 'hold',                // 交战规则：hold / free / l3 / armor / return
      // v1.47：崩溃闭环与逆境反击（C4 / A12）
      collapseTurns: 0,           // 连续处于「崩溃边缘」的回合数
      lastStand: false            // 种花家专属：逆境反击生效中
    };
    // 形态 C 火力节点：独立的状态机与「发数制」资源（《03》§19.2.2~19.2.5）
    if (u.form === 'C') {
      u.nodeRounds = K.NODE_ROUNDS_CAP[uid] !== undefined ? K.NODE_ROUNDS_CAP[uid] : proto.rounds;
      u.nodeRoundsMax = u.nodeRounds;
      u.nodeDeployLeft = K.NODE_DEPLOY_TURNS[uid] !== undefined ? K.NODE_DEPLOY_TURNS[uid] : proto.deploy;
      u.nodeReloadLeft = 0;
      u.nodeMp = proto.nodeMp || K.NODE_MP;
      u.nodeMpMax = u.nodeMp;
      u.nodeBlast = K.NODE_BLAST[uid] !== undefined ? K.NODE_BLAST[uid] : proto.blast;
      // 节点射程 = 基准弧长 × 火力纵深标签（跨阵营差异 ≤ ±15%，《04》§18 B7）；取整以保证覆盖圈与判定一致
      u.nodeRangeBase = K.NODE_ARC_RANGE[uid] !== undefined ? K.NODE_ARC_RANGE[uid] : proto.indirect;
      u.nodeRange = Math.round(u.nodeRangeBase * TAG_POWER[tag.fires]);
      u.nodeState = 'deploying';   // deploying | ready | empty | reloading | destroyed
      u.nodeExposure = 'hidden';    // hidden | suspected | located
      u.nodeFiredTurn = -1;
      u.nodeStuck = false;          // 开火后未打后撤
      u.morale = 100;               // 节点不挂载士气（《03》§19.6）
      u.deployLeft = 0;             // 节点使用 nodeDeployLeft 而非 deployLeft
    }
    // 防空单位：每回合拦截弹上限（《03》§18.2.5 AIR-INT-2）；覆盖半径按防空标签派生
    if (proto.aa) {
      u.interceptAmmo = K.AIR.interceptAmmoCap;
      u.suppressedTurns = 0;          // 被电子压制剩余回合（《04》§16.11）
      u.adCoverageBase = proto.coverage;
      u.adCoverage = Math.round(proto.coverage * TAG_POWER[tag.ad]);
    }
    // 空中基地：以不可移动、不可主动开火的实体承载基地状态（《03》§18.2.1）
    if (u.role === 'airbase') {
      u.mob = 0;
      u.airBase = {
        kind: 'AIRFIELD',
        wavesPerTurn: K.AIR.wavesPerTurn.AIRFIELD,
        sortiesPerWave: K.AIR.sortiesPerWave.AIRFIELD,
        launchPrepTurns: K.AIR.launchPrepTurns.AIRFIELD,
        prepTurnsLeft: K.AIR.launchPrepTurns.AIRFIELD,
        wavesReady: K.AIR.wavesPerTurn.AIRFIELD,
        fuel: (K.AIR_FORCE[fac.id] && K.AIR_FORCE[fac.id].fuelCap) || K.AIR.fuelCap,
        fuelCap: (K.AIR_FORCE[fac.id] && K.AIR_FORCE[fac.id].fuelCap) || K.AIR.fuelCap,
        maintenanceSlots: K.AIR.maintenanceSlots.AIRFIELD,
        maintenanceQueue: [],
        capacityFormations: K.AIR.capacityFormations,
        state: 'active'
      };
    }
    return u;
  }

  function unitById(game, id) { return game.units.find(u => u.id === id); }
  function aliveUnits(game, side) { return game.units.filter(u => u.alive && !u.withdrawn && (side === undefined || u.side === side)); }
  function unitAt(game, q, r) {
    const list = game.units.filter(u => u.alive && !u.withdrawn && u.q === q && u.r === r);
    // 节点不占用同 hex 容量：优先返回普通单位（《03》§19.2.7）
    for (const u of list) if (u.form !== 'C') return u;
    return list[0] || null;
  }

  /* ── 单位不可重叠 / 敌方控制区（ZOC）判定口径（v1.48 · A7 前置）─────────
   *   占据体：单个单位，或一个作战集群（整队算 1 个占据体，成员共享一格）
   *   火力节点（形态 C）为分散阵地，不占格（《03》§19.2.7）
   *   ZOC：敌方地面作战单位的相邻格，进入即锁定（本次机动停止，不能贴敌穿行）
   * ─────────────────────────────────────────────────────────────────── */
  function isOccupyingUnit(u) {
    return !!u && u.alive && !u.withdrawn && u.form !== 'C';
  }
  function occupancyGroupOf(game, u) {
    if (!u) return null;
    const c = (game.clusters || []).find(cl => (cl.unitIds || []).indexOf(u.id) >= 0);
    return c ? 'C' + c.id : 'U' + u.id;
  }
  /** 该格上不属于 group 的占据单位（不可重叠判定口径；nodes 不占格） */
  function foreignOccupant(game, q, r, group) {
    for (const u of game.units) {
      if (!isOccupyingUnit(u)) continue;
      if (u.q !== q || u.r !== r) continue;
      if (group && occupancyGroupOf(game, u) === group) continue;
      return u;
    }
    return null;
  }
  /** 寻路不可进入的格集合（其他占据体所在格；可附加额外禁用格） */
  function occupancyBlockSet(game, unit, extra) {
    const group = occupancyGroupOf(game, unit);
    const set = new Set();
    if (K.STACKING.enabled) {
      for (const u of game.units) {
        if (!isOccupyingUnit(u) || u.id === unit.id) continue;
        if (group && occupancyGroupOf(game, u) === group) continue;
        set.add(hkey(u.q, u.r));
      }
    }
    if (extra) for (const k of extra) set.add(k);
    return set;
  }
  /** 本回合已被其他单位预定的落点（同一回合不得两个单位进同一格） */
  function reservedHexSet(game, unit) {
    const group = occupancyGroupOf(game, unit);
    const set = new Set();
    if (!K.STACKING.enabled) return set;
    for (const u of game.units) {
      if (!u.alive || u.withdrawn || u.id === unit.id) continue;
      if (group && occupancyGroupOf(game, u) === group) continue;
      for (const o of (u.orders || [])) {
        const p = (o.order === 'O01' && o.path && o.path.length) ? o.path[o.path.length - 1]
          : (o.order === 'O12' && o.disengage && o.disengage.path && o.disengage.path.length) ? o.disengage.path[o.disengage.path.length - 1]
            : null;
        if (p) set.add(hkey(p.q, p.r));
      }
    }
    return set;
  }
  /** 施加控制区的敌方单位（地面作战单位；分散阵地与固定机场不施加） */
  function zocSourceUnits(game, side) {
    return aliveUnits(game, side).filter(u => {
      if (u.form === 'C' || u.role === 'airbase') return false;
      if (K.ZOC.ignoreAir && u.proto && u.proto.air) return false;
      return true;
    });
  }
  function zocHexSet(game, side) {
    if (!K.ZOC.enabled) return new Set();
    // memo：位置签名不变则复用（寻路/预览每次调用都重算会拖慢 AI 抽样）
    const src = zocSourceUnits(game, side);
    let sig = side + ':' + src.length;
    for (const e of src) sig += '|' + e.q + ',' + e.r;
    if (game._zocCache && game._zocCache.sig === sig) return game._zocCache.set;
    const set = new Set();
    for (const e of src) {
      for (const h of hneighbors(e)) {
        if (game.map.cells.has(hkey(h.q, h.r))) set.add(hkey(h.q, h.r));
      }
    }
    game._zocCache = { sig: sig, set: set };
    return set;
  }
  function inZoc(game, side, hex) {
    if (!K.ZOC.enabled || !hex) return false;
    for (const e of zocSourceUnits(game, side)) if (hdist(e, hex) === 1) return true;
    return false;
  }

  /* =========================================================================
   * 5. 阵营标签派生属性
   * ====================================================================== */
  function factionOf(game, side) { return FACTIONS[side === 'A' ? game.playerFaction : game.aiFaction]; }
  function tagsOf(game, side) { return factionOf(game, side).tags; }

  function effectiveVision(game, u) {
    let v = u.vis;
    if (u.uid === 'U11') v = Math.max(v, u.vis); // 侦察无人机
    // 电子压制削弱侦察能力（《04》§16.17）：视野按 (1 − ratio) 折减，重度压制 → 视野归零
    const ew = ewStatus(game, u);
    if (ew.ratio > 0) v = Math.floor(v * (1 - ew.ratio));
    return v;
  }
  function directRange(game, u) {
    let r = u.direct;
    if (u.proto.wMult >= 1.15 && u.uid === 'U07') r = u.direct;
    // 无人机打击链纵深（《04》§16.10）：察打一体无人机沿用本方「多域打击链」标签
    if (u.proto.role === 'uav' || u.proto.role === 'drone') {
      const sc = tagsOf(game, u.side).strikeChain;
      r += K.DRONE_CHAIN_DEPTH[sc] || 0;
    }
    return r;
  }
  function indirectRange(game, u) { return u.indirect; }

  /* =========================================================================
   * 6. 视线与寻路
   * ====================================================================== */
  function hasLOS(map, from, to) {
    const line = hline(from, to);
    for (let i = 1; i < line.length - 1; i++) {
      const c = map.cells.get(hkey(line[i].q, line[i].r));
      if (!c) continue;
      const t = TERRAIN[c.terrain];
      if (t && t.blocksLOS) return false;
    }
    return true;
  }
  function mpCost(map, h) {
    const c = map.cells.get(hkey(h.q, h.r));
    if (!c) return Infinity;
    // 工兵开路（v1.20）：被开辟的复杂地形对全员只算 1 点移动力
    if (c.road) return 1;
    return TERRAIN[c.terrain].mp;
  }

  /* ── 烟幕（v1.48 · A6/J）：遮挡视线 + 遮蔽区内目标 ─────────────────── */
  function smokeAt(game, hex) {
    if (!game || !game.smokes || !hex) return null;
    for (const s of game.smokes) {
      if (s.turnsLeft <= 0) continue;
      if (hdist(s, hex) <= (s.radius || 0)) return s;
    }
    return null;
  }
  function inSmoke(game, hex) { return !!smokeAt(game, hex); }
  /**
   * 直瞄视线是否被烟幕遮断。
   *   只看**途经格**：目标是「站在烟里」（目标格被烟幕覆盖）时不遮断视线，而是形成**遮蔽**
   *   （computeShot 的 dObsc 项：命中下降 + 防御提升），这样「打烟里的人」与「穿烟打人」两种情形区分得开。
   */
  function smokeBlocksLOS(game, from, to) {
    if (!K.SMOKE.losBlock || !game.smokes || !game.smokes.length) return false;
    const line = hline(from, to);
    for (let i = 1; i < line.length - 1; i++) if (inSmoke(game, line[i])) return true;
    return false;
  }
  /** 发烟能力：炮兵（曲射烟幕弹）与工兵（发烟手榴弹），其余兵种不可投放（v1.48） */
  function smokeCapable(u) {
    if (!u || !u.alive || u.withdrawn || u.form === 'C' || u.role === 'airbase') return false;
    return !!(u.proto && (u.proto.art || u.proto.clearing));
  }

  /* ── 朝向 / 射界 / 目标弧（v1.48 · A7）─────────────────────────────── */
  const DIR_CUBE = DIRS.map(d => [d[0], -d[0] - d[1], d[1]]);
  /** from → to 所在的六角格方向序号（0~5，与 DIRS 同序） */
  function hexDirIndex(from, to) {
    const dx = to.q - from.q, dz = to.r - from.r, dy = -dx - dz;
    const len = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
    let best = 0, bestDot = -Infinity;
    for (let i = 0; i < 6; i++) {
      const v = DIR_CUBE[i];
      const dot = (dx * v[0] + dy * v[1] + dz * v[2]) / len;
      if (dot > bestDot) { bestDot = dot; best = i; }
    }
    return best;
  }
  function dirDelta(a, b) { const d = Math.abs((a | 0) - (b | 0)) % 6; return d > 3 ? 6 - d : d; }
  function facingOf(u) { return (u && u.facing !== undefined) ? u.facing : 0; }
  function setFacing(u, dir) { if (u) u.facing = ((dir % 6) + 6) % 6; }
  function arcHalfOf(arc) { return K.FACING.arc[arc] !== undefined ? K.FACING.arc[arc] : K.FACING.arc[K.FACING.defaultArc]; }
  /** 射界半宽（方向步）：曲射 / 防空对空 / 火力节点 / 固定设施为全向 */
  function firingArcHalf(kind, u, target) {
    if (!u) return K.FACING.aaHalf;
    if (kind === 'indirect') return K.FACING.aaHalf;
    if (u.form === 'C' || (u.proto && (u.proto.fixed || (u.proto.aa && target && target.proto && target.proto.air)))) return K.FACING.aaHalf;
    return K.FACING.rearBlindHalf;
  }
  /** 目标是否在本单位的射界内（射击合法性口径，与 validateOrder / UI / AI 同源） */
  function inFiringArc(u, target, kind) {
    if (!u || !target) return true;
    const half = firingArcHalf(kind, u, target);
    if (half >= 3) return true;
    return dirDelta(hexDirIndex(u, target), facingOf(u)) <= half;
  }
  /** 目标是否在本单位的目标弧内（自动交战纪律口径：警戒射击 / ROE） */
  function inTargetArc(u, pos) {
    if (!u || !pos) return true;
    return dirDelta(hexDirIndex(u, pos), facingOf(u)) <= arcHalfOf(u.arc);
  }
  /** 设置目标弧（玩家可随时调整，不占指令位——与交战规则 ROE 同级设置） */
  function setArc(game, unitId, arc) {
    const u = unitById(game, unitId);
    if (!u || !u.alive) return { ok: false, error: '单位不存在' };
    if (K.FACING.arc[arc] === undefined) return { ok: false, error: '未知目标弧' };
    u.arc = arc;
    return { ok: true, arc: arc };
  }

  // A*：返回从 start 到 goal 的 hex 序列（不含 start）
  // flat=true：每个 hex 的移动力按 1 计（强行军，无视地形惩罚）
  // opts.blocked：不可进入的格（其他占据体）
  // opts.zoc：敌方控制区格——进入要付极高代价（K.ZOC.pathPenalty），因此能绕就绕；
  //           绕不开时由 planPath 在**第一次进入控制区处截断**（进入即锁定，不得穿行）
  function findPath(map, start, goal, maxCost, flat, opts) {
    const blocked = (opts && opts.blocked) || null;
    const zoc = (opts && opts.zoc) || null;
    const startK = hkey(start.q, start.r), goalK = hkey(goal.q, goal.r);
    if (startK === goalK) return [];
    const open = [{ h: start, g: 0, pen: 0, f: hdist(start, goal), k: startK }];
    const best = new Map([[startK, { g: 0, pen: 0 }]]);
    const came = new Map();
    let guard = 0;
    while (open.length && guard++ < 20000) {
      open.sort((a, b) => a.f - b.f);
      const cur = open.shift();
      if (cur.k === goalK) {
        const path = [];
        let k = goalK;
        while (came.has(k)) { const p = came.get(k); path.unshift({ q: p.q, r: p.r }); k = p.pk; }
        return path;
      }
      for (const nb of hneighbors(cur.h)) {
        const c = map.cells.get(hkey(nb.q, nb.r));
        if (!c) continue;
        const nk = hkey(nb.q, nb.r);
        if (blocked && blocked.has(nk)) continue;
        const step = flat ? K.FORCE_MOVE_MP : mpCost(map, nb);
        const g = cur.g + step;
        if (g > maxCost) continue;
        const pen = cur.pen + ((zoc && zoc.has(nk) && nk !== goalK) ? K.ZOC.pathPenalty : 0);
        const prev = best.get(nk);
        if (prev && prev.g <= g && prev.pen <= pen) continue;
        best.set(nk, { g: g, pen: pen });
        came.set(nk, { q: nb.q, r: nb.r, pk: cur.k });
        open.push({ h: nb, g: g, pen: pen, f: g + pen + hdist(nb, goal), k: nk });
      }
    }
    return null;
  }
  /**
   * 机动规划（v1.48）：与 validateOrder 完全同口径的寻路入口。
   *   ① 不得进入其他占据体所在格（不可重叠）
   *   ② 不得穿越敌方控制区——优先绕行，绕不开就推进到控制区边缘（进入即锁定）
   * 返回 { path, zocStopped, reason }
   */
  function planPath(game, unit, goal, maxCost, flat, extraBlocked) {
    if (!unit || !goal) return { path: null, reason: 'no_goal' };
    const foe = unit.side === 'A' ? 'B' : 'A';
    const blocked = occupancyBlockSet(game, unit, extraBlocked);
    if (blocked.has(hkey(goal.q, goal.r))) return { path: null, reason: 'goal_occupied' };
    const jump = K.ZOC.jumpIgnores && isAirAssaultUnit(unit);
    const zoc = (K.ZOC.enabled && !jump) ? zocHexSet(game, foe) : null;
    const raw = findPath(game.map, unit, goal, maxCost, flat, { blocked: blocked, zoc: zoc });
    if (raw === null) return { path: null, reason: 'unreachable' };
    if (!raw.length) return { path: [], reason: 'already_there' };
    let path = raw, zocStopped = false;
    if (zoc) {
      for (let i = 0; i < raw.length - 1; i++) {
        if (zoc.has(hkey(raw[i].q, raw[i].r))) { path = raw.slice(0, i + 1); zocStopped = true; break; }
      }
    }
    return { path: path, zocStopped: zocStopped, reason: null };
  }
  function pathCost(map, path, flat) {
    let c = 0;
    for (const h of path) c += flat ? K.FORCE_MOVE_MP : mpCost(map, h);
    return c;
  }
  /** 移动可达格预览（v1.44 / v1.48）：与 findPath 同口径的 Dijkstra（含占据格与控制区锁定） */
  function reachableHexes(game, u, budget, flat) {
    const map = game.map;
    if (!u || !(budget > 0)) return [];
    const foe = u.side === 'A' ? 'B' : 'A';
    const blocked = occupancyBlockSet(game, u);
    const jump = K.ZOC.jumpIgnores && isAirAssaultUnit(u);
    const zoc = (K.ZOC.enabled && !jump) ? zocHexSet(game, foe) : null;
    const startK = hkey(u.q, u.r);
    const best = new Map([[startK, 0]]);
    const open = [{ h: { q: u.q, r: u.r }, g: 0 }];
    const out = [];
    while (open.length) {
      let bi = 0;
      for (let i = 1; i < open.length; i++) if (open[i].g < open[bi].g) bi = i;
      const cur = open.splice(bi, 1)[0];
      const ck = hkey(cur.h.q, cur.h.r);
      if (cur.g > best.get(ck)) continue;
      // 控制区锁定：从控制区格不再继续前进（起点除外）
      if (zoc && ck !== startK && zoc.has(ck)) continue;
      for (const nb of hneighbors(cur.h)) {
        const nk = hkey(nb.q, nb.r);
        if (!map.cells.has(nk)) continue;
        if (blocked.has(nk)) continue;
        const step = flat ? K.FORCE_MOVE_MP : mpCost(map, nb);
        const g = cur.g + step;
        if (g > budget) continue;
        if (best.has(nk) && best.get(nk) <= g) continue;
        best.set(nk, g);
        out.push({ q: nb.q, r: nb.r, cost: g });
        open.push({ h: nb, g: g });
      }
    }
    return out;
  }
  /** 开火方式选择（与 validateOrder / UI / AI 同口径）：优先直瞄（需 LOS、需在射界内且无烟幕遮断），否则曲射 */
  function fireOption(game, unit, targetPos) {
    const dist = hdist(unit, targetPos);
    const hasDirect = unit.proto.direct > 0;
    const inDirectRange = hasDirect && dist <= directRange(game, unit);
    const losOk = inDirectRange && hasLOS(game.map, unit, targetPos);
    const smokeOk = losOk && !smokeBlocksLOS(game, unit, targetPos);
    const arcOk = smokeOk && inFiringArc(unit, targetPos, 'direct');
    if (arcOk) return { ok: true, kind: 'direct', dist: dist };
    const indirectOk = unit.proto.indirect > 0 && dist <= indirectRange(game, unit);
    if (indirectOk) return { ok: true, kind: 'indirect', dist: dist };
    let reason = 'range';
    if (inDirectRange && !losOk) reason = 'los';
    else if (losOk && !smokeOk) reason = 'smoke';
    else if (smokeOk && !arcOk) reason = 'arc';
    return { ok: false, kind: hasDirect ? 'direct' : 'indirect', dist: dist, reason: reason };
  }

  /* =========================================================================
   * 7. 情报与战争迷雾（《04》§10）
   * ====================================================================== */
  function intelOf(game, side, unitId) {
    const k = side + ':' + unitId;
    return game.intel.get(k) || 0;
  }
  function setIntel(game, side, unitId, level) {
    const k = side + ':' + unitId;
    const cur = game.intel.get(k) || 0;
    if (level > cur) {
      game.intel.set(k, level);
      const u = unitById(game, unitId);
      if (u) game.intelPos.set(k, { q: u.q, r: u.r, turn: game.turn });
    }
    return game.intel.get(k);
  }
  function intelPos(game, side, unitId) { return game.intelPos.get(side + ':' + unitId) || null; }
  /** 目标位置口径（v1.44）：L3 为真实位置；L1/L2 为最后已知位置；暴露的火力节点坐标视为已知 */
  function intelTargetPos(game, side, target) {
    if (!target) return null;
    if (target.form === 'C' && target.nodeExposure === 'located') return { q: target.q, r: target.r };
    const lv = intelOf(game, side, target.id);
    if (lv >= 3) return { q: target.q, r: target.r };
    const lp = intelPos(game, side, target.id);
    if (lp) return { q: lp.q, r: lp.r };
    return { q: target.q, r: target.r };
  }
  /** 以情报视角构造目标视图：位置取最后已知位置，其余属性不变（供距离 / LOS / 命中计算与 AI 共用） */
  function intelTargetView(game, side, target) {
    if (!target) return null;
    const pos = intelTargetPos(game, side, target);
    if (pos.q === target.q && pos.r === target.r) return target;
    return Object.assign({}, target, { q: pos.q, r: pos.r });
  }
  /** 开火所需的目标情报等级：暴露的火力节点按坐标已确认处理 */
  function effectiveTargetIntel(game, side, target) {
    if (!target) return 0;
    const lv = intelOf(game, side, target.id);
    if (target.form === 'C' && target.nodeExposure === 'located') return Math.max(2, lv);
    return lv;
  }
  // 视野覆盖：己方单位视野内的敌方单位情报升至 3（《04》§10.2）
  function refreshVisionIntel(game) {
    const changed = [];
    for (const side of ['A', 'B']) {
      const foe = side === 'A' ? 'B' : 'A';
      for (const u of aliveUnits(game, side)) {
        detectFromSource(game, side, foe, { q: u.q, r: u.r, radius: effectiveVision(game, u) }, changed);
      }
      // 预警机探测（v1.29，《04》§16.18）：在位预警机按探测半径提供情报
      for (const s of awacsSources(game, side)) {
        detectFromSource(game, side, foe, s, changed);
      }
    }
    return changed;
  }
  /** 单一探测源（单位视野或预警机）刷新情报与已探索区域 */
  function detectFromSource(game, side, foe, src, changed) {
    const own = game.exploredBy && game.exploredBy[side];
    for (const h of hrings(src, Math.ceil(src.radius))) {
      const k = hkey(h.q, h.r);
      game.explored.add(k);
      if (own) own.add(k);
    }
    for (const e of aliveUnits(game, foe)) {
      if (hdist(src, e) > src.radius) continue;
      const concealed = e.stance === 'concealed' || (e.stance === 'defend' && isConcealedTerrain(game, e));
      const cap = concealed ? (TERRAIN[cellTerrainId(game.map, e)] && TERRAIN[cellTerrainId(game.map, e)].defBonus >= 0.25 ? 1 : 2) : 3;
      const before = intelOf(game, side, e.id);
      const after = Math.min(cap, Math.max(before, 3));
      if (after > before) { setIntel(game, side, e.id, after); changed.push({ side, unit: e.id, level: after }); }
    }
  }
  function isConcealedTerrain(game, u) {
    const t = TERRAIN[cellTerrainId(game.map, u)];
    return !!(t && (t.id === 'T04' || t.id === 'T05' || t.id === 'T06'));
  }
  // 注：原「天基覆盖标签 → 周期性全图情报刷新」的简化实现已被**能力卡体系**取代
  // （《03》§20.2.1~§20.2.3：重访周期 + 覆盖半径 + 按卡片类型结算）
  // 情报衰减（《04》§10.2）
  function decayIntel(game) {
    for (const side of ['A', 'B']) {
      const foe = side === 'A' ? 'B' : 'A';
      for (const e of aliveUnits(game, foe)) {
        const k = side + ':' + e.id;
        if (!game.intel.has(k)) continue;
        const cur = game.intel.get(k);
        const contact = game.contactTurn.get(side + ':' + e.id) === game.turn;
        let next = contact ? cur : cur + K.INTEL_DECAY;
        // 暴露的火力节点：坐标暴露是永久性的，直到被摧毁或转移（《03》§19.2.4）
        if (e.form === 'C' && e.nodeExposure === 'located' && next < 1) next = 1;
        if (next < 0) next = 0;
        game.intel.set(k, next);
      }
    }
  }

  /* =========================================================================
   * 8. 战斗结算（《04》§5）—— 严格按公式
   * ====================================================================== */
  function strFactor(tier) { return K.STR_FACTOR[clamp(tier, 0, 4)]; }
  function moraleFactor(morale) { return 0.75 + (clamp(morale, 0, 100) / 100) * 0.5; }

  /* -------------------------------------------------------------------------
   * 兵力倍数压制（v1.43）
   *   被 3 倍及以上作战单位打击（本回合集火目标）或围困（相邻 1 hex 内敌方作战单位
   *   数量 ≥ 己方相邻作战单位（含自身）的 3 倍）时， morale 大幅下降。
   * ---------------------------------------------------------------------- */
  function combatUnitsNear(game, side, center, radius) {
    return aliveUnits(game, side).filter(u => u.form !== 'C' && u.role !== 'airbase' && hdist(u, center) <= radius);
  }
  function outnumberedInfo(game, target) {
    if (!target || target.form === 'C' || target.role === 'airbase') return { enemy: 0, friendly: 1, outnumbered: false };
    const center = { q: target.q, r: target.r };
    const foeSide = target.side === 'A' ? 'B' : 'A';
    const friendly = Math.max(1, combatUnitsNear(game, target.side, center, K.OUTNUMBER_RADIUS).length);
    const adjacentFoes = combatUnitsNear(game, foeSide, center, K.OUTNUMBER_RADIUS).length;
    const attackerSet = game && game._attackersByTarget && game._attackersByTarget.get(target.id);
    const attackers = attackerSet ? attackerSet.size : 0;
    const enemy = Math.max(adjacentFoes, attackers);
    return {
      enemy, friendly,
      outnumbered: enemy >= K.OUTNUMBER_RATIO && enemy >= K.OUTNUMBER_RATIO * friendly
    };
  }
  /** 压制状态判定（v1.45）：被炮火压制的单位战力下降、无法有效反击 */
  function isSuppressed(u) { return !!(u && (u.pinnedTurns || 0) > 0); }
  /** 施加压制（v1.45）：曲射 / 火力节点 / 遮断 / 火箭军命中后调用；压制持续到下一回合结束 */
  function applySuppression(game, target, events, source, cause) {
    if (!target || !target.alive || target.form === 'C' || target.role === 'airbase') return false;
    if (target.proto && target.proto.air) return false;
    const was = isSuppressed(target);
    target.pinnedTurns = Math.max(target.pinnedTurns || 0, K.SUPPRESS.turns);
    target.pinnedTurn = game.turn;
    if (!was && events) {
      events.push({
        type: 'suppressed', side: target.side, unit: target.id, by: source ? source.id : null, turns: target.pinnedTurns,
        text: target.name + ' 遭' + (cause || '炮火') + '压制：战力下降（火力 ×' + K.SUPPRESS.atkMult + '、防御 ×' + K.SUPPRESS.defMult + '），无法有效反击', key: true
      });
    }
    return true;
  }
  function applyOutnumberedMorale(game, target, events, cause) {
    if (!target || !target.alive || target.form === 'C' || target.role === 'airbase') return false;
    if (!game._outnumberedApplied) game._outnumberedApplied = new Set();
    if (game._outnumberedApplied.has(target.id)) return false;
    const info = outnumberedInfo(game, target);
    if (!info.outnumbered) return false;
    game._outnumberedApplied.add(target.id);
    target.morale = clamp(target.morale + K.MORALE_OUTNUMBERED, 0, 100);
    if (events) {
      events.push({
        type: 'outnumbered', side: target.side, unit: target.id, enemy: info.enemy, friendly: info.friendly,
        morale: target.morale,
        text: target.name + ' 遭 ' + info.enemy + ' 倍于己的作战单位' + (cause || '围困') + '，士气大幅下降（' + K.MORALE_OUTNUMBERED + '）',
        key: true
      });
    }
    return true;
  }

  /* -------------------------------------------------------------------------
   * 士气崩溃闭环（v1.47 · C4 + A12）
   *   C4（系统侧）：把「士气 / 补给 / 指挥链」三条负循环收束成一个明确的出口，
   *     不再只是数值慢慢下滑——被 3 倍围困 + 断供 + 低士气连续成立即崩溃。
   *   A12（规则侧）：崩溃分两种结局——可退格 ≥2 → 溃退（不计战损）；
   *     可退格 ≤1（其余邻格被敌军或不可通行地形封死，等于合围）→ 投降（按覆没计战损）。
   *   种花家（CN）不受这条曲线约束：士气有下限、永不溃退/投降，
   *     进而转入「逆境反击」（火力 / 防御 / 命中提升 + 被命中即反击）。
   * ---------------------------------------------------------------------- */
  /** 是否属于「逆境反击」阵营（默认种花家） */
  function isLastStandFaction(u) {
    return !!(u && K.COLLAPSE.lastStand.factions.indexOf(u.faction) >= 0);
  }
  /** 崩溃风险：三条负循环逐条量化，供判定与界面提示共用（risk 0~100） */
  function collapseRiskOf(game, u) {
    if (!u || !u.alive || u.form === 'C' || u.role === 'airbase') return null;
    const info = outnumberedInfo(game, u);
    const supplyCut = u.supplyOk === false;
    const lowMorale = (u.morale || 0) <= K.COLLAPSE.moraleThreshold;
    const offchain = u.chainOk === false;
    const dry = (u.ammo || 0) <= 0;
    const factors = [];
    if (info.outnumbered) factors.push({ key: 'outnumbered', name: '被 3 倍围困', detail: '敌 ' + info.enemy + ' : 我 ' + info.friendly });
    if (supplyCut) factors.push({ key: 'no_supply', name: '断供', detail: '补给线中断' });
    if (lowMorale) factors.push({ key: 'low_morale', name: '士气低', detail: '士气 ' + Math.round(u.morale) + ' ≤ ' + K.COLLAPSE.moraleThreshold });
    if (offchain) factors.push({ key: 'offchain', name: '脱链', detail: '脱离指挥链' });
    if (dry) factors.push({ key: 'dry', name: '弹尽', detail: '弹药耗尽' });
    // 三条主因各占 1/3；脱链 / 弹尽为加重项，用于「离崩溃还有多远」的可读提示
    const raw = (info.outnumbered ? 1 / 3 : 0) + (supplyCut ? 1 / 3 : 0) + (lowMorale ? 1 / 3 : 0)
      + (offchain ? 0.15 : 0) + (dry ? 0.10 : 0);
    const triple = info.outnumbered && supplyCut && lowMorale;
    return {
      triple: triple,
      risk: Math.round(clamp(raw, 0, 1) * 100),
      factors: factors,
      outnumbered: info.outnumbered,
      enemy: info.enemy,
      friendly: info.friendly,
      supplyCut: supplyCut,
      lowMorale: lowMorale,
      offchain: offchain,
      dry: dry,
      lastStand: !!u.lastStand,
      turns: u.collapseTurns || 0,
      need: K.COLLAPSE.turns
    };
  }
  /** 退路格数：相邻 6 格中可通行且无敌军占据的格数（固定设施视为 0） */
  function retreatGaps(game, u) {
    if (!u) return 0;
    if (u.proto && u.proto.fixed) return 0;
    const foe = u.side === 'A' ? 'B' : 'A';
    let gaps = 0;
    for (const nb of hneighbors({ q: u.q, r: u.r })) {
      const c = game.map.cells.get(hkey(nb.q, nb.r));
      if (!c) continue;
      const t = TERRAIN[c.terrain];
      if (!t || !(t.mp < 99)) continue;
      const blocked = game.units.some(x => x.alive && !x.withdrawn && x.form !== 'C' && x.side === foe && x.q === nb.q && x.r === nb.r);
      if (!blocked) gaps++;
    }
    return gaps;
  }
  /** 是否有退路：至少 1 个可退格 */
  function retreatRouteExists(game, u) {
    return retreatGaps(game, u) > 0;
  }
  /** 崩溃结算：退路不足 → 投降（计战损）；否则溃退（不计战损） */
  function resolveCollapse(game, u, events, risk) {
    const gaps = retreatGaps(game, u);
    const surrendered = gaps <= K.COLLAPSE.surrenderGaps;
    u.alive = false;
    u.collapseTurns = 0;
    u.lastStand = false;
    const why = risk && risk.factors.length ? risk.factors.map(f => f.name).join(' + ') : '被围困 + 断供 + 士气低';
    if (surrendered) {
      u.tier = 0;
      u.losses = 1;                      // 投降按覆没口径计入战损（《04》§7.1）
      events.push({
        type: 'surrender', side: u.side, unit: u.id, name: u.name, q: u.q, r: u.r, gaps: gaps,
        text: u.name + ' 在 (' + u.q + ',' + u.r + ') 退路被切断（' + why + '），成建制投降，计为战损', key: true
      });
    } else {
      events.push({
        type: 'rout', side: u.side, unit: u.id, name: u.name, q: u.q, r: u.r, gaps: gaps,
        text: u.name + ' 在 (' + u.q + ',' + u.r + ') 崩溃（' + why + '），部队溃散撤离战场', key: true
      });
    }
    return surrendered;
  }
  /** 逆境反击（v1.47）：种花家部队被命中后仍存活 → 立刻对攻击者还击一次（耗弹、每回合自然由火力支撑）。
   *  只在「真实在地图上的攻击者」时触发（空袭 / 遮断 / 火箭军这类无地面阵地的打击不触发）。 */
  function lastStandCounter(game, defender, attacker, events) {
    if (!defender || !attacker || !events) return false;
    if (!defender.lastStand || !defender.alive) return false;
    if (!attacker.alive || attacker.q === undefined || attacker.r === undefined) return false;
    // 只对「有地面阵地的真实攻击者」还击：空袭 / 遮断 / 火箭军 / 集群合力（伪单位）不触发
    if (unitById(game, attacker.id) !== attacker) return false;
    if (game._countering) return false;
    if (defender.form === 'C' || defender.role === 'airbase') return false;
    const lk = K.COLLAPSE.lastStand;
    const cost = isAirAssaultUnit(defender) ? 0 : lk.counterAmmo;
    if (!isAirAssaultUnit(defender) && defender.ammo < cost) return false;
    const dist = hdist(defender, attacker);
    let kind = null;
    if (defender.direct > 0 && dist <= directRange(game, defender) && hasLOS(game.map, defender, attacker) &&
        !smokeBlocksLOS(game, defender, attacker)) kind = 'direct';
    else if (defender.indirect > 0 && dist <= indirectRange(game, defender)) kind = 'indirect';
    if (!kind) return false;
    // v1.48：被袭即还击时，炮口转向来袭方向（不受射界盲区限制，等价于「被打醒」）
    if (kind === 'direct') setFacing(defender, hexDirIndex(defender, attacker));
    game._countering = true;
    if (cost > 0) { spendAmmo(game, defender, cost); defender.ammo = Math.max(0, defender.ammo - cost); }
    const shot = rollShot(game, defender, attacker, kind);
    const tier0 = attacker.tier;
    const damage = shot.hit ? shot.damage * lk.counterMult : 0;
    if (damage > 0) applyDamage(game, attacker, damage, defender, events, kind);
    const g = hitGrade(attacker, shot.hit, tier0);
    events.push({
      type: 'last_stand_counter', side: defender.side, unit: defender.id, target: attacker.id, kind: kind,
      hit: shot.hit, damage: Math.round(damage * 10) / 10, H: shot.calc.H, tierLoss: g.tierLoss, killed: g.killed,
      text: defender.name + ' 逆境反击 → 对 ' + attacker.name + ' 还击（' + (kind === 'direct' ? '直瞄' : '曲射') + '）：' + g.label, key: true
    });
    game._countering = false;
    return true;
  }

  /**
   * 计算一次开火的完整结果。
   * @param game
   * @param shooter 单位
   * @param target 单位
   * @param kind 'direct' | 'indirect'
   */
  function computeShot(game, shooter, target, kind) {
    const map = game.map;
    const dist = hdist(shooter, target);
    const direct = kind === 'direct';
    const proto = shooter.proto;
    const isAirTarget = !!target.proto.air;

    // ---- Δintel：观察方（shooter 侧）对 target 的情报等级 ----
    const intelLv = intelOf(game, shooter.side, target.id);
    let dIntel = K.INTEL_HIT_MOD[intelLv] !== undefined ? K.INTEL_HIT_MOD[intelLv] : -0.25;
    // 暴露的火力节点按「已确认」处理，不再叠加额外修正（《03》§19.2.4 ②）
    const targetExposed = target.form === 'C' && target.nodeExposure === 'located';
    if (targetExposed) dIntel = K.NODE_EXPOSURE_INTEL_DELTA;

    // ---- 武器类型与射程 ----
    // 作战集群可汇总各成员武器效能（加权平均），由 shooter.wMultOverride 传入
    let wMult = shooter.wMultOverride !== undefined ? shooter.wMultOverride : wMultFor(direct, proto.weapon || 'standard');
    let range = direct ? directRange(game, shooter) : indirectRange(game, shooter);
    if (isAirTarget && shooter.uid === 'U07') wMult *= 1.20;   // 《04》§6.2 反装甲/防空排对空
    if (isAirTarget && shooter.uid === 'U12') wMult *= 1.30;   // 武装直升机首击
    // 《04》§6.2 反装甲/防空排 → 装甲 ×1.15
    if (shooter.uid === 'U07' && (target.uid === 'U05' || target.uid === 'U06')) wMult *= 1.15;
    // 防空厚度标签：对空中目标额外命中（《04》§17.1）
    const adBonus = K.AD_HIT_BONUS[tagsOf(game, shooter.side).ad] || 0;

    // ---- Δzone：区域防御与攻坚（《04》§16.13）----
    // 防御方在自己的防御区里对敌命中更好；区内敌人打防御方更难；
    // 具备攻坚能力的单位（装甲 / 反装甲）对区域防御中的目标有额外加成
    let dZone = 0;
    const sr = shooter.defendRadius || 0;
    const tr = target.defendRadius || 0;
    if (sr > 0 && hdist(shooter, target) <= sr) dZone += K.ZONE_DEF_HIT_BONUS;
    if (tr > 0 && hdist(target, shooter) <= tr) {
      dZone -= K.ZONE_DEF_PENALTY;
      if (shooter.proto && shooter.proto.assault) dZone += K.ASSAULT_BONUS;
    }

    const inRange = dist <= range;
    // 防空单位的雷达直视：对**已发现**的空中目标（含空中突击单位）不受地形遮蔽（v1.21）
    // v1.48：烟幕遮断直瞄视线（A6/J）
    const smokeBlocked = direct && smokeBlocksLOS(game, shooter, target);
    const hasLos = (shooter.ignoreLOS || (shooter.proto.aa && isAirTarget)) ? true : hasLOS(map, shooter, target);
    const losOk = direct ? (hasLos && !smokeBlocked) : true;
    const losPenalty = direct && (!hasLos || smokeBlocked) ? 0.25 : 0;   // 无 LOS 的直瞄视为无效（《04》§3.3 直瞄需 LOS）

    // v1.45：命令降级（命中 −8%）与压制状态（被炮火压制 → 火力/防御/命中下降）
    const cmdDeg = !!(shooter.cmdDegradedNow || (game._cmdDegraded && game._cmdDegraded.has(shooter.id)));
    const dCmd = cmdDeg ? -K.CMD_LINK.degradedHitPenalty : 0;
    const shooterPinned = isSuppressed(shooter);
    const targetPinned = isSuppressed(target);
    const dSuppress = (shooterPinned ? -K.SUPPRESS.hitPenalty : 0)
      + (targetPinned ? K.SUPPRESS.vulnBonus : 0)
      + (targetPinned && shooter.proto && shooter.proto.assault ? K.SUPPRESS.assaultBonus : 0);
    // ---- v1.48：疲劳（射手连续作战）与遮蔽（目标处于烟幕中）----
    const fatigue = clamp(shooter.fatigue || 0, 0, K.FATIGUE.max);
    const dFatigue = -Math.min(K.FATIGUE.hitCap, fatigue * K.FATIGUE.hitPerPoint);
    const obscured = inSmoke(game, target);
    const dObsc = obscured ? -K.SMOKE.hitPenalty : 0;
    // 射界（v1.48）：直瞄需目标在武器可转范围内（正后方 60° 盲区为非法射击）
    const arcBlocked = direct && !inFiringArc(shooter, target, 'direct');
    // ---- Δatk ----
    // v1.45：被压制方火力 ×0.70（战力下降）；v1.47：逆境反击（种花家）火力 ×1.15；v1.48：疲劳降低火力
    const stand = K.COLLAPSE.lastStand;
    const shooterLastStand = !!shooter.lastStand;
    const targetLastStand = !!target.lastStand;
    const atkEff = shooter.atk * strFactor(shooter.tier) * moraleFactor(shooter.morale)
      * (shooterPinned ? K.SUPPRESS.atkMult : 1) * (shooterLastStand ? stand.atkMult : 1)
      * (1 - Math.min(K.FATIGUE.atkCap, fatigue * K.FATIGUE.atkPerPoint));
    let dAtk = clamp((atkEff - 100) * 0.0015, -0.12, 0.12);
    // ---- Δdef ----
    // v1.43：① 防御姿态防御力 ×1.25；② 作战集群成员共享集群合力防御（成员防御之和 ×(1+协同加成)）
    let defEff = target.def;
    const targetCluster = clusterOfUnit(game, target);
    if (targetCluster) {
      const tcst = clusterStats(game, targetCluster);
      if (tcst.size >= K.CLUSTER_MIN_UNITS) defEff = tcst.def * (1 + K.CLUSTER_JOINT_BONUS);
    }
    if (target.stance === 'defend') defEff *= K.DEFEND_DEF_MUL;
    if (targetPinned) defEff *= K.SUPPRESS.defMult;                       // v1.45：被压制防御 ×0.80
    if (targetLastStand) defEff *= stand.defMult;                         // v1.47：逆境反击防御 ×1.20
    if (obscured) defEff *= K.SMOKE.defMult;                              // v1.48：烟幕遮蔽防御 ×1.20
    if (target.supplyOk === false && !isAirAssaultUnit(target)) defEff *= K.SUPPLY.cut.defMult;  // v1.45：断供防御下降
    let dDef = clamp(-(defEff - 100) * 0.0012, -0.10, 0.05);
    // ---- Δdist ----
    const optimal = direct ? Math.max(1, Math.floor(range * 0.5)) : range;
    const dDist = -0.03 * Math.max(0, dist - optimal);
    // ---- Δterr ----
    const tterr = TERRAIN[cellTerrainId(map, target)];
    const dTerr = tterr ? ({ T01: 0, T02: 0, T03: -0.03, T04: -0.05, T05: -0.10, T06: -0.15, T07: 0, T08: 0, T09: 0, T10: 0, T11: 0, T12: 0, T13: 0, TBR: 0 }[tterr.id] || 0) : 0;
    // ---- Δmorale ----
    const dMorale = clamp((shooter.morale - 50) * 0.002, -0.10, 0.10);
    // ---- Δstance ----
    let dStance = 0;
    if (shooter.stance === 'defend') dStance += 0.05;
    if (target.stance === 'defend') dStance -= 0.10;
    if (target.stance === 'moving') dStance -= 0.10;
    if (target.stance === 'concealed') dStance -= 0.05;
    // 地形防御加成（仅目标防御姿态时折算为命中惩罚）——《03》T-2 待签字
    if (K.DEF_BONUS_HIT_PENALTY && target.stance === 'defend' && tterr) dStance -= tterr.defBonus;
    dStance = clamp(dStance, -0.25, 0.05);
    // ---- Δheight ----
    const sHigh = !!(TERRAIN[cellTerrainId(map, shooter)] && TERRAIN[cellTerrainId(map, shooter)].high);
    const tHigh = !!(tterr && tterr.high);
    const dHeight = sHigh && !tHigh ? 0.05 : (!sHigh && tHigh ? -0.05 : 0);
    // ---- Δstate：电子压制（《10》§5）—— 压制由敌方施加给本方
    const dState = -(game.ewEffect && game.ewEffect.side !== shooter.side ? (game.ewEffect.magnitude || 0) : 0)
      // 电子压制模式（《04》§16.17）：被压制的单位命中率按影响比例折减
      - (ewRatioOf(game, shooter) * K.EW_HIT_PENALTY)
      // 指挥所中度受压制 → 全方通信劣化（《04》§16.17）
      - (cmdDegraded(game, shooter.side) ? K.EW_CMD_PENALTY : 0);
    // ---- 打击链标签加成（《04》§17.1）
    const sc = tagsOf(game, shooter.side).strikeChain;
    const scBonus = intelLv >= K.STRIKE_CHAIN_INTEL[sc] ? K.STRIKE_CHAIN_BONUS[sc] : 0;

    // ---- Δarc：曲射额外命中惩罚（《04》§3.3 第 2 条）----
    const dArc = direct ? 0 : K.ARC_HIT_PENALTY;
    // ---- 战役导弹（v1.20 / v1.21 修订）：两档效果 ----
    //   ① 精准打击 + 重创：对**任何**单位（装甲 / 节点 / 指挥部 / 空中）命中 +15%、伤害 ×1.5
    //   ② 毁灭打击：对**营级以下**的一线单位（DEF ≤ 60）再叠加 命中 +25%、伤害 ×2.5
    const apAny = !!(shooter.proto && shooter.proto.ap);
    const apKill = apAny && target.form !== 'C' && target.def <= 60;
    // v1.47：逆境反击（种花家）命中 +0.05
    const dLastStand = shooterLastStand ? stand.hitBonus : 0;
    let H = K.H0_DIRECT + (direct ? 0 : (K.H0_INDIRECT - K.H0_DIRECT));
    H += dAtk + dDef + dDist + dTerr + dIntel + dMorale + dStance + dHeight + dState + scBonus + adBonus + dZone + dArc + dCmd + dSuppress + dLastStand + dFatigue + dObsc;
    if (apAny) H += 0.15;                        // 精确制导：命中期望提升
    if (apKill) H += 0.25;                       // 营级以下：毁灭打击
    const rawH = H;                      // 夹取前的原始命中（v1.44：供命中分解可视化）
    H = clamp(H, K.H_MIN, K.H_MAX);
    // 暴露且未打后撤的节点：敌方对其命中倍率放大（《04》§17.3 欧机制 ×2，其余 ×1.5）
    if (target.form === 'C' && target.nodeStuck) {
      H *= (K.NODE_FORCED_DISENGAGE.indexOf(target.faction) >= 0) ? K.NODE_STUCK_HIT_MULT_EU : K.NODE_STUCK_HIT_MULT;
      H = clamp(H, K.H_MIN, K.H_MAX);
    }
    if (losPenalty > 0) H = 0;           // 直瞄无 LOS：无法命中
    if (arcBlocked) H = 0;               // v1.48：目标在射界外（后方盲区）→ 非法射击
    if (!inRange) H = 0;
    if (shooter.ammo <= 0 && shooter.form !== 'C') H = 0;

    // ---- 期望伤害 ----
    const coverMul = tterr ? tterr.cover : 1;
    const stanceMul = target.stance === 'moving' ? 0.75 : target.stance === 'defend' ? 1.30 : target.stance === 'concealed' ? 1.15 : 1.00;
    // 《04》§6.2 步兵 → 城区内的装甲：目标 DEF_eff +25%
    let defBase = defEff;
    if ((shooter.uid === 'U01' || shooter.uid === 'U02') && (target.uid === 'U05' || target.uid === 'U06') && tterr && tterr.id === 'T05') defBase = defEff * 1.25;
    const TA = defBase * coverMul * stanceMul;
    let ED = atkEff * wMult * (1 - TA / (TA + K.DECAY));
    if (apAny) ED *= 1.5;                        // 战役导弹：精准重创任何单位
    if (apKill) ED *= 2.5;                       // 战役导弹：对营级以下具备毁灭打击能力
    if (targetPinned && shooter.proto && shooter.proto.assault) ED *= K.SUPPRESS.assaultDmgMult;  // v1.45：突击 × 压制协同
    // 远程衰减：自行火炮「攻击范围较窄」——超出最佳射程后伤害递减（《04》§16.12）
    if (proto.falloff && dist > proto.falloff.from) {
      const f = Math.max(proto.falloff.min, 1 - proto.falloff.per * (dist - proto.falloff.from));
      ED = ED * f;
    }

    return {
      direct, dist, range, inRange, losOk,
      H: round2(H), ED: round2(ED), intelLv, wMult: round2(wMult),
      dIntel, dAtk: round2(dAtk), dDef: round2(dDef), dDist: round2(dDist),
      dTerr, dMorale: round2(dMorale), dStance: round2(dStance), dHeight, dState, scBonus, adBonus,
      dZone: round2(dZone), dArc, dCmd: round2(dCmd), dSuppress: round2(dSuppress),
      dLastStand: round2(dLastStand), shooterLastStand, targetLastStand,
      dFatigue: round2(dFatigue), dObsc: round2(dObsc), fatigue: fatigue, obscured: obscured,
      arcBlocked: !!arcBlocked, smokeBlocked: !!smokeBlocked,
      apBonus: round2((apAny ? 0.15 : 0) + (apKill ? 0.25 : 0)),
      rawH: round2(rawH),
      shooterPinned, targetPinned,
      breakdown: { H0: direct ? K.H0_DIRECT : K.H0_INDIRECT }
    };
  }

  function rollShot(game, shooter, target, kind) {
    const calc = computeShot(game, shooter, target, kind);
    const roll = game.rng.next();
    const hit = calc.H > 0 && roll < calc.H;
    let damage = 0;
    if (hit) {
      const variance = 0.85 + game.rng.next() * 0.30;
      damage = calc.ED * variance;
    }
    return { calc, roll: round2(roll), hit, damage: round2(damage) };
  }

  /** 战损死因（《04》§16.16 战损情报）：交战 / 空袭 / 遮断轰炸 / 集群打击 / 火力节点打击 */
  const CAUSE_LABEL = {
    direct: '直瞄命中', indirect: '曲射命中', combat: '交战命中',
    air_sortie: '空袭', interdiction: '遮断轰炸', cluster: '集群打击',
    node: '火力节点打击', rocket: '战略火箭军打击', unknown: '不明原因'
  };
  function causeOf(shooter, hint) {
    if (hint) return hint;
    if (!shooter) return 'unknown';
    const sid = shooter.id;
    if (typeof sid === 'string' && sid.indexOf('CLS') === 0) return 'cluster';
    if (typeof sid === 'string' && sid.indexOf('FM') === 0) return 'air_sortie';
    if (shooter.form === 'C') return 'node';
    return 'combat';
  }
  /** 战损通报文案：谁、在哪、被谁、因为什么 */
  function lossText(game, target, shooter, cause) {
    const who = shooter ? (shooter.name || '不明单位') : '不明';
    const sideTxt = shooter ? (shooter.side === 'A' ? '我方 ' : '敌方 ') : '';
    const c = CAUSE_LABEL[cause] || CAUSE_LABEL.unknown;
    return target.name + ' 在 (' + target.q + ',' + target.r + ') 被 ' + sideTxt + who + ' 摧毁（' + c + '）';
  }

  /** 火力节点状态中文名（v1.36）：通报中不再出现英文状态码 */
  const NODE_STATE_LABEL = { deploying: '部署未完成', ready: '战备状态', empty: '弹药耗尽', reloading: '装填中', destroyed: '已损毁' };
  /** 战果分级（v1.36）：统一命中 / 毁伤判定，供事件文案与战情通报复用 */
  function hitGrade(target, hit, tier0) {
    const name = target ? (target.name || '目标') : '目标';
    if (!hit) return { hit: false, killed: false, tierLoss: 0, grade: '未命中', label: name + ' 未遭命中，弹着偏离目标' };
    const killed = !!(target && !target.alive);
    const before = Number.isFinite(tier0) ? tier0 : (target ? target.tier : 0);
    const after = target ? target.tier : 0;
    const isNode = !!(target && target.form === 'C');
    const tierLoss = isNode ? 0 : (killed ? Math.max(0, before) : Math.max(0, before - after));
    if (killed) return { hit: true, killed: true, tierLoss: tierLoss, grade: '击毁', label: name + ' 被击毁' };
    if (tierLoss >= 2) return { hit: true, killed: false, tierLoss: tierLoss, grade: '重创', label: name + ' 遭重创（战力下降 ' + tierLoss + ' 级）' };
    if (tierLoss === 1) return { hit: true, killed: false, tierLoss: 1, grade: '受创', label: name + ' 受创（战力下降 1 级）' };
    return { hit: true, killed: false, tierLoss: 0, grade: '受损', label: name + ' 轻微受损' };
  }
  function applyDamage(game, target, damage, shooter, events, cause) {
    if (!target.alive || damage <= 0) return;
    if (target.form !== 'C') target.lastHitTurn = game.turn;   // v1.45：ROE「被攻击才还击」追踪
    target.dmgAcc += damage;
    // 形态 C 节点：无强度档，损伤累积到阈值即损毁（《03》§19.2.8）
    if (target.form === 'C') {
      const T = K.TOUGHNESS_BASE + target.def * K.TOUGHNESS_DEF_MUL;
      if (target.dmgAcc >= T) {
        target.dmgAcc = 0;
        target.alive = false;
        target.nodeState = 'destroyed';
        if (shooter) shooter.kills++;
        const c = causeOf(shooter, cause);
        events.push({
          type: 'node_destroyed', unit: target.id, name: target.name, side: target.side,
          by: shooter ? shooter.id : null, byName: shooter ? (shooter.name || '不明单位') : null,
          cause: c, q: target.q, r: target.r, loss: true,
          text: lossText(game, target, shooter, c)
        });
      }
      return;
    }
    const T = K.TOUGHNESS_BASE + target.def * K.TOUGHNESS_DEF_MUL;
    while (target.dmgAcc >= T && target.tier > 0) {
      target.dmgAcc -= T;
      target.tier -= 1;
      target.morale = clamp(target.morale + K.MORALE_TIER, K.MORALE_MIN, K.MORALE_MAX);
      events.push({ type: 'tier_down', unit: target.id, tier: target.tier, name: target.name });
      if (target.tier <= 0) {
        target.alive = false;
        target.tier = 0;
        if (shooter) shooter.kills++;
        target.losses = 1;
        const c = causeOf(shooter, cause);
        events.push({
          type: 'destroyed', unit: target.id, name: target.name, side: target.side,
          by: shooter ? shooter.id : null, byName: shooter ? (shooter.name || '不明单位') : null,
          cause: c, q: target.q, r: target.r, loss: true,
          text: lossText(game, target, shooter, c)
        });
        // 空中基地损毁 → 编队**延迟一回合**才消失（S14：《03》§18.2.6 返航时序）
        // 已升空的编队无法召回，它们要飞回才消失——这段时间里仍可能被空战消耗
        if (target.role === 'airbase' && target.airBase) {
          target.airBase.state = 'destroyed';
          target.airBase.wavesReady = 0;
          target.airBase.pendingLoss = K.AIR_BASE_LOSS_DELAY;
          events.push({ type: 'air_base_lost', side: target.side, unit: target.id, delay: K.AIR_BASE_LOSS_DELAY, text: target.name + '（空中基地）遭摧毁，在外航空兵编队将于 ' + K.AIR_BASE_LOSS_DELAY + ' 回合内陆续损失', key: true });
          for (const f of formationsOf(game, target.side, target.id)) {
            if (f.state === 'lost') continue;
            f.stranded = true;               // 滞留：无法再出动，但仍在空战中可被消耗
          }
          // 基地被毁 → 其划定的战场遮断区随之失效（《04》§16.14）
          if (game.interdictions) {
            const lost = game.interdictions.filter(z => z.baseId === target.id);
            if (lost.length) {
              game.interdictions = game.interdictions.filter(z => z.baseId !== target.id);
              events.push({ type: 'interdiction_lost', side: target.side, unit: target.id, count: lost.length, text: '随基地损毁，' + lost.length + ' 处战场遮断区失效', key: true });
            }
          }
        }
        break;
      }
    }
  }

  /* =========================================================================
   * 9. 指令合法性
   * ====================================================================== */
  function cpPool(game, side) {
    let cp = 0;
    for (const u of aliveUnits(game, side)) if (u.uid === 'U14') cp += UNITS.U14.cp;
    return cp;
  }
  function cpSpent(game, side) {
    let cp = 0;
    for (const u of aliveUnits(game, side)) for (const o of u.orders) {
      // v1.33：集群「防御」一次只收 1 CP（首名成员记 clusterLead=true，其余成员不重复计费）
      if (o.order === 'O15' && o.clusterId && o.clusterLead === false) continue;
      cp += (ORDERS[o.order] ? ORDERS[o.order].cp : 0);
    }
    return cp;
  }
  /* -------------------------------------------------------------------------
   * 电子战模式（《04》§16.17，v1.27）
   *   压制强度：敌方电子战覆盖区在我方单位所在格的强度
   *   反制强度：我方电子战覆盖区（含电子战单位自身）在我方单位所在格的强度
   *   影响比例：ratio = (压制 − 反制) ÷ 压制，≤0 表示对等或超过 → 不受影响
   * ---------------------------------------------------------------------- */
  function ewZones(game) {
    const out = [];
    for (const u of aliveUnits(game)) {
      if (!u.proto || !u.proto.ewCarrier) continue;
      const fac = factionOf(game, u.side);
      const ew = K.EW_FORCE[fac.id];
      if (!ew || !ew.power) continue;
      out.push({ side: u.side, q: u.q, r: u.r, radius: ew.radius, power: ew.power, kind: 'unit', sourceId: u.id, name: u.name });
    }
    // 电子战飞机（空中基地编队）：覆盖以基地为中心的更大区域
    for (const base of aliveUnits(game)) {
      if (base.role !== 'airbase' || !base.airBase || base.airBase.state !== 'active') continue;
      const fac = factionOf(game, base.side);
      const ew = K.EW_FORCE[fac.id];
      if (!ew || !ew.power) continue;
      const hasPlane = formationsOf(game, base.side, base.id).some(x => x.ewPlane && x.state !== 'lost');
      if (!hasPlane) continue;
      out.push({ side: base.side, q: base.q, r: base.r, radius: ew.radius + K.EW_PLANE_RADIUS_BONUS, power: ew.power, kind: 'air', sourceId: base.id, name: '电子战飞机' });
    }
    // 临时电子战覆盖区（O06 电子压制）
    for (const z of (game.ewTemp || [])) out.push(z);
    return out;
  }
  /** 预警机在位（on station）：编队处于 ready 状态（《04》§16.18） */
  function awacsOnStation(game, side) {
    const out = [];
    for (const base of aliveUnits(game, side)) {
      if (base.role !== 'airbase' || !base.airBase || base.airBase.state !== 'active') continue;
      for (const f of formationsOf(game, side, base.id)) {
        if (!f.awacs || !f.aew || f.state !== 'ready') continue;
        out.push({ f: f, base: base, aew: f.aew });
      }
    }
    return out;
  }
  /** 预警机探测/掩护范围源：global 以基地为中心；ownControl 以已控据点为中心 */
  function awacsSources(game, side) {
    const out = [];
    for (const s of awacsOnStation(game, side)) {
      if (s.aew.area === 'global') {
        out.push({ q: s.base.q, r: s.base.r, radius: s.aew.detect, jam: s.aew.jam, aew: s.aew, f: s.f });
      } else {
        for (const vp of game.scenario.vps.filter(v => v.owner === side)) {
          out.push({ q: vp.q, r: vp.r, radius: s.aew.detect, jam: s.aew.jam, aew: s.aew, f: s.f });
        }
      }
    }
    return out;
  }
  /** 某格是否被本方在位预警机覆盖 */
  function awacsCovers(game, side, hex) {
    return awacsSources(game, side).some(s => hdist(s, hex) <= s.radius);
  }
  /** 该格的抗干扰系数（取覆盖它的预警机中最大者） */
  function awacsJamAt(game, side, hex) {
    let jam = 0;
    for (const s of awacsSources(game, side)) {
      if (hdist(s, hex) <= s.radius && s.jam > jam) jam = s.jam;
    }
    return jam;
  }
  /** 单位所处的电子战状态 */
  function ewStatus(game, u) {
    const zones = ewZones(game);
    let suppress = 0, counter = 0, srcName = null;
    for (const z of zones) {
      if (hdist(z, u) > z.radius) continue;
      if (z.side === u.side) { if (z.power > counter) counter = z.power; }
      else if (z.power > suppress) { suppress = z.power; srcName = z.name; }
    }
    // 电子战单位自身具备反制能力
    if (u.proto && u.proto.ewCarrier) {
      const ew = K.EW_FORCE[factionOf(game, u.side).id];
      if (ew && ew.power > counter) counter = ew.power;
    }
    const ratio = suppress > 0 ? clamp((suppress - counter) / suppress, 0, 1) : 0;
    let r2 = ratio;
    // 预警机抗干扰（v1.29）：覆盖区内单位受压制的影响按抗干扰系数折减
    if (r2 > 0) {
      const jam = awacsJamAt(game, u.side, u);
      if (jam > 0) r2 = r2 * (1 - jam);
    }
    const tier = r2 >= K.EW_TIER_HEAVY ? 'heavy' : r2 >= K.EW_TIER_MODERATE ? 'moderate' : r2 > 0 ? 'light' : 'none';
    return { suppress, counter, ratio: round2(r2), tier, source: srcName, jammed: r2 < ratio };
  }
  /** 电子战影响分级说明（《09》术语表） */
  const EW_TIER_LABEL = { heavy: '重度压制', moderate: '中度压制', light: '轻度压制', none: '未受压制' };
  /** 天基通信抗干扰（v1.34）：全域通信卫星（中美）覆盖下，指挥所即使被重度电子压制，
   *  仍可借天基抗干扰链路维持指挥（不中断，但通信劣化）。非全域通信卫星不提供此效果。 */
  function spaceCommsShield(game, side, hex) {
    if (!K.SPACE.commImmunity) return null;
    return spaceCardsOf(game, side).find(c => c.capabilityId === 'COMMS' && c.global && cardCovers(c, hex)) || null;
  }
  /** 指挥链状态：自动全域建链（《04》§9，v1.27）
   *   指挥所存在 + 本回合未移动 + 未被重度电子压制 → 全域指挥链畅通 */
  function commandChainState(game, side) {
    const hq = aliveUnits(game, side).find(x => x.uid === 'U14');
    if (!hq) return { up: false, reason: '本方无指挥所', hq: null, degraded: false };
    if (hq.movedThisTurn) return { up: false, reason: '指挥所本回合移动，指挥链中断（下回合自动恢复）', hq: hq, degraded: false };
    const ew = ewStatus(game, hq);
    if (ew.tier === 'heavy') {
      // 天基通信抗干扰（v1.34）：全域通信卫星链路维持指挥（通信劣化）
      const sat = spaceCommsShield(game, side, hq);
      if (sat) {
        return { up: true, reason: '指挥所被电子压制，由天基通信卫星抗干扰链路维持指挥（通信劣化）', hq: hq, degraded: true, ew: ew, card: sat.id };
      }
      // 预警机接管指挥（v1.29）：在位预警机覆盖指挥所时，指挥链不中断，但通信劣化
      if (awacsCovers(game, side, hq)) {
        return { up: true, reason: '指挥所被电子压制，由在位预警机接管指挥（通信劣化）', hq: hq, degraded: true, ew: ew };
      }
      return { up: false, reason: '指挥所被电子重度压制，指挥链中断', hq: hq, degraded: false };
    }
    return { up: true, reason: '指挥链畅通（全域）', hq: hq, degraded: ew.tier === 'moderate', ew: ew };
  }
  /** 电子战模式辅助：单位的电子压制比例 / 指挥链通信劣化（v1.27） */
  function ewRatioOf(game, u) {
    if (!u || !u.alive) return 0;
    const ew = ewStatus(game, u);
    return ew.ratio;
  }
  function cmdDegraded(game, side) {
    const c = commandChainState(game, side);
    return !!(c.up && c.degraded);
  }
  /** 指挥链梯度（v1.45）：按 HQ 距离 + 电子战 + 通信卫星 / 预警机，给出命令延迟与降级。
   *  返回 { delay(0/1/2), degraded, tier, cost, dist, cmdRange, reasons, reason }
   *  - 无指挥所（测试/极端场景）不施加延迟，避免二元禁用；
   *  - 重/中度电子压制不再直接禁用主动指令，而是折算为延迟与命中降级。 */
  function commandLinkFor(game, u) {
    const out = { delay: 0, degraded: false, tier: 'clear', cost: 0, dist: 0, cmdRange: K.CMD_LINK.range, reasons: [], reason: '指挥畅通', inChain: true };
    if (!u || !u.alive) return out;
    if (u.role === 'airbase' || u.form === 'C' || isAirAssaultUnit(u)) { out.reason = '独立作战节点'; return out; }
    const chain = commandChainState(game, u.side);
    const hq = chain.hq;
    if (!hq) { out.tier = 'none'; out.reason = '本方无指挥所（不施加命令延迟）'; out.inChain = false; return out; }
    const cmdRange = K.CMD_LINK.range;
    out.cmdRange = cmdRange;
    out.dist = hdist(u, hq);
    const why = [];
    let cost = 0;
    if (!chain.up) { cost += K.CMD_LINK.hqLost; why.push(chain.reason || '指挥链中断'); }
    else {
      if (chain.degraded) { cost += 1; why.push('指挥通信劣化'); }
      if (out.dist > cmdRange * 2) { cost += 2; why.push('远离指挥所（' + out.dist + ' hex）'); }
      else if (out.dist > cmdRange) { cost += 1; why.push('超出指挥所直接指挥半径（' + out.dist + ' hex > ' + cmdRange + '）'); }
    }
    const ew = ewStatus(game, u);
    if (ew.tier === 'heavy') { cost += 2; why.push('重度电子压制'); }
    else if (ew.tier === 'moderate') { cost += 1; why.push('中度电子压制'); }
    if (cost > 0) {
      if (spaceCardsOf(game, u.side).some(c => c.capabilityId === 'COMMS' && cardCovers(c, u))) { cost -= K.CMD_LINK.satRelief; why.push('通信卫星链路补偿'); }
      if (awacsCovers(game, u.side, u)) { cost -= K.CMD_LINK.awacsRelief; why.push('预警机中继补偿'); }
    }
    cost = Math.max(0, cost);
    out.cost = cost;
    if (cost === 1) { out.delay = 1; out.tier = 'strained'; }
    else if (cost === 2) { out.delay = 1; out.degraded = true; out.tier = 'degraded'; }
    else if (cost >= 3) { out.delay = 2; out.degraded = true; out.tier = 'severed'; }
    out.reasons = why;
    out.reason = why.length ? why.join('；') : '指挥畅通';
    out.inChain = chain.up && ew.tier !== 'heavy' && ew.tier !== 'moderate';
    return out;
  }

  function inCommandChain(game, u) {
    if (u.uid === 'U14') return true;
    // 指挥链自动覆盖全域：只要本方指挥链畅通，全方单位均在链内（《04》§9，v1.27）
    const chain = commandChainState(game, u.side);
    if (!chain.up) return false;
    // 自身被电子压制：中度起失去指挥链（《04》§16.17）
    const ew = ewStatus(game, u);
    if (ew.tier === 'heavy' || ew.tier === 'moderate') return false;
    return true;
  }
  /** 电子压制下的可用机动值（重度不可机动；中/轻度按比例折减） */
  function ewMoveBudget(game, u) {
    const ew = ewStatus(game, u);
    let b;
    if (ew.tier === 'none') b = u.mob;
    else {
      // v1.45：重度电子压制不再归零机动，改为大幅折减（配合命令延迟 + 降级）
      const mult = ew.tier === 'heavy' ? 0.35 : (1 - ew.ratio * 0.5);
      b = Math.max(1, Math.floor(u.mob * mult));
    }
    // v1.45：断供单位机动同步下降
    if (u.supplyOk === false && !isAirAssaultUnit(u)) b = Math.max(1, Math.floor(b * K.SUPPLY.cut.moveMult));
    return b;
  }
  /** 是否为无人机单位（自主作战 + 无视地形） */
  function isDroneUnit(u) {
    return !!u && (u.role === 'drone' || u.role === 'uav');
  }
  /** 是否为空中突击/蛙跳单位（脱离指挥链 + 自带弹药，v1.20） */
  function isAirAssaultUnit(u) {
    return !!(u && u.proto && (u.proto.jump || u.proto.airdrop));
  }

  /* ------------------------------------------------------------------
   * 补给投送（v1.40）：补给基地 → 运输机 / 运输车队
   *   投送范围 = 己方已探测区域；单位与指挥部失联即断供；
   *   基地受打击（强度档位下降）或被电子压制 → 补给效率同比下降。
   * ---------------------------------------------------------------- */
  /** 本方可用投送方式（按优先顺序）：['air'] / ['ground'] / ['ground','air'] */
  function supplyModesOf(game, side) {
    const m = K.SUPPLY_MODE[factionOf(game, side).id];
    const list = (Array.isArray(m) ? m : [m]).filter(x => x === 'air' || x === 'ground');
    return list.length ? list : ['ground'];
  }
  /** 本方首选投送方式：'air' 运输机 / 'ground' 运输车队 */
  function supplyModeOf(game, side) { return supplyModesOf(game, side)[0]; }
  /** 投送载体名称（战报与界面用）；缺省取首选方式 */
  function supplyCarrierName(game, side, mode) { return K.SUPPLY[mode || supplyModeOf(game, side)].name; }
  /** 本方全部投送载体名称（界面说明用） */
  function supplyCarrierNames(game, side) { return supplyModesOf(game, side).map(m => K.SUPPLY[m].name).join(' / '); }
  /** 该格是否处于己方已探测区域（己方单位所在格必然已知——单位自身即探测源） */
  function isDetectedBy(game, side, hex) {
    const set = game.exploredBy && game.exploredBy[side];
    if (set && set.has(hkey(hex.q, hex.r))) return true;
    return aliveUnits(game, side).some(u => u.q === hex.q && u.r === hex.r);
  }
  /** 补给基地效率：受打击按剩余强度、受压制按电子压制比例，同比下降 */
  function supplyBaseEfficiency(game, base) {
    const str = K.STR_FACTOR[clamp(base.tier, 0, 4)];
    const sup = 1 - ewStatus(game, base).ratio;
    return round2(str * sup);
  }
  /** 补给基地是否与指挥部保持联络（基地自身的电子压制只折减效率，不直接切断投送） */
  function baseLinkedToHQ(game, base) { return commandChainState(game, base.side).up; }
  /** 该格是否处于敌方遮断区覆盖（v1.45：可切断补给线） */
  function inEnemyInterdiction(game, side, hex) {
    if (!game.interdictions || !game.interdictions.length) return false;
    return game.interdictions.some(z => z.side !== side && hdist(z, hex) <= K.INTERDICTION_RADIUS);
  }
  /** 陆路投送路线（含路径）；跨海 / 被敌方单位或敌方遮断区切断 / 超出上限时返回 null */
  function groundRouteInfo(game, base, target) {
    const maxCost = K.SUPPLY.ground.maxCost;
    const foe = base.side === 'A' ? 'B' : 'A';
    const blocked = new Set();
    for (const e of aliveUnits(game, foe)) blocked.add(hkey(e.q, e.r));
    const startK = hkey(base.q, base.r), goalK = hkey(target.q, target.r);
    if (startK === goalK) return { cost: 0, path: [] };
    const open = [{ h: { q: base.q, r: base.r }, g: 0, f: hdist(base, target), k: startK }];
    const best = new Map([[startK, 0]]);
    const came = new Map();
    let guard = 0;
    while (open.length && guard++ < 20000) {
      open.sort((a, b) => a.f - b.f);
      const cur = open.shift();
      if (cur.k === goalK) {
        const path = [];
        let k = goalK;
        while (k !== startK && came.has(k)) {
          const p = k.split(',').map(Number);
          path.unshift({ q: p[0], r: p[1] });
          k = came.get(k);
        }
        return { cost: cur.g, path: path };
      }
      for (const nb of hneighbors(cur.h)) {
        const k = hkey(nb.q, nb.r);
        const c = game.map.cells.get(k);
        if (!c) continue;
        if (TERRAIN[c.terrain].kind === 'sea') continue;      // 车队不跨海
        if (k !== goalK && blocked.has(k)) continue;           // 敌方单位切断通道
        if (inEnemyInterdiction(game, base.side, nb)) continue; // 敌方遮断区切断通道
        const g = cur.g + mpCost(game.map, nb);
        if (g > maxCost) continue;
        if (best.has(k) && best.get(k) <= g) continue;
        best.set(k, g);
        came.set(k, cur.k);
        open.push({ h: nb, g, f: g + hdist(nb, target), k });
      }
    }
    return null;
  }
  /** 陆路投送里程（按移动力代价累计）；跨海 / 被切断 / 超出上限时返回 null */
  function groundRouteCost(game, base, target) {
    const info = groundRouteInfo(game, base, target);
    return info ? info.cost : null;
  }
  /** 单一方式的投送判定：{ ok, mult, mode, reason } */
  function supplyDeliveryBy(game, base, target, mode) {
    if (mode === 'air') {
      const a = K.SUPPLY.air;
      const foe = base.side === 'A' ? 'B' : 'A';
      const sup = airSuperiority(game);
      let mult = 1;
      const notes = [];
      // v1.45：敌方掌握制空权 → 空中补给线被切断
      if (sup.holder === foe) return { ok: false, mult: 0, mode: mode, reason: '敌方掌握制空权，空中补给线被切断' };
      if (inEnemyInterdiction(game, base.side, target)) return { ok: false, mult: 0, mode: mode, reason: '目标区被敌方遮断区覆盖，空中补给线被切断' };
      // 本方掌握制空权时敌方防空不敢开火，不影响投送
      if (sup.holder !== base.side && threatMap(game, base.side, false).has(hkey(target.q, target.r))) {
        mult *= a.adMult; notes.push('目标位于敌方防空覆盖区');
      }
      return { ok: true, mult: round2(mult), mode: mode, notes: notes };
    }
    const g = K.SUPPLY.ground;
    const info = groundRouteInfo(game, base, target);
    if (info === null) return { ok: false, mult: 0, mode: mode, reason: '陆路通道被切断或需跨海' };
    const cost = info.cost;
    const mult = cost <= g.fullCost ? 1 : 1 - (1 - g.minMult) * (cost - g.fullCost) / (g.maxCost - g.fullCost);
    return { ok: true, mult: round2(mult), mode: mode, cost: cost, path: info.path };
  }
  /** 基地 → 目标的投送判定：{ ok, mult, mode, reason }（mult 为投送环节的效率系数，不含基地自身状态）
   *  多种手段兼备时取效率最高的一种（同效率取首选） */
  function supplyDelivery(game, base, target) {
    if (!isDetectedBy(game, base.side, target)) return { ok: false, mult: 0, reason: '目标所在区域尚未被己方探测' };
    let best = null;
    const reasons = [];
    for (const mode of supplyModesOf(game, base.side)) {
      const d = supplyDeliveryBy(game, base, target, mode);
      if (!d.ok) { reasons.push(d.reason); continue; }
      if (!best || d.mult > best.mult) best = d;
    }
    return best || { ok: false, mult: 0, reason: reasons.join('；') };
  }
  /** 某单位本回合可获得的补给：{ ok, eff, base, mode, reason }（补给基地与空中突击单位自带弹药） */
  function supplyStatusOf(game, u) {
    if (u.form === 'C') return { ok: false, eff: 0, reason: '火力节点按发数制装填' };
    if (u.role === 'logistics' || u.role === 'airbase' || isAirAssaultUnit(u)) return { ok: true, eff: 1, self: true };
    if (!inCommandChain(game, u)) return { ok: false, eff: 0, reason: '与指挥部失联' };
    const bases = aliveUnits(game, u.side).filter(b => b.role === 'logistics');
    if (!bases.length) return { ok: false, eff: 0, reason: '本方无补给基地' };
    let best = null, lastReason = '补给基地与指挥部失联';
    for (const b of bases) {
      if (!baseLinkedToHQ(game, b)) continue;
      const d = supplyDelivery(game, b, u);
      if (!d.ok) { lastReason = d.reason; continue; }
      const eff = round2(supplyBaseEfficiency(game, b) * d.mult);
      if (eff <= 0) { lastReason = '补给基地受打击 / 被压制，效率为 0'; continue; }
      if (!best || eff > best.eff) best = { ok: true, eff: eff, base: b, mode: d.mode, delivery: d };
    }
    return best || { ok: false, eff: 0, reason: lastReason };
  }
  /** 补给线可视化数据（v1.45）：每个需补给单位 → 补给基地的线路、方式、效率与是否被切断。
   *  陆路返回实际路径（path 不含基地起点），空运返回直线航路；断供时 cut=true 并给出原因。 */
  function supplyLines(game, side) {
    const bases = aliveUnits(game, side).filter(b => b.role === 'logistics');
    const out = [];
    for (const u of aliveUnits(game, side)) {
      if (u.form === 'C' || u.role === 'logistics' || u.role === 'airbase' || isAirAssaultUnit(u)) continue;
      const st = supplyStatusOf(game, u);
      const line = {
        unitId: u.id, unitName: u.name, q: u.q, r: u.r, ok: st.ok, eff: st.eff || 0,
        mode: st.mode || null, baseId: st.base ? st.base.id : null, reason: st.reason || '',
        path: null, cut: !st.ok
      };
      let base = st.base;
      if (!base && bases.length) {
        base = bases.find(b => baseLinkedToHQ(game, b)) || bases[0];
        line.baseId = base.id;
      }
      if (base) {
        line.basePos = { q: base.q, r: base.r };
        if (st.ok) {
          if (st.mode === 'ground') {
            const info = groundRouteInfo(game, base, u);
            if (info) { line.path = info.path; line.cost = info.cost; }
          } else if (st.mode === 'air') {
            line.path = hline(base, u).slice(1);
          }
        } else {
          const gi = groundRouteInfo(game, base, u);
          line.path = gi ? gi.path : hline(base, u).slice(1);
        }
      }
      out.push(line);
    }
    return out;
  }
  /** 蛙跳：可在 jump 半径内无视地形跃进；空降：可空降到任何已侦察格 */
  function jumpReachOk(game, u, target) {
    const p = u.proto;
    if (p.airdrop) {
      if (!game.explored.has(hkey(target.q, target.r))) return { ok: false, reason: '空降只能落在**已侦察**的位置' };
      return { ok: true, reason: '空降至已侦察位置' };
    }
    if (p.jump) {
      const d = hdist(u, target);
      if (d > p.jump) return { ok: false, reason: '超出蛙跳半径（' + p.jump + ' hex）' };
      return { ok: true, reason: '蛙跳 ' + d + ' hex' };
    }
    return { ok: true, reason: '' };
  }
  /** 蛙跳/空降的路径：直接连到目标格（无视地形阻挡） */
  function jumpPath(from, target) {
    const line = hline(from, target);
    return line.slice(1);
  }
  /** 移动力口径：强行军或无人机一律每格 1 点（无视地形惩罚） */
  function moveIsFlat(unit, forced) { return !!(forced || isDroneUnit(unit)); }
  function hasOrderOf(unit, orderId) { return unit.orders.some(o => o.order === orderId); }

  /* ------------------------------------------------------------------
   * 空军能力分档（《04》§16.11）
   * ---------------------------------------------------------------- */
  function airProfile(game, side) {
    const fid = side === 'A' ? game.playerFaction : game.aiFaction;
    return K.AIR_FORCE[fid] || K.AIR_FORCE.RF;
  }
  /** 作战圈层 → 覆盖半径（hex） */
  function airRadius(game, side) {
    const prof = airProfile(game, side);
    if (prof.global) return K.AIR_ZONE_RADIUS.global;
    const fac = factionOf(game, side);
    // v1.43：优先采用按现实状况校准的阵营作战半径（中美不在表内，维持全域 99）
    const tuned = K.AIR_OPERATING_RADIUS[fac.id];
    if (tuned) return tuned;
    if (prof.zone === 'ownAD') {
      let r = 0;
      for (const uid of Object.keys(fac.comp)) {
        const p = UNITS[uid];
        if (p && p.aa) r = Math.max(r, Math.round(p.coverage * TAG_POWER[fac.tags.ad]));
      }
      return Math.max(1, r);
    }
    let v = 0;
    for (const uid of Object.keys(fac.comp)) {
      const p = UNITS[uid];
      if (!p) continue;
      if (p.role === 'recon' || p.role === 'uav' || p.role === 'drone') {
        v = Math.max(v, Math.round(p.vis * TAG_POWER[fac.tags.drones]));
      }
    }
    return Math.max(1, v);
  }
  /** 圈层名称（界面与战报用） */
  function airZoneName(prof) {
    return prof.zone === 'global' ? '全域' : prof.zone === 'ownAD' ? '己方防空圈内' : '己方侦察圈内';
  }
  /** v1.41：该阵营空军是否适用「已侦查区域作战 / 未知区域侦察」（中美除外） */
  function airScoutedOps(game, side) {
    return K.AIR_SCOUTED_OPS.factions.indexOf(factionOf(game, side).id) >= 0;
  }

  /** 编队机型（未标注时按多用途处理） */
  function airKindOf(f) {
    const p = UNITS[f.protoId];
    return (f && f.airKind) || (p && p.airKind) || 'multi';
  }
  /** 机型职能说明 */
  function airKindInfo(f) {
    return K.AIR_KIND[airKindOf(f)] || K.AIR_KIND.multi;
  }
  /** 编队可执行的任务列表 */
  function formationMissions(f) {
    return airKindInfo(f).missions.slice();
  }

  /** 空中基地与其编队（《03》§18.2.1 / §18.2.2） */
  function spawnAirBase(game, side, q, r) {
    const fac = FACTIONS[side === 'A' ? game.playerFaction : game.aiFaction];
    const base = makeUnit(game, 'U34', fac, side, { q, r }, game.nextUnitId);
    game.units.push(base);
    const cell = game.map.cells.get(hkey(q, r));
    if (cell) cell.terrain = 'T10';
    const prof = airProfile(game, side);
    const radius = airRadius(game, side);
    // 中美额外配备一支**大型战略隐身轰炸机**编队（v1.22）与一支**电子战飞机**编队（v1.27）
    const protos = prof.strategic
      ? K.AIR.baseFormationProtos.concat([K.AIR.strategicFormationProto])
      : K.AIR.baseFormationProtos;
    const allProtos = prof.ewPlane ? protos.concat([K.AIR.ewFormationProto]) : protos;
    // 预警机编队（v1.29）：中美俄欧日印配备
    const aew = K.AEW[fac.id];
    const withAwacs = (prof.awacs && aew) ? allProtos.concat([K.AIR.awacsFormationProto]) : allProtos;
    // 五机型空军（v1.32）：中美改用具名五机型，其余阵营沿用通用编队
    const af = K.AIR_AIRFRAME[fac.id] || null;
    const protoList = af ? af.protos.slice() : withAwacs;
    for (const pid of protoList) {
      const fp = UNITS[pid];
      const kind = fp.airKind || 'multi';
      game.formations.push({
        id: 'F' + (game.nextFormationId++),
        side, baseUnitId: base.id, protoId: pid,
        name: (af && af.names[pid]) || fp.name,
        airKind: kind,
        sorties: prof.sorties,
        sortiesLeft: prof.sorties,
        fuel: K.AIR.fuelCap,
        radius: radius,
        // 空军能力分档（《04》§16.11）
        stealth: prof.stealth,
        standOff: prof.standOff,
        ewSuppress: prof.ewSuppress,
        zone: prof.zone,
        fuelFactor: prof.fuelFactor,
        blast: fp.blast || K.AIR.airBlast,     // 战略轰炸机作用半径更大（v1.22）
        strategic: !!fp.strategic,
        ewPlane: !!fp.ewPlane,                 // 电子战飞机：以基地为中心投射电子战覆盖（v1.27）
        // 预警机（v1.29）：持续性空中平台——探测、指挥、抗干扰、护航反制
        // 机组轮换（v1.34）：中美双机组，当班滞空耗尽后由备份机组无缝接替（全天候全时段）
        awacs: !!fp.awacs,
        aew: fp.awacs ? aew : null,
        awacsTurnsLeft: fp.awacs ? aew.endurance : 0,
        awacsCrews: fp.awacs ? (aew.crews || 1) : 0,
        awacsCrew: 0,
        awacsRest: fp.awacs ? new Array(aew.crews || 1).fill(0) : [],
        awacsRotations: 0,
        threatFlag: false, state: 'ready', maintTurnsLeft: 0, waveCount: 0
      });
    }
    base.airBase.capacityFormations = prof.formations || K.AIR.capacityFormations;
    base.airBase.wavesPerTurn = prof.waves;
    base.airBase.wavesReady = prof.waves;
    return base;
  }
  function formationsOf(game, side, baseUnitId) {
    return game.formations.filter(f => f.side === side && (baseUnitId === undefined || f.baseUnitId === baseUnitId));
  }
  function formationById(game, id) { return game.formations.find(f => f.id === id); }

  /* ------------------------------------------------------------------
   * 制空权（v1.32）：按在位编队的机型权重 × 架次计分
   *   holder = 'A' / 'B' / 'none'（none 含「争夺中」与「均无空军」）
   * ---------------------------------------------------------------- */
  function awacsEscortOf(game, side) {
    if (!awacsOnStation(game, side).length) return null;
    const cands = formationsOf(game, side).filter(f => f.state === 'ready' &&
      (airKindOf(f) === 'heavy' || airKindOf(f) === 'multi'));
    if (!cands.length) return null;
    cands.sort((x, y) => airKindInfo(y).weight - airKindInfo(x).weight);
    return cands[0];
  }
  function airSuperiority(game) {
    const score = { A: 0, B: 0 };
    for (const f of game.formations) {
      if (f.state === 'lost') continue;
      const avail = f.state === 'ready' ? 1 : 0.4;
      score[f.side] += airKindInfo(f).weight * Math.max(1, f.sortiesLeft || 1) * avail;
    }
    for (const side of ['A', 'B']) {
      const esc = awacsEscortOf(game, side);
      if (esc) score[side] += airKindInfo(esc).weight * 0.5;   // 护航伴随加成
    }
    const a = Math.round(score.A * 10) / 10, b = Math.round(score.B * 10) / 10;
    let holder = 'none';
    if (a > 0 && a >= b * K.AIR_SUPERIORITY_RATIO) holder = 'A';
    else if (b > 0 && b >= a * K.AIR_SUPERIORITY_RATIO) holder = 'B';
    return { A: a, B: b, holder: holder, contested: holder === 'none' && a > 0 && b > 0 };
  }

  /* ------------------------------------------------------------------
   * 半自动空军（v1.32）：为每个编队推荐「任务 + 目标 + 突防方式」
   *   界面据此一键执行；AI 亦复用同一套推荐
   * ---------------------------------------------------------------- */
  function airTargetValue(e) {
    const p = e.proto || {};
    let v = 10;
    if (e.role === 'hq') v += 60;
    if (e.role === 'airbase') v += 45;
    if (p.aa) v += 30;
    if (e.form === 'C') v += 35;
    if (p.art) v += 25;
    if (e.role === 'armor') v += 20;
    if (p.air) v += 8;
    return v;
  }
  function airPlan(game, side) {
    const foe = side === 'A' ? 'B' : 'A';
    const sup = airSuperiority(game);
    const detected = threatMap(game, side, true);
    const minIntel = K.NODE_RECON_INTEL;
    const foes = aliveUnits(game, foe);
    const foeBase = foes.find(u => u.role === 'airbase');
    const foeFighters = formationsOf(game, foe).filter(f => f.state === 'ready' &&
      (airKindOf(f) === 'heavy' || airKindOf(f) === 'multi')).length;
    const plans = [];
    for (const base of aliveUnits(game, side)) {
      if (base.role !== 'airbase' || !base.airBase) continue;
      const b = base.airBase;
      const used = base.orders.filter(o => o.order === 'O11').length;
      for (const f of formationsOf(game, side, base.id)) {
        const kind = airKindOf(f);
        const info = airKindInfo(f);
        const plan = {
          formationId: f.id, baseId: base.id, baseName: base.name,
          name: f.name || UNITS[f.protoId].name, kind: kind, kindLabel: info.label, roles: info.roles.slice(),
          state: f.state, mission: info.defaultMission, targetHex: null, targetName: null,
          mode: 'direct', modeLabel: '直线突入', reason: '', ok: false, errors: [], fuel: 0,
          auto: false, order: null, wavesLeft: Math.max(0, (b.wavesReady || 0) - used)
        };
        plans.push(plan);
        if (f.state !== 'ready') {
          const st = { maintenance: '维护中（剩 ' + f.maintTurnsLeft + ' 回合）', lost: '已全失', exhausted: '返场补充中（剩 ' + f.maintTurnsLeft + ' 回合）' }[f.state] || f.state;
          plan.reason = '不可用：' + st;
          continue;
        }
        if (kind === 'awacs') {
          plan.auto = true; plan.mission = 'auto'; plan.ok = true;
          plan.reason = '自动侦察、指挥与护航伴随，无需下达指令';
          continue;
        }
        if (!b || b.state !== 'active') { plan.reason = '基地不可用'; continue; }
        if (b.prepTurnsLeft > 0) { plan.reason = '基地起飞准备中（剩 ' + b.prepTurnsLeft + ' 回合）'; continue; }

        // v1.41：非中美空军——作战目标可前出到己方已侦查区域，侦察可进入未知区域
        const scouted = airScoutedOps(game, side);
        const reach = e => hdist(base, e) <= f.radius || (scouted && isDetectedBy(game, side, e));
        const known = foes.filter(e => intelOf(game, side, e.id) >= minIntel && reach(e));
        const anyInRange = foes.filter(e => reach(e));
        const byValue = known.slice().sort((x, y) => airTargetValue(y) - airTargetValue(x));
        let mission = info.defaultMission;
        let target = null;
        let reason = '';

        if (kind === 'heavy') {
          const needAir = sup.holder === foe || (sup.contested && foeFighters > 0);
          if (needAir && foeBase && reach(foeBase)) {
            mission = 'airsuperiority'; target = { q: foeBase.q, r: foeBase.r };
            reason = sup.holder === foe ? '敌方掌握制空权，优先夺回制空权' : '制空权争夺中，优先压制敌方战斗机';
          } else if (byValue.length) {
            mission = 'strike'; target = { q: byValue[0].q, r: byValue[0].r };
            reason = '制空权在握，转入精确对地打击';
          } else if (anyInRange.length) {
            mission = 'recon'; target = { q: anyInRange[0].q, r: anyInRange[0].r };
            reason = '尚无确认目标，先行侦察';
          } else if (scouted && (target = unknownHexNear(game, side, foes))) {
            mission = 'recon';
            reason = '向未知区域实施空中侦察';
          }
        } else if (kind === 'multi') {
          if (byValue.length) {
            mission = 'strike'; target = { q: byValue[0].q, r: byValue[0].r };
            reason = '多用途：对高价值目标实施精确对地打击';
          } else if (anyInRange.length) {
            mission = 'recon'; target = { q: anyInRange[0].q, r: anyInRange[0].r };
            reason = '尚无确认目标，先行侦察';
          } else if (scouted && (target = unknownHexNear(game, side, foes))) {
            mission = 'recon';
            reason = '向未知区域实施空中侦察';
          }
        } else if (kind === 'bomber') {
          const cluster = densestEnemyCluster(game, side, base, f, minIntel);
          if (cluster) {
            mission = 'carpet'; target = cluster;
            reason = '敌群密集（≥3 个已确认目标），实施地毯式轰炸';
          } else if (byValue.length) {
            mission = 'precision'; target = { q: byValue[0].q, r: byValue[0].r };
            reason = '单一高价值目标，实施精确轰炸';
          }
        } else if (kind === 'ew') {
          const ads = known.filter(e => e.proto && e.proto.aa)
            .sort((x, y) => adCoverageOf(y) - adCoverageOf(x));
          if (ads.length) {
            mission = 'ew'; target = { q: ads[0].q, r: ads[0].r };
            reason = '压制敌方防空，为后续打击打开通道';
          } else {
            const cluster = densestEnemyCluster(game, side, base, f, minIntel);
            if (cluster) { mission = 'ew'; target = cluster; reason = '对敌群集中区实施区域电子压制'; }
          }
        }

        if (!target) { plan.reason = '作战圈内没有可用的敌方目标'; continue; }
        plan.mission = mission;
        plan.targetHex = target;
        const tu = foes.find(e => e.q === target.q && e.r === target.r);
        plan.targetName = tu ? tu.name : (mission === 'airsuperiority' ? '敌方机场空域' : '目标区');

        // 突防方式：系统自动选择（规则保留，玩家可在高级选项里改）
        const inThreat = detected.has(target.q + ',' + target.r);
        if (inThreat) {
          if (f.standOff) { plan.mode = 'standOff'; plan.modeLabel = '防区外投弹'; }
          else { plan.mode = 'force'; plan.modeLabel = '强行突入'; }
        }
        const order = { order: 'O11', formationId: f.id, targetHex: { q: target.q, r: target.r } };
        if (mission !== 'strike') order.mission = mission;
        if (plan.mode === 'standOff') order.standOff = true;
        if (plan.mode === 'force') order.forceEntry = true;
        const errs = validateOrder(game, base, order);
        const dist = hdist(base, target);
        plan.fuel = Math.ceil(dist * 2 * K.AIR.fuelPerHex * (f.fuelFactor || 1));
        plan.order = order;
        plan.errors = errs;
        plan.ok = errs.length === 0;
        plan.reason = reason;
      }
    }
    return plans;
  }
  /** 一键执行推荐任务（受波次限制）；返回已下达与被跳过项 */
  function autoAirOrders(game, side) {
    const plans = airPlan(game, side);
    const pri = { airsuperiority: 0, ew: 1, precision: 2, carpet: 2, strike: 3, recon: 4, sead: 5 };
    const submitted = [], skipped = [];
    plans.filter(p => !p.auto && p.state === 'ready')
      .sort((x, y) => (pri[x.mission] === undefined ? 9 : pri[x.mission]) - (pri[y.mission] === undefined ? 9 : pri[y.mission]))
      .forEach(p => {
        if (!p.order) { skipped.push({ plan: p, reason: p.reason || '无可用目标' }); return; }
        const base = unitById(game, p.baseId);
        const b = base.airBase;
        const used = base.orders.filter(o => o.order === 'O11').length;
        if (used >= (b.wavesReady || 0)) { skipped.push({ plan: p, reason: '本回合波次已用尽' }); return; }
        const res = submitOrder(game, base.id, p.order);
        if (res.ok) submitted.push(p);
        else skipped.push({ plan: p, reason: res.errors[0] });
      });
    return { submitted: submitted, skipped: skipped, plans: plans };
  }

  /** 编队伪装成射击者，复用 computeShot 的三步结算（《03》§11.11 ①）
   *  pos = 打击时的编队位置（空袭为对地打击，编队位于目标上空，故取目标 hex） */
  function formationAsUnit(game, f, pos) {
    const proto = UNITS[f.protoId];
    const p = pos || { q: 0, r: 0 };
    return {
      id: 'FM' + f.id, proto: proto, side: f.side, name: proto.name,
      q: p.q, r: p.r, atk: proto.atk, def: proto.def, mob: proto.mob, vis: proto.vis,
      direct: proto.direct, indirect: 0, ammo: 100, ammoMax: 100,
      tier: 4, morale: 70, dmgAcc: 0, stance: 'still', form: 'B', alive: true
    };
  }

  /**
   * 威胁图（《03》§18.2.3）
   * detected = 只含「已被侦察到」的敌方防空（《07》三态显示契约）
   * true     = 敌方全部防空的覆盖并集（结算时使用）
   */
  function threatMap(game, side, detectedOnly) {
    const foe = side === 'A' ? 'B' : 'A';
    const cells = new Set();
    for (const aa of aliveUnits(game, foe)) {
      if (!aa.proto.aa) continue;
      if (detectedOnly && intelOf(game, side, aa.id) < K.NODE_RECON_INTEL) continue;
      if (aa.suppressedTurns > 0) continue;      // 被电子压制的防空不进入威胁图
      for (const h of hrings(aa, adCoverageOf(aa))) cells.add(h.q + ',' + h.r);
    }
    return cells;
  }

  /** 玩家可手动下达的指令（v1.33 操作简化后只保留真正需要取舍的指令）。
   *  自动托管指令（O02/O05/O06/O09）不在此列，由 autoFallbackOrders() 在回合结束时补齐；
   *  O04 侦察与 O10 撤退已分别改为自动扫描 / 整条移除。 */
  function legalOrders(game, unit) {
    const out = [];
    if (!unit.alive || unit.withdrawn) return out;
    const def = UNITS[unit.uid];
    // 空中基地：可下达多条 O11（每回合波次数由基地状态决定，《03》§18.2.2）
    if (unit.role === 'airbase') {
      const b = unit.airBase;
      if (b && b.state === 'active' && b.wavesReady > 0 && b.prepTurnsLeft <= 0) out.push('O11');
      if (b && b.state === 'active') out.push('O14');   // 战场遮断（《04》§16.14）
      return out;
    }
    // 形态 C 火力节点：一条主动指令（O12 打击 或 O13 天基调度）；不可机动（《03》§19.4）
    if (unit.form === 'C') {
      if (!hasOrderOf(unit, 'O12') && !hasOrderOf(unit, 'O13')) {
        out.push('O12');
        out.push('O13');
      }
      return out;
    }
    // 主动指令：每单位每回合 1 条 —— 只列「火力 / 机动 / 防御」三选一
    const hasActive = unit.orders.some(o => ORDERS[o.order] && ORDERS[o.order].active);
    if (!hasActive) {
      if (def.direct > 0 || def.indirect > 0) out.push('O03');
      if (!def.fixed) out.push('O01');       // 固定设施（补给基地）不可机动
      out.push('O15');   // 防御（已合并旧 O02 防御与旧 O15 区域防御，默认半径 2）
      // v1.48 烟幕：炮兵 / 工兵可投放（每单位每回合仍只限 1 条主动指令）
      if (smokeCapable(unit)) out.push('O17');
      // 战略火箭军支援（v1.35）：种花家阵营的指挥所可呼叫（每单位每回合仍只限 1 条主动指令）
      if (unit.uid === K.ROCKET_SUPPORT.callerUid && rocketHasSupport(game, unit.side)) out.push('O16');
    }
    return out;
  }

  /** 火力节点精度链状态：confirmed / unconfirmed_coord / no_recon（《03》§19.2.6） */
  function nodeChainState(game, side, targetHex) {
    const node = unitAt(game, targetHex.q, targetHex.r);
    let radius = 1;
    if (node && node.form === 'C') radius = node.nodeBlast;
    let best = 0;
    for (const e of aliveUnits(game, side === 'A' ? 'B' : 'A')) {
      if (hdist(e, targetHex) > radius) continue;
      const lv = intelOf(game, side, e.id);
      if (lv > best) best = lv;
    }
    // 节点同样需要指挥链（《04》§9，v1.27）：脱链时坐标确认链断裂 → 打击降级为「散布」
    const chain = commandChainState(game, side);
    if (!chain.up) return 'no_recon';
    if (best >= K.NODE_COORD_INTEL) return 'confirmed';
    if (best >= K.NODE_RECON_INTEL) return 'unconfirmed_coord';
    return 'no_recon';
  }
  function nodeDegradeMult(chain) { return chain === 'confirmed' ? 1 : K.NODE_DEGRADE_MULT; }
  /** 打击链纵深：该阵营「打击链」标签对应的射程/作用半径加成（《04》§16.9） */
  function strikeChainBonus(node) {
    const fac = node ? FACTIONS[node.faction] : null;
    const t = fac ? fac.tags.strikeChain : 'mid';
    return { depth: K.STRIKE_CHAIN_DEPTH[t] || 0, blast: K.STRIKE_CHAIN_BLAST[t] || 0 };
  }
  /** 节点的**有效射程**：精度链「坐标已确认」时才拿到打击链纵深 */
  function nodeEffectiveRange(node, chain) {
    const base = node ? node.nodeRange : 0;
    if (chain !== 'confirmed') return base;
    return base + strikeChainBonus(node).depth;
  }
  function nodeBlastRadius(node, chain) {
    const base = node ? node.nodeBlast : 1;
    if (chain === 'confirmed') return base + strikeChainBonus(node).blast;
    return Math.ceil(base * K.NODE_DEGRADE_RADIUS_MULT);
  }

  /* -------------------------------------------------------------------------
   * 战略火箭军支援（v1.35）：种花家专属可呼叫战略导弹齐射
   *   状态挂在 game.rocketSupport[side]：{ left, max, readyTurn, used, lastTarget }
   * ---------------------------------------------------------------------- */
  function rocketFactionOf(game, side) {
    return FACTIONS[side === 'A' ? game.playerFaction : game.aiFaction] || null;
  }
  function rocketHasSupport(game, side) {
    const f = rocketFactionOf(game, side);
    return !!(f && K.ROCKET_SUPPORT.factions.indexOf(f.id) >= 0);
  }
  function rocketState(game, side) {
    if (!game.rocketSupport) game.rocketSupport = {};
    if (!game.rocketSupport[side]) {
      game.rocketSupport[side] = { left: K.ROCKET_SUPPORT.charges, max: K.ROCKET_SUPPORT.charges, readyTurn: 0, used: 0, lastTarget: null };
    }
    return game.rocketSupport[side];
  }
  function rocketCaller(game, side) {
    return aliveUnits(game, side).find(x => x.uid === K.ROCKET_SUPPORT.callerUid && x.alive && !x.withdrawn) || null;
  }
  /** 火箭军支援可用性（不含目标区检查）：界面 / AI / 校验共用 */
  function rocketSupportStatus(game, side) {
    const rs = K.ROCKET_SUPPORT;
    const st = rocketState(game, side);
    const caller = rocketCaller(game, side);
    const chain = commandChainState(game, side);
    const cpLeft = cpPool(game, side) - cpSpent(game, side);
    const rawCd = Math.max(0, (st.readyTurn || 0) - game.turn);
    // 呼叫当回合不计入剩余冷却：T 回合呼叫 → 当回合即显示「冷却 2 回合」，T+1 显示 2、T+2 显示 1、T+3 就绪
    const cooldownLeft = Math.max(0, rawCd - (st.lastCallTurn === game.turn && rawCd > 0 ? 1 : 0));
    const reasons = [];
    if (!rocketHasSupport(game, side)) reasons.push('该阵营未编设战略火箭军支援');
    if (!caller) reasons.push('指挥所已被摧毁，无法呼叫战略火箭军支援');
    if (st.left <= 0) reasons.push('战略火箭军支援次数已用尽');
    else if (cooldownLeft > 0) reasons.push('战略火箭军支援冷却中（剩余 ' + cooldownLeft + ' 回合）');
    if (!chain.up) reasons.push('指挥链中断，无法呼叫战略火箭军支援');
    if (cpLeft < rs.cpCost) reasons.push('指挥点不足（需 ' + rs.cpCost + ' CP）');
    return {
      enabled: rocketHasSupport(game, side), left: st.left, max: st.max || rs.charges,
      cooldownLeft: cooldownLeft, ready: st.left > 0 && cooldownLeft === 0,
      cpCost: rs.cpCost, cpLeft: cpLeft, caller: caller, callerId: caller ? caller.id : null,
      chainUp: chain.up, chainDegraded: !!chain.degraded, ok: reasons.length === 0, reasons: reasons
    };
  }
  /** 火箭军支援精度链：按目标区半径内敌方地面单位的最高情报等级判定 */
  function rocketChainState(game, side, targetHex) {
    const rs = K.ROCKET_SUPPORT;
    let best = 0;
    for (const e of aliveUnits(game, side === 'A' ? 'B' : 'A')) {
      if (e.proto.air) continue;                     // 弹道导弹打击地面目标
      if (hdist(e, targetHex) > rs.blast) continue;
      const lv = intelOf(game, side, e.id);
      if (lv > best) best = lv;
    }
    if (!commandChainState(game, side).up) return 'no_recon';
    if (best >= rs.minIntel) return 'confirmed';
    if (best >= rs.reconIntel) return 'unconfirmed_coord';
    return 'no_recon';
  }
  function rocketRadius(chain) {
    return chain === 'confirmed' ? K.ROCKET_SUPPORT.blast : Math.ceil(K.ROCKET_SUPPORT.blast * K.NODE_DEGRADE_RADIUS_MULT);
  }
  function rocketMult(chain) { return chain === 'confirmed' ? 1 : K.ROCKET_SUPPORT.degradedMult; }
  /** 火箭军支援瞄准预览：精度链、半径与区内已侦察地面目标的命中期望 / 期望伤害（供确认条展示） */
  function rocketPreview(game, side, targetHex) {
    const rs = K.ROCKET_SUPPORT;
    const chain = rocketChainState(game, side, targetHex);
    const radius = rocketRadius(chain);
    const mult = rocketMult(chain);
    const shooter = makeRocketShooter(game, side, targetHex);
    const targets = [];
    for (const e of aliveUnits(game, side === 'A' ? 'B' : 'A')) {
      if (e.proto.air) continue;
      if (hdist(e, targetHex) > radius) continue;
      if (intelOf(game, side, e.id) < rs.reconIntel) continue;
      const calc = computeShot(game, shooter, e, 'indirect');
      targets.push({ id: e.id, name: e.name, q: e.q, r: e.r, H: calc.H, ED: Math.round(calc.ED * mult * 10) / 10 });
    }
    return { chain: chain, mult: mult, radius: radius, targets: targets };
  }
  /** 导弹来袭方向：从本方后方的地图边缘射向目标（仅用于表现） */
  function rocketLaunchOrigin(game, side, targetHex) {
    const spec = game.scenario.spec;
    const r = clamp(targetHex.r, 0, spec.height - 1);
    return side === 'A' ? { q: 0, r: r } : { q: spec.width - 1, r: r };
  }
  /** 虚拟射手：战略火箭军齐射（与 战役导弹 ap 同口径） */
  function makeRocketShooter(game, side, targetHex) {
    const rs = K.ROCKET_SUPPORT;
    const origin = rocketLaunchOrigin(game, side, targetHex);
    const fac = rocketFactionOf(game, side);
    return {
      id: 'RS-' + side, name: '战略火箭军', side: side, alive: true, kills: 0,
      uid: 'RS', faction: fac ? fac.id : '',
      q: origin.q, r: origin.r, atk: rs.atk, tier: 4, morale: 70, stance: 'still', form: 'A', ammo: 100,
      defendRadius: 0, indirect: 999, direct: 0,
      proto: { weapon: 'cmissile', art: true, ap: true, role: 'rocket_support', air: false, ewCarrier: false }
    };
  }
  /** 扣减一次火箭军支援：次数 -1、写入冷却、记录最近目标 */
  function rocketConsumeCharge(game, side, targetHex) {
    const st = rocketState(game, side);
    st.left = Math.max(0, st.left - 1);
    st.used = (st.used || 0) + 1;
    st.lastCallTurn = game.turn;
    st.readyTurn = game.turn + 1 + K.ROCKET_SUPPORT.cooldownTurns;
    if (targetHex) st.lastTarget = { q: targetHex.q, r: targetHex.r };
  }

  function validateOrder(game, unit, order) {
    const errs = [];
    const def = UNITS[unit.uid];
    if (!unit.alive || unit.withdrawn) { errs.push('单位已不可用'); return errs; }
    const legal = legalOrders(game, unit);
    const od = ORDERS[order.order];
    if (!od) { errs.push('未知指令'); return errs; }
    // 自动托管指令（auto:true）只能由系统在回合结束时补齐，不接受玩家手动下达
    // v1.45：ROE 自动交战规则可在待机时自动下达 O03（roeAuto 标记）
    if (order.auto) {
      if (!od.autoOnly && !order.roeAuto) errs.push('该指令不属于自动托管指令');
    } else if (!legal.includes(order.order)) {
      // O16 火箭军支援：具体原因由下方 O16 分支给出（阵营 / 指挥所 / 次数 / 冷却 / 已有指令）
      if (order.order !== 'O16') errs.push('该单位本回合不能再下达此指令');
    }
    if (od.cp > 0) {
      if (cpPool(game, unit.side) - cpSpent(game, unit.side) < od.cp) errs.push('指挥点不足');
    }
    // v1.45：重度电子压制不再二元禁用主动指令，改为命令延迟 + 降级（见 commandLinkFor / resolveTurn）
    // 集群已在本回合行动时，成员不得再单独下达主动指令（v1.33 状态同步）
    const myCl = (game.clusters || []).find(c => c.unitIds.indexOf(unit.id) >= 0);
    if (myCl && od.active && clusterActedThisTurn(game, myCl)) {
      errs.push(unit.name + ' 本回合已随集群行动，不能再单独下令');
    }
    if (order.order === 'O01') {
      if (unit.proto && unit.proto.fixed) errs.push(unit.name + ' 是固定设施，无法机动');
      else if (!order.path || !order.path.length) errs.push('未指定机动路径');
      else {
        const forced = !!order.forced;
        if (forced) {
          if (!unit.forceMove) errs.push(unit.name + '不具备强行军能力（仅装甲单位可强行军）');
          else if (unit.forcedRest > 0) errs.push(unit.name + '强行军整备中（剩余 ' + unit.forcedRest + ' 回合）');
        }
        const last = order.path[order.path.length - 1];
        if (isAirAssaultUnit(unit)) {
          // 蛙跳 / 空降：无视地形与移动力，只受蛙跳半径或「已侦察」限制（v1.20）
          const jr = jumpReachOk(game, unit, last);
          if (!jr.ok) errs.push(unit.name + jr.reason);
          // v1.48：仍不得落到已被其他占据体占据的格（不可重叠）
          if (K.STACKING.enabled) {
            const occ = foreignOccupant(game, last.q, last.r, occupancyGroupOf(game, unit));
            if (occ) errs.push('落点 (' + last.q + ',' + last.r + ') 已被 ' + occ.name + ' 占据（单位不可重叠）');
          }
        } else {
          const flat = moveIsFlat(unit, forced);
          const cost = pathCost(game.map, order.path, flat);
          // 电子压制削弱机动能力（《04》§16.17）：可用机动值按影响比例折减
          const budget = forced ? unit.mob : ewMoveBudget(game, unit);
          if (cost > budget) errs.push((forced ? '强行军机动值不足' : '机动力不足') + '：需要 ' + cost + '，仅有 ' + budget + (budget < unit.mob ? '（受电子压制折减）' : ''));
          // v1.48 机动三条硬规则（与 findPath / planPath / AI 同口径）
          const group = occupancyGroupOf(game, unit);
          const reserved = reservedHexSet(game, unit);
          for (let i = 0; i < order.path.length; i++) {
            const step = order.path[i];
            const prev = i === 0 ? unit : order.path[i - 1];
            if (hdist(prev, step) !== 1) { errs.push('机动路径不连续：(' + step.q + ',' + step.r + ') 与上一步不相邻'); break; }
            const occ = foreignOccupant(game, step.q, step.r, group);
            if (occ) { errs.push('途经格 (' + step.q + ',' + step.r + ') 已被 ' + occ.name + ' 占据（单位不可重叠）'); break; }
            if (reserved.has(hkey(step.q, step.r))) { errs.push('落点 (' + step.q + ',' + step.r + ') 本回合已被其他单位预定（单位不可重叠）'); break; }
            // 控制区硬限制：只能作为**最后一步**进入，不得穿越
            if (i < order.path.length - 1 && inZoc(game, unit.side === 'A' ? 'B' : 'A', step)) {
              errs.push('机动路径穿越敌方控制区（ZOC）：进入 (' + step.q + ',' + step.r + ') 后本回合必须停止，不能贴敌穿行');
              break;
            }
          }
        }
        for (const step of order.path) {
          const c = game.map.cells.get(hkey(step.q, step.r));
          if (!c) { errs.push('路径越界'); break; }
        }
      }
    }
    if (order.order === 'O03') {
      if (unit.forcedRest > 0) errs.push(unit.name + '强行军整备中，本回合无法开火（剩余 ' + unit.forcedRest + ' 回合）');
      if (!order.targetId) errs.push('未指定目标');
      else {
        const t = unitById(game, order.targetId);
        if (!t || !t.alive) errs.push('目标无效');
        else {
          // 情报门槛（v1.44）：O03 需要目标情报 ≥ L2；L1/L2 按最后已知位置计算距离与视线
          if (effectiveTargetIntel(game, unit.side, t) < 2) {
            errs.push('情报不足：目标情报 L' + intelOf(game, unit.side, t.id) + '（需 L2 以上才能开火）');
          }
          const kind = order.mode === 'indirect' ? 'indirect' : 'direct';
          const range = kind === 'direct' ? directRange(game, unit) : indirectRange(game, unit);
          const tpos = intelTargetPos(game, unit.side, t);
          if (hdist(unit, tpos) > range) errs.push('目标超出射程');
          if (kind === 'direct' && !hasLOS(game.map, unit, tpos)) errs.push('无视线，无法直瞄');
          // v1.48 射界 / 烟幕：直瞄需在射界内（后方 60° 盲区），且视线不得被烟幕遮断
          if (kind === 'direct' && !inFiringArc(unit, tpos, 'direct')) {
            errs.push('目标在本单位射界外（正后方 60° 盲区）：需先机动转向，或改用曲射');
          }
          if (kind === 'direct' && smokeBlocksLOS(game, unit, tpos)) {
            errs.push('烟幕遮断视线，无法直瞄');
          }
          if (unit.ammo <= 0) errs.push('弹药耗尽');
        }
      }
    }
    if (order.order === 'O05') {
      // 自动筑垒（v1.33）：工兵原地待机时自动为自身构筑工事
      if (unit.uid !== 'U13') errs.push('仅工兵排可执行工程作业');
      const t = order.targetId ? unitById(game, order.targetId) : null;
      if (!t || !t.alive || t.withdrawn) errs.push('未指定有效的筑垒位置');
      else if (t.side !== unit.side) errs.push('只能为自身或友军构筑工事');
      else if (hdist(unit, t) > 1) errs.push('只能在自身或相邻格构筑工事');
    }
    if (order.order === 'O06' && order.sub === 'EW') {
      // 区域电子压制（v1.27）：必须由电子战载体下达；目标格须落在下达单位视野内
      const ewF = K.EW_FORCE[factionOf(game, unit.side).id];
      if (!ewF || !ewF.power) errs.push('本方无电子战能力，无法实施电子压制');
      else if (!(unit.proto && unit.proto.ewCarrier)) errs.push(unit.name + ' 不是电子战载体，无法实施电子压制');
      else if (!order.targetHex) errs.push('未指定电子压制目标区');
      else {
        const vr = effectiveVision(game, unit);
        if (hdist(unit, order.targetHex) > vr) {
          errs.push('目标区超出本方视野（' + Math.round(vr) + ' hex）');
        }
      }
    }
    if (order.order === 'O09') {
      const t = order.targetId ? unitById(game, order.targetId) : null;
      if (!t || !t.alive || t.withdrawn) errs.push('未指定补给对象');
      else if (t.side !== unit.side) errs.push('只能为友军补给');
      else if (t.id === unit.id) errs.push('补给基地无需为自身补给');
      else if (t.form === 'C') errs.push('火力节点按发数制装填，不适用弹药补给');
      else if (isAirAssaultUnit(t)) errs.push(t.name + ' 自带弹药，无需补给');
      else if (t.ammo >= t.ammoMax) errs.push(t.name + ' 弹药已满，无需补给');
      else if (!baseLinkedToHQ(game, unit)) errs.push(unit.name + ' 与指挥部失联，无法组织投送');
      else if (!inCommandChain(game, t)) errs.push(t.name + ' 与指挥部失联，无法获得补给');
      else {
        const d = supplyDelivery(game, unit, t);
        if (!d.ok) errs.push('无法投送：' + d.reason);
        else if (supplyBaseEfficiency(game, unit) * d.mult <= 0) errs.push(unit.name + ' 受打击 / 被压制，补给效率为 0');
      }
    }
    // ── O15 区域防御（《04》§16.13）──
    if (order.order === 'O15') {
      const r = order.radius;
      if (!Number.isInteger(r) || r < 1 || r > K.ZONE_DEF_MAX_RADIUS) {
        errs.push('区域防御半径须为 1~' + K.ZONE_DEF_MAX_RADIUS + ' 的整数');
      }
      if (unit.stance === 'defend' && unit.defendRadius > 0) errs.push(unit.name + ' 已在区域防御中');
    }
    // ── O14 战场遮断（《04》§16.14）──
    if (order.order === 'O14') {
      if (unit.role !== 'airbase') { errs.push('战场遮断仅限空中基地下达'); return errs; }
      const b = unit.airBase;
      if (!b || b.state !== 'active') { errs.push('基地已失效'); return errs; }
      if (!order.targetHex) errs.push('未指定遮断区中心');
      else {
        const mine = (game.interdictions || []).filter(z => z.side === unit.side);
        const effective = mine.filter(z => !(z.q === order.targetHex.q && z.r === order.targetHex.r));
        if (effective.length >= K.INTERDICTION_MAX) errs.push('遮断区数量已达上限（' + K.INTERDICTION_MAX + '）');
        else {
          const okZone = interdictionAllowed(game, unit.side, order.targetHex);
          if (!okZone.ok) errs.push('无法在该处划定遮断区：' + okZone.reason);
        }
      }
    }
    if (order.order === 'O11') {
      if (unit.role !== 'airbase') { errs.push('空袭仅限空中基地下达'); return errs; }
      const b = unit.airBase;
      if (!b || b.state !== 'active') { errs.push('基地已失效'); return errs; }
      if (b.prepTurnsLeft > 0) errs.push('基地起飞准备中（剩余 ' + b.prepTurnsLeft + ' 回合）');
      const used = unit.orders.filter(o => o.order === 'O11').length;
      if (used >= b.wavesPerTurn) errs.push('该基地本回合波次已用尽');
      const f = formationById(game, order.formationId);
      if (!f) errs.push('未指定编队');
      else {
        if (f.state === 'lost') errs.push(f.name + ' 已全失');
        if (f.state === 'maintenance') errs.push(f.name + ' 正在维护（剩余 ' + f.maintTurnsLeft + ' 回合）');
        const mission = order.mission || 'strike';
        const allowed = formationMissions(f);
        if (allowed.indexOf(mission) < 0) {
          const names = allowed.map(m => (K.AIR_MISSION[m] || {}).name || m).join(' / ');
          errs.push(f.name + '（' + airKindInfo(f).label + '）不能执行该任务，可执行：' + names);
        }
        if (mission === 'ew' && !f.ewSuppress) errs.push(f.name + ' 不具备电子压制能力');
        // 护航反制（v1.29）：仅预警机编队可执行
        if (mission === 'sead' && !(f.awacs && f.aew)) errs.push(f.name + ' 不具备护航反制能力');
        // 电子战飞机等无打击能力的编队不得执行对地打击（否则白耗油料且可能被拦截，v1.27）
        if ((mission === 'strike' || mission === 'precision' || mission === 'carpet') &&
            !(UNITS[f.protoId].direct > 0 || UNITS[f.protoId].indirect > 0)) {
          errs.push(f.name + ' 不具备对地打击能力（仅可执行电子压制 / 空中侦察 / 护航反制任务）');
        }
        if (order.standOff && !f.standOff) errs.push(f.name + ' 不具备防区外投弹能力');
        if (!order.targetHex) errs.push('未指定目标区域');
        else {
          const dist = hdist(unit, order.targetHex);
          const detected = threatMap(game, unit.side, true);
          const detour = (order.detour && order.detour.length) ? order.detour : null;
          // 预警机（ownControl 档）：只能在**己方控制区域内**活动（v1.29）
          //   v1.41：非中美预警机同步放宽——空中侦察可进入未知区域，作战任务可前出到己方已侦查区域
          if (f.awacs && f.aew && f.aew.area === 'ownControl') {
            const ctl = inOwnControlArea(game, unit.side, order.targetHex);
            const scouted = airScoutedOps(game, unit.side) &&
              (mission === 'recon' || isDetectedBy(game, unit.side, order.targetHex));
            if (!ctl.ok && !scouted) {
              errs.push(f.name + ' 只能在己方控制区域内活动' +
                (airScoutedOps(game, unit.side) ? '（已侦查区域作战 / 未知区域侦察除外）' : ''));
            }
          } else if (dist > f.radius) {
            // v1.41：非中美空军——作战任务可前出到己方**已侦查区域**，侦察任务可进入**未知区域**
            const scouted = airScoutedOps(game, unit.side) &&
              (mission === 'recon' || isDetectedBy(game, unit.side, order.targetHex));
            if (!scouted) {
              errs.push('目标超出' + f.name + '作战圈层（' + airZoneName({ zone: f.zone }) + '，半径 ' + f.radius + ' hex）' +
                (airScoutedOps(game, unit.side) ? '，且不在己方已侦查区域内（仅侦察任务可进入未知区域）' : ''));
            }
          }
            if (detour) {
              if (detour.length > f.radius + K.AIR.detourAllowance) errs.push('绕飞路径过长（上限 ' + (f.radius + K.AIR.detourAllowance) + ' hex）');
              for (const h of detour) {
                if (detected.has(h.q + ',' + h.r)) { errs.push('绕飞路径穿过已知敌方防空区'); break; }
                const blocker = unitAt(game, h.q, h.r);
                if (blocker && blocker.side !== unit.side) { errs.push('绕飞路径被敌方单位占据'); break; }
              }
            } else if (detected.has(order.targetHex.q + ',' + order.targetHex.r) && !order.forceEntry && !order.standOff) {
              errs.push('目标位于已知敌方防空区，需确认强行突入或改用防区外投弹');
            }
            const pathLen = detour ? detour.length : dist;
            const fuelCost = Math.ceil(pathLen * 2 * K.AIR.fuelPerHex * (f.fuelFactor || 1));
            if (fuelCost > b.fuel) errs.push('基地油料不足：需 ' + fuelCost + '，现有 ' + b.fuel);
        }
      }
    }
    if (order.order === 'O13') {      if (unit.form !== 'C') { errs.push('天基调度仅限火力节点下达'); return errs; }
      if (unit.nodeState !== 'ready') errs.push(unit.name + ' 尚未完成部署');
      if (unit.nodeRounds <= 0) errs.push(unit.name + ' 弹药已打空');
      if (order.sub === 'ASAT') {
        if (unit.uid !== K.SPACE.asatNodeUid) errs.push('仅战术弹道导弹连具备反卫星打击能力');
        if ((game.asatCharges[unit.side] || 0) <= 0) errs.push('本方反卫星打击次数已用尽');
        if (game.spaceProgramIntel[unit.side] < K.SPACE.programIntelForDetection) errs.push('尚未探测到敌方天基计划，无法盲反卫');
        const t = spaceCardById(game, order.targetCardId);
        if (!t) errs.push('未指定反卫目标');
        else if (t.side === unit.side) errs.push('不能反制己方天基能力');
        else if (!cardActive(t)) errs.push('该目标已处于瘫痪状态');
      } else if (order.sub === 'SET_ANCHOR') {
        const c = spaceCardById(game, order.cardId);
        if (!c) errs.push('未指定能力卡');
        else if (c.side !== unit.side) errs.push('只能调度己方能力卡');
        else if (!order.anchorHex) errs.push('未指定新的覆盖锚点');
        else if (!game.map.cells.has(order.anchorHex.q + ',' + order.anchorHex.r)) errs.push('锚点不在地图内');
      } else {
        errs.push('未指定天基调度子动作');
      }
    }
    if (order.order === 'O16') {
      const rs = K.ROCKET_SUPPORT;
      if (!rocketHasSupport(game, unit.side)) errs.push('该阵营未编设战略火箭军支援');
      if (unit.uid !== rs.callerUid) errs.push('仅指挥所可呼叫战略火箭军支援');
      if (rocketHasSupport(game, unit.side) && unit.uid === rs.callerUid) {
        const st = rocketState(game, unit.side);
        if (unit.orders.some(o => o.order === 'O16')) errs.push('本回合已呼叫战略火箭军支援');
        else if (unit.orders.some(o => ORDERS[o.order] && ORDERS[o.order].active)) errs.push('本回合已下达主动指令，不能再呼叫战略火箭军支援');
        if (st.left <= 0) errs.push('战略火箭军支援次数已用尽');
        else if (game.turn < (st.readyTurn || 0)) errs.push('战略火箭军支援冷却中（剩余 ' + (st.readyTurn - game.turn) + ' 回合）');
        if (!commandChainState(game, unit.side).up) errs.push('指挥链中断，无法呼叫战略火箭军支援');
      }
      if (!order.targetHex) errs.push('未指定打击目标区域');
      else if (!game.map.cells.has(order.targetHex.q + ',' + order.targetHex.r)) errs.push('打击目标区域不在地图内');
      else if (rocketHasSupport(game, unit.side) && unit.uid === rs.callerUid) {
        const tchain = rocketChainState(game, unit.side, order.targetHex);
        if (tchain === 'no_recon') errs.push('目标区域未完成侦察：需目标区半径 ' + rs.blast + ' 内存在已侦察的敌方地面单位');
      }
    }
    // ── O17 烟幕（v1.48 · A6/J）：炮兵 / 工兵投放，遮挡视线并遮蔽区内目标 ──
    if (order.order === 'O17') {
      if (!smokeCapable(unit)) errs.push(unit.name + ' 不具备发烟能力（仅炮兵 / 工兵可投放烟幕）');
      if (!order.targetHex) errs.push('未指定烟幕投放区域');
      else if (!game.map.cells.has(hkey(order.targetHex.q, order.targetHex.r))) errs.push('烟幕投放区不在地图内');
      else {
        const d = hdist(unit, order.targetHex);
        if (unit.role === 'engineer') {
          if (d > K.SMOKE.engineerRadius) errs.push('工兵只能在自身相邻 ' + K.SMOKE.engineerRadius + ' 格投放烟幕（发烟手榴弹）');
        } else {
          const rng = indirectRange(game, unit);
          if (d > rng) errs.push('烟幕投放区超出烟幕炮射程（' + rng + ' hex）');
          else if (unit.ammo < AMMO_COST.indirect) errs.push('弹药不足（发烟需 ' + AMMO_COST.indirect + '）');
        }
      }
    }
    if (order.order === 'O12') {
      if (unit.form !== 'C') { errs.push('火力节点打击仅限形态 C 节点'); return errs; }
      if (unit.nodeState === 'deploying') errs.push(unit.name + '仍在部署中（剩余 ' + unit.nodeDeployLeft + ' 回合）');
      if (unit.nodeState === 'empty') errs.push(unit.name + '弹药已打空（' + unit.nodeReloadLeft + ' 回合后补充）');
      if (unit.nodeState === 'reloading') errs.push(unit.name + '正在装填（剩余 ' + unit.nodeReloadLeft + ' 回合）');
      if (unit.nodeState === 'destroyed') errs.push(unit.name + '已被摧毁');
      if (unit.nodeRounds <= 0) errs.push(unit.name + '弹药已打空');
      if (!order.targetHex) errs.push('未指定目标区域');
      else {
        const d = hdist(unit, order.targetHex);
        // 射程判定用**有效射程**：精度链闭合时拿打击链纵深（《04》§16.9）
        const chain = nodeChainState(game, unit.side, order.targetHex);
        const eff = nodeEffectiveRange(unit, chain);
        if (d > eff) errs.push('目标区域超出' + unit.name + '射程（' + eff + '）');
      }
      // 打后撤：英法强制（《03》§19.2.5 / 《04》§17.3）
      const forced = K.NODE_FORCED_DISENGAGE.indexOf(unit.faction) >= 0;
      if (forced && !order.disengage) errs.push(unit.name + '必须下达「打后撤」机动指令');
      if (order.disengage) {
        if (!order.disengage.path || !order.disengage.path.length) errs.push('打后撤未指定机动路径');
        else {
          const cost = pathCost(game.map, order.disengage.path);
          if (cost > unit.nodeMp) errs.push('打后撤机动值不足：需要 ' + cost + '，仅有 ' + unit.nodeMp);
          const dg = occupancyGroupOf(game, unit);
          for (let i = 0; i < order.disengage.path.length; i++) {
            const step = order.disengage.path[i];
            const blocker = foreignOccupant(game, step.q, step.r, dg);
            if (blocker) { errs.push('打后撤路径被 ' + blocker.name + ' 占据（单位不可重叠）'); break; }
            const prev = i === 0 ? unit : order.disengage.path[i - 1];
            if (hdist(prev, step) !== 1) { errs.push('打后撤路径不连续'); break; }
            if (i < order.disengage.path.length - 1 && inZoc(game, unit.side === 'A' ? 'B' : 'A', step)) {
              errs.push('打后撤路径穿越敌方控制区（ZOC）：进入 (' + step.q + ',' + step.r + ') 后必须停止');
              break;
            }
          }
        }
      }
    }
    return errs;
  }

  /* =========================================================================
   * 10. 指令提交
   * ====================================================================== */
  function submitOrder(game, unitId, order) {
    const u = unitById(game, unitId);
    if (!u) return { ok: false, errors: ['单位不存在'] };
    const errs = validateOrder(game, u, order);
    if (errs.length) return { ok: false, errors: errs };
    // 覆盖同类型的既有指令（O11 空袭、O14 战场遮断例外：可同时存在多条）
    if (order.order !== 'O11' && order.order !== 'O14') u.orders = u.orders.filter(o => o.order !== order.order);
    const rec = Object.assign({ unitId: u.id, side: u.side }, order);
    // 记录目标提交时的位置：节点移动后，敌方的旧坐标打击应判为 NO_OP(target_moved)（《03》§19.2.4）
    if (order.targetId) {
      const t = unitById(game, order.targetId);
      if (t) rec.targetPos = { q: t.q, r: t.r };
    }
    if (order.order === 'O11' && u.airBase) {
      const f = formationById(game, order.formationId);
      const b = u.airBase;
      const dist = hdist(u, order.targetHex);
      const pathLen = (order.detour && order.detour.length) ? order.detour.length : dist;
      b.wavesReady = Math.max(0, b.wavesReady - 1);
      b.fuel = Math.max(0, b.fuel - Math.ceil(pathLen * 2 * K.AIR.fuelPerHex * (f.fuelFactor || 1)));
      if (f) f.waveCount++;
    }
    if (order.order === 'O13' && u.form === 'C') {
      // 反卫星消耗节点 1 发（与 O12 同口径：提交即扣）
      u.nodeRounds = Math.max(0, u.nodeRounds - 1);
      if (u.nodeRounds === 0) { u.nodeState = 'empty'; u.nodeReloadLeft = K.NODE_RELOAD_BY_UID[u.uid] || K.NODE_RELOAD_TURNS; }
    }
    if (order.order === 'O12') {
      // 发数在提交时扣除，撤令不返还（《03》§19.2.3）
      u.nodeRounds = Math.max(0, u.nodeRounds - 1);
      if (u.nodeRounds === 0) { u.nodeState = 'empty'; u.nodeReloadLeft = K.NODE_RELOAD_BY_UID[u.uid] || K.NODE_RELOAD_TURNS; }
    }
    if (order.order === 'O16' && u.uid === K.ROCKET_SUPPORT.callerUid) {
      // 次数与冷却在提交时扣除（与 O12 同口径：提交即扣，撤销不返还）；标记已扣，结算时不再重复扣减
      rocketConsumeCharge(game, u.side, order.targetHex);
      rec.rocketCharged = true;
    }
    if (order.order === 'O14') {
      // 战场遮断区在下达指令时即建立，结算阶段起每回合轰炸（《04》§16.14）
      if (!game.interdictions) game.interdictions = [];
      // 同一位置只允许一块遮断区：换基地重划也只更新同一块，不产生重复区
      const exist = game.interdictions.find(z => z.side === u.side && z.q === order.targetHex.q && z.r === order.targetHex.r);
      if (exist) {
        exist.turn = game.turn; exist.announced = false; exist.baseId = u.id;
      } else {
        game.interdictions.push({
          id: 'IZ' + (game.nextInterdictionId++), side: u.side, baseId: u.id,
          q: order.targetHex.q, r: order.targetHex.r, turn: game.turn, announced: false
        });
      }
    }
    // v1.45 命令延迟：主动指令按指挥链梯度标记延迟 / 降级（自动托管指令不延迟）
    const od = ORDERS[order.order];
    if (od && od.active && !order.auto) {
      const link = commandLinkFor(game, u);
      rec.cmdDelay = link.delay;
      rec.cmdDegraded = link.degraded;
      rec.cmdReason = link.reason;
      if (link.delay > 0) rec.delayLeft = link.delay;
    }
    u.orders.push(rec);
    return { ok: true, errors: [] };
  }
  function clearOrders(game, side) {
    for (const u of aliveUnits(game, side)) u.orders = [];
  }

  /* =========================================================================
   * 11. 回合结算
   * ====================================================================== */
  /* -------------------------------------------------------------------------
   * 自动托管（v1.33 操作简化）
   *   ① 自动侦察：侦察 / 无人机 / 空中突击单位每回合自动向最近的未控据点方向前探，
   *      沿路径每步扫描半径 2 格（免费、无需下令）；情报 +1 且当回合不衰减。
   *   ② 自动兜底指令：回合结束时，本回合没有任何指令的单位按兵种自动补齐：
   *      - 补给基地：投送范围内、指挥链内弹药 ≤70 的最缺弹药友军 → 紧急补给 +30（1 CP）
   *      - 电子战载体：视野内 ≥2 个已知敌群 → 区域电子压制（1 CP）
   *      - 工兵排：当前格未筑垒 → 自动构筑工事（免费）
   *      - 其余单位 → 自动防御姿态（免费）
   *   所有这些行为对玩家与 AI 完全对称，并在界面右侧显示「待机自动」提示。
   * ---------------------------------------------------------------------- */
  function isAutoReconUnit(u) {
    if (!u || !u.proto || u.form === 'C' || u.role === 'airbase') return false;
    return ['recon', 'uav', 'drone', 'air_assault'].indexOf(u.role) >= 0;
  }
  /** 自动侦察路径：优先最近的「未占领 / 敌方控制」据点，返回本回合前探前缀（最多 3 格、预算 4 MP） */
  function autoReconPath(game, u) {
    const budget = Math.min(ewMoveBudget(game, u), K.AUTO_RECON_MP);
    if (budget <= 0) return [];
    const vps = (game.scenario.vps || []).slice().sort((a, b) => {
      const ao = a.owner === u.side ? 1 : 0, bo = b.owner === u.side ? 1 : 0;
      if (ao !== bo) return ao - bo;
      return hdist(u, a) - hdist(u, b);
    });
    const flat = moveIsFlat(u, false);
    for (const vp of vps) {
      if (hdist(u, vp) < 1) continue;
      // v1.48：自动侦察前出与玩家机动同口径（不可重叠 + 控制区锁定）
      const plan = planPath(game, u, vp, Math.max(u.mob * 8, budget * 3), flat);
      const route = plan.path;
      if (!route || !route.length) continue;
      const step = [];
      let cost = 0;
      for (const h of route) {
        if (step.length >= K.AUTO_RECON_STEPS) break;
        const c = flat ? K.FORCE_MOVE_MP : TERRAIN[cellTerrainId(game.map, h)].mp;
        if (cost + c > budget) break;
        cost += c; step.push(h);
      }
      if (step.length) return step;
    }
    return [];
  }
  /** 评分用累计器（不影响规则）：地面单位弹药消耗 */
  function spendAmmo(game, u, amount) {
    const st = game && game.stats;
    if (!st || !st.ammoSpent || !(amount > 0)) return;
    st.ammoSpent[u.side] = (st.ammoSpent[u.side] || 0) + amount;
  }

  /** 前出侦察的暴露判定（v1.45）：落入敌方视野或直瞄射程 → 行踪暴露
   *  v1.46：支持传入候选位置，供自动托管预案在单位真正前出前预演暴露风险 */
  function reconExposureAt(game, u, pos) {
    const at = pos || u;
    const foe = u.side === 'A' ? 'B' : 'A';
    for (const e of aliveUnits(game, foe)) {
      if (e.form === 'C' || e.role === 'airbase') continue;
      const d = hdist(e, at);
      if (d <= effectiveVision(game, e)) return { exposed: true, by: e, reason: '进入敌方视野' };
      if (e.direct > 0 && d <= directRange(game, e)) return { exposed: true, by: e, reason: '进入敌方直瞄射程' };
    }
    return { exposed: false };
  }
  function autoReconPhase(game, events) {
    for (const side of ['A', 'B']) {
      const foe = side === 'A' ? 'B' : 'A';
      for (const u of aliveUnits(game, side)) {
        if (!isAutoReconUnit(u) || ewStatus(game, u).tier === 'heavy') continue;
        // v1.45 侦察落地：未主动下令的侦察单位真实前出（耗 MP / 弹药，可能暴露）；
        // 已主动下令（机动 / 打击 / 防御）的单位不自动前出，仅就地扫描。
        const hasActive = u.orders.some(o => ORDERS[o.order] && ORDERS[o.order].active);
        let path = [];
        let moved = false;
        let moveCost = 0;
        let ammoCost = 0;
        if (!hasActive && K.AUTO_RECON_MOVE && K.AUTO_RECON_MOVE_ROLES.indexOf(u.role) >= 0) {
          path = autoReconPath(game, u);
          if (path.length) {
            const from = { q: u.q, r: u.r };
            const flat = moveIsFlat(u, false);
            moveCost = pathCost(game.map, path, flat);
            const last = path[path.length - 1];
            u.q = last.q; u.r = last.r;
            u.reconMovedTurn = game.turn;
            moved = true;
            if (!isAirAssaultUnit(u)) {
              ammoCost = Math.min(u.ammo, moveCost * K.AMMO_MOVE_PER_MP);
              spendAmmo(game, u, ammoCost);
              u.ammo = Math.max(0, u.ammo - ammoCost);
            }
            events.push({
              type: 'recon_move', side: side, unit: u.id, from: from, to: { q: last.q, r: last.r },
              path: path.slice(), cost: moveCost, ammoCost: ammoCost,
              text: u.name + ' 前出侦察至 (' + last.q + ',' + last.r + ')，机动 ' + moveCost + ' MP' + (ammoCost ? '、耗弹 ' + ammoCost : '')
            });
          }
        }
        const steps = moved ? path : [{ q: u.q, r: u.r }];
        const foundIds = new Set();
        const own = game.exploredBy && game.exploredBy[side];
        for (const step of steps) {
          for (const h of hrings(step, K.AUTO_RECON_RADIUS)) {
            const k = hkey(h.q, h.r);
            game.explored.add(k);
            if (own) own.add(k);
          }
          for (const e of aliveUnits(game, foe)) {
            if (hdist(e, step) > K.AUTO_RECON_RADIUS) continue;
            const before = intelOf(game, side, e.id);
            const after = Math.min(K.INTEL_MAX, before + 1);
            if (after > before) {
              setIntel(game, side, e.id, after);
              game.contactTurn.set(side + ':' + e.id, game.turn);
              foundIds.add(e.id);
            }
          }
        }
        // 风险：前出后落入敌方视野 / 直瞄射程 → 暴露行踪，敌方获得 L2 情报
        if (moved) {
          const ex = reconExposureAt(game, u);
          if (ex.exposed) {
            u.exposed = true;
            u.heat = (u.heat || 0) + 1;
            const before = intelOf(game, foe, u.id);
            if (before < 2) setIntel(game, foe, u.id, 2);
            game.contactTurn.set(foe + ':' + u.id, game.turn);
            events.push({
              type: 'recon_exposed', side: side, unit: u.id, by: ex.by.id, level: intelOf(game, foe, u.id),
              text: u.name + ' 前出侦察行踪暴露（' + ex.reason + '：' + ex.by.name + '），敌方掌握其情报 L' + intelOf(game, foe, u.id), key: true
            });
          }
        }
        if (foundIds.size) {
          const dest = { q: u.q, r: u.r };
          events.push({
            type: 'recon', side: side, unit: u.id, auto: true, found: foundIds.size, path: path,
            text: u.name + ' 前出侦察至 (' + dest.q + ',' + dest.r + ') 地域，更新 ' + foundIds.size + ' 个对方目标情报', key: true
          });
        }
      }
    }
  }
  /** 自动兜底指令：为指定方所有本回合尚未下令的单位生成 auto:true 的内部指令 */
  /** 交战规则 ROE（v1.45） */
  function roeOf(u) { return (u && u.roe && K.ROE_OPTIONS[u.roe]) ? u.roe : 'hold'; }
  function setRoe(game, unitId, roe) {
    const u = unitById(game, unitId);
    if (!u || !u.alive) return { ok: false, error: '单位不存在' };
    if (!K.ROE_OPTIONS[roe]) return { ok: false, error: '未知交战规则' };
    u.roe = roe;
    return { ok: true, roe: roe };
  }
  function isHighValueTarget(u) {
    return !!(u && (u.proto.armor || u.proto.art || u.role === 'hq' || u.uid === 'U14' || u.proto.aa || u.role === 'logistics' || (u.proto && u.proto.ewCarrier)));
  }
  /** ROE 自动交战：为待机单位挑选符合交战纪律的最佳可见目标 */
  function pickRoeTarget(game, u, foe) {
    const roe = roeOf(u);
    if (roe === 'hold') return null;
    if (!u.proto || (u.direct <= 0 && u.indirect <= 0)) return null;
    if ((u.forcedRest || 0) > 0 || isSuppressed(u)) return null;
    if (u.ammo <= 0) return null;
    if (u.proto.deploy > 0 && u.deployLeft > 0) return null;
    let best = null;
    for (const e of aliveUnits(game, foe)) {
      const lv = intelOf(game, u.side, e.id);
      if (lv < 2) continue;
      if (roe === 'l3' && lv < 3) continue;
      if (roe === 'armor' && !isHighValueTarget(e)) continue;
      const pos = intelTargetPos(game, u.side, e);
      if (roe === 'return' && !(u.lastHitTurn >= game.turn - 1 || hdist(u, pos) <= 3)) continue;
      // v1.48：自动交战只在「目标弧」内触发（与警戒射击同一纪律口径）
      if (!inTargetArc(u, pos)) continue;
      // 选择射界可行且不违反弹药/情报约束的射击方式
      const tryKinds = [];
      if (u.direct > 0 && hdist(u, pos) <= directRange(game, u) && hasLOS(game.map, u, pos)) tryKinds.push('direct');
      if (u.indirect > 0 && hdist(u, pos) <= indirectRange(game, u)) tryKinds.push('indirect');
      for (const kind of tryKinds) {
        const order = { order: 'O03', targetId: e.id, mode: kind, auto: true, roeAuto: true };
        if (validateOrder(game, u, order).length) continue;
        const calc = computeShot(game, u, e, kind);
        const score = calc.H * calc.ED * (1 + (e.tier || 4) * 0.1) * (isHighValueTarget(e) ? 1.2 : 1);
        if (!best || score > best.score) best = { target: e, kind: kind, score: score };
        break;
      }
    }
    return best;
  }
  function autoFallbackOrders(game, side) {
    const out = [];
    const cpAvail = () => cpPool(game, side) - cpSpent(game, side) - out.reduce((s, o) => s + (ORDERS[o.order] ? ORDERS[o.order].cp : 0), 0);
    const foe = side === 'A' ? 'B' : 'A';
    for (const u of aliveUnits(game, side)) {
      if (u.role === 'airbase' || u.form === 'C') continue;
      if (u.orders.length) continue;
      // v1.45：ROE 自动交战（待机单位按交战规则自动开火）
      if (roeOf(u) !== 'hold') {
        const pick = pickRoeTarget(game, u, foe);
        if (pick) { out.push({ unitId: u.id, order: 'O03', targetId: pick.target.id, mode: pick.kind, auto: true, roeAuto: true }); continue; }
      }
      const heavy = ewStatus(game, u).tier === 'heavy';
      if (u.role === 'logistics' && baseLinkedToHQ(game, u) && cpAvail() >= ORDERS.O09.cp) {
        const cands = aliveUnits(game, side)
          .filter(x => x.id !== u.id && x.form !== 'C' && !isAirAssaultUnit(x) &&
            x.ammo < x.ammoMax && x.ammo <= K.SUPPLY.threshold &&
            inCommandChain(game, x) && supplyDelivery(game, u, x).ok &&
            supplyBaseEfficiency(game, u) > 0)
          .sort((a, b) => a.ammo - b.ammo);
        if (cands.length) { out.push({ unitId: u.id, order: 'O09', targetId: cands[0].id, auto: true }); continue; }
      }
      if (u.proto && u.proto.ewCarrier && !heavy && cpAvail() >= ORDERS.O06.cp) {
        const ewF = K.EW_FORCE[factionOf(game, side).id];
        const vr = Math.ceil(effectiveVision(game, u));
        const inVis = aliveUnits(game, foe).filter(e => intelOf(game, side, e.id) >= 2 && hdist(u, intelTargetPos(game, side, e)) <= vr);
        if (ewF && ewF.power && inVis.length >= 2) {
          let cq = 0, cr = 0;
          inVis.forEach(e => { const p = intelTargetPos(game, side, e); cq += p.q; cr += p.r; });
          const center = { q: Math.round(cq / inVis.length), r: Math.round(cr / inVis.length) };
          const p0 = intelTargetPos(game, side, inVis[0]);
          const target = hdist(u, center) <= vr ? center : { q: p0.q, r: p0.r };
          out.push({ unitId: u.id, order: 'O06', sub: 'EW', targetHex: target, auto: true });
          continue;
        }
      }
      if (u.uid === 'U13' && !heavy) {
        const cell = game.map.cells.get(hkey(u.q, u.r));
        if (cell && !cell.fortified) { out.push({ unitId: u.id, order: 'O05', targetId: u.id, auto: true }); continue; }
      }
      out.push({ unitId: u.id, order: 'O02', auto: true });
    }
    return out;
  }
  /** 给界面/测试用的自动行为说明（按兵种返回一行可读文案） */
  function autoDutyLabel(game, u) {
    if (!u) return '';
    if (u.role === 'airbase') return '空军半自动推荐';
    if (u.form === 'C') return '待机自动防御';
    const parts = [];
    if (isAutoReconUnit(u)) parts.push('自动侦察（前出移动耗 MP/弹药、可能暴露，扫描半径 ' + K.AUTO_RECON_RADIUS + '）');
    if (isDefendingUnit(u)) parts.push('防御姿态含警戒射击（每回合 1 次、耗弹）');
    if (u.role === 'logistics') parts.push('自动投送补给 · 待机自动紧急补给（1 CP）');
    else if (u.proto && u.proto.ewCarrier) parts.push('待机自动电子压制（1 CP）');
    else if (u.uid === 'U13') parts.push('待机自动筑垒（免费）');
    if (roeOf(u) !== 'hold') parts.push('交战规则：' + K.ROE_OPTIONS[roeOf(u)].name);
    parts.push('待机自动防御（免费，含警戒射击）');
    return parts.join(' · ');
  }
  /** 自动托管预案（v1.46 · B8）：**只读**推演「若现在结束回合，自动托管会做什么、花多少 CP、
   *  哪些单位会自行前出以及是否会暴露」，供右栏与战报把黑箱变成可读账单。
   *  与 autoFallbackOrders / autoReconPhase 使用同一套判定函数，不修改任何游戏状态。 */
  function autoPlan(game, side) {
    const items = [];
    for (const o of autoFallbackOrders(game, side)) {
      const u = unitById(game, o.unitId);
      const od = ORDERS[o.order] || { name: o.order, cp: 0 };
      const it = {
        unitId: o.unitId, unitName: u ? u.name : ('#' + o.unitId),
        order: o.order, orderName: od.name, cp: od.cp || 0, scope: 'order', kind: 'defend',
        targetId: o.targetId, targetHex: o.targetHex ? { q: o.targetHex.q, r: o.targetHex.r } : null,
        roeAuto: !!o.roeAuto
      };
      if (o.order === 'O09') {
        const t = unitById(game, o.targetId);
        it.kind = 'resupply';
        it.targetName = t ? t.name : '';
        it.text = '紧急补给 → ' + (t ? t.name : '友军') + '（' + it.cp + ' CP）';
      } else if (o.order === 'O06') {
        it.kind = 'ew';
        it.targetHex = o.targetHex ? { q: o.targetHex.q, r: o.targetHex.r } : null;
        it.text = '区域电子压制 → ' + (it.targetHex ? '(' + it.targetHex.q + ',' + it.targetHex.r + ')' : '敌群') + '（' + it.cp + ' CP）';
      } else if (o.order === 'O05') {
        it.kind = 'fortify';
        it.text = '自动筑垒（免费）';
      } else if (o.order === 'O03') {
        const t = unitById(game, o.targetId);
        it.kind = 'roe';
        it.targetName = t ? t.name : '';
        it.text = '交战规则自动开火 → ' + (t ? t.name : '目标') + '（免费）';
      } else {
        it.text = '待机自动防御（免费，含警戒射击）';
      }
      items.push(it);
    }
    // 前出侦察预案（v1.45 侦察落地）：提前告知前出距离、MP / 弹药开销与暴露风险
    const recon = [];
    for (const u of aliveUnits(game, side)) {
      if (!isAutoReconUnit(u)) continue;
      if (u.orders.some(o => ORDERS[o.order] && ORDERS[o.order].active)) continue;   // 已主动下令：只就地扫描
      if (ewStatus(game, u).tier === 'heavy') continue;
      const canMove = K.AUTO_RECON_MOVE && K.AUTO_RECON_MOVE_ROLES.indexOf(u.role) >= 0;
      const path = canMove ? autoReconPath(game, u) : [];
      const dest = path.length ? path[path.length - 1] : { q: u.q, r: u.r };
      const flat = moveIsFlat(u, false);
      const mp = path.length ? pathCost(game.map, path, flat) : 0;
      const ammo = (path.length && !isAirAssaultUnit(u)) ? Math.min(u.ammo, mp * K.AMMO_MOVE_PER_MP) : 0;
      const ex = path.length ? reconExposureAt(game, u, dest) : { exposed: false };
      recon.push({
        unitId: u.id, unitName: u.name, scope: 'recon', kind: 'recon',
        from: { q: u.q, r: u.r }, to: { q: dest.q, r: dest.r },
        steps: path.length, mp: mp, ammo: ammo,
        exposed: !!ex.exposed,
        exposureBy: ex.exposed ? ex.by.name : '',
        exposureReason: ex.exposed ? ex.reason : '',
        text: path.length
          ? ('前出至 (' + dest.q + ',' + dest.r + ')：' + path.length + ' 格 / ' + mp + ' MP' + (ammo ? '、耗弹 ' + ammo : '') +
             '，扫描半径 ' + K.AUTO_RECON_RADIUS + (ex.exposed ? '；将暴露于 ' + ex.by.name + '（' + ex.reason + '）' : '；未进入敌方视野'))
          : ('就地扫描半径 ' + K.AUTO_RECON_RADIUS + '（不移动、不耗弹）')
      });
    }
    const cpTotal = items.reduce((s, x) => s + (x.cp || 0), 0);
    const byKind = {};
    items.forEach(x => { byKind[x.kind] = (byKind[x.kind] || 0) + 1; });
    return {
      side: side, items: items, recon: recon,
      cpTotal: cpTotal, cpLeft: cpPool(game, side) - cpSpent(game, side),
      count: items.length, byKind: byKind
    };
  }

  /** 方位描述（v1.45，屏幕坐标：东=右、南=下） */
  function bearingLabel(from, to) {
    const dx = (to.q + to.r / 2) - (from.q + from.r / 2);
    const dy = to.r - from.r;
    if (Math.abs(dx) < 1e-6 && Math.abs(dy) < 1e-6) return '原地';
    const ang = Math.atan2(dy, dx) * 180 / Math.PI;
    const dirs = ['东', '东南', '南', '西南', '西', '西北', '北', '东北'];
    return dirs[Math.round(((ang + 360) % 360) / 45) % 8];
  }
  /** 敌方意图模糊提示（v1.45）：不做完全公开——按情报等级给出方向、距离区间与置信度，
   *  仅 L3 才给出具体据点坐标。 */
  function enemyIntentHints(game, side) {
    const foe = side === 'A' ? 'B' : 'A';
    const vps = game.scenario.vps || [];
    const out = [];
    for (const e of aliveUnits(game, foe)) {
      const lv = intelOf(game, side, e.id);
      if (lv < 1) continue;
      if (e.role === 'airbase' || e.form === 'C') continue;
      const pos = intelTargetPos(game, side, e) || { q: e.q, r: e.r };
      const onOwnVp = vps.find(v => v.owner === e.side && v.q === pos.q && v.r === pos.r);
      let nearestOur = null, nearD = 999;
      for (const a of aliveUnits(game, side)) {
        const d = hdist(pos, a);
        if (d < nearD) { nearD = d; nearestOur = a; }
      }
      let intent = 'advance', targetVp = null, dir = '—', dist = 0;
      if (onOwnVp && nearD > 3) {
        intent = 'hold'; targetVp = onOwnVp;
      } else if (nearD <= 3 && nearestOur) {
        intent = 'attack'; dir = bearingLabel(pos, nearestOur); dist = nearD;
      } else {
        const cands = vps.filter(v => v.owner !== e.side).sort((a, b) => hdist(pos, a) - hdist(pos, b));
        targetVp = cands[0] || null;
        const aim = targetVp || nearestOur;
        if (aim) { dir = bearingLabel(pos, aim); dist = hdist(pos, aim); }
      }
      const band = dist <= 3 ? '近（≤3 格）' : dist <= 8 ? '中（4–8 格）' : '远（>8 格）';
      const etaLo = Math.max(1, Math.floor(dist / Math.max(1, e.mob || 2)));
      const etaHi = etaLo + 1;
      const confidence = lv >= 3 ? '高' : lv === 2 ? '中' : '低';
      let text;
      if (intent === 'hold') {
        text = '疑似据守' + (lv >= 3 && targetVp ? ' ' + targetVp.id : '') + ' · 置信' + confidence;
      } else if (intent === 'attack') {
        text = '疑似向我方附近发起攻击（' + dir + '方向，' + band + '）· 置信' + confidence;
      } else if (lv === 1) {
        text = '疑似向' + dir + '方向机动（' + band + '），或就地据守 · 置信低';
      } else if (lv === 2) {
        text = '疑似向' + dir + '方向（' + (targetVp ? targetVp.id + '方向' : '我方纵深') + '）推进，预计 ' + etaLo + '~' + etaHi + ' 回合内接近 · 置信中';
      } else {
        text = '预计向' + (targetVp ? targetVp.id + '（' + targetVp.q + ',' + targetVp.r + '）' : dir + '方向') + '推进，' + etaLo + '~' + etaHi + ' 回合内接近 · 置信高';
      }
      out.push({
        unitId: e.id, unitName: e.name, level: lv, confidence: confidence, intent: intent,
        direction: dir, distanceBand: band, etaRange: [etaLo, etaHi],
        targetVpId: targetVp ? targetVp.id : null, text: text
      });
    }
    return out;
  }

  function resolveTurn(game) {
    const events = [];
    const turn = game.turn;

    // --- ① 情报阶段 ---
    const vision = refreshVisionIntel(game);
    autoReconPhase(game, events);      // v1.33：侦察单位自动前探扫描（无需手动 O04）
    spacePassPhase(game, events);
    for (const v of vision) events.push({ type: 'intel', side: v.side, unit: v.unit, level: v.level, text: '目视接触，确认对方目标' });

    // --- ①b 战场遮断轰炸：先于本回合指令结算，区内敌军无法靠机动脱离（《04》§16.14）---
    runInterdictions(game, events);

    // --- ② 收集双方指令（v1.45：按指挥链梯度处理命令延迟 / 降级）---
    const allOrders = [];
    const delayedNext = [];
    game._cmdDegraded = new Set();
    for (const u of game.units) {
      if (!u.alive || u.withdrawn) continue;
      for (const o of u.orders) {
        const od = ORDERS[o.order];
        if (od && od.active && o.delayLeft === undefined) {
          const link = commandLinkFor(game, u);
          o.cmdDelay = link.delay;
          o.cmdDegraded = link.degraded;
          o.cmdReason = link.reason;
          o.delayLeft = link.delay;
        }
        if (o.delayLeft > 0) {
          const was = o.delayLeft;
          o.delayLeft -= 1;
          delayedNext.push({ unitId: u.id, rec: o });
          events.push({
            type: 'cmd_delay', side: u.side, unit: u.id, order: o.order, delay: was, degraded: !!o.cmdDegraded,
            text: u.name + ' 的「' + (od ? od.name : o.order) + '」命令在途，受' + (o.cmdReason || '指挥链') + '影响，延迟至后续回合生效' + (o.cmdDegraded ? '（命令降级：命中 −' + Math.round(K.CMD_LINK.degradedHitPenalty * 100) + '%）' : ''),
            key: true
          });
          continue;
        }
        if (o.cmdDegraded) { u.cmdDegradedNow = true; game._cmdDegraded.add(u.id); }
        allOrders.push(o);
      }
    }
    // 锁定集火统计（v1.43）：同一目标本回合遭多少作战单位打击（含作战集群全体成员）
    const attackersByTarget = new Map();
    for (const o of allOrders) {
      if (o.order !== 'O03' || !o.targetId) continue;
      const su = unitById(game, o.unitId);
      if (!su || !su.alive) continue;
      if (!attackersByTarget.has(o.targetId)) attackersByTarget.set(o.targetId, new Set());
      attackersByTarget.get(o.targetId).add(su.id);
    }
    game._attackersByTarget = attackersByTarget;
    game._outnumberedApplied = new Set();
    // 结算优先级：类别序号升序；同类内按单位 id 升序（确定性）
    allOrders.sort((a, b) => {
      const ca = ORDERS[a.order].cat, cb = ORDERS[b.order].cat;
      if (ca !== cb) return ca - cb;
      return a.unitId - b.unitId;
    });

    // --- ③ 结算阶段 ---
    const clusterMoveAnnounced = new Set();
    const clusterFireResolved = new Set();
    for (const o of allOrders) {
      const u = unitById(game, o.unitId);
      if (!u || !u.alive || u.withdrawn) continue;
      if (o.order === 'O06') { doC2(game, u, o, events); }
      else if (o.order === 'O13') { doSpaceCommand(game, u, o, events); }
      else if (o.order === 'O11') { doAirSortie(game, u, o, events); }
      else if (o.order === 'O12') { doNodeFire(game, u, o, events); }
      else if (o.order === 'O16') { doRocketSupport(game, u, o, events); }
      else if (o.order === 'O03') {
        if (o.clusterAttack && o.clusterId) {
          // 集群打击：无论多少成员携带 O03，整队只结算一次合力射击（v1.33）
          if (clusterFireResolved.has(o.clusterId)) continue;
          clusterFireResolved.add(o.clusterId);
          const c = clusterById(game, o.clusterId);
          if (c) resolveClusterAttack(game, c, o, events);
        } else doFire(game, u, o, events);
      }
      else if (o.order === 'O05') { doEngineer(game, u, o, events); }
      else if (o.order === 'O17') { doSmoke(game, u, o, events); }
      else if (o.order === 'O09') { doResupply(game, u, o, events); }
      else if (o.order === 'O01') {
        if (o.clusterMove && o.clusterId && !clusterMoveAnnounced.has(o.clusterId)) {
          clusterMoveAnnounced.add(o.clusterId);
          const c = clusterById(game, o.clusterId);
          const last = o.path && o.path.length ? o.path[o.path.length - 1] : null;
          if (c && last) events.push({ type: 'cluster_move', side: c.side, cluster: c.id, to: { q: last.q, r: last.r }, text: '集群 ' + c.id + '（' + clusterStats(game, c).size + ' 个单位）机动至 (' + last.q + ',' + last.r + ')', key: true });
        }
        doMove(game, u, o, events);
      }
      else if (o.order === 'O02') { doHold(game, u, o, events); }
      else if (o.order === 'O14') { doInterdiction(game, u, o, events); }
      else if (o.order === 'O15') { doZoneDefend(game, u, o, events); }
    }
    pruneClusters(game, events);       // 阵亡后成员不足 2 人的集群自动解散

    // --- ④ 补员阶段 ---
    supplyPhase(game, events);
    moralePhase(game, events);
    fatiguePhase(game, events);        // v1.48：疲劳（A6/J）
    smokePhase(game, events);          // v1.48：烟幕计时与消散（A6/J）
    nodePhase(game, events);
    airPhase(game, events);
    spaceJamPhase(game, events);
    cpPhase(game, events);
    decayIntel(game);

    // --- 控制点归属 ---
    updateVP(game, events);

    // 指令按回合消费：《04》§4.2「每单位每回合 1 条主动指令」→ 回合结束后清空，
    // 否则单位一旦下达过某类指令，跨回合也无法再下达（《03》§2.6）
    // v1.45：在途（延迟）命令保留到后续回合执行
    for (const u of game.units) { u.orders = []; u.cmdDegradedNow = false; }
    for (const d of delayedNext) {
      const u = unitById(game, d.unitId);
      if (u && u.alive && !u.withdrawn) u.orders.push(d.rec);
    }

    // 胜负判定
    const result = checkEnd(game);
    // 回合计数：game.turn 是「下一回合号」（结算后自增），roundsPlayed 是「已打完的回合数」。
    // 二者分开是为了让战报与界面都能取到真实回合数，而不依赖 turn 的自增时机。
    game.turn++;
    game.roundsPlayed++;
    if (result) { game.result = result; events.push({ type: 'end', result }); }
    return { events, result };
  }

  /**
   * O12 火力节点打击（《03》§19.2）
   * 区域曲射 + 精度链降级 + 发射暴露 + 打后撤
   */
  function doNodeFire(game, node, o, events) {
    if (node.nodeState !== 'ready') {
      events.push({ type: 'node_fire_blocked', side: node.side, unit: node.id, text: node.name + ' 当前' + (NODE_STATE_LABEL[node.nodeState] || '状态异常') + '，无法实施火力打击' });
      return;
    }
    const target = o.targetHex;
    const chain = nodeChainState(game, node.side, target);
    const degraded = chain !== 'confirmed';
    const radius = nodeBlastRadius(node, chain);
    const mult = nodeDegradeMult(chain);
    const foe = node.side === 'A' ? 'B' : 'A';
    const inArea = aliveUnits(game, foe).filter(e => hdist(e, target) <= radius);
    const groundVictims = inArea.filter(e => !e.proto.air);   // 曲射对空中单位 NO_OP(arc_vs_air)
    const airSkipped = inArea.length - groundVictims.length;

    events.push({
      type: 'node_fire', side: node.side, unit: node.id, targetHex: target,
      from: { q: node.q, r: node.r },
      nodeUid: node.uid, weapon: node.proto.weapon || 'he',
      chain: chain, degraded: degraded, radius: radius, roundsLeft: node.nodeRounds,
      text: node.name + ' 对 (' + target.q + ',' + target.r + ') 地域实施火力突击' +
        (degraded ? '（目标坐标未确认，按散布射击实施，毁伤效能 ' + Math.round(mult * 100) + '%，覆盖半径 ' + radius + ' 格）' : '（目标坐标已确认，全效射击）')
    });

    let hits = 0;
    let intercepted = false;
    let adWarned = false;      // 依托天基预警：远程防空提前展开，弹道导弹命中期望减半
    // 导弹预警窗口（《03》§20.2.5）与天基拦截（§20.2.6，PIPE-2：插在命中判定之前）
    if (node.uid === 'U25') {
      const defender = node.side === 'A' ? 'B' : 'A';
      const mda = spaceCardsOf(game, defender).find(c => c.capabilityId === 'MDA' && cardCovers(c, node));
      if (mda) {
        game.spaceProgramIntel[defender] = Math.min(3, game.spaceProgramIntel[defender] + 1);
        setIntel(game, defender, node.id, 3);
        events.push({
          type: 'space_mda_warning', side: defender, card: mda.id, unit: node.id,
          windowRounds: K.SPACE.mdaWarningRounds,
          text: '天基导弹预警：侦测到 (' + node.q + ',' + node.r + ') 方向弹道导弹发射，预警窗口 ' + K.SPACE.mdaWarningRounds + ' 回合', key: true
        });
        // 依托天基预警（《04》§16.4）：预警让防御方远程防空提前展开 → 突防概率减半
        const sam = aliveUnits(game, defender).find(aa =>
          aa.uid === 'U29' && aa.proto.aa && aa.interceptAmmo > 0 && hdist(aa, target) <= adCoverageOf(aa));
        if (sam) {
          adWarned = true;
          events.push({
            type: 'ad_mda_warn', side: defender, unit: sam.id, card: mda.id,
            text: '依托天基预警：' + sam.name + ' 前出展开拦截，来袭弹道导弹命中概率减半', key: true
          });
        }
      }
      const sic = spaceCardsOf(game, defender).find(c => c.capabilityId === 'SPACE_INTERCEPT' && cardCovers(c, target) && c.interceptCharges > 0);
      if (sic) {
        const success = game.rng.next() < K.SPACE.interceptH;
        sic.interceptCharges = Math.max(0, sic.interceptCharges - 1);
        events.push({
          type: 'space_intercept', side: defender, card: sic.id, success: success, chargesLeft: sic.interceptCharges,
          text: '天基拦截：' + (success ? '拦截成功，来袭弹道导弹于大气层外被击毁' : '拦截失败，来袭弹道导弹继续突防'), key: success
        });
        intercepted = success;
      }
    }
    if (!intercepted) {
    for (const v of groundVictims) {
      const calc = computeShot(game, node, v, 'indirect');
      // 依托天基预警：命中期望减半（防御方远程防空提前展开）
      const H = adWarned ? calc.H * K.AD_MDA_HIT_MULT : calc.H;
      const roll = game.rng.next();
      const hit = roll < H;
      const damage = hit ? calc.ED * mult * (0.85 + game.rng.next() * 0.30) : 0;
      const tier0 = v.tier;
      if (hit) {
        hits++;
        applyDamage(game, v, damage, node, events, 'node');
        v.morale = clamp(v.morale + K.MORALE_HIT, 0, 100);
        game.contactTurn.set(node.side + ':' + v.id, game.turn);
        setIntel(game, node.side, v.id, 3);
        applySuppression(game, v, events, node, '火力节点打击');   // v1.45
      }
      const g = hitGrade(v, hit, tier0);
      events.push({
        type: 'node_hit', side: node.side, unit: node.id, target: v.id, targetName: v.name,
        to: { q: v.q, r: v.r },
        hit: hit, damage: Math.round(damage * 10) / 10, H: Math.round(H * 100) / 100,
        tierLoss: g.tierLoss, killed: g.killed, grade: g.grade,
        text: g.label
      });
    }
    }
    if (airSkipped > 0) {
      events.push({ type: 'node_noop', side: node.side, unit: node.id, reason: 'arc_vs_air', text: airSkipped + ' 个空中目标不受曲射火力打击，未纳入射击' });
    }
    if (degraded) {
      events.push({
        type: 'node_degraded', side: node.side, unit: node.id, reason: chain,
        text: '射击精度链缺环：' + (chain === 'no_recon' ? '无目标区侦察记录' : '目标坐标未确认') + '，按散布射击实施，毁伤效能 ' + Math.round(mult * 100) + '%'
      });
    }

    // 发射暴露：阵地位置暴露（《03》§19.2.4）
    node.nodeExposure = 'located';
    node.nodeFiredTurn = game.turn;
    setIntel(game, foe, node.id, Math.max(1, intelOf(game, foe, node.id)));
    events.push({ type: 'node_exposed', side: node.side, unit: node.id, text: node.name + ' 发射阵地暴露，对方已测定其坐标', key: true });

    // 打后撤：开火后立即机动（与开火同属一条主动指令）
    // 《03》§19.4：路径在结算时被敌方封锁 → 开火效果不受影响，节点留在原地并承受暴露惩罚
    if (o.disengage && o.disengage.path && o.disengage.path.length) {
      const from = { q: node.q, r: node.r };
      const blocked = o.disengage.path.some(step => {
        const e = unitAt(game, step.q, step.r);
        return e && e.side !== node.side;
      });
      if (blocked) {
        node.nodeStuck = true;
        events.push({ type: 'node_disengage_failed', side: node.side, unit: node.id, text: node.name + ' 撤收转移路线遭对方封锁，被迫留在原阵地，火力突击效果不受影响', key: true });
      } else {
        const last = o.disengage.path[o.disengage.path.length - 1];
        const cost = pathCost(game.map, o.disengage.path);
        node.q = last.q; node.r = last.r;
        node.nodeMp = Math.max(0, node.nodeMp - cost);
        node.nodeExposure = 'hidden';      // 新阵地位置未暴露
        node.nodeStuck = false;
        // 敌方对节点的坐标情报作废（旧坐标已失效）
        game.intel.set(foe + ':' + node.id, 0);
        events.push({ type: 'node_disengage', side: node.side, unit: node.id, from: from, to: { q: last.q, r: last.r }, text: node.name + ' 完成打后撤，转移至 (' + last.q + ',' + last.r + ')，原阵地坐标失效', key: true });
      }
    } else {
      node.nodeStuck = true;
      events.push({ type: 'node_stuck', side: node.side, unit: node.id, text: node.name + ' 未组织转移，阵地暴露状态将持续' });
    }
  }

  /**
   * O16 战略火箭军支援（v1.35）：种花家专属可呼叫战略导弹齐射
   *   指挥所下单（2 CP · 每局 3 次 · 冷却 2 回合）→ 3 发常规导弹逐发分配至目标区内
   *   已侦察（情报 ≥1）的敌方地面单位；精度链「坐标已确认」全额，「坐标未确认」散布 ×0.40。
   *   防守方可用 MDA 导弹预警 + U29 远程防空（命中期望减半）+ 天基拦截器（击落 1 发）反制。
   */
  function doRocketSupport(game, hq, o, events) {
    const rs = K.ROCKET_SUPPORT;
    const side = hq.side, foe = side === 'A' ? 'B' : 'A';
    const target = o.targetHex;
    if (!target) return;
    const st = rocketState(game, side);
    // 次数 / 冷却：正常路径（submitOrder）已在提交时扣除；直接写入 u.orders 的路径（测试钩子 / autoPlay）在此补扣
    if (!o.rocketCharged) {
      if (st.left <= 0 || game.turn < (st.readyTurn || 0)) {
        events.push({ type: 'rocket_support_blocked', side: side, unit: hq.id, text: hq.name + ' 呼叫战略火箭军支援未果：' + (st.left <= 0 ? '齐射次数已用尽' : '发射准备尚未完成，冷却中') });
        return;
      }
      rocketConsumeCharge(game, side, target);
    }
    const chain = rocketChainState(game, side, target);
    const degraded = chain !== 'confirmed';
    const mult = rocketMult(chain);
    const radius = rocketRadius(chain);
    const origin = rocketLaunchOrigin(game, side, target);
    const salvo = rs.rounds;
    // 目标区内的敌方单位：弹道导弹只打击地面目标；仅情报 ≥ reconIntel 的目标会被分配导弹
    const inArea = aliveUnits(game, foe).filter(e => hdist(e, target) <= radius);
    const airSkipped = inArea.filter(e => e.proto.air).length;
    const targets = inArea
      .filter(v => !v.proto.air && intelOf(game, side, v.id) >= rs.reconIntel)
      .sort((a, b) => (intelOf(game, side, b.id) - intelOf(game, side, a.id)) || (b.def - a.def) || (a.id - b.id));

    events.push({
      type: 'rocket_support', side: side, unit: hq.id, targetHex: target, from: origin,
      chain: chain, degraded: degraded, radius: radius, salvo: salvo, roundsLeft: st.left, weapon: 'cmissile',
      text: hq.name + ' 呼叫战略火箭军实施火力突击：' + salvo + ' 发常规弹道导弹齐射，目标区 (' + target.q + ',' + target.r + ')' +
        (degraded ? '（目标区坐标未确认，按散布射击实施，毁伤效能 ' + Math.round(mult * 100) + '%，覆盖半径 ' + radius + ' 格）' : '（目标坐标已确认，全效打击）'),
      key: true
    });

    // 呼叫暴露：指挥所无线电 / 数据链辐射被敌方测定
    setIntel(game, foe, hq.id, Math.max(rs.exposeIntel, intelOf(game, foe, hq.id)));
    events.push({ type: 'rocket_exposed', side: side, unit: hq.id, text: '呼叫辐射暴露：' + hq.name + ' 指挥位置遭对方测定', key: true });

    // 导弹防御：MDA 预警 → U29 依托预警提前展开（命中期望减半）→ 天基拦截器击落 1 发
    let adWarned = false, interceptedRounds = 0;
    const mda = spaceCardsOf(game, foe).find(c => c.capabilityId === 'MDA' && cardCovers(c, target));
    if (mda) {
      game.spaceProgramIntel[foe] = Math.min(3, game.spaceProgramIntel[foe] + 1);
      events.push({
        type: 'space_mda_warning', side: foe, card: mda.id, unit: hq.id, windowRounds: K.SPACE.mdaWarningRounds,
        text: '天基导弹预警：侦测到战略导弹齐射（目标 (' + target.q + ',' + target.r + ')），预警窗口 ' + K.SPACE.mdaWarningRounds + ' 回合', key: true
      });
      const sam = aliveUnits(game, foe).find(aa =>
        aa.uid === 'U29' && aa.proto.aa && aa.interceptAmmo > 0 && hdist(aa, target) <= adCoverageOf(aa));
      if (sam) {
        adWarned = true;
        events.push({
          type: 'ad_mda_warn', side: foe, unit: sam.id, card: mda.id,
          text: '依托天基预警：' + sam.name + ' 前出展开拦截，来袭战略导弹命中概率减半', key: true
        });
      }
    }
    const sic = spaceCardsOf(game, foe).find(c => c.capabilityId === 'SPACE_INTERCEPT' && cardCovers(c, target) && c.interceptCharges > 0);
    if (sic) {
      const success = game.rng.next() < K.SPACE.interceptH;
      sic.interceptCharges = Math.max(0, sic.interceptCharges - 1);
      if (success) interceptedRounds = 1;
      events.push({
        type: 'space_intercept', side: foe, card: sic.id, success: success, chargesLeft: sic.interceptCharges,
        text: '天基拦截：' + (success ? '拦截成功，击落 1 发来袭导弹' : '拦截失败，来袭导弹全部突防'), key: success
      });
    }

    const effectiveRounds = Math.max(0, salvo - interceptedRounds);
    const shooter = makeRocketShooter(game, side, target);
    if (!targets.length) {
      events.push({ type: 'rocket_noop', side: side, unit: hq.id, reason: 'no_target', text: '目标区内已无对方地面目标，齐射导弹全部落空' });
    } else {
      const assigned = new Map();
      let hits = 0, totalDamage = 0, fired = 0;
      for (let rd = 0; rd < effectiveRounds; rd++) {
        // 逐发分配：优先分配至已分配次数最少的存活目标（目标少于发数时叠加打击）
        let pick = null;
        for (const v of targets) {
          if (!v.alive) continue;
          const c = assigned.get(v.id) || 0;
          if (!pick || c < (assigned.get(pick.id) || 0)) pick = v;
        }
        if (!pick) break;
        assigned.set(pick.id, (assigned.get(pick.id) || 0) + 1);
        fired++;
        const calc = computeShot(game, shooter, pick, 'indirect');
        const H = adWarned ? calc.H * K.AD_MDA_HIT_MULT : calc.H;
        const hit = game.rng.next() < H;
        const damage = hit ? calc.ED * mult * (0.85 + game.rng.next() * 0.30) : 0;
        const tier0 = pick.tier;
        if (hit) {
          hits++; totalDamage += damage;
          applyDamage(game, pick, damage, shooter, events, 'rocket');
          pick.morale = clamp(pick.morale + K.MORALE_HIT, 0, 100);
          game.contactTurn.set(side + ':' + pick.id, game.turn);
          setIntel(game, side, pick.id, 3);
          applySuppression(game, pick, events, shooter, '火箭军火力突击');   // v1.45
        }
        const g = hitGrade(pick, hit, tier0);
        events.push({
          type: 'rocket_hit', side: side, unit: hq.id, target: pick.id, targetName: pick.name, to: { q: pick.q, r: pick.r },
          round: rd + 1, hit: hit, damage: Math.round(damage * 10) / 10, H: Math.round(H * 100) / 100,
          tierLoss: g.tierLoss, killed: g.killed, grade: g.grade,
          text: '第 ' + (rd + 1) + ' 发：' + g.label
        });
      }
      events.push({
        type: 'rocket_summary', side: side, unit: hq.id, fired: fired, hits: hits, damage: Math.round(totalDamage * 10) / 10,
        text: '战略火箭军齐射结束：共 ' + fired + ' 发导弹落地，' + hits + ' 发命中目标'
      });
    }
    if (airSkipped > 0) {
      events.push({ type: 'rocket_noop', side: side, unit: hq.id, reason: 'arc_vs_air', text: airSkipped + ' 个空中目标不受弹道导弹打击，未纳入射击' });
    }
    if (degraded) {
      events.push({
        type: 'rocket_degraded', side: side, unit: hq.id, reason: chain,
        text: '目标区坐标未确认（' + (chain === 'no_recon' ? '无侦察记录' : '坐标未确认') + '），按散布射击实施，毁伤效能 ' + Math.round(mult * 100) + '%，覆盖半径 ' + radius + ' 格'
      });
    }
  }

  /**
   * O11 空袭（《03》§18.2.2~§18.2.5）
   * 出击波次 → 拦截子判定（PIPE-1）→ 伤害落地
   */
  function doAirSortie(game, base, o, events) {
    const b = base.airBase;
    const f = formationById(game, o.formationId);
    if (!b || !f || f.state === 'lost') {
      events.push({ type: 'air_noop', side: base.side, unit: base.id, text: base.name + ' 无可用航空兵编队，空袭任务取消' });
      return;
    }
    const target = o.targetHex;
    const foe = base.side === 'A' ? 'B' : 'A';
    const sorties = b.sortiesPerWave;
    const mission = o.mission || 'strike';   // strike 精确轰炸 / recon 空中侦察 / ew 电子压制
    const standOff = !!o.standOff;            // 防区外投弹（不进敌方防空圈，完全不受拦截）

    // 威胁图在结算时重算：绕飞路径若已进入真实防空区 → 绕飞失效（《03》§18.4）
    const trueThreat = threatMap(game, base.side, false);
    const detour = (o.detour && o.detour.length) ? o.detour : null;
    let detourValid = true;
    if (detour) {
      for (const h of detour) if (trueThreat.has(h.q + ',' + h.r)) { detourValid = false; break; }
    }

    // 拦截子判定：覆盖目标 hex 的敌方防空单位（AIR-INT-1）
    // 隐身编队：敌方雷达难以稳定跟踪 → 等效拦截弹量大幅折减（《04》§16.11）
    const interceptors = aliveUnits(game, foe).filter(aa =>
      aa.proto.aa && aa.interceptAmmo > 0 && !(aa.suppressedTurns > 0) && hdist(aa, target) <= adCoverageOf(aa));
    const stealthMul = f.stealth ? K.AIR_STEALTH_INTERCEPT : 1;
    const ammoAvailable = standOff ? 0 : interceptors.reduce((s, aa) => s + aa.interceptAmmo * stealthMul, 0);
    let lostAd = 0;
    if (interceptors.length && !standOff) {
      const lossRatio = Math.min(1, ammoAvailable / sorties);
      lostAd = Math.ceil(sorties * lossRatio);
      for (const aa of interceptors) aa.interceptAmmo = Math.max(0, aa.interceptAmmo - K.AIR.interceptCostPerWave);
    }
    let lost = lostAd;
    // 制空权（v1.32）：敌方掌握制空权 → 额外损失；本方掌握 → 损失减免
    const sup = airSuperiority(game);
    let supNote = '';
    if (!standOff && sup.holder === foe) {
      const extra = Math.ceil(sorties * K.AIR_SUPERIORITY_LOSS);
      if (extra > 0) { lost = Math.min(sorties, lost + extra); supNote = '对方掌握制空权，编队额外损失 ' + extra + ' 架次'; }
    } else if (!standOff && sup.holder === base.side && lost > 0) {
      const cut = Math.min(lost, Math.ceil(sorties * K.AIR_SUPERIORITY_LOSS));
      lost -= cut; lostAd -= cut; supNote = '本方掌握制空权，编队损失减少 ' + cut + ' 架次';
    }
    // 预警机护航伴随（v1.32）：目标空域被敌方在位预警机覆盖且有护航机 → 护航机拦截
    let escortNote = '';
    if (!standOff && awacsCovers(game, foe, target) && awacsEscortOf(game, foe)) {
      const extra = Math.min(Math.max(0, sorties - lost), K.AIR_ESCORT_EXTRA_LOSS);
      if (extra > 0) { lost += extra; escortNote = '对方预警机引导护航战斗机实施拦截，编队损失 ' + extra + ' 架次'; }
    }
    let surviving = Math.max(0, sorties - lost);

    const missionName = (K.AIR_MISSION[mission] || {}).name || (mission === 'strike' ? '精确对地打击' : mission);
    events.push({
      type: 'air_sortie', side: base.side, unit: base.id, formation: f.id, targetHex: target,
      from: { q: base.q, r: base.r },
      path: detour && detour.length ? detour.slice() : null,
      sorties: sorties, lost: lost, detour: !!detour, detourValid: detourValid, mission: mission, standOff: standOff,
      text: base.name + ' 出动 ' + f.name + ' ' + sorties + ' 架次，对 (' + target.q + ',' + target.r + ') 地域执行' + missionName + '任务' +
        '（' + (standOff ? '防区外投弹' : (detour ? '绕飞突防' : '直线突入')) + (f.stealth ? '，隐身突防' : '') + '）'
    });
    if (supNote) events.push({ type: 'air_superiority', side: base.side, unit: base.id, formation: f.id, text: supNote, key: true });
    if (escortNote) events.push({ type: 'air_escort', side: foe, unit: base.id, formation: f.id, text: escortNote, key: true });
    if (lostAd > 0) {
      f.threatFlag = true;
      events.push({
        type: 'air_intercepted', side: base.side, unit: base.id, formation: f.id, lost: lostAd,
        text: f.name + ' 遭对方防空火力拦截，损失 ' + lostAd + ' 架次', key: true
      });
    } else if (lost > 0) {
      f.threatFlag = true;
    }
    if (surviving <= 0) {
      f.state = 'lost';
      events.push({ type: 'air_formation_lost', side: base.side, unit: base.id, formation: f.id, text: f.name + ' 全数损失，本次打击任务中止', key: true });
      return;
    }

    // ---- 制空巡逻（v1.32）：夺取目标空域制空权，与敌方编队空战，不对地打击 ----
    if (mission === 'airsuperiority') {
      const theirs = formationsOf(game, foe).filter(x => x.state !== 'lost');
      let myLoss = 0, theirLoss = 0, theirName = null;
      if (theirs.length) {
        const their = theirs.slice().sort((a, b2) => airKindInfo(b2).weight - airKindInfo(a).weight)[0];
        theirName = their.name;
        const myW = airKindInfo(f).weight;
        const theirW = airKindInfo(their).weight;
        const ratio = myW / Math.max(0.5, myW + theirW);          // 交换比按机型权重
        myLoss = Math.min(surviving, Math.max(0, Math.round(sorties * K.AIR_AIRCOMBAT_RATIO * (1 - ratio) * 2)));
        theirLoss = Math.min(their.sorties, Math.max(1, Math.round(their.sorties * K.AIR_AIRCOMBAT_RATIO * ratio * 2)));
        their.sortiesLeft = Math.max(0, their.sortiesLeft - theirLoss);
        if (their.sortiesLeft <= 0) {
          their.state = 'lost';
          events.push({ type: 'air_formation_lost', side: foe, unit: their.baseUnitId, formation: their.id, text: their.name + ' 在制空权争夺中全数损失', key: true });
        }
        surviving -= myLoss;
      }
      if (!game.airMarks) game.airMarks = [];
      game.airMarks.push({ q: target.q, r: target.r, turn: game.turn, myLoss: myLoss, theirLoss: theirLoss });
      events.push({
        type: 'air_combat', side: base.side, unit: base.id, formation: f.id, targetHex: target,
        myLoss: myLoss, theirLoss: theirLoss,
        text: '制空巡逻：' + (theirs.length
          ? ('与对方 ' + theirName + ' 发生空战，己方损失 ' + myLoss + ' 架次，对方损失 ' + theirLoss + ' 架次')
          : '目标空域无敌方航空兵活动，制空权得到巩固'), key: true
      });
      if (surviving <= 0) {
        f.state = 'lost';
        events.push({ type: 'air_formation_lost', side: base.side, unit: base.id, formation: f.id, text: f.name + ' 在空战中被击落，全数损失', key: true });
      } else if (lost > 0) {
        f.state = 'maintenance';
        f.maintTurnsLeft = K.AIR.maintenanceTurns;
        events.push({ type: 'air_maint_start', side: base.side, unit: base.id, formation: f.id, text: f.name + ' 战损，转入维护整备 ' + K.AIR.maintenanceTurns + ' 回合' });
      }
      return;
    }

    // ---- 空中侦察：目标区敌方单位情报提升（《04》§16.11）----
    if (mission === 'recon') {
      const recR = f.awacs && f.aew ? Math.max(K.AIR_RECON_RADIUS, Math.min(8, f.aew.detect)) : K.AIR_RECON_RADIUS;
      let boosted = 0;
      // v1.41：非中美空军的空中侦察会把目标区标记为已侦查，后续作战任务即可前出到该区域
      let revealed = 0;
      if (airScoutedOps(game, base.side)) {
        const own = game.exploredBy && game.exploredBy[base.side];
        for (const h of hrings(target, recR)) {
          const k = hkey(h.q, h.r);
          if (!game.map.cells.has(k) || (own && own.has(k))) continue;
          game.explored.add(k);
          if (own) own.add(k);
          revealed++;
        }
      }
      for (const v of aliveUnits(game, foe)) {
        if (hdist(v, target) > recR) continue;
        const before = intelOf(game, base.side, v.id);
        setIntel(game, base.side, v.id, Math.min(3, before + K.AIR_RECON_INTEL));
        if (intelOf(game, base.side, v.id) > before) {
          boosted++;
          // 侦察结果当回合不衰减（《04》§10.2 的「接触维持」口径）
          game.contactTurn.set(base.side + ':' + v.id, game.turn);
        }
      }
      events.push({
        type: 'air_recon', side: base.side, unit: base.id, formation: f.id, targetHex: target, boosted: boosted, radius: recR, revealed: revealed,
        text: '空中侦察：在半径 ' + recR + ' 格范围内更新 ' + boosted + ' 个对方目标情报' + (revealed ? '，新探明 ' + revealed + ' 格地域' : ''), key: true
      });
      return;
    }

    // ---- 预警机护航反制：压制/摧毁敌方防空，并与之交战（《04》§16.18）----
    if (mission === 'sead') {
      const aew = f.aew || {};
      const full = aew.sead === 'full';
      let hits = 0, paralyzed = 0;
      for (const aa of aliveUnits(game, foe)) {
        if (!aa.proto.aa) continue;
        if (hdist(aa, target) > adCoverageOf(aa)) continue;
        hits++;
        // 护航机对防空导弹阵地实施压制打击
        const dmg = (aew.escortAtk || 60) * (full ? 1 : 0.6);
        applyDamage(game, aa, dmg, { id: 'AWACS', name: aew.name || '预警机', side: base.side, proto: { weapon: 'standard', air: true } }, events, 'air_sortie');
        if (full) { aa.suppressedTurns = K.AIR_EW_SUPPRESS_ROUNDS; paralyzed++; }
        else { aa.adDegradedTurns = K.AIR_EW_SUPPRESS_ROUNDS; }
      }
      events.push({
        type: 'air_sead', side: base.side, unit: base.id, formation: f.id, targetHex: target, hits: hits, paralyzed: paralyzed,
        text: '护航反制：打击对方防空单位 ' + hits + ' 个' + (full ? ('，其中 ' + paralyzed + ' 个瘫痪 ' + K.AIR_EW_SUPPRESS_ROUNDS + ' 回合') : '，其防空覆盖范围减半，持续 ' + K.AIR_EW_SUPPRESS_ROUNDS + ' 回合'), key: true
      });
      // 护航机与敌方编队交战（预警机可在目标区直接反制敌方战机）
      const theirs = formationsOf(game, foe).filter(x => x.state !== 'lost' && hdist(x, target) <= 4);
      if (theirs.length) {
        const their = theirs[0];
        const myLoss = Math.min(surviving, 1);
        surviving -= myLoss;
        const theirLoss = Math.min(their.sorties, 1);
        their.sortiesLeft = Math.max(0, their.sortiesLeft - theirLoss);
        if (their.sortiesLeft <= 0) {
          their.state = 'lost';
          events.push({ type: 'air_formation_lost', side: foe, unit: their.baseUnitId, formation: their.id, text: their.name + ' 遭预警机引导的护航战斗机击落', key: true });
        }
        events.push({
          type: 'air_combat', side: base.side, unit: base.id, formation: f.id, targetHex: target, myLoss: myLoss, theirLoss: theirLoss,
          text: '护航空战：己方损失 ' + myLoss + ' 架次，对方编队损失 ' + theirLoss + ' 架次', key: true
        });
      }
      if (surviving <= 0) {
        f.state = 'lost';
        events.push({ type: 'air_formation_lost', side: base.side, unit: base.id, formation: f.id, text: f.name + ' 全数损失，护航反制任务中止', key: true });
      }
      return;
    }

    // ---- 电子压制：瘫痪目标区敌方防空若干回合 + 投射电子战覆盖（《04》§16.17）----
    if (mission === 'ew') {
      let hit = 0;
      for (const aa of aliveUnits(game, foe)) {
        if (!aa.proto.aa) continue;
        if (hdist(aa, target) > adCoverageOf(aa)) continue;
        aa.suppressedTurns = K.AIR_EW_SUPPRESS_ROUNDS;
        hit++;
      }
      events.push({
        type: 'air_ew', side: base.side, unit: base.id, formation: f.id, targetHex: target, suppressed: hit,
        text: '电子压制：瘫痪对方防空单位 ' + hit + ' 个，持续 ' + K.AIR_EW_SUPPRESS_ROUNDS + ' 回合', key: true
      });
      // 电子战飞机前推：在目标区展开电子战覆盖（战役级，可瘫痪无反制手段的敌军）
      const ewF = K.EW_FORCE[factionOf(game, base.side).id];
      if (ewF && ewF.power) {
        if (!game.ewTemp) game.ewTemp = [];
        game.ewTemp.push({
          side: base.side, q: target.q, r: target.r, radius: ewF.radius, power: ewF.power,
          kind: 'air', sourceId: base.id, name: '电子战飞机', turns: K.AIR_EW_SUPPRESS_ROUNDS
        });
        events.push({
          type: 'ew', side: base.side, unit: base.id, formation: f.id, targetHex: target,
          text: '电子战飞机在 (' + target.q + ',' + target.r + ') 地域展开电子压制，覆盖半径 ' + ewF.radius + ' 格，持续 ' + K.AIR_EW_SUPPRESS_ROUNDS + ' 回合', key: true
        });
      }
      return;
    }

    // ---- 空战：目标区靠近敌方机场时，双方编队交战（《04》§16.11）----
    const foeBase = aliveUnits(game, foe).find(u => u.role === 'airbase');
    if (foeBase && hdist(foeBase, target) <= K.AIR_AIRCOMBAT_RANGE) {
      const theirs = formationsOf(game, foe).filter(x => x.state !== 'lost');
      const their = theirs[0];
      const myLoss = Math.min(surviving, Math.ceil(sorties * K.AIR_AIRCOMBAT_RATIO));
      surviving -= myLoss;
      let theirLoss = 0;
      if (their) {
        theirLoss = Math.min(their.sorties, Math.ceil(their.sorties * K.AIR_AIRCOMBAT_RATIO));
        their.sortiesLeft = Math.max(0, their.sortiesLeft - theirLoss);
        if (their.sortiesLeft <= 0) {
          their.state = 'lost';
          events.push({ type: 'air_formation_lost', side: foe, unit: their.baseUnitId, formation: their.id, text: their.name + ' 在空战中全数损失', key: true });
        }
      }
      events.push({
        type: 'air_combat', side: base.side, unit: base.id, formation: f.id, targetHex: target,
        myLoss: myLoss, theirLoss: theirLoss,
        text: '空战：己方损失 ' + myLoss + ' 架次，对方编队损失 ' + theirLoss + ' 架次', key: true
      });
      // 空战痕迹：地图上标注交战位置（供界面渲染，《04》§16.12）
      if (!game.airMarks) game.airMarks = [];
      game.airMarks.push({ q: target.q, r: target.r, turn: game.turn, myLoss: myLoss, theirLoss: theirLoss });
      if (surviving <= 0) {
        f.state = 'lost';
        events.push({ type: 'air_formation_lost', side: base.side, unit: base.id, formation: f.id, text: f.name + ' 在空战中被击落，全数损失', key: true });
        return;
      }
    }

    // 伤害落地：对目标区域内的敌方单位各判 1 次（按剩余架次比例折减）
    const shooter = formationAsUnit(game, f, target);
    shooter.ignoreLOS = true;                 // 空袭为对地打击，不受地面视线限制
    const scale = surviving / sorties;
    // 轰炸模式（v1.32）：精确轰炸 = 小半径高命中高伤害；地毯式轰炸 = 大半径低命中低伤害、士气打击加倍
    const isPrecision = mission === 'precision';
    const isCarpet = mission === 'carpet';
    const blast = isPrecision ? 1 : (f.blast || K.AIR.airBlast);
    let hits = 0;
    for (const v of aliveUnits(game, foe).filter(x => hdist(x, target) <= blast)) {
      const calc = computeShot(game, shooter, v, 'direct');
      let H = calc.H, dmgMult = 1, moraleMult = 1;
      if (isPrecision) { H = Math.min(0.95, H + K.AIR_PRECISION_HIT_BONUS); dmgMult = K.AIR_PRECISION_DMG_MULT; }
      else if (isCarpet) { H = H * K.AIR_CARPET_HIT_MULT; dmgMult = K.AIR_CARPET_DMG_MULT; moraleMult = K.AIR_CARPET_MORALE_MULT; }
      const roll = game.rng.next();
      const hit = roll < H;
      const damage = hit ? calc.ED * scale * dmgMult * (0.85 + game.rng.next() * 0.30) : 0;
      const tier0 = v.tier;
      if (hit) {
        hits++;
          applyDamage(game, v, damage, shooter, events, 'interdiction');
        v.morale = clamp(v.morale + K.MORALE_HIT * moraleMult, 0, 100);
        setIntel(game, base.side, v.id, 3);
        applySuppression(game, v, events, shooter, '空袭轰炸');   // v1.45
      }
      const g = hitGrade(v, hit, tier0);
      events.push({
        type: 'air_hit', side: base.side, unit: base.id, formation: f.id, target: v.id, targetName: v.name,
        to: { q: v.q, r: v.r },
        hit: hit, damage: Math.round(damage * 10) / 10, H: Math.round(H * 100) / 100,
        tierLoss: g.tierLoss, killed: g.killed, grade: g.grade,
        text: g.label
      });
    }
    if (f.strategic && hits > 0) {
      events.push({
        type: 'strategic_strike', side: base.side, unit: base.id, formation: f.id, targetHex: target, hits: hits, blast: blast,
        mode: isCarpet ? 'carpet' : 'precision',
        text: f.name + ' 对 (' + target.q + ',' + target.r + ') 地域实施' + (isCarpet ? '地毯式轰炸' : '精确轰炸') +
          '，覆盖半径 ' + blast + ' 格，命中目标 ' + hits + ' 个', key: true
      });
    }

    // 部分损失 → 进入维护（占用维护槽，《03》§18.2.4）
    if (lost > 0) {
      f.state = 'maintenance';
      f.maintTurnsLeft = K.AIR.maintenanceTurns;
      events.push({ type: 'air_maint_start', side: base.side, unit: base.id, formation: f.id, text: f.name + ' 战损，转入维护整备 ' + K.AIR.maintenanceTurns + ' 回合' });
    }
  }

  /* -------------------------------------------------------------------------
   * O14 战场遮断（《04》§16.14）
   * 划定条件三选一（v1.12 修订）：
   *   ① 我方**实际控制区**：己方单位所在格、己方已控制的据点，及据点周围 1 hex
   *   ② 该区域**我方有制空权**：我方空军覆盖半径内，且敌方空军无法抵近
   *   ③ 本方有**隐身编队**且目标在其半径内
   * 效果：由后方空军每回合对遮断区内所有敌方单位轰炸一次，**不额外消耗油料与行动力**
   * ---------------------------------------------------------------------- */
  /** 可用（待命）编队及其基地位置 */
  function readyFormations(game, side) {
    const out = [];
    for (const f of formationsOf(game, side)) {
      if (f.state !== 'ready') continue;
      const base = unitById(game, f.baseUnitId);
      if (!base || !base.alive || base.airBase.state !== 'active') continue;
      out.push({ f: f, base: base, q: base.q, r: base.r, radius: f.radius, stealth: !!f.stealth });
    }
    return out;
  }
  /** 防空单位的**有效覆盖半径**（被护航反制削弱时减半，v1.29） */
  function adCoverageOf(aa) {
    return (aa.adDegradedTurns > 0) ? Math.round(aa.adCoverage * 0.5) : aa.adCoverage;
  }
  /** 该 hex 是否在我方「实际控制区」内（单位驻守 / 已控据点 / 据点周边 1 hex） */
  function inOwnControlArea(game, side, hex) {
    if (aliveUnits(game, side).some(u => u.q === hex.q && u.r === hex.r)) return { ok: true, reason: '我方实际控制区（我方单位驻守）' };
    const vps = game.scenario.vps.filter(v => v.owner === side);
    for (const v of vps) {
      if (v.q === hex.q && v.r === hex.r) return { ok: true, reason: '我方实际控制区（已控据点）' };
      if (hdist(v, hex) <= K.INTERDICTION_CONTROL_RING) return { ok: true, reason: '我方实际控制区（已控据点周边）' };
    }
    return { ok: false, reason: '' };
  }
  /** 该 hex 是否为我方有制空权的区域：我方空军够得到，且敌方空军抵近不了 */
  function airSuperiorityAt(game, side, hex) {
    const foe = side === 'A' ? 'B' : 'A';
    const ours = readyFormations(game, side).filter(x => hdist(x, hex) <= x.radius);
    if (!ours.length) return { ok: false, reason: '超出我方空军覆盖半径' };
    const theirs = readyFormations(game, foe).filter(x => hdist(x, hex) <= x.radius);
    if (!theirs.length) return { ok: true, reason: '该区域敌方空军抵近不了' };
    return { ok: false, reason: '该区域敌方空军同样可抵近，我方无制空权' };
  }
  function interdictionAllowed(game, side, hex) {
    // ① 我方实际控制区
    const ctl = inOwnControlArea(game, side, hex);
    if (ctl.ok) return { ok: true, reason: ctl.reason };
    // ② 有制空权的区域
    const air = airSuperiorityAt(game, side, hex);
    if (air.ok) return { ok: true, reason: '我方有制空权（' + air.reason + '）' };
    // ③ 隐身编队可抵近
    const stealth = readyFormations(game, side).find(x => x.stealth && hdist(x, hex) <= x.radius);
    if (stealth) return { ok: true, reason: '隐身编队可抵近该区域' };
    return { ok: false, reason: '该处不在我方实际控制区，我方无制空权，也没有隐身编队可抵近' };
  }
  function doInterdiction(game, base, o, events) {
    // 遮断区已在下达指令时建立（submitOrder），此处仅作确认与播报
    const zone = (game.interdictions || []).find(z => z.side === base.side && z.q === o.targetHex.q && z.r === o.targetHex.r);
    if (zone) zone.announced = true;
  }
  /** 取消战场遮断区（《04》§16.14）：撤销遮断区 + 同步撤销尚未结算的 O14 指令 */
  function cancelInterdiction(game, side, zoneId) {
    if (!game.interdictions || !game.interdictions.length) return { ok: false, errors: ['本方没有战场遮断区'] };
    const i = game.interdictions.findIndex(z => z.id === zoneId);
    if (i < 0) return { ok: false, errors: ['遮断区不存在'] };
    const z = game.interdictions[i];
    if (z.side !== side) return { ok: false, errors: ['只能取消本方的遮断区'] };
    game.interdictions.splice(i, 1);
    // 同步撤销该位置已下达但尚未结算的 O14 指令，避免结算时把遮断区「复活」
    for (const u of aliveUnits(game, side)) {
      if (u.role !== 'airbase') continue;
      u.orders = u.orders.filter(o => !(o.order === 'O14' && o.targetHex && o.targetHex.q === z.q && o.targetHex.r === z.r));
    }
    return { ok: true, zone: z };
  }
  /** 遮断轰炸：每回合一次，对区内所有敌方单位各判 1 次命中（不消耗油料与行动力） */
  function runInterdictions(game, events) {
    if (!game.interdictions || !game.interdictions.length) return;
    for (const zone of game.interdictions) {
      if (!zone.announced) {
        zone.announced = true;
        events.push({
          type: 'interdiction', side: zone.side, unit: zone.baseId, zone: zone.id,
          text: '在 (' + zone.q + ',' + zone.r + ') 地域划定战场遮断区，航空兵每回合自动对区内对方目标实施遮断轰炸，不消耗油料', key: true
        });
      }
      const base = aliveUnits(game, zone.side).find(u => u.role === 'airbase');
      if (!base || !base.airBase || base.airBase.state !== 'active') continue;
      const f = formationsOf(game, zone.side, base.id).find(x => x.state === 'ready');
      if (!f) continue;
      const foe = zone.side === 'A' ? 'B' : 'A';
      const cells = hrings({ q: zone.q, r: zone.r }, K.INTERDICTION_RADIUS);
      let hits = 0;
      for (const v of aliveUnits(game, foe)) {
        if (!cells.some(c => c.q === v.q && c.r === v.r)) continue;
        const shooter = formationAsUnit(game, f, { q: v.q, r: v.r });
        shooter.ignoreLOS = true;
        shooter.kills = 0;
        const calc = computeShot(game, shooter, v, 'direct');
        const roll = game.rng.next();
        const hit = roll < calc.H;
        const damage = hit ? calc.ED * K.INTERDICTION_STRIKE_SCALE * (0.85 + game.rng.next() * 0.30) : 0;
        const tier0 = v.tier;
        if (hit) {
          hits++;
          applyDamage(game, v, damage, shooter, events, 'air_sortie');
          v.morale = clamp(v.morale + K.MORALE_HIT, 0, 100);
          applySuppression(game, v, events, shooter, '遮断轰炸');   // v1.45
        }
        const g = hitGrade(v, hit, tier0);
        events.push({
          type: 'interdiction_hit', side: zone.side, unit: base.id, zone: zone.id, target: v.id, targetName: v.name,
          to: { q: v.q, r: v.r },
          hit: hit, damage: Math.round(damage * 10) / 10, H: calc.H,
          tierLoss: g.tierLoss, killed: g.killed, grade: g.grade,
          text: '遮断轰炸：' + g.label
        });
      }
      if (hits) {
        events.push({
          type: 'interdiction_run', side: zone.side, unit: base.id, zone: zone.id, hits: hits,
          text: '战场遮断区 (' + zone.q + ',' + zone.r + ')：本回合遮断轰炸命中 ' + hits + ' 个目标', key: true
        });
      }
    }
  }

  /* -------------------------------------------------------------------------
   * O15 区域防御（《04》§16.13）
   * ---------------------------------------------------------------------- */
  function doZoneDefend(game, u, o, events) {
    u.stance = 'defend';
    u.defendRadius = o.radius;
    events.push({
      type: 'zone_defend', side: u.side, unit: u.id, radius: o.radius,
      text: u.name + ' 建立半径 ' + o.radius + ' 格的区域防御：对区内目标命中率提升 ' + Math.round(K.ZONE_DEF_HIT_BONUS * 100) + '%，遭攻击时来袭火力命中率下降 ' + Math.round(K.ZONE_DEF_PENALTY * 100) + '%', key: true
    });
  }

  /* -------------------------------------------------------------------------
   * 集群（《04》§16.15；v1.33 修复：成员管理、状态同步、指令延迟结算）
   *   设计要点：
   *   - 集群位置/是否集结由成员实时位置派生（clusterStats.anchor/coLocated），不再依赖过期缓存；
   *   - 集群机动 / 打击 / 防御只写入成员指令，统一在回合结算阶段执行一次；
   *   - 打击需全员同格且目标情报 ≥2；防御整队只收 1 CP；
   *   - 支持加入 / 退出 / 解散；成员少于 2 人自动解散。
   * ---------------------------------------------------------------------- */
  /** 查找单位所属集群（无则 null） */
  function clusterOfUnit(game, u) {
    if (!game || !u || !game.clusters) return null;
    return game.clusters.find(c => c.unitIds && c.unitIds.indexOf(u.id) >= 0) || null;
  }
  /** 兵种协同分类（作战集群的“多兵种”判定） */
  function unitArm(u) {
    const cat = (u && u.proto && u.proto.cat) || (u && u.role) || 'other';
    if (cat === 'artillery' || cat === 'rocket') return 'fires';
    if (cat === 'ad' || cat === 'at') return 'ad_at';
    if (cat === 'av' || cat === 'air' || cat === 'uav') return 'air';
    if (cat === 'recon' || cat === 'ew') return 'support';
    return cat;
  }
  function clusterMembers(game, c) {
    if (!c || !c.unitIds) return [];
    return c.unitIds.map(id => unitById(game, id)).filter(u => u && u.alive && !u.withdrawn);
  }
  function clusterOrders(game, c) {
    const out = [];
    for (const u of clusterMembers(game, c)) for (const o of u.orders) out.push(o);
    return out;
  }
  function clusterActedThisTurn(game, c) {
    return clusterOrders(game, c).some(o => o.clusterId === c.id);
  }
  function clusterStats(game, c) {
    const members = clusterMembers(game, c);
    const ready = members.filter(u => u.ammo > 0 || u.form === 'C');
    const atk = ready.reduce((s, u) => s + u.atk, 0);
    const def = members.reduce((s, u) => s + u.def, 0);
    const mob = members.length ? Math.max.apply(null, members.map(u => u.mob)) : 0;
    const vis = members.length ? Math.max.apply(null, members.map(u => u.vis)) : 0;
    const direct = members.length ? Math.max.apply(null, members.map(u => u.direct)) : 0;
    const indirect = members.length ? Math.max.apply(null, members.map(u => u.indirect)) : 0;
    const posKeys = new Set(members.map(u => hkey(u.q, u.r)));
    const anchor = members.length ? { q: members[0].q, r: members[0].r } : { q: c.q, r: c.r };
    let acted = false, individual = null;
    for (const u of members) {
      for (const o of u.orders) {
        if (o.clusterId === c.id) acted = true;
        else if (!individual) individual = u.name;
      }
    }
    const jointMul = 1 + K.CLUSTER_JOINT_BONUS;
    const arms = Array.from(new Set(members.map(unitArm)));
    return {
      members, ready, atk, def, mob, vis, direct, indirect, size: members.length,
      anchor, coLocated: members.length > 0 && posKeys.size === 1, dispersed: posKeys.size,
      acted, individual,
      // 集群协同（v1.43）：作战集群整体获得协同攻击 / 防御加成，并合并成员兵种特点
      joint: true, arms, jointMul,
      effAtk: Math.round(atk * jointMul), effDef: Math.round(def * jointMul),
      jointAssault: members.some(u => u.proto && u.proto.assault)
    };
  }
  function clusterSync(game, c) {
    if (!c) return null;
    const st = clusterStats(game, c);
    if (st.size) { c.q = st.anchor.q; c.r = st.anchor.r; }
    return st;
  }
  /** 集群指令的统一阻断原因（无阻断返回 null）；kind: move | fire | defend */
  function clusterBlockReason(game, c, kind) {
    if (!c) return '集群不存在';
    const st = clusterStats(game, c);
    if (st.size < K.CLUSTER_MIN_UNITS) return '集群有效成员不足 ' + K.CLUSTER_MIN_UNITS + ' 个，已失效';
    if (st.acted) return '本回合已执行过集群指令';
    if (st.individual) return st.individual + ' 本回合已单独下令，下回合再协同';
    const heavy = st.members.find(u => ewStatus(game, u).tier === 'heavy');
    if (heavy && kind !== 'check') return heavy.name + ' 遭受电子重度压制，无法随集群行动';
    if (kind === 'fire' && !st.coLocated) return '成员尚未集结到同一格：请先用「集群机动」集结';
    return null;
  }
  function clusterCanAct(game, c, kind) {
    const st = clusterStats(game, c);
    const reason = clusterBlockReason(game, c, kind);
    return reason ? { ok: false, reason: reason, errors: [reason], st: st } : { ok: true, reason: null, errors: [], st: st };
  }
  function createCluster(game, side, unitIds) {
    if (!game.clusters) game.clusters = [];
    const raw = (unitIds || []).filter(x => x !== undefined && x !== null);
    if (raw.length !== new Set(raw).size) return { ok: false, errors: ['不能重复编入同一单位'] };
    if (raw.length < K.CLUSTER_MIN_UNITS) return { ok: false, errors: ['集群至少需要 ' + K.CLUSTER_MIN_UNITS + ' 个单位'] };
    if (raw.length > K.CLUSTER_MAX_UNITS) return { ok: false, errors: ['集群规模上限 ' + K.CLUSTER_MAX_UNITS + ' 个单位'] };
    const units = raw.map(id => unitById(game, id));
    for (const u of units) {
      if (!u || !u.alive || u.withdrawn) return { ok: false, errors: ['有单位不可用'] };
      if (u.side !== side) return { ok: false, errors: ['不能把不同阵营的单位编入同一集群'] };
      if (u.role === 'airbase' || u.form === 'C') return { ok: false, errors: ['空中基地与火力节点不能编入集群'] };
      if (u.orders.length) return { ok: false, errors: [u.name + ' 本回合已下达指令'] };
      if (game.clusters.some(c => c.unitIds.indexOf(u.id) >= 0)) return { ok: false, errors: [u.name + ' 已在其它集群中'] };
    }
    const c = { id: 'CL' + (game.nextClusterId++), side: side, unitIds: raw.slice(), q: units[0].q, r: units[0].r, joint: true };
    game.clusters.push(c);
    clusterSync(game, c);
    return { ok: true, cluster: c };
  }
  function clusterById(game, id) { return (game.clusters || []).find(c => c.id === id); }
  /** 加入集群：单位本回合尚未下令、集群本回合尚未行动且未满员 */
  function addToCluster(game, clusterId, unitId) {
    const c = clusterById(game, clusterId);
    if (!c) return { ok: false, errors: ['集群不存在'] };
    const st = clusterStats(game, c);
    if (st.size < K.CLUSTER_MIN_UNITS) return { ok: false, errors: ['集群已失效'] };
    if (st.size >= K.CLUSTER_MAX_UNITS) return { ok: false, errors: ['集群规模上限 ' + K.CLUSTER_MAX_UNITS + ' 个单位'] };
    if (st.acted) return { ok: false, errors: ['本回合已执行过集群指令，下回合再整编'] };
    if (st.individual) return { ok: false, errors: [st.individual + ' 本回合已单独下令，下回合再整编'] };
    const u = unitById(game, unitId);
    if (!u || !u.alive || u.withdrawn) return { ok: false, errors: ['单位不可用'] };
    if (u.side !== c.side) return { ok: false, errors: ['不能把不同阵营的单位编入同一集群'] };
    if (u.role === 'airbase' || u.form === 'C') return { ok: false, errors: ['空中基地与火力节点不能编入集群'] };
    if (u.orders.length) return { ok: false, errors: [u.name + ' 本回合已下达指令，下回合可加入集群'] };
    if ((game.clusters || []).some(x => x.unitIds.indexOf(u.id) >= 0)) return { ok: false, errors: [u.name + ' 已在其它集群中'] };
    c.unitIds.push(u.id);
    clusterSync(game, c);
    return { ok: true, cluster: c };
  }
  /** 退出集群：本回合未行动时可退出；剩余不足 2 人则集群自动解散 */
  function leaveCluster(game, clusterId, unitId) {
    const c = clusterById(game, clusterId);
    if (!c) return { ok: false, errors: ['集群不存在'] };
    if (c.unitIds.indexOf(unitId) < 0) return { ok: false, errors: ['该单位不在此集群中'] };
    const st = clusterStats(game, c);
    if (st.acted || st.individual) return { ok: false, errors: ['本回合已下令，无法整编（下回合可退出或解散）'] };
    c.unitIds = c.unitIds.filter(id => id !== unitId);
    const remaining = clusterStats(game, c).size;
    if (remaining < K.CLUSTER_MIN_UNITS) {
      game.clusters = (game.clusters || []).filter(x => x.id !== c.id);
      return { ok: true, cluster: c, dissolved: true, remaining: remaining };
    }
    clusterSync(game, c);
    return { ok: true, cluster: c, dissolved: false, remaining: remaining };
  }
  function disbandCluster(game, clusterId) {
    const c = clusterById(game, clusterId);
    if (!c) return { ok: false, errors: ['集群不存在'] };
    const st = clusterStats(game, c);
    if (st.acted || st.individual) return { ok: false, errors: ['本回合已下令，无法整编（下回合可解散）'] };
    game.clusters = (game.clusters || []).filter(x => x.id !== clusterId);
    return { ok: true, cluster: c };
  }
  /** 回合结束清理：移除阵亡成员；有效成员 <2 的集群自动解散（《04》C-4） */
  function pruneClusters(game, events) {
    if (!game.clusters || !game.clusters.length) return;
    const removed = [];
    for (const c of game.clusters.slice()) {
      c.unitIds = c.unitIds.filter(id => { const u = unitById(game, id); return !!(u && u.alive && !u.withdrawn); });
      if (c.unitIds.length < K.CLUSTER_MIN_UNITS) {
        removed.push(c);
        if (events) events.push({ type: 'cluster_disbanded', side: c.side, cluster: c.id, text: '集群 ' + c.id + ' 在编单位不足 ' + K.CLUSTER_MIN_UNITS + ' 个，建制撤销' });
      } else clusterSync(game, c);
    }
    if (removed.length) game.clusters = game.clusters.filter(c => removed.indexOf(c) < 0);
  }
  /** 集群机动：先为全体成员试算本回合可达路径，全部可行才统一写入 O01 指令（原子性，v1.24/v1.33）。
   *  不在此处直接移动或扣弹药——统一由回合结算的 doMove 执行一次。 */
  function clusterMove(game, c, target) {
    const chk = clusterCanAct(game, c, 'move');
    if (!chk.ok) return chk;
    const st = chk.st;
    if (!target || !game.map.cells.has(hkey(target.q, target.r))) return { ok: false, errors: ['目标格不在地图内'] };
    const plans = [];
    for (const u of st.members) {
      const budget = ewMoveBudget(game, u);
      // v1.48：集群机动与玩家机动同口径（不可重叠 / 控制区硬限制）
      const plan = planPath(game, u, target, budget, moveIsFlat(u, false));
      if (!plan.path || plan.zocStopped) {
        const why = plan.reason === 'goal_occupied' ? '目标格已有其他单位'
          : plan.zocStopped ? '敌方控制区阻挡（需先绕行）' : '路径不可达';
        return { ok: false, errors: [u.name + ' 无法机动到 (' + target.q + ',' + target.r + ')：' + why + '，请分步集结或先靠近目标'] };
      }
      plans.push({ u: u, path: plan.path });
    }
    for (const p of plans) {
      p.u.orders = [{ unitId: p.u.id, side: p.u.side, order: 'O01', path: p.path, clusterId: c.id, clusterMove: true }];
    }
    return {
      ok: true, queued: true, moved: plans,
      events: [{ type: 'cluster_move_ordered', side: c.side, cluster: c.id, to: { q: target.q, r: target.r }, text: '集群 ' + c.id + '（' + st.size + ' 个单位）受领机动任务，目标 (' + target.q + ',' + target.r + ')' }]
    };
  }
  /** 集群打击：校验视野/射程/情报后，仅写入成员的 O03 集群指令；
   *  真正合力判 1 次命中在 resolveClusterAttack() 中执行一次（修复重复结算与可无限连点）。 */
  function clusterAttack(game, c, targetId) {
    const chk = clusterCanAct(game, c, 'fire');
    if (!chk.ok) return chk;
    const st = chk.st;
    const t = unitById(game, targetId);
    if (!t || !t.alive || t.withdrawn) return { ok: false, errors: ['目标无效'] };
    if (t.side === c.side) return { ok: false, errors: ['不能攻击友军'] };
    if (intelOf(game, c.side, t.id) < 2) return { ok: false, errors: ['目标情报不足（需 ≥2 才能锁定）'] };
    const tpos = intelTargetPos(game, c.side, t);       // v1.44：L1/L2 按最后已知位置判定
    const dist = hdist(st.anchor, tpos);
    const canDirect = st.direct > 0 && dist <= st.direct && hasLOS(game.map, st.anchor, tpos);
    const canIndirect = st.indirect > 0 && dist <= st.indirect;
    const kind = canDirect ? 'direct' : (canIndirect ? 'indirect' : null);
    if (!kind) {
      const why = (st.direct > 0 && dist <= st.direct && !canDirect) ? '无视线，无法直瞄' : '超出射程';
      return { ok: false, errors: ['集群' + why + '（直瞄 ' + st.direct + ' / 曲射 ' + st.indirect + '）'] };
    }
    const needAmmo = AMMO_COST[kind === 'direct' ? 'direct' : 'indirect'];
    const shooters = st.members.filter(u => u.ammo >= needAmmo);
    if (!shooters.length) return { ok: false, errors: ['集群成员弹药不足（本次' + (kind === 'direct' ? '直瞄' : '曲射') + '需 ' + needAmmo + '）'] };
    for (const u of st.members) {
      u.orders = [{ unitId: u.id, side: u.side, order: 'O03', targetId: t.id, mode: kind, clusterId: c.id, clusterAttack: true }];
    }
    return {
      ok: true, queued: true, mode: kind,
      events: [{ type: 'cluster_attack_ordered', side: c.side, cluster: c.id, target: t.id, mode: kind, text: '集群 ' + c.id + ' 锁定目标 ' + t.name + '，准备' + (kind === 'direct' ? '直瞄射击' : '曲射打击') }]
    };
  }
  /** 集群打击结算：整队合力只判 1 次命中，成员各自扣除弹药（只在 resolveTurn 中调用一次） */
  function resolveClusterAttack(game, c, o, events) {
    const st = clusterStats(game, c);
    const t = unitById(game, o.targetId);
    if (!st.size || !st.coLocated) {
      events.push({ type: 'noop', side: c.side, cluster: c.id, reason: 'cluster_not_ready', text: '集群 ' + c.id + ' 尚未完成集结，打击任务取消' });
      return;
    }
    if (!t || !t.alive || t.withdrawn) {
      events.push({ type: 'noop', side: c.side, cluster: c.id, reason: 'target_gone', text: '集群 ' + c.id + ' 预定目标已被消灭，打击任务取消' });
      return;
    }
    const kind = o.mode === 'indirect' ? 'indirect' : 'direct';
    const clusterCost = AMMO_COST[kind === 'direct' ? 'direct' : 'indirect'];
    // 联合作战：具备足够弹药的成员才能贡献火力；成员按各自强度 / 士气折算有效攻击力
    const shooters = st.members.filter(u => u.ammo >= clusterCost);
    if (!shooters.length) {
      events.push({ type: 'noop', side: c.side, cluster: c.id, reason: 'no_ammo', text: '集群 ' + c.id + ' 弹药耗尽，无法实施打击' });
      return;
    }
    for (const u of shooters) { spendAmmo(game, u, clusterCost); u.ammo = Math.max(0, u.ammo - clusterCost); }
    const effList = shooters.map(u => ({ u, eff: u.atk * strFactor(u.tier) * moraleFactor(u.morale) }));
    const effSum = effList.reduce((s, x) => s + x.eff, 0) || 1;
    // 集群合力：按各成员有效攻击力加权汇总武器倍率，并叠加集群协同加成
    const wAvg = effList.reduce((s, x) => s + x.eff * wMultFor(kind, (x.u.proto && x.u.proto.weapon) || 'standard'), 0) / effSum;
    const shooter = {
      id: 'CLS' + c.id, proto: { weapon: 'standard', air: false }, side: c.side, name: '作战集群',
      q: st.anchor.q, r: st.anchor.r,
      atk: effSum * (1 + K.CLUSTER_JOINT_BONUS), def: st.def, mob: st.mob, vis: st.vis,
      direct: st.direct, indirect: st.indirect, ammo: 100, ammoMax: 100,
      tier: 4, morale: 50, dmgAcc: 0, stance: 'still', form: 'B', alive: true, kills: 0,
      assault: st.jointAssault, wMultOverride: wAvg
    };
    // 最后已知位置语义（v1.44）：L2 目标已离开最后已知位置 → 按旧坐标射击落空
    const tpos = intelTargetPos(game, c.side, t);
    if (!(t.form === 'C' && t.nodeExposure === 'located') && intelOf(game, c.side, t.id) < 3 &&
        (tpos.q !== t.q || tpos.r !== t.r)) {
      events.push({
        type: 'cluster_attack', side: c.side, cluster: c.id, target: t.id, targetName: t.name, hit: false, damage: 0, H: 0, stale: true,
        from: { q: st.anchor.q, r: st.anchor.r }, to: { q: tpos.q, r: tpos.r }, kind: kind,
        tierLoss: 0, killed: false, grade: '落空',
        text: '集群对 ' + t.name + ' 实施合力打击：情报过时，目标已离开最后已知位置，弹着落空', key: true
      });
      return;
    }
    const calc = computeShot(game, shooter, intelTargetView(game, c.side, t), kind);
    const roll = game.rng.next();
    const hit = roll < calc.H;
    const damage = hit ? calc.ED * (0.85 + game.rng.next() * 0.30) : 0;
    const tier0 = t.tier;
    if (hit) applyDamage(game, t, damage, shooter, events, 'cluster');
    applyOutnumberedMorale(game, t, events, '打击');
    const g = hitGrade(t, hit, tier0);
    events.push({
      type: 'cluster_attack', side: c.side, cluster: c.id, target: t.id, targetName: t.name, hit: hit, damage: Math.round(damage * 10) / 10, H: calc.H,
      from: { q: st.anchor.q, r: st.anchor.r }, to: { q: t.q, r: t.r }, kind: kind,
      tierLoss: g.tierLoss, killed: g.killed, grade: g.grade,
      text: '集群对 ' + t.name + ' 实施合力打击：' + g.label, key: true
    });
  }
  /** 集群防御：全体成员写入 O15 指令（由回合结算统一生效）；整队只收 1 CP */
  function clusterDefend(game, c, radius) {
    const chk = clusterCanAct(game, c, 'defend');
    if (!chk.ok) return chk;
    if (!Number.isInteger(radius) || radius < 1 || radius > K.ZONE_DEF_MAX_RADIUS) {
      return { ok: false, errors: ['防御半径须为 1~' + K.ZONE_DEF_MAX_RADIUS + ' 的整数'] };
    }
    const cpNeed = ORDERS.O15.cp;
    if (cpPool(game, c.side) - cpSpent(game, c.side) < cpNeed) return { ok: false, errors: ['指挥点不足（集群防御需 ' + cpNeed + ' CP）'] };
    const st = chk.st;
    st.members.forEach((u, i) => {
      u.orders = [{ unitId: u.id, side: u.side, order: 'O15', radius: radius, clusterId: c.id, clusterLead: i === 0 }];
    });
    return {
      ok: true, queued: true, radius: radius,
      events: [{ type: 'cluster_defend_ordered', side: c.side, cluster: c.id, radius: radius, text: '集群 ' + c.id + '（' + st.size + ' 个单位）受领防御任务，拟在半径 ' + radius + ' 格地域构筑防御' }]
    };
  }

  /** 补员阶段：空中维度计时（《03》§18.2.4 / §18.6） */
  function airPhase(game, events) {
    // ── 制空权（v1.32）：掌握制空权一方使对方地面单位暴露（情报不低于 L2，且当回合不衰减）──
    const sup = airSuperiority(game);
    for (const side of ['A', 'B']) {
      const foe = side === 'A' ? 'B' : 'A';
      const exposed = sup.holder !== 'none' && sup.holder !== side;   // 未掌握制空权的一方暴露
      for (const u of aliveUnits(game, side)) {
        if (u.role === 'airbase' || (u.proto && u.proto.air)) { u.airExposed = false; continue; }
        u.airExposed = exposed;
        if (!exposed) continue;
        setIntel(game, foe, u.id, Math.max(intelOf(game, foe, u.id), K.AIR_SUPERIORITY_EXPOSURE_INTEL));
        game.contactTurn.set(foe + ':' + u.id, game.turn);
      }
    }
    // ── 预警机自动侦察（v1.32）：在位预警机持续维持探测范围内的接触，情报不衰减 ──
    for (const side of ['A', 'B']) {
      const foe = side === 'A' ? 'B' : 'A';
      for (const s of awacsSources(game, side)) {
        for (const e of aliveUnits(game, foe)) {
          if (hdist(s, e) > s.radius) continue;
          if (intelOf(game, side, e.id) > 0) game.contactTurn.set(side + ':' + e.id, game.turn);
        }
      }
    }
    if (sup.holder !== 'none' || sup.contested) {
      const who = sup.holder === 'A' ? factionOf(game, 'A').name : sup.holder === 'B' ? factionOf(game, 'B').name : null;
      events.push({
        type: 'air_superiority_state', side: sup.holder === 'none' ? null : sup.holder, A: sup.A, B: sup.B, contested: sup.contested,
        text: who ? (who + ' 掌握制空权（' + sup.A + ' : ' + sup.B + '），对方地面部队位置持续暴露')
          : ('制空权争夺中（' + sup.A + ' : ' + sup.B + '）'), key: true
      });
    }
    // 防空单位拦截弹每回合重置（AIR-INT-2）；电子压制计时同步递减
    for (const u of aliveUnits(game)) {
      if (!u.proto.aa) continue;
      u.interceptAmmo = K.AIR.interceptAmmoCap;
      if (u.suppressedTurns > 0) {
        u.suppressedTurns--;
        if (u.suppressedTurns === 0) {
          events.push({ type: 'ad_unsuppressed', side: u.side, unit: u.id, text: u.name + ' 解除电子压制，恢复防空拦截能力' });
        }
      }
      if (u.adDegradedTurns > 0) {
        u.adDegradedTurns--;
        if (u.adDegradedTurns === 0) {
          events.push({ type: 'ad_recovered', side: u.side, unit: u.id, text: u.name + ' 防空覆盖范围恢复，护航反制效果结束' });
        }
      }
    }
    // S14：基地被毁后的编队**延迟消失**（返航时序）——已升空的编队要飞回才损失
    for (const base of game.units.filter(u => u.role === 'airbase' && u.airBase)) {
      const b = base.airBase;
      if (!b.pendingLoss || b.pendingLoss <= 0) continue;
      b.pendingLoss--;
      if (b.pendingLoss <= 0) {
        for (const f of formationsOf(game, base.side, base.id)) {
          if (f.state === 'lost') continue;
          f.state = 'lost'; f.stranded = false;
          events.push({ type: 'air_formation_lost', side: base.side, unit: base.id, formation: f.id, reason: 'base_lost', text: f.name + ' 因基地被毁无法返航，全数损失', key: true });
        }
      } else {
        events.push({ type: 'air_formation_stranded', side: base.side, unit: base.id, left: b.pendingLoss, text: base.name + ' 已被摧毁，在外航空兵编队剩余 ' + b.pendingLoss + ' 回合返航窗口', key: true });
      }
    }
    for (const base of game.units.filter(u => u.role === 'airbase' && u.alive && u.airBase)) {
      const b = base.airBase;
      if (b.state === 'destroyed') continue;
      if (b.prepTurnsLeft > 0) b.prepTurnsLeft--;
      b.wavesReady = b.wavesPerTurn;
      b.fuel = Math.min(b.fuelCap, b.fuel + K.AIR.refillRate);
      if (b.fuel <= 0) b.state = 'fuel_empty';
      else if (b.state === 'fuel_empty') b.state = 'active';
      const mine = formationsOf(game, base.side, base.id);
      // 预警机滞空计时与机组轮换（v1.29 / v1.34）：
      //   当班机组滞空耗尽 → 若有多机组且有休整完毕的备份机组，则无缝换班（状态保持 ready，探测/指挥不空窗）；
      //   无可用备份机组时才返场补充（exhausted，期间不提供探测/指挥）。
      for (const f of mine) {
        if (!f.awacs || !f.aew) continue;
        const crews = f.awacsCrews || 1;
        // 非当班机组休整倒计时（每回合恢复 1，归零即可接替）
        if (crews > 1 && f.awacsRest) {
          for (let i = 0; i < f.awacsRest.length; i++) {
            if (i === (f.awacsCrew || 0)) continue;
            if (f.awacsRest[i] > 0) f.awacsRest[i]--;
          }
        }
        if (f.state === 'ready') {
          f.awacsTurnsLeft = (f.awacsTurnsLeft || 0) - 1;
          if (f.awacsTurnsLeft <= 0) {
            const cur = f.awacsCrew || 0;
            let nextCrew = -1;
            if (crews > 1) {
              for (let i = 0; i < crews; i++) {
                if (i === cur) continue;
                if (((f.awacsRest || [])[i] || 0) <= 0) { nextCrew = i; break; }
              }
            }
            if (nextCrew >= 0) {
              if (!f.awacsRest || f.awacsRest.length < crews) f.awacsRest = new Array(crews).fill(0);
              f.awacsRest[cur] = f.aew.shiftRest || 1;       // 当班机组转入休整
              f.awacsCrew = nextCrew;
              f.awacsTurnsLeft = f.aew.endurance;
              f.awacsRotations = (f.awacsRotations || 0) + 1;
              events.push({ type: 'awacs_rotation', side: base.side, unit: base.id, formation: f.id, crew: nextCrew, crews: crews, text: base.name + ' 的 ' + f.name + ' 实施机组轮换：第 ' + (nextCrew + 1) + '/' + crews + ' 机组接替值班，滞空警戒延续 ' + f.aew.endurance + ' 回合，预警指挥不中断', key: true });
            } else {
              f.awacsTurnsLeft = 0;
              f.state = 'exhausted';
              f.maintTurnsLeft = K.AIR.maintenanceTurns;
              events.push({ type: 'awacs_exhausted', side: base.side, unit: base.id, formation: f.id, text: base.name + ' 的 ' + f.name + ' 滞空时间耗尽，返场休整补充 ' + K.AIR.maintenanceTurns + ' 回合', key: true });
            }
          }
        } else if (f.state === 'exhausted') {
          f.maintTurnsLeft--;
          if (f.maintTurnsLeft <= 0) {
            f.state = 'ready'; f.awacsTurnsLeft = f.aew.endurance; f.sortiesLeft = f.sorties; f.threatFlag = false; f.maintTurnsLeft = 0;
            f.awacsCrew = 0; f.awacsRest = new Array(crews).fill(0);
            events.push({ type: 'awacs_ready', side: base.side, unit: base.id, formation: f.id, text: base.name + ' 的 ' + f.name + ' 完成补充整备，重新进入警戒空域', key: true });
          }
        }
      }
      // 维护中的编队计时
      for (const f of mine) {
        if (f.state === 'maintenance') {
          f.maintTurnsLeft--;
          if (f.maintTurnsLeft <= 0) {
            f.state = 'ready'; f.sortiesLeft = f.sorties; f.threatFlag = false; f.maintTurnsLeft = 0;
            events.push({ type: 'air_formation_ready', side: base.side, unit: base.id, formation: f.id, text: base.name + ' 的 ' + f.name + ' 维护整备完成，恢复战备状态' });
          }
        }
      }
      const maint = mine.filter(x => x.state === 'maintenance');
      b.maintenanceQueue = maint.map(x => x.id);
      // 全失编队由基地补充（若容量与维护槽允许，《03》§18.4）
      for (const f of mine) {
        if (f.state !== 'lost') continue;
        const alive = mine.filter(x => x.state !== 'lost').length;
        if (alive < b.capacityFormations && maint.length < b.maintenanceSlots) {
          f.state = 'ready'; f.sortiesLeft = f.sorties; f.threatFlag = false; f.maintTurnsLeft = 0;
          events.push({ type: 'air_formation_ready', side: base.side, unit: base.id, formation: f.id, text: base.name + ' 补充重建 ' + f.name + '，恢复战备状态' });
        }
      }
    }
  }

  function doC2(game, u, o, events) {
    // 电子压制（《10》§5.3 / 《04》§16.17）
    if (o.sub === 'EW') {
      const fac = factionOf(game, u.side);
      const ew = K.EW_FORCE[fac.id] || { power: 0, radius: 0 };
      if (!ew.power) {
        events.push({ type: 'noop', side: u.side, unit: u.id, reason: 'no_ew_capability', text: u.name + ' 不具备电子战能力，电子压制未能实施' });
        return;
      }
      const tag = tagsOf(game, u.side).ew;
      const dur = K.EW_DURATION[tag] || 1;
      // 电子战覆盖区落点：优先取指定目标格（v1.27 区域电子压制），缺省为本单位位置
      const at = o.targetHex || { q: u.q, r: u.r };
      if (!game.ewTemp) game.ewTemp = [];
      game.ewTemp.push({
        side: u.side, q: at.q, r: at.r, radius: ew.radius, power: ew.power,
        kind: 'temp', sourceId: u.id, name: u.name, turns: dur
      });
      events.push({
        type: 'ew', side: u.side, unit: u.id, text: u.name + ' 在 (' + at.q + ',' + at.r + ') 地域展开区域电子压制，覆盖半径 ' + ew.radius + ' 格，持续 ' + dur + ' 回合', key: true
      });
    } else if (o.sub === 'FOCUS') {
      game.focus = { side: u.side, targetId: o.targetId, until: game.turn + 1 };
      const focT = unitById(game, o.targetId);
      events.push({ type: 'c2', side: u.side, unit: u.id, target: o.targetId, text: '下达集火指令：集中火力打击 ' + (focT ? focT.name : '指定目标'), key: true });
    }
  }
  function doFire(game, u, o, events) {
    const t = unitById(game, o.targetId);
    if (!t || !t.alive) return;
    // 节点打后撤后，敌方的打击落在旧坐标 → NO_OP(target_moved)（《03》§19.2.4 ④）
    if (t.form === 'C' && o.targetPos && (t.q !== o.targetPos.q || t.r !== o.targetPos.r)) {
      events.push({ type: 'noop', side: u.side, unit: u.id, reason: 'target_moved', text: u.name + ' 火力打击落空：原目标已转移阵地' });
      return;
    }
    const kind = o.mode === 'indirect' ? 'indirect' : 'direct';
    // 火力节点部署（《10》§6.1）
    if (u.proto.deploy > 0 && u.deployLeft > 0) {
      events.push({ type: 'fire_deploying', side: u.side, unit: u.id, text: u.name + ' 尚未完成阵地展开，无法实施射击' });
      return;
    }
    const cost = kind === 'direct' ? ((u.proto.weapon === 'atgm') ? AMMO_COST.ap : AMMO_COST.direct) : AMMO_COST.indirect;
    // 空中突击 / 蛙跳单位自带弹药，不依赖补给投送（v1.20）
    if (!isAirAssaultUnit(u)) {
      if (u.ammo < cost) {
        events.push({ type: 'fire_noammo', side: u.side, unit: u.id, text: u.name + ' 弹药不足，无法实施射击' });
        return;
      }
      spendAmmo(game, u, cost);
      u.ammo -= cost;
    }
    // 最后已知位置语义（v1.44）：L2 目标已离开最后已知位置 → 按旧坐标射击落空
    const believed = intelTargetPos(game, u.side, t);
    if (!(t.form === 'C' && t.nodeExposure === 'located') && intelOf(game, u.side, t.id) < 3 &&
        (believed.q !== t.q || believed.r !== t.r)) {
      if (u.proto.art) { u.exposed = true; u.heat++; }
      events.push({
        type: 'fire', side: u.side, unit: u.id, target: t.id, targetName: t.name, kind,
        hit: false, damage: 0, H: 0, ED: 0, intel: intelOf(game, u.side, t.id), stale: true,
        from: { q: u.q, r: u.r }, to: { q: believed.q, r: believed.r },
        weapon: u.proto.weapon || 'standard', airTarget: !!t.proto.air, tierLoss: 0, killed: false, grade: '落空',
        text: u.name + ' 对 ' + t.name + ' 实施' + (kind === 'direct' ? '直瞄射击' : '曲射打击') + '：情报过时，目标已离开最后已知位置，弹着落空'
      });
      return;
    }
    const shot = rollShot(game, u, t, kind);
    const tier0 = t.tier;
    const fireEv = { type: 'fire', side: u.side, unit: u.id, target: t.id, targetName: t.name, kind, hit: shot.hit, damage: shot.damage, H: shot.calc.H, ED: shot.calc.ED, intel: shot.calc.intelLv, from: { q: u.q, r: u.r }, to: { q: t.q, r: t.r }, weapon: u.proto.weapon || 'standard', airTarget: !!t.proto.air, text: '' };
    events.push(fireEv);
    applyOutnumberedMorale(game, t, events, '打击');
    if (shot.hit) {
      applyDamage(game, t, shot.damage, u, events, kind === 'direct' ? 'direct' : 'indirect');
      t.morale = clamp(t.morale + K.MORALE_HIT, 0, 100);
      game.contactTurn.set(u.side + ':' + t.id, game.turn);
      setIntel(game, u.side, t.id, 3);
      // 压制：友军 1 hex 内受击
      for (const f of aliveUnits(game, t.side)) {
        if (f.id === t.id) continue;
        if (hdist(f, t) <= 1) f.morale = clamp(f.morale + K.MORALE_SUPPRESSED, 0, 100);
      }
      // 敌方突入 3 hex 内
      for (const f of aliveUnits(game, u.side)) {
        if (f.id === u.id) continue;
        if (hdist(f, t) <= 3) f.morale = clamp(f.morale + K.MORALE_ENEMY_NEAR, 0, 100);
      }
      // 压制状态（v1.45）：曲射炮火 / 炮兵命中后目标进入压制
      if (kind === 'indirect' || (u.proto && u.proto.art)) {
        applySuppression(game, t, events, u, kind === 'indirect' ? '曲射炮火' : '炮兵火力');
      }
      // v1.47：逆境反击（种花家）——被打不退，反而立即还击
      lastStandCounter(game, t, u, events);
    }
    const fg = hitGrade(t, shot.hit, tier0);
    fireEv.tierLoss = fg.tierLoss; fireEv.killed = fg.killed; fireEv.grade = fg.grade;
    fireEv.text = u.name + ' 对 ' + t.name + ' 实施' + (kind === 'direct' ? '直瞄射击' : '曲射打击') + '：' + fg.label;
    // v1.48：直瞄开火后炮口 / 阵位转向目标（确立新的朝向，供下一回合射界判定）
    if (kind === 'direct' && !isAirAssaultUnit(u)) setFacing(u, hexDirIndex(u, t));
    // 火力节点：开火后暴露（《10》§6.1）
    if (u.proto.art) { u.exposed = true; u.heat++; }
    // 集火加成
    if (game.focus && game.focus.side === u.side && game.focus.targetId === t.id && game.focus.until >= game.turn) {
      events.push({ type: 'focus', side: u.side, text: '集火指令生效：' + t.name + ' 遭集中打击', key: true });
    }
  }
  function doEngineer(game, u, o, events) {
    const t = o.targetId ? unitById(game, o.targetId) : null;
    if (!t) return;
    // 筑垒：目标格遮蔽提升（《04》§7.3）
    const cell = game.map.cells.get(hkey(t.q, t.r));
    if (cell && !cell.fortified) {
      cell.fortified = true;
      cell.terrain = 'T06';
      events.push({ type: 'engineer', side: u.side, unit: u.id, text: u.name + ' 在 ' + t.name + ' 所在阵地构筑工事掩体' });
    }
  }
  function doResupply(game, u, o, events) {
    const t = unitById(game, o.targetId);
    if (!t || !t.alive) return;
    if (!baseLinkedToHQ(game, u) || !inCommandChain(game, t)) {
      events.push({ type: 'resupply_fail', side: u.side, unit: u.id, target: t.id, text: u.name + ' 无法为 ' + t.name + ' 实施紧急补给：与指挥部失联' });
      return;
    }
    const d = supplyDelivery(game, u, t);
    if (!d.ok) {
      events.push({ type: 'resupply_fail', side: u.side, unit: u.id, target: t.id, text: u.name + ' 无法为 ' + t.name + ' 实施紧急补给：' + d.reason });
      return;
    }
    const eff = round2(supplyBaseEfficiency(game, u) * d.mult);
    if (eff <= 0) {
      events.push({ type: 'resupply_fail', side: u.side, unit: u.id, target: t.id, text: u.name + ' 受打击 / 被压制，无法为 ' + t.name + ' 实施紧急补给' });
      return;
    }
    const carrier = supplyCarrierName(game, u.side, d.mode);
    const gain = Math.round(K.SUPPLY.emergency * eff);
    t.ammo = Math.min(t.ammoMax, t.ammo + gain);
    events.push({
      type: 'resupply', side: u.side, unit: u.id, target: t.id, eff: eff, gain: gain,
      text: u.name + ' 派出' + carrier + '为 ' + t.name + ' 实施紧急补给 +' + gain +
        (eff < 1 ? '（投送效率 ' + Math.round(eff * 100) + '%）' : '')
    });
  }
  /** 防御姿态判定（v1.45）：就地防御 / 区域防御 / 防御半径单位视为处于防御姿态 */
  function isDefendingUnit(u) {
    if (!u || !u.alive) return false;
    if (u.stance === 'defend') return true;
    if ((u.defendRadius || 0) > 0) return true;
    return (u.orders || []).some(x => x.order === 'O15' || x.order === 'O02');
  }
  function overwatchRange(game, u) {
    if (!u || !u.alive || u.proto.fixed || u.form === 'C' || u.role === 'airbase') return 0;
    if (u.direct > 0) return directRange(game, u);
    if (u.indirect > 0) return indirectRange(game, u);
    return 0;
  }
  /** 警戒射击（v1.45）：并入防御姿态。敌方地面单位机动进入射程时自动反应射击；
   *  每单位每回合限 1 次、消耗弹药、需情报 ≥2，被压制的防御方无法警戒射击。 */
  function tryOverwatch(game, mover, from, to, events) {
    if (!K.OVERWATCH.enabled) return;
    if (!mover || !mover.alive || (mover.proto && mover.proto.air)) return;
    const foe = mover.side === 'A' ? 'B' : 'A';
    for (const d of aliveUnits(game, foe)) {
      if (!isDefendingUnit(d)) continue;
      if (isSuppressed(d)) continue;
      if (d.overwatchUsedTurn === game.turn) continue;
      if ((d.forcedRest || 0) > 0) continue;
      const kind = d.direct > 0 ? 'direct' : (d.indirect > 0 ? 'indirect' : null);
      if (!kind) continue;
      const rng = kind === 'direct' ? directRange(game, d) : indirectRange(game, d);
      if (hdist(d, mover) > rng) continue;
      if (kind === 'direct' && !hasLOS(game.map, d, mover)) continue;
      if (kind === 'direct' && smokeBlocksLOS(game, d, mover)) continue;   // v1.48：烟幕遮断直瞄
      if (!inTargetArc(d, mover)) continue;                                // v1.48：目标弧外的机动不触发警戒射击
      if (intelOf(game, d.side, mover.id) < 2) continue;
      if (isAirAssaultUnit(d) && d.ammo <= 0) continue;
      const cost = kind === 'direct' ? ((d.proto.weapon === 'atgm') ? AMMO_COST.ap : AMMO_COST.direct) : AMMO_COST.indirect;
      if (!isAirAssaultUnit(d) && d.ammo < cost) continue;
      d.overwatchUsedTurn = game.turn;
      if (!isAirAssaultUnit(d)) { spendAmmo(game, d, cost); d.ammo = Math.max(0, d.ammo - cost); }
      const shot = rollShot(game, d, mover, kind);
      const tier0 = mover.tier;
      if (shot.hit) {
        applyDamage(game, mover, shot.damage, d, events, 'overwatch');
        mover.morale = clamp(mover.morale + K.MORALE_HIT, 0, 100);
        game.contactTurn.set(d.side + ':' + mover.id, game.turn);
        if (kind === 'indirect' || (d.proto && d.proto.art)) applySuppression(game, mover, events, d, '警戒射击');
      }
      const g = hitGrade(mover, shot.hit, tier0);
      events.push({
        type: 'overwatch', side: d.side, unit: d.id, target: mover.id, targetName: mover.name, kind: kind,
        hit: shot.hit, damage: shot.damage, H: shot.calc.H, tierLoss: g.tierLoss, killed: g.killed, grade: g.grade,
        text: d.name + ' 警戒射击 ' + mover.name + '：' + g.label, key: shot.hit
      });
      if (!mover.alive) break;
    }
  }
  function doMove(game, u, o, events) {
    if (!o.path || !o.path.length) return;
    const forced = !!o.forced;
    const from = { q: u.q, r: u.r };
    const jumper = isAirAssaultUnit(u);
    // v1.48 兜底：路径中若出现被其他占据体占据的格，截断到前一格（AI / 脚本绕过校验时也不可重叠）
    let path = o.path;
    if (K.STACKING.enabled && !jumper) {
      const grp = occupancyGroupOf(game, u);
      for (let i = 0; i < path.length; i++) {
        if (foreignOccupant(game, path[i].q, path[i].r, grp)) { path = path.slice(0, i); break; }
      }
      if (!path.length) {
        events.push({ type: 'move_blocked', side: u.side, unit: u.id, text: u.name + ' 原地未动：预定落点已被其他单位占据（单位不可重叠）' });
        return;
      }
    }
    const last = path[path.length - 1];
    u.q = last.q; u.r = last.r;
    u.stance = 'moving';
    u.exposed = false;
    // 机动后朝向 = 最后一步方向（v1.48 · A7）
    setFacing(u, hexDirIndex(path.length >= 2 ? path[path.length - 2] : from, last));
    // 指挥所移动：本回合指挥链中断（下回合自动恢复，《04》§9，v1.27）
    if (u.uid === 'U14') {
      u.movedThisTurn = true;
      events.push({ type: 'cmdchain_broken', side: u.side, unit: u.id, text: u.name + ' 转移指挥位置，本回合指挥链中断，下回合自动恢复', key: true });
    }
    // 蛙跳 / 空降：不吃机动值与弹药（自带弹药，脱离补给链）
    const cost = jumper ? 0 : pathCost(game.map, path, moveIsFlat(u, forced));
    spendAmmo(game, u, Math.min(u.ammo, cost * K.AMMO_MOVE_PER_MP));
    u.ammo = Math.max(0, u.ammo - cost * K.AMMO_MOVE_PER_MP);
    // 工兵开路（v1.20）：途经复杂地形自动开辟通路，此后该格对全员只算 1 点移动力
    if (u.proto.clearing) {
      const opened = [];
      for (const step of path) {
        const c = game.map.cells.get(hkey(step.q, step.r));
        if (!c || c.road) continue;
        if (TERRAIN[c.terrain].mp >= 3) { c.road = true; opened.push(step); }
      }
      if (opened.length) {
        events.push({ type: 'road_open', side: u.side, unit: u.id, count: opened.length, text: u.name + ' 沿途开辟通路 ' + opened.length + ' 处，复杂地形通行条件改善', key: true });
      }
    }
    if (jumper) {
      events.push({
        type: 'move', side: u.side, unit: u.id, to: { q: last.q, r: last.r }, from: from, path: path.slice(),
        text: u.name + (u.proto.airdrop ? ' 实施空降' : ' 实施蛙跳机动') + '，抵达 (' + last.q + ',' + last.r + ')'
      });
      return;
    }
    if (forced) {
      // 强行军：无视地形推进，代价是下一回合进入整备、无法开火（《04》§16.9）
      u.forcedRest = K.FORCE_MOVE_REST;
      events.push({
        type: 'force_move', side: u.side, unit: u.id, to: { q: last.q, r: last.r },
        from: from, path: path.slice(),
        text: u.name + ' 强行军至 (' + last.q + ',' + last.r + ')，需整备 ' + K.FORCE_MOVE_REST + ' 回合，本回合无法开火', key: true
      });
      tryOverwatch(game, u, from, last, events);
      return;
    }
    events.push({ type: 'move', side: u.side, unit: u.id, to: { q: last.q, r: last.r }, from: from, path: path.slice(), text: u.name + ' 机动至 (' + last.q + ',' + last.r + ')，完成阵地转移' });
    tryOverwatch(game, u, from, last, events);
  }
  function doHold(game, u, o, events) {
    u.stance = 'defend';
    events.push({ type: 'hold', side: u.side, unit: u.id, text: u.name + ' 转入防御，就地坚守' });
  }
  /** O17 烟幕（v1.48 · A6/J）：炮兵曲射发烟 / 工兵手榴弹发烟，遮挡视线并遮蔽区内目标 */
  function doSmoke(game, u, o, events) {
    const t = o.targetHex;
    if (!t) return;
    if (u.role !== 'engineer') {
      spendAmmo(game, u, AMMO_COST.indirect);
      u.ammo = Math.max(0, u.ammo - AMMO_COST.indirect);
    }
    if (!game.smokes) game.smokes = [];
    // 同一格里已有的烟幕 → 刷新持续回合（不叠加）
    const ex = game.smokes.find(s => s.q === t.q && s.r === t.r && s.side === u.side && s.turnsLeft > 0);
    if (ex) ex.turnsLeft = K.SMOKE.turns;
    else {
      game.smokes.push({
        id: 'SM' + (game.nextSmokeId++), side: u.side, q: t.q, r: t.r,
        radius: K.SMOKE.radius, turnsLeft: K.SMOKE.turns, createdTurn: game.turn, byName: u.name
      });
    }
    events.push({
      type: 'smoke', side: u.side, unit: u.id, targetHex: { q: t.q, r: t.r }, radius: K.SMOKE.radius, turns: K.SMOKE.turns,
      text: u.name + ' 在 (' + t.q + ',' + t.r + ') 地域投放烟幕（半径 ' + K.SMOKE.radius + ' 格，持续 ' + K.SMOKE.turns + ' 回合）：遮挡视线并对区内目标形成遮蔽', key: true
    });
  }
  /** 烟幕计时（投放当回合不衰减，之后每回合 −1，归零消散） */
  function smokePhase(game, events) {
    if (!game.smokes || !game.smokes.length) return;
    for (const s of game.smokes) {
      if (s.createdTurn === game.turn) continue;
      if (s.turnsLeft > 0) s.turnsLeft -= 1;
      if (s.turnsLeft === 0) {
        events.push({ type: 'smoke_dissipate', side: s.side, targetHex: { q: s.q, r: s.r }, text: '烟幕在 (' + s.q + ',' + s.r + ') 地域消散' });
      }
    }
    game.smokes = game.smokes.filter(s => s.turnsLeft > 0);
  }
  /** 疲劳结算（v1.48 · A6/J）：机动 / 开火 +1，防御 / 待机 −2；疲劳过高额外扣士气 */
  function fatiguePhase(game, events) {
    const STRAIN = ['O01', 'O03', 'O11', 'O12', 'O16', 'O17'];
    for (const u of game.units) {
      if (!u.alive || u.withdrawn || u.form === 'C' || u.role === 'airbase') continue;
      const fought = (u.orders || []).some(o => STRAIN.indexOf(o.order) >= 0);
      const prev = u.fatigue || 0;
      const next = clamp(prev + (fought ? K.FATIGUE.perActive : -K.FATIGUE.restRecover), 0, K.FATIGUE.max);
      u.fatigue = next;
      if (next >= K.FATIGUE.moraleThreshold) {
        u.morale = clamp(u.morale + K.FATIGUE.moraleHit, 0, 100);
        if (prev < K.FATIGUE.moraleThreshold) {
          events.push({
            type: 'fatigue', side: u.side, unit: u.id, fatigue: next,
            text: u.name + ' 连续作战疲劳累积至 ' + next + '/' + K.FATIGUE.max + '：命中与火力下降，士气持续消耗', key: true
          });
        }
      }
    }
  }

  function supplyPhase(game, events) {
    for (const side of ['A', 'B']) {
      // 基地状态通报：受打击 / 被压制 → 补给效率同比下降
      for (const base of aliveUnits(game, side)) {
        if (base.role !== 'logistics') continue;
        const eff = supplyBaseEfficiency(game, base);
        base.supplyEff = eff;
        if (eff < 1) {
          const why = [];
          const str = K.STR_FACTOR[clamp(base.tier, 0, 4)];
          if (str < 1) why.push('受打击（' + K.STR_TIER_NAME[clamp(base.tier, 0, 4)] + '）');
          const ew = ewStatus(game, base);
          if (ew.ratio > 0) why.push('遭' + EW_TIER_LABEL[ew.tier] + '（' + Math.round(ew.ratio * 100) + '%）');
          events.push({
            type: 'supply_degraded', side: side, unit: base.id, eff: eff,
            text: base.name + (why.length ? why.join('、') : '状态不佳') + '，补给效率降至 ' + Math.round(eff * 100) + '%', key: true
          });
        }
      }
      for (const u of aliveUnits(game, side)) {
        if (u.form === 'C') continue;         // 节点用发数制，不适用《04》§8（《03》§19.6）
        const was = u.supplyOk;
        const st = supplyStatusOf(game, u);
        u.supplyOk = st.ok;
        u.supplyEff = st.eff;
        if (st.ok) {
          if (!st.self) u.ammo = Math.min(u.ammoMax, u.ammo + Math.round(K.SUPPLY.rate * st.eff));
        } else if (was) {
          events.push({ type: 'supply_cut', side: side, unit: u.id, text: u.name + ' 失去补给：' + st.reason, key: true });
        }
      }
    }
  }
  function nodePhase(game, events) {
    for (const u of aliveUnits(game)) {
      if (u.form !== 'C') continue;
      u.nodeMp = u.nodeMpMax;               // 节点机动预算每回合重置
      if (u.nodeState === 'deploying') {
        u.nodeDeployLeft--;
        if (u.nodeDeployLeft <= 0) {
          u.nodeDeployLeft = 0; u.nodeState = 'ready';
          events.push({ type: 'node_ready', side: u.side, unit: u.id, text: u.name + ' 火力节点部署完成，转入战备值班，具备打击条件', key: true });
        }
      } else if (u.nodeState === 'empty' || u.nodeState === 'reloading') {
        u.nodeReloadLeft--;
        if (u.nodeReloadLeft <= 0) {
          u.nodeReloadLeft = 0; u.nodeRounds = u.nodeRoundsMax; u.nodeState = 'ready';
          events.push({ type: 'node_reload', side: u.side, unit: u.id, text: u.name + ' 再装填完成，备弹 ' + u.nodeRoundsMax + ' 发' });
        }
      }
    }
  }
  function moralePhase(game, events) {
    for (const u of aliveUnits(game)) {
      if (u.form === 'C') continue;         // 节点不挂载士气（《03》§19.6）
      // 指挥链判定（《04》§9）：脱链每回合 −12 士气
      const wasChain = u.chainOk;
      u.chainOk = inCommandChain(game, u);
      if (wasChain && !u.chainOk) {
        events.push({ type: 'offchain', side: u.side, unit: u.id, text: u.name + ' 脱离指挥链，指挥协同中断', key: true });
      }
      if (!u.chainOk) {
        // 指挥链加速（《03》§20.2.4）：通信卫星覆盖区内的脱链士气惩罚减半（实现口径，V0.5-D）
        // 注意：K.MORALE_OFFCHAIN 本身是负值，这里取一半必须再取负，否则惩罚会翻成奖励
        const comms = spaceCardsOf(game, u.side).find(c => c.capabilityId === 'COMMS' && cardCovers(c, u));
        u.morale = clamp(u.morale + (comms ? K.MORALE_OFFCHAIN / 2 : K.MORALE_OFFCHAIN), 0, 100);
      }
      if (!u.supplyOk) {
        u.morale = clamp(u.morale + K.MORALE_NO_SUPPLY, 0, 100);
        // v1.45 断供惩罚加重：弹药持续流失（补给归零）
        if (!isAirAssaultUnit(u) && u.ammo > 0) {
          const beforeAmmo = u.ammo;
          u.ammo = Math.max(0, u.ammo - K.SUPPLY.cut.ammoDecay);
          if (beforeAmmo > 0 && u.ammo <= 0) {
            events.push({ type: 'supply_dry', side: u.side, unit: u.id, text: u.name + ' 补给线中断，弹药耗尽', key: true });
          }
        }
      }
      // v1.45 压制状态递减（施加当回合不递减，持续到下一回合结束）
      if (u.pinnedTurns > 0 && u.pinnedTurn !== game.turn) {
        u.pinnedTurns -= 1;
        if (u.pinnedTurns <= 0) {
          u.pinnedTurns = 0;
          events.push({ type: 'suppression_end', side: u.side, unit: u.id, text: u.name + ' 已从炮火压制中恢复' });
        }
      }
      if (u.ammo <= 0) { u.morale = clamp(u.morale + K.MORALE_NO_AMMO, 0, 100); }
      else if (u.morale < 85) { u.morale = clamp(u.morale + K.MORALE_NATURAL, 0, 100); }
      // 被 3 倍及以上兵力围困（或本回合已遭 3 倍兵力打击）→ 士气大幅下降
      applyOutnumberedMorale(game, u, events, '围困');
      // ---- v1.47 崩溃闭环（C4 / A12）----
      const isStandFaction = isLastStandFaction(u);
      if (isStandFaction) {
        // 种花家：士气有下限（永不归零 → 永不溃退/投降），逆境中转「逆境反击」
        if (u.morale < K.COLLAPSE.lastStand.moraleFloor) u.morale = K.COLLAPSE.lastStand.moraleFloor;
        u.collapseTurns = 0;
        const sr = collapseRiskOf(game, u);
        const inHardship = u.morale <= K.COLLAPSE.moraleThreshold && !!(sr && (sr.supplyCut || sr.outnumbered));
        if (inHardship && !u.lastStand) {
          u.lastStand = true;
          events.push({
            type: 'last_stand', side: u.side, unit: u.id, morale: u.morale,
            text: u.name + ' 陷入绝境却越战越强，转入「逆境反击」：火力 ×' + K.COLLAPSE.lastStand.atkMult +
              '、防御 ×' + K.COLLAPSE.lastStand.defMult + '、命中 +' + Math.round(K.COLLAPSE.lastStand.hitBonus * 100) + '%，被命中即还击（免疫溃退与投降）',
            key: true
          });
        } else if (!inHardship && u.lastStand) {
          u.lastStand = false;
          events.push({ type: 'last_stand_end', side: u.side, unit: u.id, text: u.name + ' 摆脱绝境，「逆境反击」状态解除' });
        }
      } else {
        const risk = collapseRiskOf(game, u);
        if (risk && risk.triple) {
          u.collapseTurns = (u.collapseTurns || 0) + 1;
          if (u.collapseTurns >= K.COLLAPSE.turns) {
            resolveCollapse(game, u, events, risk);
            continue;                       // 已退出战场，后续判定跳过
          }
          // 崩溃边缘：先报警一回合（士气保底 1，避免被「士气归零」直接抹掉，把出口让给崩溃/投降判定）
          u.morale = clamp(u.morale + K.COLLAPSE.warnMoraleHit, 1, 100);
          events.push({
            type: 'collapse_warn', side: u.side, unit: u.id, risk: risk.risk, turns: u.collapseTurns,
            factors: risk.factors.map(f => f.name),
            text: u.name + ' 崩溃边缘（' + risk.factors.map(f => f.name).join(' + ') + '）：再过 1 回合仍未解除即崩溃',
            key: true
          });
        } else if (u.collapseTurns) {
          u.collapseTurns = 0;
          events.push({ type: 'collapse_relieved', side: u.side, unit: u.id, text: u.name + ' 压力缓解，脱离崩溃边缘' });
        }
      }
      // 士气归零溃退：种花家部队免疫；处于崩溃边缘的单位由崩溃判定处置（见上）
      if (u.morale <= 0 && !isStandFaction && !(u.collapseTurns > 0)) {
        u.alive = false;
        events.push({ type: 'rout', side: u.side, unit: u.id, name: u.name, text: u.name + ' 士气崩溃，部队溃散', key: true });
      }
    }
    if (game.ewEffect) {
      game.ewEffect.duration -= 1;
      if (game.ewEffect.duration <= 0) game.ewEffect = null;
    }
    // 临时电子战覆盖区倒计时（《04》§16.17）
    if (game.ewTemp && game.ewTemp.length) {
      game.ewTemp = game.ewTemp.filter(z => {
        z.turns -= 1;
        return z.turns > 0;
      });
    }
    // 指挥所移动标记复位：下回合自动恢复指挥链（《04》§9，v1.27）
    for (const u of game.units) u.movedThisTurn = false;
    for (const u of aliveUnits(game)) {
      if (u.proto.deploy > 0 && u.deployLeft > 0) u.deployLeft--;
      // 强行军整备计时（每回合递减；《04》§16.9）
      if (u.forcedRest > 0) u.forcedRest--;
    }
  }
  function cpPhase(game, events) { /* CP 每回合重置，不累积（《04》§9） */ }

  function updateVP(game, events) {
    for (const vp of game.scenario.vps) {
      let occA = 0, occB = 0;
      for (const u of aliveUnits(game)) {
        if (u.q === vp.q && u.r === vp.r) { if (u.side === 'A') occA++; else occB++; }
      }
      const prev = vp.owner;
      // 占领即锁定：离开控制点**不会**丢失控制点，只有被敌方以更多兵力占据才易手。
      // （v1.7 修正：原实现每回合按占位重算，AI 一占领就走开 → 87% 的对局控制点 0:0）
      if (occA > occB) vp.owner = 'A';
      else if (occB > occA) vp.owner = 'B';
      // 占位相等时：已有归属则保持，未占领则保持无主
      if (prev !== vp.owner) {
        events.push({ type: 'vp', vp: vp.id, owner: vp.owner, text: '第 ' + String(vp.id).replace(/^VP/, '') + ' 号控制点' + (vp.owner === 'A' ? '被我方夺占' : vp.owner === 'B' ? '被敌方夺占' : '解除控制，转为无主') });
      }
    }
    // v1.45：记录控制点优势连续领先回合数（用于「战役目标达成」早胜）
    if (!game.vpLeadStreak) game.vpLeadStreak = { A: 0, B: 0 };
    const total = game.scenario.vps.length;
    const s = score(game);
    const need = Math.floor(total / 2) + 1;   // 严格过半
    if (total > 0 && s.A - s.B >= K.VP_WIN_MARGIN && s.A >= need) game.vpLeadStreak.A += 1; else game.vpLeadStreak.A = 0;
    if (total > 0 && s.B - s.A >= K.VP_WIN_MARGIN && s.B >= need) game.vpLeadStreak.B += 1; else game.vpLeadStreak.B = 0;
  }

  function score(game) {
    const spec = game.scenario.spec;
    let a = 0, b = 0;
    for (const vp of game.scenario.vps) { if (vp.owner === 'A') a++; else if (vp.owner === 'B') b++; }
    // 节点损毁不计入「全灭」判定（《03》§19.2.8）
    const surviveA = aliveUnits(game, 'A').filter(u => u.form !== 'C').length;
    const surviveB = aliveUnits(game, 'B').filter(u => u.form !== 'C').length;
    // 剩余兵力（兵力档求和）：同分裁决的第二级比较项（v1.11）
    const forceA = aliveUnits(game, 'A').filter(u => u.form !== 'C').reduce((s, u) => s + u.tier, 0);
    const forceB = aliveUnits(game, 'B').filter(u => u.form !== 'C').reduce((s, u) => s + u.tier, 0);
    return { A: a, B: b, surviveA, surviveB, forceA, forceB };
  }

  /** 某方初始有生力量（战斗单位，不含火力节点与空中基地） */
  function initialCombat(game, side) {
    const c = game.initialCombat || {};
    return c[side] || 0;
  }

  function checkEnd(game) {
    const s = score(game);
    const vpTotal = game.scenario.vps.length;
    const hqA = aliveUnits(game, 'A').some(u => u.uid === 'U14');
    const hqB = aliveUnits(game, 'B').some(u => u.uid === 'U14');

    // ── 胜利标准（v1.10）：三条中任一达成即结束 ──────────────────────
    // ① 消灭敌方指挥部
    if (!hqB && hqA) return { winner: 'A', reason: '摧毁敌方指挥部，战役目标达成', score: s };
    if (!hqA && hqB) return { winner: 'B', reason: '我方指挥部被摧毁，战役目标失守', score: s };
    if (!hqA && !hqB) return { winner: 'D', reason: '双方指挥部同时被摧毁，战役无果', score: s };

    // ② 大部分消灭敌方有生力量（v1.45：存活一线战斗单位 ≤ 初始 × 35%，与 initialCombat 同口径，不计机场）
    const killB = Math.floor(initialCombat(game, 'B') * K.WIN_ATTRITION_RATIO);
    const killA = Math.floor(initialCombat(game, 'A') * K.WIN_ATTRITION_RATIO);
    const combatB = aliveUnits(game, 'B').filter(u => u.form !== 'C' && u.role !== 'airbase').length;
    const combatA = aliveUnits(game, 'A').filter(u => u.form !== 'C' && u.role !== 'airbase').length;
    const bDead = combatB <= killB, aDead = combatA <= killA;
    if (bDead && !aDead) return { winner: 'A', reason: '敌有生力量大部分被消灭', score: s };
    if (aDead && !bDead) return { winner: 'B', reason: '我方有生力量大部分被消灭', score: s };
    if (aDead && bDead) return { winner: 'D', reason: '双方有生力量均已大部损失，战役无果', score: s };

    // ③ 全部占领据点
    if (vpTotal > 0 && s.A === vpTotal) return { winner: 'A', reason: '全部控制点已占领，战役目标达成', score: s };
    if (vpTotal > 0 && s.B === vpTotal) return { winner: 'B', reason: '敌方全部控制点已占领，战役目标失守', score: s };

    // ③b 任务型胜利条件（v1.19）：场景可指定「歼灭 / 限时夺点」任务（《04》§10.5）
    const obj = game.scenario.objective || 'T1';
    if (obj === 'KILL') {
      // 「战斗单位」= 一线作战单位：不含火力节点、空中基地与指挥部（指挥部归 W-1 斩首判定）
      const aAlive = aliveUnits(game, 'A').filter(u => u.form !== 'C' && u.role !== 'airbase' && u.uid !== 'U14').length;
      const bAlive = aliveUnits(game, 'B').filter(u => u.form !== 'C' && u.role !== 'airbase' && u.uid !== 'U14').length;
      if (bAlive === 0 && aAlive > 0) return { winner: 'A', reason: '歼灭任务达成：敌方一线作战单位已被全歼', score: s };
      if (aAlive === 0 && bAlive > 0) return { winner: 'B', reason: '歼灭任务达成：我方一线作战单位已被全歼', score: s };
    }
    if (obj === 'TIMED') {
      const need = game.scenario.needVPs || 3;
      if (s.A >= need) return { winner: 'A', reason: '限时夺点任务达成（占领 ' + s.A + '/' + need + ' 个据点）', score: s };
      if (s.B >= need) return { winner: 'B', reason: '限时夺点任务达成（占领 ' + s.B + '/' + need + ' 个据点）', score: s };
    }

    // ③c 控制点优势持续达成战役目标（v1.45）：连续 K.VP_WIN_HOLD_TURNS 回合领先 ≥ VP_WIN_MARGIN 且占过半据点
    const streak = game.vpLeadStreak || { A: 0, B: 0 };
    // 须占严格过半控制点（4 点制需 3 点），避免 2:0 早期锁胜
    const needVp = Math.floor(vpTotal / 2) + 1;
    if (vpTotal > 0 && streak.A >= K.VP_WIN_HOLD_TURNS && s.A - s.B >= K.VP_WIN_MARGIN && s.A >= needVp) {
      return { winner: 'A', reason: '连续 ' + K.VP_WIN_HOLD_TURNS + ' 回合保持控制点优势（' + s.A + ' : ' + s.B + '），战役目标达成', score: s };
    }
    if (vpTotal > 0 && streak.B >= K.VP_WIN_HOLD_TURNS && s.B - s.A >= K.VP_WIN_MARGIN && s.B >= needVp) {
      return { winner: 'B', reason: '敌方连续 ' + K.VP_WIN_HOLD_TURNS + ' 回合保持控制点优势（' + s.B + ' : ' + s.A + '），战役目标失守', score: s };
    }

    // ④ 回合上限：按控制点比分判定；同分则按存活有生力量裁决（v1.11）
    //    高机动使控制点争夺趋于对称，回合上限时的平局率大幅上升（>50%），
    //    而 B10 胜率红线以「非平局」为分母，平局会使所有阵营胜率跌破 35%。
    //    故补充对称的同分裁决：控制点相同 → 比存活战斗单位数；仍相同才判平局。
    if (game.turn >= game.scenario.spec.maxTurns) {
      if (obj === 'TIMED') {
        const need = game.scenario.needVPs || 3;
        const w = s.A === s.B ? 'D' : (s.A > s.B ? 'A' : 'B');
        return { winner: w, reason: '限时夺点任务失败：时限内未占领 ' + need + ' 个据点（' + s.A + ' : ' + s.B + '）', score: s };
      }
      if (s.A !== s.B) return { winner: s.A > s.B ? 'A' : 'B', reason: '回合一到，按控制点比分判定', score: s };
      if (s.surviveA !== s.surviveB) {
        const w = s.surviveA > s.surviveB ? 'A' : 'B';
        return {
          winner: w, score: s,
          reason: '回合一到，控制点同分（' + s.A + ' : ' + s.B + '），按存活有生力量裁决（' + s.surviveA + ' : ' + s.surviveB + '）'
        };
      }
      if (s.forceA !== s.forceB) {
        const w = s.forceA > s.forceB ? 'A' : 'B';
        return {
          winner: w, score: s,
          reason: '回合一到，控制点与单位数均持平，按剩余兵力裁决（' + s.forceA + ' : ' + s.forceB + '）'
        };
      }
      return { winner: 'D', reason: '回合一到，控制点与兵力均持平，战役平局', score: s };
    }
    return null;
  }

  /* =========================================================================
   * 12. AI 指挥官（《03》§13）
   * ====================================================================== */
  /**
   * AI 的多回合推进（v1.17 修正）：
   *   原实现用**单回合机动**作为寻路预算，目标超出一步可达范围时 findPath 直接返回 null，
   *   单位于是「想走却走不动」——双方永远接不上火，抽样口径退化为抢点竞速（B10 失真）。
   *   现在按 **多回合预算** 规划整条路线，再截取本回合机动可达的前缀执行。
   */
  function pathTowardStep(game, u, goal, opts) {
    if (!goal) return null;
    const flat = moveIsFlat(u, false);
    const turns = (opts && opts.turns) || K.AI_ADVANCE_TURNS;
    const stopDist = (opts && opts.stopDist) || 0;   // 保持距离（电子战单位不贴脸，v1.27）
    const extra = (opts && opts.blocked) || null;    // 本回合已被其他单位预定的落点（v1.48）
    const budget = Math.max(u.mob, u.mob * turns);
    // v1.48：目标格已被占据 → 改取目标附近最近的空格（单位不可重叠）
    const grp = occupancyGroupOf(game, u);
    let dest = { q: goal.q, r: goal.r };
    if (foreignOccupant(game, dest.q, dest.r, grp)) {
      let best = null, bd = Infinity;
      for (const h of hrings(goal, 1)) {
        if (!game.map.cells.has(hkey(h.q, h.r))) continue;
        if (foreignOccupant(game, h.q, h.r, grp)) continue;
        if (extra && extra.has(hkey(h.q, h.r))) continue;
        const d = hdist(u, h);
        if (d < bd) { bd = d; best = h; }
      }
      if (!best) return null;
      dest = { q: best.q, r: best.r };
    }
    const plan = planPath(game, u, dest, budget, flat, extra);
    const path = plan.path;
    if (!path || !path.length) {
      const canForce = u.forceMove && (u.forcedRest || 0) === 0;
      if (canForce) {
        const fp = planPath(game, u, dest, budget, true, extra);
        if (fp.path && fp.path.length) {
          // 强行军同样只截取本回合机动值内的前缀（否则校验会以「强行军机动值不足」驳回）
          const fs = [];
          let fc = 0;
          for (const h of fp.path) { fc += K.FORCE_MOVE_MP; if (fc > u.mob) break; fs.push(h); }
          if (fs.length) return { unitId: u.id, order: 'O01', path: fs, forced: true };
        }
      }
      return null;
    }
    // 截断到本回合可达的前缀
    const step = [];
    let cost = 0;
    for (const h of path) {
      if (stopDist > 0 && hdist(h, dest) <= stopDist) break;
      const c = flat ? K.FORCE_MOVE_MP : TERRAIN[cellTerrainId(game.map, h)].mp;
      if (cost + c > u.mob) break;
      cost += c; step.push(h);
    }
    if (!step.length) {
      // 首格地形代价就超出机动 → 装甲可强行军强行推进
      const canForce = u.forceMove && (u.forcedRest || 0) === 0;
      if (canForce) {
        const fp = planPath(game, u, dest, budget, true, extra);
        if (fp.path && fp.path.length) {
          // 强行军同样只截取本回合机动值内的前缀（否则校验会以「强行军机动值不足」驳回）
          const fs = [];
          let fc = 0;
          for (const h of fp.path) { fc += K.FORCE_MOVE_MP; if (fc > u.mob) break; fs.push(h); }
          if (fs.length) return { unitId: u.id, order: 'O01', path: fs, forced: true };
        }
      }
      return null;
    }
    return { unitId: u.id, order: 'O01', path: step, zocStopped: !!plan.zocStopped };
  }
  /** 最近的「双方都未占领」的控制点 */
  function nearestFreeVP(game, from) {
    let best = null, bd = 1e9;
    for (const vp of game.scenario.vps) {
      if (vp.owner) continue;
      const d = hdist(vp, from);
      if (d < bd) { bd = d; best = vp; }
    }
    return best;
  }
  /** 最近的敌方控制点（用于前压夺点） */
  function nearestFoeVP(game, side, from) {
    const foe = side === 'A' ? 'B' : 'A';
    let best = null, bd = 1e9;
    for (const vp of game.scenario.vps) {
      if (vp.owner !== foe) continue;
      const d = hdist(vp, from);
      if (d < bd) { bd = d; best = vp; }
    }
    return best;
  }
  function aiOrders(game, sideArg) {
    const side = sideArg || 'B';
    const diff = game.aiDifficulty || 'standard';
    const orders = [];
    const enemies = aliveUnits(game, side === 'A' ? 'B' : 'A');   // v1.17 修正：原写死 'A'，导致 A 侧 AI 把己方单位当成敌人
    const myUnits = aliveUnits(game, side);
    const randW = K.AI_RANDOM_WEIGHT[diff];
    const skill = K.AI_SKILL[diff] || K.AI_SKILL.standard;
    // 指挥点预算：AI 自己记账，避免下达超量的 CP 类指令（《04》§9）
    let cpLeft = Math.max(0, cpPool(game, side) - cpSpent(game, side));
    // v1.48：本回合落点预定（单位不可重叠）——AI 与玩家共用同一校验口径，先规划先占位
    const reserved = new Set();
    const holdHex = (mo) => {
      if (!mo || !mo.path || !mo.path.length) return mo;
      const l = mo.path[mo.path.length - 1];
      reserved.add(hkey(l.q, l.r));
      return mo;
    };
    const toward = (u2, goal, opts) => holdHex(pathTowardStep(game, u2, goal, Object.assign({ blocked: reserved }, opts || {})));

    for (const u of myUnits) {
      if (u.role === 'airbase') { aiAirOrders(game, u, orders, skill); continue; }
      if (u.form === 'C') { aiNodeOrders(game, u, orders, randW, skill); continue; }
      // 战略火箭军支援（v1.35）：种花家 AI 的指挥所在可用时呼叫齐射（与玩家共用同一校验与扣减）
      if (u.uid === K.ROCKET_SUPPORT.callerUid && rocketHasSupport(game, side)) {
        const rsOrder = aiRocketSupportOrder(game, u, skill, cpLeft);
        if (rsOrder) { orders.push(rsOrder); cpLeft = Math.max(0, cpLeft - K.ROCKET_SUPPORT.cpCost); continue; }
      }
      // 指挥所转移会中断本回合指挥链，并使全军失去补给（v1.40）→ AI 的指挥所原地坚守
      if (u.uid === 'U14') { orders.push({ unitId: u.id, order: 'O02', auto: true }); continue; }
      // v1.27 电子战单位（电子对抗营/连）：把覆盖推到战线，并对敌群实施区域电子压制
      if (u.proto.ewCarrier) {
        aiEwUnitOrders(game, u, orders, skill, cpLeft, reserved);
        const used = orders.filter(o => o.unitId === u.id && o.order === 'O06').length;
        cpLeft = Math.max(0, cpLeft - used);
        continue;
      }
      // 随机化（难度档控制随机权重）——已在控制点据守、或已与敌接触的单位不参与随机游走
      const heldVp = game.scenario.vps.find(v => v.owner === side && v.q === u.q && v.r === u.r);
      const knownAll = enemies.filter(e => intelOf(game, side, e.id) >= 1);
      const contactR = K.AI_CONTACT_MODE === 'vision' ? Math.max(5, u.vis + 3) : Math.max(3, directRange(game, u) + 2);
      const contact = knownAll.filter(e => hdist(u, intelTargetPos(game, side, e)) <= contactR);
      if (!heldVp && !contact.length && game.rng.next() < randW) {
        const roll = game.rng.next();
        if (roll < 0.35 && u.proto.mob > 0) {
          const path = randomWalk(game, u, reserved);
          if (path) orders.push(holdHex({ unitId: u.id, order: 'O01', path }));
        }
        continue;
      }
      // 可见敌人：情报门槛随难度变化（决策质量轴，《04》§12.2）
      const known = enemies.filter(e => intelOf(game, side, e.id) >= skill.intelThreshold);
      // 1) 有可见目标 → 判断能否开火（v1.44：AI 只用最后已知位置算距离/视线/命中，不读取真实坐标）
      const shots = [];
      for (const e of known) {
        // 与引擎 validateOrder 同口径：开火需目标情报 ≥ L2（暴露节点按坐标已确认）
        if (effectiveTargetIntel(game, side, e) < 2) continue;
        const epos = intelTargetPos(game, side, e);
        const opt = fireOption(game, u, epos);
        if (!opt.ok) continue;
        const calc = computeShot(game, u, intelTargetView(game, side, e), opt.kind);
        shots.push({ e, kind: opt.kind, score: calc.ED * calc.H, calc, pos: epos });
      }
      shots.sort((a, b) => b.score - a.score);
      let bestShot = null;
      if (shots.length) {
        if (skill.bestTargetRate >= 1 || shots.length === 1 || game.rng.next() < skill.bestTargetRate) {
          bestShot = shots[0];
        } else {
          // 次优目标：从第 2 名之后随机取一个（低难度 AI 选得不准）
          const pool = shots.slice(1);
          bestShot = pool[Math.floor(game.rng.next() * pool.length)];
        }
      }
      if (bestShot) {
        if (u.proto.deploy > 0 && u.deployLeft > 0) {
          // 未完成部署 → 机动找位或原地
          orders.push({ unitId: u.id, order: 'O02', auto: true });
        } else {
          orders.push({ unitId: u.id, order: 'O03', targetId: bestShot.e.id, mode: bestShot.kind });
          if (u.proto.art) {
            const path = toward(u, bestShot.pos);
            if (path) orders.push(path);
          }
          continue;
        }
      }
      // 1.6) 烟幕支援（v1.48 · A6/J）：炮兵 / 工兵无火力目标时，为刚遭打击的友军遮蔽
      if (smokeCapable(u) && cpLeft >= ORDERS.O17.cp &&
          (u.role === 'engineer' || u.ammo >= AMMO_COST.indirect)) {
        const hurt = aliveUnits(game, side)
          .filter(x => x.id !== u.id && x.form !== 'C' && x.role !== 'airbase' &&
            (x.lastHitTurn === game.turn || x.lastHitTurn === game.turn - 1))
          .sort((a, b) => (a.tier - b.tier) || (a.morale - b.morale))[0];
        if (hurt) {
          const d = hdist(u, hurt);
          const inRange = u.role === 'engineer' ? d <= K.SMOKE.engineerRadius : d <= indirectRange(game, u);
          if (inRange) {
            orders.push({ unitId: u.id, order: 'O17', targetHex: { q: hurt.q, r: hurt.r } });
            cpLeft = Math.max(0, cpLeft - ORDERS.O17.cp);
            continue;
          }
        }
      }
      // 1.5) 据守 vs 推进（v1.17）：站在本方据点上的单位，**敌方逼近时迎敌**，否则据守
      //     （控制点采用「占领即锁定」，不据守就会被敌方重新夺回，《04》§10.3）
      if (heldVp && !contact.length) { orders.push({ unitId: u.id, order: 'O02', auto: true }); continue; }
      // 2) 侦察已改为自动（v1.33）：侦察单位直接按常规逻辑接敌 / 向前推进，
      //    不再消耗主动指令或 CP；情报扫描由 autoReconPhase() 在结算开始时统一执行。
      // 3) 向最近已知敌人机动
      if (known.length) {
        let nearest = known[0];
        for (const e of known) if (hdist(u, intelTargetPos(game, side, e)) < hdist(u, intelTargetPos(game, side, nearest))) nearest = e;
        const mo = toward(u, intelTargetPos(game, side, nearest));
        if (mo) { orders.push(mo); continue; }
      }
      // 4) 向控制点推进（v1.17）：优先双方都未占领的点；没有空点则前压夺回敌方据点
      const free = nearestFreeVP(game, u);
      if (free) {
        const mo = toward(u, free);
        if (mo) { orders.push(mo); continue; }
      }
      const foeVp = nearestFoeVP(game, side, u);
      if (foeVp) {
        const mo = toward(u, foeVp);
        if (mo) { orders.push(mo); continue; }
      }
      // 5) 原地防御
      orders.push({ unitId: u.id, order: 'O02', auto: true });
    }
    return orders;
  }

  /** 战略火箭军支援的 AI 决策（v1.35）：按难度精度链纪律选已侦察敌群中价值最高的目标区 */
  function aiRocketSupportOrder(game, hq, skill, cpLeft) {
    const rs = K.ROCKET_SUPPORT;
    const side = hq.side, foe = side === 'A' ? 'B' : 'A';
    if (cpLeft < rs.cpCost) return null;
    const st = rocketState(game, side);
    if (st.left <= 0 || game.turn < (st.readyTurn || 0)) return null;
    if (!commandChainState(game, side).up) return null;
    if (ewStatus(game, hq).tier === 'heavy') return null;      // 重度电子压制无法下达主动指令
    const minChain = K.CHAIN_RANK[(skill && skill.nodeMinChain) || 'unconfirmed_coord'] || 0;
    const known = aliveUnits(game, foe).filter(e => !e.proto.air && intelOf(game, side, e.id) >= rs.reconIntel);
    if (!known.length) return null;
    let best = null, bestScore = -1;
    for (const e of known) {
      const targetHex = intelTargetPos(game, side, e);
      const chain = rocketChainState(game, side, targetHex);
      if ((K.CHAIN_RANK[chain] || 0) < minChain) continue;
      const r = rocketRadius(chain);
      // 价值：区内已侦察目标数量与坚韧度（优先高价值集群），已确认坐标加权
      const inArea = known.filter(x => hdist(intelTargetPos(game, side, x), targetHex) <= r);
      const value = inArea.reduce((s, x) => s + (100 + x.def * 2 + (intelOf(game, side, x.id) >= rs.minIntel ? 80 : 0)), 0);
      const score = (chain === 'confirmed' ? 1000 : 400) + value - hdist(hq, targetHex);
      if (score > bestScore) { bestScore = score; best = targetHex; }
    }
    if (!best) return null;
    return { unitId: hq.id, order: 'O16', targetHex: best };
  }

  /** 电子战单位的 AI 行为（v1.27，《04》§16.17）
   *  ① 视野内出现 ≥2 个敌方单位 → 用 O06 把**区域电子压制**投到敌群重心（1 CP）
   *  ② 否则向最近的已知敌人推进，但**保持 5 hex 距离**（电子战单位不能开火，DEF 低，不贴脸）
   *  ③ 无敌情 → 原地防御 */
  function aiEwUnitOrders(game, u, orders, skill, cpLeft, reserved) {
    const side = u.side;
    const foe = side === 'A' ? 'B' : 'A';
    const ewF = K.EW_FORCE[factionOf(game, side).id];
    const thr = (skill && skill.intelThreshold) || 2;
    const known = aliveUnits(game, foe).filter(e => intelOf(game, side, e.id) >= thr);
    const vr = Math.ceil(effectiveVision(game, u));
    if (ewF && ewF.power && cpLeft > 0) {
      const inVis = known.filter(e => hdist(u, intelTargetPos(game, side, e)) <= vr);
      if (inVis.length >= 2) {
        let cq = 0, cr = 0;
        inVis.forEach(e => { const p = intelTargetPos(game, side, e); cq += p.q; cr += p.r; });
        const center = { q: Math.round(cq / inVis.length), r: Math.round(cr / inVis.length) };
        const p0 = intelTargetPos(game, side, inVis[0]);
        const target = hdist(u, center) <= vr ? center : { q: p0.q, r: p0.r };
        orders.push({ unitId: u.id, order: 'O06', sub: 'EW', targetHex: target, auto: true });
        return;
      }
    }
    if (known.length) {
      let nearest = known[0];
      for (const e of known) if (hdist(u, intelTargetPos(game, side, e)) < hdist(u, intelTargetPos(game, side, nearest))) nearest = e;
      const np = intelTargetPos(game, side, nearest);
      if (hdist(u, np) > 5) {
        const mo = pathTowardStep(game, u, np, { stopDist: 5, blocked: reserved });
        if (mo) { orders.push(mo); return; }      }
    }
    orders.push({ unitId: u.id, order: 'O02', auto: true });
  }

  /** 空中基地的 AI 行为（v1.32）：与玩家共用同一套「任务 + 目标 + 突防方式」推荐 */
  function aiAirOrders(game, base, orders, skill) {
    const b = base.airBase;
    if (!b || b.state !== 'active' || b.prepTurnsLeft > 0) return;
    const pri = { airsuperiority: 0, ew: 1, precision: 2, carpet: 2, strike: 3, recon: 4, sead: 5 };
    const plans = airPlan(game, base.side).filter(p => p.baseId === base.id && !p.auto && p.state === 'ready' && p.order && p.ok);
    plans.sort((x, y) => (pri[x.mission] === undefined ? 9 : pri[x.mission]) - (pri[y.mission] === undefined ? 9 : pri[y.mission]));
    let used = base.orders.filter(o => o.order === 'O11').length;
    for (const p of plans) {
      if (used >= (b.wavesReady || 0)) break;
      // 低难度 AI 可能犹豫，放弃部分推荐（电子压制 / 制空巡逻属条令动作，不随机放弃）
      if (skill && skill.bestTargetRate < 1 && p.mission !== 'ew' && p.mission !== 'airsuperiority' &&
          game.rng.next() >= skill.bestTargetRate) continue;
      orders.push(Object.assign({ unitId: base.id }, p.order));
      used++;
    }
  }
  /** 未知区域中离敌方最近的格（v1.41：AI 空中侦察选点用） */
  function unknownHexNear(game, side, foes) {
    const own = game.exploredBy && game.exploredBy[side];
    let best = null, bestD = Infinity;
    for (const c of game.map.cells.values()) {
      if (own && own.has(hkey(c.q, c.r))) continue;
      let d = Infinity;
      for (const e of foes) d = Math.min(d, hdist(c, e));
      if (d < bestD) { bestD = d; best = { q: c.q, r: c.r }; }
    }
    return best;
  }
  /** 敌群最密集处（AI 区域电子压制选点，v1.27）：以某敌单位为中心统计 3 hex 内的敌人数 */
  function densestEnemyCluster(game, side, base, f, minIntel) {
    const foe = side === 'A' ? 'B' : 'A';
    const scouted = airScoutedOps(game, side);
    const list = aliveUnits(game, foe).filter(e => intelOf(game, side, e.id) >= minIntel &&
      (hdist(base, intelTargetPos(game, side, e)) <= f.radius || (scouted && isDetectedBy(game, side, e))));
    if (list.length < 3) return null;
    let best = null, bestN = 0;
    for (const e of list) {
      const ep = intelTargetPos(game, side, e);
      const grp = list.filter(x => hdist(ep, intelTargetPos(game, side, x)) <= 3);
      if (grp.length > bestN) {
        bestN = grp.length;
        let cq = 0, cr = 0;
        grp.forEach(x => { const p = intelTargetPos(game, side, x); cq += p.q; cr += p.r; });
        best = { q: Math.round(cq / grp.length), r: Math.round(cr / grp.length) };
      }
    }
    return bestN >= 3 ? best : null;
  }

  /** 火力节点的 AI 行为（《03》§19.3 指挥阶段 → §19.2.5 打后撤） */
  function aiNodeOrders(game, u, orders, randW, skill) {
    if (u.nodeState !== 'ready') { orders.push({ unitId: u.id, order: 'O02', auto: true }); return; }
    const foe = u.side === 'A' ? 'B' : 'A';
    const minChain = K.CHAIN_RANK[(skill && skill.nodeMinChain) || 'no_recon'] || 0;
    let best = null, bestScore = -1;
    for (const e of aliveUnits(game, foe)) {
      if (intelOf(game, u.side, e.id) < K.NODE_RECON_INTEL) continue;
      const epos = intelTargetPos(game, u.side, e);
      if (hdist(u, epos) > u.nodeRange) continue;
      const chain = nodeChainState(game, u.side, epos);
      // 纪律性：难度越低，越愿意在没有完整精度链时把火箭打出去
      if ((K.CHAIN_RANK[chain] || 0) < minChain) continue;
      const score = (chain === 'confirmed' ? 1000 : chain === 'unconfirmed_coord' ? 400 : 100) - hdist(u, epos);
      if (score > bestScore) { bestScore = score; best = { e, chain, pos: epos }; }
    }
    if (!best) { orders.push({ unitId: u.id, order: 'O02', auto: true }); return; }
    const targetHex = { q: best.pos.q, r: best.pos.r };
    const order = { unitId: u.id, order: 'O12', targetHex: targetHex };
    const path = nodeDisengagePath(game, u, targetHex);
    if (path) order.disengage = { path: path };
    orders.push(order);
  }
  /** 打后撤路径：在节点机动值内找一个远离目标、最好能遮蔽视线的空位 */
  function nodeDisengagePath(game, u, targetHex) {
    const cands = [];
    const grp = occupancyGroupOf(game, u);
    for (const h of hrings(u, u.nodeMp)) {
      if (foreignOccupant(game, h.q, h.r, grp)) continue;
      const plan = planPath(game, u, h, u.nodeMp);
      const path = plan.path;
      if (!path || !path.length) continue;
      const cost = pathCost(game.map, path);
      if (cost > u.nodeMp) continue;
      const safe = hasLOS(game.map, h, targetHex) ? 0 : 2;
      cands.push({ path, score: hdist(h, targetHex) * 2 + safe - cost });
    }
    if (!cands.length) return null;
    cands.sort((a, b) => b.score - a.score);
    return cands[0].path;
  }
  /** 最近的、**尚未被本方控制**的控制点（距离必须相对单位自身计算，v1.7 修正） */
  function pathToward(game, u, goal, budget) {
    const plan = planPath(game, u, goal, budget, moveIsFlat(u, false));
    return plan.path && plan.path.length ? plan.path : null;
  }
  /**
   * AI 的机动决策（v1.7）：装甲单位在**地形阻力过大**或**常规路径走不到**时改用「强行军」。
   * 强行军代价是下一回合无法开火，因此只在推进价值明显高于火力准备时才用。
   */
  function randomWalk(game, u, reserved) {
    const grp = occupancyGroupOf(game, u);
    const foe = u.side === 'A' ? 'B' : 'A';
    for (let i = 0; i < 6; i++) {
      const nb = hneighbors(u)[Math.floor(game.rng.next() * 6)];
      if (!game.map.cells.has(hkey(nb.q, nb.r))) continue;
      if (TERRAIN[cellTerrainId(game.map, nb)].mp > u.mob) continue;
      if (foreignOccupant(game, nb.q, nb.r, grp)) continue;                  // v1.48：不可重叠
      if (reserved && reserved.has(hkey(nb.q, nb.r))) continue;
      if (inZoc(game, foe, nb) && game.rng.next() < 0.5) continue;           // v1.48：尽量不主动踏入控制区
      return [nb];
    }
    return null;
  }
  /* =========================================================================
   * 13. 游戏生命周期
   * ====================================================================== */
  function createGame(opts) {
    const o = opts || {};
    const scenarioId = o.scenario || 'S1';
    const template = SCENARIOS[scenarioId];
    if (!template) throw new Error('未知战场：' + scenarioId);
    // 每个对局持有一份独立的场景规格副本：全局场景表是只读的，
    // 否则任何一处对 spec 的改写（如调回合上限）都会污染此后所有对局。
    const scenario = Object.assign({}, template, {
      terrainWeights: Object.assign({}, template.terrainWeights)
    });
    const seed = (o.seed === undefined ? 20261129 : o.seed) >>> 0;
    const rng = makeRng(seed);
    const map = createMap(scenario, rng);
    const game = {
      seed, rng,
      scenario: {
        id: scenario.id, name: scenario.name, spec: scenario, vps: map.vps,
        // 任务目标（v1.19）：KILL 歼灭 / TIMED 限时夺点 / T1 标准推演
        objective: scenario.objective || 'T1',
        needVPs: scenario.needVPs || 0,
        objectiveText: scenario.objectiveText || ''
      },
      map,
      units: [],
      intel: new Map(),
      intelPos: new Map(),
      explored: new Set(),
      exploredBy: { A: new Set(), B: new Set() },   // 各方已探测区域（补给投送范围，v1.40）
      contactTurn: new Map(),
      turn: 1,
      roundsPlayed: 0,          // 已打完的回合数（终局那回合也计入）
      phase: 'brief',          // brief | deploy | command | resolve | debrief
      playerFaction: o.playerFaction || 'CN',
      aiFaction: o.aiFaction || 'RF',
      aiDifficulty: o.aiDifficulty || 'standard',
      nextUnitId: 1,
      formations: [],
      nextFormationId: 1,
      spaceCards: [],
      nextSpaceCardId: 1,
      spaceProgramIntel: { A: 0, B: 0 },   // 对敌方天基计划的探测等级
      asatCharges: { A: K.SPACE.asatCharges, B: K.SPACE.asatCharges },
      // 战略火箭军支援（v1.35）：{ left 剩余次数, max 上限, readyTurn 恢复可用的回合号, used 已呼叫, lastTarget 最近目标 }
      rocketSupport: {
        A: { left: K.ROCKET_SUPPORT.charges, max: K.ROCKET_SUPPORT.charges, readyTurn: 0, used: 0, lastTarget: null },
        B: { left: K.ROCKET_SUPPORT.charges, max: K.ROCKET_SUPPORT.charges, readyTurn: 0, used: 0, lastTarget: null }
      },
      log: [],
      stats: { ammoSpent: { A: 0, B: 0 } },   // 评分用累计器（不影响规则）
      result: null,
      ewEffect: null,
    ewTemp: [],                  // 临时电子战覆盖区（O06 展开，v1.27）
      focus: null,
      clusters: [],            // 集群（《04》§16.15）
            nextClusterId: 1,
      interdictions: [],        // 战场遮断区（《04》§16.14）
      nextInterdictionId: 1,
      smokes: [],               // 烟幕区（v1.48 · A6/J）：{ id, side, q, r, radius, turnsLeft }
      nextSmokeId: 1
    };
    game.units = game.units.concat(spawnUnits(game, game.playerFaction, 'A', 'A'));    game.units = game.units.concat(spawnUnits(game, game.aiFaction, 'B', 'B'));
    // 初始有生力量（胜利判定②「大部分消灭」的基准，《04》§10.4）
    game.initialCombat = { A: countCombatUnits(game.playerFaction), B: countCombatUnits(game.aiFaction) };
    // 空中基地：各方一个前沿机场（形态 B 的来源，《03》§18.2.1）
    spawnAirBase(game, 'A', 1, 2);
    spawnAirBase(game, 'B', scenario.width - 2, scenario.height - 3);
    // 天基能力卡：按阵营「天基覆盖」标签配置常驻卡（形态 D，《03》§20.2.1）
    spawnSpaceCards(game, 'A');
    spawnSpaceCards(game, 'B');
    // 部署区包围盒：只暴露"敌方集结区"这一层情报，不暴露具体位置（《02》§3.4 敌情估计）
    game.deployZone = {};
    for (const side of ['A', 'B']) {
      const us = game.units.filter(u => u.side === side);
      if (!us.length) continue;
      game.deployZone[side] = {
        minQ: Math.min(...us.map(u => u.q)), maxQ: Math.max(...us.map(u => u.q)),
        minR: Math.min(...us.map(u => u.r)), maxR: Math.max(...us.map(u => u.r))
      };
    }
    game.phase = 'deploy';
    return game;
  }

  function startBattle(game) {
    game.phase = 'command';
    clearOrders(game, 'A');
    clearOrders(game, 'B');
  }

  function endCommandPhase(game) {
    // AI 下令（隐藏）：统一走 submitOrder，保证资源扣减与合法性判定与玩家一致
    const orders = aiOrders(game);
    for (const o of orders) {
      const u = unitById(game, o.unitId);
      if (!u) continue;
      submitOrder(game, o.unitId, o);
    }
    // 自动托管兜底（v1.33）：双方所有本回合尚未下令的单位统一补齐自动行为，
    // 保证玩家与 AI 在「待机防御 / 自动筑垒 / 自动补给 / 自动电子压制」上完全对称。
    for (const side of ['A', 'B']) {
      for (const o of autoFallbackOrders(game, side)) {
        if (!unitById(game, o.unitId)) continue;
        submitOrder(game, o.unitId, o);
      }
    }
    game.phase = 'resolve';
    const turnNo = game.turn;          // 结算前回合号：resolveTurn 内部会自增 game.turn
    const res = resolveTurn(game);
    game.log.push({ turn: turnNo, events: res.events });
    game.phase = game.result ? 'debrief' : 'command';
    return res;
  }

  /* =========================================================================
   * 13b. 战情通报（v1.36）：将回合事件整理为规范的军语通报
   * ====================================================================== */
  const BRIEF_GROUPS = [
    { id: 'fire', name: '火力打击', types: ['fire', 'focus', 'cluster_attack', 'cluster_attack_ordered', 'node_fire', 'node_hit', 'node_noop', 'node_degraded', 'node_fire_blocked', 'node_disengage', 'node_disengage_failed', 'node_stuck', 'node_exposed', 'fire_deploying', 'fire_noammo', 'noop'] },
    { id: 'rocket', name: '战略火箭军支援', types: ['rocket_support', 'rocket_hit', 'rocket_summary', 'rocket_exposed', 'rocket_noop', 'rocket_degraded', 'rocket_support_blocked'] },
    { id: 'air', name: '空军作战', types: ['air_sortie', 'air_noop', 'air_superiority', 'air_escort', 'air_intercepted', 'air_formation_lost', 'air_formation_stranded', 'air_combat', 'air_recon', 'air_sead', 'air_ew', 'air_hit', 'strategic_strike', 'air_maint_start', 'air_formation_ready', 'awacs_rotation', 'awacs_exhausted', 'awacs_ready'] },
    { id: 'space', name: '天基支援与反导', types: ['space_pass', 'space_mda_warning', 'ad_mda_warn', 'space_intercept', 'space_restore', 'space_jam', 'space_reanchor', 'asat_fail'] },
    { id: 'ew', name: '电子对抗', types: ['ew', 'ad_unsuppressed', 'ad_recovered'] },
    { id: 'c2', name: '指挥与协同', types: ['c2', 'cmdchain_broken', 'offchain', 'cmd_delay'] },
    { id: 'moves', name: '机动与部署', types: ['move', 'force_move', 'cluster_move', 'cluster_move_ordered', 'cluster_defend_ordered', 'zone_defend', 'hold', 'node_ready', 'node_reload', 'cluster_disbanded', 'recon_move'] },
    { id: 'recon', name: '侦察与情报', types: ['recon', 'intel', 'recon_exposed'] },
    { id: 'support', name: '工程与后勤', types: ['engineer', 'resupply', 'resupply_fail', 'supply_degraded', 'supply_cut', 'supply_dry', 'road_open'] },
    { id: 'control', name: '战场控制', types: ['interdiction', 'interdiction_run', 'interdiction_hit', 'air_superiority_state'] },
    { id: 'loss', name: '战损与士气', types: ['destroyed', 'node_destroyed', 'air_base_lost', 'interdiction_lost', 'rout', 'surrendered', 'surrender', 'collapse_warn', 'collapse_relieved', 'last_stand', 'last_stand_end', 'last_stand_counter', 'suppressed', 'suppression_end', 'overwatch', 'outnumbered'] },
    { id: 'other', name: '其他行动', types: [] }
  ];
  function briefGroupOf(e) {
    if (e.type === 'noop' && e.reason === 'no_ew_capability') return 'ew';
    for (const g of BRIEF_GROUPS) if (g.types.indexOf(e.type) >= 0) return g.id;
    return 'other';
  }
  function briefEvSide(game, e) {
    if (e.side === 'A' || e.side === 'B') return e.side;
    const uid = (e.unit !== undefined && e.unit !== null) ? e.unit : e.target;
    if (uid !== undefined && uid !== null) {
      const u = unitById(game, uid);
      if (u) return u.side;
    }
    return null;
  }
  /** 战情通报（v1.36）：战况综述 + 敌我行动与战果分组 + 战损统计 + 态势评估 */
  function buildTurnBriefing(game, events) {
    const evs = (events || []).filter(e => e && e.text);
    const fa = factionOf(game, 'A').name, fb = factionOf(game, 'B').name;
    const buckets = { A: new Map(), B: new Map() };
    const neutralMap = new Map();
    for (const e of evs) {
      if (e.type === 'intel' || e.type === 'tier_down' || e.type === 'hold') continue;
      const gid = briefGroupOf(e);
      const side = briefEvSide(game, e);
      const map = side ? buckets[side] : neutralMap;
      if (!map.has(gid)) map.set(gid, []);
      map.get(gid).push({ text: e.text, key: !!e.key, type: e.type });
    }
    const pack = (map) => {
      const out = [];
      for (const g of BRIEF_GROUPS) {
        const items = map.get(g.id);
        if (items && items.length) out.push({ id: g.id, name: g.name, items: items });
      }
      return out;
    };
    const tally = (side) => {
      const foe = side === 'A' ? 'B' : 'A';
      let hits = 0, heavy = 0, light = 0;
      const kills = [], losses = [];
      for (const e of evs) {
        if (e.hit === true && briefEvSide(game, e) === side) {
          hits++;
          if (!e.killed && e.tierLoss >= 2) heavy++;
          else if (!e.killed && e.tierLoss === 1) light++;
        }
        if ((e.type === 'destroyed' || e.type === 'node_destroyed') && e.side === foe) kills.push(e.name || '不明目标');
        if ((e.type === 'destroyed' || e.type === 'node_destroyed' || e.type === 'rout' || e.type === 'surrender') && e.side === side) losses.push(e.name || '不明单位');
      }
      return { hits: hits, heavy: heavy, light: light, kills: kills, losses: losses };
    };
    const ta = tally('A'), tb = tally('B');
    const vps = game.scenario.vps || [];
    const vpA = vps.filter(v => v.owner === 'A').length;
    const vpB = vps.filter(v => v.owner === 'B').length;
    const vpNone = vps.length - vpA - vpB;
    const vpChanges = evs.filter(e => e.type === 'vp').map(e => e.text);
    const aliveA = aliveUnits(game, 'A').filter(u => u.role !== 'airbase' && u.form !== 'C').length;
    const aliveB = aliveUnits(game, 'B').filter(u => u.role !== 'airbase' && u.form !== 'C').length;
    const sup = Array.isArray(game.formations) ? airSuperiority(game) : { holder: 'none', contested: false, A: 0, B: 0 };
    let airTxt;
    if (sup.holder === 'A') airTxt = '我方掌握制空权（' + sup.A + ' : ' + sup.B + '）';
    else if (sup.holder === 'B') airTxt = '敌方掌握制空权（' + sup.A + ' : ' + sup.B + '）';
    else if (sup.contested) airTxt = '双方制空权争夺中（' + sup.A + ' : ' + sup.B + '）';
    else airTxt = '双方均未取得制空权';
    const summary = [];
    summary.push('控制点：我方控制 ' + vpA + ' 处，敌方控制 ' + vpB + ' 处，未占领 ' + vpNone + ' 处。' + (vpChanges.length ? '本回合控制权变更：' + vpChanges.join('；') + '。' : '本回合控制点归属未发生变化。'));
    summary.push('兵力对比：我军在编作战单位 ' + aliveA + ' 个，敌军在编作战单位 ' + aliveB + ' 个。');
    summary.push('战果概览：我军命中 ' + ta.hits + ' 次，击毁敌方 ' + ta.kills.length + ' 个目标；敌军命中 ' + tb.hits + ' 次，击毁我方 ' + tb.losses.length + ' 个目标。');
    summary.push('制空权：' + airTxt + '。');
    const assess = [];
    if (ta.kills.length === 0 && tb.kills.length === 0) {
      assess.push(vpChanges.length ? '本回合双方未发生实质交火，战场态势变化主要体现为控制点争夺。' : '本回合双方以机动、侦察与部署为主，未发生直接交火，战场态势总体平稳。');
    } else if (ta.kills.length > tb.kills.length) {
      assess.push('本回合我军战果优于敌方，战场主动权在我。');
    } else if (ta.kills.length < tb.kills.length) {
      assess.push('本回合我军损失大于战果，战场态势趋于被动。');
    } else {
      assess.push('本回合双方战损相当，战场态势保持均势。');
    }
    if (vpA > vpB) assess.push('控制点我军占优（' + vpA + ' : ' + vpB + '），应巩固已占地域并保持攻势。');
    else if (vpA < vpB) assess.push('控制点我军落后（' + vpA + ' : ' + vpB + '），须加快夺控节奏、扭转被动局面。');
    else assess.push('控制点双方持平（' + vpA + ' : ' + vpB + '），后续应围绕关键控制点展开争夺。');
    if (sup.holder === 'A') assess.push('我军掌握制空权，有利于地面部队机动与火力发扬。');
    else if (sup.holder === 'B') assess.push('敌方掌握制空权，我军地面部队位置易暴露，需加强防空反制。');
    else if (sup.contested) assess.push('制空权尚在争夺，双方空中行动均受制约。');
    return {
      turn: game.roundsPlayed,
      title: '第 ' + game.roundsPlayed + ' 回合战情通报',
      faction: { ours: fa, theirs: fb },
      summary: summary,
      ours: { side: 'A', faction: fa, title: '我军行动与战果', groups: pack(buckets.A) },
      theirs: { side: 'B', faction: fb, title: '敌军行动与战果', groups: pack(buckets.B) },
      neutral: pack(neutralMap),
      stats: { ours: ta, theirs: tb },
      assessment: assess.join('')
    };
  }

  /* =========================================================================
   * 14. 战报
   * ====================================================================== */
  function buildReport(game) {
    const turns = game.log.map(entry => ({
      turn: entry.turn,
      lines: entry.events.map(e => ({
        type: e.type, side: e.side, text: e.text,
        key: !!e.key,
        hit: e.hit, damage: e.damage, H: e.H
      }))
    }));
    const keyNodes = [];
    game.log.forEach(entry => {
      entry.events.forEach(e => { if (e.key) keyNodes.push({ turn: entry.turn, side: e.side, text: e.text }); });
    });
    // 若关键节点不足 5 条，用高损耗回合补足
    if (keyNodes.length < 5) {
      for (const entry of game.log) {
        const fires = entry.events.filter(e => e.type === 'fire' && e.hit && e.damage >= 40);
        for (const f of fires) {
          if (keyNodes.length >= 5) break;
          keyNodes.push({ turn: entry.turn, side: f.side, text: f.text + '（重点战果）' });
        }
      }
    }
    const s = score(game);
    const playerUnits = game.units.filter(u => u.side === 'A');
    const aiUnits = game.units.filter(u => u.side === 'B');
    const ratio = (list) => {
      const lost = list.filter(u => !u.alive).length;
      return lost + '/' + list.length;
    };
    return {
      scenario: game.scenario.name,
      factions: { player: FACTIONS[game.playerFaction].name, ai: FACTIONS[game.aiFaction].name },
      difficulty: game.aiDifficulty,
      turns: game.roundsPlayed,
      winner: game.result ? game.result.winner : null,
      reason: game.result ? game.result.reason : '进行中',
      score: s,
      rating: evaluateBattle(game),
      lossRatio: { player: ratio(playerUnits), ai: ratio(aiUnits) },
      keyNodes: keyNodes.slice(0, 5),
      timeline: turns
    };
  }

  /* =========================================================================
   * 14b. 战场评价（《02》§7；口径见《03》§12.3；评级门槛见《05》§2.3）
   *   只用于战报展示，不参与胜负判定；评的是玩家（A 方）本局表现。
   *   口径说明：
   *     · 弹药效率 = 造成敌方降档总数 ÷ 己方弹药消耗（《03》§12.3 字面口径）。
   *       降档含火力节点、空袭与火箭军支援造成的战果（它们不耗地面弹药）；耗弹含机动耗弹（《04》§6）。
   *     · 情报效率维度已于 v1.47 **移除**（《14》§五 C5）：该维度的分母是「感知行动次数」，
   *       而侦察自 v1.33 起全自动、免费、无 CP/电量投入，玩家没有任何可操作抓手；
   *       实测 AI 自对弈「以确认情报（L3）开火」占比恒为 0.98 左右（636 次开火抽样），
   *       换成任何「情报利用率」类指标都会饱和成满分，反而让评分失真。故改为五维度、总分 25。
   *       情报相关反馈改由「命中分解·情报项」与「前出侦察暴露提示」承担（B1 / B8）。
   *     · 评级：五维总分 ≥22 且获胜且损失比 ≤40% 为 S；≥18 为 A；≥13 为 B；其余为 C（《05》§2.3 按满分等比重标定）。
   *       损失比 = 己方降档 ÷ 敌方降档（《03》§12.3）。战败或平局一律封顶 C
   *       （《05》§2.3：资源只在胜利时发放；《03》§12.5：平局按 C 级评级结算）。
   * ====================================================================== */
  // 原始比值 → 0~5 分的档位上限：[5 分, 4 分, 3 分, 2 分, 1 分]，超出最后一档为 0 分
  // 档位按 AI 自对弈分位数校准：5 分 ≈ 前 10~15%，4 分 ≈ 前 30%，3 分 ≈ 中位
  const RATING_BANDS = {
    lossRatio: [0.05, 0.2, 0.55, 1.5, 3.5],      // 己方降档 ÷ 敌方降档（越低越好）
    ammo: [0.12, 0.06, 0.022, 0.008, 0.002],    // 敌方降档 ÷ 耗弹（越高越好）
    sLossRatio: 0.4                             // S 级附加条件：损失比 ≤ 40%（《05》§2.3）
  };
  function toScore5(x) { return Math.max(0, Math.min(5, Math.round(x))); }
  function scoreLowerBetter(v, bands) { for (let i = 0; i < bands.length; i++) if (v <= bands[i]) return 5 - i; return 0; }
  function scoreHigherBetter(v, bands) { for (let i = 0; i < bands.length; i++) if (v >= bands[i]) return 5 - i; return 0; }

  function evaluateBattle(game) {
    const sc = score(game);
    const maxTurns = game.scenario.spec.maxTurns;
    const rounds = game.roundsPlayed || 0;
    const winner = game.result ? game.result.winner : null;
    const obj = game.scenario.objective || 'T1';
    // 档位：每单位初始 4 档，阵亡单位保留 tier=0；火力节点与空中基地不计入（与 initialCombat 同口径）
    const tierOf = side => {
      let cur = 0, drops = 0;
      game.units.forEach(u => {
        if (u.side !== side || u.form === 'C' || u.role === 'airbase') return;
        const t = Math.max(0, Math.min(4, u.tier || 0));
        cur += t; drops += 4 - t;
      });
      return { cur: cur, drops: drops, init: cur + drops };
    };
    const tA = tierOf('A'), tB = tierOf('B');

    // ① 单位存续
    const survival = tA.init > 0 ? tA.cur / tA.init : 1;
    const survivalScore = toScore5(5 * survival);

    // ② 损失比：己方降档 ÷ 敌方降档（双方为 0 记满分）
    let lossRatioScore, lossRatioText, lossRatio = null;
    if (!tA.drops && !tB.drops) { lossRatioScore = 5; lossRatio = 0; lossRatioText = '双方均无降档'; }
    else if (!tB.drops) { lossRatioScore = 0; lossRatioText = '我方降档 ' + tA.drops + ' · 敌方无降档'; }
    else {
      lossRatio = tA.drops / tB.drops;
      lossRatioScore = scoreLowerBetter(lossRatio, RATING_BANDS.lossRatio);
      lossRatioText = '我方降档 ' + tA.drops + ' ÷ 敌方降档 ' + tB.drops + ' = ' + lossRatio.toFixed(2);
    }

    // ③ 回合数：实际用时 ÷ 回合上限，越快越高（得分 = 5 ×（1 − 用时比例），打满为 0 分）
    const speedRatio = maxTurns > 0 ? rounds / maxTurns : 1;
    const speedScore = toScore5(5 * clamp(1 - speedRatio, 0, 1));

    // ④ 弹药效率：降档取自终局档位，耗弹取自评分累计器
    const spent = (game.stats && game.stats.ammoSpent && game.stats.ammoSpent.A) || 0;
    let ammoScore, ammoText, ammoEff = null;
    if (spent <= 0) {
      if (tB.drops > 0) { ammoScore = 5; ammoText = '未耗弹即造成敌方 ' + tB.drops + ' 次降档'; }
      else { ammoScore = 3; ammoText = '本局未开火（无数据，按 3 分计）'; }
    } else {
      ammoEff = tB.drops / spent;
      ammoScore = scoreHigherBetter(ammoEff, RATING_BANDS.ammo);
      ammoText = '敌方降档 ' + tB.drops + ' ÷ 耗弹 ' + Math.round(spent) + ' = 每 100 弹药 ' + (ammoEff * 100).toFixed(1) + ' 次降档';
    }

    // ⑤ 目标达成度：达成即满分；未达成按完成比例折算
    let prog = 1, objText;
    if (obj === 'KILL') {
      const line = game.units.filter(u => u.side === 'B' && u.form !== 'C' && u.role !== 'airbase' && u.uid !== 'U14');
      const killed = line.filter(u => !u.alive).length;
      prog = line.length ? killed / line.length : 1;
      objText = '歼灭敌方一线单位 ' + killed + ' / ' + line.length;
    } else if (obj === 'TIMED') {
      const need = game.scenario.needVPs || 3;
      prog = Math.min(1, sc.A / need);
      objText = '占领据点 ' + sc.A + ' / ' + need;
    } else {
      const total = game.scenario.vps.length;
      prog = total ? sc.A / total : 1;
      objText = '控制点 ' + sc.A + ' / ' + total;
    }
    if (winner === 'A') { prog = 1; objText += ' · 任务达成'; }
    const objScore = toScore5(5 * prog);

    const total = survivalScore + lossRatioScore + speedScore + ammoScore + objScore;
    const lossPct = tA.init > 0 ? tA.drops / tA.init : 0;
    // S 级附加条件：损失比 ≤ 40%（《05》§2.3）；敌方无降档时要求己方也无降档
    const lossRatioOk = tB.drops > 0 ? (tA.drops / tB.drops) <= RATING_BANDS.sLossRatio : tA.drops === 0;
    let grade, capped = null, sBlocked = null;
    if (winner !== 'A') { grade = 'C'; capped = winner === 'B' ? 'loss' : winner === 'D' ? 'draw' : 'unfinished'; }
    else if (total >= 22 && lossRatioOk) grade = 'S';
    else if (total >= 18) { grade = 'A'; if (total >= 22) sBlocked = 'loss_ratio'; }
    else if (total >= 13) grade = 'B';
    else grade = 'C';
    return {
      total: total, max: 25, grade: grade, capped: capped, sBlocked: sBlocked, lossRatioOk: lossRatioOk, lossPct: lossPct,
      dims: [
        { key: 'survival', name: '单位存续', score: survivalScore, text: '存续 ' + tA.cur + ' / ' + tA.init + ' 档（' + Math.round(survival * 100) + '%）' },
        { key: 'loss_ratio', name: '损失比', score: lossRatioScore, text: lossRatioText },
        { key: 'speed', name: '回合数', score: speedScore, text: '用时 ' + rounds + ' / ' + maxTurns + ' 回合（' + Math.round(speedRatio * 100) + '%）' },
        { key: 'ammo_efficiency', name: '弹药效率', score: ammoScore, text: ammoText },
        { key: 'objective', name: '目标达成度', score: objScore, text: objText }
      ],
      raw: {
        survival: survival, lossRatio: lossRatio, speedRatio: speedRatio, ammoEff: ammoEff, objective: prog,
        dropsA: tA.drops, dropsB: tB.drops, initA: tA.init, initB: tB.init, spent: spent,
        rounds: rounds, maxTurns: maxTurns
      }
    };
  }

  /* =========================================================================
   * 15. 测试与工具辅助
   * ====================================================================== */
  function spawnUnit(game, uid, side, q, r) {
    const fac = FACTIONS[side === 'A' ? game.playerFaction : game.aiFaction];
    const u = makeUnit(game, uid, fac, side, { q, r }, game.nextUnitId);
    game.units.push(u);
    return u;
  }
  function setTerrain(game, q, r, terrainId) {
    const c = game.map.cells.get(hkey(q, r));
    if (c) c.terrain = terrainId;
    return c;
  }
  function clearUnits(game) { game.units = []; }

  /* =========================================================================
   * 形态 D：天基能力卡（《03》§20）
   * ====================================================================== */

  // 天基能力中文名（v1.34：界面与战报统一显示，避免只看到英文代号）
  const SPACE_CAP_NAME = {
    IMAGING: '成像侦察卫星', SAR: '合成孔径雷达卫星', COMMS: '通信中继卫星',
    MDA: '导弹预警卫星', SPACE_INTERCEPT: '天基拦截器'
  };
  function spaceCapName(cid) { return SPACE_CAP_NAME[cid] || cid; }
  /** 该方是否享有全域天基体系（v1.34：卫星数量多、体系完整的大国 → 全域覆盖 + 强抗干扰） */
  function spaceIsGlobal(game, side) {
    const fac = FACTIONS[side === 'A' ? game.playerFaction : game.aiFaction];
    return !!(fac && K.SPACE.globalPowers.indexOf(fac.id) >= 0);
  }
  /** 能力卡不是单位：无 ATK/DEF/MP/士气/弹药，不能被常规火力打击 */
  function makeSpaceCard(game, side, capabilityId, orbitBand, anchor) {
    const isGlobal = spaceIsGlobal(game, side);
    return {
      id: 'SC' + (game.nextSpaceCardId++),
      side, capabilityId, orbitBand,
      anchor: { q: anchor.q, r: anchor.r },
      coverageRadius: K.SPACE.coverageRadius,
      global: isGlobal,           // 全域覆盖（v1.34）：任意格均视为在覆盖范围内
      jamResist: isGlobal ? K.SPACE.jamResist : 0,  // 强抗干扰（v1.34）：瘫痪时长折减
      revisitTurns: K.SPACE.revisitTurns[orbitBand],
      lastPassRound: 0,
      state: 'active',            // active | idle | jammed
      jamTurnsLeft: 0,
      interceptCharges: capabilityId === 'SPACE_INTERCEPT' ? K.SPACE.interceptCharges : 0,
      jammerId: null
    };
  }
  /** 按阵营「天基覆盖」标签配置常驻能力卡（强 5 / 中 3 / 弱 1） */
  function spawnSpaceCards(game, side) {
    const fac = FACTIONS[side === 'A' ? game.playerFaction : game.aiFaction];
    const lvl = fac.tags.space;
    const spec = game.scenario.spec;
    const anchor = side === 'A'
      ? { q: Math.round(spec.width * 0.32), r: Math.round(spec.height * 0.5) }
      : { q: Math.round(spec.width * 0.68), r: Math.round(spec.height * 0.5) };
    const sets = {
      strong: [['IMAGING', 'LEO'], ['SAR', 'LEO'], ['COMMS', 'MEO'], ['MDA', 'GEO'], ['SPACE_INTERCEPT', 'LEO']],
      mid: [['IMAGING', 'LEO'], ['COMMS', 'MEO'], ['MDA', 'GEO']],
      weak: [['IMAGING', 'LEO']]
    };
    for (const [cid, band] of sets[lvl]) game.spaceCards.push(makeSpaceCard(game, side, cid, band, anchor));
  }
  function spaceCardsOf(game, side) { return game.spaceCards.filter(c => c.side === side); }
  function spaceCardById(game, id) { return game.spaceCards.find(c => c.id === id); }
  /**
   * 多域统一「体系态势」（v1.48 · C3）
   *   把制空权、防空覆盖、天基覆盖、电子战覆盖区、预警窗口汇总成**同一口径的一层读数**，
   *   取代原先「四个面板各说各话」的状态展示：UI 只画一层、只读一处。
   *   返回结构对敌我同构，UI 不需要为每个域单独拼装。
   */
  function systemSituation(game, side) {
    const foe = side === 'A' ? 'B' : 'A';
    const air = airSuperiority(game);
    const adOwn = aliveUnits(game, side).filter(u => u.proto && u.proto.aa && u.form !== 'C')
      .map(u => ({ id: u.id, name: u.name, q: u.q, r: u.r, radius: adCoverageOf(u), degraded: (u.adDegradedTurns || 0) > 0, ammo: u.interceptAmmo || 0 }));
    const adFoe = aliveUnits(game, foe).filter(u => u.proto && u.proto.aa && u.form !== 'C' && intelOf(game, side, u.id) >= 1)
      .map(u => ({ id: u.id, name: u.name, q: u.q, r: u.r, radius: adCoverageOf(u), degraded: false, ammo: u.interceptAmmo || 0 }));
    const space = spaceCardsOf(game, side).filter(c => c.state !== 'jammed').map(c => ({
      id: c.id, cap: c.capabilityId, name: spaceCapName(c.capabilityId), q: c.anchor.q, r: c.anchor.r,
      radius: c.coverageRadius, global: !!c.global, charges: c.interceptCharges,
      nextIn: Math.max(0, c.lastPassRound + c.revisitTurns - game.turn)
    }));
    const ewOwn = ewZones(game).filter(z => z.side === side)
      .map(z => ({ q: z.q, r: z.r, radius: z.radius, power: z.power, kind: z.kind }));
    const ewFoe = ewZones(game).filter(z => z.side === foe && intelOf(game, side, z.sourceId) >= 1)
      .map(z => ({ q: z.q, r: z.r, radius: z.radius, power: z.power, kind: z.kind }));
    const awacs = awacsSources(game, side).map(s => ({ q: s.q, r: s.r, radius: s.radius, jam: s.jam }));
    const mda = space.filter(c => c.cap === 'MDA');
    const nextPass = space.slice().sort((a, b) => a.nextIn - b.nextIn);
    // 五域统一读数（同一行结构：域 / 结论 / 依据）
    const lines = [
      {
        domain: 'air', name: '制空权',
        state: air.holder === side ? 'own' : air.holder === foe ? 'foe' : 'none',
        text: air.holder === side ? '我方掌握' : air.holder === foe ? '敌方掌握' : (air.contested ? '争夺中' : '无航空兵力'),
        detail: '战力 ' + air[side] + ' : ' + air[foe]
      },
      {
        domain: 'ad', name: '防空覆盖',
        state: adOwn.length ? 'own' : 'none',
        text: adOwn.length + ' 处 / ' + adOwn.reduce((n, a) => n + a.radius, 0) + ' 格合计',
        detail: adOwn.length ? adOwn.map(a => a.name + ' ' + a.radius + '格' + (a.degraded ? '(降级)' : '')).join('；') : '无防空单元'
      },
      {
        domain: 'space', name: '天基覆盖',
        state: space.length ? 'own' : 'none',
        text: space.length + ' 项能力',
        detail: space.length ? space.map(c => c.name + (c.global ? '(全域)' : ' ' + c.radius + '格') + '·' + (c.nextIn === 0 ? '本回合过顶' : c.nextIn + '回合后过顶')).join('；') : '无在轨能力'
      },
      {
        domain: 'ew', name: '电子战覆盖',
        state: ewOwn.length ? 'own' : (ewFoe.length ? 'foe' : 'none'),
        text: '我方 ' + ewOwn.length + ' 区' + (ewFoe.length ? ' / 敌方 ' + ewFoe.length + ' 区（已侦）' : ''),
        detail: (ewOwn.length ? '我方：' + ewOwn.map(z => 'EW' + z.power + ' ' + z.radius + '格@(' + z.q + ',' + z.r + ')').join('；') : '我方无覆盖') +
          (ewFoe.length ? '；敌方：' + ewFoe.map(z => 'EW' + z.power + ' ' + z.radius + '格').join('；') : '')
      },
      {
        domain: 'awacs', name: '预警窗口',
        state: awacs.length ? 'own' : 'none',
        text: awacs.length ? ('预警机在位 ' + awacs.length + ' 处') : (mda.length ? '仅天基导弹预警' : '无预警'),
        detail: (awacs.length ? awacs.map(s => '探测 ' + s.radius + '格/抗扰 ' + s.jam).join('；') : '预警机未升空') +
          (mda.length ? '；MDA ' + mda.map(c => c.global ? '全域' : c.radius + '格').join('/') : '')
      }
    ];
    return { side: side, air: air, lines: lines, adOwn: adOwn, adFoe: adFoe, space: space, ewOwn: ewOwn, ewFoe: ewFoe, awacs: awacs, mda: mda, nextPass: nextPass };
  }
  function cardActive(c) { return c && c.state !== 'jammed'; }
  /** 覆盖判定：全域卡（中美）覆盖全图任意格；其余按锚点半径 coverageRadius 判定 */
  function cardCovers(c, hex) { return cardActive(c) && (!!c.global || hdist(c.anchor, hex) <= c.coverageRadius); }
  /** 某区域内己方是否存在生效的某类能力卡 */
  function hasCardCovering(game, side, capabilityId, hex) {
    return spaceCardsOf(game, side).some(c => c.capabilityId === capabilityId && cardCovers(c, hex));
  }

  /** 天基过顶（《03》§20.2.2 / §20.2.3）：到达重访回合则过顶并结算效果 */
  function spacePassPhase(game, events) {
    for (const c of game.spaceCards) {
      if (!cardActive(c)) continue;
      if (c.lastPassRound + c.revisitTurns <= game.turn) {
        c.lastPassRound = game.turn;
        const foe = c.side === 'A' ? 'B' : 'A';
        let boosted = 0;
        if (c.capabilityId === 'IMAGING' || c.capabilityId === 'SAR') {
          for (const e of aliveUnits(game, foe)) {
            if (!cardCovers(c, e)) continue;      // 全域卡覆盖全图任意目标
            const before = intelOf(game, c.side, e.id);
            // SAR 无视隐蔽上限；IMAGING 受地形隐蔽上限约束
            const cap = c.capabilityId === 'SAR' ? 3 : (isConcealedTerrain(game, e) ? 2 : 3);
            const after = Math.min(cap, before + K.SPACE.intelGain);
            if (after > before) { setIntel(game, c.side, e.id, after); boosted++; }
          }
        }
        if (c.capabilityId === 'SPACE_INTERCEPT' && c.interceptCharges < K.SPACE.interceptCharges) {
          c.interceptCharges = Math.min(K.SPACE.interceptCharges, c.interceptCharges + 1);
        }
        const capId = c.capabilityId;
        const capTag = spaceCapName(capId) + (c.global ? '（全域覆盖）' : '');
        let spText;
        if (capId === 'IMAGING' || capId === 'SAR') spText = capTag + '过顶侦照' + (boosted ? '，更新 ' + boosted + ' 个敌方目标情报' : '，未发现新增目标');
        else if (capId === 'COMMS') spText = capTag + '过顶中继，通信保障正常';
        else if (capId === 'MDA') spText = capTag + '过顶警戒，导弹预警值班正常';
        else spText = capTag + '过顶值班，拦截单元待命';
        events.push({
          type: 'space_pass', side: c.side, card: c.id, capabilityId: capId, global: !!c.global,
          intelBoosted: boosted,
          text: spText
        });
      }
    }
  }

  /** 补员阶段：瘫痪倒计时递减与恢复（《03》§20.2.7）
   *  v1.34：当回合刚被反卫命中的卡不参与当回合递减，保证「瘫痪 N 回合」= 完整 N 个回合失效 */
  function spaceJamPhase(game, events) {
    for (const c of game.spaceCards) {
      if (c.state !== 'jammed') continue;
      if (c.jammedAt === game.turn) continue;
      c.jamTurnsLeft--;
      if (c.jamTurnsLeft <= 0) {
        c.state = 'active'; c.jamTurnsLeft = 0; c.jammerId = null; c.jammedAt = null;
        events.push({ type: 'space_restore', side: c.side, card: c.id, capabilityId: c.capabilityId, text: spaceCapName(c.capabilityId) + ' 解除干扰，恢复运行，重新计算重访周期', key: true });
      }
    }
  }

  /** O13 天基调度（《03》§20.3）：迁移覆盖锚点 / 发起反卫星 */
  function doSpaceCommand(game, node, o, events) {
    if (o.sub === 'ASAT') { doASAT(game, node, o, events); return; }
    if (o.sub === 'SET_ANCHOR') {
      const c = spaceCardById(game, o.cardId);
      if (!c) return;
      const from = { q: c.anchor.q, r: c.anchor.r };
      c.anchor = { q: o.anchorHex.q, r: o.anchorHex.r };
      events.push({ type: 'space_reanchor', side: c.side, card: c.id, from: from, to: c.anchor, text: spaceCapName(c.capabilityId) + ' 覆盖中心调整至 (' + c.anchor.q + ',' + c.anchor.r + ')', key: true });
    }
  }

  /** 反卫星瘫痪（《03》§20.2.7；v1.34：全域体系具强抗干扰，瘫痪时长按 jamResist 折减，至少 1 回合） */
  function doASAT(game, node, o, events) {
    const target = spaceCardById(game, o.targetCardId);
    if (!target) { events.push({ type: 'asat_fail', side: node.side, text: '反卫星打击未果：预定目标不存在' }); return; }
    const resist = target.jamResist || 0;
    const duration = Math.max(1, Math.ceil(K.SPACE.jamDurationTurns * (1 - resist)));
    target.state = 'jammed';
    target.jamTurnsLeft = duration;
    target.jammedAt = game.turn;
    target.jammerId = node.id;
    node.nodeExposure = 'located';          // 使用反卫武器后自身暴露（《10》§4.2 第 2 条）
    game.asatCharges[node.side] = Math.max(0, (game.asatCharges[node.side] || 0) - 1);
    events.push({
      type: 'space_jam', side: node.side, card: target.id, capabilityId: target.capabilityId, by: node.id,
      duration: duration, resisted: resist > 0,
      text: node.name + ' 对对方' + spaceCapName(target.capabilityId) + '实施反卫星打击，该能力瘫痪 ' + duration + ' 回合' +
        (resist > 0 ? '，敌方天基抗干扰能力强，瘫痪时长已缩减' : ''), key: true
    });
  }

  /* =========================================================================
   * 15. 导出
   * ====================================================================== */
  return {
    TERRAIN, UNITS, FACTIONS, ORDERS, SCENARIOS, THEMES, scenariosByTheme, pickRandomScenario, K, TAG_POWER, WEAPON_WMULT, wMultFor,
    // hex
    hkey, hdist, hneighbors, hline, hrings, hexToPixel, pixelToHex,
    // map
    createMap, cellAt, terrainAt, cellTerrainId,
    // game
    createGame, startBattle, endCommandPhase, submitOrder, clearOrders, legalOrders, validateOrder,
    cpPool, cpSpent, inCommandChain, supplyPhase, score, checkEnd, buildReport, buildTurnBriefing, hitGrade, BRIEF_GROUPS,
    // 补给投送（v1.40）与补给线可视化/可切断（v1.45）
    supplyModeOf, supplyModesOf, supplyCarrierName, supplyCarrierNames, supplyBaseEfficiency, supplyDelivery, supplyStatusOf, isDetectedBy, baseLinkedToHQ,
    supplyLines, groundRouteInfo, inEnemyInterdiction,
    evaluateBattle, RATING_BANDS,
    // 电子战模式与指挥链（《04》§16.17 / §9，v1.27）与命令延迟梯度（v1.45）
    ewZones, ewStatus, ewMoveBudget, commandChainState, EW_TIER_LABEL, commandLinkFor,
    // 压制 / 警戒射击 / ROE / 敌方意图模糊提示（v1.45）
    isSuppressed, applySuppression, tryOverwatch, isDefendingUnit, overwatchRange,
    enemyIntentHints, roeOf, setRoe, pickRoeTarget, isHighValueTarget,
    // 崩溃闭环 / 逆境反击（v1.47 · C4 / A12）
    collapseRiskOf, retreatRouteExists, retreatGaps, isLastStandFaction, lastStandCounter,
    // 预警机（《04》§16.18，v1.29）
    awacsSources, awacsOnStation, awacsCovers, awacsJamAt, adCoverageOf,
    // info
    aliveUnits, unitById, unitAt, intelOf, intelPos, intelTargetPos, intelTargetView, effectiveTargetIntel,
    computeShot, rollShot, applyDamage, fireOption,
    findPath, hasLOS, pathCost, reachableHexes, factionOf, tagsOf, effectiveVision, directRange, indirectRange,
    // v1.48：不可重叠 / 控制区（ZOC）/ 机动规划（引擎—UI—AI 同口径）
    planPath, occupancyGroupOf, foreignOccupant, occupancyBlockSet, reservedHexSet,
    zocSourceUnits, zocHexSet, inZoc,
    // v1.48：朝向 / 射界 / 目标弧
    hexDirIndex, dirDelta, facingOf, setFacing, inFiringArc, inTargetArc, arcHalfOf, firingArcHalf, setArc,
    // v1.48：烟幕 / 遮蔽 / 疲劳
    smokeAt, inSmoke, smokeBlocksLOS, smokeCapable, smokePhase, fatiguePhase,
    jumpPath, jumpReachOk, isAirAssaultUnit,
    spawnUnit, setTerrain, clearUnits, setIntel, aiOrders, refreshVisionIntel,
    resolveTurn, nodeChainState, nodeDegradeMult, nodeBlastRadius,
    strikeChainBonus, nodeEffectiveRange,
    formationsOf, formationById, spawnAirBase, threatMap, airPhase, formationAsUnit,
    airProfile, airRadius, airZoneName, airScoutedOps, isDroneUnit, moveIsFlat,
    // 五机型空军与半自动指挥（v1.32）
    airKindOf, airKindInfo, formationMissions, airSuperiority, awacsEscortOf, airPlan, autoAirOrders,
    // 自动托管（v1.33）
    isAutoReconUnit, autoReconPath, autoReconPhase, autoFallbackOrders, autoDutyLabel, autoPlan,
    // 集群与战场遮断（《04》§16.14~§16.15；v1.33 修复成员管理与延迟结算）
    createCluster, clusterById, clusterOfUnit, clusterStats, clusterMove, clusterAttack, clusterDefend, clusterCanAct, clusterBlockReason,
    addToCluster, leaveCluster, disbandCluster, pruneClusters, clusterActedThisTurn,
    interdictionAllowed, runInterdictions, readyFormations, airSuperiorityAt, inOwnControlArea, cancelInterdiction,
    spaceCardsOf, spaceCardById, makeSpaceCard, spawnSpaceCards, cardCovers, hasCardCovering, systemSituation,
    spacePassPhase, spaceJamPhase, doASAT, SPACE_CAP_NAME, spaceCapName, spaceIsGlobal, spaceCommsShield,
    // 战略火箭军支援（v1.35）
    rocketHasSupport, rocketState, rocketSupportStatus, rocketChainState, rocketRadius, rocketMult, rocketLaunchOrigin, rocketPreview,
    CAUSE_LABEL,
    constants: { AMMO_COST }
  };
});
