import React from 'react';
import { useGameStore } from '../store/gameStore';
import { useTemporalStore } from '../store/temporalStore';

/**
 * Game HUD overlay shown in the top-right of the screen. Reads from the
 * stores only — no game logic lives here. Values for systems that haven't
 * been implemented yet (active effects, inventory) are honestly labelled
 * as such rather than fabricated.
 */
export const GameHUD: React.FC = () => {
  const gameState = useGameStore(s => s.gameState);
  const currentLevel = useGameStore(s => s.currentLevel);
  const stats = useGameStore(s => s.stats);
  const pizzas = useGameStore(s => s.pizzas);
  const characters = useGameStore(s => s.characters);
  const abilities = useTemporalStore(s => s.availableTimeAbilities);

  if (!gameState || !currentLevel) return null;

  const player = characters.find(c => c.type === 'player');
  const timeLimit = currentLevel.timeLimit;
  const turnsRemaining =
    timeLimit === undefined ? null : Math.max(0, timeLimit - gameState.currentTurn);

  const statusColor =
    gameState.gameStatus === 'won' ? '#00ff88'
    : gameState.gameStatus === 'lost' ? '#ff4477'
    : '#00ccff';

  return (
    <div
      data-testid="game-hud"
      style={{
        position: 'absolute',
        top: 16,
        right: 16,
        minWidth: 220,
        padding: '14px 16px',
        backgroundColor: 'rgba(0, 17, 34, 0.78)',
        backdropFilter: 'blur(10px)',
        border: '1px solid rgba(0, 255, 255, 0.25)',
        borderRadius: 10,
        color: '#cce6ff',
        fontFamily: 'system-ui, -apple-system, sans-serif',
        fontSize: 12,
        lineHeight: 1.5,
        boxShadow: '0 0 18px rgba(0, 255, 255, 0.15)',
        pointerEvents: 'none',
        zIndex: 10,
      }}
    >
      <div style={{
        fontSize: 13,
        fontWeight: 700,
        color: '#00ffff',
        marginBottom: 8,
        letterSpacing: 0.5,
        textTransform: 'uppercase',
      }}>
        {currentLevel.name}
      </div>

      <HudRow label="Status">
        <span style={{ color: statusColor, fontWeight: 600, textTransform: 'capitalize' }}>
          {gameState.gameStatus}
          {gameState.isTimeTraveling ? ' · reversing' : ''}
        </span>
      </HudRow>

      <HudRow label="Turn">
        {gameState.currentTurn}{turnsRemaining === null ? ' / ∞' : ` / ${timeLimit}`}
      </HudRow>

      <HudRow label="Time left">
        {turnsRemaining === null ? '∞ (no limit)' : `${turnsRemaining} turns`}
      </HudRow>

      <HudRow label="Score">{stats.currentScore}</HudRow>

      <HudDivider />

      <HudRow label="Pizzas on map">{pizzas.length}</HudRow>
      <HudRow label="Delivered">{stats.pizzasDelivered}</HudRow>
      <HudRow label="Time-rewind uses">{stats.timeTravelUses}</HudRow>

      <HudDivider />

      <HudRow label="Player at">
        {player ? `(${player.position.q}, ${player.position.r})` : '—'}
      </HudRow>

      <HudRow label="Active effects">
        <span style={{ color: '#7799aa', fontStyle: 'italic' }}>
          none yet
        </span>
      </HudRow>

      <HudRow label="Abilities">
        <span style={{ color: '#7799aa', fontStyle: 'italic' }}>
          {abilityList(abilities)}
        </span>
      </HudRow>
    </div>
  );
};

const HudRow: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
    <span style={{ color: '#7799bb' }}>{label}</span>
    <span style={{ color: '#cce6ff' }}>{children}</span>
  </div>
);

const HudDivider: React.FC = () => (
  <div style={{
    height: 1,
    background: 'linear-gradient(to right, transparent, rgba(0,255,255,0.25), transparent)',
    margin: '8px 0',
  }} />
);

function abilityList(a: {
  canReverse: boolean;
  canRestart: boolean;
  canSpeedUp: boolean;
}): string {
  const enabled = [
    a.canReverse && 'reverse',
    a.canRestart && 'restart',
    a.canSpeedUp && 'speedup',
  ].filter(Boolean);
  return enabled.length === 0 ? 'none unlocked' : enabled.join(', ');
}
