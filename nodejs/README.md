# Tailscale for Node.js

Embedded Tailscale for Node.js applications. This package allows you to run a Tailscale node directly in your Node.js application, enabling you to expose services on your tailnet without needing to install Tailscale system-wide.

## Features

- **Native tsnet integration**: Run an embedded Tailscale node in your Node.js app
- **Listen on tailnet**: Accept TCP/UDP connections directly on your tailnet
- **Dial tailnet**: Connect to other devices on your tailnet
- **Ephemeral nodes**: Create temporary nodes that clean up when your app exits
- **TypeScript support**: Full TypeScript definitions included
- **Node.js Socket integration**: Connections can be used as standard Node.js Sockets

## Prerequisites

- Node.js 16.0.0 or later
- Linux or macOS (Windows is not currently supported)
- The `libtailscale.a` static library must be built first

## Building

First, build the libtailscale static library from the parent directory:

```bash
# From the repository root
make libtailscale.a
```

Then install and build the Node.js package:

```bash
cd nodejs
npm install
npm run build
```

## Quick Start

### Echo Server

```typescript
import { TSNet } from "tailscale";

// Create an ephemeral Tailscale node
const ts = new TSNet({ ephemeral: true });

// Connect to the tailnet
ts.up();

// Get assigned IPs
const ips = ts.getIPs();
console.log(`Tailscale IPs: ${ips.join(", ")}`);

// Listen for connections
const listener = ts.listen("tcp", ":1999");
console.log("Listening on port 1999...");

// Accept connections
while (true) {
  const conn = listener.accept();
  const socket = conn.socket;

  socket.on("data", (data) => {
    socket.write(data); // Echo back
  });

  socket.on("close", () => {
    console.log("Connection closed");
  });
}
```

### HTTP Server

```typescript
import { TSNet } from "tailscale";

const ts = new TSNet({ ephemeral: true });
ts.up();

const listener = ts.listen("tcp", ":8080");
const ips = ts.getIPs();
console.log(`HTTP server at http://${ips[0]}:8080/`);

while (true) {
  const conn = listener.accept();
  const socket = conn.socket;

  socket.once("data", (data) => {
    const response = [
      "HTTP/1.1 200 OK",
      "Content-Type: text/plain",
      "Content-Length: 13",
      "Connection: close",
      "",
      "Hello, World!",
    ].join("\r\n");

    socket.write(response);
    socket.end();
  });
}
```

## API Reference

### TSNet

Main class for creating a Tailscale node.

```typescript
const ts = new TSNet(options?: TSNetOptions);
```

#### Options

| Option       | Type     | Description                                          |
| ------------ | -------- | ---------------------------------------------------- |
| `ephemeral`  | boolean  | Node is removed when disconnected                    |
| `hostname`   | string   | Hostname for this node on the tailnet                |
| `authKey`    | string   | Auth key for automatic authentication                |
| `dir`        | string   | Directory to store state                             |
| `controlURL` | string   | Custom control server URL (for Headscale, etc.)      |
| `logFD`      | number   | File descriptor for logs (-1 to disable)             |

#### Methods

- `up()`: Connect to the tailnet (blocks until connected)
- `start()`: Start connecting without blocking
- `listen(network, addr)`: Listen for incoming connections
- `dial(network, addr)`: Connect to a remote address
- `getIPs()`: Get assigned Tailscale IP addresses
- `loopback()`: Start SOCKS5 proxy and LocalAPI server
- `enableFunnel(port)`: Enable Tailscale Funnel
- `close()`: Disconnect and clean up
- `getErrorMessage()`: Get last error message

### TSNetListener

Listener for incoming connections.

```typescript
const listener = ts.listen("tcp", ":8080");
```

#### Methods

- `accept()`: Accept the next incoming connection (blocking)
- `acceptLoop()`: Accept connections in a loop, emitting 'connection' events
- `close()`: Close the listener

#### Events

- `connection`: Emitted when a new connection is accepted (when using `acceptLoop`)
- `close`: Emitted when the listener is closed

### TSNetConn

A connection to a remote peer.

#### Properties

- `fd`: The raw file descriptor
- `socket`: Node.js Socket wrapping this connection
- `closed`: Whether the connection is closed

#### Methods

- `getRemoteAddr()`: Get the remote peer's address
- `close()`: Close the connection

## Configuration

### Environment Variables

- `TS_AUTHKEY`: Auth key for automatic authentication
- `TS_STATE_DIR`: Directory for storing state

### Auth Keys

For headless/automated deployments, create an auth key in the [Tailscale admin console](https://login.tailscale.com/admin/settings/keys):

```typescript
const ts = new TSNet({
  authKey: process.env.TS_AUTHKEY,
  ephemeral: true,
});
```

### Using with Headscale

```typescript
const ts = new TSNet({
  controlURL: "https://headscale.example.com",
  authKey: "your-headscale-auth-key",
});
```

## Examples

See the `examples/` directory for complete examples:

- `echo.ts` - Simple echo server
- `http-server.ts` - HTTP server with routing

Run examples with:

```bash
npx ts-node examples/echo.ts
npx ts-node examples/http-server.ts
```

## Limitations

- **Linux and macOS only**: Windows is not currently supported
- **Blocking accept**: The `accept()` call blocks the event loop. For production use, consider running accept in a worker thread
- **Single process**: Each process runs its own Tailscale node

## License

BSD-3-Clause - See [LICENSE](../LICENSE) for details.
