import { render, screen } from '@testing-library/react';
import { act } from 'react';
import { GameHUD } from '../../components/GameHUD';
import { useGameStore } from '../../store/gameStore';
import { useTemporalStore } from '../../store/temporalStore';
import type { Character, GameState, Level, Pizza, Tile } from '../../types/game';
import { TileType } from '../../types/game';

const mockTile: Tile = { position: { q: 0, r: 0, s: 0 }, type: TileType.GRASS };

const mockPlayer: Character = {
  id: 'player-1',
  name: 'Player',
  position: { q: 3, r: 2, s: -5 },
  movementSpeed: 1,
  type: 'player',
};

const mockLevel: Level = {
  id: 7,
  name: 'Test Level',
  width: 10,
  height: 8,
  tiles: new Map([['0,0', mockTile]]),
  timeLimit: 50,
  isStatic: false,
};

const mockPizza: Pizza = {
  id: 'pizza-1',
  position: { q: 1, r: 1, s: -2 },
  type: 'cheese',
  targetCharacterId: 'npc-1',
};

const mockGameState: GameState = {
  currentLevel: 7,
  currentTurn: 3,
  isTimeTraveling: false,
  activeTurnIndex: 3,
  turnHistory: [],
  score: 42,
  gameStatus: 'playing',
};

function seedStore(overrides: {
  gameState?: GameState | null;
  currentLevel?: Level | null;
  characters?: Character[];
  pizzas?: Pizza[];
  pizzasDelivered?: number;
} = {}) {
  act(() => {
    useGameStore.setState({
      gameState: overrides.gameState !== undefined ? overrides.gameState : mockGameState,
      currentLevel: overrides.currentLevel !== undefined ? overrides.currentLevel : mockLevel,
      characters: overrides.characters ?? [mockPlayer],
      pizzas: overrides.pizzas ?? [mockPizza, mockPizza, mockPizza],
      tiles: [mockTile],
      isInitialized: true,
      isLoading: false,
      error: undefined,
      availableActions: {
        canMove: true,
        canPickup: true,
        canDrop: false,
        canUseAbility: false,
      },
      stats: {
        totalTurns: 3,
        pizzasDelivered: overrides.pizzasDelivered ?? 1,
        timeTravelUses: 0,
        currentScore: 42,
      },
    });
  });
}

describe('GameHUD', () => {
  beforeEach(() => {
    act(() => {
      useTemporalStore.setState({
        isTimeViewActive: false,
        viewingTurn: 0,
        availableTimelines: [],
        availableTimeAbilities: {
          canReverse: false,
          canRestart: false,
          canSpeedUp: false,
          reverseTurnsRemaining: 0,
        },
        showGhosts: true,
        ghostTimelines: [],
      });
    });
  });

  it('renders nothing before the game is initialized', () => {
    seedStore({ gameState: null, currentLevel: null });
    const { container } = render(<GameHUD />);
    expect(container).toBeEmptyDOMElement();
  });

  it('shows level name, status, score, and turn progress', () => {
    seedStore();
    render(<GameHUD />);

    expect(screen.getByText('Test Level')).toBeInTheDocument();
    expect(screen.getByText('playing')).toBeInTheDocument();
    expect(screen.getByText('3 / 50')).toBeInTheDocument();
    expect(screen.getByText('47 turns')).toBeInTheDocument();
    expect(screen.getByText('42')).toBeInTheDocument();
  });

  it('reports unlimited time when the level has no time limit', () => {
    seedStore({ currentLevel: { ...mockLevel, timeLimit: undefined } });
    render(<GameHUD />);

    expect(screen.getByText('3 / ∞')).toBeInTheDocument();
    expect(screen.getByText('∞ (no limit)')).toBeInTheDocument();
  });

  it('shows pizza counts and player position from the store', () => {
    seedStore({ pizzasDelivered: 2 });
    render(<GameHUD />);

    expect(screen.getByText('Pizzas on map')).toBeInTheDocument();
    expect(screen.getByText('3')).toBeInTheDocument();
    expect(screen.getByText('Delivered')).toBeInTheDocument();
    expect(screen.getByText('2')).toBeInTheDocument();
    expect(screen.getByText('(3, 2)')).toBeInTheDocument();
  });

  it('colors and labels the won status', () => {
    seedStore({ gameState: { ...mockGameState, gameStatus: 'won' } });
    render(<GameHUD />);

    expect(screen.getByText('won')).toBeInTheDocument();
  });

  it('labels currently unimplemented systems honestly', () => {
    seedStore();
    render(<GameHUD />);

    expect(screen.getByText('none yet')).toBeInTheDocument();
    expect(screen.getByText('none unlocked')).toBeInTheDocument();
  });

  it('lists temporal abilities once they become available', () => {
    seedStore();
    act(() => {
      useTemporalStore.setState({
        availableTimeAbilities: {
          canReverse: true,
          canRestart: true,
          canSpeedUp: false,
          reverseTurnsRemaining: 5,
        },
      });
    });
    render(<GameHUD />);

    expect(screen.getByText('reverse, restart')).toBeInTheDocument();
  });
});
