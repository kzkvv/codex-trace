#!/usr/bin/env node
import { spawn, spawnSync } from "node:child_process";
import { createConnection } from "node:net";
import { homedir, platform } from "node:os";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const binDir = dirname(fileURLToPath(import.meta.url));
const root = resolve(binDir, "..");
const isWindows = platform() === "win32";
const backendOnly = process.argv.includes("--backend-only");

const children = new Set();
let shuttingDown = false;

function shellCommand(command, args = []) {
  const quoted = [command, ...args].map(quoteShellArg).join(" ");
  return isWindows ? ["cmd.exe", ["/d", "/s", "/c", quoted]] : ["sh", ["-lc", quoted]];
}

function quoteShellArg(arg) {
  if (/^[\w./:=@-]+$/.test(arg)) return arg;
  if (isWindows) return `"${arg.replaceAll('"', '\\"')}"`;
  return `'${arg.replaceAll("'", "'\\''")}'`;
}

function childEnv(extra = {}) {
  const env = { ...process.env, ...extra };
  delete env.NODE_OPTIONS;

  if (!env.HOME) {
    env.HOME = env.USERPROFILE || homedir();
  }

  if (isWindows && !env.USERPROFILE) {
    env.USERPROFILE = env.HOME;
  }

  return env;
}

function commandAvailable(command) {
  const probe = isWindows
    ? spawnSync("cmd.exe", ["/d", "/s", "/c", `where ${command}`], { stdio: "ignore" })
    : spawnSync("sh", ["-lc", `command -v ${command}`], { stdio: "ignore" });
  return probe.status === 0;
}

function prefixOutput(name, stream) {
  let pending = "";
  stream.setEncoding("utf8");
  stream.on("data", (chunk) => {
    pending += chunk;
    const lines = pending.split(/\r?\n/);
    pending = lines.pop() ?? "";
    for (const line of lines) {
      process.stdout.write(`[${name}] ${line}\n`);
    }
  });
  stream.on("end", () => {
    if (pending) process.stdout.write(`[${name}] ${pending}\n`);
  });
}

function run(name, command, args, options = {}) {
  const [shell, shellArgs] = shellCommand(command, args);
  const child = spawn(shell, shellArgs, {
    cwd: root,
    env: childEnv(options.env),
    stdio: ["ignore", "pipe", "pipe"],
  });

  children.add(child);
  prefixOutput(name, child.stdout);
  prefixOutput(name, child.stderr);

  child.on("error", (error) => {
    process.stderr.write(`[${name}] ${error.message}\n`);
    shutdown(1);
  });

  child.on("exit", (code, signal) => {
    children.delete(child);
    if (!shuttingDown) {
      process.stderr.write(`[${name}] exited with ${signal ?? code ?? 0}\n`);
      shutdown(code ?? 1);
    }
  });

  return child;
}

function stopChild(child) {
  if (!child.pid || child.killed) return;

  if (isWindows) {
    spawn("taskkill.exe", ["/pid", String(child.pid), "/T", "/F"], {
      stdio: "ignore",
    });
    return;
  }

  child.kill("SIGTERM");
}

function shutdown(code = 0) {
  if (shuttingDown) return;
  shuttingDown = true;

  for (const child of children) stopChild(child);

  setTimeout(() => process.exit(code), 300).unref();
}

function isPortInUse(port) {
  return new Promise((resolvePort) => {
    const socket = createConnection({ port, host: "127.0.0.1" });
    socket.once("connect", () => {
      socket.destroy();
      resolvePort(true);
    });
    socket.once("error", () => resolvePort(false));
  });
}

async function assertPortsAvailable() {
  if (!backendOnly && (await isPortInUse(1420))) {
    process.stderr.write("[frontend] port 1420 is already in use\n");
    process.exit(1);
  }

  if (await isPortInUse(11424)) {
    process.stderr.write("[backend] port 11424 is already in use\n");
    process.exit(1);
  }
}

function assertLocalRustAvailable() {
  const missing = ["cargo", "rustc"].filter((command) => !commandAvailable(command));
  if (missing.length === 0) {
    return;
  }

  process.stderr.write(
    `[backend] missing local Rust toolchain command(s): ${missing.join(", ")}\n`,
  );
  process.stderr.write(
    "[backend] install Rust with rustup and restart IntelliJ IDEA so PATH is refreshed.\n",
  );
  process.exit(1);
}

function startBackend() {
  run("backend", "cargo", ["run", "--manifest-path", "src-tauri/Cargo.toml", "--", "--headless"]);
}

await assertPortsAvailable();
assertLocalRustAvailable();
process.stdout.write("[dev-local] backend mode: local cargo\n");

process.on("SIGINT", () => shutdown(0));
process.on("SIGTERM", () => shutdown(0));
process.on("SIGHUP", () => shutdown(0));

if (!backendOnly) {
  run("frontend", "npm", ["run", "dev"]);
}

startBackend();
