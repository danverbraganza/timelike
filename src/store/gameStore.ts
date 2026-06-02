import { create } from 'zustand';
import { devtools } from 'zustand/middleware';
import { GameStateManager } from '../game/state/GameStateManager';
import { hexDistance } from '../utils/hex';
import type { GameStore } from './types';
import type { Level, HexCoordinate } from '../types/game';

/**
 * Game Store manages the core game state and provides actions for game interactions.
 *
 * `gameStateManager` (and the HexGrid it owns) is the single source of truth for
 * the game world. The store mirrors entity arrays into Zustand state so React
 * components re-render when the world changes; `syncEntities` is called after
 * every mutating action to keep that mirror in lockstep with the grid.
 */
export const useGameStore = create<GameStore>()(
  devtools(
    (set, get) => {
      let gameStateManager: GameStateManager | null = null;

      const syncEntities = () => {
        if (!gameStateManager) return;
        const grid = gameStateManager.getHexGrid();
        set({
          characters: grid.getAllCharacters().map(c => ({ ...c, position: { ...c.position } })),
          pizzas: grid.getAllPizzas().map(p => ({ ...p, position: { ...p.position } })),
          tiles: grid.getAllTiles().map(t => ({ ...t, position: { ...t.position } })),
        });
      };

      return {
        // Initial game state
        gameState: null,
        currentLevel: null,
        characters: [],
        pizzas: [],
        tiles: [],
        isInitialized: false,
        isLoading: false,
        error: undefined,
        availableActions: {
          canMove: false,
          canPickup: false,
          canDrop: false,
          canUseAbility: false,
        },
        stats: {
          totalTurns: 0,
          pizzasDelivered: 0,
          timeTravelUses: 0,
          currentScore: 0,
        },

        // Initialization
        initializeGame: async (level: Level) => {
          set({ isLoading: true, error: undefined });

          try {
            gameStateManager = new GameStateManager(level);

            const gameState = gameStateManager.getGameState();

            set({
              gameState,
              currentLevel: level,
              isInitialized: true,
              isLoading: false,
              stats: {
                totalTurns: gameState.currentTurn,
                pizzasDelivered: 0,
                timeTravelUses: 0,
                currentScore: gameState.score,
              },
            });

            syncEntities();

            get().updateAvailableActions({
              canMove: gameState.gameStatus === 'playing',
              canPickup: gameState.gameStatus === 'playing',
              canDrop: false,
              canUseAbility: false,
            });

          } catch (error) {
            const errorMessage = error instanceof Error ? error.message : 'Failed to initialize game';
            set({
              error: errorMessage,
              isLoading: false,
              isInitialized: false
            });
          }
        },

        resetGame: () => {
          if (!gameStateManager) return;
          gameStateManager.reset();
          const gameState = gameStateManager.getGameState();

          set({
            gameState,
            stats: {
              totalTurns: 0,
              pizzasDelivered: 0,
              timeTravelUses: 0,
              currentScore: 0,
            },
            availableActions: {
              canMove: true,
              canPickup: true,
              canDrop: false,
              canUseAbility: false,
            },
            error: undefined,
          });

          syncEntities();
        },

        // Game flow
        advanceTurn: async () => {
          if (!gameStateManager) {
            throw new Error('Game not initialized');
          }

          try {
            gameStateManager.advanceTurn();
            const gameState = gameStateManager.getGameState();

            set({
              gameState,
              stats: {
                ...get().stats,
                totalTurns: gameState.currentTurn,
                currentScore: gameState.score,
              },
            });

            syncEntities();

            get().updateAvailableActions({
              canMove: gameState.gameStatus === 'playing',
              canPickup: gameState.gameStatus === 'playing',
              canUseAbility: gameState.gameStatus === 'playing',
            });

          } catch (error) {
            const errorMessage = error instanceof Error ? error.message : 'Failed to advance turn';
            set({ error: errorMessage });
          }
        },

        pauseGame: () => {
          set({
            availableActions: {
              canMove: false,
              canPickup: false,
              canDrop: false,
              canUseAbility: false,
            },
          });
        },

        resumeGame: () => {
          const { gameState } = get();
          if (gameState?.gameStatus === 'playing') {
            set({
              availableActions: {
                canMove: true,
                canPickup: true,
                canDrop: !!gameStateManager?.getHexGrid().getAllPizzas().length,
                canUseAbility: true,
              },
            });
          }
        },

        // Game actions
        moveCharacter: async (characterId: string, newPosition: HexCoordinate) => {
          if (!gameStateManager) {
            throw new Error('Game not initialized');
          }

          try {
            const success = gameStateManager.moveCharacter(characterId, newPosition);

            if (success) {
              const gameState = gameStateManager.getGameState();
              set({ gameState });
              syncEntities();
            }

            return success;
          } catch (error) {
            const errorMessage = error instanceof Error ? error.message : 'Failed to move character';
            set({ error: errorMessage });
            return false;
          }
        },

        /**
         * Take one full turn from the player's perspective: step to an adjacent
         * hex, NPCs each react, turn counter advances. Returns false if the
         * step was not legal (non-adjacent, blocked, off-grid).
         */
        playerStep: async (to: HexCoordinate) => {
          if (!gameStateManager) {
            throw new Error('Game not initialized');
          }

          try {
            const success = gameStateManager.playerStep(to);
            if (success) {
              const gameState = gameStateManager.getGameState();
              set({
                gameState,
                stats: {
                  ...get().stats,
                  totalTurns: gameState.currentTurn,
                  currentScore: gameState.score,
                },
              });
              syncEntities();
            }
            return success;
          } catch (error) {
            const errorMessage = error instanceof Error ? error.message : 'Failed to take step';
            set({ error: errorMessage });
            return false;
          }
        },

        pathFromPlayerTo: (to: HexCoordinate) => {
          if (!gameStateManager) return null;
          const grid = gameStateManager.getHexGrid();
          const player = grid.getAllCharacters().find(c => c.type === 'player');
          if (!player) return null;
          return grid.findPath(player.position, to, player);
        },

        pickupPizza: async (pizzaId: string) => {
          if (!gameStateManager) {
            throw new Error('Game not initialized');
          }

          try {
            const hexGrid = gameStateManager.getHexGrid();
            const player = hexGrid.getAllCharacters().find(c => c.type === 'player');
            const pizza = hexGrid.getAllPizzas().find(p => p.id === pizzaId);

            if (!player || !pizza) {
              return false;
            }

            const distance = hexDistance(player.position, pizza.position);

            if (distance <= 1) {
              hexGrid.removePizza(pizzaId);

              const gameState = gameStateManager.getGameState();
              set({
                gameState,
                availableActions: {
                  ...get().availableActions,
                  canDrop: true,
                },
              });
              syncEntities();

              return true;
            }

            return false;
          } catch (error) {
            const errorMessage = error instanceof Error ? error.message : 'Failed to pickup pizza';
            set({ error: errorMessage });
            return false;
          }
        },

        dropPizza: async () => {
          if (!gameStateManager) {
            throw new Error('Game not initialized');
          }

          // Inventory system is not implemented in Phase A; this action is a no-op
          // beyond flipping the canDrop flag. Real drop behavior arrives in Phase B.
          set({
            availableActions: {
              ...get().availableActions,
              canDrop: false,
            },
          });
          return true;
        },

        deliverPizza: async (targetId: string) => {
          if (!gameStateManager) {
            throw new Error('Game not initialized');
          }

          // Delivery validation (pizza type matches NPC request, adjacency, etc.)
          // is Phase B work. For now we just record the intent in the stats.
          void targetId;
          const stats = get().stats;
          set({
            stats: {
              ...stats,
              pizzasDelivered: stats.pizzasDelivered + 1,
            },
            availableActions: {
              ...get().availableActions,
              canDrop: false,
            },
          });

          return true;
        },

        // Time manipulation
        useTimeAbility: async (abilityType: 'reverse' | 'restart' | 'speedup') => {
          if (!gameStateManager) {
            throw new Error('Game not initialized');
          }

          try {
            let success = false;

            switch (abilityType) {
              case 'reverse':
                gameStateManager.startTimeReversal();
                success = true;
                break;
              case 'restart':
                gameStateManager.reset();
                success = true;
                break;
              case 'speedup':
                // Speed boost lives in Phase C with the pizza-effect system.
                success = true;
                break;
            }

            if (success) {
              const gameState = gameStateManager.getGameState();
              const stats = get().stats;

              set({
                gameState,
                stats: {
                  ...stats,
                  timeTravelUses: stats.timeTravelUses + 1,
                },
              });
              syncEntities();
            }

            return success;
          } catch (error) {
            const errorMessage = error instanceof Error ? error.message : `Failed to use ${abilityType} ability`;
            set({ error: errorMessage });
            return false;
          }
        },

        // State updates
        updateGameState: (gameState) => {
          set({ gameState });
        },

        updateStats: (stats) => {
          set((state) => ({
            stats: { ...state.stats, ...stats },
          }));
        },

        updateAvailableActions: (actions) => {
          set((state) => ({
            availableActions: { ...state.availableActions, ...actions },
          }));
        },

        // Error handling
        setError: (error) => {
          set({ error });
        },

        clearError: () => {
          set({ error: undefined });
        },
      };
    },
    {
      name: 'game-store',
    }
  )
);
