// The five screens (Arena, Replay, Leaderboard, Version compare, Developer). Every number shown
// comes from BotArena.runDuel at the moment the screen renders: nothing is precomputed.
var BotArena = (typeof globalThis !== 'undefined' ? globalThis : window).BotArena || {};
(typeof globalThis !== 'undefined' ? globalThis : window).BotArena = BotArena;

(function () {
  var B = BotArena;
  var app = document.getElementById('app');
  var esc = function (s) { return String(s).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); };
  var params = new URLSearchParams(location.search);

  // ---------- custom bots persisted locally (localStorage only, never sent anywhere) ----------
  B.customBots = [];
  function loadCustomBots() {
    try {
      JSON.parse(localStorage.getItem('botarena.customBots') || '[]').forEach(function (c) {
        try { B.customBots.push(B.compileBotSource(c.id, c.name, c.version, c.source)); } catch (e) { /* skip broken */ }
      });
    } catch (e) { /* storage unavailable */ }
  }
  function saveCustomBots() {
    try {
      localStorage.setItem('botarena.customBots', JSON.stringify(B.customBots.map(function (b) {
        return { id: b.id, name: b.name, version: b.version, source: b.source };
      })));
    } catch (e) { /* ignore */ }
  }
  loadCustomBots();

  // ---------- shared state ----------
  var S = {
    screen: params.get('screen') || 'arena',
    arena: { a: params.get('a') || 'taktik-2', b: params.get('b') || 'marge', seed: B.parseSeed(params.get('seed') || '2026'), step: +(params.get('step') || 0), log: null, timer: null, speed: 450 },
    replay: { log: null, step: +(params.get('rstep') || params.get('step') || 1), source: 'seed', verify: null },
    board: { from: 1, count: 20, result: null },
    cmp: { x: params.get('x') || 'taktik-1', y: params.get('y') || 'taktik-2', opps: ['marge', 'pegel', 'zufall-fix'], from: 1, count: 10, result: null },
    dev: { msg: '', imported: null },
  };

  function botOptions(sel) {
    return B.allBots().map(function (b) {
      return '<option value="' + esc(b.id) + '"' + (b.id === sel ? ' selected' : '') + '>' + esc(B.botLabel(b)) + (b.builtIn ? '' : ' (custom)') + '</option>';
    }).join('');
  }
  function bot(id) { return B.findBot(id) || B.BUILT_IN_BOTS[0]; }
  function ensureArenaLog() {
    var A = S.arena;
    if (!A.log || A.log.seed !== A.seed || A.log.bots.A.id !== A.a || A.log.bots.B.id !== A.b) A.log = B.runDuel(bot(A.a), bot(A.b), A.seed);
    return A.log;
  }
  function openReplay(log, step, source) {
    S.replay.log = log; S.replay.step = Math.max(1, Math.min(60, step || 1)); S.replay.source = source || 'seed';
    S.replay.verify = verifyLog(log);
    go('replay');
  }
  /** Re-run the duel from its seed with fresh bot instances and compare hashes. */
  function verifyLog(log) {
    var a = B.findBot(log.bots.A.id), b = B.findBot(log.bots.B.id);
    return a && b ? (B.runDuel(a, b, log.seed).hash === B.hashDuelLog(log) && log.hash === B.hashDuelLog(log) ? 'match' : 'mismatch') : 'unknown-bot';
  }

  function idBar(log, extra) {
    return '<div class="idbar panel"><div class="idbig">' +
      '<div><span class="k">Seed</span><span class="v seed">' + log.seed + '</span></div>' +
      '<div><span class="k">Log hash</span><span class="v hash">' + log.hash + '</span></div></div>' + (extra || '') + '</div>';
  }
  function sideName(log, side) { return log.bots[side].name + ' ' + log.bots[side].version; }
  function bidView(b, st) {
    if (!b) return '';
    if (b.valid) return '<div class="bidbox' + (st.winnerSeat === b.seat ? ' won' : '') + '"><small>bid</small>' + b.bid + (st.winnerSeat === b.seat ? ' ✓' : '') + '</div>';
    if (b.reason === 'pass') return '<div class="bidbox pass"><small>bid</small>pass</div>';
    return '<div class="bidbox inv"><small>invalid</small>' + esc(b.raw) + ' <small>' + esc(b.reason) + '</small></div>';
  }
  function strip(log, leg, cur, onClickFn) {
    var h = '';
    for (var i = 0; i < 30; i++) {
      var k = leg * 30 + i + 1, st = log.steps[k - 1], played = k <= cur;
      var cls = !played ? '' : st.winner ? 'w' + st.winner : 'nobody';
      h += '<div class="cell ' + cls + (k === cur ? ' cur' : '') + '" data-step="' + k + '" title="' + esc(played ? st.why : 'order ' + (i + 1)) + '">' +
        '<b>' + (i + 1) + '</b>' + (played && st.winner ? '+' + st.profit : st.size + '/' + st.ceiling) + '</div>';
    }
    return '<div class="strip" data-fn="' + onClickFn + '">' + h + '</div>';
  }

  // ---------- Screen 1: Arena (live duel) ----------
  function renderArena() {
    var A = S.arena, log = ensureArenaLog(), k = A.step;
    var st = k > 0 ? log.steps[k - 1] : null;
    var next = k < 60 ? log.steps[k] : null;
    var showSt = st || next, leg = showSt.leg;
    var seatOf = function (side) { return showSt.seats.indexOf(side); };
    var capOf = function (side) { return st ? st.capacity[seatOf(side)] : 24; };
    var scoreOf = function (side) { return st ? st.score[side] : 0; };
    var card = function (side) {
      var s = seatOf(side), cap = capOf(side);
      return '<div class="botcard ' + side + '"><div class="row" style="justify-content:space-between"><div><div class="nm ' + side + '">' + esc(sideName(log, side)) + '</div>' +
        '<div class="seat">Bot ' + side + ' · Seat ' + (s + 1) + (s === 0 ? ' (wins ties)' : '') + ' in leg ' + (leg + 1) + '</div></div>' +
        '<div style="text-align:right"><div class="seat">duel score</div><div class="score ' + side + '">' + scoreOf(side) + '</div></div></div>' +
        (st ? bidView(st.bids[s], st) : '<div class="bidbox pass"><small>bid</small>sealed</div>') +
        '<div class="seat" style="margin-top:8px">capacity left this leg: <b>' + cap + '</b> / 24</div>' +
        '<div class="capbar ' + side + '"><i style="width:' + (cap / 24 * 100) + '%"></i></div></div>';
    };
    var o = showSt;
    var result = k === 60 ? (log.result === 'draw' ? 'Draw' : esc(sideName(log, log.result)) + ' wins the duel') : '';
    app.innerHTML = idBar(log,
      '<div class="row"><label>Bot A <select id="selA">' + botOptions(A.a) + '</select></label>' +
      '<label>Bot B <select id="selB">' + botOptions(A.b) + '</select></label>' +
      '<label>Seed <input id="seedIn" class="mono" size="10" value="' + log.seed + '"></label>' +
      '<button class="btn primary" id="newDuel">Start duel</button></div>') +
      '<div class="row" style="justify-content:space-between;margin-bottom:10px">' +
      '<div style="font-size:16px"><b>Leg ' + (leg + 1) + ' of 2</b> · order ' + (o.order + 1) + ' of 30 · step ' + k + '/60 ' +
      (result ? ' · <b class="' + log.result + '">' + result + ' ' + log.totals.A + ' : ' + log.totals.B + '</b>' : '') + '</div>' +
      '<div class="row controls"><button class="btn" id="first" title="start">⏮</button><button class="btn" id="back" title="step back">◀</button>' +
      '<button class="btn primary" id="play">' + (A.timer ? '⏸ Pause' : '▶ Play') + '</button><button class="btn" id="fwd" title="step forward">▶|</button>' +
      '<button class="btn" id="last" title="end">⏭</button><select id="speed"><option value="900">slow</option><option value="450">normal</option><option value="150">fast</option></select>' +
      '<button class="btn" id="toReplay">Open in Replay</button></div></div>' +
      '<div class="vs">' + card('A') +
      '<div class="ordercard"><div class="seat">' + (st ? 'ORDER ' + (o.order + 1) + ' — RESOLVED' : 'NEXT ORDER ' + (o.order + 1)) + '</div>' +
      '<div class="big">' + o.size + ' <span style="font-size:18px;color:var(--dim)">units</span></div>' +
      '<div class="kv"><div>ceiling<b>' + o.ceiling + '</b></div><div>cost<b>' + o.cost + '</b></div><div>min bid<b>' + (o.ceiling > o.cost ? o.cost + 1 : '—') + '</b></div></div>' +
      '<div style="margin-top:10px;font-size:15px">' + (st ? (st.winner ? '<b class="' + st.winner + '">' + esc(sideName(log, st.winner)) + '</b> wins at ' + st.price + ' (+' + st.profit + ')' + (st.tie ? '<br><span class="pill">tie → Seat 1</span>' : '') : '<b>goes to nobody</b>') : 'bids sealed…') + '</div></div>' +
      card('B') + '</div>' +
      '<div class="panel" style="margin-top:12px"><div class="row" style="justify-content:space-between"><h2>Leg 1 — ' + esc(sideName(log, 'A')) + ' in Seat 1</h2><span class="seat">click an order to jump</span></div>' + strip(log, 0, k, 'arena') +
      '<h2 style="margin-top:10px">Leg 2 — seats swapped, ' + esc(sideName(log, 'B')) + ' in Seat 1</h2>' + strip(log, 1, k, 'arena') + '</div>' +
      '<div class="panel events" style="margin-top:12px">' + (st ? log.steps.slice(Math.max(0, k - 6), k).reverse().map(function (s, i) {
        return '<div class="' + (i === 0 ? 'c' : '') + '">L' + (s.leg + 1) + ' · ' + esc(s.why) + '</div>';
      }).join('') : 'Press Play or ▶| to reveal the first pair of sealed bids.') + '</div>';
    document.getElementById('speed').value = String(A.speed);
    var restart = function () {
      stopTimer();
      A.a = document.getElementById('selA').value; A.b = document.getElementById('selB').value;
      A.seed = B.parseSeed(document.getElementById('seedIn').value); A.step = 0; A.log = null; renderArena();
    };
    on('newDuel', restart);
    on('first', function () { stopTimer(); A.step = 0; renderArena(); });
    on('back', function () { stopTimer(); A.step = Math.max(0, A.step - 1); renderArena(); });
    on('fwd', function () { stopTimer(); A.step = Math.min(60, A.step + 1); renderArena(); });
    on('last', function () { stopTimer(); A.step = 60; renderArena(); });
    on('play', function () {
      if (A.timer) { stopTimer(); renderArena(); return; }
      if (A.step >= 60) A.step = 0;
      A.timer = setInterval(function () {
        A.step++;
        if (A.step >= 60) { A.step = 60; stopTimer(); }
        if (S.screen === 'arena') renderArena(); else stopTimer();
      }, A.speed);
      renderArena();
    });
    document.getElementById('speed').onchange = function (e) { A.speed = +e.target.value; if (A.timer) { stopTimer(); document.getElementById('play').click(); } };
    on('toReplay', function () { stopTimer(); openReplay(log, Math.max(1, A.step), 'seed'); });
    bindStrips(function (k2) { stopTimer(); A.step = k2; renderArena(); });
  }
  function stopTimer() { if (S.arena.timer) { clearInterval(S.arena.timer); S.arena.timer = null; } }
  function on(id, fn) { var el = document.getElementById(id); if (el) el.onclick = fn; }
  function bindStrips(fn) {
    Array.prototype.forEach.call(app.querySelectorAll('.cell'), function (c) { c.onclick = function () { fn(+c.dataset.step); }; });
  }

  // ---------- Screen 2: Replay ----------
  function renderReplay() {
    var R = S.replay;
    if (!R.log) { R.log = ensureArenaLog(); R.verify = verifyLog(R.log); }
    var log = R.log, k = R.step, st = log.steps[k - 1];
    var verify = R.verify === 'match' ? '<span class="pill good">re-simulated from seed: hash matches ✓</span>'
      : R.verify === 'mismatch' ? '<span class="pill bad">re-simulation gives a different hash ✗</span>' : '<span class="pill">bot not installed here: hash checked only</span>';
    var seatName = function (s) { return esc(sideName(log, st.seats[s])); };
    var rows = log.steps.map(function (s, i) {
      var cellBid = function (side) { var b = s.bids[s.seats.indexOf(side)]; return b.valid ? b.bid : b.reason === 'pass' ? '–' : '<span class="delta-neg">✗</span>'; };
      return '<tr class="clk' + (i + 1 === k ? ' cur' : '') + '" data-step="' + (i + 1) + '"><td>' + (s.leg + 1) + '</td><td>' + (s.order + 1) + '</td><td>' + s.size + '</td><td>' + s.ceiling + '</td>' +
        '<td class="A">' + cellBid('A') + '</td><td class="B">' + cellBid('B') + '</td><td class="l">' + (s.winner ? '<b class="' + s.winner + '">' + esc(log.bots[s.winner].name) + '</b>' + (s.tie ? ' <span class="pill">tie</span>' : '') : '<span style="color:var(--dim)">nobody</span>') + '</td>' +
        '<td>' + (s.winner ? '+' + s.profit : '') + '</td><td class="A">' + s.score.A + '</td><td class="B">' + s.score.B + '</td></tr>';
    }).join('');
    app.innerHTML = idBar(log,
      '<div class="row"><label>Bot A <select id="rA">' + botOptions(log.bots.A.id) + '</select></label><label>Bot B <select id="rB">' + botOptions(log.bots.B.id) + '</select></label>' +
      '<label>Seed <input id="rSeed" class="mono" size="10" value="' + log.seed + '"></label><button class="btn primary" id="rOpen">Open duel from seed</button></div>') +
      '<div class="row" style="margin-bottom:10px;justify-content:space-between"><div style="font-size:16px"><b class="A">' + esc(sideName(log, 'A')) + '</b> vs <b class="B">' + esc(sideName(log, 'B')) + '</b> · final ' + log.totals.A + ' : ' + log.totals.B + ' · ' + (log.result === 'draw' ? 'draw' : esc(log.bots[log.result].name) + ' wins') + ' · ' + verify + (R.source === 'import' ? ' <span class="pill">imported JSON</span>' : '') + '</div>' +
      '<div class="row controls"><button class="btn" id="rFirst">⏮</button><button class="btn" id="rBack">◀</button><input type="range" id="rSlider" min="1" max="60" value="' + k + '" style="width:260px"><button class="btn" id="rFwd">▶</button><button class="btn" id="rLast">⏭</button></div></div>' +
      '<div class="grid2" style="grid-template-columns:1.25fr 1fr"><div class="panel"><h2>Every order, both legs</h2><div class="scroll" id="rScroll"><table><thead><tr><th>Leg</th><th>#</th><th>Size</th><th>Ceil</th><th class="A">' + esc(log.bots.A.name) + '</th><th class="B">' + esc(log.bots.B.name) + '</th><th class="l">Winner</th><th>Profit</th><th class="A">Σ A</th><th class="B">Σ B</th></tr></thead><tbody>' + rows + '</tbody></table></div></div>' +
      '<div><div class="panel"><h2>Step ' + k + ' / 60 — leg ' + (st.leg + 1) + ', order ' + (st.order + 1) + '</h2>' +
      '<div class="ordercard" style="margin-bottom:10px"><div class="kv"><div>size<b>' + st.size + '</b></div><div>ceiling<b>' + st.ceiling + '</b></div><div>cost<b>' + st.cost + '</b></div><div>valid range<b>' + (st.ceiling > st.cost ? (st.cost + 1) + '–' + st.ceiling : 'none') + '</b></div></div></div>' +
      '<div class="grid2">' + [0, 1].map(function (s) {
        var b = st.bids[s], side = st.seats[s];
        return '<div class="botcard ' + side + '"><div class="nm ' + side + '" style="font-size:17px">' + seatName(s) + '</div><div class="seat">Seat ' + (s + 1) + (s === 0 ? ' · wins ties' : '') + ' · capacity after: ' + st.capacity[s] + '</div>' + bidView(b, st) + '</div>';
      }).join('') + '</div>' +
      '<h2 style="margin-top:12px">Why</h2><div class="why">' + esc(st.why) + '</div></div>' +
      '<div class="panel" style="margin-top:12px">' + strip(log, st.leg, k, 'replay') + '</div></div></div>';
    var set = function (n) { R.step = Math.max(1, Math.min(60, n)); renderReplay(); };
    on('rFirst', function () { set(1); }); on('rBack', function () { set(k - 1); });
    on('rFwd', function () { set(k + 1); }); on('rLast', function () { set(60); });
    document.getElementById('rSlider').oninput = function (e) { set(+e.target.value); };
    on('rOpen', function () {
      var a = bot(document.getElementById('rA').value), b = bot(document.getElementById('rB').value);
      openReplay(B.runDuel(a, b, B.parseSeed(document.getElementById('rSeed').value)), 1, 'seed');
    });
    Array.prototype.forEach.call(app.querySelectorAll('tr.clk'), function (tr) { tr.onclick = function () { set(+tr.dataset.step); }; });
    bindStrips(set);
    var cur = app.querySelector('tr.cur'), sc = document.getElementById('rScroll');
    if (cur && sc) sc.scrollTop = cur.offsetTop - sc.clientHeight / 2;
  }

  // ---------- Screen 3: Leaderboard ----------
  function renderLeaderboard() {
    var L = S.board;
    if (!L.result) L.result = B.runLeaderboard(B.BUILT_IN_BOTS.concat(B.customBots), B.seedRange(L.from, L.count));
    var r = L.result, maxPts = Math.max.apply(null, r.table.map(function (x) { return x.points; }).concat([1]));
    var ids = r.table.map(function (x) { return x.bot.id; });
    var h2h = function (a, b) {
      var w = 0, l = 0, d = 0;
      r.duels.forEach(function (du) {
        if (du.a === a && du.b === b) { if (du.result === 'A') w++; else if (du.result === 'B') l++; else d++; }
        if (du.a === b && du.b === a) { if (du.result === 'B') w++; else if (du.result === 'A') l++; else d++; }
      });
      return '<span class="' + (w > l ? 'delta-pos' : w < l ? 'delta-neg' : '') + '">' + w + '–' + d + '–' + l + '</span>';
    };
    app.innerHTML = '<div class="panel row" style="justify-content:space-between;margin-bottom:12px"><div><h2 style="margin:0">Round-robin leaderboard</h2><div class="seat">every pair of bots × every seed; each duel plays both seat orders (seats swap for leg 2) · 3 pts win, 1 draw</div></div>' +
      '<div class="row"><label>Seeds from <input id="lFrom" class="mono" size="6" value="' + L.from + '"></label><label>count <input id="lCount" class="mono" size="4" value="' + L.count + '"></label><button class="btn primary" id="lRun">Run league</button>' +
      '<span class="pill mono">' + r.duels.length + ' duels · digest ' + r.digest + '</span></div></div>' +
      '<div class="grid2" style="grid-template-columns:1.3fr 1fr"><div class="panel"><table><thead><tr><th>#</th><th class="l">Bot</th><th>Duels</th><th>W</th><th>D</th><th>L</th><th>Pts</th><th>Avg score</th><th>Orders won</th><th class="l" style="width:22%"></th></tr></thead><tbody>' +
      r.table.map(function (x, i) {
        return '<tr><td>' + (i + 1) + '</td><td class="l"><b>' + esc(B.botLabel(x.bot)) + '</b>' + (x.bot.builtIn ? '' : ' <span class="pill">custom</span>') + '</td><td>' + x.played + '</td><td>' + x.wins + '</td><td>' + x.draws + '</td><td>' + x.losses + '</td><td><b>' + x.points + '</b></td><td>' + x.avgScore.toFixed(1) + '</td><td>' + x.ordersWon + '</td><td class="l"><div class="bar" style="width:' + (x.points / maxPts * 100) + '%"></div></td></tr>';
      }).join('') + '</tbody></table></div>' +
      '<div class="panel"><h2>Head to head (W–D–L, row vs column)</h2><table><thead><tr><th></th>' + r.table.map(function (x) { return '<th>' + esc(x.bot.name.slice(0, 6)) + ' ' + esc(x.bot.version) + '</th>'; }).join('') + '</tr></thead><tbody>' +
      ids.map(function (a, i) { return '<tr><td class="l"><b>' + esc(B.botLabel(r.table[i].bot)) + '</b></td>' + ids.map(function (b) { return '<td>' + (a === b ? '·' : h2h(a, b)) + '</td>'; }).join('') + '</tr>'; }).join('') +
      '</tbody></table><div class="seat" style="margin-top:8px">Each cell sums ' + r.seeds.length + ' duels. Open any pairing in the Arena or Replay with the same seed to watch it.</div></div></div>' +
      '<div class="panel" style="margin-top:12px"><div class="row" style="justify-content:space-between"><h2 style="margin:0">Developer quick panel</h2>' +
      '<div class="row"><button class="btn" id="lExport">Export current duel log (JSON)</button><button class="btn" id="lDev">Import log / write a bot →</button></div></div>' +
      '<pre class="code" style="margin-top:8px">BotArena.defineBot({ id: "my-bot", name: "MyBot", version: "1.0",\n  decide(view) {   // view = { order:{size,ceiling}, cost, capacity, ordersLeft, seat, rand }\n    return view.order.size &lt;= view.capacity ? view.cost + 2 : null;   // whole-number bid, or null = pass\n  } })</pre></div>';
    on('lExport', function () { var lg = S.replay.log || ensureArenaLog(); B.downloadText('botarena-seed' + lg.seed + '-' + lg.hash + '.json', B.exportDuelLog(lg)); });
    on('lDev', function () { go('dev'); });
    on('lRun', function () {
      L.from = parseInt(document.getElementById('lFrom').value, 10) || 1;
      L.count = Math.max(1, Math.min(200, parseInt(document.getElementById('lCount').value, 10) || 20));
      L.result = null; renderLeaderboard();
    });
  }

  // ---------- Screen 4: Version comparison ----------
  function renderCompare() {
    var C = S.cmp;
    if (!C.result) C.result = B.compareVersions(bot(C.x), bot(C.y), C.opps.map(bot), B.seedRange(C.from, C.count));
    var r = C.result, sx = r.summary.X, sy = r.summary.Y, d = sy.score - sx.score;
    var shown = r.changes.slice(0, 300);
    app.innerHTML = '<div class="panel row" style="justify-content:space-between;margin-bottom:12px"><div class="row">' +
      '<label>Version X <select id="cX">' + botOptions(C.x) + '</select></label><label>Version Y <select id="cY">' + botOptions(C.y) + '</select></label>' +
      C.opps.map(function (o, i) { return '<label>Opponent ' + (i + 1) + ' <select id="cO' + i + '">' + botOptions(o) + '</select></label>'; }).join('') +
      '<label>Seeds <input id="cFrom" class="mono" size="5" value="' + C.from + '"> × <input id="cCount" class="mono" size="3" value="' + C.count + '"></label><button class="btn primary" id="cRun">Compare</button></div></div>' +
      '<div class="grid2" style="grid-template-columns:repeat(4,1fr);margin-bottom:12px">' +
      [['X · ' + B.botLabel(r.x), sx, ''], ['Y · ' + B.botLabel(r.y), sy, '']].map(function (p) {
        return '<div class="panel"><h2>' + esc(p[0]) + '</h2><div style="font-size:34px;font-weight:800" class="mono">' + p[1].score + '</div><div class="seat">total score · W ' + p[1].w + ' · D ' + p[1].d + ' · L ' + p[1].l + '</div></div>';
      }).join('') +
      '<div class="panel"><h2>Difference Y − X</h2><div style="font-size:34px;font-weight:800" class="mono ' + (d >= 0 ? 'delta-pos' : 'delta-neg') + '">' + (d >= 0 ? '+' : '') + d + '</div><div class="seat">wins ' + (sy.w - sx.w >= 0 ? '+' : '') + (sy.w - sx.w) + ' · avg per duel ' + (d / r.matches.length).toFixed(1) + '</div></div>' +
      '<div class="panel"><h2>Orders changed</h2><div style="font-size:34px;font-weight:800" class="mono">' + r.changes.length + '</div><div class="seat">of ' + (r.matches.length * 60) + ' · same ' + r.opponents.length + ' opponents × ' + r.seeds.length + ' seeds</div></div></div>' +
      '<div class="grid2" style="grid-template-columns:1fr 1.25fr"><div class="panel"><h2>Per duel</h2><div class="scroll"><table><thead><tr><th class="l">Opponent</th><th>Seed</th><th>X</th><th>Y</th><th>Δ</th><th>Result X→Y</th><th>Changed</th></tr></thead><tbody>' +
      r.matches.map(function (m) {
        var dd = m.y.total - m.x.total, res = function (z) { return z === 'A' ? 'W' : z === 'B' ? 'L' : 'D'; };
        return '<tr><td class="l">' + esc(m.opponentName) + '</td><td class="mono">' + m.seed + '</td><td>' + m.x.total + '</td><td>' + m.y.total + '</td><td class="' + (dd >= 0 ? 'delta-pos' : 'delta-neg') + '">' + (dd >= 0 ? '+' : '') + dd + '</td><td>' + res(m.x.result) + ' → ' + res(m.y.result) + '</td><td>' + m.changedOrders + '</td></tr>';
      }).join('') + '</tbody></table></div></div>' +
      '<div class="panel"><h2>Orders where the result changed (click to replay Y)</h2><div class="scroll"><table><thead><tr><th class="l">Opponent</th><th>Seed</th><th>Leg</th><th>#</th><th>Size/Ceil</th><th class="l">X</th><th class="l">Y</th><th>Δ</th></tr></thead><tbody>' +
      shown.map(function (c, i) {
        var o = function (z, bid) { return (z.kind === 'won' ? '<span class="delta-pos">won @' + z.price + '</span>' : z.kind === 'lost' ? 'lost' : 'nobody') + ' <span class="seat">(' + (bid.valid ? 'bid ' + bid.bid : bid.reason === 'pass' ? 'pass' : 'invalid') + ')</span>'; };
        return '<tr class="clk" data-i="' + i + '"><td class="l">' + esc(c.opponentName) + '</td><td class="mono">' + c.seed + '</td><td>' + (c.leg + 1) + '</td><td>' + (c.order + 1) + '</td><td>' + c.size + '/' + c.ceiling + '</td><td class="l">' + o(c.x, c.xBid) + '</td><td class="l">' + o(c.y, c.yBid) + '</td><td class="' + (c.delta >= 0 ? 'delta-pos' : 'delta-neg') + '">' + (c.delta >= 0 ? '+' : '') + c.delta + '</td></tr>';
      }).join('') + (r.changes.length > shown.length ? '<tr><td class="l" colspan="8">… ' + (r.changes.length - shown.length) + ' more</td></tr>' : '') + '</tbody></table></div></div></div>';
    on('cRun', function () {
      C.x = document.getElementById('cX').value; C.y = document.getElementById('cY').value;
      C.opps = [0, 1, 2].map(function (i) { return document.getElementById('cO' + i).value; });
      C.from = parseInt(document.getElementById('cFrom').value, 10) || 1;
      C.count = Math.max(1, Math.min(100, parseInt(document.getElementById('cCount').value, 10) || 10));
      C.result = null; renderCompare();
    });
    Array.prototype.forEach.call(app.querySelectorAll('tr.clk'), function (tr) {
      tr.onclick = function () { var c = shown[+tr.dataset.i]; openReplay(B.runDuel(r.y, bot(c.opponent), c.seed), c.leg * 30 + c.order + 1, 'seed'); };
    });
  }

  // ---------- Screen 5: Developer page ----------
  var SAMPLE = [
    '// Return a whole-number bid (> view.cost, <= view.order.ceiling) or null to pass.',
    'function decide(view) {',
    '  const { size, ceiling } = view.order;',
    '  if (size > view.capacity || ceiling <= view.cost) return null;',
    '  // keep a reserve early, spend freely near the end',
    '  const late = view.ordersLeft <= 10;',
    '  const margin = ceiling - view.cost;',
    '  return view.cost + Math.max(1, Math.round(margin * (late ? 0.3 : 0.6)));',
    '}',
  ].join('\n');
  function renderDev() {
    var D = S.dev, log = S.replay.log || ensureArenaLog();
    app.innerHTML = '<div class="grid2"><div class="panel"><h2>Bot interface</h2><pre class="code">' + esc([
      '// game/src/bot-interface.js',
      'BotArena.defineBot({ id, name, version, decide(view) })',
      '',
      'view = {',
      '  order: { index, size, ceiling },  // size 1–5, ceiling 8–28',
      '  cost,          // size * 3; a bid must be > cost',
      '  capacity,      // your capacity left this leg (starts at 24)',
      '  ordersLeft, totalOrders, costPerUnit, leg, seat,',
      '  rand()         // seeded PRNG: deterministic per seed/leg/seat',
      '}',
      'decide(view) -> integer bid | null (pass)',
      '',
      '// invalid bids (≤ cost, > ceiling, not enough capacity, not an',
      '// integer, thrown error) count as a pass and are logged with a reason.',
      '// Bots never see the rival\'s bid, capacity or score.',
    ].join('\n')) + '</pre>' +
      '<h2 style="margin-top:12px">Write a bot</h2><div class="row" style="margin-bottom:6px"><label>id <input id="dId" class="mono" size="12" value="my-bot-1"></label><label>name <input id="dName" size="10" value="MyBot"></label><label>version <input id="dVer" size="4" value="1.0"></label></div>' +
      '<textarea id="dSrc" spellcheck="false">' + esc(SAMPLE) + '</textarea><div class="row" style="margin-top:6px"><button class="btn primary" id="dAdd">Compile &amp; register</button><span class="seat">Registered bots appear in every screen; stored in this browser only.</span></div>' +
      '<div class="msg">' + B.customBots.map(function (b) { return '<span class="pill">' + esc(B.botLabel(b)) + ' <a href="#" data-rm="' + esc(b.id) + '" style="color:var(--bad)">×</a></span> '; }).join('') + '</div>' +
      '</div><div class="panel"><h2>Duel log — JSON export</h2><div class="row"><span>Current duel: <b class="A">' + esc(sideName(log, 'A')) + '</b> vs <b class="B">' + esc(sideName(log, 'B')) + '</b>, seed <b class="mono">' + log.seed + '</b>, hash <b class="mono">' + log.hash + '</b></span></div>' +
      '<div class="row" style="margin:6px 0"><button class="btn primary" id="dExport">Download duel log (.json)</button><button class="btn" id="dShow">Show JSON</button></div>' +
      '<h2 style="margin-top:14px">JSON import</h2><div class="row"><input type="file" id="dFile" accept=".json,application/json"><button class="btn" id="dImport">Import pasted JSON</button></div>' +
      '<textarea id="dJson" spellcheck="false" placeholder="Paste a botarena-duel-log/1 JSON here" style="min-height:250px"></textarea>' +
      '<div class="msg" id="dMsg">' + D.msg + '</div></div></div>';
    on('dAdd', function () {
      try {
        var b = B.compileBotSource(document.getElementById('dId').value.trim(), document.getElementById('dName').value.trim(), document.getElementById('dVer').value.trim(), document.getElementById('dSrc').value);
        if (B.BUILT_IN_BOTS.some(function (x) { return x.id === b.id; })) throw new Error('id is taken by a built-in bot');
        b.decide({ order: { index: 0, size: 2, ceiling: 20 }, cost: 6, capacity: 24, ordersLeft: 30, totalOrders: 30, costPerUnit: 3, leg: 0, seat: 1, rand: B.seededRandom(1) });
        B.customBots = B.customBots.filter(function (x) { return x.id !== b.id; }).concat([b]);
        saveCustomBots(); S.board.result = null; S.cmp.result = null;
        D.msg = '<span class="pill good">registered ' + esc(B.botLabel(b)) + '</span>';
      } catch (e) { D.msg = '<span class="pill bad">' + esc(e.message) + '</span>'; }
      renderDev();
    });
    Array.prototype.forEach.call(app.querySelectorAll('[data-rm]'), function (a) {
      a.onclick = function (e) { e.preventDefault(); B.customBots = B.customBots.filter(function (x) { return x.id !== a.dataset.rm; }); saveCustomBots(); S.board.result = null; renderDev(); };
    });
    on('dExport', function () { B.downloadText('botarena-' + log.bots.A.id + '-vs-' + log.bots.B.id + '-seed' + log.seed + '-' + log.hash + '.json', B.exportDuelLog(log)); });
    on('dShow', function () { document.getElementById('dJson').value = B.exportDuelLog(log); });
    var doImport = function (text) {
      try {
        var res = B.importDuelLog(text);
        D.imported = res;
        D.msg = (res.hashOk ? '<span class="pill good">hash ' + esc(res.log.hash) + ' ✓</span> ' : '<span class="pill bad">hash mismatch — log was edited</span> ') +
          (res.replayed === 'match' ? '<span class="pill good">re-simulated from seed: identical</span> ' : res.replayed === 'mismatch' ? '<span class="pill bad">re-simulation differs</span> ' : '<span class="pill">bot not installed: not re-simulated</span> ') +
          '<button class="btn" id="dOpen">Open in Replay</button>';
      } catch (e) { D.msg = '<span class="pill bad">' + esc(e.message) + '</span>'; }
      document.getElementById('dMsg').innerHTML = D.msg;
      on('dOpen', function () { openReplay(D.imported.log, 1, 'import'); });
    };
    on('dImport', function () { doImport(document.getElementById('dJson').value); });
    document.getElementById('dFile').onchange = function (e) {
      var f = e.target.files[0]; if (!f) return;
      f.text().then(function (t) { document.getElementById('dJson').value = t; doImport(t); });
    };
    on('dOpen', function () { if (D.imported) openReplay(D.imported.log, 1, 'import'); });
  }

  // ---------- routing ----------
  var SCREENS = { arena: renderArena, replay: renderReplay, leaderboard: renderLeaderboard, compare: renderCompare, dev: renderDev };
  function go(name) {
    if (!SCREENS[name]) name = 'arena';
    if (name !== 'arena') stopTimer();
    S.screen = name;
    Array.prototype.forEach.call(document.querySelectorAll('#nav button'), function (b) { b.classList.toggle('on', b.dataset.screen === name); });
    SCREENS[name]();
  }
  Array.prototype.forEach.call(document.querySelectorAll('#nav button'), function (b) { b.onclick = function () { go(b.dataset.screen); }; });
  if (S.screen === 'replay') { S.replay.log = ensureArenaLog(); S.replay.verify = verifyLog(S.replay.log); }
  go(S.screen);
})();
