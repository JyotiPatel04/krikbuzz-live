# Krikbuzz Live

Production-style real-time cricket match centre built with React, Vite, Express, MongoDB, Mongoose, native `ws`, JWT authentication, Zod, and optional Gemini AI.

## Features

- JWT signup/login and server-provisioned admin roles
- Persistent, visibly labelled synthetic demo match with one delivery every configured interval
- Race-resistant native WebSocket replay for reconnecting clients
- Cricket scorecards with extras, batter/bowler figures, partnerships, fall of wickets, chase requirements, and match results
- Over predictions, pre-match winner predictions, and settled fan leaderboard
- Optional CricketData current-match score sync; provider data is never replaced with simulator output
- Rate-limited fan chat with deterministic and Gemini moderation
- Grounded AI commentary and Ask the Match facts
- Responsive premium dark sports interface

## Requirements

- Node.js 20.19+
- MongoDB local instance or MongoDB Atlas
- Optional Gemini API key

## Installation

```powershell
cd C:\Users\jyoti\OneDrive\Desktop\krikbuzz-live
npm install
copy .env.example .env
```

Set `MONGODB_URI`, `JWT_SECRET`, and `CLIENT_URL`. Start MongoDB, then run:

```powershell
npm run dev
```

Frontend: `http://localhost:5173`
Backend: `http://localhost:5000`

## Environment

| Variable | Purpose |
|---|---|
| `PORT` | Backend port, default 5000 |
| `MONGODB_URI` | MongoDB connection URI |
| `JWT_SECRET` | JWT signing secret |
| `JWT_EXPIRES_IN` | Token lifetime |
| `CLIENT_URL` | Allowed frontend origin |
| `SIMULATOR_INTERVAL_MS` | Delivery interval, default 3000 |
| `GEMINI_API_KEY` | Optional Gemini key |
| `GEMINI_MODEL` | Gemini model name |
| `CRICKET_DATA_PROVIDER` | Optional; set to `cricapi` only with a CricketData API key |
| `CRICKET_API_KEY` | Server-only API key from CricketData; never use a `VITE_` prefix |
| `CRICKET_POLL_INTERVAL_MS` | Provider polling interval; defaults to 300000 ms |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Protected initial admin provisioning |

## Admin provisioning

```powershell
$env:ADMIN_EMAIL="admin@example.com"
$env:ADMIN_PASSWORD="StrongPassword123"
npm run seed:admin
```

## API

```text
GET  /api/health
POST /api/auth/signup
POST /api/auth/login
GET  /api/matches
GET  /api/matches/:id
GET  /api/matches/:id/scorecard
GET  /api/matches/:id/balls?since=0
GET  /api/matches/:id/balls?recent=12
GET  /api/provider/status
POST /api/matches/:id/predictions
GET  /api/matches/:id/leaderboard
POST /api/matches/:id/chat
POST /api/matches/:id/ask
POST /api/matches/:id/simulate
```

Additional routes:

```text
GET  /api/teams
GET  /api/teams/:id
GET  /api/players
GET  /api/players/:id
GET  /api/profile
PATCH /api/profile
GET  /api/profile/predictions
GET  /api/matches/:id/chat
GET  /api/matches/:id/analysis
POST /api/auth/logout
GET  /api/admin/stats
GET  /api/admin/users
POST /api/admin/provider/sync
POST /api/admin/matches
PATCH /api/admin/matches/:id
POST /api/admin/teams
POST /api/admin/players
```

Example requests:

```powershell
curl http://localhost:5000/api/health
curl -X POST http://localhost:5000/api/auth/signup -H "Content-Type: application/json" -d '{"name":"Fan User","email":"fan@example.com","password":"StrongPassword123"}'
curl -X POST http://localhost:5000/api/matches/demo/predictions -H "Authorization: Bearer TOKEN" -H "Content-Type: application/json" -d '{"innings":1,"over":0,"bucket":"6-10"}'
```

## WebSocket

```text
ws://localhost:5000/ws?matchId=demo&since=0
```

The client stores its last successful sequence locally, reconnects with exponential backoff, ignores duplicate sequences, detects gaps, and requests replay. Replay first reads MongoDB, while new events are buffered and serialized through the match queue.

## Testing

```powershell
npm test
npm run test:ws
npm run build
npm audit --audit-level=high
```

The 50-client script uses `WS_URL` and `WS_CLIENTS` environment variables.

### Latest verification log

Verified locally on 2026-12-27:

- `npm test`: server 26/26 and client 1/1 passed; the MongoDB-backed integration suite passed.
- `npm run build`: passed.
- `npm audit --audit-level=high`: zero vulnerabilities.
- CricketData endpoint/normalization tests use mocked HTTP data. No live CricketData request is claimed; a compatible CricketData credential has not been verified.

## Deployment

- `render.yaml` deploys the API on Render's Free plan in demo mode; no live-score provider key is required. Free services can sleep after 15 minutes idle and may take about a minute to wake.
- In Render, set `MONGODB_URI` and `CLIENT_URL` to the MongoDB Atlas URI and deployed Vercel origin. Keep the generated `JWT_SECRET`.
- Deploy `client/` to Vercel and set `VITE_API_URL` to `https://<render-service>.onrender.com/api` and `VITE_WS_URL` to `wss://<render-service>.onrender.com`.
- To enable live CricketData sync, configure `CRICKET_DATA_PROVIDER=cricapi` and a valid CricketData API key in the server environment only. The CricketData adapter does not accept Roanuz keys.

## Scaling

The hub is structured for local Redis Pub/Sub: each instance owns local WebSocket clients and may publish database-generated ball events to a shared channel. MongoDB remains authoritative for replay. Add a shared Redis adapter before enabling multiple API instances.

## Real cricket data

The app supports **CricketData (formerly CricAPI)** current-match syncing. Create an account at [CricketData](https://cricketdata.org/signup.aspx), obtain an API key, then set the server-only values in `.env`:

```text
CRICKET_DATA_PROVIDER=cricapi
CRICKET_API_KEY=your-key-from-cricketdata
CRICKET_POLL_INTERVAL_MS=300000
```

Restart the backend. `GET /api/provider/status` reports configuration and the last successful sync without revealing the key. An admin can trigger `POST /api/admin/provider/sync`, or the server syncs automatically every five minutes. Provider match totals are saved to MongoDB and score changes are broadcast over WebSocket. The current-matches feed provides match status and innings totals; it does **not** provide player-level scorecards or ball-by-ball commentary in the endpoint used here. Those UI areas explicitly report that data is unavailable rather than generating substitute scores. Over predictions are disabled for provider matches because delivery-level results are not supplied.

Without a compatible CricketData key, the only automatically live match is the clearly labelled synthetic `Krikbuzz XI` vs `Sample XI` demo. Demo deliveries never get attributed to CricketData or shown as actual cricket results. No provider key is bundled or committed.

Chat moderation requires `GEMINI_API_KEY`. If it is missing, malformed, or unavailable, messages are rejected rather than stored without moderation. Ball commentary has a deterministic fallback. Commentary requests are batched asynchronously to reduce provider calls. Interactive AI requests surface provider rate limits/unavailability; the previously tested free tier reported 5 requests per minute, so production AI usage may require quota changes in AI Studio. Set `VITE_API_URL` and `VITE_WS_URL` to the deployed API and WebSocket endpoints for production.

## Remaining limitations

- Gemini requires a valid API key for chat moderation and generated analysis; match facts and deterministic commentary remain available without it.
- CricketData requires the user's own API key. Live provider sync cannot be tested until that key is configured; provider plan quotas and coverage are external dependencies.
- CricketData's current-match endpoint supplies innings totals, not player-level scorecards or ball-by-ball data.
- Optional Redis Pub/Sub is documented and architecturally separated but not mandatory for local development.

## Architecture

See [ARCHITECTURE.md](./ARCHITECTURE.md) for the application diagram, data model, provider flow, and operational trade-offs.
