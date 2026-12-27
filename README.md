# Krikbuzz Live

A simulated India vs Australia T20 match centre. Watch the live score, ask about the current innings, predict the next over and chat with fans. The demo match ID is `demo`. All players and scores are simulated.

## Run locally

Use Node.js 24 and npm. Run these commands from the project root.

```sh
npm ci
npm test
npm start
```

Open http://localhost:3000 and check http://localhost:3000/api/health. No separate frontend build or database installation is needed. SQLite creates its tables on startup.

For AI, copy `.env.example` to `.env`, add a private Groq key and run `node --env-file=.env server.js` in place of npm start. Never commit .env. Hosted services should supply environment variables directly.

| Variable | Purpose |
|---|---|
| GROQ_API_KEY | Server-only Groq key. Omit for local fallback mode. |
| GROQ_MODEL | Defaults to openai/gpt-oss-20b. Use a compatible model supporting low reasoning effort. |
| PORT | Defaults to 3000. Use the host-provided value in deployment. |
| DB_PATH | Defaults to match.db. Set to a file on a mounted persistent volume for deployment. |

## Test logins and walkthrough

Guests can watch, read chat and ask questions without signing in. For a fresh local database choose Sign in → Create account. Example local fan credentials are Demo Fan, fan@example.test and DemoFan723! (create this account first). Use a unique email and password on public instances. No shared admin credentials are included.

For an admin test, register a second account you control locally. From the same directory run `node promote.js admin@example.test` using the actual registered address and the same DB_PATH. Only promote accounts you personally control. Sign in again. POST to /api/matches/demo/simulate using the bearer token to emit one extra delivery. Fans receive 403.

1. Open two browser windows. Watch both receive the same score every 2.5 seconds.
2. Sign in and choose a bucket. Predictions lock on submission. After the predicted over ends, check the points and leaderboard.
3. Send chat from one window. Try asking “Who is the top scorer?” and “What will the weather be tomorrow?”
4. Disconnect briefly, reconnect and check the feed. The last 30 deliveries are displayed. Full history is available via the API.

## API

POST bodies are JSON. For authenticated calls set Authorization to Bearer followed by a space and the login token. Match routes below use /api/matches/demo as their prefix.

| Method | Path | Input or output |
|---|---|---|
| GET | /api/health | {"status":"ok"} |
| POST | /api/auth/signup | email, password (minimum 6 characters), name → token, user |
| POST | /api/auth/login | email, password → token, user |
| GET | /api/matches | matches array under matches |
| GET | /balls?since=0 | balls with seq greater than since |
| POST | /predictions | innings, over (one-based), bucket (0-5, 6-10, 11+), optional round |
| GET | /predictions | signed-in fan’s recent picks |
| GET | /leaderboard | leaderboard with cumulative points |
| GET / POST | /chat | recent messages or authenticated text |
| POST | /ask | question → answer and snapshot seq |
| POST | /simulate | admin only |

WebSocket URL is /ws?matchId=demo&since=0. Ball messages have type ball and increasing seq. Other event types are chat, commentary and leaderboard. Advance the replay cursor only for ball messages.

## Deployment

Create one Node Web Service. Use npm ci as the build command, npm start as the start command and /api/health as the health check. Configure GROQ_API_KEY privately. For continuous operation choose an always-on instance with a persistent disk mounted at /var/data and set DB_PATH to /var/data/match.db. A sleeping instance pauses the simulator. Ephemeral storage loses users and scores on replacement.

## Status and AI usage log

- Implemented simulator, replay, auth, predictions, leaderboard, chat, commentary and questions. The simplified simulator covers wides and no-balls as one extra each and does not model every cricket rule.
- Browser extras include cached last score after an online visit, voice questions where supported and foreground wicket alerts. No background push, Redis or innings-summary generator.
- ChatGPT/Codex generated the implementation, tests and documentation from the assignment brief. Local tests cover scoring, auth, fan restrictions, predictions, chat, fallback answers and ordered WebSocket delivery to 50 clients. This does not measure internet latency.
- Runtime AI uses Groq. Commentary sends batter, event and runs after the ball is broadcast. Chat sends message text for classification. Questions send the question and computed facts. No passwords or tokens are sent to the model. Do not post private information in chat.
- The simulator can attempt 24 commentary requests per minute while running. Monitor quotas and spending. On missing credentials, timeouts or quota errors, templates, local question matching and a basic abuse filter remain. This filter can miss abuse and the model can misclassify text. Hosted AI requires separate verification.

See [ARCHITECTURE.md](ARCHITECTURE.md) for storage and scale decisions.
