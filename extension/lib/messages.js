// Validation for messages that arrive at the service worker. Keeping this in a
// Chrome-free module makes the sender/schema rules unit-testable.
import { parseRepoFromUrl, parseRepoInput } from "./repo.js";

const FULL_NAME = /^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)$/;
const JOB_ID = /^job-[0-9a-f-]{8,}$/i;

export class MessageError extends Error {
  constructor(message) {
    super(message);
    this.name = "MessageError";
  }
}

function isExtensionPage(sender, runtimeId) {
  const url = String(sender?.url || sender?.origin || "");
  return url.startsWith(`chrome-extension://${runtimeId}/`);
}

function isGitHubPage(sender) {
  const url = String(sender?.url || sender?.tab?.url || "");
  return url.startsWith("https://github.com/");
}

function repoFromMessage(message) {
  const raw = message?.repo;
  const fullName = typeof raw === "string" ? raw : raw?.fullName;
  if (typeof fullName !== "string") throw new MessageError("リポジトリが指定されていません。");
  const match = fullName.match(FULL_NAME);
  if (!match) throw new MessageError("リポジトリは owner/repo の形式で指定してください。");
  const repo = parseRepoInput(fullName);
  if (!repo || repo.owner !== match[1] || repo.name !== match[2]) {
    throw new MessageError("リポジトリ名が不正です。");
  }
  return repo;
}

/**
 * Validate a forkClone message and return the normalized repository.
 * Content-script requests must match the repository in their own tab; extension
 * pages (popup) may start a job for an explicitly entered repository.
 *
 * @param {any} message
 * @param {chrome.runtime.MessageSender} sender
 * @param {string} runtimeId
 */
export function validateForkMessage(message, sender, runtimeId) {
  if (!sender || sender.id !== runtimeId) throw new MessageError("送信元が不正です。");
  if (message?.type !== "forkClone") throw new MessageError("未対応のメッセージです。");
  const repo = repoFromMessage(message);

  // The popup is opened as a tab in tests and may carry sender.tab; extension
  // pages are allowed to target an explicitly entered repository.
  if (isExtensionPage(sender, runtimeId)) return repo;
  if (sender.tab) {
    const tabRepo = parseRepoFromUrl(sender.tab.url || sender.url);
    if (!tabRepo) throw new MessageError("GitHub のリポジトリページで実行してください。");
    if (tabRepo.fullName.toLowerCase() !== repo.fullName.toLowerCase()) {
      throw new MessageError("表示中のリポジトリと一致しません。ページを再読み込みしてください。");
    }
  } else {
    throw new MessageError("送信元が不正です。");
  }
  return repo;
}

/** Validate a jobStatus request. Content scripts may only read their own job. */
export function validateJobStatusMessage(message, sender, runtimeId) {
  if (!sender || sender.id !== runtimeId) throw new MessageError("送信元が不正です。");
  if (message?.type !== "jobStatus") throw new MessageError("未対応のメッセージです。");
  const jobId = String(message.jobId || "");
  if (!JOB_ID.test(jobId)) throw new MessageError("ジョブ ID が不正です。");
  if (!isExtensionPage(sender, runtimeId) && !isGitHubPage(sender)) {
    throw new MessageError("送信元が不正です。");
  }
  return jobId;
}

export { FULL_NAME, JOB_ID };
