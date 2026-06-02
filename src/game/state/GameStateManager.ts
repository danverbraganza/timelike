import { BitemporalStore } from './BitemporalStore';
import { HexGrid } from '../hexGrid';
import { npcStep } from '../ai';
import { hexDistance, hexEquals } from '../../utils/hex';
import type {
  GameState,
  HexCoordinate,
  Level,
  TurnState,
  Tile,
  TileType,
  StateChangeEvent
} from '../../types/game';

/**
 * GameStateManager orchestrates the game state, managing levels,
 * turns, and the bitemporal store for time travel mechanics.
 */
export class GameStateManager {
  private bitemporalStore: BitemporalStore;
  private currentLevel: Level;
  private hexGrid: HexGrid;
  private gameState: GameState;
  private turnStartCallbacks: Array<(turn: number) => void> = [];
  private turnEndCallbacks: Array<(turn: number) => void> = [];

  constructor(level: Level) {
    this.bitemporalStore = new BitemporalStore();
    this.currentLevel = level;
    this.hexGrid = new HexGrid({
      width: level.width,
      height: level.height
    });

    // Initialize hex grid with level tiles
    this.initializeGrid();

    // Initialize game state
    this.gameState = {
      currentLevel: level.id,
      currentTurn: 0,
      isTimeTraveling: false,
      activeTurnIndex: 0,
      turnHistory: [],
      bitemporalState: this.bitemporalStore.getState(),
      score: 0,
      gameStatus: 'playing'
    };

    // Save initial state
    this.saveCurrentState();
  }

  /**
   * Initialize the hex grid with level data
   */
  private initializeGrid(): void {
    // Set up tiles from level
    for (const [key, tile] of this.currentLevel.tiles) {
      const [q, r] = key.split(',').map(Number);
      this.hexGrid.setTile({ q, r, s: -q - r }, tile.type);
    }

    // Place initial characters from the level definition
    if (this.currentLevel.characters) {
      for (const character of this.currentLevel.characters) {
        this.hexGrid.addCharacter({ ...character, position: { ...character.position } });
      }
    }

    // Place initial pizzas from the level definition
    if (this.currentLevel.pizzas) {
      for (const pizza of this.currentLevel.pizzas) {
        this.hexGrid.addPizza({ ...pizza, position: { ...pizza.position } });
      }
    }
  }

  /**
   * Get current game state
   */
  getGameState(): GameState {
    return {
      ...this.gameState,
      bitemporalState: this.bitemporalStore.getState()
    };
  }

  /**
   * Save current grid state to bitemporal store
   */
  saveCurrentState(): void {
    const turnState: TurnState = {
      turnNumber: this.bitemporalStore.getCurrentTurn(),
      timestamp: Date.now(),
      characters: new Map(this.hexGrid.getAllCharacters().map(char => [char.id, char])),
      pizzas: new Map(this.hexGrid.getAllPizzas().map(pizza => [pizza.id, pizza])),
      tiles: this.getDynamicTiles(),
      timelineId: this.bitemporalStore.getActiveTimelineId()
    };

    this.bitemporalStore.saveTurnState(turnState);
    this.gameState.turnHistory.push(turnState);
  }

  /**
   * Get only dynamic tiles (ones that have changed from default)
   */
  private getDynamicTiles(): Map<string, Tile> {
    const dynamicTiles = new Map<string, Tile>();
    
    // Compare current tiles with level defaults
    for (const tile of this.hexGrid.getAllTiles()) {
      const key = `${tile.position.q},${tile.position.r}`;
      const defaultTile = this.currentLevel.tiles.get(key);
      
      // If tile type has changed, it's dynamic
      if (!defaultTile || defaultTile.type !== tile.type) {
        dynamicTiles.set(key, tile);
      }
    }

    return dynamicTiles;
  }

  /**
   * Advance to next turn. In forward play the live grid is carried into the
   * new turn (entities just keep being where they ended up) and snapshotted.
   * Only during active time-reversal do we replace the grid with the merged
   * historical state for that turn.
   */
  advanceTurn(): void {
    this.turnEndCallbacks.forEach(cb => cb(this.gameState.currentTurn));

    this.bitemporalStore.advanceTurn();

    this.gameState.currentTurn = this.bitemporalStore.getCurrentTurn();
    this.gameState.activeTurnIndex = this.gameState.currentTurn;

    if (this.bitemporalStore.isReversingTime()) {
      this.applyGhostStates();
    }

    this.saveCurrentState();

    this.turnStartCallbacks.forEach(cb => cb(this.gameState.currentTurn));

    this.checkLevelComplete();
  }

  /**
   * Apply ghost states to the grid
   */
  private applyGhostStates(): void {
    const currentTurn = this.bitemporalStore.getCurrentTurn();
    const mergedState = this.bitemporalStore.getMergedState(currentTurn);
    
    // Clear current entities
    this.hexGrid.clearEntities();

    // Apply merged characters
    for (const character of mergedState.characters.values()) {
      this.hexGrid.addCharacter(character);
    }

    // Apply merged pizzas
    for (const pizza of mergedState.pizzas.values()) {
      this.hexGrid.addPizza(pizza);
    }

    // Apply merged tiles (last-write-wins for conflicts)
    for (const [, tile] of mergedState.tiles) {
      this.hexGrid.setTile(tile.position, tile.type);
    }
  }

  /**
   * Start time reversal
   */
  startTimeReversal(): void {
    if (this.gameState.currentTurn === 0) {
      throw new Error('Cannot reverse time at turn 0');
    }

    const newTimelineId = this.bitemporalStore.startTimeReversal();
    this.gameState.isTimeTraveling = true;

    const event: StateChangeEvent = {
      type: 'time_reverse',
      turnNumber: this.gameState.currentTurn,
      timelineId: newTimelineId,
      timestamp: Date.now(),
      data: { fromTurn: this.gameState.currentTurn }
    };
    this.bitemporalStore.recordEvent(event);
  }

  /**
   * Stop time reversal
   */
  stopTimeReversal(): void {
    this.bitemporalStore.stopTimeReversal();
    this.gameState.isTimeTraveling = false;
  }

  /**
   * Move a character. If the moved character is the player and lands on a
   * pizza, the pizza is removed from the grid (Phase A walk-over pickup; will
   * become real inventory in Phase B).
   */
  moveCharacter(characterId: string, newPosition: { q: number; r: number }): boolean {
    const hex = { ...newPosition, s: -newPosition.q - newPosition.r };
    const success = this.hexGrid.moveCharacter(characterId, hex);

    if (!success) return false;

    this.bitemporalStore.recordEvent({
      type: 'move',
      turnNumber: this.gameState.currentTurn,
      timelineId: this.bitemporalStore.getActiveTimelineId(),
      entityId: characterId,
      timestamp: Date.now(),
      data: { newPosition }
    });

    const character = this.hexGrid.getCharacter(characterId);
    if (character?.type === 'player') {
      const pizza = this.hexGrid.getPizzaAt(hex);
      if (pizza) {
        this.hexGrid.removePizza(pizza.id);
        this.bitemporalStore.recordEvent({
          type: 'pickup',
          turnNumber: this.gameState.currentTurn,
          timelineId: this.bitemporalStore.getActiveTimelineId(),
          entityId: pizza.id,
          timestamp: Date.now(),
          data: { position: newPosition }
        });
      }
    }

    return true;
  }

  /**
   * Perform one full turn from the player's perspective: the player steps to
   * an adjacent hex, then every NPC takes one step toward the player, then
   * the turn counter advances. The step is rejected (returns false) when the
   * target is not adjacent, not walkable, or already occupied. Pizza pickup
   * still happens implicitly via moveCharacter.
   *
   * NPCs are processed in deterministic id order so bitemporal replay can
   * reproduce the same sequence.
   */
  playerStep(to: HexCoordinate): boolean {
    const player = this.hexGrid.getAllCharacters().find(c => c.type === 'player');
    if (!player) return false;

    if (hexDistance(player.position, to) !== 1) return false;
    if (!this.hexGrid.isTileWalkable(to, player)) return false;
    if (this.hexGrid.getCharacterAt(to)) return false;

    const moved = this.moveCharacter(player.id, to);
    if (!moved) return false;

    const playerAfter = this.hexGrid.getCharacter(player.id);
    if (playerAfter) {
      const npcs = this.hexGrid.getAllCharacters()
        .filter(c => c.type === 'npc')
        .sort((a, b) => a.id.localeCompare(b.id));

      for (const npc of npcs) {
        const { nextPosition, newAIState } = npcStep(npc, this.hexGrid);
        if (!hexEquals(nextPosition, npc.position)) {
          this.moveCharacter(npc.id, nextPosition);
        }
        // Persist any AI-state change (e.g. duck flipping its target
        // waypoint) back onto the live entity. moveCharacter retains the
        // same object reference, so mutating it here is safe.
        if (newAIState) {
          const live = this.hexGrid.getCharacter(npc.id);
          if (live) live.npcAI = newAIState;
        }
      }
    }

    this.advanceTurn();
    return true;
  }

  /**
   * Change a tile's type at a position (e.g., water to ice).
   */
  changeTile(position: { q: number; r: number }, newType: TileType): boolean {
    const hex = { ...position, s: -position.q - position.r };
    const success = this.hexGrid.setTile(hex, newType);

    if (success) {
      const event: StateChangeEvent = {
        type: 'tile_change',
        turnNumber: this.gameState.currentTurn,
        timelineId: this.bitemporalStore.getActiveTimelineId(),
        timestamp: Date.now(),
        data: { position, newType }
      };
      this.bitemporalStore.recordEvent(event);
    }

    return success;
  }

  /**
   * Check if level is complete
   */
  checkLevelComplete(): void {
    // Get all NPCs (customers)
    const npcs = this.hexGrid.getAllCharacters().filter(char => char.type === 'npc');
    
    // If there are no NPCs, we can't check for pizza delivery
    if (npcs.length === 0) {
      // Only check time limit
      const hasTimeRemaining = this.currentLevel.timeLimit === undefined || 
                             this.gameState.currentTurn < this.currentLevel.timeLimit;
      if (!hasTimeRemaining) {
        this.gameState.gameStatus = 'lost';
      }
      return;
    }

    // Check if all NPCs have received their pizzas
    const allPizzasDelivered = this.hexGrid.getAllPizzas().length === 0;
    const hasTimeRemaining = this.currentLevel.timeLimit === undefined || 
                           this.gameState.currentTurn < this.currentLevel.timeLimit;

    if (allPizzasDelivered && npcs.length > 0) {
      this.gameState.gameStatus = 'won';
    } else if (!hasTimeRemaining) {
      this.gameState.gameStatus = 'lost';
    }
  }

  /**
   * Get remaining turns
   */
  getRemainingTurns(): number | null {
    if (this.currentLevel.timeLimit === undefined) {
      return null; // Infinite time
    }
    return Math.max(0, this.currentLevel.timeLimit - this.gameState.currentTurn);
  }

  /**
   * Register callback for turn start
   */
  onTurnStart(callback: (turn: number) => void): void {
    this.turnStartCallbacks.push(callback);
  }

  /**
   * Register callback for turn end
   */
  onTurnEnd(callback: (turn: number) => void): void {
    this.turnEndCallbacks.push(callback);
  }

  /**
   * Get the hex grid
   */
  getHexGrid(): HexGrid {
    return this.hexGrid;
  }

  /**
   * Get all timelines
   */
  getTimelines(): Array<{ id: string; isActive: boolean; branchPoint?: number }> {
    return this.bitemporalStore.getAllTimelines().map(timeline => ({
      id: timeline.id,
      isActive: timeline.id === this.bitemporalStore.getActiveTimelineId(),
      branchPoint: timeline.branchPoint
    }));
  }

  /**
   * Reset game state
   */
  reset(): void {
    this.bitemporalStore.reset();
    this.hexGrid.clearEntities();
    this.initializeGrid();
    
    this.gameState = {
      currentLevel: this.currentLevel.id,
      currentTurn: 0,
      isTimeTraveling: false,
      activeTurnIndex: 0,
      turnHistory: [],
      bitemporalState: this.bitemporalStore.getState(),
      score: 0,
      gameStatus: 'playing'
    };

    this.saveCurrentState();
  }
}