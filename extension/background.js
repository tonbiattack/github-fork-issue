import { createClient, describeError, forkAndEnableIssues } from "./lib/github-api.js";
import { MessageError, validateForkMessage, validateJobStatusMessage } from "./lib/messages.js";
import { cloneRepo, pingHost } from "./lib/native.js";

const MENU_ID = "github-fork-issue";
const jobs = new Map();
const activeByRepo = new Map();
const JOB_KEEP_MS = 15 * 60 * 1000;

// Content scripts never need credentials. Restricting storage to trusted
// contexts keeps the PAT out of the page's reach even if GitHub were to run
// hostile script.
const restrictStorage = chrome.storage.local.setAccessLevel?.({
  accessLevel: "TRUSTED_CONTEXTS",
});
restrictStorage?.catch(() => {});

chrome.runtime.onInstalled.addListener(createMenu);
chrome.runtime.onStartup.addListener(createMenu);
createMenu();
recoverInterruptedJobs();

function createMenu() {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: MENU_ID,
      title: "Fork して Issues を有効化して Clone",
      contexts: ["link"],
      targetUrlPatterns: ["https://github.com/*"],
    });
  });
}

chrome.contextMenus.onClicked.addListener(async (info) => {
  if (info.menuItemId !== MENU_ID) return;
  const repo = parseGitHubLink(info.linkUrl);
  if (!repo) {
    notify("GitHub Fork & Issue", "リポジトリのリンクではありません。");
    return;
  }
  try {
    const job = startJob(repo, {});
    const finished = await job.promise;
    if (finished.status === "done") {
      notify("Clone しました", `${repo.fullName}\n${finished.path}`);
    } else {
      notify("Fork & Clone に失敗しました", finished.error);
    }
  } catch (error) {
    notify("Fork & Clone に失敗しました", describeError(error));
  }
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  try {
    if (message?.type === "forkClone") {
      const repo = validateForkMessage(message, sender, chrome.runtime.id);
      const existing = activeByRepo.get(repo.fullName.toLowerCase());
      if (existing) {
        sendResponse({ ok: true, jobId: existing.id, existing: true });
        return false;
      }
      const job = startJob(repo, sender);
      sendResponse({ ok: true, jobId: job.id });
      return false;
    }

    if (message?.type === "jobStatus") {
      const jobId = validateJobStatusMessage(message, sender, chrome.runtime.id);
      const job = jobs.get(jobId);
      if (!job) throw new MessageError("ジョブが見つかりません。");
      if (sender.tab && job.tabId && sender.tab.id !== job.tabId) {
        throw new MessageError("このタブからは参照できません。");
      }
      sendResponse({ ok: true, job: publicJob(job) });
      return false;
    }

    if (message?.type === "testToken") {
      if (!isExtensionPage(sender)) throw new MessageError("この画面からは実行できません。");
      testToken()
        .then((login) => sendResponse({ ok: true, login }))
        .catch((error) => sendResponse({ ok: false, error: describeError(error) }));
      return true;
    }

    return false;
  } catch (error) {
    sendResponse({ ok: false, error: describeError(error) });
    return false;
  }
});

/**
 * Start a job and return immediately. The job is intentionally not tied to the
 * message channel: closing the popup (or navigating the tab) does not cancel it.
 *
 * @param {{ owner: string, name: string, fullName: string }} repo
 * @param {chrome.runtime.MessageSender} sender
 */
function startJob(repo, sender) {
  const key = repo.fullName.toLowerCase();
  const existing = activeByRepo.get(key);
  if (existing) return existing;

  const job = {
    id: `job-${crypto.randomUUID()}`,
    repo,
    tabId: sender.tab?.id,
    status: "running",
    step: "開始しています…",
    path: "",
    error: "",
    setup: "",
    url: "",
    forkFullName: "",
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
  jobs.set(job.id, job);
  activeByRepo.set(key, job);
  job.promise = executeJob(job).catch((error) => {
    finishJob(job, error);
    return job;
  });
  persist(job);
  return job;
}

async function executeJob(job) {
  const { token, cloneRoot } = await chrome.storage.local.get(["token", "cloneRoot"]);
  if (!String(token || "").trim()) {
    const error = new Error("トークンが未設定です。拡張アイコンから設定してください。");
    error.setup = "token";
    throw error;
  }
  const root = String(cloneRoot || "").trim();
  if (!root) {
    const error = new Error("保存先フォルダが未設定です。拡張アイコンから設定してください。");
    error.setup = "root";
    throw error;
  }

  // Do not create a fork when the local clone can never happen.
  updateJob(job, { step: "ネイティブホストを確認しています…" });
  await pingHost();

  const prepared = await forkAndEnableIssues({
    client: createClient({ token }),
    repo: job.repo,
    onProgress: (message) => updateJob(job, { step: message }),
  });
  updateJob(job, {
    step: "clone しています…",
    url: prepared.url,
    forkFullName: prepared.fork.full_name,
  });

  const path = await cloneRepo({
    url: `${prepared.fork.html_url}.git`,
    root,
    onProgress: (message) => updateJob(job, { step: message }),
  });
  updateJob(job, { status: "done", step: "完了しました。", path });
  finishJob(job);
  return job;
}

function updateJob(job, patch) {
  Object.assign(job, patch, { updatedAt: Date.now() });
  persist(job);
  broadcast(job);
}

function finishJob(job, error) {
  if (error) {
    job.status = "error";
    job.error = describeError(error);
    job.setup = error.setup || "";
    job.step = "失敗しました。";
  }
  job.updatedAt = Date.now();
  activeByRepo.delete(job.repo.fullName.toLowerCase());
  persist(job);
  broadcast(job);
  setTimeout(() => {
    if (jobs.get(job.id) === job) jobs.delete(job.id);
    chrome.storage.local.remove(`job:${job.id}`).catch(() => {});
  }, JOB_KEEP_MS);
}

async function testToken() {
  const { token } = await chrome.storage.local.get("token");
  if (!String(token || "").trim()) throw new Error("トークンが未設定です。");
  const viewer = await createClient({ token }).getViewer();
  return viewer.login;
}

function isExtensionPage(sender) {
  return (
    sender.id === chrome.runtime.id &&
    String(sender.url || "").startsWith(chrome.runtime.getURL(""))
  );
}

function publicJob(job) {
  return {
    id: job.id,
    repo: job.repo.fullName,
    status: job.status,
    step: job.step,
    path: job.path,
    error: job.error,
    setup: job.setup,
    url: job.url,
    forkFullName: job.forkFullName,
    createdAt: job.createdAt,
    updatedAt: job.updatedAt,
  };
}

function persist(job) {
  chrome.storage.local.set({ [`job:${job.id}`]: publicJob(job) }).catch(() => {});
}

function broadcast(job) {
  chrome.runtime.sendMessage({ type: "jobUpdate", job: publicJob(job) }).catch(() => {});
  if (job.tabId) {
    chrome.tabs.sendMessage(job.tabId, { type: "jobUpdate", job: publicJob(job) }).catch(() => {});
  }
}

async function recoverInterruptedJobs() {
  try {
    const stored = await chrome.storage.local.get(null);
    for (const [key, value] of Object.entries(stored)) {
      if (!key.startsWith("job:") || !value || value.status !== "running") continue;
      const job = {
        ...value,
        status: "error",
        error: "拡張機能が再起動されたため処理を継続できません。もう一度実行してください。",
        step: "中断されました。",
        updatedAt: Date.now(),
      };
      await chrome.storage.local.set({ [key]: job });
    }
  } catch {
    // Session storage is best-effort.
  }
}

function parseGitHubLink(value) {
  try {
    const url = new URL(String(value || ""));
    if (url.protocol !== "https:" || url.hostname.toLowerCase() !== "github.com") return null;
    const parts = url.pathname.split("/").filter(Boolean);
    if (parts.length < 2) return null;
    const owner = decodeURIComponent(parts[0]);
    const name = decodeURIComponent(parts[1]).replace(/\.git$/i, "");
    if (!/^[A-Za-z0-9_.-]+$/.test(owner) || !/^[A-Za-z0-9_.-]+$/.test(name)) return null;
    return { owner, name, fullName: `${owner}/${name}` };
  } catch {
    return null;
  }
}

function notify(title, message) {
  chrome.notifications.create({
    type: "basic",
    iconUrl: chrome.runtime.getURL("icons/icon-128.png"),
    title,
    message: String(message).slice(0, 300),
  });
}
