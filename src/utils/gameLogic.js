export function scorePrediction(selectedOption, correctOption, timeLeft) {
  if (selectedOption === correctOption) {
    return 100 + Math.max(0, timeLeft) + 20;
  }

  return 0;
}

export function formatAddress(address) {
  if (!address) return 'Guest';
  return `${address.slice(0, 4)}…${address.slice(-4)}`;
}

export function sortLeaderboard(players) {
  return [...players].sort((a, b) => b.score - a.score);
}

export function getConnectionButtonLabel({ connected, walletAddress, providerAvailable, connecting }) {
  if (connecting) return 'Connecting…';
  if (connected && walletAddress) return `Signed in • ${formatAddress(walletAddress)}`;
  if (providerAvailable) return 'Sign in with Solana';
  return 'Install a Solana wallet';
}
