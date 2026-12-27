# Krikbuzz Live

[Live demo](https://krikbuzz-live-kph4.onrender.com/) · [Health check](https://krikbuzz-live-kph4.onrender.com/api/health) · [Architecture and data model](./ARCHITECTURE.md)

Krikbuzz Live is a mobile-friendly match centre for a simulated India vs Australia T20. Follow each delivery, predict the next over, chat with other fans and ask questions about the current innings. The match ID is `demo`. Scores come from a simulator, not a live sports data provider.

## Try the demo

1. Open the live demo in two windows. The simulator produces a delivery every 2.5 seconds while the server is running.
2. Ask **Who is the top scorer?** Then ask **Who will win tomorrow?** The second question should return a refusal.
3. Choose **Sign in → Create account**. Pick a runs bucket for the next over and send a chat message. Check the other window for the message.
4. When the predicted over finishes, check the leaderboard. A correct pick earns 10 points, an adjacent bucket earns 3 and the remaining bucket earns 0.
5. Disconnect briefly and reconnect. The browser requests deliveries after its last sequence number and displays the latest 30.

## Feature status

| Feature | Implementation |
| --- | --- |
| Authentication | Fan signup and login, salted scrypt password hashes, seven-day bearer sessions and server-side admin checks |
| Scoreboard | Runs, wickets, legal deliveries, overs, run rate and chase target. Wides and no-balls add one extra without advancing the legal count. |
| Live feed | WebSocket delivery and ordered replay from SQLite. Sequence numbers continue across innings and rounds. |
| Predictions | One pick per fan, round, innings and over. Only the next over is open. The server rejects duplicates and late picks. |
| Fan chat | Live messages, a limit of five attempts per ten seconds per fan, local filtering and optional Groq moderation |
| Commentary | Immediate local commentary for every delivery, with asynchronous AI-generated lines reused for matching outcomes |
| Ask the Match | Answers selected from server-calculated facts for the current innings, with a local fallback |
| Browser extras | Last score available offline after an online visit, voice questions in supported browsers and foreground wicket alerts |

The simulator simplifies cricket rules. The current version runs on one server. Redis fan-out, AI innings summaries and background push notifications are not implemented.

## Run locally

Install **Node.js 24** with npm and Git. The backend uses Node's HTTP server, the `ws` package and built-in SQLite. The frontend uses HTML, CSS and JavaScript with no build step.

```sh
git clone https://github.com/Gaurav-coder-tech/krikbuzz-live.git
cd krikbuzz-live
npm ci
npm test
npm start
```

Open [localhost:3000](http://localhost:3000). The server creates its database on first startup. The [local health endpoint](http://localhost:3000/api/health) should return `{"status":"ok"}`.

### Environment variables

The app runs without an API key using local fallbacks. To enable Groq locally, copy [`.env.example`](./.env.example) to `.env`, fill in your private key and run the following command in place of `npm start`.

```sh
node --env-file=.env server.js
```

| Variable | Default | Purpose |
| --- | --- | --- |
| `GROQ_API_KEY` | Empty | Server-side key for Groq requests |
| `GROQ_MODEL` | `openai/gpt-oss-20b` | Chat model supporting low reasoning effort |
| `DB_PATH` | `match.db` | SQLite file location |
| `PORT` | `3000` | HTTP and WebSocket port |

Keep credentials out of Git. Commit only the blank example file. On a hosted deployment, enter secrets in the hosting dashboard.

## Test logins and roles

There are **no pre-created accounts**. Guests can watch the match, read chat and ask questions.

- **Fan** — On a fresh local instance, create an account with the name `Demo Fan`, email `fan@example.test` and example password `DemoFan723!`. Sign out and sign back in to test login. Use unique credentials on the public demo.
- **Admin** — On a local instance, create a second account you control with the email `admin@example.test`. From the project directory, run `node promote.js admin@example.test` using the same database as the server. Sign in again. If using a custom path in `.env`, run `node --env-file=.env promote.js admin@example.test`.

Only a trusted database operator should run the promotion script. Signup always creates a fan. Calling the simulation endpoint with a fan token returns HTTP 403.

## API reference

Send JSON request bodies with `Content-Type: application/json`. Protected routes require `Authorization: Bearer <token>`. Signup and login return `token` and `user`.

| Method | Endpoint | Access | Request or result |
| --- | --- | --- | --- |
| GET | `/api/health` | Public | `{"status":"ok"}` |
| POST | `/api/auth/signup` | Public | `email`, `password` (6–256 characters), `name` |
| POST | `/api/auth/login` | Public | `email`, `password` |
| GET | `/api/matches` | Public | `matches` with the latest ball and next prediction window |
| GET | `/api/matches/:id/balls?since=0` | Public | `balls` with sequence numbers strictly greater than the cursor |
| POST | `/api/matches/:id/predictions` | Fan or admin | `innings`, `over`, `bucket` and optional `round` |
| GET | `/api/matches/:id/predictions` | Fan or admin | The user's ten most recent predictions |
| GET | `/api/matches/:id/leaderboard` | Public | Cumulative scores across rounds |
| GET | `/api/matches/:id/chat` | Public | Up to 60 recent messages |
| POST | `/api/matches/:id/chat` | Fan or admin | `{"text":"Great shot!"}` |
| POST | `/api/matches/:id/ask` | Public | `{"question":"Who is the top scorer?"}` returns `answer` and snapshot `seq` |
| POST | `/api/matches/:id/simulate` | Admin | Emit one extra delivery |

Replace `:id` with `demo`. For predictions, copy the current `next` object from `GET /api/matches` and add one of `0-5`, `6-10` or `11+` as the bucket. Innings and overs start at 1. A locked or duplicate pick returns HTTP 409. Blocked chat returns HTTP 422 and exceeding the chat limit returns HTTP 429.

### WebSocket replay

Connect to `/ws?matchId=demo&since=0` using `ws://` locally or `wss://` over HTTPS. Each delivery has `type: "ball"` and an increasing integer `seq`. The other event types are `commentary`, `chat` and `leaderboard`.

If a fan disconnects after ball 42, the browser reconnects with `since=42`. The server queues stored balls 43 onward in order before a new tick can run. The browser ignores duplicates and reconnects if it detects a gap. Only ball messages advance the cursor.

## AI usage log

**Development.** ChatGPT/Codex generated the implementation, tests and documentation from the assignment brief. It also helped diagnose Groq HTTP 429 responses and added commentary caching and retry handling.

**Runtime.** The server uses Groq for three tasks.

- **Commentary.** The server broadcasts the ball first. For uncached outcomes, it sends the event and runs to Groq and inserts the batter's name locally. It attempts at most one new commentary request every 12 seconds per process, or up to five per minute. Cached lines can still appear on every matching ball. Chat and question requests are separate.
- **Questions.** The server calculates facts from the stored score snapshot. Groq selects a key from the answer map. The server returns the corresponding text or refuses an unknown key. The model cannot insert its own numbers into the answer, though it can choose the wrong fact.
- **Moderation.** Local rules screen messages first. Groq classifies remaining messages when available. Avoid sharing sensitive information in chat or questions because their text may be sent to Groq.

On a Groq HTTP 429, all three model features pause requests for the indicated retry interval, with a minimum of 30 seconds and a default of 60 seconds if the header is missing. During a cooldown or outage, the app uses local commentary, question matching and abuse filtering. These fallbacks have limited coverage. A configured key alone does not prove that Groq is responding successfully.

## Tests

Run `npm test` with port 3791 available. The suite starts an isolated server with an in-memory database and Groq disabled. It checks scoring, extras, innings transitions, signup, login, role restrictions, duplicate predictions, chat limits, fallback questions and ordered replay.

The WebSocket test connects 50 local clients. Each must receive two replayed deliveries followed by two live deliveries in sequence. The test checks the final delivery's latency against one second. This is a local test, not a public deployment benchmark.

## Deploy on Render

Create a single Node Web Service connected to this repository.

| Setting | Value |
| --- | --- |
| Branch | `main` |
| Build command | `npm ci` |
| Start command | `npm start` |
| Health check | `/api/health` |
| Secret | `GROQ_API_KEY` |

For continuous operation, use an always-on instance with a persistent disk mounted at `/var/data` and set `DB_PATH=/var/data/match.db`. Only use this path if the disk is mounted. A sleeping service pauses the simulator. Ephemeral storage can lose accounts, sessions, balls, predictions and chat after a restart or redeployment.

## Scaling beyond one server

At 100,000 fans, one process would have to manage every connection and send every ball while handling synchronous SQLite replay. The next step would be a single producer per match, durable shared storage, a shared event stream and multiple WebSocket gateways. See [ARCHITECTURE.md](./ARCHITECTURE.md) for the diagram, data model and trade-offs.
