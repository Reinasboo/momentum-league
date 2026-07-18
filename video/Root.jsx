import React from 'react';
import {
  AbsoluteFill,
  Audio,
  Composition,
  Img,
  Sequence,
  registerRoot,
  staticFile,
  interpolate,
  spring,
  useCurrentFrame,
  useVideoConfig
} from 'remotion';
import { loadFont } from '@remotion/google-fonts/Inter';

loadFont('normal', {
  weights: ['400', '600', '700', '800', '900']
});

const fps = 30;
const duration = 4200;
const colors = {
  bg: '#101713',
  bg2: '#17221b',
  paper: '#fffef8',
  ink: '#17211b',
  muted: '#657168',
  grass: '#1f6b45',
  grass2: '#2d8a5a',
  gold: '#bc8f2e',
  blue: '#244d7a',
  white: '#ffffff'
};

const verified = {
  frontend: 'fan-product-dun.vercel.app',
  backend: 'momentum-league-api-production.up.railway.app',
  fixture: 'France vs Spain',
  fixtureId: '18237038',
  league: 'World Cup league 72',
  mode: 'TxLINE live mode',
  wallet: 'HvCar...63TL'
};

const scenes = [
  {
    from: 0,
    duration: 210,
    title: 'Momentum League',
    kicker: 'World Cup MatchRoom OS',
    copy: 'Turns live TxLINE match data into rooms, predictions, mini-games, leaderboards, and pundit recaps.',
    image: '01-live-matchroom.png',
    tags: ['Vercel frontend', 'Railway backend', 'Solana sign-in']
  },
  {
    from: 210,
    duration: 330,
    title: '1. Live matchroom',
    kicker: verified.mode,
    copy: `${verified.fixture} is loaded from ${verified.league}, fixture ${verified.fixtureId}.`,
    image: '01-live-matchroom.png',
    tags: ['score', 'timeline', 'momentum', 'events']
  },
  {
    from: 540,
    duration: 330,
    title: '2. Solana wallet identity',
    kicker: 'Gated participation',
    copy: 'Fans can browse, then sign a wallet message to unlock rooms, prediction points, and matchday history.',
    image: '02-wallet-signed.png',
    tags: ['connect()', 'signMessage()', verified.wallet]
  },
  {
    from: 870,
    duration: 360,
    title: '3. Prediction games',
    kicker: 'Non-wagering fan loops',
    copy: 'Quick calls like Goal Next and Hi-Lo settle against TxLINE-derived event and pressure frames.',
    image: '04-prediction-locked.png',
    tags: ['Goal next', 'Hi-Lo', 'room points']
  },
  {
    from: 1230,
    duration: 390,
    title: '4. Penalty arena',
    kicker: 'Downtime becomes playable',
    copy: 'Keeper tells, power timing, shot direction, saves, goals, and streaks keep fans engaged between real events.',
    image: '06-penalty-shot.png',
    tags: ['keeper tell', 'power meter', 'animated shot']
  },
  {
    from: 1620,
    duration: 330,
    title: '5. Watch rooms',
    kicker: 'Social matchday layer',
    copy: 'Create a room, invite friends, share a board, and keep every match reaction tied to a persistent fan identity.',
    image: '07-room-created.png',
    tags: ['create room', 'invite link', 'room roster']
  },
  {
    from: 1950,
    duration: 360,
    title: '6. Standings and AI-style punditry',
    kicker: 'Retention after every swing',
    copy: 'Leaderboards, fan profiles, activity feeds, and tactical recap modes make the room feel alive.',
    image: '08-standings-pundit.png',
    tags: ['rank', 'accuracy', 'activity feed', 'pundit voice']
  },
  {
    from: 2310,
    duration: 330,
    title: '7. Replay resilience',
    kicker: 'Built for judge review',
    copy: 'Captured TxLINE frames keep the product inspectable even when the live match is quiet.',
    image: '08-standings-pundit.png',
    tags: ['captured frames', 'live snapshots', 'demo safe']
  },
  {
    from: 2640,
    duration: 390,
    title: '8. Builder setup',
    kicker: 'TxLINE devnet activation path',
    copy: 'The setup view verifies credentials, devnet accounts, activation command, and environment readiness.',
    image: '09-setup-activation.png',
    tags: ['guest JWT', 'API token', 'devnet wallet']
  },
  {
    from: 3030,
    duration: 360,
    title: 'Under the hood',
    kicker: 'What judges can verify',
    copy: 'React and Vite frontend, Express backend, TxLINE snapshots, Solana Web3 wallet signing, Vitest coverage, deployed to Vercel and Railway.',
    image: '01-live-matchroom.png',
    tags: ['React', 'Express', 'TxLINE API', 'Solana Web3.js', 'Vitest']
  },
  {
    from: 3390,
    duration: 330,
    title: 'Commercial path',
    kicker: 'From hackathon demo to fan product',
    copy: 'Premium private rooms, creator-hosted matchrooms, sponsor-backed moments, and season-long competitions fit the same room engine.',
    image: '07-room-created.png',
    tags: ['premium rooms', 'sponsors', 'creators']
  },
  {
    from: 3720,
    duration: 480,
    title: 'Live now',
    kicker: 'Momentum League',
    copy: `${verified.frontend}  |  ${verified.backend}`,
    image: '01-live-matchroom.png',
    tags: ['TxLINE live input', 'Solana signup', 'working deployment']
  }
];

const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' };

function Ambient() {
  const frame = useCurrentFrame();
  const pulse = Math.sin(frame * 0.024) * 0.5 + 0.5;
  return (
    <AbsoluteFill
      style={{
        background: `
          radial-gradient(circle at ${28 + pulse * 10}% ${18 + pulse * 8}%, rgba(188,143,46,0.28), transparent 28%),
          radial-gradient(circle at ${82 - pulse * 7}% 72%, rgba(36,77,122,0.24), transparent 30%),
          linear-gradient(135deg, ${colors.bg}, ${colors.bg2})
        `
      }}
    />
  );
}

function FadeIn({ children, delay = 0, y = 28, style }) {
  const frame = useCurrentFrame();
  const { fps: localFps } = useVideoConfig();
  const progress = spring({ frame: frame - delay, fps: localFps, config: { damping: 200 } });
  return (
    <div
      style={{
        opacity: progress,
        transform: `translateY(${interpolate(progress, [0, 1], [y, 0], clamp)}px)`,
        ...style
      }}
    >
      {children}
    </div>
  );
}

function Tag({ children, index }) {
  return (
    <FadeIn delay={26 + index * 7} y={12}>
      <span
        style={{
          display: 'inline-flex',
          minHeight: 36,
          alignItems: 'center',
          borderRadius: 999,
          padding: '7px 13px',
          border: '1px solid rgba(255,255,255,0.22)',
          background: 'rgba(255,255,255,0.09)',
          color: 'rgba(255,255,255,0.86)',
          fontSize: 24,
          fontWeight: 700,
          whiteSpace: 'nowrap'
        }}
      >
        {children}
      </span>
    </FadeIn>
  );
}

function BrowserFrame({ image, index }) {
  const frame = useCurrentFrame();
  const { fps: localFps } = useVideoConfig();
  const progress = spring({ frame: frame - 10, fps: localFps, config: { damping: 200 } });
  const float = Math.sin((frame + index * 20) * 0.025) * 5;
  return (
    <div
      style={{
        width: 1030,
        height: 644,
        borderRadius: 22,
        overflow: 'hidden',
        background: colors.paper,
        border: '1px solid rgba(255,255,255,0.38)',
        boxShadow: '0 38px 90px rgba(0,0,0,0.36)',
        transform: `translateY(${interpolate(progress, [0, 1], [38, float], clamp)}px) scale(${interpolate(progress, [0, 1], [0.96, 1], clamp)})`,
        opacity: progress
      }}
    >
      <div
        style={{
          height: 46,
          background: '#edf1e9',
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          padding: '0 18px',
          borderBottom: '1px solid #dce2d7'
        }}
      >
        {[0, 1, 2].map((dot) => (
          <span key={dot} style={{ width: 13, height: 13, borderRadius: 99, background: ['#b8473c', '#bc8f2e', '#1f6b45'][dot] }} />
        ))}
        <span
          style={{
            marginLeft: 18,
            height: 26,
            width: 520,
            borderRadius: 999,
            background: '#fffef8',
            color: colors.muted,
            fontSize: 15,
            display: 'flex',
            alignItems: 'center',
            paddingLeft: 16
          }}
        >
          https://{verified.frontend}
        </span>
      </div>
      <Img
        src={staticFile(`video-assets/screenshots/${image}`)}
        style={{ width: '100%', height: 598, objectFit: 'cover', objectPosition: 'top center' }}
      />
    </div>
  );
}

function StaticBrowserFrame({ image }) {
  return (
    <div
      style={{
        width: 560,
        height: 350,
        borderRadius: 18,
        overflow: 'hidden',
        background: colors.paper,
        border: '1px solid rgba(255,255,255,0.38)',
        boxShadow: '0 30px 70px rgba(0,0,0,0.36)'
      }}
    >
      <div
        style={{
          height: 34,
          background: '#edf1e9',
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          padding: '0 14px',
          borderBottom: '1px solid #dce2d7'
        }}
      >
        {[0, 1, 2].map((dot) => (
          <span key={dot} style={{ width: 10, height: 10, borderRadius: 99, background: ['#b8473c', '#bc8f2e', '#1f6b45'][dot] }} />
        ))}
      </div>
      <Img
        src={staticFile(`video-assets/screenshots/${image}`)}
        style={{ width: '100%', height: 316, objectFit: 'cover', objectPosition: 'top center' }}
      />
    </div>
  );
}

function Scene({ scene, index }) {
  const frame = useCurrentFrame();
  const sceneExit = interpolate(frame, [scene.duration - 24, scene.duration], [1, 0], clamp);
  return (
    <AbsoluteFill style={{ opacity: sceneExit }}>
      <Ambient />
      <div
        style={{
          position: 'absolute',
          inset: 0,
          padding: '74px 80px',
          display: 'grid',
          gridTemplateColumns: '650px 1fr',
          gap: 58,
          alignItems: 'center'
        }}
      >
        <div>
          <FadeIn>
            <div
              style={{
                color: colors.gold,
                textTransform: 'uppercase',
                letterSpacing: 5,
                fontSize: 24,
                fontWeight: 900,
                marginBottom: 24
              }}
            >
              {scene.kicker}
            </div>
          </FadeIn>
          <FadeIn delay={8}>
            <h1
              style={{
                margin: 0,
                color: colors.white,
                fontSize: index === 0 || index === scenes.length - 1 ? 108 : 76,
                lineHeight: 0.96,
                fontWeight: 900,
                letterSpacing: 0
              }}
            >
              {scene.title}
            </h1>
          </FadeIn>
          <FadeIn delay={18}>
            <p
              style={{
                marginTop: 30,
                color: 'rgba(255,255,255,0.82)',
                fontSize: 34,
                lineHeight: 1.28,
                fontWeight: 500
              }}
            >
              {scene.copy}
            </p>
          </FadeIn>
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginTop: 34 }}>
            {scene.tags.map((tag, tagIndex) => (
              <Tag key={tag} index={tagIndex}>{tag}</Tag>
            ))}
          </div>
        </div>
        <BrowserFrame image={scene.image} index={index} />
      </div>
      <Progress from={scene.from} duration={duration} />
    </AbsoluteFill>
  );
}

function Progress({ from, duration: total }) {
  const frame = useCurrentFrame();
  const progress = interpolate(frame + from, [0, total], [0, 1], clamp);
  return (
    <div
      style={{
        position: 'absolute',
        left: 80,
        right: 80,
        bottom: 44,
        height: 7,
        borderRadius: 999,
        overflow: 'hidden',
        background: 'rgba(255,255,255,0.14)'
      }}
    >
      <div
        style={{
          width: `${progress * 100}%`,
          height: '100%',
          background: `linear-gradient(90deg, ${colors.gold}, ${colors.grass2})`
        }}
      />
    </div>
  );
}

export function MomentumLeagueDemo() {
  return (
    <AbsoluteFill style={{ fontFamily: 'Inter, Arial, sans-serif', background: colors.bg }}>
      <Audio src={staticFile('video-assets/audio/demo-bed.wav')} volume={0.16} />
      {scenes.map((scene, index) => (
        <Sequence key={scene.title} from={scene.from} durationInFrames={scene.duration} premountFor={fps}>
          <Scene scene={scene} index={index} />
        </Sequence>
      ))}
    </AbsoluteFill>
  );
}

export function Thumbnail() {
  return (
    <AbsoluteFill style={{ fontFamily: 'Inter, Arial, sans-serif' }}>
      <Ambient />
      <div style={{ position: 'absolute', left: 92, top: 96, width: 790 }}>
        <div style={{ color: colors.gold, fontSize: 34, fontWeight: 900, letterSpacing: 5, textTransform: 'uppercase' }}>
          Hackathon demo
        </div>
        <h1 style={{ margin: '18px 0 0', color: colors.white, fontSize: 118, lineHeight: 0.94, fontWeight: 900 }}>
          Momentum League
        </h1>
        <p style={{ color: 'rgba(255,255,255,0.84)', marginTop: 26, fontSize: 38, lineHeight: 1.25 }}>
          Live TxLINE matchrooms with Solana wallet identity.
        </p>
      </div>
      <div style={{ position: 'absolute', right: 52, bottom: 72 }}>
        <StaticBrowserFrame image="01-live-matchroom.png" />
      </div>
    </AbsoluteFill>
  );
}

export const RemotionRoot = () => (
  <>
    <Composition
      id="MomentumLeagueDemo"
      component={MomentumLeagueDemo}
      durationInFrames={duration}
      fps={fps}
      width={1920}
      height={1080}
    />
    <Composition
      id="MomentumLeagueThumbnail"
      component={Thumbnail}
      durationInFrames={1}
      fps={fps}
      width={1280}
      height={720}
    />
  </>
);

registerRoot(RemotionRoot);
