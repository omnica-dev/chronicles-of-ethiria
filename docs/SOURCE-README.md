# Chronicles of Ethiria — MVP Slice

Original RPG / trading-card hybrid, built as a **single-file HTML/JS**
game (`index.html`, no dependencies, no network). Choice rationale: the
catalog lists Ethiria as a browser game, a single file is instantly
playable/showable, and the engine is kept DOM-free so it is unit-testable
headlessly. All cards, creatures, names, and writing are original.

## Run

Open `index.html` in any modern browser. That's it.

Tests (Node, no packages):

```sh
node tests/run_tests.js
```

## What's in the MVP slice

- **Overworld loop**: 5×4 valley map (village, Bramblewood, Sunken Ruins,
  spring, sealed shrine), click/arrow-key/button movement, village rest
  (full heal), one-time spring heal
- **Card battles** (turn-based): 60 HP, 3 energy/turn, draw 5, block,
  heal, draw, energy, multi-hit, and vulnerable effects; enemy intent is
  telegraphed each turn; discard reshuffles into the draw pile
- **13 original cards**, 10-card starter deck, choose-1-of-3 deck reward
  after each victory, gold, deck growth across the run
- **3 encounters**: Bramble Sprite, Stoneback Tortoise, and the Hollow
  Warden boss (shrine opens after 2 victories)
- Win (victory screen + stats), lose (defeat screen), restart/new run
- Seeded RNG inside the engine (deterministic per seed; the page seeds
  randomly per run)

The test suite extracts the engine from `index.html`, runs 9 logic tests,
and plays a full scripted run (greedy auto-player: navigation, battles,
rewards, rest, boss) to victory.

## Honest limits / polish stage

- One valley, three fights, no save/persistence, no art beyond
  typography/icons, no sound. This is a systems slice proving the
  overworld + card-battle loop, not a content-complete RPG.
- Real-time combat elements Alonza has considered are **not** in this
  slice; battle is turn-based only, pending his exact mix decision.
- Balance is tuned so a sensible greedy policy wins; human playtesting
  and difficulty options are polish-stage work.
