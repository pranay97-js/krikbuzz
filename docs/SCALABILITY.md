# Planning for 100,000 fans
These are capacity estimates. The measured run used 50 clients.

At an assumed 60 KiB per idle socket including buffers, 100,000 sockets consume about 5.7 GiB before application overhead. Start experiments with ten hubs at 10,000 connections each, at least 32,768 file descriptors per hub, and headroom for uneven balancing. A proxy consumes two descriptors per upgraded connection. Measure RSS and kernel socket buffers separately.

A 1.2 KiB ball every two seconds plus 0.3 KiB commentary costs about 73 MiB/s aggregate before TLS and TCP. Five 300-byte chat messages per second add 143 MiB/s. A full 100,000-row leaderboard would dominate that budget. Replace full rankings with deltas and personal rank queries before scaling. The current chat invalidation also causes synchronized REST reads. Move message insertion into the browser cache and fetch history only for gaps.

Likely first bottleneck on a busy match is fan-out bandwidth and event-loop delay, especially with chat and slow consumers. Serialize once per hub, use shared subscriptions, partition by match and add regional relays. Redis Pub/Sub has no replay and one channel can become hot. Keep PostgreSQL authoritative and cache recent immutable sequence ranges. A 20% reconnect storm missing 15 balls implies 300,000 rows before coalescing. Batch common ranges, use jitter and admission control, and protect the database pool.

Terminate TLS near clients, tune ping intervals against NAT timeouts and measure handshake CPU. Drain by removing an instance from rotation before closing sockets in batches. Set per-instance connection and outbound limits. Ramp geographically distributed generators through 1k, 5k, 10k and beyond. Track p99 delivery delay, gaps, buffered bytes, event-loop lag, Redis output buffers, file descriptors, database wait time, replay latency and CPU. Inject loss, slow readers and rolling restarts. Stop increasing load on sustained queue growth or a delivery over one second.
