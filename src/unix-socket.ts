import { createConnection } from "node:net";
import { resolve } from "node:path";
import { runDemo } from "./demo.ts";
import { openWebSocket } from "./ws-connection.ts";

// The socket carries the HTTP Upgrade and WebSocket frames, just like the TCP demo.
const path = resolve(process.env.CODEX_SOCKET ?? ".run/codex.sock");
await runDemo(() => openWebSocket("ws://localhost/", {
  createConnection: () => createConnection({ path }),
}));
