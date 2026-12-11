import { runDemo } from "./demo.ts";
import { openUnixSocket } from "./ws-connection.ts";

// The socket carries the HTTP Upgrade and WebSocket frames, just like the TCP demo.
await runDemo(openUnixSocket);
