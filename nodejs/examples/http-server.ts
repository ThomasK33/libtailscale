// Copyright (c) Tailscale Inc & AUTHORS
// SPDX-License-Identifier: BSD-3-Clause

/**
 * HTTP server example for TSNet
 *
 * This example creates an ephemeral Tailscale node and serves HTTP
 * requests directly on the tailnet. This demonstrates how to use
 * TSNet to expose an HTTP server natively on your tailnet.
 *
 * Run with: npx ts-node examples/http-server.ts
 */

import { TSNet, TSNetConn } from "../lib";

// Simple HTTP request parser
function parseHttpRequest(data: string): { method: string; path: string; headers: Record<string, string> } {
  const lines = data.split("\r\n");
  const [method, path] = lines[0].split(" ");
  const headers: Record<string, string> = {};

  for (let i = 1; i < lines.length; i++) {
    if (lines[i] === "") break;
    const colonIndex = lines[i].indexOf(":");
    if (colonIndex > 0) {
      const key = lines[i].substring(0, colonIndex).trim().toLowerCase();
      const value = lines[i].substring(colonIndex + 1).trim();
      headers[key] = value;
    }
  }

  return { method, path, headers };
}

// Simple HTTP response builder
function buildHttpResponse(statusCode: number, statusText: string, body: string, contentType = "text/html"): string {
  const headers = [
    `HTTP/1.1 ${statusCode} ${statusText}`,
    `Content-Type: ${contentType}`,
    `Content-Length: ${Buffer.byteLength(body)}`,
    "Connection: close",
    "",
    body,
  ];
  return headers.join("\r\n");
}

function handleConnection(conn: TSNetConn, tailscaleIPs: string[]): void {
  const socket = conn.socket;
  let requestData = "";

  socket.on("data", (data) => {
    requestData += data.toString();

    // Check if we have a complete HTTP request (ends with \r\n\r\n)
    if (requestData.includes("\r\n\r\n")) {
      try {
        const request = parseHttpRequest(requestData);
        console.log(`${request.method} ${request.path}`);

        let response: string;

        if (request.path === "/" || request.path === "/index.html") {
          const html = `
<!DOCTYPE html>
<html>
<head>
  <title>TSNet HTTP Server</title>
  <style>
    body { font-family: -apple-system, sans-serif; max-width: 800px; margin: 50px auto; padding: 20px; }
    h1 { color: #333; }
    .ip { background: #f0f0f0; padding: 10px; border-radius: 5px; font-family: monospace; }
    .info { color: #666; margin-top: 20px; }
  </style>
</head>
<body>
  <h1>Hello from TSNet!</h1>
  <p>This HTTP server is running directly on the Tailscale network.</p>
  <div class="ip">
    <strong>Tailscale IPs:</strong><br>
    ${tailscaleIPs.map(ip => `<code>${ip}</code>`).join("<br>")}
  </div>
  <p class="info">
    Request path: <code>${request.path}</code><br>
    User-Agent: <code>${request.headers["user-agent"] || "unknown"}</code>
  </p>
</body>
</html>`;
          response = buildHttpResponse(200, "OK", html);
        } else if (request.path === "/api/status") {
          const json = JSON.stringify({
            status: "ok",
            ips: tailscaleIPs,
            timestamp: new Date().toISOString(),
          });
          response = buildHttpResponse(200, "OK", json, "application/json");
        } else {
          response = buildHttpResponse(404, "Not Found", "<h1>404 Not Found</h1>");
        }

        socket.write(response);
        socket.end();
      } catch (err) {
        console.error("Error handling request:", err);
        socket.write(buildHttpResponse(500, "Internal Server Error", "<h1>500 Internal Server Error</h1>"));
        socket.end();
      }
    }
  });

  socket.on("error", (err) => {
    console.error("Connection error:", err.message);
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

    // Start listening on port 8080
    const listener = ts.listen("tcp", ":8080");
    console.log("\nHTTP server listening on port 8080");
    console.log(`Open in browser: http://${ips[0]}:8080/`);

    // Accept connections in a loop
    while (true) {
      try {
        const conn = listener.accept();
        handleConnection(conn, ips);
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
