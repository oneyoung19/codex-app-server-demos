import { runDemo } from "../protocol/demo.ts";
import { openWebSocket } from "../transports/ws-connection.ts";

// Connect to a running listener (pnpm run server:ws).
await runDemo(() => openWebSocket(process.env.CODEX_WS_URL ?? "ws://127.0.0.1:4500"));
