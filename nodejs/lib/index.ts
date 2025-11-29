// Copyright (c) Tailscale Inc & AUTHORS
// SPDX-License-Identifier: BSD-3-Clause

import { Socket } from "net";
import { EventEmitter } from "events";
import type {
  TSNetOptions,
  TailscaleBinding,
  NetworkProtocol,
  LoopbackResult,
} from "./types";

// Load the native addon
let binding: TailscaleBinding;
try {
  // Try to load from the build directory first (for development)
  binding = require("../build/Release/tailscale.node");
} catch {
  try {
    // Fall back to the standard location
    binding = require("bindings")("tailscale");
  } catch {
    throw new Error(
      "Failed to load tailscale native module. Make sure to run `npm run build` first."
    );
  }
}

export { TSNetOptions, NetworkProtocol };

/**
 * Error class for TSNet operations
 */
export class TSNetError extends Error {
  constructor(
    message: string,
    public readonly code?: number
  ) {
    super(message);
    this.name = "TSNetError";
  }
}

/**
 * Represents a connection to a remote peer on the tailnet
 */
export class TSNetConn extends EventEmitter {
  private _fd: number;
  private _socket: Socket | null = null;
  private _closed = false;
  private _listener: number;

  constructor(fd: number, listener: number) {
    super();
    this._fd = fd;
    this._listener = listener;
  }

  /**
   * Get the raw file descriptor for this connection
   */
  get fd(): number {
    return this._fd;
  }

  /**
   * Get a Node.js Socket wrapping this connection
   * This allows using standard Node.js stream APIs
   */
  get socket(): Socket {
    if (this._closed) {
      throw new TSNetError("Connection is closed");
    }
    if (!this._socket) {
      this._socket = new Socket({ fd: this._fd, readable: true, writable: true });
      this._socket.on("close", () => {
        this._closed = true;
      });
    }
    return this._socket;
  }

  /**
   * Get the remote address of this connection
   */
  getRemoteAddr(): string {
    if (this._closed) {
      throw new TSNetError("Connection is closed");
    }
    const result = binding.getRemoteAddr(this._listener, this._fd);
    if (result.error !== 0) {
      throw new TSNetError("Failed to get remote address", result.error);
    }
    return result.addr;
  }

  /**
   * Close this connection
   */
  close(): void {
    if (this._closed) {
      return;
    }
    this._closed = true;
    if (this._socket) {
      this._socket.destroy();
      this._socket = null;
    } else {
      binding.closeConn(this._fd);
    }
    this.emit("close");
  }

  /**
   * Check if this connection is closed
   */
  get closed(): boolean {
    return this._closed;
  }
}

/**
 * Represents a listener for incoming connections on the tailnet
 */
export class TSNetListener extends EventEmitter {
  private _ld: number;
  private _closed = false;

  constructor(ld: number) {
    super();
    this._ld = ld;
  }

  /**
   * Get the raw listener descriptor
   */
  get fd(): number {
    return this._ld;
  }

  /**
   * Accept a new incoming connection
   * This blocks until a connection is available
   */
  accept(): TSNetConn {
    if (this._closed) {
      throw new TSNetError("Listener is closed");
    }
    const result = binding.accept(this._ld);
    if (result.error !== 0) {
      throw new TSNetError("Failed to accept connection", result.error);
    }
    return new TSNetConn(result.conn, this._ld);
  }

  /**
   * Accept connections in a loop, emitting 'connection' events
   * This runs until the listener is closed
   */
  async acceptLoop(): Promise<void> {
    while (!this._closed) {
      try {
        // Run accept in a separate thread to not block the event loop
        const conn = await new Promise<TSNetConn>((resolve, reject) => {
          setImmediate(() => {
            try {
              const conn = this.accept();
              resolve(conn);
            } catch (err) {
              reject(err);
            }
          });
        });
        this.emit("connection", conn);
      } catch (err) {
        if (!this._closed) {
          this.emit("error", err);
        }
        break;
      }
    }
  }

  /**
   * Close this listener
   */
  close(): void {
    if (this._closed) {
      return;
    }
    this._closed = true;
    binding.closeListener(this._ld);
    this.emit("close");
  }

  /**
   * Check if this listener is closed
   */
  get closed(): boolean {
    return this._closed;
  }
}

/**
 * Main TSNet server class
 * Provides an embedded Tailscale node in your application
 */
export class TSNet extends EventEmitter {
  private _sd: number;
  private _closed = false;
  private _up = false;

  /**
   * Create a new TSNet server
   * @param options Configuration options
   */
  constructor(options: TSNetOptions = {}) {
    super();
    this._sd = binding.newServer();

    if (options.ephemeral) {
      const result = binding.setEphemeral(this._sd, true);
      if (result !== 0) {
        throw new TSNetError("Failed to set ephemeral mode", result);
      }
    }

    if (options.hostname) {
      const result = binding.setHostname(this._sd, options.hostname);
      if (result !== 0) {
        throw new TSNetError("Failed to set hostname", result);
      }
    }

    if (options.authKey) {
      const result = binding.setAuthKey(this._sd, options.authKey);
      if (result !== 0) {
        throw new TSNetError("Failed to set auth key", result);
      }
    }

    if (options.dir) {
      const result = binding.setDir(this._sd, options.dir);
      if (result !== 0) {
        throw new TSNetError("Failed to set directory", result);
      }
    }

    if (options.controlURL) {
      const result = binding.setControlURL(this._sd, options.controlURL);
      if (result !== 0) {
        throw new TSNetError("Failed to set control URL", result);
      }
    }

    if (options.logFD !== undefined) {
      const result = binding.setLogFD(this._sd, options.logFD);
      if (result !== 0) {
        throw new TSNetError("Failed to set log FD", result);
      }
    }
  }

  /**
   * Get the server descriptor
   */
  get sd(): number {
    return this._sd;
  }

  /**
   * Start the server without waiting for it to be ready
   */
  start(): void {
    if (this._closed) {
      throw new TSNetError("Server is closed");
    }
    const result = binding.start(this._sd);
    if (result !== 0) {
      throw new TSNetError(this.getErrorMessage() || "Failed to start server", result);
    }
  }

  /**
   * Start the server and wait for it to be ready
   * This connects to the tailnet and blocks until the connection is established
   */
  up(): void {
    if (this._closed) {
      throw new TSNetError("Server is closed");
    }
    const result = binding.up(this._sd);
    if (result !== 0) {
      throw new TSNetError(this.getErrorMessage() || "Failed to bring server up", result);
    }
    this._up = true;
    this.emit("up");
  }

  /**
   * Listen for incoming connections on the specified address
   * @param network The network protocol (tcp, udp, etc.)
   * @param addr The address to listen on (e.g., ":1999" or "0.0.0.0:1999")
   * @returns A TSNetListener for accepting connections
   */
  listen(network: NetworkProtocol, addr: string): TSNetListener {
    if (this._closed) {
      throw new TSNetError("Server is closed");
    }
    const result = binding.listen(this._sd, network, addr);
    if (result.error !== 0) {
      throw new TSNetError(
        this.getErrorMessage() || `Failed to listen on ${network}:${addr}`,
        result.error
      );
    }
    return new TSNetListener(result.listener);
  }

  /**
   * Dial a remote address on the tailnet
   * @param network The network protocol (tcp, udp, etc.)
   * @param addr The address to connect to
   * @returns A TSNetConn representing the connection
   */
  dial(network: NetworkProtocol, addr: string): TSNetConn {
    if (this._closed) {
      throw new TSNetError("Server is closed");
    }
    const result = binding.dial(this._sd, network, addr);
    if (result.error !== 0) {
      throw new TSNetError(
        this.getErrorMessage() || `Failed to dial ${network}:${addr}`,
        result.error
      );
    }
    // For dial, we don't have a listener, so pass -1
    return new TSNetConn(result.conn, -1);
  }

  /**
   * Get the IP addresses assigned to this node
   * @returns Comma-separated list of IP addresses
   */
  getIPs(): string[] {
    if (this._closed) {
      throw new TSNetError("Server is closed");
    }
    const result = binding.getIPs(this._sd);
    if (result.error !== 0) {
      throw new TSNetError(this.getErrorMessage() || "Failed to get IPs", result.error);
    }
    return result.ips ? result.ips.split(",").filter(Boolean) : [];
  }

  /**
   * Start a loopback server providing SOCKS5 proxy and LocalAPI access
   * @returns Loopback server information
   */
  loopback(): LoopbackResult {
    if (this._closed) {
      throw new TSNetError("Server is closed");
    }
    const result = binding.loopback(this._sd);
    if (result.error !== 0) {
      throw new TSNetError(
        this.getErrorMessage() || "Failed to start loopback server",
        result.error
      );
    }
    return result;
  }

  /**
   * Enable Tailscale Funnel to route public web traffic to a local HTTP server
   * @param localhostPort The local port to proxy traffic to
   */
  enableFunnel(localhostPort: number): void {
    if (this._closed) {
      throw new TSNetError("Server is closed");
    }
    const result = binding.enableFunnel(this._sd, localhostPort);
    if (result !== 0) {
      throw new TSNetError(
        this.getErrorMessage() || "Failed to enable Funnel",
        result
      );
    }
  }

  /**
   * Get the last error message from the server
   */
  getErrorMessage(): string {
    return binding.errMsg(this._sd);
  }

  /**
   * Close the server
   */
  close(): void {
    if (this._closed) {
      return;
    }
    this._closed = true;
    binding.close(this._sd);
    this.emit("close");
  }

  /**
   * Check if the server is closed
   */
  get closed(): boolean {
    return this._closed;
  }

  /**
   * Check if the server is up and connected
   */
  get isUp(): boolean {
    return this._up && !this._closed;
  }
}

// Default export
export default TSNet;
