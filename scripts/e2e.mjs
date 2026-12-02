// End-to-end check against a real Chrome instance.
//
//   chrome --headless=new --remote-debugging-port=9344 \
//     --user-data-dir=.chrome-e2e --enable-unsafe-extension-debugging about:blank
//   CDP_PORT=9344 node scripts/e2e.mjs
//
// The extension is loaded through CDP (Extensions.loadUnpacked). GitHub's API is
// mocked, but the native host and git clone are real: the test clones the public
// octocat/Spoon-Knife repository into a temporary folder. No token is sent to
// GitHub.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const PORT = process.env.CDP_PORT || "9344";
const BASE = `http://127.0.0.1:${PORT}`;
const EXTENSION_PATH =
  process.env.EXTENSION_PATH ||
  fileURLToPath(new URL("../extension", import.meta.url));
const STORE_ID = fs
  .readFileSync(new URL("../store/extension-id.txt", import.meta.url), "utf8")
  .trim();
const ROOT = path.join(fileURLToPath(new URL("..", import.meta.url)), ".tmp-e2e");
const DEST = path.join(ROOT, "Spoon-Knife");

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

async function waitFor(fn, { timeout = 20000, interval = 250, label = "condition" } = {}) {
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

async function findWorker(extensionId) {
  return waitFor(
    async () =>
      (await targets()).find(
        (target) =>
          target.type === "service_worker" &&
          target.url === `chrome-extension://${extensionId}/background.js`,
      ),
    { label: "service worker", timeout: 10000 },
  );
}

async function pageFor(url) {
  let target = (await targets()).find((item) => item.type === "page");
  if (!target) {
    await fetch(`${BASE}/json/new?about:blank`, { method: "PUT" });
    target = await waitFor(async () => (await targets()).find((item) => item.type === "page"), {
      label: "new page target",
    });
  }
  const page = await CDP.open(target.webSocketDebuggerUrl);
  await page.send("Page.enable");
  await page.send("Runtime.enable");
  await page.send("Page.navigate", { url });
  return page;
}

async function clickCenter(page, selector) {
  const rect = await waitFor(
    () =>
      evaluate(
        page,
        `(() => { const el = document.querySelector(${JSON.stringify(selector)});
          if (!el) return null;
          const r = el.getBoundingClientRect();
          return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height };
        })()`,
      ),
    { label: `${selector} box` },
  );
  assert.ok(rect.w > 0 && rect.h > 0, `${selector} is not visible`);
  const base = { x: rect.x, y: rect.y, button: "left", clickCount: 1 };
  await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", ...base });
  await page.send("Input.dispatchMouseEvent", { type: "mousePressed", ...base });
  await page.send("Input.dispatchMouseEvent", { type: "mouseReleased", ...base });
}

function cleanRoot() {
  fs.rmSync(ROOT, { recursive: true, force: true });
  fs.mkdirSync(ROOT, { recursive: true });
}

async function main() {
  cleanRoot();
  const version = await (await fetch(`${BASE}/json/version`)).json();
  const browser = await CDP.open(version.webSocketDebuggerUrl);

  const loaded = await browser.send("Extensions.loadUnpacked", { path: EXTENSION_PATH });
  assert.equal(loaded.id, STORE_ID, "manifest key must pin the store extension id");

  let worker;
  for (let attempt = 0; attempt < 40 && !worker; attempt += 1) {
    const target = await findWorker(STORE_ID).catch(() => null);
    if (!target) {
      await new Promise((resolve) => setTimeout(resolve, 250));
      continue;
    }
    const candidate = await CDP.open(target.webSocketDebuggerUrl);
    await candidate.send("Runtime.enable");
    try {
      if (await evaluate(candidate, "typeof chrome !== 'undefined' && !!chrome.runtime?.id")) {
        worker = candidate;
        break;
      }
    } catch {
      // The worker's execution context may still be starting.
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  assert.ok(worker, "service worker execution context");

  const calls = [];
  const bodies = [];
  let hasIssues = false;
  const respond = (method, requestPath) => {
    if (method === "GET" && requestPath === "/user") {
      return jsonResponse(200, { login: "octocat" });
    }
    if (method === "GET" && requestPath === "/repos/octocat/Spoon-Knife") {
      return jsonResponse(200, {
        full_name: "octocat/Spoon-Knife",
        name: "Spoon-Knife",
        owner: { login: "octocat" },
        fork: true,
        has_issues: hasIssues,
        html_url: "https://github.com/octocat/Spoon-Knife",
        parent: { full_name: "octocat/Spoon-Knife" },
      });
    }
    if (method === "PATCH" && requestPath === "/repos/octocat/Spoon-Knife") {
      hasIssues = true;
      return jsonResponse(200, {
        full_name: "octocat/Spoon-Knife",
        has_issues: true,
        html_url: "https://github.com/octocat/Spoon-Knife",
      });
    }
    return jsonResponse(404, { message: `unmocked ${method} ${requestPath}` });
  };

  await worker.send("Fetch.enable", {
    patterns: [{ urlPattern: "https://api.github.com/*", requestStage: "Request" }],
  });
  worker.on("Fetch.requestPaused", async (params) => {
    const method = params.request.method;
    const requestPath = new URL(params.request.url).pathname;
    calls.push(`${method} ${requestPath}`);
    if (params.request.postData) {
      bodies.push({ method, path: requestPath, body: JSON.parse(params.request.postData) });
    }
    if (method === "PATCH") await new Promise((resolve) => setTimeout(resolve, 2500));
    worker
      .send("Fetch.fulfillRequest", {
        requestId: params.requestId,
        ...respond(method, requestPath),
      })
      .catch(() => {});
  });

  await evaluate(
    worker,
    `chrome.storage.local.set({ token: "fake-token", cloneRoot: ${JSON.stringify(ROOT)} })`,
    { awaitPromise: true },
  );

  // 1. The content script injects the one-click button.
  const page = await pageFor("https://github.com/octocat/Spoon-Knife");
  await waitFor(
    async () => (await evaluate(page, "document.readyState")) === "complete",
    { label: "GitHub page load", timeout: 30000 },
  );
  const label = await waitFor(
    () => evaluate(page, `document.getElementById("github-fork-issue-fab")?.textContent`),
    { label: "Fork & Clone button" },
  );
  assert.equal(label, "Fork & Clone");

  const fabBox = await evaluate(
    page,
    `(() => {
      const r = document.getElementById("github-fork-issue-fab").getBoundingClientRect();
      return { right: innerWidth - r.right, bottom: innerHeight - r.bottom, height: r.height };
    })()`,
  );
  assert.ok(fabBox.bottom >= 80, `FAB should sit above the bottom edge (bottom inset ${fabBox.bottom})`);
  assert.ok(fabBox.height >= 40, `FAB should be easy to hit (height ${fabBox.height})`);

  // 2. A real mouse gesture starts a detached job; the page polls its status.
  await clickCenter(page, "#github-fork-issue-fab");
  let toast;
  try {
    toast = await waitFor(
      () => evaluate(page, `document.getElementById("github-fork-issue-toast")?.textContent`),
      { label: "clone result", timeout: 120000 },
    );
  } catch (error) {
    const state = await evaluate(worker, "chrome.storage.session.get(null)", {
      awaitPromise: true,
    }).catch((evaluateError) => String(evaluateError));
    const ui = await evaluate(
      page,
      `({ toast: document.getElementById("github-fork-issue-toast")?.textContent,
          fab: document.getElementById("github-fork-issue-fab")?.textContent })`,
    ).catch((evaluateError) => String(evaluateError));
    console.error("E2E debug", JSON.stringify({ state, ui, calls }, null, 2));
    throw error;
  }
  assert.match(toast, /clone しました/);

  // 3. The real native host cloned the repository, and Issues were enabled.
  assert.ok(fs.existsSync(path.join(DEST, ".git")), `${DEST} is not a git checkout`);
  assert.ok(calls.includes("PATCH /repos/octocat/Spoon-Knife"), calls.join(", "));
  assert.ok(!calls.includes("POST /repos/octocat/Spoon-Knife/issues"), calls.join(", "));
  assert.ok(!calls.some((call) => call.includes("/forks")), "own fork must not fork again");

  // 4. The popup uses the same job API and survives its own tab closing.
  cleanRoot();
  hasIssues = false;
  const popup = await pageFor(
    `chrome-extension://${STORE_ID}/popup/popup.html?tab=1&repo=octocat/Spoon-Knife`,
  );
  await waitFor(
    () => evaluate(popup, "document.getElementById('clone-root')?.value.length > 0"),
    { label: "popup storage load" },
  );
  await evaluate(popup, `document.getElementById("run").click()`);
  await waitFor(
    () => evaluate(popup, "document.getElementById('run').disabled === true"),
    { label: "popup job start", timeout: 10000 },
  );
  const popupTarget = (await targets()).find((item) =>
    item.url.includes(`chrome-extension://${STORE_ID}/popup/popup.html`),
  );
  if (popupTarget?.id) {
    await browser.send("Target.closeTarget", { targetId: popupTarget.id });
  }
  try {
    await waitFor(() => fs.existsSync(path.join(DEST, ".git")), {
      label: "clone after popup closed",
      timeout: 30000,
    });
  } catch (error) {
    console.error("session jobs:", await evaluate(worker, "chrome.storage.session.get(null)"));
    console.error("local:", await evaluate(worker, "chrome.storage.local.get(null)"));
    console.error("root:", fs.readdirSync(ROOT));
    throw error;
  }
  const audit = await pageFor(
    `chrome-extension://${STORE_ID}/popup/popup.html?tab=1&repo=octocat/Spoon-Knife`,
  );
  const storedJobs = await waitFor(
    async () => {
      const stored = await evaluate(audit, "chrome.storage.local.get(null)", {
        awaitPromise: true,
      });
      const entries = Object.entries(stored).filter(([key]) => key.startsWith("job:"));
      return entries.some(([, job]) => job?.status === "done") ? entries : null;
    },
    { label: "persisted job completion", timeout: 10000 },
  );
  assert.ok(storedJobs.length > 0, "job state survives the popup");
  assert.ok(fs.existsSync(path.join(DEST, ".git")), "popup close must not cancel the job");

  // 5. Refresh the documentation screenshot from the current popup markup.
  await evaluate(worker, `chrome.storage.local.set({ cloneRoot: "C:\\\\src" })`, {
    awaitPromise: true,
  });
  const shotPage = await pageFor(
    `chrome-extension://${STORE_ID}/popup/popup.html?tab=1&repo=octocat/Spoon-Knife`,
  );
  await evaluate(shotPage, `document.body.classList.add("tab")`);
  await shotPage.send("Emulation.setDeviceMetricsOverride", {
    width: 380,
    height: 1400,
    deviceScaleFactor: 1,
    mobile: false,
  });
  const bodyHeight = Math.min(
    await evaluate(shotPage, "Math.ceil(document.body.getBoundingClientRect().height)"),
    1400,
  );
  // Capture the viewport exactly: combining a 2x device scale with a 1x clip
  // makes Chrome return a tiled image.
  await shotPage.send("Emulation.setDeviceMetricsOverride", {
    width: 380,
    height: bodyHeight,
    deviceScaleFactor: 1,
    mobile: false,
  });
  const shot = await shotPage.send("Page.captureScreenshot", {
    format: "png",
    captureBeyondViewport: false,
  });
  fs.writeFileSync(
    fileURLToPath(new URL("../docs/popup.png", import.meta.url)),
    Buffer.from(shot.data, "base64"),
  );

  console.log("E2E OK");
  console.log(calls.join("\n"));
  page.close();
  popup.close();
  shotPage.close();
  worker.close();
  browser.close();
  process.exit(0);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
