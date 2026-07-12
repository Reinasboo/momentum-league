import { describe, expect, it } from 'vitest';
import {
  calculateMomentum,
  formatAddress,
  getConnectionButtonLabel,
  normalizeEventType,
  scoreHiLoPrediction,
  scorePrediction,
  sortLeaderboard
} from './gameLogic';

describe('gameLogic', () => {
  it('awards points for a correct answer', () => {
    expect(scorePrediction('goal', 'goal', 12)).toBe(132);
  });

  it('returns zero for a wrong answer', () => {
    expect(scorePrediction('goal', 'red-card', 12)).toBe(0);
  });

  it('formats wallet addresses for display', () => {
    expect(formatAddress('7x9abc1234567890')).toBe('7x9a...7890');
  });

  it('sorts leaderboard by score', () => {
    const leaderboard = [{ name: 'A', score: 120 }, { name: 'B', score: 200 }];
    expect(sortLeaderboard(leaderboard)[0].name).toBe('B');
  });

  it('shows a connect prompt when a wallet provider is available', () => {
    expect(getConnectionButtonLabel({ connected: false, walletAddress: '', providerAvailable: true, connecting: false })).toBe('Sign in with Solana');
  });

  it('shows the connected wallet label once a wallet is linked', () => {
    expect(getConnectionButtonLabel({ connected: true, walletAddress: '7x9abc1234567890', providerAvailable: true, connecting: false })).toBe('Signed in - 7x9a...7890');
  });

  it('scores a higher/lower prediction against the next live stat frame', () => {
    expect(scoreHiLoPrediction('higher', 48, 57)).toEqual({ correct: true, actual: 'higher', points: 99 });
    expect(scoreHiLoPrediction('lower', 48, 57)).toEqual({ correct: false, actual: 'higher', points: 15 });
  });

  it('normalizes live event labels into game-safe event types', () => {
    expect(normalizeEventType('Home goal confirmed')).toBe('goal');
    expect(normalizeEventType('Market odds moved')).toBe('market');
    expect(normalizeEventType('No clear event')).toBe('pressure');
  });

  it('calculates bounded momentum from score, market, and time pressure', () => {
    expect(calculateMomentum({ homeScore: 2, awayScore: 1, homeOdds: 1.8, awayOdds: 4.2, minute: 74 })).toEqual({ home: 82, away: 18 });
  });
});
