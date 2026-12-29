/* =========================================================================
 * balance-check.js — 阵营强度抽样（B10 红线辅助工具）
 *   用法：node balance-check.js [每对局数]
 *   做法：双方都由同一套 AI 驱动（对称），交换先后手各打一轮，
 *         统计各阵营胜场 / 平局 / 结束方式 / 存活兵力分布。
 *   用途：《04》§18 B10「交叉对拍无阵营胜率 > 65% 或 < 35%」的**辅助**证据。
 *   注意：B10 的正式口径要求 ≥200 局/档并由 P3 签署；本脚本是快速体检工具，
 *         不替代正式评审，也不替代《01》§6 的门禁流程。
 * ========================================================================= */
'use strict';
const GC = require('./src/game-core.js');

const N = parseInt(process.argv[2], 10) || 6;   // 每对每手向的局数
const pairs = [
  // 十一个非超级大国阵营（种花家 CN / 鹰酱 US 作为超级大国不参与 B10 区间判定）
  ['RF', 'UK'], ['RF', 'FR'], ['RF', 'DE'], ['RF', 'PK'], ['RF', 'KP'],
  ['UK', 'FR'], ['UK', 'DE'], ['UK', 'KR'], ['UK', 'JP'],
  ['FR', 'DE'], ['FR', 'SA'], ['FR', 'IN'],
  ['DE', 'KR'], ['DE', 'IN'],
  ['JP', 'IN'], ['JP', 'KR'],
  ['IN', 'PK'], ['IN', 'KR'], ['IN', 'IR'],
  ['IR', 'SA'], ['IR', 'PK'],
  ['KP', 'KR'], ['KP', 'SA']
];
const scenarios = ['S1', 'S2', 'S6'];
const diffs = ['easy', 'standard', 'expert'];

function play(pf, af, scenario, seed, diff) {
  const g = GC.createGame({ scenario, seed, playerFaction: pf, aiFaction: af, aiDifficulty: diff });
  GC.startBattle(g);
  let guard = 0;
  while (!g.result && guard++ < 90) {
    // 两侧都用同一套 AI（对称），确保比较的是阵营强度而非席位优势
    ['A', 'B'].forEach(sd => {
      GC.aiOrders(g, sd).forEach(o => {
        const u = GC.unitById(g, o.unitId);
        if (!u) return;
        if (GC.validateOrder(g, u, o).length) return;
        u.orders = u.orders.filter(x => x.order !== o.order);
        u.orders.push(Object.assign({ unitId: u.id, side: u.side }, o));
      });
    });
    GC.endCommandPhase(g);
  }
  const s = GC.score(g);
  const winner = g.result ? (g.result.winner === 'A' ? pf : g.result.winner === 'B' ? af : 'D') : '?';
  const reason = g.result ? g.result.reason : '未结束';
  return { winner, s, reason, turns: g.roundsPlayed };
}

for (const diff of diffs) {
  const wins = {}, played = {}, draws = { D: 0 };
  let games = 0, turns = 0, byVP = 0, byKill = 0;
  for (const [a, b] of pairs) {
    for (const [pf, af] of [[a, b], [b, a]]) {
      for (let i = 0; i < N; i++) {
        const r = play(pf, af, scenarios[i % scenarios.length], 1000 + i * 131 + pf.charCodeAt(0) * 7 + af.charCodeAt(1), diff);
        games++; turns += r.turns;
        played[pf] = (played[pf] || 0) + 1; played[af] = (played[af] || 0) + 1;
        if (r.winner === 'D') draws.D++;
        else wins[r.winner] = (wins[r.winner] || 0) + 1;
        if (r.reason.indexOf('控制点') >= 0) byVP++;
        else if (r.reason.indexOf('覆没') >= 0) byKill++;
      }
    }
  }
  console.log('\n难度 ' + diff + '：' + games + ' 局，平均 ' + (turns / games).toFixed(1) + ' 回合，平局 ' + draws.D +
    '（按控制点结束 ' + byVP + '，按覆没结束 ' + byKill + '）');
  const rows = Object.keys(played).sort((x, y) => {
    const rx = (wins[x] || 0) / played[x], ry = (wins[y] || 0) / played[y];
    return ry - rx;
  });
  rows.forEach(f => {
    const rate = (wins[f] || 0) / played[f];
    const flag = rate > 0.65 || rate < 0.35 ? '  ⚠ 超出 B10 区间 35%~65%' : '';
    console.log('  ' + f + '  ' + (wins[f] || 0) + '/' + played[f] + ' = ' + (rate * 100).toFixed(1) + '%' + flag);
  });
}
console.log('\n提示：本脚本为快速体检；B10 的正式判定需要 ≥200 局/档并经 P3 签署（《04》§18）。');
