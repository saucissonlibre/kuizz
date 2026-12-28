import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

export function startNext({
  spawnProcess = spawn,
  execPath = process.execPath,
  nextBin = fileURLToPath(new URL("../node_modules/next/dist/bin/next", import.meta.url)),
  args = process.argv.slice(2),
  env = process.env,
  signals = process,
  onExit = (code) => {
    process.exitCode = code;
  },
  onError = (error) => console.error(error),
} = {}) {
  let shutdownRequested = false;
  let settled = false;
  const child = spawnProcess(execPath, [nextBin, "start", ...args], { env, stdio: "inherit" });

  const removeSignalHandlers = () => {
    signals.removeListener("SIGTERM", onSigterm);
    signals.removeListener("SIGINT", onSigint);
  };
  const requestShutdown = (signal) => {
    if (settled || shutdownRequested) return;
    if (child.kill(signal)) shutdownRequested = true;
  };
  const onSigterm = () => requestShutdown("SIGTERM");
  const onSigint = () => requestShutdown("SIGINT");

  signals.once("SIGTERM", onSigterm);
  signals.once("SIGINT", onSigint);

  child.once("error", (error) => {
    if (settled) return;
    settled = true;
    removeSignalHandlers();
    onError(error);
    onExit(1);
  });
  child.once("close", (code) => {
    if (settled) return;
    settled = true;
    removeSignalHandlers();
    if (shutdownRequested) onExit(0);
    else onExit(code ?? 1);
  });

  return child;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  startNext();
}
