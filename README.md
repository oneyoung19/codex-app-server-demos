# Codex App Server · TypeScript 传输示例

三个客户端发送同一条 prompt，流式打印模型回答，直到收到 `turn/completed`。你可以逐个运行，对比进程、连接和消息边界。运行客户端的终端都要进入本项目目录。

| 示例 | 客户端如何连接 | 服务的生命周期 |
| --- | --- | --- |
| [stdio](src/stdio.ts) | 启动子进程，通过 stdin/stdout 逐行收发 JSON | 客户端用完后关闭管道 |
| [WebSocket](src/websocket.ts) | 连接 `ws://127.0.0.1:4500`，每个文本帧一条 JSON | 单独的服务端进程可接受后续连接 |
| [Unix socket](src/unix-socket.ts) | 在本机 socket 上完成 WebSocket 握手，再收发文本帧 | 单独的服务端进程可接受后续连接 |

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

## 阅读协议代码

[demo.ts](src/demo.ts) 负责应用协议。客户端发送 `initialize`，收到响应后发送 `initialized`。普通模式继续调用 `thread/start` 和 `turn/start`，将 `item/agentMessage/delta` 写到 stdout，并检查 `turn/completed` 的最终状态。会话和轮次 ID 写到 stderr。服务端发来的审批请求会得到明确回复。示例创建只读的临时会话，用于单轮演示。

[ws-connection.ts](src/ws-connection.ts) 负责 WebSocket 帧。TCP 和 Unix socket 共用这个文件，Unix 示例通过 `net.createConnection({ path })` 选择底层连接。运行 `pnpm run typecheck` 可检查全部入口的 TypeScript 类型。

协议字段与生命周期详见 [Codex App Server 官方文档](https://developers.openai.com/codex/app-server/)。
