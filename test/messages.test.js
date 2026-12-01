import assert from "node:assert/strict";
import test from "node:test";

import {
  MessageError,
  validateForkMessage,
  validateJobStatusMessage,
} from "../extension/lib/messages.js";

const ID = "neflkgjegfcbdcjpaoomhlcganegkefm";

test("accepts a content-script request for the repository in its tab", () => {
  const repo = validateForkMessage(
    { type: "forkClone", repo: { fullName: "octocat/Spoon-Knife" } },
    {
      id: ID,
      tab: { id: 1, url: "https://github.com/octocat/Spoon-Knife" },
      url: "https://github.com/octocat/Spoon-Knife",
    },
    ID,
  );
  assert.equal(repo.fullName, "octocat/Spoon-Knife");
});

test("rejects a content-script request for a different repository", () => {
  assert.throws(
    () =>
      validateForkMessage(
        { type: "forkClone", repo: { fullName: "octocat/Spoon-Knife" } },
        {
          id: ID,
          tab: { id: 1, url: "https://github.com/octocat/Hello-World" },
          url: "https://github.com/octocat/Hello-World",
        },
        ID,
      ),
    /一致しません/,
  );
});

test("accepts a popup request for an explicit repository", () => {
  const repo = validateForkMessage(
    { type: "forkClone", repo: { fullName: "owner/repo" } },
    { id: ID, url: `chrome-extension://${ID}/popup/popup.html` },
    ID,
  );
  assert.equal(repo.fullName, "owner/repo");
});

test("accepts a popup opened as a tab and a repository string", () => {
  const repo = validateForkMessage(
    { type: "forkClone", repo: "owner/repo" },
    {
      id: ID,
      tab: { id: 3, url: `chrome-extension://${ID}/popup/popup.html?tab=1` },
      url: `chrome-extension://${ID}/popup/popup.html?tab=1`,
    },
    ID,
  );
  assert.equal(repo.fullName, "owner/repo");
});

test("rejects messages from another extension id", () => {
  assert.throws(
    () =>
      validateForkMessage(
        { type: "forkClone", repo: { fullName: "owner/repo" } },
        { id: "other", url: `chrome-extension://other/popup.html` },
        ID,
      ),
    MessageError,
  );
});

test("rejects invalid repository names and unsupported message types", () => {
  const sender = { id: ID, url: `chrome-extension://${ID}/popup/popup.html` };
  for (const fullName of ["owner", "owner/repo/extra", "../repo", "owner/re po", "owner/repo?x"]) {
    assert.throws(
      () => validateForkMessage({ type: "forkClone", repo: { fullName } }, sender, ID),
      MessageError,
      fullName,
    );
  }
  assert.throws(
    () => validateForkMessage({ type: "other", repo: { fullName: "owner/repo" } }, sender, ID),
    /未対応/,
  );
});

test("validates job ids and senders", () => {
  const jobId = "job-1234abcd-1234-1234-1234-1234abcd5678";
  assert.equal(
    validateJobStatusMessage(
      { type: "jobStatus", jobId },
      { id: ID, tab: { id: 2, url: "https://github.com/o/r" }, url: "https://github.com/o/r" },
      ID,
    ),
    jobId,
  );
  assert.throws(
    () =>
      validateJobStatusMessage(
        { type: "jobStatus", jobId: "not-a-job" },
        { id: ID, tab: { id: 2, url: "https://github.com/o/r" }, url: "https://github.com/o/r" },
        ID,
      ),
    /ジョブ ID/,
  );
  assert.throws(
    () =>
      validateJobStatusMessage(
        { type: "jobStatus", jobId },
        { id: ID, tab: { id: 2, url: "https://example.com/o/r" }, url: "https://example.com/o/r" },
        ID,
      ),
    /送信元/,
  );
});
