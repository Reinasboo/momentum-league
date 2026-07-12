import express from 'express';
import cors from 'cors';
import { existsSync, readFileSync } from 'node:fs';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ASSOCIATED_TOKEN_PROGRAM_ID,
  TOKEN_2022_PROGRAM_ID,
  TOKEN_PROGRAM_ID,
  getAssociatedTokenAddressSync,
} from '@solana/spl-token';
import { PublicKey } from '@solana/web3.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function loadEnvIntoProcess(filePath) {
  if (!existsSync(filePath)) return;

  const content = readFileSync(filePath, 'utf8');
  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;

    const equalsIndex = trimmed.indexOf('=');
    if (equalsIndex === -1) continue;

    const key = trimmed.slice(0, equalsIndex).trim();
    let value = trimmed.slice(equalsIndex + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }

    if (!process.env[key]) {
      process.env[key] = value;
    }
  }
}

loadEnvIntoProcess(path.join(__dirname, '.env.local'));
loadEnvIntoProcess(path.join(__dirname, '.env.devnet.local'));

const app = express();
const PORT = process.env.PORT || 3001;
const DATA_FILE = path.join(__dirname, 'data', 'rooms.json');
const TXLINE_DEMO_MODE = process.env.TXLINE_DEMO_MODE === 'true';
const TXLINE_API_ORIGIN = process.env.TXLINE_API_ORIGIN || 'https://txline.txodds.com';
const TXLINE_API_BASE_URL = process.env.TXLINE_API_BASE_URL || `${TXLINE_API_ORIGIN}/api`;
const TXLINE_WORLD_CUP_LEAGUE_IDS = (process.env.TXLINE_WORLD_CUP_LEAGUE_IDS || '72')
  .split(',')
  .map((entry) => Number.parseInt(entry.trim(), 10))
  .filter(Number.isFinite);
const TXLINE_DEVNET_API_ORIGIN = 'https://txline-dev.txodds.com';
const TXLINE_DEVNET_API_BASE_URL = `${TXLINE_DEVNET_API_ORIGIN}/api`;
const TXLINE_DEVNET_PROGRAM_ID = new PublicKey('6pW64gN1s2uqjHkn1unFeEjAwJkPGHoppGvS715wyP2J');
const TXLINE_DEVNET_TXL_MINT = new PublicKey('4Zao8ocPhmMgq7PdsYWyxvqySMGx7xb9cMftPMkEokRG');
const TXLINE_DEVNET_USDT_MINT = new PublicKey('ELWTKspHKCnCfCiCiqYw1EDH77k8VCP74dK9qytG2Ujh');

app.use(cors());
app.use(express.json());

function createRoomSeed(hostName) {
  return {
    id: `room-${Date.now()}`,
    name: 'World Cup Live Room',
    hostName,
    createdAt: new Date().toISOString(),
    leaderboard: [
      { id: 'host', name: hostName, wallet: 'connected-wallet', score: 0 }
    ]
  };
}

async function readState() {
  try {
    const raw = await fs.readFile(DATA_FILE, 'utf8');
    return JSON.parse(raw);
  } catch {
    const initialState = { rooms: [] };
    await fs.mkdir(path.dirname(DATA_FILE), { recursive: true });
    await fs.writeFile(DATA_FILE, JSON.stringify(initialState, null, 2));
    return initialState;
  }
}

async function writeState(state) {
  await fs.mkdir(path.dirname(DATA_FILE), { recursive: true });
  await fs.writeFile(DATA_FILE, JSON.stringify(state, null, 2));
}

let cachedGuestJwt = process.env.TXLINE_GUEST_JWT || '';
let lastLiveSnapshot = null;
const replayFrames = [];

function firstDefinedValue(source, keys, fallback = undefined) {
  if (!source) return fallback;

  for (const key of keys) {
    const value = source[key];
    if (value !== undefined && value !== null && value !== '') {
      return value;
    }
  }

  return fallback;
}

function getFixtureList(payload) {
  if (Array.isArray(payload)) return payload;
  if (Array.isArray(payload?.data)) return payload.data;
  if (Array.isArray(payload?.fixtures)) return payload.fixtures;
  if (Array.isArray(payload?.results)) return payload.results;
  return [];
}

function getFixtureId(fixture) {
  return firstDefinedValue(fixture, ['FixtureId', 'fixtureId', 'id', 'fixture_id']);
}

function getFixtureTeams(fixture) {
  const participant1 = firstDefinedValue(fixture, ['Participant1', 'participant1', 'homeTeam', 'home']);
  const participant2 = firstDefinedValue(fixture, ['Participant2', 'participant2', 'awayTeam', 'away']);
  const participant1IsHome = firstDefinedValue(fixture, ['Participant1IsHome', 'participant1IsHome'], true);

  return {
    home: participant1IsHome ? participant1 || 'Home' : participant2 || 'Home',
    away: participant1IsHome ? participant2 || 'Away' : participant1 || 'Away'
  };
}

function parseTimestamp(value) {
  if (!value) return null;
  if (typeof value === 'number') {
    return value > 1_000_000_000_000 ? value : value * 1000;
  }

  if (/^\d+$/.test(String(value))) {
    const numeric = Number(value);
    return numeric > 1_000_000_000_000 ? numeric : numeric * 1000;
  }

  const timestamp = Date.parse(value);
  return Number.isNaN(timestamp) ? null : timestamp;
}

function getFixturePhase(fixture) {
  return String(firstDefinedValue(fixture, ['GamePhase', 'gamePhase', 'GamePhaseId', 'gamePhaseId', 'phase'], ''));
}

function getFixtureLeagueId(fixture) {
  const leagueId = firstDefinedValue(fixture, ['LeagueId', 'leagueId', 'CompetitionId', 'competitionId', 'TournamentId', 'tournamentId'], null);
  const parsed = Number.parseInt(String(leagueId), 10);
  return Number.isFinite(parsed) ? parsed : null;
}

function getFixtureStartTime(fixture) {
  return parseTimestamp(firstDefinedValue(fixture, ['StartTime', 'startTime', 'start_time']));
}

function getFixtureFeedLabel(fixture) {
  const leagueId = getFixtureLeagueId(fixture);
  const leagueName = firstDefinedValue(fixture, ['LeagueName', 'leagueName', 'CompetitionName', 'competitionName', 'TournamentName', 'tournamentName'], '');

  if (TXLINE_WORLD_CUP_LEAGUE_IDS.includes(leagueId)) {
    return leagueName || `World Cup league ${leagueId}`;
  }

  return leagueName || `TxLINE league ${leagueId || 'unknown'}`;
}

function pickFeaturedFixture(fixtures) {
  const list = getFixtureList(fixtures);
  if (!list.length) return null;

  const candidateList = list.filter((fixture) => TXLINE_WORLD_CUP_LEAGUE_IDS.includes(getFixtureLeagueId(fixture)));
  const scopedList = candidateList.length ? candidateList : list;
  const activeFixture = scopedList.find((fixture) => ['H1', 'H2', 'HT', 'ET1', 'ET2', 'PE'].includes(getFixturePhase(fixture)));
  if (activeFixture) return activeFixture;

  const now = Date.now();
  const withStartTimes = scopedList
    .map((fixture) => ({ fixture, startTime: getFixtureStartTime(fixture) }))
    .filter((entry) => entry.startTime);

  const upcomingFixture = withStartTimes
    .filter((entry) => entry.startTime >= now)
    .sort((left, right) => left.startTime - right.startTime)[0]?.fixture;
  if (upcomingFixture) return upcomingFixture;

  const recentPastFixture = withStartTimes
    .filter((entry) => entry.startTime < now)
    .sort((left, right) => right.startTime - left.startTime)[0]?.fixture;
  if (recentPastFixture) return recentPastFixture;

  return scopedList[0];
}

function getFixtureTimingStatus(startTime, phase) {
  if (['H1', 'H2', 'HT', 'ET1', 'ET2', 'PE'].includes(String(phase))) return 'live';
  const parsedStartTime = parseTimestamp(startTime);
  if (!parsedStartTime) return 'unknown';
  return parsedStartTime >= Date.now() ? 'upcoming' : 'past';
}

function formatScoreFromSnapshot(snapshot) {
  const entries = Array.isArray(snapshot) ? snapshot : getFixtureList(snapshot);
  const latest = entries.at(-1) || snapshot || {};

  const homeScore = firstDefinedValue(latest, ['Participant1Score', 'participant1Score', 'HomeScore', 'homeScore', 'score1', 'Goals1', 'participant1Goals'], 0);
  const awayScore = firstDefinedValue(latest, ['Participant2Score', 'participant2Score', 'AwayScore', 'awayScore', 'score2', 'Goals2', 'participant2Goals'], 0);
  const minute = firstDefinedValue(latest, ['Minute', 'minute', 'currentMinute', 'matchMinute'], 0);
  const event = firstDefinedValue(latest, ['Description', 'description', 'EventDescription', 'eventDescription', 'Summary', 'summary'], 'Live score update received');

  return {
    score: `${homeScore} - ${awayScore}`,
    minute,
    lastEvent: event
  };
}

function formatOddsFromSnapshot(snapshot) {
  const entries = Array.isArray(snapshot) ? snapshot : getFixtureList(snapshot);
  const latest = entries.at(-1) || snapshot || {};
  const home = firstDefinedValue(latest, ['Home', 'home', 'HomePrice', 'homePrice', 'participant1Price'], null);
  const draw = firstDefinedValue(latest, ['Draw', 'draw', 'DrawPrice', 'drawPrice'], null);
  const away = firstDefinedValue(latest, ['Away', 'away', 'AwayPrice', 'awayPrice', 'participant2Price'], null);

  if (home || draw || away) {
    return [home, draw, away].filter((value) => value !== null && value !== undefined).join(' / ');
  }

  return firstDefinedValue(latest, ['odds', 'Odds', 'market', 'Market'], 'No odds snapshot');
}

function parseScore(score) {
  const [home, away] = String(score || '0 - 0')
    .split('-')
    .map((part) => Number.parseInt(part.trim(), 10));

  return {
    home: Number.isFinite(home) ? home : 0,
    away: Number.isFinite(away) ? away : 0
  };
}

function parseOddsNumbers(odds) {
  const values = String(odds || '')
    .split('/')
    .map((entry) => Number.parseFloat(entry.trim()))
    .filter(Number.isFinite);

  return {
    home: values[0] || null,
    draw: values[1] || null,
    away: values[2] || null
  };
}

function createMomentumSignal({ home, away, score, minute, phase, odds }) {
  const scoreParts = parseScore(score);
  const oddsParts = parseOddsNumbers(odds);
  const homeEdge = scoreParts.home - scoreParts.away;
  const marketEdge = oddsParts.home && oddsParts.away ? Math.max(-18, Math.min(18, (oddsParts.away - oddsParts.home) * 6)) : 0;
  const timePressure = Number(minute) > 70 ? Math.sign(homeEdge || 1) * 6 : 0;
  const phasePressure = ['H2', 'ET1', 'ET2', 'PE'].includes(String(phase)) ? 4 : 0;
  const rawHome = 50 + homeEdge * 12 + marketEdge + timePressure + phasePressure;
  const homeScore = Math.max(8, Math.min(92, Math.round(rawHome)));
  const awayScore = 100 - homeScore;
  const leader = homeScore >= awayScore ? home : away;
  const label = Math.abs(homeScore - awayScore) < 8 ? 'balanced pressure' : `${leader} momentum`;

  return {
    home: homeScore,
    away: awayScore,
    label,
    drivers: [
      `${scoreParts.home}-${scoreParts.away} scoreline`,
      oddsParts.home ? `${oddsParts.home} / ${oddsParts.draw || '-'} / ${oddsParts.away || '-'} market` : 'odds snapshot pending',
      phase ? `phase ${phase}` : 'fixture phase pending'
    ]
  };
}

function normalizeEventType(label) {
  const value = String(label || '').toLowerCase();
  if (value.includes('goal')) return 'goal';
  if (value.includes('corner')) return 'corner';
  if (value.includes('red')) return 'red-card';
  if (value.includes('yellow')) return 'card';
  if (value.includes('odds') || value.includes('market')) return 'market';
  if (value.includes('half') || value.includes('phase')) return 'phase';
  return 'pressure';
}

function buildEventCards({ match, odds }) {
  const cards = [
    {
      id: `score-${match.fixtureId}`,
      type: normalizeEventType(match.lastEvent),
      title: match.lastEvent,
      detail: `${match.home} ${match.score} ${match.away}`,
      minute: match.minute,
      weight: 'high'
    },
    {
      id: `momentum-${match.fixtureId}`,
      type: 'pressure',
      title: match.momentum.label,
      detail: `${match.home} ${match.momentum.home}% pressure, ${match.away} ${match.momentum.away}%`,
      minute: match.minute,
      weight: 'medium'
    },
    {
      id: `market-${match.fixtureId}`,
      type: 'market',
      title: odds === 'No odds snapshot' ? 'Market pending' : 'Market snapshot',
      detail: odds,
      minute: match.minute,
      weight: odds === 'No odds snapshot' ? 'low' : 'medium'
    }
  ];

  return cards;
}

function buildHiLoRound(currentMatch) {
  const previousValue = lastLiveSnapshot?.momentum?.home ?? 50;
  const currentValue = currentMatch.momentum.home;

  return {
    id: `hi-lo-${currentMatch.fixtureId}-${Date.now()}`,
    stat: `${currentMatch.home} momentum`,
    prompt: `Will ${currentMatch.home}'s pressure read higher or lower than the last captured frame?`,
    previousValue,
    currentValue,
    unit: '%',
    options: ['higher', 'lower']
  };
}

function captureReplayFrame(snapshot) {
  const frame = {
    id: `frame-${snapshot.fixtureId}-${Date.now()}`,
    capturedAt: snapshot.lastUpdatedAt,
    minute: snapshot.minute,
    score: snapshot.score,
    title: snapshot.lastEvent,
    momentum: snapshot.momentum,
    odds: snapshot.odds
  };

  const duplicate = replayFrames.at(-1);
  if (!duplicate || duplicate.score !== frame.score || duplicate.title !== frame.title || duplicate.momentum.home !== frame.momentum.home) {
    replayFrames.push(frame);
  }

  if (replayFrames.length > 24) replayFrames.shift();
}

function buildTimeline(events) {
  return events.map((event, index) => ({
    id: `${event.id}-${index}`,
    minute: event.minute,
    type: event.type,
    title: event.title,
    detail: event.detail
  }));
}

async function fetchLiveProduct() {
  const match = await fetchTxlineMatch();
  const hiLo = buildHiLoRound(match);
  const events = buildEventCards({ match, odds: match.odds });
  const timeline = buildTimeline(events);

  const liveProduct = {
    ...match,
    events,
    timeline,
    hiLo,
    replay: replayFrames,
    lastUpdatedAt: new Date().toISOString()
  };

  captureReplayFrame(liveProduct);
  lastLiveSnapshot = liveProduct;
  return liveProduct;
}

function scoreHiLo(choice, previousValue, currentValue) {
  const normalizedChoice = String(choice || '').toLowerCase();
  if (!['higher', 'lower'].includes(normalizedChoice)) return { correct: false, points: 0 };
  const actual = currentValue >= previousValue ? 'higher' : 'lower';
  const correct = normalizedChoice === actual;
  return { correct, actual, points: correct ? 90 + Math.abs(currentValue - previousValue) : 15 };
}

function upsertLeaderboardPlayer(room, { playerName, wallet }) {
  const name = playerName || 'Fan';
  let player = room.leaderboard.find((entry) => entry.wallet === wallet || entry.name === name);
  if (!player) {
    player = {
      id: `player-${Date.now()}`,
      name,
      wallet: wallet || 'wallet',
      score: 0,
      predictions: 0,
      correct: 0,
      penaltyGoals: 0,
      streak: 0
    };
    room.leaderboard.push(player);
  }

  player.predictions = player.predictions || 0;
  player.correct = player.correct || 0;
  player.penaltyGoals = player.penaltyGoals || 0;
  player.streak = player.streak || 0;
  return player;
}

function parseLeagueList(value) {
  if (Array.isArray(value)) {
    return value.map((entry) => Number.parseInt(String(entry), 10)).filter(Number.isFinite);
  }

  if (typeof value !== 'string') {
    return [];
  }

  return value
    .split(',')
    .map((entry) => Number.parseInt(entry.trim(), 10))
    .filter(Number.isFinite);
}

function createDevnetActivationPlan({ walletPublicKey, serviceLevelId, weeks, leagues }) {
  const wallet = new PublicKey(walletPublicKey);
  const [tokenTreasuryPda] = PublicKey.findProgramAddressSync(
    [Buffer.from('token_treasury_v2')],
    TXLINE_DEVNET_PROGRAM_ID
  );
  const [pricingMatrixPda] = PublicKey.findProgramAddressSync(
    [Buffer.from('pricing_matrix')],
    TXLINE_DEVNET_PROGRAM_ID
  );
  const [usdtTreasuryPda] = PublicKey.findProgramAddressSync(
    [Buffer.from('usdt_treasury')],
    TXLINE_DEVNET_PROGRAM_ID
  );
  const [faucetTrackerPda] = PublicKey.findProgramAddressSync(
    [Buffer.from('faucet_tracker')],
    TXLINE_DEVNET_PROGRAM_ID
  );

  const userTokenAccount = getAssociatedTokenAddressSync(
    TXLINE_DEVNET_TXL_MINT,
    wallet,
    false,
    TOKEN_2022_PROGRAM_ID,
    ASSOCIATED_TOKEN_PROGRAM_ID
  );

  const userUsdtAta = getAssociatedTokenAddressSync(
    TXLINE_DEVNET_USDT_MINT,
    wallet,
    false,
    TOKEN_PROGRAM_ID,
    ASSOCIATED_TOKEN_PROGRAM_ID
  );

  const tokenTreasuryVault = getAssociatedTokenAddressSync(
    TXLINE_DEVNET_TXL_MINT,
    tokenTreasuryPda,
    true,
    TOKEN_2022_PROGRAM_ID,
    ASSOCIATED_TOKEN_PROGRAM_ID
  );

  return {
    network: 'devnet',
    apiOrigin: TXLINE_DEVNET_API_ORIGIN,
    apiBaseUrl: TXLINE_DEVNET_API_BASE_URL,
    programId: TXLINE_DEVNET_PROGRAM_ID.toBase58(),
    txlTokenMint: TXLINE_DEVNET_TXL_MINT.toBase58(),
    usdtMint: TXLINE_DEVNET_USDT_MINT.toBase58(),
    walletPublicKey: wallet.toBase58(),
    serviceLevelId,
    weeks,
    leagues,
    scriptCommand: 'npm run txline:devnet:activate',
    envFile: '.env.devnet.local',
    endpoints: {
      guestJwt: `${TXLINE_DEVNET_API_ORIGIN}/auth/guest/start`,
      activateToken: `${TXLINE_DEVNET_API_BASE_URL}/token/activate`,
    },
    accounts: {
      pricingMatrixPda: pricingMatrixPda.toBase58(),
      tokenTreasuryPda: tokenTreasuryPda.toBase58(),
      tokenTreasuryVault: tokenTreasuryVault.toBase58(),
      usdtTreasuryPda: usdtTreasuryPda.toBase58(),
      faucetTrackerPda: faucetTrackerPda.toBase58(),
      userTokenAccount: userTokenAccount.toBase58(),
      userUsdtAta: userUsdtAta.toBase58(),
    },
    activationMessageTemplate: `\${txSig}:${leagues.join(',')}:\${guestJwt}`,
  };
}

async function getGuestJwt() {
  if (cachedGuestJwt) return cachedGuestJwt;

  const response = await fetch(`${TXLINE_API_ORIGIN}/auth/guest/start`, { method: 'POST' });
  if (!response.ok) {
    throw new Error(`TxLINE guest session failed with ${response.status}`);
  }

  const payload = await response.json();
  if (!payload?.token) {
    throw new Error('TxLINE guest session did not return a token');
  }

  cachedGuestJwt = payload.token;
  return cachedGuestJwt;
}

async function txlineRequest(path, { query = {}, method = 'GET' } = {}) {
  if (!process.env.TXLINE_API_TOKEN && !cachedGuestJwt) {
    throw new Error('TxLINE API token is not active yet. Fund the activation wallet, run npm run txline:devnet:activate, and restart the backend.');
  }

  const guestJwt = await getGuestJwt();
  const url = new URL(`${TXLINE_API_BASE_URL}${path}`);

  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== null && value !== '') {
      url.searchParams.set(key, String(value));
    }
  }

  const headers = {
    Accept: 'application/json',
    Authorization: `Bearer ${guestJwt}`
  };

  if (process.env.TXLINE_API_TOKEN) {
    headers['X-Api-Token'] = process.env.TXLINE_API_TOKEN;
  }

  const response = await fetch(url, { method, headers });
  if (!response.ok) {
    const body = await response.text().catch(() => '');
    throw new Error(`TxLINE ${path} failed with ${response.status}${body ? `: ${body.slice(0, 240)}` : ''}`);
  }

  return response.json();
}

async function fetchTxlineMatch() {
  const fixturesPayload = await txlineRequest('/fixtures/snapshot');
  const fixture = pickFeaturedFixture(fixturesPayload);

  if (!fixture) {
    throw new Error('TxLINE fixtures snapshot returned no fixtures');
  }

  const fixtureId = getFixtureId(fixture);
  if (!fixtureId) {
    throw new Error('TxLINE fixture snapshot is missing a fixture ID');
  }

  const { home, away } = getFixtureTeams(fixture);
  const startTime = firstDefinedValue(fixture, ['StartTime', 'startTime', 'start_time']);
  const phase = getFixturePhase(fixture);
  const leagueId = getFixtureLeagueId(fixture);
  const feedLabel = getFixtureFeedLabel(fixture);
  const timingStatus = getFixtureTimingStatus(startTime, phase);
  const scoresPayload = await txlineRequest(`/scores/snapshot/${fixtureId}`, { query: { asOf: Date.now() } });
  const oddsPayload = await txlineRequest(`/odds/snapshot/${fixtureId}`);
  const scoreData = formatScoreFromSnapshot(scoresPayload);
  const odds = formatOddsFromSnapshot(oddsPayload);
  const baseMatch = {
    home,
    away,
    minute: scoreData.minute,
    score: scoreData.score,
    lastEvent: scoreData.lastEvent,
    odds,
    phase,
    leagueId,
    feedLabel,
    timingStatus,
    fixtureId,
    startTime
  };

  return {
    ...baseMatch,
    momentum: createMomentumSignal(baseMatch),
    source: 'txline',
    mode: 'live',
    endpoint: `${TXLINE_API_BASE_URL}/fixtures/snapshot`,
    lastUpdatedAt: new Date().toISOString()
  };
}

app.get('/api/health', (_req, res) => res.json({
  ok: true,
  service: 'momentum-league-backend',
    txline: {
      apiBaseUrl: TXLINE_API_BASE_URL,
      hasGuestJwt: Boolean(cachedGuestJwt),
      hasApiToken: Boolean(process.env.TXLINE_API_TOKEN),
      demoMode: TXLINE_DEMO_MODE,
      worldCupLeagueIds: TXLINE_WORLD_CUP_LEAGUE_IDS
    }
}));

app.post('/api/admin/txline/devnet/plan', (req, res) => {
  try {
    const walletPublicKey = firstDefinedValue(req.body, ['walletPublicKey', 'wallet', 'pubkey']);
    if (!walletPublicKey) {
      return res.status(400).json({ error: 'walletPublicKey is required' });
    }

    const serviceLevelId = Number.parseInt(String(firstDefinedValue(req.body, ['serviceLevelId'], 1)), 10);
    const weeks = Number.parseInt(String(firstDefinedValue(req.body, ['weeks'], 4)), 10);
    const leagues = parseLeagueList(firstDefinedValue(req.body, ['leagues'], []));

    const plan = createDevnetActivationPlan({
      walletPublicKey,
      serviceLevelId,
      weeks,
      leagues,
    });

    return res.json({
      ...plan,
      note: 'This preview path is wired for builders/admins. Run the local activation script to request faucet funds, subscribe, and activate a token.',
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Invalid devnet activation request';
    return res.status(400).json({ error: message });
  }
});

app.get('/api/match', async (_req, res) => {
  try {
    const match = await fetchTxlineMatch();
    return res.json(match);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'TxLINE live data is unavailable.';
    return res.status(503).json({
      error: message,
      mode: 'live-required',
      apiBaseUrl: TXLINE_API_BASE_URL,
      needsActivation: !process.env.TXLINE_API_TOKEN,
      demoMode: TXLINE_DEMO_MODE
    });
  }
});

app.get('/api/live', async (_req, res) => {
  try {
    const liveProduct = await fetchLiveProduct();
    return res.json(liveProduct);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'TxLINE live data is unavailable.';
    return res.status(503).json({
      error: message,
      mode: 'live-required',
      apiBaseUrl: TXLINE_API_BASE_URL,
      needsActivation: !process.env.TXLINE_API_TOKEN,
      demoMode: TXLINE_DEMO_MODE
    });
  }
});

app.get('/api/live/events', async (_req, res) => {
  try {
    const liveProduct = await fetchLiveProduct();
    return res.json({ events: liveProduct.events });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'TxLINE live events are unavailable.';
    return res.status(503).json({ error: message, events: [] });
  }
});

app.get('/api/live/timeline', async (_req, res) => {
  try {
    const liveProduct = await fetchLiveProduct();
    return res.json({ timeline: liveProduct.timeline });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'TxLINE live timeline is unavailable.';
    return res.status(503).json({ error: message, timeline: [] });
  }
});

app.get('/api/live/replay', (_req, res) => {
  res.json({
    source: 'captured-txline-snapshots',
    frames: replayFrames,
    available: replayFrames.length > 0
  });
});

app.get('/api/rooms', async (_req, res) => {
  const state = await readState();
  res.json({ rooms: state.rooms });
});

app.post('/api/rooms', async (req, res) => {
  const state = await readState();
  const room = createRoomSeed(req.body?.hostName || 'Fan');
  room.name = req.body?.name || room.name;
  state.rooms.unshift(room);
  await writeState(state);
  res.status(201).json({ room });
});

app.get('/api/rooms/:roomId', async (req, res) => {
  const state = await readState();
  const room = state.rooms.find((entry) => entry.id === req.params.roomId);
  if (!room) return res.status(404).json({ error: 'Room not found' });
  res.json({ room });
});

app.get('/api/rooms/:roomId/invite', async (req, res) => {
  const state = await readState();
  const room = state.rooms.find((entry) => entry.id === req.params.roomId);
  if (!room) return res.status(404).json({ error: 'Room not found' });
  const origin = process.env.APP_ORIGIN || 'http://localhost:5173';
  res.json({
    roomId: room.id,
    roomName: room.name,
    inviteUrl: `${origin}/?room=${encodeURIComponent(room.id)}`,
    copy: `Join ${room.name} on Momentum League`
  });
});

app.post('/api/rooms/:roomId/predictions', async (req, res) => {
  const state = await readState();
  const room = state.rooms.find((entry) => entry.id === req.params.roomId);
  if (!room) return res.status(404).json({ error: 'Room not found' });

  const playerName = req.body?.playerName || 'Fan';
  const selection = req.body?.selection || 'goal';
  const liveProduct = lastLiveSnapshot || await fetchLiveProduct();
  const latestType = req.body?.correctSelection || normalizeEventType(liveProduct.lastEvent);
  const correct = selection === latestType;
  const points = correct ? 120 : 20;
  const player = upsertLeaderboardPlayer(room, { playerName, wallet: req.body?.wallet });

  player.score += points;
  player.predictions += 1;
  player.correct += correct ? 1 : 0;
  player.streak = correct ? player.streak + 1 : 0;
  room.leaderboard.sort((a, b) => b.score - a.score);
  await writeState(state);

  res.json({
    message: correct ? 'Perfect read. The live event matched your call.' : `Close read. The live frame registered ${latestType}.`,
    points,
    correct,
    actual: latestType,
    room
  });
});

app.post('/api/rooms/:roomId/hi-lo', async (req, res) => {
  const state = await readState();
  const room = state.rooms.find((entry) => entry.id === req.params.roomId);
  if (!room) return res.status(404).json({ error: 'Room not found' });

  const liveProduct = lastLiveSnapshot || await fetchLiveProduct();
  const previousValue = Number(req.body?.previousValue ?? liveProduct.hiLo.previousValue);
  const currentValue = Number(req.body?.currentValue ?? liveProduct.hiLo.currentValue);
  const result = scoreHiLo(req.body?.choice, previousValue, currentValue);
  const player = upsertLeaderboardPlayer(room, { playerName: req.body?.playerName, wallet: req.body?.wallet });

  player.score += result.points;
  player.predictions += 1;
  player.correct += result.correct ? 1 : 0;
  player.streak = result.correct ? player.streak + 1 : 0;
  room.leaderboard.sort((a, b) => b.score - a.score);
  await writeState(state);

  res.json({
    ...result,
    message: result.correct ? 'Sharp read. You caught the pressure move.' : `The pressure moved ${result.actual}.`,
    room
  });
});

app.get('/api/leaderboard', async (req, res) => {
  const state = await readState();
  const roomId = req.query.roomId;
  const room = state.rooms.find((entry) => entry.id === roomId) || state.rooms[0];
  res.json({ roomId: room?.id, leaderboard: room?.leaderboard || [] });
});

app.listen(PORT, () => {
  console.log(`Momentum League backend listening on port ${PORT}`);
});
