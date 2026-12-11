import { runDemo } from "../protocol/demo.ts";
import { openStdio } from "../transports/stdio-connection.ts";

await runDemo(openStdio);
