import { duckStep } from '../../../game/ai/DuckAI';
import { HexGrid } from '../../../game/hexGrid';
import type { Character, DuckAIState, HexCoordinate } from '../../../types/game';
import { TileType } from '../../../types/game';

function makeGrid(): HexGrid {
  return new HexGrid({ width: 7, height: 7, defaultTileType: TileType.GRASS });
}

function makeDuck(at: HexCoordinate, ai: DuckAIState): Character {
  return {
    id: 'duck-1',
    name: 'Duck',
    position: at,
    movementSpeed: 1,
    type: 'npc',
    kind: 'duck',
    abilities: { canSwim: true },
    npcAI: ai,
  };
}

describe('DuckAI.duckStep', () => {
  it('steps one hex toward the current target waypoint', () => {
    const grid = makeGrid();
    const ai: DuckAIState = {
      kind: 'duck',
      waypoints: [
        { q: 0, r: 0, s: 0 },
        { q: 5, r: 0, s: -5 },
      ],
      targetWaypointIndex: 1,
    };
    const duck = makeDuck({ q: 0, r: 0, s: 0 }, ai);
    grid.addCharacter(duck);

    const result = duckStep(duck, ai, grid);
    expect(result.nextPosition).toEqual({ q: 1, r: 0, s: -1 });
    expect(result.newAIState?.targetWaypointIndex).toBe(1);
  });

  it('flips target waypoint on arrival and starts heading back', () => {
    const grid = makeGrid();
    const ai: DuckAIState = {
      kind: 'duck',
      waypoints: [
        { q: 0, r: 0, s: 0 },
        { q: 2, r: 0, s: -2 },
      ],
      targetWaypointIndex: 1,
    };
    // Place duck directly on waypoint B.
    const duck = makeDuck({ q: 2, r: 0, s: -2 }, ai);
    grid.addCharacter(duck);

    const result = duckStep(duck, ai, grid);
    // Index flipped to 0.
    expect(result.newAIState?.targetWaypointIndex).toBe(0);
    // And the next step is toward waypoint A.
    expect(result.nextPosition).toEqual({ q: 1, r: 0, s: -1 });
  });

  it('can step onto water tiles (ducks swim)', () => {
    const grid = makeGrid();
    grid.setTile({ q: 1, r: 0, s: -1 }, TileType.WATER);

    const ai: DuckAIState = {
      kind: 'duck',
      waypoints: [
        { q: 0, r: 0, s: 0 },
        { q: 3, r: 0, s: -3 },
      ],
      targetWaypointIndex: 1,
    };
    const duck = makeDuck({ q: 0, r: 0, s: 0 }, ai);
    grid.addCharacter(duck);

    const result = duckStep(duck, ai, grid);
    // The direct path goes through (1,0) which is water — fine for a duck.
    expect(result.nextPosition).toEqual({ q: 1, r: 0, s: -1 });
  });

  it('stays put when another character blocks the only step toward the target', () => {
    const grid = makeGrid();
    // Wall off the duck so its only viable neighbor toward (2,0) is (1,0),
    // then drop a blocker character there.
    grid.setTile({ q: 1, r: -1, s: 0 }, TileType.BLOCKED);
    grid.setTile({ q: 0, r: -1, s: 1 }, TileType.BLOCKED);
    grid.setTile({ q: -1, r: 0, s: 1 }, TileType.BLOCKED);
    grid.setTile({ q: -1, r: 1, s: 0 }, TileType.BLOCKED);
    grid.setTile({ q: 0, r: 1, s: -1 }, TileType.BLOCKED);

    const ai: DuckAIState = {
      kind: 'duck',
      waypoints: [
        { q: 0, r: 0, s: 0 },
        { q: 2, r: 0, s: -2 },
      ],
      targetWaypointIndex: 1,
    };
    const duck = makeDuck({ q: 0, r: 0, s: 0 }, ai);
    grid.addCharacter(duck);
    grid.addCharacter({
      id: 'blocker',
      name: 'Player',
      position: { q: 1, r: 0, s: -1 },
      movementSpeed: 1,
      type: 'player',
    });

    const result = duckStep(duck, ai, grid);
    expect(result.nextPosition).toEqual(duck.position);
  });

  it('stays put when both waypoints are the same hex (degenerate case)', () => {
    const grid = makeGrid();
    const ai: DuckAIState = {
      kind: 'duck',
      waypoints: [
        { q: 0, r: 0, s: 0 },
        { q: 0, r: 0, s: 0 },
      ],
      targetWaypointIndex: 1,
    };
    const duck = makeDuck({ q: 0, r: 0, s: 0 }, ai);
    grid.addCharacter(duck);

    const result = duckStep(duck, ai, grid);
    expect(result.nextPosition).toEqual(duck.position);
  });

  it('ignores the player position entirely (no pursuit)', () => {
    const grid = makeGrid();
    const ai: DuckAIState = {
      kind: 'duck',
      waypoints: [
        { q: 0, r: 0, s: 0 },
        { q: 5, r: 0, s: -5 },
      ],
      targetWaypointIndex: 1,
    };
    const duck = makeDuck({ q: 0, r: 0, s: 0 }, ai);
    grid.addCharacter(duck);
    // Put the player in the OPPOSITE direction from the target waypoint.
    grid.addCharacter({
      id: 'player',
      name: 'Player',
      position: { q: 0, r: 3, s: -3 },
      movementSpeed: 1,
      type: 'player',
    });

    const result = duckStep(duck, ai, grid);
    // Duck still heads toward the waypoint at (5,0), not toward the player.
    expect(result.nextPosition).toEqual({ q: 1, r: 0, s: -1 });
  });
});
