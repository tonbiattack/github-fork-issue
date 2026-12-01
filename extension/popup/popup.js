import { createClient, describeError, forkAndEnableIssues } from "../lib/github-api.js";
import { cloneRepo } from "../lib/native.js";
import { parseRepoFromUrl, parseRepoInput } from "../lib/repo.js";

const params = new URLSearchParams(location.search);
if (params.get("tab") === "1") document.body.classList.add("tab");

const repoInput = document.getElementById("repo");
const tokenInput = document.getElementById("token");
const tokenStatus = document.getElementById("token-status");
const settings = document.getElementById("settings");
const rootInput = document.getElementById("clone-root");
const rootStatus = document.getElementById("root-status");
const status = document.getElementById("status");
const runButton = document.getElementById("run");
const form = document.getElementById("form");
const done = document.getElementById("done");
const doneTitle = document.getElementById("done-title");
const openUrl = document.getElementById("open-url");
const cloneResult = document.getElementById("clone-result");
const nativeHint = document.getElementById("native-hint");

form.addEventListener("submit", (event) => {
  event.preventDefault();
  submit();
});
document.getElementById("save-token").addEventListener("click", saveToken);
document.getElementById("save-root").addEventListener("click", () => saveRoot(true));
rootInput.addEventListener("input", () => setRootStatus(""));

init();

async function init() {
  const stored = await chrome.storage.local.get(["token", "cloneRoot"]);
  tokenInput.value = stored.token || "";
  rootInput.value = stored.cloneRoot || "";

  if (!stored.token) {
    settings.open = true;
    setStatus("先にトークンを設定してください。", "error");
  }
  if (params.get("setup") === "token") {
    settings.open = true;
    tokenInput.focus();
  }
  if (params.get("setup") === "root" || !stored.cloneRoot) {
    rootInput.focus();
    if (!stored.cloneRoot) {
      setRootStatus(
        params.get("setup") === "root"
          ? "保存先フォルダを入力して「保存」を押してください。"
          : "保存先フォルダ（clone 先の親）を入力して「保存」を押してください。",
        "error",
      );
    }
  }

  let repo = parseRepoInput(params.get("repo") || "");
  if (!repo) {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    repo = parseRepoFromUrl(tab?.url);
  }
  if (repo) repoInput.value = repo.fullName;
}

async function saveRoot(showMessage = false) {
  const root = rootInput.value.trim();
  if (!root) {
    setRootStatus("保存先フォルダを入力してください。", "error");
    rootInput.focus();
    return false;
  }
  await chrome.storage.local.set({ cloneRoot: root });
  if (showMessage) setRootStatus("保存しました。", "ok");
  return true;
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
  if (!(await saveRoot())) {
    setStatus("保存先フォルダを設定してください。", "error");
    return;
  }
  const root = rootInput.value.trim();
  const token = tokenInput.value.trim() || (await chrome.storage.local.get("token")).token;
  if (!token) {
    settings.open = true;
    setStatus("トークンを設定してください。", "error");
    tokenInput.focus();
    return;
  }

  runButton.disabled = true;
  setStatus("開始しています…");
  let prepared = null;
  try {
    prepared = await forkAndEnableIssues({
      client: createClient({ token }),
      repo,
      onProgress: (message) => setStatus(message),
    });
    setStatus("clone しています…");
    const path = await cloneRepo({
      url: `${prepared.fork.html_url}.git`,
      root,
    });
    showDone(prepared, path);
    setStatus("");
  } catch (error) {
    if (prepared) showDone(prepared, null);
    setStatus(describeError(error), "error");
  } finally {
    runButton.disabled = false;
  }
}

function showDone(result, path) {
  done.hidden = false;
  doneTitle.textContent = "Issues を有効化しました";
  openUrl.href = result.url;
  cloneResult.textContent = path ? `Clone しました: ${path}` : "";
  cloneResult.className = path ? "status ok" : "status";
  nativeHint.hidden = Boolean(path);
  if (!path) rootInput.focus();
}

function setStatus(text, kind = "") {
  status.textContent = text;
  status.className = `status ${kind}`.trim();
}

function setTokenStatus(text, kind = "") {
  tokenStatus.textContent = text;
  tokenStatus.className = `status ${kind}`.trim();
}

function setRootStatus(text, kind = "") {
  rootStatus.textContent = text;
  rootStatus.className = `status ${kind}`.trim();
}
