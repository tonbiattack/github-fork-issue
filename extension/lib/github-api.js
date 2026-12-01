// Minimal GitHub REST client plus the fork-and-issue workflow. No Chrome APIs
// are used here, so the workflow can be tested with Node's test runner.

export const API_BASE = "https://api.github.com";

export class GitHubError extends Error {
  /**
   * @param {number} status
   * @param {string} message
   * @param {unknown} [details]
   */
  constructor(status, message, details) {
    super(message);
    this.name = "GitHubError";
    this.status = status;
    this.details = details;
  }
}

/**
 * @param {{ token: string, fetchImpl?: typeof fetch, apiBase?: string }} options
 */
export function createClient({ token, fetchImpl = globalThis.fetch, apiBase = API_BASE }) {
  if (!token) throw new Error("GitHub トークンが設定されていません。");
  if (typeof fetchImpl !== "function") throw new Error("fetch is not available");

  let viewer;

  async function request(path, { method = "GET", body } = {}) {
    const res = await fetchImpl(apiBase + path, {
      method,
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${token}`,
        "X-GitHub-Api-Version": "2022-11-28",
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });

    const text = await res.text();
    let data = null;
    if (text) {
      try {
        data = JSON.parse(text);
      } catch {
        data = text;
      }
    }
    if (!res.ok) {
      const message =
        (data && typeof data === "object" && data.message) || `GitHub API エラー (${res.status})`;
      throw new GitHubError(res.status, message, data);
    }
    return data;
  }

  return {
    request,

    /** @returns {Promise<{ login: string, name?: string, avatar_url?: string }>} */
    async getViewer() {
      if (!viewer) viewer = await request("/user");
      return viewer;
    },

    /** @param {string} fullName */
    async getRepo(fullName) {
      return request(`/repos/${encodeFullName(fullName)}`);
    },

    /** @param {string} fullName */
    async forkRepo(fullName) {
      return request(`/repos/${encodeFullName(fullName)}/forks`, {
        method: "POST",
        // Copy every branch, not just the default one.
        body: { default_branch_only: false },
      });
    },

    /**
     * @param {string} fullName
     * @param {Record<string, unknown>} patch
     */
    async updateRepo(fullName, patch) {
      return request(`/repos/${encodeFullName(fullName)}`, { method: "PATCH", body: patch });
    },

    /**
     * @param {string} fullName
     * @param {{ title: string, body?: string }} issue
     */
    async createIssue(fullName, issue) {
      return request(`/repos/${encodeFullName(fullName)}/issues`, {
        method: "POST",
        body: { title: issue.title, body: issue.body || "" },
      });
    },
  };
}

function encodeFullName(fullName) {
  return String(fullName)
    .split("/")
    .map((part) => encodeURIComponent(part))
    .join("/");
}

function sameLogin(a, b) {
  return String(a || "").toLowerCase() === String(b || "").toLowerCase();
}

async function waitForRepo(client, fullName, { sleep, pollIntervalMs, maxPolls }) {
  let lastError;
  for (let i = 0; i < maxPolls; i += 1) {
    try {
      return await client.getRepo(fullName);
    } catch (error) {
      lastError = error;
      if (!(error instanceof GitHubError) || error.status !== 404) throw error;
      if (i < maxPolls - 1) await sleep(pollIntervalMs);
    }
  }
  throw new Error(
    `フォーク ${fullName} の作成を確認できませんでした。時間をおいて再実行してください。` +
      (lastError ? ` (${lastError.message})` : ""),
  );
}

/**
 * Fork `repo` into the authenticated account (or reuse an existing fork) and
 * make sure Issues are enabled on the fork. When `issue` has a title, an Issue
 * is created as well; otherwise the caller gets a URL to the fork's Issues page.
 *
 * @param {{
 *   client: ReturnType<typeof createClient>,
 *   repo: { owner: string, name: string },
 *   issue?: { title: string, body?: string } | null,
 *   onProgress?: (message: string) => void,
 *   sleep?: (ms: number) => Promise<void>,
 *   pollIntervalMs?: number,
 *   maxPolls?: number,
 * }} options
 */
export async function forkAndPrepare({
  client,
  repo,
  issue = null,
  onProgress = () => {},
  sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  pollIntervalMs = 1500,
  maxPolls = 20,
}) {
  if (!repo || !repo.owner || !repo.name) throw new Error("リポジトリが指定されていません。");
  const wantedTitle = String(issue?.title || "").trim();

  const viewer = await client.getViewer();
  onProgress("リポジトリを確認しています…");
  const source = await client.getRepo(`${repo.owner}/${repo.name}`);
  if (!source.fork && sameLogin(source.owner?.login, viewer.login)) {
    throw new Error(
      "このリポジトリはあなた自身のものです。フォーク元のリポジトリで実行してください。",
    );
  }

  /** @type {any} */
  let fork;
  let upstream = source.parent || source.source || source;

  if (source.fork && sameLogin(source.owner?.login, viewer.login)) {
    fork = source;
  } else {
    const forkFullName = `${viewer.login}/${source.name}`;
    onProgress("既存のフォークを確認しています…");
    try {
      fork = await client.getRepo(forkFullName);
    } catch (error) {
      if (!(error instanceof GitHubError) || error.status !== 404) throw error;
    }

    if (fork) {
      const expectedParent = (source.parent || source.source || source).full_name;
      const actualParent = (fork.parent || fork.source || {}).full_name;
      if (!fork.fork || (actualParent && !sameRepo(actualParent, expectedParent))) {
        throw new Error(
          `${forkFullName} は ${source.full_name} のフォークではありません。` +
            "同名のリポジトリがあるため、名前を変更するか削除してから再実行してください。",
        );
      }
    } else {
      onProgress("フォークしています…");
      try {
        await client.forkRepo(source.full_name);
      } catch (error) {
        if (error instanceof GitHubError && error.status === 422) {
          throw new Error(
            `${forkFullName} を作成できませんでした。同名のリポジトリが既にある可能性があります。`,
          );
        }
        throw error;
      }
      onProgress("フォークの準備を待っています…");
      fork = await waitForRepo(client, forkFullName, { sleep, pollIntervalMs, maxPolls });
    }

    upstream = fork.parent || fork.source || source.parent || source.source || source;
  }

  let enabledIssues = false;
  if (!fork.has_issues) {
    onProgress("フォークの Issues を有効化しています…");
    fork = await client.updateRepo(fork.full_name, { has_issues: true });
    enabledIssues = true;
  }

  if (!wantedTitle) {
    onProgress("Issues を開きます。");
    return {
      viewer,
      upstream,
      fork,
      issue: null,
      kind: "issues",
      url: `${fork.html_url || `https://github.com/${fork.full_name}`}/issues`,
      enabledIssues,
    };
  }

  onProgress("Issue を作成しています…");
  const issueTitle = wantedTitle.slice(0, 256);
  let created;
  try {
    created = await client.createIssue(fork.full_name, { title: issueTitle, body: issue.body || "" });
  } catch (error) {
    if (error instanceof GitHubError && error.status === 410) {
      // Issues were disabled between the check and the request.
      await client.updateRepo(fork.full_name, { has_issues: true });
      created = await client.createIssue(fork.full_name, {
        title: issueTitle,
        body: issue.body || "",
      });
    } else {
      throw error;
    }
  }

  onProgress("完了しました。");
  return {
    viewer,
    upstream,
    fork,
    issue: created,
    kind: "issue",
    url: created.html_url,
    enabledIssues,
  };
}

function sameRepo(a, b) {
  return String(a || "").toLowerCase() === String(b || "").toLowerCase();
}

/** Turn an API/network error into a short Japanese message for the UI. */
export function describeError(error) {
  if (error instanceof GitHubError) {
    if (error.status === 401) return "トークンが無効です。設定を確認してください。";
    if (error.status === 403) {
      return `権限不足かレート制限です。トークンのスコープを確認してください（${error.message}）。`;
    }
    if (error.status === 404) {
      return "リポジトリが見つかりません。Private リポジトリには repo スコープが必要です。";
    }
    if (error.status === 410) return "このリポジトリでは Issues が無効になっています。";
    return `${error.message} (${error.status})`;
  }
  return error?.message || String(error);
}
