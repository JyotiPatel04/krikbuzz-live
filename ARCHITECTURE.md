# Krikbuzz Live Architecture

## System overview

```mermaid
flowchart LR
  Browser["React + Vite client"] -->|REST /api| API["Express API"]
  Browser <-->|WebSocket /ws| Hub["Native WebSocket hub"]
  API --> Models["Mongoose models"]
  Models --> DB[("MongoDB Atlas\nkrikbuzz_live")]
  Provider["CricketData currentMatches\n+ match_info API"] --> Sync["Provider sync service\n5 minute default poll"]
  Sync --> Models
  Sync --> Hub
  Simulator["Synthetic demo simulator"] --> Models
  Simulator --> Hub
  API --> AI["Gemini service\noptional server-only key"]
```

## Data flow and trust boundaries

- The browser calls the Express API and WebSocket endpoint. Provider and Gemini keys remain server-side; neither is sent to the client.
- MongoDB is the persisted source for users, matches, deliveries, predictions, chat, teams, and players.
- CricketData records use `source: "provider"` and a stable provider match ID. Provider polling updates actual provider metadata and innings totals; it does not create simulated deliveries for those records.
- The fixed `demo` record uses `source: "demo"` and synthetic teams. Its simulator is isolated from provider records and the UI labels it as synthetic.
- The configured CricketData `currentMatches` endpoint supplies current match metadata/status and innings-level totals. Current provider integration does not claim batter/bowler scorecards or ball-by-ball commentary; unsupported details remain empty and are explicitly identified in the UI.
- Provider changes are persisted before a `provider_score` WebSocket event is published. Clients refresh the authoritative match snapshot after receiving that event.
- Gemini output is optional. Moderation rejects chat if the model is missing, returns malformed output, or cannot be reached. Score facts are computed from persisted match records.

## Main data model

| Model | Responsibility |
|---|---|
| `Match` | Match metadata, status, source, provider score snapshots, innings/cycle state |
| `Ball` | Ordered delivery data for the synthetic demo; provider innings snapshots are stored separately on `Match` |
| `User` | Account, authentication hash, role |
| `Prediction` | Pre-match winner and over predictions, settlement points |
| `ChatMessage` | Moderated match chat |
| `Team`, `Player` | Team and player profile/statistics records |

## Runtime and operations

- Client: React/Vite; deploy as a static site (for example Vercel).
- API: Node.js/Express; deploy as a long-running service (for example Render).
- Database: MongoDB Atlas database name is fixed to `krikbuzz_live`.
- WebSocket replay uses MongoDB delivery sequence numbers. A shared Redis adapter is required before horizontally scaling API instances.
- CricketData sync defaults to 300000 ms to limit provider API usage. Configure a longer interval if the provider account has a lower quota.
- `GET /api/provider/status` reports key configuration and last successful sync time without returning any secret. Admin-only `POST /api/admin/provider/sync` performs an immediate sync.

## Known trade-offs

- The provider key and account/quota are user-owned external dependencies. Without them, the product continues with only the explicitly synthetic demo.
- Current-match syncing is not a ball-by-ball feed. Full player scorecards and commentary need an additional provider entitlement/endpoint and a separately tested parser before those features can be enabled for provider matches.
- Provider sync failures do not replace provider records with demo values; the last persisted provider snapshot remains available and the last error is exposed without credentials.
