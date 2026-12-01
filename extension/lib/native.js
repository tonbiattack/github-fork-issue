// Wrapper around Chrome's Native Messaging API. The native host is optional:
// forking still works when it is not installed, only "Clone locally" fails.

export const NATIVE_HOST = "com.tonbiattack.fork_issue";

/**
 * @param {{ command: string } & Record<string, unknown>} message
 * @returns {Promise<any>}
 */
export function sendNativeMessage(message) {
  return new Promise((resolve, reject) => {
    chrome.runtime.sendNativeMessage(NATIVE_HOST, message, (response) => {
      const error = chrome.runtime.lastError;
      if (error) {
        reject(new Error(translateNativeError(error.message)));
        return;
      }
      resolve(response);
    });
  });
}

/** @param {string} message */
export function translateNativeError(message) {
  const text = String(message || "");
  if (/not found/i.test(text)) {
    return "Clone 用のネイティブホストが未登録です。リポジトリで installer\\setup.ps1 を実行してください。";
  }
  if (/forbidden/i.test(text)) {
    return "拡張 ID がネイティブホストの許可リストと一致しません。installer\\setup.ps1 -ExtensionId <ID> で再登録してください。";
  }
  if (/exited/i.test(text)) {
    return `ネイティブホストが終了しました: ${text}`;
  }
  return text || "ネイティブホストとの通信に失敗しました。";
}

/**
 * Clone the fork into <root>/<repo> using the native host.
 *
 * @param {{
 *   url: string,
 *   root: string,
 *   send?: (message: any) => Promise<any>
 * }} options
 * @returns {Promise<string>} the destination path
 */
export async function cloneRepo({ url, root, send = sendNativeMessage }) {
  const trimmed = String(root || "").trim();
  if (!trimmed) throw new Error("Clone 先の親フォルダを指定してください。");
  if (!/^https:\/\/github\.com\/[^/]+\/[^/]+(\.git)?$/i.test(String(url || ""))) {
    throw new Error("clone するリポジトリ URL が不正です。");
  }
  const response = await send({ command: "clone", url, root: trimmed });
  if (!response || response.ok !== true) {
    throw new Error(response?.error || "git clone に失敗しました。");
  }
  return response.path;
}
