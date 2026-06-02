# Timelike Implementation Plan

## Where we are

The game has a solid hex/pathfinding/bitemporal foundation, a procedural
level generator, and a working Zustand store. It renders, accepts clicks,
and moves the player. That much was true before this plan; what was *not*
true was that the state architecture actually worked end-to-end.

**Phase A (architectural cleanup) is complete.** See the most recent
commit. Lint clean, typecheck clean, 116/116 tests passing, `vite build`
succeeds. The game now has:

- A single `HexGrid` implementation (in `src/game/hexGrid.ts`).
- A single source of truth for game state: `GameStateManager` owns the
  grid; `gameStore` mirrors entities into Zustand state so React sees
  changes. No more parallel `GameEngine` instance.
- A `Level` that contains its own characters and pizzas — a self-contained
  world description that `GameStateManager` consumes directly.
- A real NPC spawn so the pizza-delivery target actually exists.
- Walk-onto-pizza auto-pickup unified into `GameStateManager.moveCharacter`
  so the bitemporal store records every world change through one path.

## What's missing for the game to be a game

A player can click around the grid and walk on a pizza to make it
disappear. There is still no turn system, no NPC movement, no win/lose
state, no HUD, no animation, no pizza inventory, no multi-level
progression, and no time mechanic. Until those exist, "Timelike" is a
hex-grid renderer, not a game.

## Target

The user's chosen target is a **polished MVP first**: 3–5 great levels
with one time-travel mechanic, then decide what to expand. This plan is
written to reach that target.

---

## Phase B — Minimal playable loop

Goal: a player can win and lose a single level by picking up a pizza,
walking it to the NPC, and either delivering before the timer expires or
running out of time.

### B1. TurnManager and turn phases
- New `src/game/TurnManager.ts`.
- Phases: `player` → `npc` → `end-of-turn`.
- Holds turn counter, current phase, active character index.
- `endPlayerPhase()` transitions to NPC phase; after NPCs act it advances
  the bitemporal store turn and returns control to the player.
- Persists everything through `GameStateManager.advanceTurn()`.

### B2. SimpleAI for NPCs
- New `src/game/ai/SimpleAI.ts`.
- For Phase B, each NPC moves one hex toward the player if reachable,
  otherwise idles. Deterministic ordering by character id (matters for
  Phase C ghost replay).
- Uses existing `HexGrid.findPath` (A*) — no new pathfinding.

### B3. Movement constraint
- Player gets `movementPointsRemaining` per turn (default 1).
- `gameStore.moveCharacter` rejects moves to non-adjacent tiles when the
  active character has no points left; valid path = shortest-path of length
  ≤ remaining points. (No pizza effects yet — that's Phase C.)
- Hex click without a valid move shows a brief "Invalid move" message.

### B4. Inventory and delivery
- Player carries at most one pizza; `gameStore.playerInventory: Pizza | null`.
- Walk-onto-pizza places it in inventory (only if empty), otherwise nothing.
- New `deliverPizza()` succeeds when (a) player is adjacent to an NPC,
  (b) the carried pizza's `targetCharacterId` matches that NPC's id.
- Level-complete condition becomes: deliveries ≥ required, not "all pizzas
  vanished."

### B5. Minimal HUD and controls
- `src/components/GameHUD.tsx`: turn counter, time remaining, carried
  pizza (icon + type), movement points remaining, win/lose banner.
- `src/components/GameControls.tsx`: End Turn button (disabled outside
  player phase), Restart Level button.
- All purely subscribers of stores; no game logic in components.

### B6. Tests
- Unit tests for `TurnManager` (phase transitions, callback firing).
- Unit tests for `SimpleAI` (path choice in known board layouts).
- Integration test: scripted player picks up pizza → walks adjacent to
  NPC → calls deliver → game state reports `won`.
- Integration test: timer expires before delivery → game state reports
  `lost`.

**Phase B exit:** a fresh player can pick up a pizza, deliver it, and see
"You win." They can also let the clock run out and see "You lose." Both
states are recoverable via Restart.

---

## Phase C — Make it attractive and enjoyable

Iterative slices, each independently shippable. Stop and check in between
slices rather than running all of them.

### C1. Movement animation
Biggest visual upgrade per line. Characters interpolate between hex
positions over ~150ms. Replace teleport with a CSS transform transition
keyed off position changes.

### C2. Path preview
On hex hover, show the path the player would take to that hex (dashed
overlay), and the movement cost. Invalid destinations get a different
overlay color. Surfaces the movement-point constraint visually.

### C3. Pizza respawn
Design says spawn locations are fixed and pizzas respawn infinitely. Each
pizza spawn tile spawns a new pizza N turns after one is taken. Type
cycles or is random.

### C4. Multi-level progression
- `LevelRegistry` mapping level numbers to factories.
- `gameStore.advanceToNextLevel()`.
- Simple difficulty curve: level n has n NPCs and a tighter timer.
- "Level Complete → Next" screen between levels.

### C5. The first time-travel pizza: Sausage (reverse time)
Per user's "one time mechanic" target, picking Sausage as the showcase
makes sense — it's the project's actual differentiator and exercises the
already-built `BitemporalStore`. Picking it up:

- Stops normal turn flow.
- Re-applies past turn states for 5 turns in reverse.
- Player continues to act normally; the NPCs replay their recorded moves
  in reverse from the bitemporal store.
- After 5 turns, a new timeline branches and forward play resumes.

If this turns out to be too much work for an MVP, we substitute Pepperoni
(speed boost) — simpler, no temporal mechanics, just `movementPoints + 1`
for N turns.

### C6. Ghost rendering
During time reversal (and afterward, optionally), render past-timeline
character positions as translucent ghosts. The `BitemporalStore` already
exposes `getGhostStates(turnNumber)`; we just need a renderer pass.

### C7. Static level 1 with a small cutscene
The design specifies levels 1, 5, 10, 15, 20, 25, 30 are hand-designed
with cutscenes. We build the first one — a tutorial that introduces
movement and delivery — as a proof-of-concept of the static level system
and a simple dialogue box component.

### C8. Polish pass
Sound effects on pickup/deliver, victory animation, slight camera shake
on time reversal, valid-move highlight on character selection. Whatever
makes the game feel alive after C1–C7 land.

---

## Phase D — Decide whether to expand

After Phase C, we have a polished playable MVP with one time mechanic.
Open questions for that decision:

- Did the time mechanic land? Is it fun, or just confusing?
- Are the procedural levels generating interesting layouts, or do we need
  hand-tuned levels?
- Does the 30-level vision still make sense, or should we tighten the
  scope?

These are playtest questions, not architecture questions, so the answer
comes from playing the game, not from planning it.

---

## Architectural invariants to preserve

These were violated by the original codebase and re-establishing them was
the entire point of Phase A. Don't regress them:

1. **One grid per game.** The `HexGrid` instance lives inside
   `GameStateManager`. UI never constructs its own.
2. **Game logic stays out of React.** No imports from `src/components/`
   into `src/game/`. No `useState` mirroring game state in components.
3. **Every mutation goes through `GameStateManager`.** Anything that
   changes the world (move, pickup, deliver, NPC action, tile change,
   time-reverse) must end up recorded as a `StateChangeEvent` in the
   bitemporal store. Otherwise time travel will silently miss state.
4. **Tests before complex logic.** Phase B work especially — the turn
   loop is the kind of thing where untested code looks fine but has
   subtle ordering bugs. Write the test first.

## Testing standards going forward

- Unit tests for any game logic with branches.
- Integration tests for turn sequences and any multi-step gameplay flow.
- Keep lint and typecheck clean; CI gating both makes sense.
- 80%+ coverage on `src/game/`.

## Out of scope for the MVP

These are explicitly deferred (not removed from the long-term plan, just
not part of Phase B/C):

- All time mechanics except one (per user's "one time mechanic" target).
- Save/load.
- Levels 2–30 of static content.
- Achievement/persistence between games.
- Mobile support.
- Multiplayer.
