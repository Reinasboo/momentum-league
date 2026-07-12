# Momentum League Submission Notes

## Technical documentation

Momentum League is a MatchRoom OS for World Cup fans. It turns live TxLINE match data into a social fan product: users sign in with a Solana wallet, enter a live matchroom, follow score/odds/event context, make quick predictions, play a non-wagering penalty mini-game, compete on a room leaderboard, and review AI-style pundit recaps.

The core idea is that fans already watch football with a phone in their hand, but most live data products still feel like static scoreboards. Momentum League makes the feed playable. TxLINE powers the live match state, while Solana wallet sign-in gives each fan a persistent identity for rooms, points, and replayable matchday history.

## Live access

- Production frontend: https://fan-product-dun.vercel.app
- Production backend: https://momentum-league-api-production.up.railway.app
- Backend health: https://momentum-league-api-production.up.railway.app/api/health
- Live TxLINE payload: https://momentum-league-api-production.up.railway.app/api/live

The frontend is deployed on Vercel and the backend is deployed on Railway. The deployed frontend is built with `VITE_API_BASE_URL=https://momentum-league-api-production.up.railway.app`.

## Business and technical highlights

- Live matchroom UX: the app is split into Live, Games, Rooms, Standings, and Setup views, so it feels like a product rather than a one-page landing page.
- TxLINE-powered intelligence: the backend reads fixture, score, and odds snapshots, then normalizes them into a single live payload with momentum, event cards, timeline entries, Hi-Lo prompts, and replay frames.
- Solana-gated participation: users can browse the product, but room play is designed around wallet sign-in and message signing.
- Fan retention loops: predictions, Hi-Lo pressure reads, a dedicated animated penalty page, leaderboard rank, profile stats, and room activity give fans reasons to stay during quiet match periods.
- Demo resilience: replay mode stores captured TxLINE frames from the current session so judges can still inspect the product flow even if there is limited live activity during review.
- Commercial path: premium private rooms, creator-hosted matchrooms, sponsor-backed live moments, and season-long competitions can all sit on top of the same room/leaderboard model.
- Safety posture: the product is framed as fan engagement and skill-based prediction play, not betting, wagering, custody, or financial speculation.

## User flow

1. Open the deployed app and land on the Live matchroom.
2. The backend loads a World Cup-scoped TxLINE fixture and exposes score, odds, events, timeline, momentum, and replay data.
3. Sign in with a Solana wallet to unlock room participation.
4. Create or join a watch room.
5. Make live predictions and Hi-Lo pressure reads based on TxLINE updates.
6. Open the Penalty page and play the animated keeper/ball mini-game during downtime.
7. Watch the leaderboard, profile stats, activity feed, and AI-style pundit recap update around the room.
8. Use Setup to verify TxLINE readiness, replay frames, monetization strategy, and devnet activation details.

## App backend routes

- `GET /api/health` checks backend health, TxLINE base URL, credential readiness, demo-mode state, and configured World Cup league IDs.
- `GET /api/live` returns the normalized live matchroom payload used by the frontend.
- `GET /api/live/events` returns event cards derived from the latest live fixture, score, momentum, and odds data.
- `GET /api/live/timeline` returns timeline entries derived from the current live frame.
- `GET /api/live/replay` returns captured TxLINE replay frames from this backend session.
- `GET /api/match` returns the lower-level live match payload.
- `GET /api/rooms` lists persisted rooms.
- `POST /api/rooms` creates a watch room.
- `GET /api/rooms/:roomId` returns one room.
- `GET /api/rooms/:roomId/invite` returns a shareable room invite URL.
- `POST /api/rooms/:roomId/predictions` settles a room prediction against the latest normalized TxLINE event type.
- `POST /api/rooms/:roomId/hi-lo` settles a Hi-Lo pressure read against the latest live momentum frame.
- `GET /api/leaderboard?roomId=...` returns a room leaderboard.
- `POST /api/admin/txline/devnet/plan` previews the TxLINE devnet activation accounts for a builder/admin wallet.

## TxLINE endpoints used

- `POST /auth/guest/start` obtains a guest JWT for TxLINE access.
- `GET /api/fixtures/snapshot` loads available fixtures from TxLINE.
- `GET /api/scores/snapshot/:fixtureId?asOf=...` loads the latest score snapshot for the selected fixture.
- `GET /api/odds/snapshot/:fixtureId` loads the latest odds snapshot for the selected fixture.
- `POST /api/token/activate` is used by the devnet activation script after the Solana activation transaction is completed.

The backend currently prefers configured World Cup league IDs through `TXLINE_WORLD_CUP_LEAGUE_IDS`, defaulting to `72` for the devnet feed observed during testing. It picks active matches first, then the next upcoming fixture, and only falls back to a past fixture if no future fixture exists. This avoids accidentally presenting unrelated or already-played devnet fixtures as the hackathon World Cup feed.

## Deployment and verification

- Railway backend service: `momentum-league-api`
- Railway public URL: https://momentum-league-api-production.up.railway.app
- Railway health check: `/api/health`
- Railway runtime: Node 22 via `NIXPACKS_NODE_VERSION=22`
- Vercel project: `fan-product`
- Vercel production alias: https://fan-product-dun.vercel.app
- Solana network: devnet
- TxLINE activation wallet: `HvCarSScyaWEBWmevCKTgc55L54GNotqhnZRt7us63TL`
- Activation wallet balance verified: `4.99586664 SOL`
- Production `/api/health` verified with guest JWT present, API token present, and demo mode off.
- Production `/api/live` verified with France vs Spain, fixture `18237038`, league `72`, `timingStatus: upcoming`, source `txline`.

## TxLINE API feedback

Overall, TxLINE was strong as a product-building primitive because the core sports objects are exposed through simple snapshot endpoints. Once credentials were activated, the app could fetch fixtures, scores, and odds from the backend and turn them into a consumer experience without needing to build a sportsbook-style data pipeline first. The clean separation between fixtures, score snapshots, and odds snapshots made it straightforward to compose higher-level product features like event cards, momentum reads, Hi-Lo prompts, and replay frames.

What we liked most:

- The snapshot model is easy to integrate into a hackathon product.
- The API shape supports real consumer use cases beyond a basic scoreboard.
- Devnet activation made it possible to test the full access flow without mainnet spend.
- Odds and scores can be combined into a richer fan-facing interpretation layer.

Where we hit friction:

- Fixture discovery needed more metadata in practice. On devnet, unrelated fixtures appeared alongside World Cup-like fixtures, so we had to add explicit league filtering and expose the selected league in the UI.
- Timestamp handling was not obvious at first because fixture `StartTime` arrived as a numeric millisecond timestamp, while many app parsers assume ISO strings.
- The product would benefit from clearer World Cup documentation around canonical league IDs, fixture selection, and which devnet fixtures are representative of the hackathon feed.
- Error responses and activation states need to be surfaced carefully in the app, because a missing token, guest JWT, or wrong league selection can otherwise look like a product bug instead of an integration/setup issue.

If we continued after the hackathon, the main TxLINE improvements we would want are stronger fixture discovery filters, explicit competition metadata in every snapshot response, and a small "known good World Cup fixture" endpoint or example for builders.

## Devnet activation path

The separate builder/admin flow is intentionally split out from the fan experience.

- The preview route derives the devnet PDAs and token accounts from a wallet public key.
- The local script at `npm run txline:devnet:activate` performs the actual devnet subscription and token activation after the generated wallet is funded.
- The activated values are written to `.env.devnet.local` for local use.
- Current activation wallet public key: `HvCarSScyaWEBWmevCKTgc55L54GNotqhnZRt7us63TL`.

## Notes for judges

- The experience is currently optimized for a clean hackathon demo rather than a huge feature surface.
- Local development now fails closed if live TxLINE credentials are not active.
- Production usage relies on live TxLINE credentials, wallet signing, and the Railway backend URL configured into the Vercel build.
- Browser wallet signing should be tested by judges with a wallet extension such as Phantom or Solflare.

## Requirement audit

- Fan accessibility and UX: covered by the multi-view matchroom, room creation, prediction buttons, penalty game, leaderboard, and responsive redesign.
- Real-time responsiveness: covered by the backend match route refreshing TxLINE match snapshots every 15 seconds, with explicit loading and error recovery states.
- Originality and value creation: covered by the combined room, live prediction, pundit recap, leaderboard, and penalty side-loop experience.
- Commercial path: covered by premium rooms, sponsor takeovers, and season-long competitions described in the app's judging criteria section.
- Completeness and execution: mostly covered locally by sign-in, rooms, prediction scoring, penalty scoring, leaderboard, backend routes, and tests.
- Hard gate - TxLINE live input: implemented in `server.js`; the backend no longer returns demo match data when activation is missing.
- Hard gate - Solana signup: implemented with browser wallet connect plus message signing; activation wallet and devnet balance have been verified locally.
- Hard gate - working access: covered by the deployed Vercel frontend and Railway backend URLs above.
- Hard gate - demo video: still requires a Loom or YouTube link up to 5 minutes.
- Hard gate - technical docs and endpoint list: covered in this file.
- Hard gate - TxLINE API feedback: covered in this file.

## Submission checklist

- Replace the final demo video link.
- Public app and backend links are included above.
- Production environment variables are set for live TxLINE data on Railway and Vercel.
- Verify the wallet extension flow on the deployed site before recording the final demo video.
- If showing the builder path, demonstrate the devnet preview panel and the activation script together.
