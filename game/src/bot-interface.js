// The bot interface and the built-in bots.
//
// A bot is a plain object { id, name, version, decide(view) }. decide receives the visible state
//   view = { order: { index, size, ceiling }, cost, capacity, ordersLeft, totalOrders,
//            costPerUnit, leg, seat, rand }
// and returns a whole-number bid or null (pass). `rand()` is a seeded PRNG the engine hands each
// bot per leg, so even "random" bots replay exactly. Bots never see the rival's bid or capacity.
var BotArena = (typeof globalThis !== 'undefined' ? globalThis : window).BotArena || {};
(typeof globalThis !== 'undefined' ? globalThis : window).BotArena = BotArena;

/** Register-ready bot definition; validates the shape and freezes it. */
BotArena.defineBot = function defineBot(spec) {
  if (!spec || typeof spec.decide !== 'function') throw new Error('a bot needs decide(view)');
  if (!/^[a-z0-9][a-z0-9-]{0,31}$/.test(spec.id || '')) throw new Error('bot id: lowercase letters, digits, "-"');
  return Object.freeze({
    id: spec.id, name: String(spec.name || spec.id), version: String(spec.version || '1.0'),
    family: spec.family || spec.id, blurb: spec.blurb || '', builtIn: !!spec.builtIn, source: spec.source || null,
    decide: spec.decide,
  });
};

function clampBid(view, bid) {
  bid = Math.round(bid);
  if (bid <= view.cost) bid = view.cost + 1;
  if (bid > view.order.ceiling || view.order.size > view.capacity) return null;
  return bid;
}

BotArena.BUILT_IN_BOTS = [
  BotArena.defineBot({
    id: 'sprint', name: 'Sprint', builtIn: true,
    blurb: 'Bids cost + 1 on everything it can carry: maximum volume, minimum margin.',
    decide: function (v) { return clampBid(v, v.cost + 1); },
  }),
  BotArena.defineBot({
    id: 'marge', name: 'Marge', builtIn: true,
    blurb: 'Always bids the ceiling: takes only what the rival leaves, at full margin.',
    decide: function (v) { return clampBid(v, v.order.ceiling); },
  }),
  BotArena.defineBot({
    id: 'pegel', name: 'Pegel', builtIn: true,
    blurb: 'Bids halfway between cost and ceiling, every time.',
    decide: function (v) { return clampBid(v, v.cost + Math.ceil((v.order.ceiling - v.cost) / 2)); },
  }),
  BotArena.defineBot({
    id: 'zufall-fix', name: 'Zufall-fix', builtIn: true,
    blurb: 'Seeded pseudo-random: passes 15 % of the time, else a uniform bid in (cost, ceiling].',
    decide: function (v) {
      if (v.order.ceiling <= v.cost || v.order.size > v.capacity) return null;
      if (v.rand() < 0.15) return null;
      return v.cost + 1 + Math.floor(v.rand() * (v.order.ceiling - v.cost));
    },
  }),
  BotArena.defineBot({
    id: 'taktik-1', name: 'Taktik', version: '1.0', family: 'taktik', builtIn: true,
    blurb: 'Adapts margin to capacity pressure (capacity left vs. units expected in the orders left).',
    decide: function (v) {
      var margin = v.order.ceiling - v.cost;
      if (margin < 1 || v.order.size > v.capacity) return null;
      var pressure = v.capacity / Math.max(1, v.ordersLeft * 3);
      if (pressure < 0.5 && margin / v.order.size < 2) return null;
      var f = Math.min(0.85, Math.max(0.15, 0.8 - pressure));
      return clampBid(v, v.cost + Math.max(1, Math.round(margin * f)));
    },
  }),
  BotArena.defineBot({
    id: 'taktik-2', name: 'Taktik', version: '2.0', family: 'taktik', builtIn: true,
    blurb: 'Taktik 1.0 plus a per-unit value threshold that rises as capacity runs short.',
    decide: function (v) {
      var margin = v.order.ceiling - v.cost;
      if (margin < 1 || v.order.size > v.capacity) return null;
      var perUnit = margin / v.order.size;
      var pressure = v.capacity / Math.max(1, v.ordersLeft * 3);   // >1: capacity to spare
      var threshold = pressure >= 1 ? 0 : (1 - pressure) * 4;      // demand margin per unit when scarce
      if (perUnit < threshold) return null;
      var f = pressure >= 1 ? 0.2 : Math.min(0.75, 0.25 + (1 - pressure) * 0.6);
      return clampBid(v, v.cost + Math.max(1, Math.round(margin * f)));
    },
  }),
];

/** Every bot the app knows: built-ins first, then custom bots from the developer page. */
BotArena.allBots = function allBots() {
  return BotArena.BUILT_IN_BOTS.concat(BotArena.customBots || []);
};
BotArena.findBot = function findBot(id) {
  return BotArena.allBots().filter(function (b) { return b.id === id; })[0] || null;
};
BotArena.botLabel = function botLabel(b) {
  return b.name + ' ' + b.version;
};

/**
 * Compile a custom bot from source text that defines `function decide(view) { ... }`.
 * Runs in the page (new Function) on the developer's own code only; nothing is fetched.
 */
BotArena.compileBotSource = function compileBotSource(id, name, version, source) {
  var decide = new Function('"use strict";\n' + source + '\n;return typeof decide === "function" ? decide : null;')();
  if (!decide) throw new Error('source must define function decide(view)');
  return BotArena.defineBot({ id: id, name: name, version: version, family: id.replace(/-\d+$/, ''), source: source, decide: decide });
};
