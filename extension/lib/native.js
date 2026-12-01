// Wrapper around Chrome's Native Messaging API. The native host is required for
// clone: a missing host must be detected before the fork, otherwise the user
// would end up with a fork but no local checkout.

export const NATIVE_HOST = "com.tonbiattack.fork_issue";
export const MIN_HOST_VERSION = "0.4.0";

export class NativeError extends Error {
  constructor(message, { retryable = false, code = "native" } = {}) {
    super(message);
    this.name = "NativeError";
    this.retryable = retryable;
    this.code = code;
  }
}

/**
 * @param {{ command: string } & Record<string, unknown>} message
 * @param {{ timeoutMs?: number, send?: (message: any, callback: (response: any) => void) => void }} [options]
 * @returns {Promise<any>}
 */
export function sendNativeMessage(
  message,
  { timeoutMs = 5000, send = chrome.runtime.sendNativeMessage } = {},
) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      reject(new NativeError("ネイティブホストから応答がありません。", { code: "timeout" }));
    }, timeoutMs);

    send(NATIVE_HOST, message, (response) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      const error = chrome.runtime.lastError;
      if (error) {
        reject(new NativeError(translateNativeError(error.message)));
        return;
      }
      resolve(response);
    });
  });
}

/** @param {string} message */
export function translateNativeError(message) {
  const text = String(message || "");
  if (/not found|not registered|host .* not found/i.test(text)) {
    return "Clone 用のネイティブホストが未登録です。配布版のインストーラー（または installer\\setup.ps1）を実行してください。";
  }
  if (/forbidden|access to the specified native messaging host is forbidden/i.test(text)) {
    return "拡張 ID がネイティブホストの許可リストと一致しません。installer\\setup.ps1 -ExtensionId <ID> で再登録してください。";
  }
  if (/exited|disconnected|terminated/i.test(text)) {
    return `ネイティブホストとの接続が切れました: ${text}`;
  }
  return text || "ネイティブホストとの通信に失敗しました。";
}

/** Compare dotted numeric versions. Returns <0, 0, >0. */
export function compareVersions(a, b) {
  const pa = String(a || "0").split(".").map((n) => Number.parseInt(n, 10) || 0);
  const pb = String(b || "0").split(".").map((n) => Number.parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i += 1) {
    const diff = (pa[i] || 0) - (pb[i] || 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

/**
 * Check that the native host is installed and new enough before forking.
 * @param {{ send?: (message: any, callback: (response: any) => void) => void }} [options]
 */
export async function pingHost({ send } = {}) {
  let response;
  try {
    response = await sendNativeMessage({ id: "ping", command: "ping" }, { send, timeoutMs: 5000 });
  } catch (error) {
    throw new NativeError(
      `${translateNativeError(error?.message)} Fork は実行していません。`,
      { code: "host_missing" },
    );
  }
  if (!response || response.ok !== true) {
    throw new NativeError(response?.error || "ネイティブホストが応答しませんでした。", {
      code: "host_missing",
    });
  }
  const version = String(response.version || "0");
  if (version !== "dev" && compareVersions(version, MIN_HOST_VERSION) < 0) {
    throw new NativeError(
      `ネイティブホストが古いバージョンです (${version})。${MIN_HOST_VERSION} 以降をインストールしてください。`,
      { code: "host_old" },
    );
  }
  return { version };
}

function validateCloneInput(url, root) {
  const trimmed = String(root || "").trim();
  if (!trimmed) throw new NativeError("Clone 先の親フォルダを指定してください。", { code: "input" });
  if (!/^https:\/\/github\.com\/[^/]+\/[^/]+(\.git)?$/i.test(String(url || ""))) {
    throw new NativeError("clone するリポジトリ URL が不正です。", { code: "input" });
  }
  return trimmed;
}

/**
 * Clone using a long-lived port. A port keeps the service worker alive while
 * git runs and lets the host send heartbeat messages.
 *
 * @param {{
 *   url: string,
 *   root: string,
 *   connect?: () => chrome.runtime.Port,
 *   onProgress?: (message: string) => void,
 *   timeoutMs?: number,
 * }} options
 * @returns {Promise<string>}
 */
export function cloneViaPort({
  url,
  root,
  connect = () => chrome.runtime.connectNative(NATIVE_HOST),
  onProgress = () => {},
  timeoutMs = 11 * 60 * 1000,
}) {
  const trimmed = validateCloneInput(url, root);
  const id = `clone-${globalThis.crypto?.randomUUID?.() || Math.random().toString(16).slice(2)}`;

  return new Promise((resolve, reject) => {
    let port;
    let settled = false;
    let sawProgress = false;
    let timer;
    const finish = (fn, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        port?.disconnect();
      } catch {
        // The host may already be gone.
      }
      fn(value);
    };

    try {
      port = connect();
    } catch (error) {
      reject(new NativeError(translateNativeError(error?.message), { code: "host_missing" }));
      return;
    }

    timer = setTimeout(() => {
      finish(reject, new NativeError("clone がタイムアウトしました。", { code: "timeout" }));
    }, timeoutMs);

    port.onMessage.addListener((message) => {
      if (!message || (message.id && message.id !== id)) return;
      if (message.progress) {
        sawProgress = true;
        onProgress(String(message.progress));
        return;
      }
      if (message.ok === true && message.path) {
        finish(resolve, String(message.path));
        return;
      }
      if (message.ok === false) {
        const text = String(message.error || "git clone に失敗しました。");
        // A fork can exist in the API before its Git data is readable. Retry
        // only that transient case; existing folders and auth failures are not
        // retryable.
        const pending = /not found|does not appear|unable to access|could not read from remote/i.test(text);
        finish(reject, new NativeError(text, {
          retryable: pending,
          code: pending ? "clone_pending" : "clone_failed",
        }));
      }
    });

    port.onDisconnect.addListener(() => {
      if (settled) return;
      const text = chrome.runtime.lastError?.message || "ネイティブホストとの接続が切れました。";
      finish(
        reject,
        new NativeError(translateNativeError(text), {
          retryable: !sawProgress,
          code: "disconnected",
        }),
      );
    });

    try {
      port.postMessage({ id, command: "clone", url, root: trimmed });
    } catch (error) {
      finish(reject, new NativeError(translateNativeError(error?.message), { code: "disconnected" }));
    }
  });
}

/**
 * Clone the fork into <root>/<repo>, retrying once only if the port failed
 * before any progress (for example, the host process could not start).
 *
 * @param {{
 *   url: string,
 *   root: string,
 *   connect?: () => chrome.runtime.Port,
 *   onProgress?: (message: string) => void,
 *   attempts?: number,
 *   sleep?: (ms: number) => Promise<void>,
 * }} options
 * @returns {Promise<string>}
 */
export async function cloneRepo({
  url,
  root,
  connect,
  onProgress,
  attempts = 2,
  sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
}) {
  let lastError;
  for (let attempt = 0; attempt < Math.max(1, attempts); attempt += 1) {
    try {
      return await cloneViaPort({ url, root, connect, onProgress });
    } catch (error) {
      lastError = error;
      if (attempt + 1 >= attempts || !error?.retryable) throw error;
      onProgress?.("接続をやり直しています…");
      await sleep(1500);
    }
  }
  throw lastError;
}
