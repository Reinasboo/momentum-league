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
const TXLINE_KNOWN_PARTICIPANTS = new Map(Object.entries({
  1144: 'India',
  1215: 'Myanmar',
  1378: 'Vietnam',
  1489: 'Argentina',
  1519: 'Australia',
  1634: 'Brazil',
  1888: 'England',
  1999: 'France',
  3021: 'Spain'
}));
const TXLINE_SCORE_HISTORY_INTERVALS = (process.env.TXLINE_SCORE_HISTORY_INTERVALS || '60,30,15,5')
  .split(',')
  .map((entry) => Number.parseInt(entry.trim(), 10))
  .filter(Number.isFinite);
const TXLINE_HISTORY_LOOKBACK_HOURS = Number.parseInt(process.env.TXLINE_HISTORY_LOOKBACK_HOURS || '120', 10);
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
const scoreUpdateCache = new Map();
let historicalFixtureCache = null;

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
  if (Array.isArray(payload?.updates)) return payload.updates;
  if (Array.isArray(payload?.items)) return payload.items;
  return [];
}

function flattenObjects(value, output = []) {
  if (!value) return output;
  if (Array.isArray(value)) {
    for (const entry of value) flattenObjects(entry, output);
    return output;
  }
  if (typeof value !== 'object') return output;

  output.push(value);
  for (const nested of Object.values(value)) {
    if (nested && typeof nested === 'object') {
      flattenObjects(nested, output);
    }
  }
  return output;
}

function getFixtureId(fixture) {
  return firstDefinedValue(fixture, ['FixtureId', 'fixtureId', 'id', 'fixture_id']);
}

function getParticipantId(fixture, side) {
  return firstDefinedValue(fixture, [
    `Participant${side}Id`,
    `participant${side}Id`,
    `participant_${side}_id`,
    side === 1 ? 'homeTeamId' : 'awayTeamId',
    side === 1 ? 'homeId' : 'awayId'
  ]);
}

function looksLikeParticipantPlaceholder(value) {
  return /^participant\s+\d+$/i.test(String(value || '').trim());
}

function buildParticipantNameMap(fixturesPayload) {
  const participantNames = new Map(TXLINE_KNOWN_PARTICIPANTS);

  for (const fixture of getFixtureList(fixturesPayload)) {
    for (const side of [1, 2]) {
      const id = getParticipantId(fixture, side);
      const name = firstDefinedValue(fixture, [
        `Participant${side}`,
        `participant${side}`,
        side === 1 ? 'homeTeam' : 'awayTeam',
        side === 1 ? 'home' : 'away'
      ]);

      if (id && name && !looksLikeParticipantPlaceholder(name)) {
        participantNames.set(String(id), String(name));
      }
    }
  }

  return participantNames;
}

function resolveParticipantName(source, side, participantNameMap = new Map(), fallback = 'World Cup country') {
  const explicitName = firstDefinedValue(source, [
    `Participant${side}`,
    `participant${side}`,
    side === 1 ? 'homeTeam' : 'awayTeam',
    side === 1 ? 'home' : 'away'
  ]);

  if (explicitName && !looksLikeParticipantPlaceholder(explicitName)) {
    return String(explicitName);
  }

  const id = getParticipantId(source, side);
  if (id) {
    return participantNameMap.get(String(id)) || TXLINE_KNOWN_PARTICIPANTS.get(String(id)) || fallback;
  }

  return fallback;
}

function hasResolvedParticipantName(source, side, participantNameMap = new Map()) {
  const explicitName = firstDefinedValue(source, [
    `Participant${side}`,
    `participant${side}`,
    side === 1 ? 'homeTeam' : 'awayTeam',
    side === 1 ? 'home' : 'away'
  ]);

  if (explicitName && !looksLikeParticipantPlaceholder(explicitName)) return true;

  const id = getParticipantId(source, side);
  return Boolean(id && (participantNameMap.has(String(id)) || TXLINE_KNOWN_PARTICIPANTS.has(String(id))));
}

function getFixtureTeams(fixture) {
  const participant1 = resolveParticipantName(fixture, 1, TXLINE_KNOWN_PARTICIPANTS, 'Home');
  const participant2 = resolveParticipantName(fixture, 2, TXLINE_KNOWN_PARTICIPANTS, 'Away');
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
  const activeFixture = scopedList.find((fixture) => getFixtureTimingStatus(getFixtureStartTime(fixture), getFixturePhase(fixture)) === 'live');
  if (activeFixture) return activeFixture;

  const now = Date.now();
  const withStartTimes = scopedList
    .map((fixture) => ({ fixture, startTime: getFixtureStartTime(fixture) }))
    .filter((entry) => entry.startTime);

  const todayFixture = withStartTimes
    .filter((entry) => isToday(entry.startTime))
    .sort((left, right) => left.startTime - right.startTime)[0]?.fixture;
  if (todayFixture) return todayFixture;

  const recentPastFixture = withStartTimes
    .filter((entry) => entry.startTime < now)
    .sort((left, right) => right.startTime - left.startTime)[0]?.fixture;
  if (recentPastFixture) return recentPastFixture;

  const upcomingFixture = withStartTimes
    .filter((entry) => entry.startTime >= now)
    .sort((left, right) => left.startTime - right.startTime)[0]?.fixture;
  if (upcomingFixture) return upcomingFixture;

  return scopedList[0];
}

function isToday(timestamp) {
  const parsedTimestamp = parseTimestamp(timestamp);
  if (!parsedTimestamp) return false;

  const now = new Date();
  const date = new Date(parsedTimestamp);
  return (
    date.getFullYear() === now.getFullYear()
    && date.getMonth() === now.getMonth()
    && date.getDate() === now.getDate()
  );
}

function getFixtureTimingStatus(startTime, phase) {
  const normalizedPhase = String(phase || '').toUpperCase();
  if (['H1', 'H2', 'HT', 'ET1', 'ET2', 'PE', 'LIVE', 'INPLAY', 'IN_PLAY'].includes(normalizedPhase)) return 'live';
  if (['FT', 'AET', 'FT_PEN', 'FINISHED', 'FINAL', 'ENDED', 'CLOSED', 'RESULT'].includes(normalizedPhase)) return 'past';
  const parsedStartTime = parseTimestamp(startTime);
  if (!parsedStartTime) return 'unknown';
  return parsedStartTime >= Date.now() ? 'upcoming' : 'past';
}

function parseScoreNumber(value) {
  if (value === undefined || value === null || value === '') return null;
  const parsed = Number.parseInt(String(value), 10);
  return Number.isFinite(parsed) ? parsed : null;
}

function getEventTimestamp(entry) {
  return parseTimestamp(firstDefinedValue(entry, [
    'Timestamp',
    'timestamp',
    'CreatedAt',
    'createdAt',
    'UpdatedAt',
    'updatedAt',
    'TimeStamp',
    'LastUpdate',
    'lastUpdate'
  ]));
}

function scoreCandidateFromEntry(entry) {
  const stats = entry?.Stats || entry?.stats || {};
  const homeScore = parseScoreNumber(firstDefinedValue(entry, [
    'Participant1Score',
    'participant1Score',
    'Participant1Goals',
    'participant1Goals',
    'HomeScore',
    'homeScore',
    'home_score',
    'score1',
    'Score1',
    'Goals1',
    'homeGoals',
    'HomeGoals'
  ], firstDefinedValue(stats, ['1', 1], null)));
  const awayScore = parseScoreNumber(firstDefinedValue(entry, [
    'Participant2Score',
    'participant2Score',
    'Participant2Goals',
    'participant2Goals',
    'AwayScore',
    'awayScore',
    'away_score',
    'score2',
    'Score2',
    'Goals2',
    'awayGoals',
    'AwayGoals'
  ], firstDefinedValue(stats, ['2', 2], null)));

  if (homeScore === null || awayScore === null) return null;

  const clockSeconds = Number.parseInt(String(firstDefinedValue(entry?.Clock || entry?.clock, ['Seconds', 'seconds'], '')), 10);
  const minuteFromClock = Number.isFinite(clockSeconds) ? Math.floor(clockSeconds / 60) : null;
  const minute = firstDefinedValue(entry, ['Minute', 'minute', 'currentMinute', 'matchMinute', 'GameMinute', 'gameMinute'], minuteFromClock || 0);
  const event = firstDefinedValue(entry, [
    'Description',
    'description',
    'EventDescription',
    'eventDescription',
    'Summary',
    'summary',
    'Action',
    'action',
    'Type',
    'type',
    'UpdateType',
    'updateType'
  ], 'Score update received');

  return {
    homeScore,
    awayScore,
    minute,
    lastEvent: String(event).replaceAll('_', ' '),
    timestamp: getEventTimestamp(entry) || 0
  };
}

function getScoreDataFromPayload(payload, { fixtureId, source }) {
  const candidates = flattenObjects(payload)
    .filter((entry) => {
      const entryFixtureId = getFixtureId(entry);
      return !entryFixtureId || String(entryFixtureId) === String(fixtureId);
    })
    .map(scoreCandidateFromEntry)
    .filter(Boolean)
    .sort((left, right) => {
      const leftMinute = Number.parseInt(String(left.minute), 10) || 0;
      const rightMinute = Number.parseInt(String(right.minute), 10) || 0;
      return (right.timestamp - left.timestamp) || (rightMinute - leftMinute);
    });

  const latest = candidates[0];
  if (!latest) return null;

  return {
    score: `${latest.homeScore} - ${latest.awayScore}`,
    minute: latest.minute,
    lastEvent: latest.lastEvent,
    scoreSource: source,
    scoreUpdatedAt: latest.timestamp ? new Date(latest.timestamp).toISOString() : null
  };
}

function getScoreDataFromFixture(fixture) {
  const candidate = scoreCandidateFromEntry(fixture);
  if (!candidate) return null;

  return {
    score: `${candidate.homeScore} - ${candidate.awayScore}`,
    minute: candidate.minute,
    lastEvent: candidate.lastEvent || 'Fixture score received',
    scoreSource: 'fixture',
    scoreUpdatedAt: candidate.timestamp ? new Date(candidate.timestamp).toISOString() : null
  };
}

function buildEmptyScoreData(timingStatus) {
  return {
    score: '0 - 0',
    minute: timingStatus === 'upcoming' ? 0 : 90,
    lastEvent: timingStatus === 'upcoming' ? 'Fixture scheduled' : 'Score data pending',
    scoreSource: 'empty',
    scoreUpdatedAt: null
  };
}

function getHistoricalScoreWindows(startTime) {
  const parsedStartTime = parseTimestamp(startTime);
  if (!parsedStartTime) return [];

  const windows = [];
  const startDate = new Date(parsedStartTime);
  for (const offsetHours of [0, 1, 2, 3]) {
    const windowDate = new Date(startDate.getTime() + offsetHours * 60 * 60 * 1000);
    const epochDay = Math.floor(windowDate.getTime() / 86_400_000);
    const hour = windowDate.getUTCHours();
    for (const interval of TXLINE_SCORE_HISTORY_INTERVALS) {
      windows.push({ epochDay, hour, interval });
    }
  }

  return windows;
}

async function optionalTxlineRequest(path, options) {
  try {
    return await txlineRequest(path, options);
  } catch (error) {
    return null;
  }
}

async function fetchRecentHistoricalScoreUpdates() {
  const updates = [];
  const now = Date.now();
  const lookbackHours = Number.isFinite(TXLINE_HISTORY_LOOKBACK_HOURS) ? TXLINE_HISTORY_LOOKBACK_HOURS : 120;
  const interval = TXLINE_SCORE_HISTORY_INTERVALS[0] || 60;

  const windows = Array.from({ length: lookbackHours }, (_, hourOffset) => {
    const date = new Date(now - hourOffset * 60 * 60 * 1000);
    return {
      epochDay: Math.floor(date.getTime() / 86_400_000),
      hour: date.getUTCHours(),
      interval
    };
  });

  const seenFixtures = new Set();
  for (let index = 0; index < windows.length; index += 12) {
    const batch = windows.slice(index, index + 12);
    const payloads = await Promise.all(batch.map((window) => (
      optionalTxlineRequest(`/scores/updates/${window.epochDay}/${window.hour}/${window.interval}`)
    )));

    for (const payload of payloads) {
      if (!payload) continue;
      const rows = flattenObjects(payload);
      updates.push(...rows);
      for (const row of rows) {
        const fixtureId = getFixtureId(row);
        if (fixtureId) seenFixtures.add(String(fixtureId));
      }
    }

    if (seenFixtures.size >= 4) break;
  }

  return updates;
}

function hydrateHistoricalFixtureNames(fixtures, participantNameMap = new Map()) {
  return fixtures.map((fixture) => {
    const participant1 = resolveParticipantName(fixture, 1, participantNameMap);
    const participant2 = resolveParticipantName(fixture, 2, participantNameMap);
    const participant1IsHome = firstDefinedValue(fixture, ['Participant1IsHome', 'participant1IsHome'], true);

    return {
      ...fixture,
      Participant1: participant1,
      Participant2: participant2,
      home: participant1IsHome ? participant1 : participant2,
      away: participant1IsHome ? participant2 : participant1
    };
  });
}

async function buildHistoricalFixtureSummaries(existingFixtureIds = new Set(), participantNameMap = new Map()) {
  if (historicalFixtureCache && Date.now() - historicalFixtureCache.cachedAt < 120_000) {
    return hydrateHistoricalFixtureNames(historicalFixtureCache.fixtures, participantNameMap)
      .filter((fixture) => !existingFixtureIds.has(String(fixture.fixtureId)));
  }

  const updates = await fetchRecentHistoricalScoreUpdates();
  const byFixture = new Map();

  for (const update of updates) {
    const fixtureId = getFixtureId(update);
    if (!fixtureId || existingFixtureIds.has(String(fixtureId))) continue;
    if (!hasResolvedParticipantName(update, 1, participantNameMap) || !hasResolvedParticipantName(update, 2, participantNameMap)) continue;

    const score = scoreCandidateFromEntry(update);
    if (!score) continue;

    const current = byFixture.get(String(fixtureId));
    if (!current || score.timestamp > current.score.timestamp || Number(score.minute) > Number(current.score.minute)) {
      byFixture.set(String(fixtureId), { update, score });
    }
  }

  const fixtures = [...byFixture.entries()].map(([fixtureId, { update, score }]) => {
    const participant1 = resolveParticipantName(update, 1, participantNameMap);
    const participant2 = resolveParticipantName(update, 2, participantNameMap);
    const participant1IsHome = firstDefinedValue(update, ['Participant1IsHome', 'participant1IsHome'], true);

    return {
      fixtureId,
      Participant1Id: getParticipantId(update, 1),
      Participant2Id: getParticipantId(update, 2),
      Participant1: participant1,
      Participant2: participant2,
      Participant1IsHome: participant1IsHome,
      home: participant1IsHome ? participant1 : participant2,
      away: participant1IsHome ? participant2 : participant1,
      Participant1Score: score.homeScore,
      Participant2Score: score.awayScore,
      Minute: score.minute,
      Description: score.lastEvent,
      leagueId: getFixtureLeagueId(update),
      LeagueId: getFixtureLeagueId(update),
      feedLabel: getFixtureFeedLabel(update),
      phase: getFixturePhase(update) || firstDefinedValue(update, ['GameState', 'gameState'], 'historical'),
      startTime: getFixtureStartTime(update),
      StartTime: getFixtureStartTime(update),
      timingStatus: 'past',
      score: `${score.homeScore} - ${score.awayScore}`,
      scoreSource: 'historical-score-updates'
    };
  }).sort((left, right) => (right.startTime || 0) - (left.startTime || 0));

  historicalFixtureCache = { cachedAt: Date.now(), fixtures };
  return hydrateHistoricalFixtureNames(fixtures, participantNameMap)
    .filter((fixture) => !existingFixtureIds.has(String(fixture.fixtureId)));
}

async function resolveScoreData({ fixture, fixtureId, startTime, timingStatus }) {
  const cacheKey = `${fixtureId}:${timingStatus}`;
  const cached = scoreUpdateCache.get(cacheKey);
  if (cached && Date.now() - cached.cachedAt < 20_000) {
    return cached.data;
  }

  if (timingStatus === 'past' && fixture?.scoreSource === 'historical-score-updates') {
    const fromHistoricalFixture = getScoreDataFromFixture(fixture);
    if (fromHistoricalFixture) {
      fromHistoricalFixture.scoreSource = 'historical-score-updates';
      scoreUpdateCache.set(cacheKey, { cachedAt: Date.now(), data: fromHistoricalFixture });
      return fromHistoricalFixture;
    }
  }

  const fixtureUpdates = await optionalTxlineRequest(`/scores/updates/${fixtureId}`);
  const fromFixtureUpdates = getScoreDataFromPayload(fixtureUpdates, { fixtureId, source: 'score-updates' });
  if (fromFixtureUpdates) {
    scoreUpdateCache.set(cacheKey, { cachedAt: Date.now(), data: fromFixtureUpdates });
    return fromFixtureUpdates;
  }

  if (timingStatus === 'past') {
    for (const window of getHistoricalScoreWindows(startTime)) {
      const historicalUpdates = await optionalTxlineRequest(`/scores/updates/${window.epochDay}/${window.hour}/${window.interval}`);
      const fromHistoricalUpdates = getScoreDataFromPayload(historicalUpdates, { fixtureId, source: 'historical-score-updates' });
      if (fromHistoricalUpdates) {
        scoreUpdateCache.set(cacheKey, { cachedAt: Date.now(), data: fromHistoricalUpdates });
        return fromHistoricalUpdates;
      }
    }
  }

  const asOf = timingStatus === 'upcoming' ? Date.now() : Date.now() + 4 * 60 * 60 * 1000;
  const scoresPayload = await optionalTxlineRequest(`/scores/snapshot/${fixtureId}`, { query: { asOf } });
  const fromSnapshot = getScoreDataFromPayload(scoresPayload, { fixtureId, source: 'score-snapshot' });
  if (fromSnapshot) {
    scoreUpdateCache.set(cacheKey, { cachedAt: Date.now(), data: fromSnapshot });
    return fromSnapshot;
  }

  const fromFixture = getScoreDataFromFixture(fixture);
  if (fromFixture) {
    scoreUpdateCache.set(cacheKey, { cachedAt: Date.now(), data: fromFixture });
    return fromFixture;
  }

  return buildEmptyScoreData(timingStatus);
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
  if (match.timingStatus === 'upcoming') {
    return [
      {
        id: `schedule-${match.fixtureId}`,
        type: 'schedule',
        title: 'Kickoff scheduled',
        detail: `${match.home} vs ${match.away} starts ${match.startTime ? new Date(match.startTime).toISOString() : 'when TxLINE confirms the schedule'}.`,
        minute: 0,
        weight: 'medium'
      },
      {
        id: `market-${match.fixtureId}`,
        type: 'market',
        title: odds === 'No odds snapshot' ? 'Market pending' : 'Pre-match market snapshot',
        detail: odds,
        minute: 0,
        weight: odds === 'No odds snapshot' ? 'low' : 'medium'
      }
    ];
  }

  if (match.timingStatus === 'past') {
    return [
      {
        id: `result-${match.fixtureId}`,
        type: 'result',
        title: 'Final score confirmed',
        detail: `${match.home} ${match.score} ${match.away}`,
        minute: match.minute,
        weight: 'high'
      },
      {
        id: `score-source-${match.fixtureId}`,
        type: 'score',
        title: match.scoreSource || 'Score source',
        detail: match.scoreUpdatedAt ? `Updated ${match.scoreUpdatedAt}` : 'Historical TxLINE score update',
        minute: match.minute,
        weight: 'medium'
      }
    ];
  }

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

async function fetchLiveProduct(options = {}) {
  const match = await fetchTxlineMatch(options);
  const hiLo = match.timingStatus === 'live' ? buildHiLoRound(match) : null;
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

function parseTxlineResponseBody(body, contentType = '') {
  const trimmed = String(body || '').trim();
  if (!trimmed) return null;

  if (contentType.includes('text/event-stream') || trimmed.startsWith('data:')) {
    const events = [];
    for (const line of trimmed.split(/\r?\n/)) {
      if (!line.startsWith('data:')) continue;
      const data = line.slice(5).trim();
      if (!data || data === '[DONE]') continue;
      try {
        events.push(JSON.parse(data));
      } catch {
        events.push({ data });
      }
    }
    return events;
  }

  return JSON.parse(trimmed);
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

  const body = await response.text();
  return parseTxlineResponseBody(body, response.headers.get('content-type') || '');
}

function summarizeFixtures(fixturesPayload) {
  const list = getFixtureList(fixturesPayload);
  const toSummary = (fixtures) => fixtures
    .map((fixture) => {
      const fixtureId = getFixtureId(fixture);
      const startTime = getFixtureStartTime(fixture);
      const phase = getFixturePhase(fixture);
      const { home, away } = getFixtureTeams(fixture);
      const scoreData = getScoreDataFromFixture(fixture);
      return {
        fixtureId,
        home,
        away,
        score: scoreData?.score,
        scoreSource: scoreData?.scoreSource,
        leagueId: getFixtureLeagueId(fixture),
        feedLabel: getFixtureFeedLabel(fixture),
        phase,
        startTime,
        timingStatus: getFixtureTimingStatus(startTime, phase)
      };
    })
    .filter((fixture) => fixture.fixtureId);

  const scopedFixtures = list.filter((fixture) => {
    const leagueId = getFixtureLeagueId(fixture);
    return !TXLINE_WORLD_CUP_LEAGUE_IDS.length || TXLINE_WORLD_CUP_LEAGUE_IDS.includes(leagueId);
  });
  const allSummaries = toSummary(list);
  const scopedSummaries = toSummary(scopedFixtures);
  const group = (fixtures, status) => fixtures.filter((fixture) => fixture.timingStatus === status);
  const sortUpcoming = (fixtures) => fixtures.sort((left, right) => (left.startTime || 0) - (right.startTime || 0));
  const sortPast = (fixtures) => fixtures.sort((left, right) => (right.startTime || 0) - (left.startTime || 0));

  const live = group(scopedSummaries, 'live');
  const upcoming = sortUpcoming(group(scopedSummaries, 'upcoming'));
  const past = sortPast(group(scopedSummaries, 'past'));
  const unknown = group(scopedSummaries, 'unknown');

  return {
    live: live.length ? live : group(allSummaries, 'live'),
    upcoming: upcoming.length ? upcoming : sortUpcoming(group(allSummaries, 'upcoming')),
    past: past.length ? past : sortPast(group(allSummaries, 'past')),
    unknown: unknown.length ? unknown : group(allSummaries, 'unknown')
  };
}

function pickFixtureByRequest(fixturesPayload, { fixtureId, status } = {}) {
  const list = getFixtureList(fixturesPayload);
  if (!list.length) return null;

  if (fixtureId) {
    const selected = list.find((fixture) => String(getFixtureId(fixture)) === String(fixtureId));
    if (selected) return selected;
  }

  const grouped = summarizeFixtures(fixturesPayload);
  if (status && grouped[status]?.[0]) {
    const selectedSummary = grouped[status][0];
    return list.find((fixture) => String(getFixtureId(fixture)) === String(selectedSummary.fixtureId)) || null;
  }

  if (status) return null;

  return pickFeaturedFixture(fixturesPayload);
}

async function fetchTxlineMatch({ fixtureId: requestedFixtureId, status } = {}) {
  const fixturesPayload = await txlineRequest('/fixtures/snapshot');
  const participantNameMap = buildParticipantNameMap(fixturesPayload);
  let fixture = pickFixtureByRequest(fixturesPayload, { fixtureId: requestedFixtureId, status });
  const isDefaultSelection = !requestedFixtureId && !status;

  if (!fixture && (status === 'past' || requestedFixtureId)) {
    const historicalFixtures = await buildHistoricalFixtureSummaries(new Set(), participantNameMap);
    fixture = historicalFixtures.find((entry) => !requestedFixtureId || String(entry.fixtureId) === String(requestedFixtureId)) || null;
  }

  if (fixture && isDefaultSelection) {
    const fixtureStartTime = getFixtureStartTime(fixture);
    const fixtureStatus = getFixtureTimingStatus(fixtureStartTime, getFixturePhase(fixture));
    if (fixtureStatus === 'upcoming' && !isToday(fixtureStartTime)) {
      const historicalFixtures = await buildHistoricalFixtureSummaries(new Set(), participantNameMap);
      fixture = historicalFixtures[0] || fixture;
    }
  }

  if (!fixture) {
    if (status === 'live') {
      throw new Error('No live fixture right now. Use the Upcoming or Past fixtures rail for scheduled and final matches.');
    }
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
  const [scoreData, oddsPayload] = await Promise.all([
    resolveScoreData({ fixture, fixtureId, startTime, timingStatus }),
    optionalTxlineRequest(`/odds/snapshot/${fixtureId}`)
  ]);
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
    startTime,
    scoreSource: scoreData.scoreSource,
    scoreUpdatedAt: scoreData.scoreUpdatedAt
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
      active: Boolean(cachedGuestJwt && process.env.TXLINE_API_TOKEN),
      demoMode: TXLINE_DEMO_MODE,
      worldCupLeagueIds: TXLINE_WORLD_CUP_LEAGUE_IDS,
      scoreSources: [
        '/scores/updates/{fixtureId}',
        '/scores/updates/{epochDay}/{hour}/{interval}',
        '/scores/snapshot/{fixtureId}'
      ]
    }
}));

app.get('/api/fixtures', async (_req, res) => {
  try {
    const fixturesPayload = await txlineRequest('/fixtures/snapshot');
    const participantNameMap = buildParticipantNameMap(fixturesPayload);
    const groups = summarizeFixtures(fixturesPayload);
    if (!groups.past.length) {
      const existingIds = new Set([...groups.live, ...groups.upcoming, ...groups.unknown].map((fixture) => String(fixture.fixtureId)));
      groups.past = await buildHistoricalFixtureSummaries(existingIds, participantNameMap);
    }
    return res.json({
      source: 'txline',
      groups
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'TxLINE fixtures are unavailable.';
    return res.status(503).json({ error: message, groups: { live: [], upcoming: [], past: [], unknown: [] } });
  }
});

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
    const match = await fetchTxlineMatch({ fixtureId: _req.query.fixtureId, status: _req.query.status });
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
    const liveProduct = await fetchLiveProduct({ fixtureId: _req.query.fixtureId, status: _req.query.status });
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
