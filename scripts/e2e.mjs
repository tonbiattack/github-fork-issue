// End-to-end check against a real Chrome instance.
//
//   chrome --headless=new --remote-debugging-port=9333 \
//     --user-data-dir=.chrome-profile --enable-unsafe-extension-debugging about:blank
//   node scripts/e2e.mjs
//
// The extension is loaded through CDP (Extensions.loadUnpacked), so Chrome's
// removal of --load-extension does not matter. GitHub's API is mocked through
// CDP Fetch, so no token or real fork is used.
import assert from "node:assert/strict";
import fs from "node:fs";
import { fileURLToPath } from "node:url";

const PORT = process.env.CDP_PORT || "9333";
const BASE = `http://127.0.0.1:${PORT}`;
const EXTENSION_PATH =
  process.env.EXTENSION_PATH ||
  fileURLToPath(new URL("../extension", import.meta.url));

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

  // 1. Content script injects the floating button on a repository page.
  await page.send("Page.navigate", { url: "https://github.com/octocat/Spoon-Knife" });
  await waitFor(
    async () => (await evaluate(page, "document.readyState")) === "complete",
    { label: "GitHub page load", timeout: 30000 },
  );
  const buttonText = await waitFor(
    () => evaluate(page, `document.getElementById("github-fork-issue-fab")?.textContent`),
    { label: "Fork & Issues button" },
  );
  assert.equal(buttonText, "Fork & Issues");

  // 2. Popup renders, pre-fills the repository, and hides the optional Issue form.
  const popupUrl = `chrome-extension://${extensionId}/popup/popup.html?repo=octocat/Spoon-Knife`;
  await page.send("Page.navigate", { url: popupUrl });
  await waitFor(() => evaluate(page, "document.getElementById('repo')?.value"), {
    label: "popup",
  });
  assert.equal(await evaluate(page, "document.getElementById('repo').value"), "octocat/Spoon-Knife");
  assert.equal(await evaluate(page, "document.getElementById('create-issue').checked"), false);
  assert.equal(await evaluate(page, "document.getElementById('issue-fields').hidden"), true);
  assert.match(await evaluate(page, "document.getElementById('title').value"), /Spoon-Knife/);

  // 3. Wake the service worker and store a fake token.
  let workerTarget;
  try {
    workerTarget = await waitFor(
      async () =>
        (await targets()).find(
          (target) =>
            target.type === "service_worker" &&
            target.url === `chrome-extension://${extensionId}/background.js`,
        ),
      { label: "service worker", timeout: 5000 },
    );
  } catch {
    await evaluate(page, `chrome.runtime.sendMessage({ type: "__wake" }).catch(() => {})`, {
      awaitPromise: true,
    });
    workerTarget = await waitFor(
      async () =>
        (await targets()).find(
          (target) =>
            target.type === "service_worker" &&
            target.url === `chrome-extension://${extensionId}/background.js`,
        ),
      { label: "service worker (after wake)" },
    );
  }
  const worker = await CDP.open(workerTarget.webSocketDebuggerUrl);
  await worker.send("Runtime.enable");
  await evaluate(worker, `chrome.storage.local.set({ token: "fake-token" })`, {
    awaitPromise: true,
  });

  // Reload so the popup picks up the stored token.
  await page.send("Page.reload");
  await waitFor(() => evaluate(page, "document.getElementById('repo')?.value"), {
    label: "popup reload",
  });
  assert.equal(await evaluate(page, "document.getElementById('token').value"), "fake-token");

  // 4. Mock the GitHub API: fork -> enable Issues, with no Issue by default.
  const calls = [];
  let forkChecks = 0;
  let hasIssues = false;
  await page.send("Fetch.enable", {
    patterns: [{ urlPattern: "https://api.github.com/*", requestStage: "Request" }],
  });
  page.on("Fetch.requestPaused", async (params) => {
    const method = params.request.method;
    const path = new URL(params.request.url).pathname;
    calls.push(`${method} ${path}`);
    let response;
    if (method === "GET" && path === "/user") {
      response = jsonResponse(200, { login: "me" });
    } else if (method === "GET" && path === "/repos/octocat/Spoon-Knife") {
      response = jsonResponse(200, {
        full_name: "octocat/Spoon-Knife",
        name: "Spoon-Knife",
        owner: { login: "octocat" },
        fork: false,
        has_issues: false,
      });
    } else if (method === "GET" && path === "/repos/me/Spoon-Knife") {
      forkChecks += 1;
      response =
        forkChecks <= 1
          ? jsonResponse(404, { message: "Not Found" })
          : jsonResponse(200, {
              full_name: "me/Spoon-Knife",
              name: "Spoon-Knife",
              owner: { login: "me" },
              fork: true,
              has_issues: hasIssues,
              html_url: "https://github.com/me/Spoon-Knife",
              parent: { full_name: "octocat/Spoon-Knife" },
            });
    } else if (method === "POST" && path === "/repos/octocat/Spoon-Knife/forks") {
      response = jsonResponse(202, { full_name: "me/Spoon-Knife" });
    } else if (method === "PATCH" && path === "/repos/me/Spoon-Knife") {
      hasIssues = true;
      response = jsonResponse(200, {
        full_name: "me/Spoon-Knife",
        has_issues: true,
        html_url: "https://github.com/me/Spoon-Knife",
      });
    } else if (method === "POST" && path === "/repos/me/Spoon-Knife/issues") {
      response = jsonResponse(201, {
        number: 1,
        html_url: "https://github.com/me/Spoon-Knife/issues/1",
      });
    } else {
      response = jsonResponse(404, { message: `unmocked ${method} ${path}` });
    }
    await page.send("Fetch.fulfillRequest", {
      requestId: params.requestId,
      ...response,
    });
  });

  await evaluate(
    page,
    `(() => {
      window.__created = [];
      window.close = () => { window.__closed = true; };
      try {
        chrome.tabs.create = async (options) => { window.__created.push(options.url); return {}; };
      } catch (error) {
        window.__tabOverrideError = String(error);
      }
    })()`,
  );

  // First run: default is "fork and enable Issues" only. The popup stays
  // open, shows a result panel, and offers "Clone locally".
  await evaluate(page, `document.getElementById("run").click()`);
  await waitFor(
    () => evaluate(page, `!document.getElementById("done").hidden`),
    { label: "enabling issues", timeout: 20000 },
  );
  assert.equal(
    await evaluate(page, `document.getElementById("done-title").textContent`),
    "Issues を有効化しました",
  );
  assert.equal(
    await evaluate(page, `document.getElementById("open-url").href`),
    "https://github.com/me/Spoon-Knife/issues",
  );
  assert.ok(calls.includes("POST /repos/octocat/Spoon-Knife/forks"), calls.join(", "));
  assert.ok(calls.includes("PATCH /repos/me/Spoon-Knife"), calls.join(", "));
  assert.ok(!calls.includes("POST /repos/me/Spoon-Knife/issues"), calls.join(", "));
  assert.deepEqual(await evaluate(page, "window.__created"), []);

  // "Clone locally" calls the native host with the fork URL and chosen root.
  await evaluate(
    page,
    `(() => {
      window.__native = [];
      window.__nativeError = null;
      try {
        chrome.runtime.sendNativeMessage = (host, message, callback) => {
          window.__native.push({ host, message });
          setTimeout(() => callback({ ok: true, path: "C:\\\\src\\\\Spoon-Knife" }), 0);
        };
      } catch (error) {
        window.__nativeError = String(error);
      }
      const input = document.getElementById("clone-root");
      input.value = "C:\\\\src";
      input.dispatchEvent(new Event("change"));
    })()`,
  );
  await evaluate(page, `document.getElementById("clone").click()`);
  await waitFor(
    () => evaluate(page, `document.getElementById("clone-status").textContent.includes("clone しました")`),
    { label: "native clone", timeout: 10000 },
  );
  assert.equal(await evaluate(page, "window.__nativeError"), null);
  const native = await evaluate(page, "window.__native");
  assert.deepEqual(native[0], {
    host: "com.tonbiattack.fork_issue",
    message: {
      command: "clone",
      url: "https://github.com/me/Spoon-Knife.git",
      root: "C:\\src",
    },
  });
  assert.match(await evaluate(page, `document.getElementById("clone-status").textContent`), /C:\\src\\Spoon-Knife/);

  // Refresh the documentation screenshot from the real popup markup.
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

  // Second run: opting in creates the Issue and shows it in the result panel.
  await evaluate(page, `document.getElementById("create-issue").click()`);
  assert.equal(await evaluate(page, "document.getElementById('issue-fields').hidden"), false);
  assert.match(await evaluate(page, "document.getElementById('title').value"), /Spoon-Knife/);
  await evaluate(page, `document.getElementById("run").click()`);
  await waitFor(
    () =>
      evaluate(
        page,
        `document.getElementById("done-title").textContent === "Issue を作成しました"`,
      ),
    { label: "issue creation", timeout: 20000 },
  );
  assert.ok(calls.includes("POST /repos/me/Spoon-Knife/issues"), calls.join(", "));
  assert.equal(
    await evaluate(page, `document.getElementById("open-url").href`),
    "https://github.com/me/Spoon-Knife/issues/1",
  );
  assert.deepEqual(await evaluate(page, "window.__created"), []);

  console.log("E2E OK");
  console.log(calls.join("\n"));
  page.close();
  worker.close();
  browser.close();
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
