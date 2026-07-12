import { describe, expect, it } from 'vitest';
import { scorePrediction, formatAddress, sortLeaderboard, getConnectionButtonLabel } from './gameLogic';

describe('gameLogic', () => {
  it('awards points for a correct answer', () => {
    expect(scorePrediction('goal', 'goal', 12)).toBe(132);
  });

  it('returns zero for a wrong answer', () => {
    expect(scorePrediction('goal', 'red-card', 12)).toBe(0);
  });

  it('formats wallet addresses for display', () => {
    expect(formatAddress('7x9abc1234567890')).toBe('7x9a…7890');
  });

  it('sorts leaderboard by score', () => {
    const leaderboard = [{ name: 'A', score: 120 }, { name: 'B', score: 200 }];
    expect(sortLeaderboard(leaderboard)[0].name).toBe('B');
  });

  it('shows a connect prompt when a wallet provider is available', () => {
    expect(getConnectionButtonLabel({ connected: false, walletAddress: '', providerAvailable: true, connecting: false })).toBe('Sign in with Solana');
  });

  it('shows the connected wallet label once a wallet is linked', () => {
    expect(getConnectionButtonLabel({ connected: true, walletAddress: '7x9abc1234567890', providerAvailable: true, connecting: false })).toBe('Signed in • 7x9a…7890');
  });
});
