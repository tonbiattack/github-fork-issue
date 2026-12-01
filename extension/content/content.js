// Adds one floating button on GitHub repository pages. A single click forks the
// repository, enables Issues on the fork, and clones it into the saved folder.
// The service worker performs the API and native-host calls so the page never
// sees the token.
(() => {
  const BUTTON_ID = "github-fork-issue-fab";
  const TOAST_ID = "github-fork-issue-toast";
  const RESERVED = new Set([
    "about",
    "apps",
    "codespaces",
    "collections",
    "contact",
    "dashboard",
    "enterprise",
    "explore",
    "features",
    "gist",
    "issues",
    "join",
    "login",
    "marketplace",
    "new",
    "notifications",
    "orgs",
    "organizations",
    "pricing",
    "pulls",
    "search",
    "security",
    "settings",
    "sponsors",
    "topics",
    "trending",
    "users",
  ]);

  let busy = false;

  function currentRepo() {
    const parts = location.pathname.split("/").filter(Boolean);
    if (parts.length < 2) return null;
    const owner = decodeURIComponent(parts[0]);
    const name = decodeURIComponent(parts[1]).replace(/\.git$/i, "");
    if (RESERVED.has(owner.toLowerCase())) return null;
    if (RESERVED.has(name.toLowerCase())) return null;
    return { owner, name, fullName: `${owner}/${name}` };
  }

  function ensureButton() {
    const repo = currentRepo();
    const existing = document.getElementById(BUTTON_ID);
    if (!repo) {
      existing?.remove();
      return;
    }
    if (existing) {
      existing.dataset.repo = repo.fullName;
      return;
    }
    const button = document.createElement("button");
    button.id = BUTTON_ID;
    button.type = "button";
    button.textContent = "Fork & Clone";
    button.title = `${repo.fullName} をフォークし、Issues を有効化して保存先へ clone`;
    button.dataset.repo = repo.fullName;
    button.addEventListener("click", () => run(repo, button));
    document.body.appendChild(button);
  }

  async function run(repo, button) {
    if (busy) return;
    busy = true;
    button.disabled = true;
    button.textContent = "処理中…";
    try {
      const response = await chrome.runtime.sendMessage({
        type: "forkClone",
        repo: { fullName: repo.fullName },
      });
      if (response?.ok) {
        toast(`clone しました: ${response.path}`);
        button.textContent = "完了";
      } else {
        toast(response?.error || "失敗しました", true);
        button.textContent = "Fork & Clone";
      }
    } catch (error) {
      toast(error?.message || String(error), true);
      button.textContent = "Fork & Clone";
    } finally {
      busy = false;
      button.disabled = false;
      setTimeout(() => {
        const current = document.getElementById(BUTTON_ID);
        if (current) current.textContent = "Fork & Clone";
      }, 3000);
    }
  }

  function toast(text, isError = false) {
    document.getElementById(TOAST_ID)?.remove();
    const el = document.createElement("div");
    el.id = TOAST_ID;
    el.textContent = text;
    if (isError) el.classList.add("error");
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 8000);
  }

  chrome.runtime.onMessage.addListener((message) => {
    if (message?.type !== "forkCloneProgress") return;
    const button = document.getElementById(BUTTON_ID);
    if (button) button.textContent = String(message.message || "").slice(0, 28);
  });

  document.addEventListener("turbo:load", ensureButton);
  window.addEventListener("popstate", ensureButton);
  setInterval(ensureButton, 2000);
  ensureButton();
})();
