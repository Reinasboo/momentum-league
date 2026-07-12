# Momentum League Submission Notes

## Core idea

Momentum League is a MatchRoom OS for World Cup fans. It turns live match state into a full social loop: sign in with Solana, follow the match, make a prediction, watch the room leaderboard move, and read an AI pundit recap that reacts to the moment.

## What the app currently includes

- A premium app shell with Live, Games, Rooms, Standings, and Setup views instead of a one-page marketing site.
- A live match panel that shows TxLINE-driven score, minute, momentum, odds, and last event data.
- A prediction challenge with wallet-gated scoring.
- A logged-in penalty mini-game for light fan engagement between live match events.
- A room studio for creating a watch party and persisting the room in the backend.
- A leaderboard plus live activity feed so the demo feels active even between score updates.
- An AI pundit module with selectable voices and a refresh action so the recap layer feels more alive.
- A builder/admin panel that previews the TxLINE devnet activation path before the local activation script is run.

## User flow in the app

1. Open the app and review the product map.
2. Sign in with a Solana wallet when available.
3. Load the live match panel from the backend.
4. Make a prediction in the challenge panel.
5. Play the penalty mini-game after wallet sign-in to add points during match downtime.
6. Create or review a room in the room studio.
7. Read the leaderboard, live activity feed, and AI pundit recap.
8. Use the builder/admin panel to preview devnet activation details when preparing a TxLINE token activation.

## Backend routes in use

- `GET /api/health` for a basic backend check.
- `GET /api/match` for the live match payload shown in the UI.
- `GET /api/rooms` and `POST /api/rooms` for room state.
- `POST /api/admin/txline/devnet/plan` for the builder/admin preview of the devnet activation path.

## TxLINE flow used by the project

- `POST /auth/guest/start` to obtain a guest JWT.
- `GET /api/fixtures/snapshot`
- `GET /api/scores/snapshot/:fixtureId?asOf=...`
- `GET /api/odds/snapshot/:fixtureId`
- `POST /api/token/activate` in the devnet activation script.

The app backend normalizes the live match snapshots into one match card, and the devnet script handles the full activation sequence when a builder/admin wants to produce a usable token locally.

## Devnet activation path

The separate builder/admin flow is intentionally split out from the fan experience.

- The preview route derives the devnet PDAs and token accounts from a wallet public key.
- The local script at `npm run txline:devnet:activate` performs the actual devnet subscription and token activation after the generated wallet is funded.
- The activated values are written to `.env.devnet.local` for local use.
- Current activation wallet public key: `HvCarSScyaWEBWmevCKTgc55L54GNotqhnZRt7us63TL`.

## Notes for judges

- The experience is currently optimized for a clean hackathon demo rather than a huge feature surface.
- Local development now fails closed if live TxLINE credentials are not active.
- Production usage must rely on live TxLINE credentials, wallet signing, and the configured backend URL.

## Requirement audit

- Fan accessibility and UX: covered by the single-page matchroom, room creation, prediction buttons, penalty game, leaderboard, and responsive redesign.
- Real-time responsiveness: covered by the backend match route refreshing TxLINE match snapshots every 15 seconds, with explicit loading and error recovery states.
- Originality and value creation: covered by the combined room, live prediction, pundit recap, leaderboard, and penalty side-loop experience.
- Commercial path: covered by premium rooms, sponsor takeovers, and season-long competitions described in the app's judging criteria section.
- Completeness and execution: mostly covered locally by sign-in, rooms, prediction scoring, penalty scoring, leaderboard, backend routes, and tests.
- Hard gate - TxLINE live input: implemented in `server.js`; the backend no longer returns demo match data when activation is missing.
- Hard gate - Solana signup: implemented with browser wallet connect plus message signing, but must be verified on the deployed site with a real wallet extension.
- Hard gate - working access: still requires a public deployed frontend or API URL.
- Hard gate - demo video: still requires a Loom or YouTube link up to 5 minutes.
- Hard gate - technical docs and endpoint list: covered in this file.
- Hard gate - TxLINE API feedback: still needs the team's final written feedback after live credential testing.

## Submission checklist

- Replace the final demo video link.
- Replace the deployment link with the public app or backend endpoint.
- Confirm the production environment variables are set for live TxLINE data.
- Verify the wallet extension flow on the deployed site.
- If showing the builder path, demonstrate the devnet preview panel and the activation script together.
