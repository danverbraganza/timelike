import type { Character, HexCoordinate, NPCAIState } from '../../types/game';
import type { HexGrid } from '../hexGrid';
import { duckStep } from './DuckAI';

/**
 * Result of an NPC taking one step. `newAIState` is set when the AI's
 * runtime state changed during the step (e.g. a duck reaching a waypoint
 * and flipping its target) so the caller can persist it back onto the
 * Character entity.
 */
export interface NPCStepResult {
  nextPosition: HexCoordinate;
  newAIState?: NPCAIState;
}

/**
 * Decide an NPC's next position and AI state for the current turn. Routes
 * to the per-kind step function based on `npc.npcAI.kind`. NPCs without an
 * AI state (or of an unknown kind) stay put.
 *
 * See NPC_TYPES.md for the design spec of each kind.
 */
export function npcStep(npc: Character, grid: HexGrid): NPCStepResult {
  if (!npc.npcAI) {
    return { nextPosition: npc.position };
  }
  switch (npc.npcAI.kind) {
    case 'duck':
      return duckStep(npc, npc.npcAI, grid);
    default: {
      const _exhaustive: never = npc.npcAI.kind;
      return { nextPosition: npc.position, newAIState: _exhaustive };
    }
  }
}

export { duckStep } from './DuckAI';
