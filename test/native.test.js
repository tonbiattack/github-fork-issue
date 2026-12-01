import assert from "node:assert/strict";
import test from "node:test";

import { cloneRepo, translateNativeError } from "../extension/lib/native.js";

test("sends a clone command and returns the destination", async () => {
  const calls = [];
  const path = await cloneRepo({
    url: "https://github.com/me/Spoon-Knife.git",
    root: "C:\\src",
    send: async (message) => {
      calls.push(message);
      return { ok: true, path: "C:\\src\\Spoon-Knife" };
    },
  });

  assert.equal(path, "C:\\src\\Spoon-Knife");
  assert.deepEqual(calls, [
    { command: "clone", url: "https://github.com/me/Spoon-Knife.git", root: "C:\\src" },
  ]);
});

test("rejects an empty destination before calling the host", async () => {
  let called = false;
  await assert.rejects(
    cloneRepo({
      url: "https://github.com/me/Spoon-Knife.git",
      root: "   ",
      send: async () => {
        called = true;
        return { ok: true };
      },
    }),
    /親フォルダを指定/,
  );
  assert.equal(called, false);
});

test("rejects a non-GitHub URL", async () => {
  await assert.rejects(
    cloneRepo({
      url: "https://example.com/me/repo.git",
      root: "C:\\src",
      send: async () => ({ ok: true, path: "x" }),
    }),
    /URL が不正/,
  );
});

test("surfaces the host error", async () => {
  await assert.rejects(
    cloneRepo({
      url: "https://github.com/me/Spoon-Knife.git",
      root: "C:\\src",
      send: async () => ({ ok: false, error: "同名のフォルダが既にあります" }),
    }),
    /同名のフォルダ/,
  );
});

test("explains a missing native host", () => {
  assert.match(translateNativeError("Specified native messaging host not found."), /未登録/);
  assert.match(translateNativeError("Access to the specified native messaging host is forbidden."), /拡張 ID/);
});
