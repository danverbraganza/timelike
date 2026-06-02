# NPC Types

NPCs in Timelike are categorized by **kind**, an animal species that
determines movement strategy, abilities, and visual presentation. Each
kind has its own AI module; all live in `src/game/ai/`.

NPCs **do not chase the player** by default. The player must come to
them — pizza delivery is the player's job, and NPCs go about their own
business. A kind that does pursue the player would be the exception, not
the rule, and would call that out explicitly in its spec entry below.

## Common contract

Every NPC kind implements a `step(npc, grid)` function that returns:

```
{
  nextPosition: HexCoordinate,  // where the NPC should be after this turn
  newAIState?: NPCAIState,      // updated brain state, if changed
}
```

The dispatcher (`src/game/ai/index.ts`) routes to the correct kind based
on `npc.npcAI.kind`. Each `step` is deterministic: identical inputs
produce identical outputs, which matters for bitemporal replay.

NPC AI state lives on the `Character.npcAI` field so it travels with the
entity through bitemporal snapshots. Deep-cloning AI state in
`BitemporalStore.cloneCharacter` keeps timelines from leaking state
across each other.

## Kinds

### Duck — implemented

Ducks patrol between **two pre-determined waypoints** set at spawn time.
Each turn a duck takes one step along the shortest path toward its
current target waypoint. On arrival at a waypoint, the duck swaps its
target to the other waypoint.

- **Abilities:** can swim (water tiles are walkable).
- **Spawn invariant:** the two waypoints must be path-connected for a
  duck (i.e., a duck-walkable A* path from waypoint A to waypoint B
  exists at spawn). Level generation retries on bad seeds; if no
  connected pair can be found, falls back to two adjacent hexes so the
  duck still has something to do.
- **Player interaction:** none. If the player blocks the duck's path,
  the duck routes around (A* treats other characters as blockers
  except the goal). If no detour exists, the duck waits one turn.
- **Why it matters:** ducks are the simplest, most predictable kind.
  Their patrol creates timing puzzles: the player learns the route,
  predicts where the duck will be in N turns, and routes pizza
  delivery accordingly.

### Corgi — not implemented yet

Placeholder. Likely behavior: short-range loyal patroller, perhaps
tethered to a spawn point with a wander radius. Friendly to the player.

### Mouse — not implemented yet

Placeholder. Likely behavior: skittish, flees from the player within a
radius, otherwise random walk. Small and fast (moves multiple hexes
per turn?).

### Elephant — not implemented yet

Placeholder. Likely behavior: slow, deliberate, possibly blocks
movement (large, occupies multiple hexes?), patrols a long fixed
circuit.

## Adding a new kind

1. Add the kind to the `NPCKind` literal union in `src/types/game.ts`.
2. Add a per-kind AI state shape (`XAIState`) to the `NPCAIState`
   discriminated union, also in `src/types/game.ts`.
3. Create `src/game/ai/XAI.ts` exporting `xStep(npc, grid)` returning
   `{ nextPosition, newAIState }`.
4. Add a case to the dispatcher in `src/game/ai/index.ts`.
5. Spec the kind here in `NPC_TYPES.md` (movement, abilities, player
   interaction, why it matters).
6. Write tests in `src/__tests__/game/ai/XAI.test.ts` covering the
   defining behavior.
7. Update the level generator if the kind needs spawn-time setup
   (waypoints, patrol circuits, etc.).
