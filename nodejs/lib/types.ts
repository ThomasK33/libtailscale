// Copyright (c) Tailscale Inc & AUTHORS
// SPDX-License-Identifier: BSD-3-Clause

/**
 * Options for creating a TSNet server
 */
export interface TSNetOptions {
  /** If true, the node will be ephemeral and removed when it disconnects */
  ephemeral?: boolean;
  /** The hostname for this node on the tailnet */
  hostname?: string;
  /** Auth key for automatic authentication */
  authKey?: string;
  /** Directory to store state (defaults to a temp directory) */
  dir?: string;
  /** Custom control URL (for self-hosted Headscale, etc.) */
  controlURL?: string;
  /** File descriptor to write logs to (-1 to disable logging) */
  logFD?: number;
}

/**
 * Result from the listen operation
 */
export interface ListenResult {
  listener: number;
  error: number;
}

/**
 * Result from the accept operation
 */
export interface AcceptResult {
  conn: number;
  error: number;
}

/**
 * Result from the dial operation
 */
export interface DialResult {
  conn: number;
  error: number;
}

/**
 * Result from getIPs operation
 */
export interface GetIPsResult {
  ips: string;
  error: number;
}

/**
 * Result from getRemoteAddr operation
 */
export interface GetRemoteAddrResult {
  addr: string;
  error: number;
}

/**
 * Result from loopback operation
 */
export interface LoopbackResult {
  addr: string;
  proxyCred: string;
  localApiCred: string;
  error: number;
}

/**
 * Native binding interface
 */
export interface TailscaleBinding {
  newServer(): number;
  start(sd: number): number;
  up(sd: number): number;
  close(sd: number): number;
  errMsg(sd: number): string;
  listen(sd: number, network: string, addr: string): ListenResult;
  accept(ld: number): AcceptResult;
  dial(sd: number, network: string, addr: string): DialResult;
  setDir(sd: number, dir: string): number;
  setHostname(sd: number, hostname: string): number;
  setAuthKey(sd: number, authKey: string): number;
  setControlURL(sd: number, controlURL: string): number;
  setEphemeral(sd: number, ephemeral: boolean): number;
  setLogFD(sd: number, fd: number): number;
  getIPs(sd: number): GetIPsResult;
  getRemoteAddr(listener: number, conn: number): GetRemoteAddrResult;
  loopback(sd: number): LoopbackResult;
  enableFunnel(sd: number, localhostPort: number): number;
  closeListener(ld: number): number;
  closeConn(fd: number): number;
}

/**
 * Network protocol types
 */
export type NetworkProtocol = "tcp" | "udp" | "tcp4" | "tcp6" | "udp4" | "udp6";
