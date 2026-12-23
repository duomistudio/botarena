# BotArena — replayable sealed-bid delivery duels

[![make.fun](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/duomistudio/botarena/rank.svg)
![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/duomistudio/botarena/reward.svg)


A complete, offline browser app where autonomous bot strategies duel over delivery orders.
Watch a duel live, replay it order by order from its seed, run a round-robin leaderboard,
and compare two versions of a bot on identical opponents and seeds.

![arena](screenshots/1-arena.png)

## Open the app

- **Double-click** `game/index.html` — it uses classic scripts, so it runs from `file://` in desktop Chrome.
- Or serve it: `node serve.ts` → http://localhost:8080 (any static server works).

No build step, no dependencies, no network requests, no fonts or scripts from elsewhere, no tracking.
Custom bots are kept in `localStorage` of your own browser only.

## Rules (implemented exactly)

| Rule | Value |
|---|---|
| Orders per duel | 30, each size 1–5 units, price ceiling 8–28 points (seeded) |
| Capacity | 24 units per bot, reset at the start of **each** of the two legs |
| Visible state | order size, ceiling, own remaining capacity (+ order index / orders left) |
| Valid bid | whole number, **> 3 × size** (cost) and **≤ ceiling**, and size ≤ capacity left |
| Winner | lowest valid bid; **equal bids → Seat 1** (fixed, shown in the UI) |
| Payout | winner spends the capacity and scores bid − cost |
| No valid bid | the order goes to nobody |
| Duel | the same 30 orders played twice, seats swapped; higher total wins, equal totals draw |

Invalid bids (≤ cost, > ceiling, capacity too small, not an integer, thrown error) are treated as a
pass and logged with their reason.

## Screens

1. **Arena** — pick bot A, bot B and a seed; play / pause / step forward / step back / jump; both bids, winner, capacity bars and running score.
2. **Replay** — open any duel from its seed (or an imported JSON log), step through all 60 steps, see *why* each order was won or lost. Shows the seed and the 12-hex duel-log hash and re-simulates to verify it.
3. **Leaderboard** — round-robin of all bots over a seed range (each duel covers both seat orders), W/D/L, league points (3/1/0), average score, head-to-head matrix and a digest of all duel hashes.
4. **Version compare** — version X vs version Y against the same three opponents on the same seeds: totals, difference, W/D/L, per-duel table and every order whose result changed (click to replay).
5. **Developer** — the bot interface, an in-browser bot editor (compile & register), JSON export/download and import (file or paste) of a full duel log with hash + re-simulation check.

Deep links: `game/index.html?screen=replay&a=taktik-2&b=marge&seed=2026&step=37`.

## Determinism

`seed` → orders via mulberry32; bots get a per-(seed, leg, seat, bot) seeded `rand()`; no `Date`
or `Math.random` in the engine. The duel log is hashed (FNV-1a over canonical sorted-key JSON).
Same seed + same bots ⇒ byte-identical log and identical hash.

## Bot interface

```js
// game/src/bot-interface.js
BotArena.defineBot({
  id: 'my-bot', name: 'MyBot', version: '1.0',
  decide(view) {
    // view = { order: { index, size, ceiling }, cost, capacity, ordersLeft,
    //          totalOrders, costPerUnit, leg, seat, rand }
    if (view.order.size > view.capacity || view.order.ceiling <= view.cost) return null; // pass
    return view.cost + 2;                                                               // integer bid
  },
});
```

Bots never see the rival's bids, capacity or score.

### Add a bot

- **In the app:** Developer → write `function decide(view) { … }`, set id/name/version, *Compile & register*. It appears in every screen.
- **In code:** add a `BotArena.defineBot({...})` entry to `BUILT_IN_BOTS` in `game/src/bot-interface.js`. To compare versions, give two entries the same `family`/name and different `version` and `id` (like `taktik-1` / `taktik-2`).

## Built-in bots

Sprint (cost + 1), Marge (always the ceiling), Pegel (half-way), Zufall-fix (seeded random),
Taktik 1.0 (capacity-pressure margin), Taktik 2.0 (adds a per-unit value threshold).

## Files

```
game/index.html                    app shell
game/style.css
game/src/duel-engine.js            rules, seeded orders, runDuel, log hash
game/src/bot-interface.js          defineBot, built-in bots, compileBotSource
game/src/league-and-compare.js     runLeaderboard, compareVersions
game/src/duel-log-json.js          exportDuelLog, importDuelLog
game/src/screens.js                the five screens
main.ts                            make.fun entry program: copies game/ + screenshots/, writes dossier.json
tools/screenshots.sh               captures screenshots/ from the real app with headless Chrome
```

Hand-in: `MAKEFUN_OUTPUT_DIR=out node main.ts` (Node 22.18+).
`vendor/makefun-game.ts` is make.fun's dossier library, unchanged. No third-party libraries are used.

## License

MIT — see [LICENSE](LICENSE).
