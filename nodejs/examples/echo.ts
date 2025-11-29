// Copyright (c) Tailscale Inc & AUTHORS
// SPDX-License-Identifier: BSD-3-Clause

/**
 * Echo server example for TSNet
 *
 * This example creates an ephemeral Tailscale node and listens for
 * TCP connections on port 1999. Any data received is echoed back
 * to the sender.
 *
 * Run with: npx ts-node examples/echo.ts
 */

import { TSNet, TSNetConn } from "../lib";

function handleConnection(conn: TSNetConn): void {
  const socket = conn.socket;

  console.log("New connection established");

  socket.on("data", (data) => {
    console.log(`Received: ${data.toString().trim()}`);
    socket.write(data); // Echo back the data
  });

  socket.on("end", () => {
    console.log("Connection ended");
  });

  socket.on("error", (err) => {
    console.error("Connection error:", err.message);
  });

  socket.on("close", () => {
    console.log("Connection closed");
  });
}

async function main(): Promise<void> {
  console.log("Creating ephemeral Tailscale node...");

  // Create an ephemeral TSNet server
  const ts = new TSNet({ ephemeral: true });

  // Handle graceful shutdown
  process.on("SIGINT", () => {
    console.log("\nShutting down...");
    ts.close();
    process.exit(0);
  });

  process.on("SIGTERM", () => {
    console.log("\nShutting down...");
    ts.close();
    process.exit(0);
  });

  try {
    // Connect to the tailnet
    console.log("Connecting to tailnet...");
    console.log("(Check your Tailscale admin console for the auth URL if needed)");
    ts.up();
    console.log("Connected!");

    // Get and display the assigned IPs
    const ips = ts.getIPs();
    console.log(`Assigned IPs: ${ips.join(", ")}`);

    // Start listening on port 1999
    const listener = ts.listen("tcp", ":1999");
    console.log("Listening on port 1999...");
    console.log("Connect with: nc <tailscale-ip> 1999");

    // Accept connections in a loop
    while (true) {
      try {
        const conn = listener.accept();
        // Handle each connection asynchronously
        handleConnection(conn);
      } catch (err) {
        if (ts.closed) {
          break;
        }
        console.error("Accept error:", err);
      }
    }
  } catch (err) {
    console.error("Error:", err);
    ts.close();
    process.exit(1);
  }
}

main();
