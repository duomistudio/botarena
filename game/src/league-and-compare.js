// Round-robin leaderboard and version comparison, both computed live with BotArena.runDuel.
var BotArena = (typeof globalThis !== 'undefined' ? globalThis : window).BotArena || {};
(typeof globalThis !== 'undefined' ? globalThis : window).BotArena = BotArena;

BotArena.seedRange = function seedRange(from, count) {
  var out = [];
  for (var i = 0; i < count; i++) out.push((from + i) >>> 0);
  return out;
};

/**
 * Round-robin: every pair of bots on every seed. Each duel already plays both seat orders
 * (leg 1 and leg 2, seats swapped). 3 league points per win, 1 per draw.
 */
BotArena.runLeaderboard = function runLeaderboard(bots, seeds) {
  var rows = {};
  bots.forEach(function (b) { rows[b.id] = { bot: b, played: 0, wins: 0, draws: 0, losses: 0, points: 0, scoreSum: 0, ordersWon: 0 }; });
  var duels = [];
  for (var i = 0; i < bots.length; i++) {
    for (var j = i + 1; j < bots.length; j++) {
      seeds.forEach(function (seed) {
        var log = BotArena.runDuel(bots[i], bots[j], seed);
        duels.push({ a: bots[i].id, b: bots[j].id, seed: seed, totals: log.totals, result: log.result, hash: log.hash });
        [['A', bots[i]], ['B', bots[j]]].forEach(function (p) {
          var r = rows[p[1].id];
          r.played++;
          r.scoreSum += log.totals[p[0]];
          r.ordersWon += log.steps.filter(function (s) { return s.winner === p[0]; }).length;
          if (log.result === 'draw') { r.draws++; r.points += 1; }
          else if (log.result === p[0]) { r.wins++; r.points += 3; }
          else r.losses++;
        });
      });
    }
  }
  var table = Object.keys(rows).map(function (k) {
    var r = rows[k];
    r.avgScore = r.played ? r.scoreSum / r.played : 0;
    return r;
  }).sort(function (x, y) { return y.points - x.points || y.avgScore - x.avgScore || (x.bot.id < y.bot.id ? -1 : 1); });
  var digest = BotArena.fnv1a(duels.map(function (d) { return d.hash; }).join(''));
  return { table: table, duels: duels, seeds: seeds, digest: digest };
};

/** Outcome of one step from the point of view of side `side`. */
function sideOutcome(step, side) {
  if (step.winner === side) return { kind: 'won', profit: step.profit, price: step.price };
  if (step.winner) return { kind: 'lost', profit: 0, price: step.price };
  return { kind: 'none', profit: 0, price: null };
}

/**
 * Version comparison: X and Y each duel the same opponents on the same seeds (X/Y always seat A).
 * Lists every order whose result for the tested bot changed between the two versions.
 */
BotArena.compareVersions = function compareVersions(botX, botY, opponents, seeds) {
  var matches = [], changes = [];
  var sum = { X: { score: 0, w: 0, d: 0, l: 0 }, Y: { score: 0, w: 0, d: 0, l: 0 } };
  opponents.forEach(function (opp) {
    seeds.forEach(function (seed) {
      var lx = BotArena.runDuel(botX, opp, seed), ly = BotArena.runDuel(botY, opp, seed);
      [['X', lx], ['Y', ly]].forEach(function (p) {
        var s = sum[p[0]], L = p[1];
        s.score += L.totals.A;
        if (L.result === 'A') s.w++; else if (L.result === 'draw') s.d++; else s.l++;
      });
      var changed = 0;
      lx.steps.forEach(function (sx, k) {
        var sy = ly.steps[k], ox = sideOutcome(sx, 'A'), oy = sideOutcome(sy, 'A');
        if (ox.kind !== oy.kind || ox.profit !== oy.profit) {
          changed++;
          changes.push({
            opponent: opp.id, opponentName: BotArena.botLabel(opp), seed: seed, leg: sx.leg, order: sx.order,
            size: sx.size, ceiling: sx.ceiling, x: ox, y: oy, delta: oy.profit - ox.profit,
            xBid: sx.bids[sx.seats.indexOf('A')], yBid: sy.bids[sy.seats.indexOf('A')],
            oppBidX: sx.bids[sx.seats.indexOf('B')], oppBidY: sy.bids[sy.seats.indexOf('B')],
          });
        }
      });
      matches.push({
        opponent: opp.id, opponentName: BotArena.botLabel(opp), seed: seed,
        x: { total: lx.totals.A, opp: lx.totals.B, result: lx.result, hash: lx.hash },
        y: { total: ly.totals.A, opp: ly.totals.B, result: ly.result, hash: ly.hash },
        changedOrders: changed,
      });
    });
  });
  return { x: botX, y: botY, opponents: opponents, seeds: seeds, matches: matches, changes: changes, summary: sum };
};
