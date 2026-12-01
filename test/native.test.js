import assert from "node:assert/strict";
import test from "node:test";

import {
  cloneRepo,
  cloneViaPort,
  compareVersions,
  pingHost,
  translateNativeError,
} from "../extension/lib/native.js";

class FakeEvent {
  constructor() {
    this.listeners = [];
  }
  addListener(fn) {
    this.listeners.push(fn);
  }
  emit(value) {
    for (const fn of this.listeners) fn(value);
  }
}

function fakePort(onPost) {
  const port = {
    posted: [],
    disconnected: false,
    onMessage: new FakeEvent(),
    onDisconnect: new FakeEvent(),
    postMessage(message) {
      this.posted.push(message);
      queueMicrotask(() => onPost(this, message));
    },
    disconnect() {
      this.disconnected = true;
    },
  };
  return port;
}

function setupChrome() {
  globalThis.chrome = { runtime: { lastError: null } };
}

test("cloneViaPort streams progress and resolves with the path", async () => {
  setupChrome();
  const port = fakePort((p) => {
    p.onMessage.emit({ id: p.posted[0].id, progress: "clone を開始しています…" });
    p.onMessage.emit({ id: p.posted[0].id, heartbeat: true });
    p.onMessage.emit({ id: p.posted[0].id, ok: true, path: "C:\\src\\Spoon-Knife" });
  });
  const progress = [];
  const path = await cloneViaPort({
    url: "https://github.com/me/Spoon-Knife.git",
    root: "C:\\src",
    connect: () => port,
    onProgress: (message) => progress.push(message),
  });
  assert.equal(path, "C:\\src\\Spoon-Knife");
  assert.equal(port.posted[0].command, "clone");
  assert.equal(port.posted[0].root, "C:\\src");
  assert.ok(progress.includes("clone を開始しています…"));
  assert.equal(port.disconnected, true);
});

test("cloneViaPort rejects a host error", async () => {
  setupChrome();
  const port = fakePort((p) => {
    p.onMessage.emit({ id: p.posted[0].id, ok: false, error: "同名のフォルダが既にあります" });
  });
  await assert.rejects(
    cloneViaPort({
      url: "https://github.com/me/Spoon-Knife.git",
      root: "C:\\src",
      connect: () => port,
    }),
    /同名のフォルダ/,
  );
});

test("cloneRepo retries a disconnect before progress", async () => {
  setupChrome();
  let attempt = 0;
  const connect = () => {
    attempt += 1;
    if (attempt === 1) {
      return fakePort((p) => {
        p.onDisconnect.emit();
      });
    }
    return fakePort((p) => {
      p.onMessage.emit({ id: p.posted[0].id, ok: true, path: "C:\\src\\Spoon-Knife" });
    });
  };
  const sleep = async () => {};
  const path = await cloneRepo({
    url: "https://github.com/me/Spoon-Knife.git",
    root: "C:\\src",
    connect,
    sleep,
  });
  assert.equal(path, "C:\\src\\Spoon-Knife");
  assert.equal(attempt, 2);
});

test("cloneRepo retries a fork that is not readable yet", async () => {
  setupChrome();
  let attempt = 0;
  const connect = () => {
    attempt += 1;
    return fakePort((p) => {
      if (attempt === 1) {
        p.onMessage.emit({
          id: p.posted[0].id,
          ok: false,
          error: "git clone に失敗しました:\nfatal: repository not found",
        });
        return;
      }
      p.onMessage.emit({ id: p.posted[0].id, ok: true, path: "C:\\src\\Spoon-Knife" });
    });
  };
  const path = await cloneRepo({
    url: "https://github.com/me/Spoon-Knife.git",
    root: "C:\\src",
    connect,
    sleep: async () => {},
  });
  assert.equal(path, "C:\\src\\Spoon-Knife");
  assert.equal(attempt, 2);
});

test("cloneRepo does not retry after progress", async () => {
  setupChrome();
  let attempt = 0;
  const connect = () => {
    attempt += 1;
    return fakePort((p) => {
      p.onMessage.emit({ id: p.posted[0].id, progress: "clone 中" });
      p.onDisconnect.emit();
    });
  };
  await assert.rejects(
    cloneRepo({
      url: "https://github.com/me/Spoon-Knife.git",
      root: "C:\\src",
      connect,
      sleep: async () => {},
    }),
    /接続が切れました/,
  );
  assert.equal(attempt, 1);
});

test("validates the destination before opening a port", async () => {
  setupChrome();
  let connected = false;
  await assert.rejects(
    cloneRepo({
      url: "https://github.com/me/Spoon-Knife.git",
      root: "   ",
      connect: () => {
        connected = true;
        return fakePort(() => {});
      },
    }),
    /親フォルダを指定/,
  );
  assert.equal(connected, false);
});

test("pingHost accepts a current host and rejects an old one", async () => {
  setupChrome();
  const current = await pingHost({
    send: (_name, _message, callback) => callback({ ok: true, version: "0.4.0" }),
  });
  assert.equal(current.version, "0.4.0");

  await assert.rejects(
    pingHost({
      send: (_name, _message, callback) => callback({ ok: true, version: "0.3.0" }),
    }),
    /古いバージョン/,
  );
  await assert.rejects(
    pingHost({
      send: (_name, _message, callback) => {
        globalThis.chrome.runtime.lastError = { message: "Specified native messaging host not found." };
        callback(null);
        globalThis.chrome.runtime.lastError = null;
      },
    }),
    /未登録/,
  );
});

test("compareVersions orders dotted versions", () => {
  assert.ok(compareVersions("0.4.0", "0.3.9") > 0);
  assert.equal(compareVersions("0.4", "0.4.0"), 0);
  assert.ok(compareVersions("1.0.0", "1.0.1") < 0);
});

test("translateNativeError explains registration problems", () => {
  assert.match(translateNativeError("Specified native messaging host not found."), /未登録/);
  assert.match(translateNativeError("Access to the specified native messaging host is forbidden."), /拡張 ID/);
});
