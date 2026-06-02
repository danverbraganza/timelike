import type { Level, Tile, Character, Pizza, HexCoordinate, TileType, LevelGenerationConfig } from '../types/game';
import { TileType as TileTypeEnum, PizzaType } from '../types/game';
import { createHex, hexToKey, getNeighbors, hexRange } from '../utils/hex';
import { HexGrid } from './hexGrid';

/**
 * Procedural Level Generator for hex-based levels
 * 
 * Implements multiple generation algorithms:
 * 1. Perlin noise - for natural terrain generation
 * 2. Cellular automata - for cave/dungeon generation
 * 3. Simple random - for basic testing
 * 
 * Supports extensible architecture for adding new algorithms
 */

// Abstract base class for level generation algorithms
export abstract class LevelGenerationAlgorithm {
  protected seed: number;
  protected config: LevelGenerationConfig;
  
  constructor(config: LevelGenerationConfig) {
    this.config = config;
    this.seed = config.seed || Math.floor(Math.random() * 1000000);
  }
  
  abstract generate(width: number, height: number): Map<string, Tile>;
  
  // Simple seeded random number generator
  protected random(): number {
    this.seed = (this.seed * 9301 + 49297) % 233280;
    return this.seed / 233280;
  }
  
  // Reset random seed for reproducible results
  protected resetSeed(): void {
    this.seed = this.config.seed || Math.floor(Math.random() * 1000000);
  }
}

/**
 * Perlin Noise Algorithm - adapted for hex grids
 * Good for natural terrain generation with smooth transitions
 */
export class PerlinNoiseGenerator extends LevelGenerationAlgorithm {
  private scale: number;
  private octaves: number;
  private persistence: number;
  private lacunarity: number;
  
  constructor(config: LevelGenerationConfig) {
    super(config);
    this.scale = config.parameters?.scale || 0.1;
    this.octaves = config.parameters?.octaves || 4;
    this.persistence = config.parameters?.persistence || 0.5;
    this.lacunarity = config.parameters?.lacunarity || 2.0;
  }
  
  generate(width: number, height: number): Map<string, Tile> {
    const tiles = new Map<string, Tile>();
    
    // Generate hex grid coordinates
    for (let q = 0; q < width; q++) {
      const qOffset = Math.floor(q / 2);
      for (let r = -qOffset; r < height - qOffset; r++) {
        const position = createHex(q, r);
        const key = hexToKey(position);
        
        // Calculate noise value for this position
        const noiseValue = this.octaveNoise(q, r);
        
        // Map noise value to tile type
        const tileType = this.noiseToTileType(noiseValue);
        
        tiles.set(key, {
          position,
          type: tileType,
        });
      }
    }
    
    return tiles;
  }
  
  private octaveNoise(x: number, y: number): number {
    let value = 0;
    let amplitude = 1;
    let frequency = this.scale;
    
    for (let i = 0; i < this.octaves; i++) {
      value += this.noise(x * frequency, y * frequency) * amplitude;
      amplitude *= this.persistence;
      frequency *= this.lacunarity;
    }
    
    return value;
  }
  
  private noise(x: number, y: number): number {
    // Simple 2D noise function based on sine waves
    const n = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
    return (n - Math.floor(n)) * 2 - 1; // normalize to [-1, 1]
  }
  
  private noiseToTileType(noiseValue: number): TileType {
    // Map noise values to different tile types
    if (noiseValue < -0.6) return TileTypeEnum.WATER;
    if (noiseValue < -0.3) return TileTypeEnum.SAND;
    if (noiseValue < -0.1) return TileTypeEnum.GRASS;
    if (noiseValue < 0.1) return TileTypeEnum.DIRT;
    if (noiseValue < 0.3) return TileTypeEnum.STONE;
    if (noiseValue < 0.6) return TileTypeEnum.LAVA;
    return TileTypeEnum.STEEL;
  }
}

/**
 * Cellular Automata Algorithm - adapted for hex grids
 * Good for cave/dungeon generation with organic structures
 */
export class CellularAutomataGenerator extends LevelGenerationAlgorithm {
  private initialDensity: number;
  private smoothingIterations: number;
  
  constructor(config: LevelGenerationConfig) {
    super(config);
    this.initialDensity = config.parameters?.initialDensity || 0.45;
    this.smoothingIterations = config.parameters?.smoothingIterations || 3;
  }
  
  generate(width: number, height: number): Map<string, Tile> {
    const tiles = new Map<string, Tile>();
    
    // Step 1: Generate initial random grid
    const initialGrid = this.generateInitialGrid(width, height);
    
    // Step 2: Apply cellular automata rules
    let currentGrid = initialGrid;
    for (let i = 0; i < this.smoothingIterations; i++) {
      currentGrid = this.smoothGrid(currentGrid, width, height);
    }
    
    // Step 3: Convert to tiles
    for (let q = 0; q < width; q++) {
      const qOffset = Math.floor(q / 2);
      for (let r = -qOffset; r < height - qOffset; r++) {
        const position = createHex(q, r);
        const key = hexToKey(position);
        
        const isWall = currentGrid.get(key) || false;
        const tileType = this.cellToTileType(isWall);
        
        tiles.set(key, {
          position,
          type: tileType,
        });
      }
    }
    
    return tiles;
  }
  
  private generateInitialGrid(width: number, height: number): Map<string, boolean> {
    const grid = new Map<string, boolean>();
    
    for (let q = 0; q < width; q++) {
      const qOffset = Math.floor(q / 2);
      for (let r = -qOffset; r < height - qOffset; r++) {
        const position = createHex(q, r);
        const key = hexToKey(position);
        
        // Border tiles are always walls
        if (q === 0 || q === width - 1 || r === -qOffset || r === height - qOffset - 1) {
          grid.set(key, true);
        } else {
          grid.set(key, this.random() < this.initialDensity);
        }
      }
    }
    
    return grid;
  }
  
  private smoothGrid(grid: Map<string, boolean>, width: number, height: number): Map<string, boolean> {
    const newGrid = new Map<string, boolean>();
    
    for (let q = 0; q < width; q++) {
      const qOffset = Math.floor(q / 2);
      for (let r = -qOffset; r < height - qOffset; r++) {
        const position = createHex(q, r);
        const key = hexToKey(position);
        
        const wallCount = this.countWallNeighbors(grid, position);
        
        // Cellular automata rule: if 4 or more neighbors are walls, become a wall
        newGrid.set(key, wallCount >= 4);
      }
    }
    
    return newGrid;
  }
  
  private countWallNeighbors(grid: Map<string, boolean>, position: HexCoordinate): number {
    const neighbors = getNeighbors(position);
    let count = 0;
    
    for (const neighbor of neighbors) {
      const key = hexToKey(neighbor);
      if (grid.get(key)) {
        count++;
      }
    }
    
    return count;
  }
  
  private cellToTileType(isWall: boolean): TileType {
    if (isWall) {
      // Add some variety to wall tiles
      const random = Math.random();
      if (random < 0.7) return TileTypeEnum.STONE;
      if (random < 0.85) return TileTypeEnum.STEEL;
      return TileTypeEnum.BLOCKED;
    } else {
      // Add some variety to floor tiles
      const random = Math.random();
      if (random < 0.6) return TileTypeEnum.DIRT;
      if (random < 0.8) return TileTypeEnum.GRASS;
      if (random < 0.9) return TileTypeEnum.SAND;
      return TileTypeEnum.VOID;
    }
  }
}

/**
 * Simple Random Algorithm - for basic testing and fallback
 */
export class SimpleRandomGenerator extends LevelGenerationAlgorithm {
  generate(width: number, height: number): Map<string, Tile> {
    const tiles = new Map<string, Tile>();
    
    for (let q = 0; q < width; q++) {
      const qOffset = Math.floor(q / 2);
      for (let r = -qOffset; r < height - qOffset; r++) {
        const position = createHex(q, r);
        const key = hexToKey(position);
        
        // Simple random tile assignment
        const random = this.random();
        let tileType: TileType;
        
        if (random < 0.6) tileType = TileTypeEnum.GRASS;
        else if (random < 0.75) tileType = TileTypeEnum.DIRT;
        else if (random < 0.85) tileType = TileTypeEnum.SAND;
        else if (random < 0.9) tileType = TileTypeEnum.WATER;
        else if (random < 0.95) tileType = TileTypeEnum.STONE;
        else tileType = TileTypeEnum.LAVA;
        
        tiles.set(key, {
          position,
          type: tileType,
        });
      }
    }
    
    return tiles;
  }
}

/**
 * Hybrid Algorithm - combines multiple techniques for interesting levels
 * Uses cellular automata for base structure, perlin noise for variation,
 * and strategic placement for special features
 */
export class HybridGenerator extends LevelGenerationAlgorithm {
  private cellularGenerator: CellularAutomataGenerator;
  private perlinGenerator: PerlinNoiseGenerator;
  
  constructor(config: LevelGenerationConfig) {
    super(config);
    
    // Create sub-generators with modified parameters
    this.cellularGenerator = new CellularAutomataGenerator({
      ...config,
      parameters: {
        ...config.parameters,
        initialDensity: 0.35,
        smoothingIterations: 2,
      }
    });
    
    this.perlinGenerator = new PerlinNoiseGenerator({
      ...config,
      parameters: {
        ...config.parameters,
        scale: 0.2,
        octaves: 2,
        persistence: 0.3,
      }
    });
  }
  
  generate(width: number, height: number): Map<string, Tile> {
    // Step 1: Generate base structure with cellular automata
    const cellularTiles = this.cellularGenerator.generate(width, height);
    
    // Step 2: Add variation with perlin noise
    const perlinTiles = this.perlinGenerator.generate(width, height);
    
    // Step 3: Combine both approaches
    const tiles = new Map<string, Tile>();
    
    for (let q = 0; q < width; q++) {
      const qOffset = Math.floor(q / 2);
      for (let r = -qOffset; r < height - qOffset; r++) {
        const position = createHex(q, r);
        const key = hexToKey(position);
        
        const cellularTile = cellularTiles.get(key);
        const perlinTile = perlinTiles.get(key);
        
        if (!cellularTile || !perlinTile) continue;
        
        // Combine the two approaches
        const finalTileType = this.combineAlgorithms(
          cellularTile.type,
          perlinTile.type,
          position,
          width,
          height
        );
        
        tiles.set(key, {
          position,
          type: finalTileType,
        });
      }
    }
    
    // Step 4: Add special features
    this.addSpecialFeatures(tiles, width, height);
    
    return tiles;
  }
  
  private combineAlgorithms(
    cellularType: TileType,
    perlinType: TileType,
    position: HexCoordinate,
    width: number,
    _height: number
  ): TileType {
    // Use cellular automata for structural elements
    if (cellularType === TileTypeEnum.STONE || cellularType === TileTypeEnum.STEEL) {
      return cellularType;
    }
    
    // Use perlin noise for natural variation in open areas
    if (cellularType === TileTypeEnum.DIRT || cellularType === TileTypeEnum.GRASS) {
      // Add some perlin influence
      const blendFactor = this.random();
      if (blendFactor < 0.3) {
        return perlinType;
      }
    }
    
    // Special edge cases
    const distanceFromCenter = Math.abs(position.q - Math.floor(width / 2)) + Math.abs(position.r);
    if (distanceFromCenter > width * 0.4) {
      // Outer edges tend to be more varied
      return this.random() < 0.5 ? cellularType : perlinType;
    }
    
    return cellularType;
  }
  
  private addSpecialFeatures(tiles: Map<string, Tile>, width: number, height: number): void {
    // Add water features (small lakes)
    this.addWaterFeatures(tiles, width, height);
    
    // Add lava patches for interesting gameplay
    this.addLavaPatches(tiles, width, height);
    
    // Add sand paths for visual variety
    this.addSandPaths(tiles, width, height);
  }
  
  private addWaterFeatures(tiles: Map<string, Tile>, width: number, height: number): void {
    const numWaterFeatures = Math.floor(width * height * 0.02); // 2% of tiles
    
    for (let i = 0; i < numWaterFeatures; i++) {
      const centerQ = Math.floor(this.random() * width);
      const centerR = Math.floor(this.random() * height) - Math.floor(centerQ / 2);
      const center = createHex(centerQ, centerR);
      
      // Create small water clusters
      const waterRadius = 1 + Math.floor(this.random() * 2);
      const waterTiles = hexRange(center, waterRadius);
      
      waterTiles.forEach(pos => {
        const key = hexToKey(pos);
        if (tiles.has(key)) {
          const tile = tiles.get(key)!;
          // Only place water on grass or dirt
          if (tile.type === TileTypeEnum.GRASS || tile.type === TileTypeEnum.DIRT) {
            tiles.set(key, { position: pos, type: TileTypeEnum.WATER });
          }
        }
      });
    }
  }
  
  private addLavaPatches(tiles: Map<string, Tile>, width: number, height: number): void {
    const numLavaPatches = Math.floor(width * height * 0.01); // 1% of tiles
    
    for (let i = 0; i < numLavaPatches; i++) {
      const centerQ = Math.floor(this.random() * width);
      const centerR = Math.floor(this.random() * height) - Math.floor(centerQ / 2);
      const center = createHex(centerQ, centerR);
      
      // Create small lava patches
      const lavaRadius = Math.floor(this.random() * 2);
      const lavaTiles = hexRange(center, lavaRadius);
      
      lavaTiles.forEach(pos => {
        const key = hexToKey(pos);
        if (tiles.has(key)) {
          const tile = tiles.get(key)!;
          // Only place lava on stone or steel
          if (tile.type === TileTypeEnum.STONE || tile.type === TileTypeEnum.STEEL) {
            tiles.set(key, { position: pos, type: TileTypeEnum.LAVA });
          }
        }
      });
    }
  }
  
  private addSandPaths(tiles: Map<string, Tile>, width: number, height: number): void {
    const numSandPaths = Math.floor(width * height * 0.015); // 1.5% of tiles
    
    for (let i = 0; i < numSandPaths; i++) {
      const centerQ = Math.floor(this.random() * width);
      const centerR = Math.floor(this.random() * height) - Math.floor(centerQ / 2);
      const center = createHex(centerQ, centerR);
      
      const key = hexToKey(center);
      if (tiles.has(key)) {
        const tile = tiles.get(key)!;
        // Only place sand on grass or dirt
        if (tile.type === TileTypeEnum.GRASS || tile.type === TileTypeEnum.DIRT) {
          tiles.set(key, { position: center, type: TileTypeEnum.SAND });
        }
      }
    }
  }
}

/**
 * Main Level Generator class that coordinates different algorithms
 */
export class ProceduralLevelGenerator {
  private algorithms: Map<string, new (config: LevelGenerationConfig) => LevelGenerationAlgorithm>;
  
  constructor() {
    this.algorithms = new Map([
      ['perlin', PerlinNoiseGenerator],
      ['cellular', CellularAutomataGenerator],
      ['simple', SimpleRandomGenerator],
      ['hybrid', HybridGenerator],
    ]);
  }
  
  /**
   * Generate a level using the specified algorithm
   */
  generateLevel(
    width: number,
    height: number,
    config: LevelGenerationConfig,
    levelId: number = 0,
    levelName: string = 'Generated Level'
  ): Level {
    const AlgorithmClass = this.algorithms.get(config.algorithm);
    if (!AlgorithmClass) {
      throw new Error(`Unknown algorithm: ${config.algorithm}`);
    }
    
    const algorithm = new AlgorithmClass(config);
    let tiles = algorithm.generate(width, height);
    
    // Post-process: ensure spawn points are walkable
    tiles = this.ensureSpawnSafety(tiles, width, height, config);
    
    // Add spawn points
    tiles = this.addSpawnPoints(tiles, width, height);
    
    return {
      id: levelId,
      name: levelName,
      width,
      height,
      tiles,
      timeLimit: undefined,
      isStatic: false,
      generationConfig: config,
    };
  }
  
  /**
   * Add more generation algorithms
   */
  registerAlgorithm(name: string, algorithmClass: new (config: LevelGenerationConfig) => LevelGenerationAlgorithm): void {
    this.algorithms.set(name, algorithmClass);
  }
  
  /**
   * Ensure spawn points have walkable areas around them
   */
  private ensureSpawnSafety(
    tiles: Map<string, Tile>,
    width: number,
    _height: number,
    config: LevelGenerationConfig
  ): Map<string, Tile> {
    const safetyRadius = config.parameters?.spawnSafety || 2;
    
    // Find center for character spawn
    const centerQ = Math.floor(width / 2);
    const centerR = 0;
    const centerPos = createHex(centerQ, centerR);
    
    // Make area around center walkable
    const safeArea = hexRange(centerPos, safetyRadius);
    safeArea.forEach(pos => {
      const key = hexToKey(pos);
      if (tiles.has(key)) {
        tiles.set(key, {
          position: pos,
          type: TileTypeEnum.GRASS,
        });
      }
    });
    
    return tiles;
  }
  
  /**
   * Add character and pizza spawn points
   */
  private addSpawnPoints(tiles: Map<string, Tile>, width: number, _height: number): Map<string, Tile> {
    // Character spawn at center
    const centerQ = Math.floor(width / 2);
    const centerR = 0;
    const centerPos = createHex(centerQ, centerR);
    const centerKey = hexToKey(centerPos);
    
    if (tiles.has(centerKey)) {
      tiles.set(centerKey, {
        position: centerPos,
        type: TileTypeEnum.CHARACTER_SPAWN,
      });
    }
    
    // Pizza spawns at strategic locations
    const pizzaSpawns = [
      createHex(2, 0),
      createHex(width - 3, -1),
      createHex(centerQ, 3),
    ];
    
    pizzaSpawns.forEach(pos => {
      const key = hexToKey(pos);
      if (tiles.has(key)) {
        tiles.set(key, {
          position: pos,
          type: TileTypeEnum.PIZZA_SPAWN,
        });
      }
    });
    
    return tiles;
  }
}

// Factory function to create a level generator
export function createLevelGenerator(): ProceduralLevelGenerator {
  return new ProceduralLevelGenerator();
}

/**
 * Pick two duck-walkable waypoints that are path-connected for a swimming
 * duck. Prefers a pair where A is on the left third of the map and B on
 * the right third, so the duck's patrol crosses interesting terrain. Falls
 * back to adjacent hexes if no reachable pair can be found (extremely rare
 * on a normally-generated level).
 */
function pickDuckWaypoints(
  level: Level,
  width: number,
  height: number,
  avoid: HexCoordinate,
  seed: number
): [HexCoordinate, HexCoordinate] {
  const grid = new HexGrid({ width, height });
  grid.setTiles(level.tiles);

  const duckProto: Character = {
    id: '__duck-proto__',
    name: '',
    position: { q: 0, r: 0, s: 0 },
    movementSpeed: 1,
    type: 'npc',
    kind: 'duck',
    abilities: { canSwim: true },
  };

  const candidates = grid.getAllTiles()
    .filter(t => grid.isTileWalkable(t.position, duckProto))
    .filter(t => !(t.position.q === avoid.q && t.position.r === avoid.r))
    .map(t => t.position);

  if (candidates.length < 2) {
    // Truly degenerate map. Stay put.
    return [avoid, avoid];
  }

  const rng = makeSeededRng(seed * 17 + 1);
  const sortedByQ = [...candidates].sort((a, b) => a.q - b.q);
  const sliceSize = Math.max(1, Math.floor(sortedByQ.length / 3));
  const leftCandidates = sortedByQ.slice(0, sliceSize);
  const rightCandidates = sortedByQ.slice(-sliceSize);

  // Try a bounded number of random pairs across the two ends of the map.
  // On a normally-generated level the first pair almost always succeeds.
  const MAX_ATTEMPTS = 24;
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const a = leftCandidates[Math.floor(rng() * leftCandidates.length)];
    const b = rightCandidates[Math.floor(rng() * rightCandidates.length)];
    if (a.q === b.q && a.r === b.r) continue;
    const path = grid.findPath(a, b, duckProto);
    if (path && path.length >= 2) {
      return [a, b];
    }
  }

  // No reachable pair across thirds. Fall back to any duck-walkable hex
  // that has at least one duck-walkable neighbor — that gives the duck a
  // minimal one-hex patrol rather than getting stuck.
  for (const a of candidates) {
    const neighbors = grid.getValidNeighbors(a, duckProto);
    if (neighbors.length > 0) return [a, neighbors[0]];
  }

  // Shouldn't reach here on any sane map.
  return [candidates[0], candidates[0]];
}

function makeSeededRng(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s * 9301 + 49297) % 233280;
    return s / 233280;
  };
}

/**
 * Build a procedurally generated test level with the player and pizzas
 * already placed. Returns a self-contained Level that GameStateManager can
 * consume directly. NPCs are added in subsequent phases of development.
 */
export function createSimpleTestLevel(options: {
  width?: number;
  height?: number;
  algorithm?: 'perlin' | 'cellular' | 'simple' | 'hybrid';
  seed?: number;
} = {}): Level {
  const {
    width = 10,
    height = 8,
    algorithm = 'hybrid',
    seed = 12345,
  } = options;

  const generator = createLevelGenerator();

  const config: LevelGenerationConfig = {
    algorithm,
    seed,
    parameters: {
      scale: 0.15,
      octaves: 3,
      persistence: 0.4,
      lacunarity: 2.0,
      initialDensity: 0.4,
      smoothingIterations: 2,
      spawnSafety: 2,
    },
  };

  const level = generator.generateLevel(
    width,
    height,
    config,
    999,
    `Test Level (${algorithm})`
  );

  const playerSpawnTile = Array.from(level.tiles.values())
    .find(tile => tile.type === TileTypeEnum.CHARACTER_SPAWN);
  const playerPosition = playerSpawnTile
    ? playerSpawnTile.position
    : createHex(Math.floor(width / 2), 0);

  const player: Character = {
    id: 'player-1',
    name: 'Player',
    position: playerPosition,
    movementSpeed: 1,
    type: 'player',
  };

  // Spawn a duck that patrols between two pre-determined waypoints.
  // See NPC_TYPES.md for the duck spec.
  const npcId = 'duck-1';
  const [waypointA, waypointB] = pickDuckWaypoints(level, width, height, playerPosition, seed);
  const npc: Character = {
    id: npcId,
    name: 'Duck',
    position: waypointA,
    movementSpeed: 1,
    type: 'npc',
    kind: 'duck',
    abilities: { canSwim: true },
    npcAI: {
      kind: 'duck',
      waypoints: [waypointA, waypointB],
      targetWaypointIndex: 1,
    },
  };

  const pizzas: Pizza[] = Array.from(level.tiles.values())
    .filter(tile => tile.type === TileTypeEnum.PIZZA_SPAWN)
    .map((tile, index) => ({
      id: `pizza-${index + 1}`,
      position: tile.position,
      type: [PizzaType.CHEESE, PizzaType.PEPPERONI, PizzaType.SAUSAGE][index % 3],
      targetCharacterId: npcId,
    }));

  return {
    ...level,
    characters: [player, npc],
    pizzas,
  };
}