#!/usr/bin/env node
import { spawn, spawnSync } from "node:child_process";
import { homedir, platform } from "node:os";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const binDir = dirname(fileURLToPath(import.meta.url));
const root = resolve(binDir, "..");
const isWindows = platform() === "win32";
const composeFile = "docker-compose.debug.yml";
const service = "codex-trace-debug";

let child;
let shuttingDown = false;

function quoteShellArg(arg) {
  if (/^[\w./:=@-]+$/.test(arg)) return arg;
  if (isWindows) return `"${arg.replaceAll('"', '\\"')}"`;
  return `'${arg.replaceAll("'", "'\\''")}'`;
}

function shellCommand(command, args = []) {
  const quoted = [command, ...args].map(quoteShellArg).join(" ");
  return isWindows ? ["cmd.exe", ["/d", "/s", "/c", quoted]] : ["sh", ["-lc", quoted]];
}

function childEnv() {
  const env = { ...process.env };
  delete env.NODE_OPTIONS;

  if (!env.HOME) {
    env.HOME = env.USERPROFILE || homedir();
  }

  if (isWindows && !env.USERPROFILE) {
    env.USERPROFILE = env.HOME;
  }

  return env;
}

function dockerComposeArgs(...args) {
  return ["compose", "-f", composeFile, ...args];
}

function runSync(command, args, stdio = "inherit") {
  const [shell, shellArgs] = shellCommand(command, args);
  return (
    spawnSync(shell, shellArgs, {
      cwd: root,
      env: childEnv(),
      stdio,
    }).status ?? 1
  );
}

function assertDockerEngineAvailable() {
  if (runSync("docker", ["info"], "ignore") === 0) {
    return;
  }

  process.stderr.write("[debug-docker] Docker engine is not running or is not reachable.\n");
  process.stderr.write("[debug-docker] Start Docker Desktop, then restart this IDEA config.\n");
  process.exit(1);
}

function cleanup() {
  runSync("docker", dockerComposeArgs("down", "--remove-orphans", "--volumes"));
}

function shutdown(code = 0) {
  if (shuttingDown) return;
  shuttingDown = true;

  if (child?.pid && !child.killed) {
    if (isWindows) {
      spawn("taskkill.exe", ["/pid", String(child.pid), "/T", "/F"], { stdio: "ignore" });
    } else {
      child.kill("SIGTERM");
    }
  }

  cleanup();
  process.exit(code);
}

process.on("SIGINT", () => shutdown(0));
process.on("SIGTERM", () => shutdown(0));
process.on("SIGHUP", () => shutdown(0));

assertDockerEngineAvailable();
cleanup();

const port = process.env.CODEXTRACE_DEBUG_HOST_PORT || "1422";
process.stdout.write(`[debug-docker] recreating ${service} on http://localhost:${port}\n`);

const [shell, shellArgs] = shellCommand(
  "docker",
  dockerComposeArgs("up", "--build", "--force-recreate", "--renew-anon-volumes", service),
);

child = spawn(shell, shellArgs, {
  cwd: root,
  env: childEnv(),
  stdio: "inherit",
});

child.on("error", (error) => {
  process.stderr.write(`[debug-docker] ${error.message}\n`);
  shutdown(1);
});

child.on("exit", (code) => {
  cleanup();
  process.exit(code ?? 0);
});
