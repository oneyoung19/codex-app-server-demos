# Codex App Server · TypeScript 传输示例

前三个示例演示 stdio、WebSocket 和 Unix socket 的连接方式。第四个示例通过 Unix socket 注册自定义工具 `get_ticket`，由 TypeScript 客户端查询工单并把结果交回模型。运行命令时，各终端都要进入本项目目录。

| 示例 | 客户端如何连接 | 服务的生命周期 |
| --- | --- | --- |
| [stdio](src/instances/stdio.ts) | 启动子进程，通过 stdin/stdout 逐行收发 JSON | 客户端用完后关闭管道 |
| [WebSocket](src/instances/websocket.ts) | 连接 `ws://127.0.0.1:4500`，每个文本帧一条 JSON | 单独的服务端进程可接受后续连接 |
| [Unix socket](src/instances/unix-socket.ts) | 在本机 socket 上完成 WebSocket 握手，再收发文本帧 | 单独的服务端进程可接受后续连接 |

## 生产部署选型

| 部署场景 | 建议方式 | 选择依据 |
| --- | --- | --- |
| 业务后端与 App Server 在同一台 Linux 主机上，App Server 由 systemd 独立托管 | **Unix socket**（`execute:unix`） | 后端发布重启后，可以重新连接仍在运行的 App Server。用 socket 文件和父目录的权限控制哪些服务账号能连接。 |
| 每个 worker 或容器负责启动、管理自己的 Codex 子进程 | **stdio**（`execute:stdio`） | worker 可以直接通过已有管道发送请求、读取事件，并管理子进程的生命周期。[Codex Web 的 worker 架构](https://openai.com/index/unlocking-the-codex-harness/) |
| 业务后端需要跨主机直连 App Server | **谨慎采用 WebSocket over TCP**（`execute:ws`） | 官方将 TCP WebSocket 监听标为实验性且不提供支持。采用时，在服务入口终止 TLS，让客户端通过 `wss://` 连接，并在 WebSocket 握手时校验 Bearer 令牌。[官方传输与认证说明](https://developers.openai.com/codex/app-server/#protocol) |

**需要跨重启续聊时**，将 `thread/start` 的 `ephemeral: true` 改为 `false`，并在业务数据库中保存业务会话 ID 与 Codex `threadId` 的对应关系。后端重连后，用 `thread/resume` 恢复会话，核对上一轮状态和已产生的工具结果，再决定是否发起新的 `turn/start`，避免重复执行。[会话生命周期](https://developers.openai.com/codex/app-server/#lifecycle-overview)

## 环境

macOS 或 Linux，Node.js 22.18+，pnpm 12.15.0，可从终端启动的 Codex CLI。在项目目录运行 `pnpm install --frozen-lockfile` 可按锁文件安装依赖。发送真实 prompt 前，用 `codex login status` 检查模型登录状态。加 `--check` 只验证协议握手。

## 1. stdio

```sh
pnpm run execute:stdio --check
pnpm run execute:stdio "用一句中文解释标准输入输出"
```

脚本自己启动 `codex app-server --listen stdio://`。Codex 的 stderr 单独保留，stdout 专供协议消息。

## 2. WebSocket over TCP

终端 A 启动监听，保持运行：

```sh
pnpm run server:ws
```

终端 B 连接服务：

```sh
pnpm run execute:ws --check
pnpm run execute:ws "用一句中文解释 WebSocket"
```

已有监听器时，将 `CODEX_WS_URL` 设为它的地址，例如 `CODEX_WS_URL=ws://127.0.0.1:4600 pnpm run execute:ws --check`。示例服务只绑定本机回环地址。用完在终端 A 按 Ctrl+C。

## 3. WebSocket over Unix socket

终端 A 启动监听：

```sh
pnpm run server:unix
```

终端 B 连接项目目录下的 `.run/codex.sock`：

```sh
pnpm run execute:unix --check
pnpm run execute:unix "用一句中文解释 Unix socket"
```

要复用已有 daemon，可从 `codex app-server daemon version` 的输出取得 `socketPath`，再运行 `CODEX_SOCKET=/实际路径 pnpm run execute:unix --check`。用完按 Ctrl+C 停止你在终端 A 启动的服务。

## 4. 通过 Unix socket 查询工单

终端 A 运行 `pnpm run server:unix`。如果第 3 节的服务仍在运行，直接复用它。终端 B 运行：

```sh
pnpm run execute:unix:ticket
```

默认提问会让模型调用 `get_ticket` 查询 `T-1001`。工具从内存中的示例数据返回标题「导出报表超时」、状态「处理中」和负责人「林岚」。可以换成另一张工单，也可以观察查询失败时的工具结果：

```sh
pnpm run execute:unix:ticket "请调用 get_ticket 查询 T-1002"
pnpm run execute:unix:ticket "请调用 get_ticket 查询 T-9999"
```

一次工具调用会经过以下步骤：

1. **注册**。客户端在 `initialize` 中开启 `capabilities.experimentalApi`，在 `thread/start.dynamicTools` 中发送工具名、描述和输入 schema。创建会话成功后，终端显示 `已注册工具 · get_ticket`。
2. **调用**。模型选择该工具后，App Server 通过同一条 socket 连接发来 `item/tool/call`。终端的 `←` 行显示请求 ID、工具名和参数，例如 `{"ticketId":"T-1001"}`。
3. **返回**。客户端执行当前实例注册的 handler，用原请求 ID 回复。终端的 `→` 行显示 `success` 和 `contentItems`。查询成功时，`inputText` 携带工单 JSON；参数错误或查无工单时，返回 `success: false` 和原因。
4. **回答**。模型收到工具结果后继续生成答复，客户端流式打印文本，最后收到 `turn/completed`。工具和协议日志写入 stderr，模型答复写入 stdout。

模型生成答复需要可用的模型登录或 provider 配置。示例工单存放在本机内存中。`--check` 仅运行握手；观察完整工具调用时使用上面的查询命令。动态工具接口在 Codex CLI 0.172.0 中属于实验性 API。[官方动态工具协议](https://developers.openai.com/codex/app-server/#dynamic-tool-calls-experimental)

### 在不同实例中组装工具

- [src/tools/get-ticket.ts](src/tools/get-ticket.ts) 导出 `getTicket`。它的 `spec` 描述模型可见的接口，`execute` 负责校验参数并查询工单。
- [src/instances/ticket-support.ts](src/instances/ticket-support.ts) 选择 Unix socket、`tools: [getTicket]`、场景指令和默认问题。要创建另一个场景，可以在 `src/instances/` 下新增入口，导入所需工具，在 `tools` 数组中组合它们。
- [src/protocol/demo.ts](src/protocol/demo.ts) 用同一个工具列表生成注册请求并分派调用。因此，同一份 `getTicket` 实现可以被多个实例复用，每个实例只执行自己注册的工具。

## 源码目录

| 目录 | 职责 |
| --- | --- |
| [src/instances/](src/instances/) | 四个可运行入口，每个入口选择传输方式并组装场景需要的工具。 |
| [src/transports/](src/transports/) | 统一连接接口，以及 stdio、TCP WebSocket 和 Unix socket 的连接实现。 |
| [src/protocol/](src/protocol/) | 处理握手、thread 和 turn 生命周期、工具回调与流式回复。 |
| [src/tools/](src/tools/) | 可复用的工具定义、参数校验和执行逻辑。 |

## 阅读协议代码

[demo.ts](src/protocol/demo.ts) 负责应用协议。客户端发送 `initialize`，收到响应后发送 `initialized`。普通模式继续调用 `thread/start` 和 `turn/start`，将 `item/agentMessage/delta` 写到 stdout，并检查 `turn/completed` 的最终状态。会话和轮次 ID 写到 stderr。服务端发来的审批请求会得到明确回复。示例创建只读的临时会话，用于单轮演示。

[ws-connection.ts](src/transports/ws-connection.ts) 负责 WebSocket 帧。TCP 和 Unix socket 共用这个文件，Unix 示例通过 `net.createConnection({ path })` 选择底层连接。运行 `pnpm run typecheck` 可检查全部入口的 TypeScript 类型。

协议字段与生命周期详见 [Codex App Server 官方文档](https://developers.openai.com/codex/app-server/)。
