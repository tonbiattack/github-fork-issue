import assert from "node:assert/strict";
import test from "node:test";

import {
  createClient,
  describeError,
  forkAndPrepare,
  GitHubError,
} from "../extension/lib/github-api.js";

function json(status, body) {
  return new Response(body === null ? null : JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function makeFetch(handlers) {
  const calls = [];
  const counts = {};
  async function fetchImpl(url, init = {}) {
    const method = init.method || "GET";
    const path = new URL(url).pathname;
    const key = `${method} ${path}`;
    counts[key] = (counts[key] || 0) + 1;
    calls.push({ method, path, body: init.body ? JSON.parse(init.body) : undefined });
    const handler = handlers[key];
    if (!handler) return json(404, { message: "Not Found" });
    const result = typeof handler === "function" ? handler(counts[key]) : handler;
    return json(result.status ?? 200, result.body ?? null);
  }
  return { fetchImpl, calls, counts };
}

const streamRepo = {
  full_name: "up/stream",
  name: "stream",
  owner: { login: "up" },
  fork: false,
  has_issues: true,
  html_url: "https://github.com/up/stream",
};

test("forks a repository and enables Issues without creating an issue", async () => {
  const fake = makeFetch({
    "GET /user": { body: { login: "me" } },
    "GET /repos/up/stream": { body: streamRepo },
    "GET /repos/me/stream": (count) =>
      count <= 2
        ? { status: 404, body: { message: "Not Found" } }
        : {
            body: {
              full_name: "me/stream",
              name: "stream",
              owner: { login: "me" },
              fork: true,
              has_issues: false,
              html_url: "https://github.com/me/stream",
              parent: { full_name: "up/stream" },
            },
          },
    "POST /repos/up/stream/forks": { status: 202, body: { full_name: "me/stream" } },
    "PATCH /repos/me/stream": {
      body: { full_name: "me/stream", has_issues: true, html_url: "https://github.com/me/stream" },
    },
  });

  const sleeps = [];
  const progress = [];
  const result = await forkAndPrepare({
    client: createClient({ token: "t", fetchImpl: fake.fetchImpl }),
    repo: { owner: "up", name: "stream" },
    onProgress: (message) => progress.push(message),
    sleep: async (ms) => sleeps.push(ms),
  });

  assert.equal(result.fork.full_name, "me/stream");
  assert.equal(result.issue, null);
  assert.equal(result.kind, "issues");
  assert.equal(result.url, "https://github.com/me/stream/issues");
  assert.equal(result.enabledIssues, true);
  assert.equal(result.upstream.full_name, "up/stream");
  assert.equal(sleeps.length, 1);
  assert.equal(fake.counts["POST /repos/up/stream/forks"], 1);
  const forkCall = fake.calls.find(
    (call) => call.method === "POST" && call.path === "/repos/up/stream/forks",
  );
  assert.deepEqual(forkCall.body, { default_branch_only: false });
  assert.equal(fake.counts["PATCH /repos/me/stream"], 1);
  assert.equal(fake.counts["POST /repos/me/stream/issues"], undefined);
  assert.ok(progress.some((message) => message.includes("フォークしています")));
});

test("creates an issue when one is requested", async () => {
  const fake = makeFetch({
    "GET /user": { body: { login: "me" } },
    "GET /repos/up/stream": { body: streamRepo },
    "GET /repos/me/stream": {
      body: {
        full_name: "me/stream",
        fork: true,
        has_issues: false,
        html_url: "https://github.com/me/stream",
        parent: { full_name: "up/stream" },
      },
    },
    "PATCH /repos/me/stream": {
      body: { full_name: "me/stream", has_issues: true, html_url: "https://github.com/me/stream" },
    },
    "POST /repos/me/stream/issues": {
      status: 201,
      body: { number: 7, html_url: "https://github.com/me/stream/issues/7" },
    },
  });

  const result = await forkAndPrepare({
    client: createClient({ token: "t", fetchImpl: fake.fetchImpl }),
    repo: { owner: "up", name: "stream" },
    issue: { title: "fork memo", body: "hello" },
  });

  assert.equal(result.kind, "issue");
  assert.equal(result.issue.number, 7);
  assert.equal(result.url, "https://github.com/me/stream/issues/7");
  assert.equal(fake.counts["PATCH /repos/me/stream"], 1);
  assert.deepEqual(fake.calls.at(-1).body, { title: "fork memo", body: "hello" });
});

test("reuses an existing fork without creating another one", async () => {
  const fake = makeFetch({
    "GET /user": { body: { login: "me" } },
    "GET /repos/up/stream": { body: streamRepo },
    "GET /repos/me/stream": {
      body: {
        full_name: "me/stream",
        fork: true,
        has_issues: true,
        html_url: "https://github.com/me/stream",
        parent: { full_name: "up/stream" },
      },
    },
  });

  const result = await forkAndPrepare({
    client: createClient({ token: "t", fetchImpl: fake.fetchImpl }),
    repo: { owner: "up", name: "stream" },
  });

  assert.equal(result.kind, "issues");
  assert.equal(result.enabledIssues, false);
  assert.equal(fake.counts["POST /repos/up/stream/forks"], undefined);
  assert.equal(fake.counts["PATCH /repos/me/stream"], undefined);
  assert.equal(fake.counts["POST /repos/me/stream/issues"], undefined);
});

test("running on your own fork skips forking", async () => {
  const fake = makeFetch({
    "GET /user": { body: { login: "me" } },
    "GET /repos/me/stream": {
      body: {
        full_name: "me/stream",
        fork: true,
        has_issues: true,
        owner: { login: "me" },
        html_url: "https://github.com/me/stream",
        parent: { full_name: "up/stream" },
      },
    },
  });

  const result = await forkAndPrepare({
    client: createClient({ token: "t", fetchImpl: fake.fetchImpl }),
    repo: { owner: "me", name: "stream" },
  });

  assert.equal(result.upstream.full_name, "up/stream");
  assert.equal(result.url, "https://github.com/me/stream/issues");
  assert.equal(fake.counts["POST /repos/up/stream/forks"], undefined);
});

test("rejects your own non-fork repository", async () => {
  const fake = makeFetch({
    "GET /user": { body: { login: "me" } },
    "GET /repos/me/mine": {
      body: {
        full_name: "me/mine",
        fork: false,
        owner: { login: "me" },
        has_issues: true,
        html_url: "https://github.com/me/mine",
      },
    },
  });

  await assert.rejects(
    forkAndPrepare({
      client: createClient({ token: "t", fetchImpl: fake.fetchImpl }),
      repo: { owner: "me", name: "mine" },
    }),
    /あなた自身のものです/,
  );
});

test("retries once when Issues are disabled between check and creation", async () => {
  const fake = makeFetch({
    "GET /user": { body: { login: "me" } },
    "GET /repos/up/stream": { body: streamRepo },
    "GET /repos/me/stream": {
      body: {
        full_name: "me/stream",
        fork: true,
        has_issues: true,
        html_url: "https://github.com/me/stream",
        parent: { full_name: "up/stream" },
      },
    },
    "POST /repos/me/stream/issues": (count) =>
      count === 1
        ? { status: 410, body: { message: "Issues are disabled for this repo" } }
        : { status: 201, body: { number: 2, html_url: "https://github.com/me/stream/issues/2" } },
    "PATCH /repos/me/stream": {
      body: { full_name: "me/stream", has_issues: true, html_url: "https://github.com/me/stream" },
    },
  });

  const result = await forkAndPrepare({
    client: createClient({ token: "t", fetchImpl: fake.fetchImpl }),
    repo: { owner: "up", name: "stream" },
    issue: { title: "memo" },
  });

  assert.equal(result.issue.number, 2);
  assert.equal(fake.counts["POST /repos/me/stream/issues"], 2);
  assert.equal(fake.counts["PATCH /repos/me/stream"], 1);
});

test("maps API errors to readable messages", async () => {
  const fake = makeFetch({
    "GET /user": { status: 401, body: { message: "Bad credentials" } },
  });
  const client = createClient({ token: "bad", fetchImpl: fake.fetchImpl });

  await assert.rejects(client.getViewer(), (error) => {
    assert.ok(error instanceof GitHubError);
    assert.equal(error.status, 401);
    assert.match(describeError(error), /トークンが無効/);
    return true;
  });
});
