import {
  createClient,
  describeError,
  forkAndCreateIssue,
} from "./lib/github-api.js";
import { parseRepoFromUrl, parseRepoInput } from "./lib/repo.js";
import { defaultIssueBody, defaultIssueTitle } from "./lib/defaults.js";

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
      title: "Fork して Issue を作成",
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
    const token = await getToken();
    if (!token) {
      await openPopup(repo);
      return;
    }
    const result = await run(repo, token);
    chrome.tabs.create({ url: result.issue.html_url });
    notify("Issue を作成しました", `${result.issue.html_url}`);
  } catch (error) {
    notify("Fork & Issue に失敗しました", describeError(error));
  }
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type === "openSetup") {
    openPopup(message.repo || null);
    sendResponse({ ok: true });
    return false;
  }
  if (message?.type !== "forkIssue") return false;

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

  const token = await getToken();
  if (!token) {
    await openPopup(repo);
    throw new Error("トークンが未設定です。開いた設定画面でトークンを保存してください。");
  }

  return run(repo, token, message, sender);
}

async function run(repo, token, message = {}, sender = {}) {
  const key = repo.fullName.toLowerCase();
  if (inFlight.has(key)) throw new Error("このリポジトリの処理は実行中です。");
  inFlight.add(key);

  const progress = (text) => {
    if (sender.tab?.id) {
      chrome.tabs
        .sendMessage(sender.tab.id, { type: "forkIssueProgress", message: text })
        .catch(() => {});
    }
  };

  try {
    const client = createClient({ token });
    const result = await forkAndCreateIssue({
      client,
      repo,
      title: message.title || defaultIssueTitle(repo),
      body: message.body ?? defaultIssueBody(repo),
      onProgress: progress,
    });
    return {
      fork: { full_name: result.fork.full_name, html_url: result.fork.html_url },
      issue: { number: result.issue.number, html_url: result.issue.html_url },
    };
  } finally {
    inFlight.delete(key);
  }
}

async function getToken() {
  const { token } = await chrome.storage.local.get("token");
  return String(token || "").trim();
}

async function openPopup(repo) {
  const base = chrome.runtime.getURL("popup/popup.html");
  const url = repo ? `${base}?repo=${encodeURIComponent(repo.fullName)}` : base;
  await chrome.tabs.create({ url });
}

function notify(title, message) {
  chrome.notifications.create({
    type: "basic",
    iconUrl: chrome.runtime.getURL("icons/icon-128.png"),
    title,
    message: String(message).slice(0, 300),
  });
}
