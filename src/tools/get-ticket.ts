import type { DemoTool } from "./tool.ts";

// In-memory records keep this example independent of external accounts and APIs.
const tickets = new Map([
  ["T-1001", { title: "导出报表超时", status: "处理中", assignee: "林岚" }],
  ["T-1002", { title: "更新账单联系人", status: "已解决", assignee: "周明" }],
]);

export const getTicket: DemoTool = {
  spec: {
    type: "function",
    name: "get_ticket",
    description: "按工单编号查询标题、状态和负责人。",
    inputSchema: {
      type: "object",
      properties: { ticketId: { type: "string", description: "工单编号，例如 T-1001。" } },
      required: ["ticketId"],
      additionalProperties: false,
    },
  },
  execute(args) {
    if (typeof args !== "object" || args === null || !("ticketId" in args) ||
        typeof args.ticketId !== "string" || !args.ticketId.trim() || Object.keys(args).length !== 1) {
      throw new Error("get_ticket 需要一个非空字符串参数 ticketId。");
    }
    const ticketId = args.ticketId.trim();
    const ticket = tickets.get(ticketId);
    if (!ticket) throw new Error("未找到工单 " + ticketId);
    return JSON.stringify({ ticketId, ...ticket });
  },
};
