import assert from "node:assert/strict";
import test from "node:test";

import {
  createClient,
  describeError,
  forkAndCreateIssue,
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

test("forks a repository, enables Issues and creates an issue", async () => {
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
    "PATCH /repos/me/stream": { body: { full_name: "me/stream", has_issues: true } },
    "POST /repos/me/stream/issues": {
      status: 201,
      body: { number: 7, html_url: "https://github.com/me/stream/issues/7" },
    },
  });

  const sleeps = [];
  const progress = [];
  const result = await forkAndCreateIssue({
    client: createClient({ token: "t", fetchImpl: fake.fetchImpl }),
    repo: { owner: "up", name: "stream" },
    title: "fork memo",
    body: "hello",
    onProgress: (message) => progress.push(message),
    sleep: async (ms) => sleeps.push(ms),
  });

  assert.equal(result.fork.full_name, "me/stream");
  assert.equal(result.issue.number, 7);
  assert.equal(result.upstream.full_name, "up/stream");
  assert.equal(sleeps.length, 1);
  assert.equal(fake.counts["POST /repos/up/stream/forks"], 1);
  assert.equal(fake.counts["PATCH /repos/me/stream"], 1);
  assert.deepEqual(fake.calls.at(-1).body, { title: "fork memo", body: "hello" });
  assert.ok(progress.some((message) => message.includes("フォークしています")));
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
        parent: { full_name: "up/stream" },
      },
    },
    "POST /repos/me/stream/issues": {
      status: 201,
      body: { number: 3, html_url: "https://github.com/me/stream/issues/3" },
    },
  });

  const result = await forkAndCreateIssue({
    client: createClient({ token: "t", fetchImpl: fake.fetchImpl }),
    repo: { owner: "up", name: "stream" },
    title: "memo",
  });

  assert.equal(result.fork.full_name, "me/stream");
  assert.equal(fake.counts["POST /repos/up/stream/forks"], undefined);
  assert.equal(fake.counts["PATCH /repos/me/stream"], undefined);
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
        parent: { full_name: "up/stream" },
      },
    },
    "POST /repos/me/stream/issues": {
      status: 201,
      body: { number: 1, html_url: "https://github.com/me/stream/issues/1" },
    },
  });

  const result = await forkAndCreateIssue({
    client: createClient({ token: "t", fetchImpl: fake.fetchImpl }),
    repo: { owner: "me", name: "stream" },
    title: "memo",
  });

  assert.equal(result.upstream.full_name, "up/stream");
  assert.equal(fake.counts["POST /repos/up/stream/forks"], undefined);
});

test("rejects your own non-fork repository", async () => {
  const fake = makeFetch({
    "GET /user": { body: { login: "me" } },
    "GET /repos/me/mine": {
      body: { full_name: "me/mine", fork: false, owner: { login: "me" }, has_issues: true },
    },
  });

  await assert.rejects(
    forkAndCreateIssue({
      client: createClient({ token: "t", fetchImpl: fake.fetchImpl }),
      repo: { owner: "me", name: "mine" },
      title: "memo",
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
        parent: { full_name: "up/stream" },
      },
    },
    "POST /repos/me/stream/issues": (count) =>
      count === 1
        ? { status: 410, body: { message: "Issues are disabled for this repo" } }
        : { status: 201, body: { number: 2, html_url: "https://github.com/me/stream/issues/2" } },
    "PATCH /repos/me/stream": { body: { full_name: "me/stream", has_issues: true } },
  });

  const result = await forkAndCreateIssue({
    client: createClient({ token: "t", fetchImpl: fake.fetchImpl }),
    repo: { owner: "up", name: "stream" },
    title: "memo",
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

test("requires a title", async () => {
  const fake = makeFetch({});
  await assert.rejects(
    forkAndCreateIssue({
      client: createClient({ token: "t", fetchImpl: fake.fetchImpl }),
      repo: { owner: "up", name: "stream" },
      title: "   ",
    }),
    /タイトル/,
  );
  assert.equal(fake.calls.length, 0);
});
