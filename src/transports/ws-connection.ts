import { on, once } from "node:events";
import { createConnection } from "node:net";
import { resolve } from "node:path";
import WebSocket from "ws";
import type { ClientOptions, RawData } from "ws";
import type { Connection } from "./connection.ts";

export function openUnixSocket(): Promise<Connection> {
  const path = resolve(process.env.CODEX_SOCKET ?? ".run/codex.sock");
  return openWebSocket("ws://localhost/", {
    createConnection: () => createConnection({ path }),
  });
}

export async function openWebSocket(url: string, options: ClientOptions = {}): Promise<Connection> {
  const socket = new WebSocket(url, { handshakeTimeout: 10_000, ...options });
  await once(socket, "open");
  const incoming = on(socket, "message", { close: ["close"] });
  async function* messages() {
    for await (const [data, binary] of incoming) {
      if (binary) throw new Error("预期收到 WebSocket 文本帧");
      const frame = data as RawData;
      if (Array.isArray(frame)) yield Buffer.concat(frame).toString("utf8");
      else if (frame instanceof ArrayBuffer) yield Buffer.from(frame).toString("utf8");
      else yield frame.toString("utf8");
    }
  }
  return {
    messages: messages(),
    send: (json) => new Promise<void>((resolve, reject) => {
      socket.send(json, (error) => error ? reject(error) : resolve());
    }),
    close: () => socket.close(),
  };
}
