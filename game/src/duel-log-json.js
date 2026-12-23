// JSON export and import of a full duel log, with hash and re-simulation checks.
var BotArena = (typeof globalThis !== 'undefined' ? globalThis : window).BotArena || {};
(typeof globalThis !== 'undefined' ? globalThis : window).BotArena = BotArena;

/** Pretty JSON of a complete duel log (seed, bots, rules, orders, all 60 steps, totals, hash). */
BotArena.exportDuelLog = function exportDuelLog(log) {
  return JSON.stringify(log, null, 2);
};

/**
 * Parse a duel log, check its structure and its hash, and, when both bots are known here,
 * re-run the duel from its seed to confirm the log is exactly what the engine produces.
 * Returns { log, hashOk, replayed: 'match' | 'mismatch' | 'unknown-bot', problems[] }.
 */
BotArena.importDuelLog = function importDuelLog(text) {
  var log;
  try { log = JSON.parse(text); } catch (e) { throw new Error('not JSON: ' + e.message); }
  var problems = [];
  if (!log || log.format !== 'botarena-duel-log/1') problems.push('format is not botarena-duel-log/1');
  if (!log || !Array.isArray(log.steps) || log.steps.length !== 60) problems.push('a duel log has 60 steps (30 orders x 2 legs)');
  if (!log || !log.bots || !log.bots.A || !log.bots.B) problems.push('bots.A and bots.B are missing');
  if (problems.length) throw new Error(problems.join('; '));
  var hashOk = BotArena.hashDuelLog(log) === log.hash;
  var a = BotArena.findBot(log.bots.A.id), b = BotArena.findBot(log.bots.B.id), replayed = 'unknown-bot';
  if (a && b) replayed = BotArena.runDuel(a, b, log.seed).hash === BotArena.hashDuelLog(log) ? 'match' : 'mismatch';
  return { log: log, hashOk: hashOk, replayed: replayed, problems: problems };
};

/** Offer text as a file download (a Blob URL: local, no network). */
BotArena.downloadText = function downloadText(filename, text) {
  var url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  var a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
};
