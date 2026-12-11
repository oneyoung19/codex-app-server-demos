/** Only the spec crosses the wire. The handler runs inside this client. */
export interface DemoTool {
  spec: {
    type: "function";
    name: string;
    description: string;
    inputSchema: Record<string, unknown>;
  };
  execute(args: unknown): string | Promise<string>;
}

export async function invokeTool(tools: readonly DemoTool[], name: string, args: unknown) {
  const tool = tools.find((candidate) => candidate.spec.name === name);
  let success = false;
  let text: string;
  try {
    if (!tool) throw new Error("当前实例未注册工具 " + name);
    text = await tool.execute(args);
    success = true;
  } catch (error) {
    text = error instanceof Error ? error.message : "工具执行失败";
  }
  return { success, contentItems: [{ type: "inputText" as const, text }] };
}
