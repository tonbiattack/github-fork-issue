import { createClient, describeError, forkAndEnableIssues } from "./lib/github-api.js";
import { cloneRepo } from "./lib/native.js";
import { parseRepoFromUrl, parseRepoInput } from "./lib/repo.js";

const MENU_ID = "github-fork-issue";
const inFlight = new Set();

chrome.runtime.onInstalled.addListener(() => {
  createMenu();
});
chrome.runtime.onStartup.addListener(() => {
  createMenu();
});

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
  const repo = parseRepoFromUrl(info.linkUrl);
  if (!repo) {
    notify("GitHub Fork & Issue", "リポジトリのリンクではありません。");
    return;
  }
  try {
    const result = await handleClone(repo);
    notify("Clone しました", `${repo.fullName}\n${result.path}`);
  } catch (error) {
    notify("Fork & Clone に失敗しました", describeError(error));
  }
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type === "openSetup") {
    openPopup(message.repo || null, "root");
    sendResponse({ ok: true });
    return false;
  }
  if (message?.type !== "forkClone") return false;

  handleMessage(message, sender)
    .then((result) => sendResponse({ ok: true, ...result }))
    .catch((error) => sendResponse({ ok: false, error: describeError(error) }));
  return true;
});

async function handleMessage(message, sender) {
  const repo =
    parseRepoFromUrl(message.repo?.fullName ? `https://github.com/${message.repo.fullName}` : "") ||
    parseRepoInput(message.repoInput) ||
    parseRepoFromUrl(sender.tab?.url);

  if (!repo) throw new Error("GitHub のリポジトリページで実行してください。");
  return handleClone(repo, sender);
}

/**
 * One action: fork, enable Issues, then clone the fork into the saved folder.
 * @param {{ fullName: string }} repo
 * @param {chrome.runtime.MessageSender} [sender]
 */
async function handleClone(repo, sender = {}) {
  const { token, cloneRoot } = await chrome.storage.local.get(["token", "cloneRoot"]);
  const root = String(cloneRoot || "").trim();

  if (!String(token || "").trim()) {
    await openPopup(repo, "token");
    throw new Error("トークンが未設定です。開いた設定画面でトークンを保存してください。");
  }
  if (!root) {
    await openPopup(repo, "root");
    throw new Error("保存先フォルダが未設定です。開いた設定画面で保存してください。");
  }

  const prepared = await run(repo, token, sender);
  progress(sender, "clone しています…");
  const path = await cloneRepo({
    url: `${prepared.fork.html_url}.git`,
    root,
  });

  return {
    path,
    url: prepared.url,
    fork: prepared.fork,
    enabledIssues: prepared.enabledIssues,
  };
}

async function run(repo, token, sender) {
  const key = repo.fullName.toLowerCase();
  if (inFlight.has(key)) throw new Error("このリポジトリの処理は実行中です。");
  inFlight.add(key);

  try {
    const result = await forkAndEnableIssues({
      client: createClient({ token }),
      repo,
      onProgress: (text) => progress(sender, text),
    });
    return {
      url: result.url,
      enabledIssues: result.enabledIssues,
      fork: { full_name: result.fork.full_name, html_url: result.fork.html_url },
    };
  } finally {
    inFlight.delete(key);
  }
}

function progress(sender, text) {
  if (!sender.tab?.id) return;
  chrome.tabs
    .sendMessage(sender.tab.id, { type: "forkCloneProgress", message: text })
    .catch(() => {});
}

async function openPopup(repo, setup) {
  const base = chrome.runtime.getURL("popup/popup.html");
  const params = new URLSearchParams({ tab: "1" });
  if (repo) params.set("repo", repo.fullName);
  if (setup) params.set("setup", setup);
  await chrome.tabs.create({ url: `${base}?${params}` });
}

function notify(title, message) {
  chrome.notifications.create({
    type: "basic",
    iconUrl: chrome.runtime.getURL("icons/icon-128.png"),
    title,
    message: String(message).slice(0, 300),
  });
}
