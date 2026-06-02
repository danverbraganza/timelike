import type { Character, DuckAIState } from '../../types/game';
import type { HexGrid } from '../hexGrid';
import { hexEquals } from '../../utils/hex';
import type { NPCStepResult } from './index';

/**
 * Duck AI: patrol between two pre-determined waypoints. Each turn the duck
 * advances one hex along the A* path toward its current target waypoint.
 * On arrival the target flips to the other waypoint.
 *
 * Ducks ignore the player entirely. If the player (or another character)
 * blocks the direct path, A* routes around because findPath treats other
 * characters as blockers. If no detour exists, the duck waits one turn.
 *
 * Spawn invariant: the two waypoints are path-connected for the duck
 * (verified by the level generator). Implementation note: ducks can swim,
 * so water tiles are valid steps; their abilities.canSwim flag opts them
 * into water in `HexGrid.isTileWalkable`.
 */
export function duckStep(
  npc: Character,
  ai: DuckAIState,
  grid: HexGrid
): NPCStepResult {
  // If we're standing on the current target waypoint, flip to the other one
  // *before* picking a path so we don't waste a turn standing in place.
  let targetIndex = ai.targetWaypointIndex;
  let target = ai.waypoints[targetIndex];
  if (hexEquals(npc.position, target)) {
    targetIndex = targetIndex === 0 ? 1 : 0;
    target = ai.waypoints[targetIndex];
  }

  const newAIState: DuckAIState = {
    kind: 'duck',
    waypoints: ai.waypoints,
    targetWaypointIndex: targetIndex,
  };

  // Degenerate case: both waypoints are the same position. Don't move.
  if (hexEquals(npc.position, target)) {
    return { nextPosition: npc.position, newAIState };
  }

  const path = grid.findPath(npc.position, target, npc);
  if (!path || path.length < 2) {
    return { nextPosition: npc.position, newAIState };
  }

  const next = path[1];
  // Another character (e.g. the player) is sitting on the hex we'd step into.
  // Wait this turn rather than collide.
  if (grid.getCharacterAt(next)) {
    return { nextPosition: npc.position, newAIState };
  }

  return { nextPosition: next, newAIState };
}
