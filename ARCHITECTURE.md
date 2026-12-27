# Krikbuzz Live architecture

```mermaid
flowchart TD
  U[Mobile or desktop browser] -->|HTTP JSON| A[Node API]
  U -->|Last sequence| H[WebSocket hub]
  S[Simulator every 2.5 seconds] --> G[Scoring engine]
  G -->|Transaction| D[(SQLite WAL)]
  A <--> D
  D -->|Replay| H
  G -->|After commit| H
  H -->|Ordered events| U
  A -->|Moderation and fact selection| L[Groq]
  G -->|Async commentary| L
  L -->|Commentary update| H
```

## Data model

| Table | Key | Stored values |
|---|---|---|
| users | id, unique email | name, salt, scrypt hash, server-controlled role |
| sessions | SHA-256 digest of random token | uid, seven-day expiry |
| balls | seq | JSON event and score snapshot including round, innings, pair, batter totals and legal balls |
| predictions | uid + round + innings + over | bucket and nullable points |
| chat | id | uid, text, timestamp |

One match stream persists across rounds. Sequence numbers never reset while the database survives. Round distinguishes successive games. A restart loads the latest committed snapshot. The simulator resumes without inventing deliveries during downtime.

## Ordering and scoring

The engine stores a delivery and settles any completed over in one transaction. The hub broadcasts only after commit. Wides and no-balls add runs without advancing the legal count. Run rate uses six times total divided by legal deliveries. An innings ends at 120 legal balls, ten wickets or a successful chase.

The server accepts only its computed next over. A primary key stops duplicate predictions. The correct bucket gets 10 points, an adjacent bucket 3 and the other bucket 0. An innings-ending partial over also settles. Points accumulate across demo rounds.

A reconnect supplies its last ball sequence. Registration and ordered replay execute synchronously in one Node event-loop turn. No tick can interleave between the history query and live registration. WebSocket preserves send order. The browser ignores duplicates and reconnects on gaps. The REST history endpoint provides independent recovery.

## AI boundaries

A deterministic line accompanies each ball immediately. A later model line can replace it by sequence. Generated prose is best effort and can be wrong. For questions, the server builds a finite answer map from a single stored snapshot. The model can only choose a key. Unknown keys produce a refusal. The model cannot insert a new statistic into an answer. Chat attempts are limited per user before moderation, including rejected attempts. Local rules and model flags produce HTTP 422.

## Trade-offs and next steps

One process simplifies ordering but synchronous SQLite replay and linear fan-out can delay ticks. Large history requests, slow clients, disk growth, file descriptor limits and outbound bandwidth become bottlenecks at 100,000 fans. The current design has no multi-instance coordination. Never start two independent simulators for the same stream.

For scale, elect one producer per match, write to partitioned Postgres tables, publish committed events through Redis Streams and distribute sockets across gateways. Buffer live events during paged replay and deduplicate by sequence. Share rate limits, cap slow-client queues and monitor p99 delivery latency and replay lag. Add archival and session cleanup. Move AI work to a bounded queue.
