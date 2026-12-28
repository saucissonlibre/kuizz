import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { startNext } from "./start.mjs";

function harness() {
  const signals = new EventEmitter();
  const child = new EventEmitter();
  const killed = [];
  const exits = [];
  const errors = [];
  let invocation;
  child.kill = (signal) => {
    killed.push(signal);
    return true;
  };
  startNext({
    spawnProcess: (...args) => {
      invocation = args;
      return child;
    },
    execPath: "/node",
    nextBin: "/next",
    args: ["-p", "8080"],
    env: { PORT: "8080" },
    signals,
    onExit: (code) => exits.push(code),
    onError: (error) => errors.push(error),
  });
  return { signals, child, killed, exits, errors, invocation: () => invocation };
}

test("startNext launches Next directly with the supplied arguments", () => {
  const h = harness();
  const [command, args, options] = h.invocation();
  assert.equal(command, "/node");
  assert.deepEqual(args, ["/next", "start", "-p", "8080"]);
  assert.deepEqual(options, { env: { PORT: "8080" }, stdio: "inherit" });
});

for (const signal of ["SIGTERM", "SIGINT"]) {
  test(`startNext forwards ${signal} and exits cleanly after requested shutdown`, () => {
    const h = harness();
    h.signals.emit(signal);
    assert.deepEqual(h.killed, [signal]);
    assert.deepEqual(h.exits, []);
    h.child.emit("close", null, signal);
    assert.deepEqual(h.exits, [0]);
    assert.equal(h.signals.listenerCount("SIGTERM"), 0);
    assert.equal(h.signals.listenerCount("SIGINT"), 0);
  });
}

test("startNext preserves an unexpected child exit code", () => {
  const h = harness();
  h.child.emit("close", 7, null);
  assert.deepEqual(h.exits, [7]);
  assert.equal(h.signals.listenerCount("SIGTERM"), 0);
  assert.equal(h.signals.listenerCount("SIGINT"), 0);
});

test("startNext returns non-zero for an unrequested signal death", () => {
  const h = harness();
  h.child.emit("close", null, "SIGSEGV");
  assert.deepEqual(h.exits, [1]);
});

test("startNext does not hide a failure when the shutdown signal cannot be forwarded", () => {
  const h = harness();
  h.child.kill = (signal) => {
    h.killed.push(signal);
    return false;
  };
  h.signals.emit("SIGTERM");
  h.child.emit("close", 1, null);
  assert.deepEqual(h.killed, ["SIGTERM"]);
  assert.deepEqual(h.exits, [1]);
});

test("startNext reports spawn errors once", () => {
  const h = harness();
  const error = new Error("spawn failed");
  h.child.emit("error", error);
  h.child.emit("close", 0, null);
  assert.deepEqual(h.errors, [error]);
  assert.deepEqual(h.exits, [1]);
});
