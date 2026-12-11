import { invokeTool, type DemoTool } from "./tools/tool.ts";

// Each transport delivers one complete JSON message at a time.
export interface Connection {
  messages: AsyncIterable<string>;
  send: (json: string) => Promise<void>;
  close: () => void;
}

type Turn = { id: string; status: string; error?: { message: string } | null };
type DemoInstance = {
  tools?: readonly DemoTool[];
  defaultPrompt?: string;
  developerInstructions?: string;
};
type ThreadItem = { type: string; id: string; text?: string };
type Message = {
  id?: string | number;
  method?: string;
  result?: { userAgent?: string; thread?: { id: string }; turn?: Turn };
  error?: { code: number; message: string };
  params?: {
    threadId?: string; turnId?: string; itemId?: string; delta?: string; item?: ThreadItem; turn?: Turn;
    namespace?: string | null; tool?: string; arguments?: unknown;
  };
};

async function runTurn(connection: Connection, checkOnly: boolean, prompt: string, instance: DemoInstance) {
  const send = (message: object) => connection.send(JSON.stringify(message));
  const tools = instance.tools ?? [];
  await send({
    id: 1, method: "initialize",
    params: {
      clientInfo: { name: "ts-transport-demo", version: "1.0.0" },
      capabilities: tools.length ? { experimentalApi: true } : undefined,
    },
  });

  let threadId: string | undefined;
  let turnId: string | undefined;
  const streamedItems = new Set<string>();
  for await (const frame of connection.messages) {
    const msg: Message = JSON.parse(frame);

    // Server-initiated requests and client requests have independent ID spaces.
    if (msg.method && msg.id !== undefined) {
      if (msg.method === "item/tool/call" && tools.length) {
        const call = msg.params;
        if (!threadId || call?.threadId !== threadId || !call.turnId || (turnId && call.turnId !== turnId) ||
            call.namespace != null || typeof call.tool !== "string") {
          await send({ id: msg.id, error: { code: -32602, message: "Invalid tool request for this thread" } });
          continue;
        }
        console.error("item/tool/call ←", msg.id, call.tool, JSON.stringify(call.arguments));
        const result = await invokeTool(tools, call.tool, call.arguments);
        await send({ id: msg.id, result });
        console.error("item/tool/call →", msg.id, JSON.stringify(result));
      } else if (["item/commandExecution/requestApproval", "item/fileChange/requestApproval"].includes(msg.method)) {
        await send({ id: msg.id, result: { decision: "decline" } });
      } else {
        await send({ id: msg.id, error: { code: -32601, message: "Unsupported by this demo" } });
      }
      continue;
    }
    if (msg.error) throw new Error("RPC " + msg.id + " (" + msg.error.code + "): " + msg.error.message);

    if (msg.id === 1 && msg.result) {
      await send({ method: "initialized", params: {} });
      console.error("已连接 · " + (msg.result.userAgent ?? "Codex App Server"));
      if (checkOnly) return;
      await send({
        id: 2, method: "thread/start",
        params: {
          cwd: process.cwd(), sandbox: "read-only", approvalPolicy: "never", ephemeral: true,
          dynamicTools: tools.length ? tools.map((tool) => tool.spec) : undefined,
          developerInstructions: instance.developerInstructions,
        },
      });
    } else if (msg.id === 2 && msg.result) {
      threadId = msg.result.thread?.id;
      if (!threadId) throw new Error("thread/start 缺少 thread.id");
      console.error("thread/start → " + threadId);
      if (tools.length) console.error("已注册工具 · " + tools.map((tool) => tool.spec.name).join(", "));
      await send({
        id: 3, method: "turn/start",
        params: { threadId, input: [{ type: "text", text: prompt }] },
      });
    } else if (msg.id === 3 && msg.result) {
      turnId = msg.result.turn?.id;
      if (!turnId) throw new Error("turn/start 缺少 turn.id");
      console.error("turn/start → " + turnId);
    } else if (threadId && msg.params?.threadId === threadId) {
      const p = msg.params;
      if (turnId && (p.turnId ?? p.turn?.id) !== turnId) continue;
      if (msg.method === "item/agentMessage/delta" && p.itemId && p.delta) {
        streamedItems.add(p.itemId);
        process.stdout.write(p.delta);
      } else if (msg.method === "item/completed" && p.item?.type === "agentMessage") {
        if (!streamedItems.has(p.item.id) && p.item.text) process.stdout.write(p.item.text);
        process.stdout.write("\n");
      } else if (msg.method === "turn/completed" && p.turn) {
        if (p.turn.status !== "completed") throw new Error(p.turn.error?.message ?? p.turn.status);
        console.error("turn/completed");
        return;
      }
    }
  }
  throw new Error("连接已在任务完成前关闭");
}

export async function runDemo(connect: () => Promise<Connection>, instance: DemoInstance = {}) {
  try {
    const args = process.argv.slice(2);
    const checkOnly = args.length === 1 && args[0] === "--check";
    const prompt = args.join(" ") || instance.defaultPrompt || "请只回复：连接成功。";
    const connection = await connect();
    let timer: NodeJS.Timeout | undefined;
    try {
      const deadline = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("等待 Codex 超时")), checkOnly ? 15_000 : 180_000);
      });
      await Promise.race([runTurn(connection, checkOnly, prompt, instance), deadline]);
    } finally {
      clearTimeout(timer);
      connection.close();
    }
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  }
}
