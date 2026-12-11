import { runDemo } from "../protocol/demo.ts";
import { openUnixSocket } from "../transports/ws-connection.ts";

// The socket carries the HTTP Upgrade and WebSocket frames, just like the TCP demo.
await runDemo(openUnixSocket);
