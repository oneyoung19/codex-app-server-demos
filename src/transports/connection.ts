// Each transport delivers one complete JSON message at a time.
export interface Connection {
  messages: AsyncIterable<string>;
  send: (json: string) => Promise<void>;
  close: () => void;
}
