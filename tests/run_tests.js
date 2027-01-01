"use strict";
/* Headless tests: extract the engine <script data-engine> from index.html,
   run logic tests + a scripted full-run simulation (greedy auto-player). */
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const assert = require("assert");

const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
const match = html.match(/<script data-engine>([\s\S]*?)<\/script>/);
assert(match, "engine script block not found");
const sandbox = { module: { exports: {} } };
vm.runInNewContext(match[1], sandbox);
const E = sandbox.module.exports;
assert(E && E.createRun, "engine did not export");

let passed = 0;
function test(name, fn) { fn(); passed++; console.log("ok - " + name); }

test("catalog: 13 original cards, starter deck of 10, 3 enemies", () => {
  assert.strictEqual(Object.keys(E.CARDS).length, 13);
  assert.strictEqual(E.STARTER_DECK.length, 10);
  assert.strictEqual(Object.keys(E.ENEMIES).length, 3);
  for (const id of E.STARTER_DECK) assert(E.CARDS[id], id);
  for (const id of E.REWARD_POOL) assert(E.CARDS[id], id);
});

test("battle setup: hand 5, energy 3, intent telegraphed", () => {
  const s = E.createRun(42);
  E.startBattle(s, "bramble_sprite", "F");
  assert.strictEqual(s.phase, "battle");
  assert.strictEqual(s.battle.hand.length, 5);
  assert.strictEqual(s.battle.energy, 3);
  assert.strictEqual(JSON.stringify(E.intent(s)), JSON.stringify({kind:"attack",value:6}));
});

test("insufficient energy is rejected without state change", () => {
  const s = E.createRun(7);
  E.startBattle(s, "stoneback", "R");
  s.battle.hand = ["ironwood_slam"]; s.battle.energy = 2;
  const hp = s.battle.enemy.hp;
  assert.strictEqual(JSON.stringify(E.playCard(s, 0)), JSON.stringify({ok:false,reason:"energy"}));
  assert.strictEqual(s.battle.enemy.hp, hp);
  assert.strictEqual(s.battle.hand.length, 1);
});

test("damage, block absorption, vulnerable bonus", () => {
  const s = E.createRun(7);
  E.startBattle(s, "stoneback", "R"); // hp 38
  s.battle.hand = ["thorn_lash", "ember_jab"]; s.battle.energy = 3;
  E.playCard(s, 0); // 10 dmg, vulnerable 1
  assert.strictEqual(s.battle.enemy.hp, 28);
  E.playCard(s, 0); // 6 + 2 vulnerable
  assert.strictEqual(s.battle.enemy.hp, 20);
  s.battle.enemy.block = 5;
  s.battle.hand = ["ember_jab"]; s.battle.energy = 3;
  E.playCard(s, 0); // 8 total, 5 blocked, 3 through
  assert.strictEqual(s.battle.enemy.hp, 17);
  assert.strictEqual(s.battle.enemy.block, 0);
});

test("end turn: enemy intent resolves through player block, hand redraws", () => {
  const s = E.createRun(9);
  E.startBattle(s, "bramble_sprite", "F"); // intent attack 6
  s.battle.playerBlock = 4;
  E.endTurn(s);
  assert.strictEqual(s.player.hp, 58); // 6 - 4 blocked
  assert.strictEqual(s.battle.hand.length, 5);
  assert.strictEqual(s.battle.energy, 3);
  assert.strictEqual(s.battle.turn, 2);
});

test("discard reshuffles into draw pile", () => {
  const s = E.createRun(11);
  E.startBattle(s, "bramble_sprite", "F");
  s.battle.drawPile = []; s.battle.discard = ["ember_jab", "stone_guard"];
  s.battle.hand = ["gust_step"]; s.battle.energy = 3;
  E.playCard(s, 0); // draw 1 -> forces reshuffle
  assert.strictEqual(s.battle.hand.length, 1);
});

test("overworld: walls block, shrine sealed until 2 wins, village rest", () => {
  const s = E.createRun(3); // start village (4,3)
  assert.strictEqual(E.move(s, 0, 1).ok, false); // off map / wall
  s.player.x = 1; s.player.y = 0;
  assert.strictEqual(JSON.stringify(E.move(s, -1, 0)), JSON.stringify({ok:false,reason:"sealed"}));
  s.wins = 2;
  assert.strictEqual(E.move(s, -1, 0).battle, "hollow_warden");
  const s2 = E.createRun(3);
  s2.player.hp = 12;
  assert.strictEqual(E.rest(s2).ok, true);
  assert.strictEqual(s2.player.hp, 60);
});

/* Greedy auto-player: BFS navigation + simple battle policy. */
function pathTo(s, tx, ty) {
  const key = (x, y) => x + "," + y;
  const queue = [[s.player.x, s.player.y, []]];
  const seen = new Set([key(s.player.x, s.player.y)]);
  while (queue.length) {
    const [x, y, steps] = queue.shift();
    if (x === tx && y === ty) return steps;
    for (const [dx, dy] of [[0,-1],[0,1],[-1,0],[1,0]]) {
      const nx = x + dx, ny = y + dy;
      if (seen.has(key(nx, ny)) || E.tileAt(s, nx, ny) === "#") continue;
      seen.add(key(nx, ny));
      queue.push([nx, ny, [...steps, [dx, dy]]]);
    }
  }
  return null;
}
function autoBattle(s) {
  let guard = 0;
  while (s.phase === "battle" && guard++ < 200) {
    // Play: heal if hurt, block if intent is big, else best damage,
    // 0-cost / draw / energy tricks first.
    let played = true;
    while (played && s.phase === "battle") {
      played = false;
      const b = s.battle, act = E.intent(s);
      const idx = b.hand.map((id, i) => [E.CARDS[id], i])
        .filter(([c]) => c.cost <= b.energy)
        .sort((a, z) => {
          const score = c =>
            (c.draw ? 50 : 0) + (c.energy ? 40 : 0) +
            (s.player.hp < 25 && c.heal ? 60 + c.heal : 0) +
            (act.kind === "attack" && act.value >= 9 && c.block ? 30 + c.block : 0) +
            (c.damage ? (c.damage * (c.hits || 1)) / Math.max(1, c.cost) : 0) +
            (c.block ? c.block / 3 : 0) + (c.heal ? 2 : 0);
          return score(z[0]) - score(a[0]);
        })[0];
      if (idx) { E.playCard(s, idx[1]); played = true; }
    }
    if (s.phase === "battle") E.endTurn(s);
    assert(s.player.hp >= 0 && s.player.hp <= s.player.maxHp);
  }
  assert(guard < 200, "battle did not terminate");
}
function autoRun(seed) {
  const s = E.createRun(seed);
  const targets = [[0, 2], [2, 0]]; // Bramblewood, Ruins
  for (const [tx, ty] of targets) {
    for (const [dx, dy] of pathTo(s, tx, ty)) E.move(s, dx, dy);
    assert.strictEqual(s.phase, "battle", "encounter should trigger");
    autoBattle(s);
    if (s.phase === "defeat") return s;
    assert.strictEqual(s.phase, "reward");
    E.chooseReward(s, 0); // take first offered card
    // Return to village and rest between fights.
    for (const [dx, dy] of pathTo(s, 4, 3)) E.move(s, dx, dy);
    E.rest(s);
  }
  for (const [dx, dy] of pathTo(s, 0, 0)) E.move(s, dx, dy);
  assert.strictEqual(s.phase, "battle", "boss should trigger");
  autoBattle(s);
  return s;
}

test("scripted full run reaches victory (seeded simulation)", () => {
  let winner = null;
  for (let seed = 1; seed <= 50 && !winner; seed++) {
    const s = autoRun(seed);
    if (s.phase === "victory") winner = { seed, s };
  }
  assert(winner, "no seed in 1..50 reached victory with greedy policy");
  assert.strictEqual(winner.s.wins, 3);
  assert(winner.s.deck.length >= 12, "deck grew from rewards");
  console.log("   victory seed=" + winner.seed +
    " hp=" + winner.s.player.hp + "/" + winner.s.player.maxHp +
    " gold=" + winner.s.gold + " deck=" + winner.s.deck.length);
});

test("determinism: same seed, same opening hand", () => {
  const a = E.createRun(123); E.startBattle(a, "bramble_sprite", "F");
  const b = E.createRun(123); E.startBattle(b, "bramble_sprite", "F");
  assert.strictEqual(JSON.stringify(a.battle.hand), JSON.stringify(b.battle.hand));
});

console.log("\n" + passed + " tests passed");
