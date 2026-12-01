import { parseRepoFromUrl, parseRepoInput } from "../lib/repo.js";

const params = new URLSearchParams(location.search);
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

let activeJobId = "";

if (params.get("tab") === "1") document.body.classList.add("tab");

document.getElementById("save-root").addEventListener("click", saveRoot);
document.getElementById("save-token").addEventListener("click", saveToken);
document.getElementById("delete-token").addEventListener("click", deleteToken);
form.addEventListener("submit", submit);

chrome.runtime.onMessage.addListener((message) => {
  if (message?.type === "jobUpdate" && message.job?.id === activeJobId) {
    renderJob(message.job);
  }
});

init();

async function init() {
  await applyTabMode();

  let tabRepo = "";
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    tabRepo = parseRepoFromUrl(tab?.url || "")?.fullName || "";
  } catch {
    // The popup still works with a manually entered repository.
  }

  const stored = await chrome.storage.local.get(["token", "cloneRoot"]);
  const token = String(stored.token || "").trim();
  const root = String(stored.cloneRoot || "").trim();

  if (token) {
    tokenInput.placeholder = "設定済み（変更する場合のみ入力）";
    tokenStatus.textContent = "トークンは設定済みです。";
    tokenStatus.className = "status ok";
  }
  if (root) rootInput.value = root;

  const requested = params.get("repo");
  repoInput.value = requested || tabRepo;
  if (params.get("setup") === "root" || !root) {
    rootInput.focus();
  } else if (params.get("setup") === "token" || !token) {
    settings.open = true;
    tokenInput.focus();
  }
}

async function applyTabMode() {
  if (params.get("tab") !== "1") return;
  const height = Math.min(600, Math.max(300, document.documentElement.scrollHeight + 8));
  try {
    const tab = await chrome.tabs.getCurrent();
    if (tab?.id) await chrome.tabs.update(tab.id, { autoDiscardable: false });
    await chrome.windows.update((await chrome.windows.getCurrent()).id, {
      width: 400,
      height,
    });
  } catch {
    // Window sizing is cosmetic.
  }
}

async function saveRoot() {
  const root = rootInput.value.trim();
  if (!root) {
    setStatus("保存先フォルダを入力してください。", "error");
    return;
  }
  if (!/^[A-Za-z]:\\/.test(root) && !/^\\\\/.test(root)) {
    setStatus("Windows の絶対パス（例: C:\\apps）を入力してください。", "error");
    return;
  }
  await chrome.storage.local.set({ cloneRoot: root });
  rootStatus.textContent = `保存しました: ${root}`;
  rootStatus.className = "status ok";
}

async function saveToken() {
  const token = tokenInput.value.trim();
  if (!token) {
    setStatus("トークンを入力してください。", "error");
    return;
  }
  await chrome.storage.local.set({ token });
  tokenStatus.textContent = "確認しています…";
  tokenStatus.className = "status";
  try {
    const result = await chrome.runtime.sendMessage({ type: "testToken" });
    if (!result?.ok) throw new Error(result?.error || "トークンを確認できませんでした。");
    tokenStatus.textContent = `${result.login} として認証しました。`;
    tokenStatus.className = "status ok";
    tokenInput.value = "";
    tokenInput.placeholder = "設定済み（変更する場合のみ入力）";
  } catch (error) {
    await chrome.storage.local.remove("token");
    tokenStatus.textContent = `トークンを確認できませんでした: ${String(error.message)}`;
    tokenStatus.className = "status error";
  }
}

async function deleteToken() {
  await chrome.storage.local.remove("token");
  tokenInput.value = "";
  tokenInput.placeholder = "ghp_...";
  tokenStatus.textContent = "トークンを削除しました。";
  tokenStatus.className = "status";
}

async function submit(event) {
  event.preventDefault();
  const repo = parseRepoInput(repoInput.value);
  if (!repo) {
    setStatus("owner/repo の形式で入力してください。", "error");
    return;
  }
  if (!rootInput.value.trim()) {
    setStatus("保存先フォルダを保存してください。", "error");
    settings.open = true;
    return;
  }

  setBusy(true);
  done.hidden = true;
  setStatus("開始しています…");

  try {
    const response = await chrome.runtime.sendMessage({
      type: "forkClone",
      repo: repo.fullName,
    });
    if (!response?.ok) throw new Error(response?.error || "開始できませんでした。");
    activeJobId = response.jobId;
    await waitForJob(activeJobId);
  } catch (error) {
    setStatus(String(error.message), "error");
  } finally {
    setBusy(false);
  }
}

async function waitForJob(jobId) {
  const deadline = Date.now() + 15 * 60 * 1000;
  while (Date.now() < deadline) {
    let result;
    try {
      result = await chrome.runtime.sendMessage({ type: "jobStatus", jobId });
    } catch (error) {
      throw new Error(`状態を取得できません: ${String(error.message)}`);
    }
    if (!result?.ok) throw new Error(result?.error || "ジョブが見つかりません。");
    const job = result.job;
    renderJob(job);
    if (job.status === "done" || job.status === "error") return;
    await sleep(800);
  }
  throw new Error("処理がタイムアウトしました。");
}

function renderJob(job) {
  if (job.status === "done") {
    setStatus("");
    done.hidden = false;
    doneTitle.textContent = "Issues を有効化しました";
    openUrl.href = job.url || "#";
    cloneResult.hidden = false;
    cloneResult.className = "status ok";
    cloneResult.textContent = job.path ? `clone しました: ${job.path}` : "";
    nativeHint.hidden = Boolean(job.path);
    setBusy(false);
    return;
  }
  if (job.status === "error") {
    setStatus(job.error, "error");
    if (job.url) {
      done.hidden = false;
      doneTitle.textContent = "Fork と Issues の有効化は完了しました";
      openUrl.href = job.url;
      cloneResult.hidden = false;
      cloneResult.className = "status error";
      cloneResult.textContent = job.error;
      nativeHint.hidden = false;
    }
    setBusy(false);
    return;
  }
  setStatus(job.step || "処理中です…");
}

function setBusy(busy) {
  runButton.disabled = busy;
  form.querySelectorAll("input").forEach((input) => {
    input.disabled = busy;
  });
}

function setStatus(message, kind = "") {
  status.textContent = message;
  status.className = `status ${kind}`.trim();
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
