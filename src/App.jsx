import { useEffect, useMemo, useState } from 'react';
import { formatAddress, getConnectionButtonLabel, scorePrediction, sortLeaderboard } from './utils/gameLogic';

const PRODUCTION_API_BASE = 'https://momentum-league-api-production.up.railway.app';
const isLocalHost = ['localhost', '127.0.0.1', ''].includes(window.location.hostname);
const API_BASE = import.meta.env.VITE_API_BASE_URL || (isLocalHost ? 'http://localhost:3001' : PRODUCTION_API_BASE);

const initialMatch = {
  home: 'Live home',
  away: 'Live away',
  minute: 0,
  score: '0 - 0',
  momentum: { home: 50, away: 50, label: 'Waiting for TxLINE', drivers: [] },
  lastEvent: 'Connect TxLINE access to load the live feed.',
  odds: 'Waiting for odds',
  source: 'pending'
};

const challengeOptions = [
  { id: 'goal', label: 'Goal next', points: 120, detail: 'Highest value, highest pressure.' },
  { id: 'red-card', label: 'Red card next', points: 80, detail: 'Chaos hedge for the room.' },
  { id: 'corner', label: 'Corner next', points: 60, detail: 'Safer read, steady points.' }
];

const penaltyOptions = [
  { id: 'left', label: 'Left corner', x: 18, y: 30 },
  { id: 'center', label: 'Down the middle', x: 50, y: 42 },
  { id: 'right', label: 'Right corner', x: 82, y: 30 }
];

const productMapNodes = [
  {
    step: '01',
    title: 'Solana sign-in',
    copy: 'Wallet auth unlocks a persistent fan identity, room membership, and shareable history.'
  },
  {
    step: '02',
    title: 'TxLINE match engine',
    copy: 'Live snapshots drive score, odds, and event context instead of a stale scoreboard.'
  },
  {
    step: '03',
    title: 'Prediction room',
    copy: 'Friends react together, earn points, and climb a room leaderboard in real time.'
  },
  {
    step: '04',
    title: 'AI pundit recap',
    copy: 'Every swing gets a short plain-English explanation fans can understand in seconds.'
  }
];

const criteriaCards = [
  {
    title: 'Fan UX',
    copy: 'A single screen gives fans a room, a live match, and a quick reaction loop without teaching new mechanics.'
  },
  {
    title: 'Real time',
    copy: 'The page reacts to live TxLINE data, room updates, and prediction feedback as the match moves.'
  },
  {
    title: 'Originality',
    copy: 'It fuses sweepstakes, live predictions, and pundit-style context into one product instead of three separate ideas.'
  },
  {
    title: 'Monetization',
    copy: 'Premium rooms, sponsor takeovers, and season-long competitions can all sit on top of the same loop.'
  },
  {
    title: 'Completeness',
    copy: 'Users can sign in, join, create a room, make a call, and see the result without leaving the app.'
  }
];

const initialPlayers = [];

const initialFeed = [
  {
    id: 'feed-1',
    title: 'Live access required',
    detail: 'Activate TxLINE access to load fixtures, scores, odds, and room activity.',
    tone: 'signal'
  }
];

const appViews = [
  { id: 'live', label: 'Live' },
  { id: 'games', label: 'Games' },
  { id: 'penalty', label: 'Penalty' },
  { id: 'rooms', label: 'Rooms' },
  { id: 'standings', label: 'Standings' },
  { id: 'setup', label: 'Setup' }
];

const viewDetails = {
  live: {
    eyebrow: 'Live room',
    title: 'Match command center',
    copy: 'Follow the active TxLINE fixture, market signal, latest event, and room state from one focused matchday desk.'
  },
  games: {
    eyebrow: 'Fan games',
    title: 'Predict, read, climb',
    copy: 'Quick prediction and Hi-Lo loops keep the room busy between real match events without drifting into wagering.'
  },
  penalty: {
    eyebrow: 'Penalty page',
    title: 'Step up from the spot',
    copy: 'A dedicated football mini-game with keeper tells, shot power, animated ball flight, and room points for logged-in fans.'
  },
  rooms: {
    eyebrow: 'Room studio',
    title: 'Create the watch party',
    copy: 'Spin up a room, bring friends in, and keep a shared board tied to the live match.'
  },
  standings: {
    eyebrow: 'Standings',
    title: 'Room table and activity',
    copy: 'Track points, read the pundit layer, and see every meaningful fan action as the match moves.'
  },
  setup: {
    eyebrow: 'Setup',
    title: 'Live data readiness',
    copy: 'Verify TxLINE activation, devnet configuration, and the judging story from one operational view.'
  }
};

const punditVoices = [
  {
    id: 'measured',
    label: 'Measured',
    detail: 'Calm, TV-style read'
  },
  {
    id: 'hype',
    label: 'Hype',
    detail: 'Big-moment broadcast energy'
  },
  {
    id: 'tactical',
    label: 'Tactical',
    detail: 'Sharper, data-first breakdown'
  }
];

const WALLET_STEP_TIMEOUT_MS = 20000;

function buildFeedItem(title, detail, tone = 'neutral') {
  return {
    id: `${title}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    title,
    detail,
    tone
  };
}

function withTimeout(promise, message, timeoutMs = WALLET_STEP_TIMEOUT_MS) {
  let timeoutId;

  const timeout = new Promise((_, reject) => {
    timeoutId = window.setTimeout(() => reject(new Error(message)), timeoutMs);
  });

  return Promise.race([promise, timeout]).finally(() => window.clearTimeout(timeoutId));
}

function getMatchStatusLabel(status) {
  if (status === 'live') return 'Live now';
  if (status === 'upcoming') return 'Upcoming fixture';
  if (status === 'past') return 'Final score';
  return 'Fixture status pending';
}

function getMatchStatusCopy(match) {
  if (match.timingStatus === 'live') {
    return `${match.home} vs ${match.away} is in play at ${match.minute}'.`;
  }

  if (match.timingStatus === 'upcoming') {
    return `${match.home} vs ${match.away} has not kicked off yet. Scores stay at ${match.score} until TxLINE reports live updates.`;
  }

  if (match.timingStatus === 'past') {
    return `${match.home} vs ${match.away} finished ${match.score}, sourced from TxLINE score updates.`;
  }

  return 'TxLINE fixture metadata is loading.';
}

function formatFixtureTime(timestamp) {
  return timestamp ? new Date(timestamp).toLocaleString() : 'Schedule pending';
}

function App() {
  const [activeView, setActiveView] = useState('live');
  const [signedIn, setSignedIn] = useState(false);
  const [wallet, setWallet] = useState('');
  const [signingIn, setSigningIn] = useState(false);
  const [providerAvailable, setProviderAvailable] = useState(false);
  const [selectedOption, setSelectedOption] = useState('');
  const [penaltyDirection, setPenaltyDirection] = useState('');
  const [penaltyKeeper, setPenaltyKeeper] = useState('');
  const [penaltyStatus, setPenaltyStatus] = useState('Sign in, read the keeper, charge the run-up, and take the shot.');
  const [penaltyPhase, setPenaltyPhase] = useState('ready');
  const [penaltyCharge, setPenaltyCharge] = useState(56);
  const [keeperTell, setKeeperTell] = useState('The keeper is bouncing on the line.');
  const [keeperPattern, setKeeperPattern] = useState('balanced');
  const [penaltyStreak, setPenaltyStreak] = useState(0);
  const [penaltyGoals, setPenaltyGoals] = useState(0);
  const [penaltyAttempts, setPenaltyAttempts] = useState(0);
  const [timeLeft, setTimeLeft] = useState(18);
  const [players, setPlayers] = useState(initialPlayers);
  const [feedback, setFeedback] = useState('Make your next prediction before the clock runs out.');
  const [match, setMatch] = useState(initialMatch);
  const [matchLoading, setMatchLoading] = useState(true);
  const [matchError, setMatchError] = useState('');
  const [roomName, setRoomName] = useState('World Cup Live Room');
  const [roomId, setRoomId] = useState('');
  const [roomStatus, setRoomStatus] = useState('Ready to spin up a watch room.');
  const [roomError, setRoomError] = useState('');
  const [roomCreating, setRoomCreating] = useState(false);
  const [proof, setProof] = useState('');
  const [activityFeed, setActivityFeed] = useState(initialFeed);
  const [punditVoiceId, setPunditVoiceId] = useState(punditVoices[0].id);
  const [builderWallet, setBuilderWallet] = useState('');
  const [builderServiceLevelId, setBuilderServiceLevelId] = useState('1');
  const [builderWeeks, setBuilderWeeks] = useState('4');
  const [builderLeagues, setBuilderLeagues] = useState('');
  const [builderPlan, setBuilderPlan] = useState(null);
  const [builderStatus, setBuilderStatus] = useState('Preview the devnet activation path for a builder/admin wallet.');
  const [builderError, setBuilderError] = useState('');
  const [builderLoading, setBuilderLoading] = useState(false);
  const [apiStatus, setApiStatus] = useState(null);
  const [fixtureGroups, setFixtureGroups] = useState({ live: [], upcoming: [], past: [], unknown: [] });
  const [selectedFixtureId, setSelectedFixtureId] = useState('');
  const [selectedFixtureStatus, setSelectedFixtureStatus] = useState('');
  const [liveEvents, setLiveEvents] = useState([]);
  const [liveTimeline, setLiveTimeline] = useState([]);
  const [replayFrames, setReplayFrames] = useState([]);
  const [hiLoRound, setHiLoRound] = useState(null);
  const [hiLoStatus, setHiLoStatus] = useState('Pick higher or lower against the next captured live pressure frame.');
  const [hiLoChoice, setHiLoChoice] = useState('');
  const [inviteUrl, setInviteUrl] = useState('');

  useEffect(() => {
    if (!signedIn) return;

    const timer = window.setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          setFeedback('Time is up. The round closed without a score.');
          return 0;
        }

        return prev - 1;
      });
    }, 1000);

    return () => window.clearInterval(timer);
  }, [signedIn]);

  useEffect(() => {
    const detectProvider = async () => {
      const provider = window?.solana;
      if (provider?.isPhantom || provider?.isSolflare || typeof provider?.signMessage === 'function') {
        setProviderAvailable(true);
      }
    };

    detectProvider();
  }, []);

  const loadBackendData = async (override = {}) => {
    setMatchLoading(true);
    setMatchError('');

    try {
      const fixtureId = override.fixtureId ?? selectedFixtureId;
      const fixtureStatus = override.status ?? selectedFixtureStatus;
      const params = new URLSearchParams();
      if (fixtureId) params.set('fixtureId', fixtureId);
      if (!fixtureId && fixtureStatus) params.set('status', fixtureStatus);
      const matchUrl = `${API_BASE}/api/live${params.toString() ? `?${params}` : ''}`;

      const [healthRes, matchRes, roomsRes, replayRes, fixturesRes] = await Promise.all([
        fetch(`${API_BASE}/api/health`),
        fetch(matchUrl),
        fetch(`${API_BASE}/api/rooms`),
        fetch(`${API_BASE}/api/live/replay`),
        fetch(`${API_BASE}/api/fixtures`)
      ]);

      const healthData = await healthRes.json().catch(() => ({}));
      const matchData = await matchRes.json().catch(() => ({}));
      const roomsData = await roomsRes.json().catch(() => ({}));
      const replayData = await replayRes.json().catch(() => ({}));
      const fixturesData = await fixturesRes.json().catch(() => ({}));

      if (healthRes.ok) {
        setApiStatus(healthData.txline || null);
      }

      if (fixturesRes.ok) {
        setFixtureGroups(fixturesData.groups || { live: [], upcoming: [], past: [], unknown: [] });
      }

      if (!matchRes.ok) {
        throw new Error(matchData.error || 'Live TxLINE data is not ready yet.');
      }

      setMatch(matchData);
      setSelectedFixtureId(String(matchData.fixtureId || fixtureId || ''));
      setSelectedFixtureStatus(matchData.timingStatus || fixtureStatus || '');
      setLiveEvents(matchData.events || []);
      setLiveTimeline(matchData.timeline || []);
      setHiLoRound(matchData.hiLo || null);
      setReplayFrames(replayData.frames || matchData.replay || []);
      setActivityFeed((prev) => [
        buildFeedItem('Fixture refreshed', `${getMatchStatusLabel(matchData.timingStatus)}: ${matchData.home} vs ${matchData.away}, ${matchData.score}.`, 'accent'),
        ...prev
      ].slice(0, 5));

      if (roomsData.rooms?.[0]) {
        setRoomId(roomsData.rooms[0].id);
        setRoomName(roomsData.rooms[0].name);
        setPlayers(roomsData.rooms[0].leaderboard.map((player, index) => ({ ...player, id: player.id || index + 1 })));
        setRoomStatus(`Room ready: ${roomsData.rooms[0].name}`);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to load live match data.';
      setMatchError(message);
      setRoomStatus('Live room data is unavailable right now.');
    } finally {
      setMatchLoading(false);
    }
  };

  useEffect(() => {
    void loadBackendData();

    const refreshInterval = window.setInterval(() => {
      void loadBackendData();
    }, 15000);

    return () => window.clearInterval(refreshInterval);
  }, [selectedFixtureId, selectedFixtureStatus]);

  const leaderboard = useMemo(() => sortLeaderboard(players), [players]);
  const scoreParts = useMemo(() => String(match.score).split(' - '), [match.score]);
  const momentum = typeof match.momentum === 'object' ? match.momentum : { home: 50, away: 50, label: match.momentum, drivers: [] };
  const matchIsLive = match.timingStatus === 'live';
  const matchStatusLabel = getMatchStatusLabel(match.timingStatus);
  const matchStatusCopy = getMatchStatusCopy(match);
  const liveSignals = useMemo(() => [
    { label: matchIsLive ? 'Live minute' : 'Match clock', value: matchIsLive ? `${match.minute}'` : matchStatusLabel },
    { label: 'Scoreline', value: match.score },
    { label: 'Score source', value: match.scoreSource || 'pending' },
    { label: 'Match read', value: momentum.label }
  ], [match, matchIsLive, matchStatusLabel, momentum.label]);
  const punditNotes = useMemo(() => [
    {
      title: matchIsLive ? 'Momentum read' : 'Fixture read',
      detail: match.source === 'txline'
        ? getMatchStatusCopy(match)
        : 'The live feed is still loading. TxLINE access must return before the room can score live events.'
    },
    {
      title: 'Market context',
      detail: `Odds are sitting at ${match.odds}. That is the quickest shorthand for how the room should react.`
    },
    {
      title: 'Room take',
      detail: signedIn
        ? 'You are signed in, so the next prediction can update the room leaderboard immediately.'
        : 'Sign in with Solana to unlock the room and make the match feel personal.'
    }
  ], [match, matchIsLive, signedIn]);

  const activePunditVoice = useMemo(
    () => punditVoices.find((voice) => voice.id === punditVoiceId) || punditVoices[0],
    [punditVoiceId]
  );

  const activePunditTake = useMemo(() => {
    if (punditVoiceId === 'hype') {
      return `${match.home} vs ${match.away} is the kind of game that turns one prediction into a room-wide argument.`;
    }

    if (punditVoiceId === 'tactical') {
      return `The key signal is ${match.odds}. That is the quickest shorthand for the room to decide whether to attack or play safe.`;
    }

    return matchIsLive
      ? `At ${match.minute}', the room should read ${match.home} vs ${match.away} as a live swing, not a finished story.`
      : getMatchStatusCopy(match);
  }, [match, matchIsLive, punditVoiceId]);

  const penaltyRate = useMemo(() => {
    if (!penaltyAttempts) return '0%';
    return `${Math.round((penaltyGoals / penaltyAttempts) * 100)}%`;
  }, [penaltyAttempts, penaltyGoals]);

  const shotTarget = useMemo(
    () => penaltyOptions.find((option) => option.id === penaltyDirection) || penaltyOptions[1],
    [penaltyDirection]
  );

  const handleSignIn = async () => {
    if (signingIn) return;

    const provider = window?.solana;
    if (!provider?.connect || typeof provider?.signMessage !== 'function') {
      setFeedback('Install a Solana wallet that supports message signing to join.');
      return;
    }

    setSigningIn(true);
    setFeedback('Opening your Solana wallet. Approve the connection popup to continue.');

    try {
      const response = await withTimeout(
        provider.connect(),
        'Wallet connection timed out. Reopen your wallet extension and try again.'
      );
      const connectedAddress = response?.publicKey?.toString?.() || response?.publicKey || '7x9a1b2c3d4e5f6';
      const loginMessage = `Sign in to Momentum League for live World Cup predictions as ${connectedAddress}`;
      const encodedMessage = new TextEncoder().encode(loginMessage);
      setFeedback('Connection approved. Now sign the Momentum League message in your wallet.');

      const signedPayload = await withTimeout(
        provider.signMessage(encodedMessage),
        'Message signing timed out. Check for a hidden wallet popup and try again.'
      );

      setWallet(connectedAddress);
      setProof(signedPayload?.signature ? `${signedPayload.signature.length} bytes` : 'signed');
      setSignedIn(true);
      setProviderAvailable(true);
      setFeedback('Wallet signed in. You are ready for live predictions.');
      setActivityFeed((prev) => [buildFeedItem('Wallet connected', formatAddress(connectedAddress), 'signal'), ...prev].slice(0, 5));
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Wallet sign-in was cancelled. You can try again when ready.';
      setFeedback(message);
    } finally {
      setSigningIn(false);
    }
  };

  const handleCreateRoom = async (event) => {
    event.preventDefault();
    setRoomError('');

    const trimmedRoomName = roomName.trim();
    if (!trimmedRoomName) {
      setRoomError('Room name is required.');
      setRoomStatus('Add a room name to create a watch party.');
      return;
    }

    setRoomCreating(true);
    setRoomStatus('Creating room...');

    try {
      const response = await fetch(`${API_BASE}/api/rooms`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: trimmedRoomName, hostName: 'You' })
      });

      const result = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(result?.error || 'Room creation is unavailable right now.');
      }

      setRoomId(result.room.id);
      setRoomName(result.room.name);
      setPlayers(result.room.leaderboard.map((player, index) => ({ ...player, id: player.id || index + 1 })));
      setRoomStatus(`Room created: ${result.room.name}`);
      setActivityFeed((prev) => [buildFeedItem('Room created', result.room.name, 'signal'), ...prev].slice(0, 5));
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Room creation is unavailable right now.';
      setRoomError(message);
      setRoomStatus('Room creation failed. Try again with a different room name.');
    } finally {
      setRoomCreating(false);
    }
  };

  const handlePredict = async (choiceId) => {
    if (!signedIn) {
      setFeedback('Sign in with Solana first to enter the live room.');
      return;
    }

    if (!matchIsLive) {
      setFeedback(`Predictions open only when TxLINE marks the fixture live. Current status: ${matchStatusLabel}.`);
      return;
    }

    const selectedChoice = challengeOptions.find((option) => option.id === choiceId);
    const optimisticPoints = scorePrediction(choiceId, 'goal', timeLeft);

    setSelectedOption(choiceId);
    setFeedback('Prediction locked. Settling against the live TxLINE event frame...');
    setActivityFeed((prev) => [buildFeedItem(selectedChoice?.label || 'Prediction locked', selectedChoice?.detail || 'The room is waiting on the next swing.', 'accent'), ...prev].slice(0, 5));

    if (roomId) {
      try {
        const response = await fetch(`${API_BASE}/api/rooms/${roomId}/predictions`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ playerName: 'You', wallet, selection: choiceId })
        });
        const result = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(result.error || 'Prediction settlement failed.');
        setPlayers(result.room.leaderboard.map((player, index) => ({ ...player, id: player.id || index + 1 })));
        setFeedback(`${result.message} +${result.points} pts`);
        setActivityFeed((prev) => [buildFeedItem('Prediction settled', `${result.actual}: +${result.points} pts`, result.correct ? 'signal' : 'neutral'), ...prev].slice(0, 5));
      } catch {
        setPlayers((prev) => {
          const hasUser = prev.some((player) => player.name === 'You');
          if (!hasUser) {
            return [{ id: 'you', name: 'You', wallet: wallet || 'connected-wallet', score: optimisticPoints }, ...prev];
          }

          return prev.map((player) => player.name === 'You' ? { ...player, score: player.score + optimisticPoints } : player);
        });
        setFeedback('The room settlement endpoint was unavailable, so this prediction is held locally.');
      }
      return;
    }

    setFeedback('Create a room first so predictions can settle onto the shared leaderboard.');
  };

  const handleHiLo = async (choice) => {
    if (!signedIn) {
      setHiLoStatus('Sign in with Solana to play Hi-Lo.');
      return;
    }

    if (!matchIsLive) {
      setHiLoStatus(`Hi-Lo opens when the fixture is live. Current status: ${matchStatusLabel}.`);
      return;
    }

    if (!roomId || !hiLoRound) {
      setHiLoStatus('Create a room and wait for a live pressure frame first.');
      return;
    }

    setHiLoChoice(choice);
    setHiLoStatus('Settling Hi-Lo against the latest captured frame...');

    try {
      const response = await fetch(`${API_BASE}/api/rooms/${roomId}/hi-lo`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          playerName: 'You',
          wallet,
          choice,
          previousValue: hiLoRound.previousValue,
          currentValue: hiLoRound.currentValue
        })
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || 'Hi-Lo settlement failed.');
      setPlayers(result.room.leaderboard.map((player, index) => ({ ...player, id: player.id || index + 1 })));
      setHiLoStatus(`${result.message} +${result.points} pts`);
      setActivityFeed((prev) => [buildFeedItem('Hi-Lo settled', `${choice} vs ${result.actual}: +${result.points} pts`, result.correct ? 'signal' : 'neutral'), ...prev].slice(0, 5));
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Hi-Lo settlement failed.';
      setHiLoStatus(message);
    }
  };

  const handleCopyInvite = async () => {
    if (!roomId) {
      setRoomStatus('Create a room before sharing an invite.');
      return;
    }

    try {
      const response = await fetch(`${API_BASE}/api/rooms/${roomId}/invite`);
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || 'Invite link failed.');
      setInviteUrl(result.inviteUrl);
      await navigator.clipboard?.writeText(result.inviteUrl);
      setRoomStatus('Invite link copied.');
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Invite link could not be copied.';
      setRoomStatus(message);
    }
  };

  useEffect(() => {
    const keeperInterval = window.setInterval(() => {
      setKeeperPattern((prev) => {
        if (penaltyPhase === 'flight') return prev;
        if (prev === 'balanced') return 'leans-left';
        if (prev === 'leans-left') return 'leans-right';
        return 'balanced';
      });
    }, 1400);

    return () => window.clearInterval(keeperInterval);
  }, [penaltyPhase]);

  useEffect(() => {
    const chargeInterval = window.setInterval(() => {
      setPenaltyCharge((prev) => {
        if (penaltyPhase === 'flight') return prev;
        const next = prev + 7;
        return next > 96 ? 34 : next;
      });
    }, 260);

    return () => window.clearInterval(chargeInterval);
  }, [penaltyPhase]);

  const handlePenaltyKick = (directionId) => {
    if (!signedIn) {
      setPenaltyStatus('Sign in with Solana to take penalties.');
      setFeedback('Sign in with Solana first to unlock the penalty game.');
      return;
    }

    const directionIndex = penaltyOptions.findIndex((option) => option.id === directionId);
    const pressureBias = penaltyCharge > 78 ? 1 : penaltyCharge < 45 ? -1 : 0;
    const patternBias = keeperPattern === 'leans-left' ? -1 : keeperPattern === 'leans-right' ? 1 : 0;
    const matchMinute = Number.parseInt(String(match.minute || 0), 10) || 0;
    const keeperIndex = Math.max(0, Math.min(2, (Date.now() + matchMinute + penaltyAttempts + pressureBias + patternBias) % penaltyOptions.length));
    const shotChoice = penaltyOptions[directionIndex] || penaltyOptions[0];
    const keeperChoice = penaltyOptions[keeperIndex];
    const sweetSpot = penaltyCharge >= 52 && penaltyCharge <= 86;
    const scored = shotChoice.id !== keeperChoice.id && sweetSpot;
    const points = scored ? 45 + Math.min(penaltyStreak * 8, 40) + Math.round((100 - Math.abs(70 - penaltyCharge)) / 8) : 0;

    setPenaltyDirection(shotChoice.id);
    setPenaltyKeeper(keeperChoice.id);
    setPenaltyPhase('flight');
    setKeeperTell(`Keeper committed ${keeperChoice.label.toLowerCase()}.`);
    setPenaltyAttempts((prev) => prev + 1);

    window.setTimeout(() => {
      setPenaltyPhase(scored ? 'goal' : 'saved');
    }, 820);

    window.setTimeout(() => {
      setPenaltyPhase('ready');
      setPenaltyDirection('');
      setPenaltyKeeper('');
      setKeeperTell('The keeper resets on the line.');
    }, 2200);

    if (scored) {
      setPenaltyGoals((prev) => prev + 1);
      setPenaltyStreak((prev) => prev + 1);
      setPenaltyStatus(`Goal. ${Math.round(penaltyCharge)}% power, keeper went ${keeperChoice.label.toLowerCase()}, shot hit ${shotChoice.label.toLowerCase()}.`);
      setPlayers((prev) => {
        const hasUser = prev.some((player) => player.name === 'You');
        if (!hasUser) {
          return [{ id: 'you', name: 'You', wallet: wallet || 'connected-wallet', score: points }, ...prev];
        }

        return prev.map((player) => player.name === 'You' ? { ...player, score: player.score + points } : player);
      });
      setActivityFeed((prev) => [buildFeedItem('Penalty scored', `+${points} pts from the penalty spot.`, 'signal'), ...prev].slice(0, 5));
      return;
    }

    setPenaltyStreak(0);
    setPenaltyStatus(sweetSpot ? `Saved. Keeper read ${shotChoice.label.toLowerCase()}.` : `Missed. ${Math.round(penaltyCharge)}% power was outside the sweet spot.`);
    setActivityFeed((prev) => [buildFeedItem(scored ? 'Penalty scored' : 'Penalty missed', sweetSpot ? 'The keeper got across.' : 'The strike was not clean.', 'neutral'), ...prev].slice(0, 5));
  };

  const handleNextPunditTake = () => {
    const currentIndex = punditVoices.findIndex((voice) => voice.id === punditVoiceId);
    const nextVoice = punditVoices[(currentIndex + 1) % punditVoices.length];
    setPunditVoiceId(nextVoice.id);
    setActivityFeed((prev) => [
      buildFeedItem('Pundit refreshed', `${nextVoice.label}: ${nextVoice.detail}`, 'accent'),
      ...prev
    ].slice(0, 5));
  };

  const handlePreviewBuilderPlan = async (event) => {
    event.preventDefault();
    setBuilderError('');

    if (!builderWallet.trim()) {
      setBuilderError('Wallet public key is required.');
      setBuilderStatus('Add a devnet wallet public key to preview the activation plan.');
      return;
    }

    setBuilderLoading(true);
    setBuilderStatus('Previewing devnet activation plan...');

    try {
      const response = await fetch(`${API_BASE}/api/admin/txline/devnet/plan`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          walletPublicKey: builderWallet.trim(),
          serviceLevelId: Number.parseInt(builderServiceLevelId, 10),
          weeks: Number.parseInt(builderWeeks, 10),
          leagues: builderLeagues,
        })
      });

      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(payload.error || 'Unable to preview the activation plan.');
      }

      setBuilderPlan(payload);
      setBuilderStatus('Builder/admin preview ready. Run the activation script when the wallet is funded.');
      setActivityFeed((prev) => [buildFeedItem('Builder admin preview', payload.scriptCommand, 'signal'), ...prev].slice(0, 5));
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to preview the activation plan.';
      setBuilderError(message);
      setBuilderStatus('Builder/admin preview failed. Check the wallet pubkey and try again.');
    } finally {
      setBuilderLoading(false);
    }
  };

  const roomRoster = leaderboard.slice(0, 4);
  const activeViewDetails = viewDetails[activeView] || viewDetails.live;
  const txlineReady = Boolean((apiStatus?.active || (apiStatus?.hasGuestJwt && apiStatus?.hasApiToken)) && !apiStatus?.demoMode);
  const fixtureBuckets = useMemo(() => [
    { id: 'live', label: 'Live', fixtures: fixtureGroups.live || [] },
    { id: 'upcoming', label: 'Upcoming', fixtures: fixtureGroups.upcoming || [] },
    { id: 'past', label: 'Past', fixtures: fixtureGroups.past || [] }
  ], [fixtureGroups]);
  const currentPlayer = leaderboard.find((player) => player.name === 'You' || player.wallet === wallet);
  const currentRank = currentPlayer ? leaderboard.findIndex((player) => player.id === currentPlayer.id) + 1 : null;
  const currentAccuracy = currentPlayer?.predictions ? `${Math.round((currentPlayer.correct / currentPlayer.predictions) * 100)}%` : '0%';

  return (
    <div className={`app-shell view-${activeView}`}>
      <header className="topbar">
        <div className="brand-block">
          <span className="brand-mark">ML</span>
          <div>
            <p className="brand-name">Momentum League</p>
            <p className="brand-subtitle">MatchRoom OS for World Cup fans</p>
          </div>
        </div>

        <nav className="topbar-nav" aria-label="Primary">
          {appViews.map((view) => (
            <button
              key={view.id}
              type="button"
              className={activeView === view.id ? 'nav-tab nav-tab-active' : 'nav-tab'}
              onClick={() => setActiveView(view.id)}
            >
              {view.label}
            </button>
          ))}
        </nav>
      </header>

      <section className="view-header" aria-live="polite">
        <div>
          <p className="eyebrow">{activeViewDetails.eyebrow}</p>
          <h1>{activeViewDetails.title}</h1>
          <p className="view-copy">{activeViewDetails.copy}</p>
        </div>
        <div className="view-status">
          <span className={txlineReady ? 'status-chip status-chip-live' : 'status-chip status-chip-demo'}>
            {txlineReady ? `TxLINE ${matchStatusLabel}` : 'TxLINE not active'}
          </span>
          <span className="status-chip">{match.source === 'txline' ? `${match.feedLabel || 'World Cup feed'} / Fixture ${match.fixtureId || 'pending'}` : 'No fixture loaded'}</span>
          <span className="status-chip">{signedIn ? `Wallet ${formatAddress(wallet)}` : 'Wallet required for play'}</span>
        </div>
      </section>

      <section className="fixture-rail" aria-label="TxLINE fixture selector">
        {fixtureBuckets.map((bucket) => (
          <div key={bucket.id} className="fixture-bucket">
            <div className="fixture-bucket-header">
              <span>{bucket.label}</span>
              <strong>{bucket.fixtures.length}</strong>
            </div>
            <div className="fixture-chip-row">
              {bucket.fixtures.length ? bucket.fixtures.slice(0, 4).map((fixture) => (
                <button
                  key={`${bucket.id}-${fixture.fixtureId}`}
                  type="button"
                  className={String(fixture.fixtureId) === String(selectedFixtureId) ? 'fixture-chip fixture-chip-active' : 'fixture-chip'}
                  onClick={() => {
                    setSelectedFixtureId(String(fixture.fixtureId));
                    setSelectedFixtureStatus(bucket.id);
                    void loadBackendData({ fixtureId: fixture.fixtureId, status: bucket.id });
                  }}
                >
                  <span>{fixture.home} vs {fixture.away}</span>
                  <small>{bucket.label} / {formatFixtureTime(fixture.startTime)}</small>
                  {fixture.score && <small>{fixture.score}</small>}
                </button>
              )) : (
                <span className="fixture-empty">{bucket.id === 'live' ? 'No live fixture right now' : `No ${bucket.label.toLowerCase()} fixtures`}</span>
              )}
            </div>
          </div>
        ))}
      </section>

      <section className="hero-card">
        <div className="hero-copy-block">
          <p className="eyebrow">World Cup matchroom</p>
          <h1>Live football data, turned into a room fans actually play.</h1>
          <p className="hero-copy">
            Momentum League fuses Solana sign-in, TxLINE match context, quick predictions, a penalty break, and pundit-style recaps into one clean matchday workspace.
          </p>

          <div className="hero-actions">
            <button className="wallet-btn" onClick={handleSignIn} type="button">
              {getConnectionButtonLabel({ connected: signedIn, walletAddress: wallet, providerAvailable, connecting: signingIn })}
            </button>
            <button className="ghost-btn" type="button" onClick={() => setActiveView('setup')}>
              Check data setup
            </button>
          </div>

          <div className="status-strip" aria-live="polite">
            <span className={match.source === 'txline' ? 'status-chip status-chip-live' : 'status-chip status-chip-demo'}>
              {match.source === 'txline' ? `TxLINE ${matchStatusLabel}` : 'TxLINE activation required'}
            </span>
            <span className="status-chip">{signedIn ? `Signed in / ${formatAddress(wallet)}` : 'Solana sign-in required'}</span>
            <span className="status-chip">{matchIsLive ? 'Live predictions open' : 'Live predictions closed'}</span>
            {proof && <span className="status-chip">Proof: {proof}</span>}
          </div>
        </div>

        <div className="hero-visual">
          <div className="pitch-lens" aria-hidden="true" />
          <div className="hero-stat-card">
            <span className="stat-label">{matchStatusLabel}</span>
            <h3>{match.home} vs {match.away}</h3>
            <p>{matchIsLive ? `${match.minute}'` : formatFixtureTime(match.startTime)} / {match.score} / {momentum.label}</p>
          </div>

          <div className="hero-metric-grid">
            <div className="metric-card">
              <span className="metric-value">{match.odds}</span>
              <span className="metric-label">Market signal</span>
            </div>
            <div className="metric-card">
              <span className="metric-value">{timeLeft}s</span>
              <span className="metric-label">Round clock</span>
            </div>
          </div>

          <div className="hero-mini-feed">
            {activityFeed.slice(0, 2).map((entry) => (
              <article key={entry.id} className="hero-mini-item">
                <span>{entry.title}</span>
                <p>{entry.detail}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="panel map-panel" id="map">
        <div className="panel-heading panel-heading-stack">
          <div>
            <p className="eyebrow">Product map</p>
            <h2>One app, four linked loops</h2>
          </div>
          <p className="section-copy">
            The product should feel like a live watch room that signs fans in, explains the match, lets them compete, and gives them a reason to come back tomorrow.
          </p>
        </div>

        <div className="map-diagram" aria-label="Product map for Momentum League">
          <article className="map-node map-node-left">
            <span className="map-step">01</span>
            <h3>{productMapNodes[0].title}</h3>
            <p>{productMapNodes[0].copy}</p>
          </article>

          <article className="map-node map-node-top">
            <span className="map-step">02</span>
            <h3>{productMapNodes[1].title}</h3>
            <p>{productMapNodes[1].copy}</p>
          </article>

          <div className="map-core">
            <span className="map-core-tag">MatchRoom OS</span>
            <h3>Turn live sports data into a social game loop.</h3>
            <p>Fans sign in, join a room, react to the match, and share the result in a way that feels immediate and natural.</p>
            <div className="map-core-list">
              <span>Wallet identity</span>
              <span>Live odds</span>
              <span>Room leaderboard</span>
              <span>Pundit recap</span>
            </div>
          </div>

          <article className="map-node map-node-right">
            <span className="map-step">03</span>
            <h3>{productMapNodes[2].title}</h3>
            <p>{productMapNodes[2].copy}</p>
          </article>

          <article className="map-node map-node-bottom">
            <span className="map-step">04</span>
            <h3>{productMapNodes[3].title}</h3>
            <p>{productMapNodes[3].copy}</p>
          </article>
        </div>
      </section>

      <main className="content-grid" id="live">
        <section className="panel match-panel" aria-busy={matchLoading}>
          <div className="panel-heading">
            <div>
              <p className="eyebrow">{matchStatusLabel}</p>
              <h2>{match.home} vs {match.away}</h2>
            </div>
            <button className="pill pill-button" type="button" onClick={loadBackendData} disabled={matchLoading}>
              {matchLoading ? 'Refreshing...' : matchIsLive ? `${match.minute}'` : matchStatusLabel}
            </button>
          </div>

          {matchError && (
            <div className="error-card" role="alert">
              <strong>TxLINE data issue</strong>
              <p>{matchError}</p>
              <button type="button" className="error-action" onClick={loadBackendData}>
                Retry live fetch
              </button>
            </div>
          )}

          {matchLoading && !matchError ? (
            <div className="match-skeleton" aria-hidden="true">
              <div className="skeleton-line skeleton-title" />
              <div className="skeleton-line" />
              <div className="skeleton-line" />
              <div className="skeleton-block" />
            </div>
          ) : (
            <div className="match-stack">
              <div className="score-row">
                <div>
                  <h3>{match.home}</h3>
                  <p className="score-value">{scoreParts[0] || 0}</p>
                </div>
                <div className="score-center">
                  <span>{match.score}</span>
                  <small>{momentum.label}</small>
                </div>
                <div>
                  <h3>{match.away}</h3>
                  <p className="score-value">{scoreParts[1] || 0}</p>
                </div>
              </div>

              <div className="momentum-panel">
                <div className="momentum-header">
                  <div>
                    <p className="eyebrow">Momentum engine</p>
                    <h3>{momentum.label}</h3>
                  </div>
                  <span className="pill">{momentum.home}% / {momentum.away}%</span>
                </div>
                <div className="momentum-track" aria-label={`${match.home} momentum ${momentum.home} percent`}>
                  <span className="momentum-fill" style={{ width: `${momentum.home}%` }} />
                </div>
                <div className="momentum-driver-row">
                  {(momentum.drivers || []).map((driver) => (
                    <span key={driver}>{driver}</span>
                  ))}
                </div>
              </div>

              <div className="signal-grid">
                {liveSignals.map((signal) => (
                  <article key={signal.label} className="signal-card">
                    <span>{signal.label}</span>
                    <strong>{signal.value}</strong>
                  </article>
                ))}
              </div>

              <div className="info-grid">
                <article className="info-card info-card-wide">
                  <p><strong>Latest event:</strong> {match.lastEvent}</p>
                  <p><strong>Competition feed:</strong> {match.feedLabel || 'World Cup feed pending'}{match.leagueId ? ` / League ${match.leagueId}` : ''}</p>
                  <p><strong>Fixture timing:</strong> {matchStatusLabel}{match.startTime ? ` / ${formatFixtureTime(match.startTime)}` : ''}</p>
                  <p><strong>Score source:</strong> {match.scoreSource || 'pending'}{match.scoreUpdatedAt ? ` / ${new Date(match.scoreUpdatedAt).toLocaleString()}` : ''}</p>
                  <p><strong>Data source:</strong> {match.source === 'txline' ? `TxLINE fixture input${match.endpoint ? ` / ${match.endpoint}` : ''}` : 'TxLINE input required'}</p>
                </article>
                <article className="info-card">
                  <p><strong>Watch room:</strong> {roomName}</p>
                  <p><strong>Status:</strong> {roomStatus}</p>
                </article>
              </div>

              <div className="live-intel-grid">
                <article className="live-intel-card">
                  <div className="feed-header">
                    <p className="eyebrow">Event cards</p>
                    <span className="pill">{matchIsLive ? `${liveEvents.length} live` : matchStatusLabel}</span>
                  </div>
                  <div className="event-card-grid">
                    {liveEvents.length ? liveEvents.map((event) => (
                      <div key={event.id} className={`event-card event-card-${event.weight}`}>
                        <span>{event.type}</span>
                        <strong>{event.title}</strong>
                        <p>{event.detail}</p>
                      </div>
                    )) : (
                      <div className="empty-card">
                        <strong>No event frame yet</strong>
                        <p>{matchIsLive ? 'TxLINE must return an active fixture before event cards render.' : matchStatusCopy}</p>
                      </div>
                    )}
                  </div>
                </article>

                <article className="live-intel-card">
                  <div className="feed-header">
                    <p className="eyebrow">Timeline</p>
                    <span className="pill">{match.lastUpdatedAt ? matchStatusLabel : 'pending'}</span>
                  </div>
                  <div className="timeline-list">
                    {liveTimeline.length ? liveTimeline.map((item) => (
                      <div key={item.id} className="timeline-item">
                        <span>{item.minute}'</span>
                        <div>
                          <strong>{item.title}</strong>
                          <p>{item.detail}</p>
                        </div>
                      </div>
                    )) : (
                      <div className="empty-card">
                        <strong>No timeline yet</strong>
                        <p>{matchIsLive ? 'The first live snapshot will create the match timeline.' : matchStatusCopy}</p>
                      </div>
                    )}
                  </div>
                </article>
              </div>
            </div>
          )}
        </section>

        <section className="panel hi-lo-panel" id="hi-lo">
          <div className="panel-heading">
            <div>
              <p className="eyebrow">Hi-Lo pressure</p>
              <h2>Read the next live frame</h2>
            </div>
            <span className="pill">{hiLoRound ? hiLoRound.stat : 'Waiting'}</span>
          </div>

          <div className="hi-lo-board">
            <article>
              <span>Previous</span>
              <strong>{hiLoRound ? `${hiLoRound.previousValue}${hiLoRound.unit}` : '--'}</strong>
            </article>
            <article>
              <span>Current</span>
              <strong>{hiLoRound ? `${hiLoRound.currentValue}${hiLoRound.unit}` : '--'}</strong>
            </article>
          </div>

          <p className="room-status">{hiLoRound?.prompt || 'Waiting for TxLINE to capture a momentum frame.'}</p>

          <div className="penalty-choice-row" role="group" aria-label="Choose Hi-Lo direction">
            {['higher', 'lower'].map((choice) => (
              <button
                key={choice}
                type="button"
                className={hiLoChoice === choice ? 'penalty-choice penalty-choice-active' : 'penalty-choice'}
                onClick={() => handleHiLo(choice)}
                disabled={!signedIn || !matchIsLive || !hiLoRound || Boolean(matchError)}
              >
                {choice}
              </button>
            ))}
          </div>

          <p className="feedback">{hiLoStatus}</p>
        </section>

        <section className="panel challenge-panel" id="challenge">
          <div className="panel-heading">
            <div>
              <p className="eyebrow">Live Challenge</p>
              <h2>What happens next?</h2>
            </div>
            <div className="pill">{timeLeft}s</div>
          </div>

          {!signedIn && <p className="room-status">Sign in with Solana to unlock prediction challenges.</p>}
          {!matchIsLive && <p className="room-status">Predictions open when TxLINE reports an in-play fixture. Current selection: {matchStatusLabel.toLowerCase()}.</p>}
          {matchError && <p className="room-status">Fixture data must load before predictions can settle.</p>}

          <div className="options-grid">
            {challengeOptions.map((option) => (
              <button key={option.id} className="choice-btn" onClick={() => handlePredict(option.id)} type="button" disabled={!signedIn || !matchIsLive || Boolean(matchError)}>
                <span>
                  {option.label}
                  <small>{option.detail}</small>
                </span>
                <strong>+{option.points} pts</strong>
              </button>
            ))}
          </div>

          <div className="challenge-footer">
            <p className="feedback">{feedback}</p>
            {selectedOption && <p className="selected">Selected: {selectedOption}</p>}
          </div>
        </section>

        <section className="panel studio-panel" id="studio">
          <div className="panel-heading">
            <div>
              <p className="eyebrow">Room studio</p>
              <h2>Spin up a watch party</h2>
            </div>
            <span className="pill">{roomId ? 'Room live' : 'Room draft'}</span>
          </div>

          <form className="room-builder" onSubmit={handleCreateRoom}>
            <div className="field-group">
              <label className="field-label" htmlFor="room-name">Room name</label>
              <input
                id="room-name"
                name="roomName"
                value={roomName}
                onChange={(event) => setRoomName(event.target.value)}
                placeholder="World Cup Live Room"
                autoComplete="off"
                spellCheck={false}
              />
            </div>
            {roomError && <p className="field-error" role="alert">{roomError}</p>}
            <button type="submit" disabled={roomCreating} aria-busy={roomCreating}>
              {roomCreating ? 'Creating...' : 'Create room'}
            </button>
          </form>

          <div className="room-status-row">
            <p className="room-status">{roomStatus}</p>
            <span className="status-chip status-chip-compact">{roomId ? `Room ${roomId.slice(0, 8)}` : 'No room yet'}</span>
          </div>

          <div className="share-row">
            <button type="button" className="pill pill-button" onClick={handleCopyInvite} disabled={!roomId}>
              Copy invite
            </button>
            <span>{inviteUrl || (roomId ? 'Invite link ready after copy.' : 'Create a room to unlock sharing.')}</span>
          </div>

          <div className="room-roster">
            {roomRoster.length ? roomRoster.map((player, index) => (
              <article key={player.id} className="roster-card">
                <span className="rank">#{index + 1}</span>
                <div>
                  <strong>{player.name}</strong>
                  <p>{formatAddress(player.wallet)}</p>
                </div>
                <span className="score-badge">{player.score} pts</span>
              </article>
            )) : (
              <div className="empty-card">
                <strong>No fans in this room yet</strong>
                <p>Create a room, sign in, or play a game to start the board.</p>
              </div>
            )}
          </div>
        </section>
      </main>

      <section className={`panel penalty-panel penalty-phase-${penaltyPhase}`} id="penalty">
        <div className="panel-heading panel-heading-stack">
          <div>
            <p className="eyebrow">Penalty arena</p>
            <h2>Beat the keeper from twelve yards</h2>
          </div>
          <p className="section-copy">
            Read the keeper tell, catch the power sweet spot, choose a corner, and watch the shot fly. Goals add room points without turning the product into betting.
          </p>
        </div>

        <div className="penalty-layout">
          <div className="penalty-arena" aria-label="Penalty shootout game">
            <div className="stadium-lights" aria-hidden="true">
              <span />
              <span />
              <span />
              <span />
            </div>
            <div className="goal-frame" aria-hidden="true">
              <span className="goal-post goal-post-left" />
              <span className="goal-post goal-post-right" />
              <span className="goal-crossbar" />
              <span className="goal-net goal-net-left" />
              <span className="goal-net goal-net-center" />
              <span className="goal-net goal-net-right" />
              <span className={`keeper keeper-${penaltyKeeper || keeperPattern}`}>
                <span className="keeper-head" />
                <span className="keeper-body" />
                <span className="keeper-arm keeper-arm-left" />
                <span className="keeper-arm keeper-arm-right" />
                <span className="keeper-leg keeper-leg-left" />
                <span className="keeper-leg keeper-leg-right" />
              </span>
              <span className={`net-ripple net-ripple-${penaltyDirection || 'center'}`} />
            </div>
            <div className="six-yard-box" aria-hidden="true" />
            <div className="penalty-arc" aria-hidden="true" />
            <div className="run-up-lane" aria-hidden="true" />
            <span className={`shot-trail shot-trail-${penaltyDirection || 'center'}`} style={{ '--shot-x': `${shotTarget.x}%`, '--shot-y': `${shotTarget.y}%` }} />
            <span className={`football football-${penaltyPhase}`} style={{ '--shot-x': `${shotTarget.x}%`, '--shot-y': `${shotTarget.y}%` }}>
              <span />
            </span>
            <span className="penalty-spot" aria-hidden="true" />
          </div>

          <div className="penalty-controls">
            <div className="penalty-scoreboard">
              <article>
                <span>Goals</span>
                <strong>{penaltyGoals}</strong>
              </article>
              <article>
                <span>Streak</span>
                <strong>{penaltyStreak}</strong>
              </article>
              <article>
                <span>Rate</span>
                <strong>{penaltyRate}</strong>
              </article>
            </div>

            <div className="keeper-readout">
              <span>Keeper read</span>
              <strong>{keeperTell}</strong>
            </div>

            <div className="power-meter" aria-label={`Shot power ${Math.round(penaltyCharge)} percent`}>
              <div className="power-meter-top">
                <span>Power</span>
                <strong>{Math.round(penaltyCharge)}%</strong>
              </div>
              <div className="power-track">
                <span className="power-sweet-spot" />
                <span className="power-fill" style={{ width: `${penaltyCharge}%` }} />
              </div>
            </div>

            <p className="room-status">{penaltyStatus}</p>

            <div className="penalty-choice-row" role="group" aria-label="Choose penalty direction">
              {penaltyOptions.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  className={penaltyDirection === option.id ? 'penalty-choice penalty-choice-active' : 'penalty-choice'}
                  onClick={() => handlePenaltyKick(option.id)}
                  disabled={!signedIn || penaltyPhase === 'flight'}
                >
                  {option.label}
                </button>
              ))}
            </div>

            {!signedIn && (
              <button className="wallet-btn penalty-login" onClick={handleSignIn} type="button">
                {getConnectionButtonLabel({ connected: signedIn, walletAddress: wallet, providerAvailable, connecting: signingIn })}
              </button>
            )}
          </div>
        </div>
      </section>

      <section className="panel overview-panel">
        <div className="panel-heading panel-heading-stack">
          <div>
            <p className="eyebrow">Why it wins</p>
            <h2>Judging criteria, mapped to the product</h2>
          </div>
          <p className="section-copy">
            The goal is not feature count. The goal is a single loop that feels complete, readable, and compelling in a five-minute demo.
          </p>
        </div>

        <div className="criteria-grid">
          {criteriaCards.map((card) => (
            <article key={card.title} className="criteria-card">
              <h3>{card.title}</h3>
              <p>{card.copy}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="panel leaderboard-panel" id="leaderboard">
        <div className="panel-heading panel-heading-stack">
          <div>
            <p className="eyebrow">Leaderboard</p>
            <h2>Squad standings + live activity</h2>
          </div>
          <p className="section-copy">
            The room leaderboard proves the product has a retention loop, while the activity feed makes the app feel alive even when the scoreline pauses.
          </p>
        </div>

        <div className="leaderboard-layout">
          <div className="profile-grid">
            <article className="profile-card">
              <span className="profile-label">Fan profile</span>
              <strong>{signedIn ? formatAddress(wallet) : 'Guest'}</strong>
              <p>{signedIn ? 'Wallet identity is ready for rooms, predictions, and penalty points.' : 'Sign in to start building a matchday profile.'}</p>
            </article>
            <article className="profile-card">
              <span className="profile-label">Rank</span>
              <strong>{currentRank ? `#${currentRank}` : '--'}</strong>
              <p>{currentPlayer ? `${currentPlayer.score} total points` : 'Play a round to enter the table.'}</p>
            </article>
            <article className="profile-card">
              <span className="profile-label">Accuracy</span>
              <strong>{currentAccuracy}</strong>
              <p>{currentPlayer?.predictions || 0} settled reads</p>
            </article>
            <article className="profile-card">
              <span className="profile-label">Penalty form</span>
              <strong>{penaltyRate}</strong>
              <p>{penaltyGoals} goals from {penaltyAttempts} attempts</p>
            </article>
          </div>

          <div className="leaderboard-card">
            <div className="leaderboard-list">
              {leaderboard.length ? leaderboard.map((player, index) => (
                <div key={player.id} className="leaderboard-row">
                  <div className="leaderboard-left">
                    <span className="rank">#{index + 1}</span>
                    <div>
                      <strong>{player.name}</strong>
                      <p>{formatAddress(player.wallet)}</p>
                    </div>
                  </div>
                  <span className="score-badge">{player.score} pts</span>
                </div>
              )) : (
                <div className="empty-card">
                  <strong>No standings yet</strong>
                  <p>Wallet-gated predictions and penalty goals will fill this table once fans start playing.</p>
                </div>
              )}
            </div>
          </div>

          <div className="feed-card">
            <div className="feed-header">
              <p className="eyebrow">Live activity</p>
              <span className="pill">{activityFeed.length} items</span>
            </div>

            <article className="pundit-card">
              <div className="pundit-header">
                <div>
                  <p className="eyebrow">AI pundit</p>
                  <h3>{activePunditVoice.label}</h3>
                </div>
                <button type="button" className="pill pill-button" onClick={handleNextPunditTake}>
                  New take
                </button>
              </div>

              <p className="pundit-copy">{activePunditTake}</p>

              <div className="pundit-chip-row" role="group" aria-label="AI pundit voice">
                {punditVoices.map((voice) => (
                  <button
                    key={voice.id}
                    type="button"
                    className={voice.id === punditVoiceId ? 'pundit-chip pundit-chip-active' : 'pundit-chip'}
                    onClick={() => setPunditVoiceId(voice.id)}
                  >
                    <span>{voice.label}</span>
                    <small>{voice.detail}</small>
                  </button>
                ))}
              </div>
            </article>

            <div className="feed-list">
              {activityFeed.map((entry) => (
                <article key={entry.id} className={`feed-item feed-item-${entry.tone}`}>
                  <strong>{entry.title}</strong>
                  <p>{entry.detail}</p>
                </article>
              ))}
            </div>

            <div className="info-card recap-card">
              <p><strong>Pundit take:</strong> {punditNotes[0].detail}</p>
              <p><strong>Market read:</strong> {punditNotes[1].detail}</p>
              <p><strong>Room state:</strong> {punditNotes[2].detail}</p>
            </div>
          </div>
        </div>
      </section>

      <section className="panel replay-panel">
        <div className="panel-heading panel-heading-stack">
          <div>
            <p className="eyebrow">Replay mode</p>
            <h2>Captured TxLINE frames</h2>
          </div>
          <p className="section-copy">
            Replay uses snapshots captured from live API calls during this session, giving judges a dependable way to inspect how the room responds to changing data.
          </p>
        </div>

        <div className="replay-strip">
          {replayFrames.length ? replayFrames.map((frame) => (
            <article key={frame.id} className="replay-card">
              <span>{frame.minute}'</span>
              <strong>{frame.score}</strong>
              <p>{frame.title}</p>
              <small>{frame.momentum?.label || 'Momentum pending'}</small>
            </article>
          )) : (
            <div className="empty-card">
              <strong>No replay frames yet</strong>
              <p>Refresh live data once TxLINE is active to capture replayable frames.</p>
            </div>
          )}
        </div>
      </section>

      <section className="panel monetization-panel">
        <div className="panel-heading panel-heading-stack">
          <div>
            <p className="eyebrow">Business loops</p>
            <h2>Ways this becomes a premium fan product</h2>
          </div>
          <p className="section-copy">
            The room format creates natural surfaces for payments, creators, and sponsors without interrupting the matchday loop.
          </p>
        </div>

        <div className="monetization-grid">
          <article>
            <span>Premium rooms</span>
            <strong>Private leagues</strong>
            <p>Fans pay for season rooms, custom avatars, deeper stats, and prize eligibility.</p>
          </article>
          <article>
            <span>Sponsors</span>
            <strong>Branded moments</strong>
            <p>Event cards and penalty rounds can carry sponsor-funded boosts during verified live moments.</p>
          </article>
          <article>
            <span>Creators</span>
            <strong>Hosted matchrooms</strong>
            <p>Influencers and fan channels can run paid watch rooms with persistent leaderboards.</p>
          </article>
        </div>
      </section>

      <section className="panel builder-panel">
        <div className="panel-heading panel-heading-stack">
          <div>
            <p className="eyebrow">Builder admin</p>
            <h2>Preview the devnet activation path</h2>
          </div>
          <p className="section-copy">
            This is the separate builder/admin path: derive the devnet accounts, verify the activation inputs, and then run the local script when the wallet is ready.
          </p>
        </div>

        <div className="builder-grid">
          <form className="builder-form" onSubmit={handlePreviewBuilderPlan}>
            <div className="field-group">
              <label className="field-label" htmlFor="builder-wallet">Devnet wallet public key</label>
              <input
                id="builder-wallet"
                name="builderWallet"
                value={builderWallet}
                onChange={(event) => setBuilderWallet(event.target.value)}
                placeholder="Enter the devnet wallet public key"
                autoComplete="off"
                spellCheck={false}
              />
            </div>

            <div className="builder-inline-grid">
              <div className="field-group">
                <label className="field-label" htmlFor="builder-service-level">Service level</label>
                <input
                  id="builder-service-level"
                  name="builderServiceLevel"
                  value={builderServiceLevelId}
                  onChange={(event) => setBuilderServiceLevelId(event.target.value)}
                  inputMode="numeric"
                  pattern="[0-9]*"
                  autoComplete="off"
                />
              </div>
              <div className="field-group">
                <label className="field-label" htmlFor="builder-weeks">Weeks</label>
                <input
                  id="builder-weeks"
                  name="builderWeeks"
                  value={builderWeeks}
                  onChange={(event) => setBuilderWeeks(event.target.value)}
                  inputMode="numeric"
                  pattern="[0-9]*"
                  autoComplete="off"
                />
              </div>
            </div>

            <div className="field-group">
              <label className="field-label" htmlFor="builder-leagues">League IDs</label>
              <input
                id="builder-leagues"
                name="builderLeagues"
                value={builderLeagues}
                onChange={(event) => setBuilderLeagues(event.target.value)}
                placeholder="Optional comma-separated league IDs"
                autoComplete="off"
                spellCheck={false}
              />
            </div>

            {builderError && <p className="field-error" role="alert">{builderError}</p>}

            <button type="submit" disabled={builderLoading} aria-busy={builderLoading}>
              {builderLoading ? 'Previewing...' : 'Preview activation plan'}
            </button>
          </form>

          <div className="builder-preview">
            <div className="info-card">
              <p><strong>Status:</strong> {builderStatus}</p>
              <p><strong>TxLINE API:</strong> {apiStatus?.apiBaseUrl || 'Checking backend status...'}</p>
              <p><strong>Live credentials:</strong> {txlineReady ? 'Active and ready' : 'Not active in this runtime'}</p>
              <p><strong>Activation command:</strong> npm run txline:devnet:activate</p>
              <p><strong>Environment file:</strong> .env.devnet.local</p>
            </div>

            {builderPlan ? (
              <div className="builder-plan-grid">
                <article className="builder-plan-card">
                  <span>Endpoints</span>
                  <p>{builderPlan.endpoints.guestJwt}</p>
                  <p>{builderPlan.endpoints.activateToken}</p>
                </article>
                <article className="builder-plan-card">
                  <span>Accounts</span>
                  <p>Pricing matrix: {builderPlan.accounts.pricingMatrixPda}</p>
                  <p>Token treasury: {builderPlan.accounts.tokenTreasuryPda}</p>
                  <p>User token ATA: {builderPlan.accounts.userTokenAccount}</p>
                </article>
                <article className="builder-plan-card">
                  <span>Flow</span>
                  <p>Guest JWT -&gt; subscribe on devnet -&gt; sign activation message -&gt; activate API token.</p>
                  <p>Message template: {builderPlan.activationMessageTemplate}</p>
                </article>
              </div>
            ) : (
              <div className="builder-empty">
                <p>Enter a devnet wallet public key to derive the activation path and confirm the accounts before running the local script.</p>
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}

export default App;
