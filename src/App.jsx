import { useEffect, useMemo, useState } from 'react';
import { formatAddress, getConnectionButtonLabel, scorePrediction, sortLeaderboard } from './utils/gameLogic';

const API_BASE = import.meta.env.VITE_API_BASE_URL || 'http://localhost:3001';

const initialMatch = {
  home: 'Live home',
  away: 'Live away',
  minute: 0,
  score: '0 - 0',
  momentum: 'Waiting for TxLINE',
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
  { id: 'left', label: 'Left corner' },
  { id: 'center', label: 'Down the middle' },
  { id: 'right', label: 'Right corner' }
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
    title: 'Predict, shoot, climb',
    copy: 'Quick prediction and penalty loops keep the room busy between real match events without drifting into wagering.'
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

function buildFeedItem(title, detail, tone = 'neutral') {
  return {
    id: `${title}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    title,
    detail,
    tone
  };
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
  const [penaltyStatus, setPenaltyStatus] = useState('Sign in, pick a corner, and settle one quick penalty.');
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

  const loadBackendData = async () => {
    setMatchLoading(true);
    setMatchError('');

    try {
      const [healthRes, matchRes, roomsRes] = await Promise.all([
        fetch(`${API_BASE}/api/health`),
        fetch(`${API_BASE}/api/match`),
        fetch(`${API_BASE}/api/rooms`)
      ]);

      const healthData = await healthRes.json().catch(() => ({}));
      const matchData = await matchRes.json().catch(() => ({}));
      const roomsData = await roomsRes.json().catch(() => ({}));

      if (healthRes.ok) {
        setApiStatus(healthData.txline || null);
      }

      if (!matchRes.ok) {
        throw new Error(matchData.error || 'Live TxLINE data is not ready yet.');
      }

      setMatch(matchData);
      setActivityFeed((prev) => [
        buildFeedItem('Match refreshed', `${matchData.home} vs ${matchData.away} at ${matchData.minute}' with ${matchData.score}.`, 'accent'),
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
  }, []);

  const leaderboard = useMemo(() => sortLeaderboard(players), [players]);
  const scoreParts = useMemo(() => String(match.score).split(' - '), [match.score]);
  const liveSignals = useMemo(() => [
    { label: 'Live minute', value: `${match.minute}'` },
    { label: 'Scoreline', value: match.score },
    { label: 'Market odds', value: match.odds },
    { label: 'Match read', value: match.momentum }
  ], [match]);
  const punditNotes = useMemo(() => [
    {
      title: 'Momentum read',
      detail: match.source === 'txline'
        ? `The live feed says ${match.home} vs ${match.away} is still live at ${match.minute}'.`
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
  ], [match, signedIn]);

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

    return `At ${match.minute}', the room should read ${match.home} vs ${match.away} as a live swing, not a finished story.`;
  }, [match, punditVoiceId]);

  const penaltyRate = useMemo(() => {
    if (!penaltyAttempts) return '0%';
    return `${Math.round((penaltyGoals / penaltyAttempts) * 100)}%`;
  }, [penaltyAttempts, penaltyGoals]);

  const handleSignIn = async () => {
    if (signingIn) return;

    const provider = window?.solana;
    if (!provider?.connect || typeof provider?.signMessage !== 'function') {
      setFeedback('Install a Solana wallet that supports message signing to join.');
      return;
    }

    setSigningIn(true);
      setFeedback('Connecting your wallet...');

    try {
      const response = await provider.connect();
      const connectedAddress = response?.publicKey?.toString?.() || response?.publicKey || '7x9a1b2c3d4e5f6';
      const loginMessage = `Sign in to Momentum League for live World Cup predictions as ${connectedAddress}`;
      const encodedMessage = new TextEncoder().encode(loginMessage);
      let signedPayload;

      try {
        signedPayload = await provider.signMessage(encodedMessage, 'utf8');
      } catch {
        signedPayload = await provider.signMessage(encodedMessage);
      }

      setWallet(connectedAddress);
      setProof(signedPayload?.signature ? `${signedPayload.signature.length} bytes` : 'signed');
      setSignedIn(true);
      setProviderAvailable(true);
      setFeedback('Wallet signed in. You are ready for live predictions.');
      setActivityFeed((prev) => [buildFeedItem('Wallet connected', formatAddress(connectedAddress), 'signal'), ...prev].slice(0, 5));
    } catch {
      setFeedback('Wallet sign-in was cancelled. You can try again when ready.');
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

    const isCorrect = choiceId === 'goal';
    const points = scorePrediction(choiceId, 'goal', timeLeft);
    const selectedChoice = challengeOptions.find((option) => option.id === choiceId);

    setSelectedOption(choiceId);
    setPlayers((prev) => {
      const hasUser = prev.some((player) => player.name === 'You');
      if (!hasUser) {
        return [{ id: 'you', name: 'You', wallet: wallet || 'connected-wallet', score: points }, ...prev];
      }

      return prev.map((player) => player.name === 'You' ? { ...player, score: player.score + points } : player);
    });
    setFeedback(isCorrect ? 'Perfect read. The momentum flipped in your favor.' : 'The market moved differently. Try the next round.');
    setActivityFeed((prev) => [buildFeedItem(selectedChoice?.label || 'Prediction locked', selectedChoice?.detail || 'The room is waiting on the next swing.', isCorrect ? 'signal' : 'neutral'), ...prev].slice(0, 5));

    if (roomId) {
      try {
        await fetch(`${API_BASE}/api/rooms/${roomId}/predictions`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ playerName: 'You', selection: choiceId })
        });
      } catch {
        // Ignore backend sync failures in the demo flow.
      }
    }
  };

  const handlePenaltyKick = (directionId) => {
    if (!signedIn) {
      setPenaltyStatus('Sign in with Solana to take penalties.');
      setFeedback('Sign in with Solana first to unlock the penalty game.');
      return;
    }

    const directionIndex = penaltyOptions.findIndex((option) => option.id === directionId);
    const keeperIndex = (Date.now() + match.minute + penaltyAttempts) % penaltyOptions.length;
    const shotChoice = penaltyOptions[directionIndex] || penaltyOptions[0];
    const keeperChoice = penaltyOptions[keeperIndex];
    const scored = shotChoice.id !== keeperChoice.id;
    const points = scored ? 35 + Math.min(penaltyStreak * 5, 25) : 0;

    setPenaltyDirection(shotChoice.id);
    setPenaltyKeeper(keeperChoice.id);
    setPenaltyAttempts((prev) => prev + 1);

    if (scored) {
      setPenaltyGoals((prev) => prev + 1);
      setPenaltyStreak((prev) => prev + 1);
      setPenaltyStatus(`Goal. Keeper went ${keeperChoice.label.toLowerCase()}, you picked ${shotChoice.label.toLowerCase()}.`);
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
    setPenaltyStatus(`Saved. Keeper read ${shotChoice.label.toLowerCase()}.`);
    setActivityFeed((prev) => [buildFeedItem('Penalty saved', 'The keeper guessed right. Take another one.', 'neutral'), ...prev].slice(0, 5));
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
  const txlineReady = Boolean(apiStatus?.hasGuestJwt && apiStatus?.hasApiToken && !apiStatus?.demoMode);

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
            {txlineReady ? 'TxLINE active' : 'TxLINE not active'}
          </span>
          <span className="status-chip">{match.source === 'txline' ? `Fixture ${match.fixtureId || 'live'}` : 'No live fixture loaded'}</span>
          <span className="status-chip">{signedIn ? `Wallet ${formatAddress(wallet)}` : 'Wallet required for play'}</span>
        </div>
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
            <a className="ghost-btn" href="#map">
              See the product map
            </a>
          </div>

          <div className="status-strip" aria-live="polite">
            <span className={match.source === 'txline' ? 'status-chip status-chip-live' : 'status-chip status-chip-demo'}>
              {match.source === 'txline' ? 'TxLINE live input' : 'TxLINE activation required'}
            </span>
            <span className="status-chip">{signedIn ? `Signed in / ${formatAddress(wallet)}` : 'Solana sign-in required'}</span>
            <span className="status-chip">{signedIn ? 'Penalty game unlocked' : 'Penalty game locked'}</span>
            {proof && <span className="status-chip">Proof: {proof}</span>}
          </div>
        </div>

        <div className="hero-visual">
          <div className="pitch-lens" aria-hidden="true" />
          <div className="hero-stat-card">
            <span className="stat-label">Now live</span>
            <h3>{match.home} vs {match.away}</h3>
            <p>{match.minute}' / {match.score} / {match.momentum}</p>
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
              <p className="eyebrow">Live Match</p>
              <h2>{match.home} vs {match.away}</h2>
            </div>
            <button className="pill pill-button" type="button" onClick={loadBackendData} disabled={matchLoading}>
              {matchLoading ? 'Refreshing...' : `${match.minute}'`}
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
                  <small>{match.momentum}</small>
                </div>
                <div>
                  <h3>{match.away}</h3>
                  <p className="score-value">{scoreParts[1] || 0}</p>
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
                  <p><strong>Data source:</strong> {match.source === 'txline' ? `TxLINE live input${match.endpoint ? ` / ${match.endpoint}` : ''}` : 'TxLINE live input required'}</p>
                </article>
                <article className="info-card">
                  <p><strong>Watch room:</strong> {roomName}</p>
                  <p><strong>Status:</strong> {roomStatus}</p>
                </article>
              </div>
            </div>
          )}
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
          {matchError && <p className="room-status">Live predictions unlock after TxLINE returns an active fixture.</p>}

          <div className="options-grid">
            {challengeOptions.map((option) => (
              <button key={option.id} className="choice-btn" onClick={() => handlePredict(option.id)} type="button" disabled={!signedIn || Boolean(matchError)}>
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

      <section className="panel penalty-panel" id="penalty">
        <div className="panel-heading panel-heading-stack">
          <div>
            <p className="eyebrow">Fun penalty</p>
            <h2>Take one while the match breathes</h2>
          </div>
          <p className="section-copy">
            A logged-in side game for downtime between live events. It keeps the room playful without turning the product into betting.
          </p>
        </div>

        <div className="penalty-layout">
          <div className="penalty-pitch" aria-label="Penalty shootout game">
            <div className="goal-frame" aria-hidden="true">
              <span className="goal-net goal-net-left" />
              <span className="goal-net goal-net-center" />
              <span className="goal-net goal-net-right" />
              {penaltyKeeper && <span className={`keeper keeper-${penaltyKeeper}`} />}
              {penaltyDirection && <span className={`shot shot-${penaltyDirection}`} />}
            </div>
            <div className="penalty-spot" aria-hidden="true" />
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

            <p className="room-status">{penaltyStatus}</p>

            <div className="penalty-choice-row" role="group" aria-label="Choose penalty direction">
              {penaltyOptions.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  className={penaltyDirection === option.id ? 'penalty-choice penalty-choice-active' : 'penalty-choice'}
                  onClick={() => handlePenaltyKick(option.id)}
                  disabled={!signedIn}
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
