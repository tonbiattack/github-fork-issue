import { createClient, describeError, forkAndPrepare } from "../lib/github-api.js";
import { parseRepoFromUrl, parseRepoInput } from "../lib/repo.js";
import { defaultIssueBody, defaultIssueTitle } from "../lib/defaults.js";
import { cloneRepo } from "../lib/native.js";

const repoInput = document.getElementById("repo");
const titleInput = document.getElementById("title");
const bodyInput = document.getElementById("body");
const createIssueInput = document.getElementById("create-issue");
const issueFields = document.getElementById("issue-fields");
const tokenInput = document.getElementById("token");
const tokenStatus = document.getElementById("token-status");
const status = document.getElementById("status");
const settings = document.getElementById("settings");
const runButton = document.getElementById("run");
const form = document.getElementById("form");
const done = document.getElementById("done");
const doneTitle = document.getElementById("done-title");
const openUrl = document.getElementById("open-url");
const cloneRootInput = document.getElementById("clone-root");
const cloneButton = document.getElementById("clone");
const cloneStatus = document.getElementById("clone-status");

let lastRepo = null;
let lastTitle = "";
let lastBody = "";
let lastResult = null;

form.addEventListener("submit", (event) => {
  event.preventDefault();
  submit();
});

document.getElementById("save-token").addEventListener("click", saveToken);
createIssueInput.addEventListener("change", syncMode);
cloneButton.addEventListener("click", runClone);
cloneRootInput.addEventListener("change", () => {
  chrome.storage.local.set({ cloneRoot: cloneRootInput.value.trim() });
});

repoInput.addEventListener("input", () => {
  const repo = parseRepoInput(repoInput.value);
  if (!repo) return;
  applyDefaults(repo);
});

init();
syncMode();

function syncMode() {
  const createIssue = createIssueInput.checked;
  issueFields.hidden = !createIssue;
  titleInput.required = createIssue;
  runButton.textContent = createIssue
    ? "フォークして Issue を作成"
    : "フォークして Issues を有効化";
}

async function init() {
  const stored = await chrome.storage.local.get(["token", "cloneRoot"]);
  tokenInput.value = stored.token || "";
  cloneRootInput.value = stored.cloneRoot || "";
  if (!stored.token) {
    settings.open = true;
    setStatus("先にトークンを設定してください。", "error");
  }

  let repo = parseRepoInput(new URLSearchParams(location.search).get("repo") || "");
  if (!repo) {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    repo = parseRepoFromUrl(tab?.url);
  }
  if (repo) {
    repoInput.value = repo.fullName;
    applyDefaults(repo, true);
  }
}

function applyDefaults(repo, force = false) {
  const title = defaultIssueTitle(repo);
  const body = defaultIssueBody(repo);
  if (force || !titleInput.value.trim() || titleInput.value === lastTitle) {
    titleInput.value = title;
  }
  if (force || !bodyInput.value.trim() || bodyInput.value === lastBody) {
    bodyInput.value = body;
  }
  lastRepo = repo;
  lastTitle = title;
  lastBody = body;
}

async function saveToken() {
  const token = tokenInput.value.trim();
  if (!token) {
    setTokenStatus("トークンを入力してください。", "error");
    return;
  }
  await chrome.storage.local.set({ token });
  setTokenStatus("確認中…");
  try {
    const viewer = await createClient({ token }).getViewer();
    setTokenStatus(`@${viewer.login} として接続しました。`, "ok");
  } catch (error) {
    setTokenStatus(describeError(error), "error");
  }
}

async function submit() {
  const repo = parseRepoInput(repoInput.value);
  if (!repo) {
    setStatus("リポジトリは owner/repo の形式で入力してください。", "error");
    repoInput.focus();
    return;
  }
  const token = tokenInput.value.trim() || (await chrome.storage.local.get("token")).token;
  if (!token) {
    settings.open = true;
    setStatus("トークンを設定してください。", "error");
    tokenInput.focus();
    return;
  }
  const title = titleInput.value.trim();
  if (createIssueInput.checked && !title) {
    setStatus("Issue のタイトルを入力してください。", "error");
    titleInput.focus();
    return;
  }

  runButton.disabled = true;
  setStatus("開始しています…");
  try {
    const result = await forkAndPrepare({
      client: createClient({ token }),
      repo,
      issue: createIssueInput.checked ? { title, body: bodyInput.value } : null,
      onProgress: (message) => setStatus(message),
    });
    lastResult = result;
    showDone(result);
    setStatus("");
  } catch (error) {
    setStatus(describeError(error), "error");
  } finally {
    runButton.disabled = false;
  }
}

function showDone(result) {
  done.hidden = false;
  doneTitle.textContent =
    result.kind === "issue" ? "Issue を作成しました" : "Issues を有効化しました";
  openUrl.href = result.url;
  openUrl.textContent = result.kind === "issue" ? "Issue を開く" : "Issues を開く";
  setCloneStatus("");
  if (!cloneRootInput.value.trim()) {
    cloneRootInput.focus();
  }
}

async function runClone() {
  if (!lastResult) return;
  const root = cloneRootInput.value.trim();
  if (!root) {
    setCloneStatus("Clone 先の親フォルダを指定してください。", "error");
    cloneRootInput.focus();
    return;
  }
  const forkUrl = String(lastResult.fork.html_url || "").replace(/\.git$/, "");
  if (!forkUrl) {
    setCloneStatus("フォーク先の URL が取得できませんでした。", "error");
    return;
  }

  cloneButton.disabled = true;
  setCloneStatus("clone しています…");
  await chrome.storage.local.set({ cloneRoot: root });
  try {
    const path = await cloneRepo({ url: `${forkUrl}.git`, root });
    setCloneStatus(`clone しました: ${path}`, "ok");
  } catch (error) {
    setCloneStatus(error?.message || String(error), "error");
  } finally {
    cloneButton.disabled = false;
  }
}

function setStatus(text, kind = "") {
  status.textContent = text;
  status.className = `status ${kind}`.trim();
}

function setTokenStatus(text, kind = "") {
  tokenStatus.textContent = text;
  tokenStatus.className = `status ${kind}`.trim();
}

function setCloneStatus(text, kind = "") {
  cloneStatus.textContent = text;
  cloneStatus.className = `status ${kind}`.trim();
}
