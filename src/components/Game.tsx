import React, { useEffect, useCallback, useRef } from 'react';
import { HexGridVisualization } from './HexGridVisualization';
import { IsometricHexGridVisualization } from './IsometricHexGridVisualization';
import { GameHUD } from './GameHUD';
import { useGameIntegration } from '../hooks/useGameIntegration';
import { useGameStore } from '../store/gameStore';
import { useUIStore } from '../store/uiStore';
import { createSimpleTestLevel } from '../game/levelGenerator';
import type { HexCoordinate } from '../types/game';
import { hexEquals } from '../utils/hex';

const ANIMATION_MS: Record<'slow' | 'normal' | 'fast', number> = {
  slow: 400,
  normal: 200,
  fast: 100,
};

const sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

export const Game: React.FC = () => {
  const gameIntegration = useGameIntegration();
  const { isometricView, toggleIsometricView, animationSpeed } = useUIStore();
  const characters = useGameStore(s => s.characters);
  const pizzas = useGameStore(s => s.pizzas);
  const tiles = useGameStore(s => s.tiles);
  const isInitialized = useGameStore(s => s.isInitialized);
  const playerStep = useGameStore(s => s.playerStep);

  const animationMs = ANIMATION_MS[animationSpeed];
  const isWalkingRef = useRef(false);

  useEffect(() => {
    if (isInitialized) return;

    const level = createSimpleTestLevel({
      width: 14,
      height: 12,
      algorithm: 'hybrid',
      seed: 42,
    });

    gameIntegration.initializeGame(level).catch(err => {
      console.error('Failed to initialize game:', err);
    });
  }, [isInitialized, gameIntegration]);

  /**
   * On hex click: A*-find a path from the player to the target, then walk it
   * one step per turn, sleeping for the animation duration between steps so
   * the CSS transition on each character has time to play out. Re-pathfinds
   * at every step so the player can route around NPCs that moved into the
   * intended path.
   */
  const handleHexClick = useCallback(async (target: HexCoordinate) => {
    if (isWalkingRef.current) return;

    const player = characters.find(c => c.type === 'player');
    if (!player) return;
    if (hexEquals(player.position, target)) return;

    isWalkingRef.current = true;
    try {
      // Cap iterations so a pathological board can't loop forever.
      const maxSteps = 64;
      for (let i = 0; i < maxSteps; i++) {
        const fresh = useGameStore.getState();
        const currentPlayer = fresh.characters.find(c => c.type === 'player');
        if (!currentPlayer || hexEquals(currentPlayer.position, target)) return;

        const path = fresh.pathFromPlayerTo(target);
        if (!path || path.length < 2) return; // no route, or already there

        const next = path[1];
        const ok = await playerStep(next);
        if (!ok) return; // blocked (an NPC stepped in front of us, etc.)

        // Let the CSS transition finish before triggering the next move
        // so each step is visible rather than rubber-banding past.
        await sleep(animationMs);
      }
    } finally {
      isWalkingRef.current = false;
    }
    // pathFromPlayerTo is intentionally not listed: we always read it off the
    // freshest store snapshot via useGameStore.getState() inside the loop, so
    // referencing the latest closure value would only invalidate this callback
    // without changing behavior.
  }, [characters, playerStep, animationMs]);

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
            animationMs={animationMs}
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
            animationMs={animationMs}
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
