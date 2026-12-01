// End-to-end check against a real Chrome instance.
//
//   chrome --headless=new --remote-debugging-port=9333 \
//     --user-data-dir=.chrome-profile --enable-unsafe-extension-debugging about:blank
//   node scripts/e2e.mjs
//
// The extension is loaded through CDP (Extensions.loadUnpacked), so Chrome's
// removal of --load-extension does not matter. GitHub's API and the native host
// are mocked, so no token, fork, or clone is performed.
import assert from "node:assert/strict";
import fs from "node:fs";
import { fileURLToPath } from "node:url";

const PORT = process.env.CDP_PORT || "9333";
const BASE = `http://127.0.0.1:${PORT}`;
const EXTENSION_PATH =
  process.env.EXTENSION_PATH ||
  fileURLToPath(new URL("../extension", import.meta.url));
const ROOT = "C:\\src";

class CDP {
  constructor(ws) {
    this.ws = ws;
    this.id = 0;
    this.pending = new Map();
    this.listeners = new Map();
    ws.addEventListener("message", (event) => {
      const msg = JSON.parse(event.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject, method } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        msg.error ? reject(new Error(`${method}: ${msg.error.message}`)) : resolve(msg.result);
      } else if (msg.method) {
        for (const listener of this.listeners.get(msg.method) || []) listener(msg.params);
      }
    });
  }

  static async open(url) {
    const ws = new WebSocket(url);
    await new Promise((resolve, reject) => {
      ws.addEventListener("open", resolve, { once: true });
      ws.addEventListener("error", reject, { once: true });
    });
    return new CDP(ws);
  }

  send(method, params = {}) {
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject, method });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  on(method, handler) {
    const list = this.listeners.get(method) || [];
    list.push(handler);
    this.listeners.set(method, list);
  }

  close() {
    this.ws.close();
  }
}

async function evaluate(cdp, expression, { awaitPromise = false } = {}) {
  const result = await cdp.send("Runtime.evaluate", {
    expression,
    returnByValue: true,
    awaitPromise,
  });
  if (result.exceptionDetails) {
    throw new Error(result.exceptionDetails.exception?.description || "evaluation failed");
  }
  return result.result.value;
}

async function waitFor(fn, { timeout = 15000, interval = 250, label = "condition" } = {}) {
  const start = Date.now();
  let last;
  while (Date.now() - start < timeout) {
    try {
      const value = await fn();
      if (value) return value;
    } catch (error) {
      last = error;
    }
    await new Promise((resolve) => setTimeout(resolve, interval));
  }
  throw new Error(`timed out waiting for ${label}${last ? `: ${last.message}` : ""}`);
}

function jsonResponse(status, body) {
  return {
    responseCode: status,
    responseHeaders: [
      { name: "Content-Type", value: "application/json" },
      { name: "Access-Control-Allow-Origin", value: "*" },
    ],
    body: Buffer.from(JSON.stringify(body)).toString("base64"),
  };
}

async function targets() {
  return (await fetch(`${BASE}/json`)).json();
}

async function findWorker(extensionId, page) {
  const find = async () =>
    (await targets()).find(
      (target) =>
        target.type === "service_worker" &&
        target.url === `chrome-extension://${extensionId}/background.js`,
    );
  try {
    return await waitFor(find, { label: "service worker", timeout: 5000 });
  } catch {
    await evaluate(page, `chrome.runtime.sendMessage({ type: "__wake" }).catch(() => {})`, {
      awaitPromise: true,
    });
    return waitFor(find, { label: "service worker (after wake)" });
  }
}

async function main() {
  const version = await (await fetch(`${BASE}/json/version`)).json();
  const browser = await CDP.open(version.webSocketDebuggerUrl);

  let extensionId = process.env.EXTENSION_ID || "";
  if (!extensionId) {
    const loaded = await browser.send("Extensions.loadUnpacked", { path: EXTENSION_PATH });
    extensionId = loaded.id;
  }
  assert.ok(extensionId, "could not load the extension");

  const initialTargets = await targets();
  const pageTarget = initialTargets.find((target) => target.type === "page");
  assert.ok(pageTarget, "page target");
  const page = await CDP.open(pageTarget.webSocketDebuggerUrl);
  await page.send("Page.enable");
  await page.send("Runtime.enable");

  // 1. Content script injects the one-click button on a repository page.
  await page.send("Page.navigate", { url: "https://github.com/octocat/Spoon-Knife" });
  await waitFor(
    async () => (await evaluate(page, "document.readyState")) === "complete",
    { label: "GitHub page load", timeout: 30000 },
  );
  const buttonText = await waitFor(
    () => evaluate(page, `document.getElementById("github-fork-issue-fab")?.textContent`),
    { label: "Fork & Clone button" },
  );
  assert.equal(buttonText, "Fork & Clone");

  // 2. Store a token but no clone folder; the popup asks for the folder.
  const workerTarget = await findWorker(extensionId, page);
  const worker = await CDP.open(workerTarget.webSocketDebuggerUrl);
  await worker.send("Runtime.enable");
  await evaluate(
    worker,
    `chrome.storage.local.set({ token: "fake-token" }).then(() => chrome.storage.local.remove("cloneRoot"))`,
    { awaitPromise: true },
  );

  const popupUrl = `chrome-extension://${extensionId}/popup/popup.html?tab=1&repo=octocat/Spoon-Knife`;
  await page.send("Page.navigate", { url: popupUrl });
  await waitFor(() => evaluate(page, "document.getElementById('repo')?.value"), {
    label: "popup",
  });
  assert.equal(await evaluate(page, "document.getElementById('repo').value"), "octocat/Spoon-Knife");
  assert.equal(await evaluate(page, "document.getElementById('clone-root').value"), "");
  assert.equal(await evaluate(page, "document.body.classList.contains('tab')"), true);
  assert.equal(await evaluate(page, "document.activeElement.id"), "clone-root");
  assert.match(
    await evaluate(page, "document.getElementById('root-status').textContent"),
    /保存先/,
  );

  // 3. Saving the folder persists it and reloads with the saved value.
  await evaluate(
    page,
    `(() => {
      const input = document.getElementById("clone-root");
      input.value = ${JSON.stringify(ROOT)};
      document.getElementById("save-root").click();
    })()`,
  );
  assert.equal(
    await evaluate(worker, `chrome.storage.local.get("cloneRoot").then((v) => v.cloneRoot)`, {
      awaitPromise: true,
    }),
    ROOT,
  );
  await page.send("Page.reload");
  await waitFor(() => evaluate(page, "document.getElementById('repo')?.value"), {
    label: "popup reload",
  });
  assert.equal(await evaluate(page, "document.getElementById('clone-root').value"), ROOT);
  assert.equal(await evaluate(page, "document.getElementById('token').value"), "fake-token");

  // 4. Mock GitHub: fork all branches, enable Issues, no Issue creation.
  const calls = [];
  const bodies = [];
  let forkExists = false;
  let hasIssues = false;
  function respond(method, path) {
    if (method === "GET" && path === "/user") return jsonResponse(200, { login: "me" });
    if (method === "GET" && path === "/repos/octocat/Spoon-Knife") {
      return jsonResponse(200, {
        full_name: "octocat/Spoon-Knife",
        name: "Spoon-Knife",
        owner: { login: "octocat" },
        fork: false,
        has_issues: false,
      });
    }
    if (method === "GET" && path === "/repos/me/Spoon-Knife") {
      if (!forkExists) return jsonResponse(404, { message: "Not Found" });
      return jsonResponse(200, {
        full_name: "me/Spoon-Knife",
        name: "Spoon-Knife",
        owner: { login: "me" },
        fork: true,
        has_issues: hasIssues,
        html_url: "https://github.com/me/Spoon-Knife",
        parent: { full_name: "octocat/Spoon-Knife" },
      });
    }
    if (method === "POST" && path === "/repos/octocat/Spoon-Knife/forks") {
      forkExists = true;
      return jsonResponse(202, { full_name: "me/Spoon-Knife" });
    }
    if (method === "PATCH" && path === "/repos/me/Spoon-Knife") {
      hasIssues = true;
      return jsonResponse(200, {
        full_name: "me/Spoon-Knife",
        has_issues: true,
        html_url: "https://github.com/me/Spoon-Knife",
      });
    }
    return jsonResponse(404, { message: `unmocked ${method} ${path}` });
  }
  async function handleFetch(cdp, params) {
    const method = params.request.method;
    const path = new URL(params.request.url).pathname;
    calls.push(`${method} ${path}`);
    bodies.push({
      method,
      path,
      body: params.request.postData ? JSON.parse(params.request.postData) : null,
    });
    await cdp.send("Fetch.fulfillRequest", {
      requestId: params.requestId,
      ...respond(method, path),
    });
  }
  async function mockApi(cdp) {
    await cdp.send("Fetch.enable", {
      patterns: [{ urlPattern: "https://api.github.com/*", requestStage: "Request" }],
    });
    cdp.on("Fetch.requestPaused", (params) => handleFetch(cdp, params).catch(() => {}));
  }
  await mockApi(page);

  // 5. One button: fork -> enable Issues -> clone into the saved folder.
  await evaluate(
    page,
    `(() => {
      window.__native = [];
      window.__created = [];
      chrome.runtime.sendNativeMessage = (host, message, callback) => {
        window.__native.push({ host, message });
        setTimeout(() => callback({ ok: true, path: ${JSON.stringify(`${ROOT}\\Spoon-Knife`)} }), 0);
      };
      chrome.tabs.create = async (options) => { window.__created.push(options.url); return {}; };
    })()`,
  );
  await evaluate(page, `document.getElementById("run").click()`);
  await waitFor(
    () => evaluate(page, `!document.getElementById("done").hidden`),
    { label: "one-click run", timeout: 20000 },
  );
  assert.equal(
    await evaluate(page, `document.getElementById("done-title").textContent`),
    "Issues を有効化しました",
  );
  assert.equal(
    await evaluate(page, `document.getElementById("open-url").href`),
    "https://github.com/me/Spoon-Knife/issues",
  );
  assert.equal(
    await evaluate(page, `document.getElementById("clone-result").textContent`),
    `Clone しました: ${ROOT}\\Spoon-Knife`,
  );
  assert.equal(await evaluate(page, `document.getElementById("native-hint").hidden`), true);
  assert.ok(calls.includes("POST /repos/octocat/Spoon-Knife/forks"), calls.join(", "));
  assert.ok(calls.includes("PATCH /repos/me/Spoon-Knife"), calls.join(", "));
  assert.ok(!calls.includes("POST /repos/me/Spoon-Knife/issues"), calls.join(", "));
  assert.deepEqual(await evaluate(page, "window.__created"), []);
  const forkCall = bodies.find(
    (call) => call.method === "POST" && call.path === "/repos/octocat/Spoon-Knife/forks",
  );
  assert.deepEqual(forkCall.body, { default_branch_only: false });
  assert.deepEqual(await evaluate(page, "window.__native"), [
    {
      host: "com.tonbiattack.fork_issue",
      message: {
        command: "clone",
        url: "https://github.com/me/Spoon-Knife.git",
        root: ROOT,
      },
    },
  ]);

  // Refresh the documentation screenshot from the real popup markup.
  await evaluate(page, `document.body.classList.remove("tab")`);
  await page.send("Emulation.setDeviceMetricsOverride", {
    width: 380,
    height: 900,
    deviceScaleFactor: 2,
    mobile: false,
  });
  const bodyHeight = await evaluate(
    page,
    "Math.ceil(document.body.getBoundingClientRect().height)",
  );
  const shot = await page.send("Page.captureScreenshot", {
    format: "png",
    captureBeyondViewport: true,
    clip: { x: 0, y: 0, width: 380, height: bodyHeight, scale: 1 },
  });
  fs.writeFileSync(
    fileURLToPath(new URL("../docs/popup.png", import.meta.url)),
    Buffer.from(shot.data, "base64"),
  );
  await page.send("Emulation.clearDeviceMetricsOverride");

  // 6. The floating button performs the same one-click flow from the page.
  await mockApi(worker);
  await evaluate(
    worker,
    `(() => {
      self.__native = [];
      chrome.runtime.sendNativeMessage = (host, message, callback) => {
        self.__native.push({ host, message });
        setTimeout(() => callback({ ok: true, path: ${JSON.stringify(`${ROOT}\\Spoon-Knife`)} }), 0);
      };
    })()`,
  );
  await page.send("Page.navigate", { url: "https://github.com/octocat/Spoon-Knife" });
  await waitFor(
    async () => (await evaluate(page, "document.readyState")) === "complete",
    { label: "GitHub page reload", timeout: 30000 },
  );
  await waitFor(
    () => evaluate(page, `document.getElementById("github-fork-issue-fab")?.textContent`),
    { label: "Fork & Clone button after reload" },
  );
  await evaluate(page, `document.getElementById("github-fork-issue-fab").click()`);
  const toast = await waitFor(
    () => evaluate(page, `document.getElementById("github-fork-issue-toast")?.textContent`),
    { label: "one-click toast", timeout: 20000 },
  );
  assert.match(toast, /clone しました/);
  const workerNative = await evaluate(worker, "self.__native");
  assert.equal(workerNative.length, 1);
  assert.deepEqual(workerNative[0], {
    host: "com.tonbiattack.fork_issue",
    message: {
      command: "clone",
      url: "https://github.com/me/Spoon-Knife.git",
      root: ROOT,
    },
  });
  assert.ok(!calls.includes("POST /repos/me/Spoon-Knife/issues"), calls.join(", "));

  console.log("E2E OK");
  console.log(calls.join("\n"));
  page.close();
  worker.close();
  browser.close();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
