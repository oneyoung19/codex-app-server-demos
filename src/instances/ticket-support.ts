import { runDemo } from "../protocol/demo.ts";
import { getTicket } from "../tools/get-ticket.ts";
import { openUnixSocket } from "../transports/ws-connection.ts";

await runDemo(openUnixSocket, {
  tools: [getTicket],
  developerInstructions: "查询工单时先调用 get_ticket，以工具结果为准。查询失败时说明原因。",
  defaultPrompt: "请调用 get_ticket 查询 T-1001，告诉我工单标题、状态和负责人。",
});
