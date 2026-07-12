export function scorePrediction(selectedOption, correctOption, timeLeft) {
  if (selectedOption === correctOption) {
    return 100 + Math.max(0, timeLeft) + 20;
  }

  return 0;
}

export function formatAddress(address) {
  if (!address) return 'Guest';
  return `${address.slice(0, 4)}...${address.slice(-4)}`;
}

export function sortLeaderboard(players) {
  return [...players].sort((a, b) => b.score - a.score);
}

export function getConnectionButtonLabel({ connected, walletAddress, providerAvailable, connecting }) {
  if (connecting) return 'Connecting...';
  if (connected && walletAddress) return `Signed in - ${formatAddress(walletAddress)}`;
  if (providerAvailable) return 'Sign in with Solana';
  return 'Install a Solana wallet';
}

export function scoreHiLoPrediction(choice, previousValue, currentValue) {
  const normalizedChoice = String(choice || '').toLowerCase();
  if (!['higher', 'lower'].includes(normalizedChoice)) {
    return { correct: false, actual: 'invalid', points: 0 };
  }

  const actual = Number(currentValue) >= Number(previousValue) ? 'higher' : 'lower';
  const correct = normalizedChoice === actual;

  return {
    correct,
    actual,
    points: correct ? 90 + Math.abs(Number(currentValue) - Number(previousValue)) : 15
  };
}

export function normalizeEventType(label) {
  const value = String(label || '').toLowerCase();
  if (value.includes('goal')) return 'goal';
  if (value.includes('corner')) return 'corner';
  if (value.includes('red')) return 'red-card';
  if (value.includes('yellow')) return 'card';
  if (value.includes('odds') || value.includes('market')) return 'market';
  if (value.includes('phase') || value.includes('half')) return 'phase';
  return 'pressure';
}

export function calculateMomentum({ homeScore = 0, awayScore = 0, homeOdds = null, awayOdds = null, minute = 0 }) {
  const scoreEdge = Number(homeScore) - Number(awayScore);
  const marketEdge = homeOdds && awayOdds ? Math.max(-18, Math.min(18, (Number(awayOdds) - Number(homeOdds)) * 6)) : 0;
  const latePressure = Number(minute) > 70 ? Math.sign(scoreEdge || 1) * 6 : 0;
  const home = Math.max(8, Math.min(92, Math.round(50 + scoreEdge * 12 + marketEdge + latePressure)));

  return {
    home,
    away: 100 - home
  };
}
