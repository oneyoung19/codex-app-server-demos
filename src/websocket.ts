import { runDemo } from "./demo.ts";
import { openWebSocket } from "./ws-connection.ts";

// Connect to a running listener (npm run server:ws).
await runDemo(() => openWebSocket(process.env.CODEX_WS_URL ?? "ws://127.0.0.1:4500"));
