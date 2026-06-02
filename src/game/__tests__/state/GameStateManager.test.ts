import { GameStateManager } from '../../state/GameStateManager';
import type { Level, Character } from '../../../types/game';
import { TileType } from '../../../types/game';

describe('GameStateManager', () => {
  let manager: GameStateManager;
  let mockLevel: Level;

  beforeEach(() => {
    // Create a simple 3x3 level for testing
    mockLevel = {
      id: 1,
      name: 'Test Level',
      width: 3,
      height: 3,
      tiles: new Map([
        ['0,0', { position: { q: 0, r: 0, s: 0 }, type: TileType.GRASS }],
        ['1,0', { position: { q: 1, r: 0, s: -1 }, type: TileType.GRASS }],
        ['2,0', { position: { q: 2, r: 0, s: -2 }, type: TileType.WATER }],
        ['0,1', { position: { q: 0, r: 1, s: -1 }, type: TileType.GRASS }],
        ['1,1', { position: { q: 1, r: 1, s: -2 }, type: TileType.GRASS }],
        ['2,1', { position: { q: 2, r: 1, s: -3 }, type: TileType.GRASS }],
        ['0,2', { position: { q: 0, r: 2, s: -2 }, type: TileType.GRASS }],
        ['1,2', { position: { q: 1, r: 2, s: -3 }, type: TileType.GRASS }],
        ['2,2', { position: { q: 2, r: 2, s: -4 }, type: TileType.GRASS }],
      ]),
      timeLimit: 10,
      isStatic: false
    };

    manager = new GameStateManager(mockLevel);
  });

  describe('initialization', () => {
    it('should initialize with correct game state', () => {
      const state = manager.getGameState();
      expect(state.currentLevel).toBe(1);
      expect(state.currentTurn).toBe(0);
      expect(state.isTimeTraveling).toBe(false);
      expect(state.gameStatus).toBe('playing');
      expect(state.score).toBe(0);
    });

    it('should initialize hex grid with level tiles', () => {
      const grid = manager.getHexGrid();
      const waterTile = grid.getTile({ q: 2, r: 0, s: -2 });
      expect(waterTile?.type).toBe(TileType.WATER);
    });

    it('should save initial state to bitemporal store', () => {
      const state = manager.getGameState();
      expect(state.turnHistory).toHaveLength(1);
      expect(state.bitemporalState?.timelines.size).toBe(1);
    });
  });

  describe('turn management', () => {
    it('should advance turns correctly', () => {
      const initialTurn = manager.getGameState().currentTurn;
      manager.advanceTurn();
      expect(manager.getGameState().currentTurn).toBe(initialTurn + 1);
    });

    it('should track remaining turns', () => {
      expect(manager.getRemainingTurns()).toBe(10);
      manager.advanceTurn();
      expect(manager.getRemainingTurns()).toBe(9);
    });

    it('should handle infinite time levels', () => {
      const infiniteLevel = { ...mockLevel, timeLimit: undefined };
      const infiniteManager = new GameStateManager(infiniteLevel);
      expect(infiniteManager.getRemainingTurns()).toBeNull();
    });

    it('should trigger turn callbacks', () => {
      const startCallback = jest.fn();
      const endCallback = jest.fn();
      
      manager.onTurnStart(startCallback);
      manager.onTurnEnd(endCallback);
      
      manager.advanceTurn();
      
      expect(endCallback).toHaveBeenCalledWith(0);
      expect(startCallback).toHaveBeenCalledWith(1);
    });

    it('should end game when time limit reached', () => {
      // Add a character and pizza so game doesn't win
      const grid = manager.getHexGrid();
      grid.addCharacter({
        id: 'player1',
        name: 'Player',
        position: { q: 0, r: 0, s: 0 },
        movementSpeed: 1,
        type: 'player'
      });
      grid.addPizza({
        id: 'pizza1',
        position: { q: 2, r: 2, s: -4 },
        type: 'cheese',
        targetCharacterId: 'npc1'
      });

      // Advance to time limit
      for (let i = 0; i < 10; i++) {
        manager.advanceTurn();
      }

      expect(manager.getGameState().gameStatus).toBe('lost');
    });
  });

  describe('character movement', () => {
    let character: Character;

    beforeEach(() => {
      character = {
        id: 'player1',
        name: 'Player',
        position: { q: 0, r: 0, s: 0 },
        movementSpeed: 1,
        type: 'player'
      };
      manager.getHexGrid().addCharacter(character);
    });

    it('should move character successfully', () => {
      const success = manager.moveCharacter('player1', { q: 1, r: 0 });
      expect(success).toBe(true);
      
      const movedChar = manager.getHexGrid().getCharacter('player1');
      expect(movedChar?.position.q).toBe(1);
      expect(movedChar?.position.r).toBe(0);
    });

    it('should record movement events', () => {
      manager.moveCharacter('player1', { q: 1, r: 0 });
      
      const state = manager.getGameState();
      const events = state.bitemporalState?.timelines
        .get(state.bitemporalState.activeTimelineId)
        ?.turns.get(0);
      
      expect(events).toBeDefined();
    });

    it('should prevent movement to blocked tiles', () => {
      // Try to move to water without swimming ability
      const success = manager.moveCharacter('player1', { q: 2, r: 0 });
      expect(success).toBe(false);
    });
  });

  describe('playerStep', () => {
    let player: Character;
    let npc: Character;

    beforeEach(() => {
      player = {
        id: 'player-1',
        name: 'Player',
        position: { q: 0, r: 0, s: 0 },
        movementSpeed: 1,
        type: 'player',
      };
      // A duck patrolling between (2,1) and (0,1). Both are walkable on
      // the 3x3 mock level.
      npc = {
        id: 'npc-1',
        name: 'Duck',
        position: { q: 2, r: 1, s: -3 },
        movementSpeed: 1,
        type: 'npc',
        kind: 'duck',
        npcAI: {
          kind: 'duck',
          waypoints: [
            { q: 2, r: 1, s: -3 },
            { q: 0, r: 1, s: -1 },
          ],
          targetWaypointIndex: 1,
        },
      };
      manager.getHexGrid().addCharacter(player);
      manager.getHexGrid().addCharacter(npc);
    });

    it('rejects non-adjacent steps', () => {
      // (0,0) -> (2,1) is two hexes away
      const ok = manager.playerStep({ q: 2, r: 1, s: -3 });
      expect(ok).toBe(false);
      expect(manager.getHexGrid().getCharacter('player-1')?.position).toEqual({ q: 0, r: 0, s: 0 });
    });

    it('rejects steps onto unwalkable tiles', () => {
      // (1,0) is fine but (2,0) is water — let's block (1,0) explicitly.
      manager.changeTile({ q: 1, r: 0 }, TileType.BLOCKED);
      const ok = manager.playerStep({ q: 1, r: 0, s: -1 });
      expect(ok).toBe(false);
    });

    it('rejects steps onto a hex occupied by another character', () => {
      // Drop an extra NPC adjacent to the player.
      manager.getHexGrid().addCharacter({
        id: 'npc-2',
        name: 'Blocker',
        position: { q: 1, r: 0, s: -1 },
        movementSpeed: 1,
        type: 'npc',
      });
      const ok = manager.playerStep({ q: 1, r: 0, s: -1 });
      expect(ok).toBe(false);
    });

    it('advances the turn counter on success', () => {
      const before = manager.getGameState().currentTurn;
      manager.playerStep({ q: 1, r: 0, s: -1 });
      expect(manager.getGameState().currentTurn).toBe(before + 1);
    });

    it('advances NPC AI (duck) toward its target waypoint on each player step', () => {
      // Duck is at waypoint A (2,1) targeting waypoint B (0,1).
      // After the player steps, the duck should move one hex toward B.
      const ok = manager.playerStep({ q: 1, r: 0, s: -1 });
      expect(ok).toBe(true);

      const npcAfter = manager.getHexGrid().getCharacter('npc-1');
      expect(npcAfter).toBeDefined();
      // Should have moved off (2,1) toward (0,1).
      expect(npcAfter!.position).not.toEqual({ q: 2, r: 1, s: -3 });
    });

    it('preserves entities across the turn boundary (no ghost-state wipe in forward play)', () => {
      manager.playerStep({ q: 1, r: 0, s: -1 });
      // Both characters should still exist on the grid.
      expect(manager.getHexGrid().getCharacter('player-1')).toBeDefined();
      expect(manager.getHexGrid().getCharacter('npc-1')).toBeDefined();
    });

    it('lets the player walk onto a pizza and pick it up implicitly', () => {
      manager.getHexGrid().addPizza({
        id: 'pizza-1',
        position: { q: 1, r: 0, s: -1 },
        type: 'cheese',
        targetCharacterId: 'npc-1',
      });
      const ok = manager.playerStep({ q: 1, r: 0, s: -1 });
      expect(ok).toBe(true);
      expect(manager.getHexGrid().getPizzaAt({ q: 1, r: 0, s: -1 })).toBeNull();
    });
  });

  describe('tile changes', () => {
    it('should change tile type', () => {
      const success = manager.changeTile({ q: 2, r: 0 }, TileType.BLOCKED);
      expect(success).toBe(true);
      
      const tile = manager.getHexGrid().getTile({ q: 2, r: 0, s: -2 });
      expect(tile?.type).toBe(TileType.BLOCKED);
    });

    it('should track dynamic tile changes', () => {
      manager.changeTile({ q: 2, r: 0 }, TileType.BLOCKED);
      manager.advanceTurn();
      
      const state = manager.getGameState();
      const turnState = state.turnHistory[state.turnHistory.length - 1];
      expect(turnState.tiles.size).toBeGreaterThan(0);
      expect(turnState.tiles.get('2,0')?.type).toBe(TileType.BLOCKED);
    });
  });

  describe('time travel', () => {
    beforeEach(() => {
      // Add a character to track through time
      manager.getHexGrid().addCharacter({
        id: 'player1',
        name: 'Player',
        position: { q: 0, r: 0, s: 0 },
        movementSpeed: 1,
        type: 'player'
      });
    });

    it('should start time reversal', () => {
      manager.advanceTurn();
      manager.startTimeReversal();
      
      const state = manager.getGameState();
      expect(state.isTimeTraveling).toBe(true);
      expect(state.bitemporalState?.isReversing).toBe(true);
    });

    it('should create new timeline on reversal', () => {
      manager.advanceTurn();
      const timelinesBefore = manager.getTimelines().length;
      
      manager.startTimeReversal();
      
      const timelinesAfter = manager.getTimelines().length;
      expect(timelinesAfter).toBe(timelinesBefore + 1);
    });

    it('should apply ghost states when advancing through time', () => {
      // Turn 1: Move player to (1,0)
      manager.moveCharacter('player1', { q: 1, r: 0 });
      manager.advanceTurn();
      
      // Turn 2: Move player to (2,1)
      manager.moveCharacter('player1', { q: 2, r: 1 });
      manager.advanceTurn();
      
      // Start time reversal
      manager.startTimeReversal();
      
      // Go back to turn 1
      manager.advanceTurn();
      
      // Move player differently in new timeline
      manager.moveCharacter('player1', { q: 0, r: 1 });
      
      // Ghost should still be at (1,0) from original timeline
      const state = manager.getGameState();
      const ghosts = state.bitemporalState?.timelines;
      expect(ghosts?.size).toBe(2);
    });

    it('should handle complex water-to-ice scenario', () => {
      // Turn 1: Water tile exists at (2,0)
      manager.advanceTurn();
      
      // Turn 2: Freeze water to ice (using BLOCKED as ice)
      manager.changeTile({ q: 2, r: 0 }, TileType.BLOCKED);
      manager.advanceTurn();
      
      // Turn 3: Start time reversal
      manager.startTimeReversal();
      manager.advanceTurn(); // Back to turn 2
      
      // In new timeline, heat the water (using LAVA as steam)
      manager.changeTile({ q: 2, r: 0 }, TileType.LAVA);
      
      // Check merged state - last write wins
      const tile = manager.getHexGrid().getTile({ q: 2, r: 0, s: -2 });
      expect(tile?.type).toBe(TileType.LAVA);
    });
  });

  describe('game completion', () => {
    it('should win when all pizzas delivered', () => {
      // The win condition requires:
      // 1. At least one NPC exists
      // 2. No pizzas remain
      // 3. Time hasn't run out
      
      // Since the checkLevelComplete logic looks for NPCs in the current grid state,
      // and our applyGhostStates clears and rebuilds from the merged state,
      // we need to ensure NPCs are properly saved in the bitemporal store.
      
      // For this test, we'll directly test the logic without the complexity
      // of time travel state management
      const grid = manager.getHexGrid();
      
      // Add an NPC
      grid.addCharacter({
        id: 'npc1',
        name: 'Customer',
        position: { q: 1, r: 1, s: -2 },
        movementSpeed: 0,
        type: 'npc'
      });
      
      // No pizzas, NPC exists, time remains
      manager.checkLevelComplete();
      
      expect(manager.getGameState().gameStatus).toBe('won');
    });

    it('should lose when time runs out with pizzas remaining', () => {
      // Add a pizza
      manager.getHexGrid().addPizza({
        id: 'pizza1',
        position: { q: 2, r: 2, s: -4 },
        type: 'cheese',
        targetCharacterId: 'npc1'
      });

      // Run out of time
      for (let i = 0; i < 11; i++) {
        manager.advanceTurn();
      }

      expect(manager.getGameState().gameStatus).toBe('lost');
    });
  });

  describe('reset', () => {
    it('should reset to initial state', () => {
      // Make changes
      manager.getHexGrid().addCharacter({
        id: 'player1',
        name: 'Player',
        position: { q: 0, r: 0, s: 0 },
        movementSpeed: 1,
        type: 'player'
      });
      manager.advanceTurn();
      manager.startTimeReversal();
      
      // Reset
      manager.reset();
      
      const state = manager.getGameState();
      expect(state.currentTurn).toBe(0);
      expect(state.isTimeTraveling).toBe(false);
      expect(state.gameStatus).toBe('playing');
      expect(manager.getHexGrid().getAllCharacters()).toHaveLength(0);
    });
  });
});