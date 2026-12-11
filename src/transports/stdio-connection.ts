import { spawn } from "node:child_process";
import { once } from "node:events";
import { createInterface } from "node:readline";
import type { Connection } from "./connection.ts";

export async function openStdio(): Promise<Connection> {
  const child = spawn("codex", ["app-server", "--listen", "stdio://"], {
    stdio: ["pipe", "pipe", "inherit"],
  });
  await once(child, "spawn");
  const lines = createInterface({ input: child.stdout, crlfDelay: Infinity });
  child.stdin.on("error", (error) => child.stdout.destroy(error));
  return {
    messages: lines,
    send: (json) => new Promise<void>((resolve, reject) => {
      child.stdin.write(json + "\n", (error) => error ? reject(error) : resolve());
    }),
    close() {
      lines.close();
      child.stdin.end();
    },
  };
}
