// BotArena duel engine: seeded order generation, sealed-bid resolution and the duel log.
// Classic script (no imports) so game/index.html also opens straight from disk; everything
// lives on the global `BotArena` namespace. Pure and deterministic: no Date, no Math.random.
var BotArena = (typeof globalThis !== 'undefined' ? globalThis : window).BotArena || {};
(typeof globalThis !== 'undefined' ? globalThis : window).BotArena = BotArena;

BotArena.RULES = Object.freeze({
  orders: 30,          // delivery orders per duel
  sizeMin: 1, sizeMax: 5,          // capacity units per order
  ceilingMin: 8, ceilingMax: 28,   // price ceiling in points
  capacity: 24,        // each bot, fresh at the start of each of the two legs
  costPerUnit: 3,      // a bid must be strictly above size * 3
  tieBreak: 'seat1',   // equal valid bids: Seat 1 wins (fixed)
});

/** mulberry32: tiny 32-bit seeded PRNG returning floats in [0, 1). */
BotArena.seededRandom = function seededRandom(seed) {
  var a = seed >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) >>> 0;
    var t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

/** FNV-1a 32-bit over a string, as 8 lowercase hex digits. */
BotArena.fnv1a = function fnv1a(text) {
  var h = 0x811c9dc5;
  for (var i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return ('0000000' + h.toString(16)).slice(-8);
};

/** JSON with object keys sorted, so equal logs always serialise to equal text. */
BotArena.canonicalJson = function canonicalJson(v) {
  if (v === null || typeof v !== 'object') return JSON.stringify(v === undefined ? null : v);
  if (Array.isArray(v)) return '[' + v.map(canonicalJson).join(',') + ']';
  return '{' + Object.keys(v).sort().filter(function (k) { return v[k] !== undefined; })
    .map(function (k) { return JSON.stringify(k) + ':' + canonicalJson(v[k]); }).join(',') + '}';
};

/** Short duel-log hash: two FNV-1a passes (forward + salted) -> 12 hex digits. */
BotArena.hashDuelLog = function hashDuelLog(log) {
  var copy = {};
  Object.keys(log).forEach(function (k) { if (k !== 'hash') copy[k] = log[k]; });
  var text = BotArena.canonicalJson(copy);
  return BotArena.fnv1a(text) + BotArena.fnv1a('botarena:' + text).slice(0, 4);
};

/** Normalise a seed typed by a user: integers stay, any other text is hashed to one. */
BotArena.parseSeed = function parseSeed(input) {
  var s = String(input).trim();
  if (/^\d{1,10}$/.test(s) && Number(s) <= 4294967295) return Number(s);
  return parseInt(BotArena.fnv1a(s), 16);
};

/** The 30 orders of a seed. Ceilings are independent of size, so some orders admit no valid bid. */
BotArena.generateOrders = function generateOrders(seed) {
  var R = BotArena.RULES, rnd = BotArena.seededRandom((seed ^ 0x5bd1e995) >>> 0), list = [];
  for (var i = 0; i < R.orders; i++) {
    var size = R.sizeMin + Math.floor(rnd() * (R.sizeMax - R.sizeMin + 1));
    var ceiling = R.ceilingMin + Math.floor(rnd() * (R.ceilingMax - R.ceilingMin + 1));
    list.push({ index: i, size: size, ceiling: ceiling, cost: size * R.costPerUnit });
  }
  return list;
};

/** Validate one raw bid against the rules. Returns { valid, bid, reason }. */
BotArena.validateBid = function validateBid(raw, order, capacity) {
  if (raw === null || raw === undefined || raw === 'pass') return { valid: false, bid: null, reason: 'pass' };
  if (typeof raw !== 'number' || !Number.isInteger(raw)) return { valid: false, bid: null, reason: 'not a whole number' };
  if (order.size > capacity) return { valid: false, bid: raw, reason: 'capacity ' + capacity + ' < size ' + order.size };
  if (raw <= order.cost) return { valid: false, bid: raw, reason: 'bid ' + raw + ' not above cost ' + order.cost };
  if (raw > order.ceiling) return { valid: false, bid: raw, reason: 'bid ' + raw + ' above ceiling ' + order.ceiling };
  return { valid: true, bid: raw, reason: 'valid' };
};

/**
 * Play one duel: the same 30 orders twice, seats swapped, each bot restarting at 24 units.
 * botA / botB are bot definitions ({ id, name, version, decide(view) }). Returns the duel log.
 */
BotArena.runDuel = function runDuel(botA, botB, seed) {
  var R = BotArena.RULES;
  seed = seed >>> 0;
  var orders = BotArena.generateOrders(seed);
  var who = { A: botA, B: botB };
  var total = { A: 0, B: 0 }, legTotals = [];
  var steps = [];
  [['A', 'B'], ['B', 'A']].forEach(function (seats, leg) {
    var cap = [R.capacity, R.capacity], legScore = { A: 0, B: 0 };
    var rands = seats.map(function (side, s) {
      return BotArena.seededRandom(parseInt(BotArena.fnv1a(seed + ':' + leg + ':' + s + ':' + who[side].id), 16));
    });
    orders.forEach(function (order, i) {
      var bids = seats.map(function (side, s) {
        var view = Object.freeze({
          order: Object.freeze({ index: i, size: order.size, ceiling: order.ceiling }),
          cost: order.cost, capacity: cap[s], ordersLeft: R.orders - i, totalOrders: R.orders,
          costPerUnit: R.costPerUnit, leg: leg, seat: s + 1, rand: rands[s],
        });
        var raw, err = null;
        try { raw = who[side].decide(view); } catch (e) { raw = null; err = String(e && e.message || e); }
        var v = BotArena.validateBid(raw, order, cap[s]);
        if (err) v.reason = 'error: ' + err;
        return { seat: s + 1, side: side, raw: raw === undefined ? null : raw, valid: v.valid, bid: v.bid, reason: v.reason };
      });
      var winner = null;
      bids.forEach(function (b) {
        if (!b.valid) return;
        if (winner === null || b.bid < winner.bid) winner = b; // strict <: on a tie the earlier seat (Seat 1) keeps it
      });
      var tie = bids[0].valid && bids[1].valid && bids[0].bid === bids[1].bid;
      var profit = 0;
      if (winner) {
        profit = winner.bid - order.cost;
        cap[winner.seat - 1] -= order.size;
        total[winner.side] += profit;
        legScore[winner.side] += profit;
      }
      steps.push({
        leg: leg, order: i, size: order.size, ceiling: order.ceiling, cost: order.cost,
        seats: seats.slice(), bids: bids, tie: tie,
        winner: winner ? winner.side : null, winnerSeat: winner ? winner.seat : null,
        price: winner ? winner.bid : null, profit: profit,
        capacity: [cap[0], cap[1]], score: { A: total.A, B: total.B },
      });
    });
    legTotals.push(legScore);
  });
  steps.forEach(function (st) { st.why = BotArena.explainStep(st, who); });
  var log = {
    format: 'botarena-duel-log/1', seed: seed, rules: R,
    bots: { A: BotArena.botMeta(botA), B: BotArena.botMeta(botB) },
    orders: orders, steps: steps, legTotals: legTotals, totals: total,
    result: total.A > total.B ? 'A' : total.B > total.A ? 'B' : 'draw',
  };
  log.hash = BotArena.hashDuelLog(log);
  return log;
};

BotArena.botMeta = function botMeta(bot) {
  return { id: bot.id, name: bot.name, version: bot.version || '1.0' };
};

/** Plain-language reason an order was won, lost or left unassigned. */
BotArena.explainStep = function explainStep(st, who) {
  var nm = function (b) { return who[b.side].name + ' (Seat ' + b.seat + ')'; };
  var parts = st.bids.map(function (b) {
    return b.valid ? nm(b) + ' bid ' + b.bid : nm(b) + ' ' + (b.reason === 'pass' ? 'passed' : 'invalid: ' + b.reason);
  });
  var head = 'Order ' + (st.order + 1) + ': size ' + st.size + ', cost ' + st.cost + ', ceiling ' + st.ceiling + '. ' + parts.join('; ') + '. ';
  if (!st.winner) {
    return head + (st.ceiling <= st.cost ? 'No valid bid is possible (ceiling ' + st.ceiling + ' ≤ cost ' + st.cost + '): ' : 'No valid bid: ') + 'the order goes to nobody.';
  }
  var w = st.bids[st.winnerSeat - 1], l = st.bids[2 - st.winnerSeat];
  var why = st.tie ? 'Equal bids of ' + w.bid + ': Seat 1 priority decides.'
    : l.valid ? 'Lowest valid bid (' + w.bid + ' < ' + l.bid + ').' : 'Only valid bid.';
  return head + why + ' ' + who[w.side].name + ' wins, earns ' + w.bid + ' − ' + st.cost + ' = +' + st.profit + '.';
};
