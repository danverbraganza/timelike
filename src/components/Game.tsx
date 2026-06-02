import React, { useEffect, useCallback } from 'react';
import { HexGridVisualization } from './HexGridVisualization';
import { IsometricHexGridVisualization } from './IsometricHexGridVisualization';
import { GameHUD } from './GameHUD';
import { useGameIntegration } from '../hooks/useGameIntegration';
import { useGameStore } from '../store/gameStore';
import { useUIStore } from '../store/uiStore';
import { createSimpleTestLevel } from '../game/levelGenerator';
import type { HexCoordinate } from '../types/game';
import { hexEquals } from '../utils/hex';

export const Game: React.FC = () => {
  const gameIntegration = useGameIntegration();
  const { isometricView, toggleIsometricView } = useUIStore();
  const characters = useGameStore(s => s.characters);
  const pizzas = useGameStore(s => s.pizzas);
  const tiles = useGameStore(s => s.tiles);
  const isInitialized = useGameStore(s => s.isInitialized);

  useEffect(() => {
    if (isInitialized) return;

    const level = createSimpleTestLevel({
      width: 14,
      height: 12,
      algorithm: 'hybrid',
      seed: 42,
    });

    gameIntegration.initializeGame(level).catch(err => {
      // initializeGame already records the error in the store; this catch
      // exists so an unhandled rejection never leaks from useEffect.
      console.error('Failed to initialize game:', err);
    });
  }, [isInitialized, gameIntegration]);

  const handleHexClick = useCallback(async (position: HexCoordinate) => {
    const player = characters.find(c => c.type === 'player');
    if (!player) return;
    if (hexEquals(player.position, position)) return;

    await gameIntegration.moveCharacter(player.id, position);
  }, [characters, gameIntegration]);

  if (!isInitialized) {
    return (
      <div style={{
        position: 'fixed',
        top: 0,
        left: 0,
        width: '100vw',
        height: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: '#1a1a1a',
        color: 'white',
        fontSize: '1.2em'
      }}>
        Loading Game...
      </div>
    );
  }

  return (
    <div style={{
      position: 'fixed',
      top: 0,
      left: 0,
      width: '100vw',
      height: '100vh',
      overflow: 'hidden',
      backgroundColor: '#1a1a1a'
    }}>
      <div style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center'
      }}>
        {isometricView ? (
          <IsometricHexGridVisualization
            tiles={tiles}
            characters={characters}
            pizzas={pizzas}
            onHexClick={handleHexClick}
            onHexHover={(hex) => gameIntegration.hoverHex(hex || undefined)}
            selectedHex={gameIntegration.selectedHex}
            hoveredHex={gameIntegration.hoveredHex}
            hexSize={35}
          />
        ) : (
          <HexGridVisualization
            tiles={tiles}
            characters={characters}
            pizzas={pizzas}
            onHexClick={handleHexClick}
            onHexHover={(hex) => gameIntegration.hoverHex(hex || undefined)}
            selectedHex={gameIntegration.selectedHex}
            hoveredHex={gameIntegration.hoveredHex}
            hexSize={35}
          />
        )}
      </div>

      <GameHUD />

      <div style={{
        position: 'absolute',
        bottom: 0,
        left: 0,
        right: 0,
        backgroundColor: 'rgba(0, 0, 0, 0.7)',
        backdropFilter: 'blur(10px)',
        padding: '16px',
        display: 'flex',
        justifyContent: 'center',
        alignItems: 'center',
        borderTop: '1px solid rgba(255, 255, 255, 0.1)'
      }}>
        <button
          onClick={toggleIsometricView}
          style={{
            padding: '12px 24px',
            backgroundColor: isometricView ? 'rgba(0, 123, 255, 0.8)' : 'rgba(40, 167, 69, 0.8)',
            color: 'white',
            border: '1px solid rgba(255, 255, 255, 0.2)',
            borderRadius: '8px',
            cursor: 'pointer',
            fontSize: '14px',
            fontWeight: 'bold',
            transition: 'all 0.3s ease',
            backdropFilter: 'blur(5px)'
          }}
          onMouseEnter={(e) => {
            (e.target as HTMLButtonElement).style.backgroundColor = isometricView ? 'rgba(0, 123, 255, 1)' : 'rgba(40, 167, 69, 1)';
          }}
          onMouseLeave={(e) => {
            (e.target as HTMLButtonElement).style.backgroundColor = isometricView ? 'rgba(0, 123, 255, 0.8)' : 'rgba(40, 167, 69, 0.8)';
          }}
        >
          {isometricView ? 'Switch to Flat View' : 'Switch to 3D View'}
        </button>
      </div>
    </div>
  );
};
