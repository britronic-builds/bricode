import type { CustomMessage, FromEditor } from "../core";
import { BaseRuntime } from "./runtime";

export interface WebSocketOptions {
  /** Milliseconds until a request, or the greeting of the device, counts as missing. */
  timeout?: number;
  /** Milliseconds before connecting again: at first and at most. */
  retry?: { first: number; most: number };
}

/** A real device, connected through a WebSocket with one JSON message per text frame. */
export class WebSocketRuntime extends BaseRuntime {
  private socket: WebSocket | undefined;
  private timer: ReturnType<typeof setTimeout> | undefined;
  /** Runs while a new connection has not said hello and sent its manifest. */
  private handshake: ReturnType<typeof setTimeout> | undefined;
  private readonly retry: { first: number; most: number };
  private delay: number;
  private active = false;

  constructor(
    private readonly url: string | URL,
    { timeout, retry = { first: 500, most: 5000 } }: WebSocketOptions = {},
  ) {
    super(timeout);
    this.retry = retry;
    this.delay = retry.first;
  }

  connect(): void {
    if (this.active) return;
    this.active = true;
    this.dial();
  }

  close(): void {
    this.active = false;
    clearTimeout(this.timer);
    this.drop();
  }

  protected transmit(message: FromEditor | CustomMessage): void {
    this.socket?.send(JSON.stringify(message));
  }

  /** A device that lost its power does not close the connection: assume the worst. */
  protected override unanswered(): void {
    this.drop();
  }

  private dial(): void {
    const socket = new WebSocket(this.url);
    this.socket = socket;
    socket.onopen = () => {
      this.handshake = setTimeout(() => this.drop(), this.timeout);
      this.opened();
    };
    socket.onmessage = ({ data }) => {
      this.delay = this.retry.first;
      let message: unknown;
      try {
        message = JSON.parse(String(data));
      } catch {
        return; // Not for us.
      }
      this.receive(message);
      if (this.status !== "connecting") clearTimeout(this.handshake);
    };
    socket.onclose = () => this.drop();
  }

  /** Forgets the connection and, unless `close` was called, starts over. */
  private drop(): void {
    const { socket } = this;
    if (!socket) return;
    this.socket = undefined;
    clearTimeout(this.handshake);
    socket.onopen = socket.onmessage = socket.onclose = null;
    socket.close();
    this.lost();
    if (!this.active) return;
    this.timer = setTimeout(() => this.dial(), this.delay);
    this.delay = Math.min(this.delay * 2, this.retry.most);
  }
}
