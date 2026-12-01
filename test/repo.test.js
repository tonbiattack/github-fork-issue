import assert from "node:assert/strict";
import test from "node:test";

import { parseRepoFromUrl, parseRepoInput } from "../extension/lib/repo.js";

test("parses repository URLs", () => {
  assert.deepEqual(parseRepoFromUrl("https://github.com/octocat/Hello-World"), {
    owner: "octocat",
    name: "Hello-World",
    fullName: "octocat/Hello-World",
  });
  assert.equal(parseRepoFromUrl("https://github.com/owner/repo/").fullName, "owner/repo");
  assert.equal(
    parseRepoFromUrl("https://github.com/owner/repo/issues/12?foo=bar").fullName,
    "owner/repo",
  );
  assert.equal(parseRepoFromUrl("https://github.com/owner/repo.git").name, "repo");
  assert.equal(parseRepoFromUrl("http://github.com/owner/repo").owner, "owner");
});

test("rejects non-repository pages", () => {
  for (const url of [
    "https://github.com/settings/profile",
    "https://github.com/notifications",
    "https://github.com/search?q=foo",
    "https://github.com/octocat",
    "https://github.com/orgs/github/repositories",
    "https://github.com/marketplace/actions/checkout",
    "https://gist.github.com/octocat/abc123",
    "https://example.com/owner/repo",
    "not a url",
    "",
  ]) {
    assert.equal(parseRepoFromUrl(url), null, url);
  }
});

test("parses owner/repo input and URLs", () => {
  assert.deepEqual(parseRepoInput("owner/repo"), {
    owner: "owner",
    name: "repo",
    fullName: "owner/repo",
  });
  assert.equal(parseRepoInput("  owner/repo/  ").fullName, "owner/repo");
  assert.equal(parseRepoInput("https://github.com/owner/repo").fullName, "owner/repo");
  assert.equal(parseRepoInput("owner/repo.git").fullName, "owner/repo");
  assert.equal(parseRepoInput("owner"), null);
  assert.equal(parseRepoInput("https://github.com/owner"), null);
});
