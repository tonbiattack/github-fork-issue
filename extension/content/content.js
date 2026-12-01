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
  let scheduled = false;
  let lastHref = "";

  function currentRepo() {
    const parts = location.pathname.split("/").filter(Boolean);
    if (parts.length < 2) return null;
    const owner = decodeURIComponent(parts[0]);
    const name = decodeURIComponent(parts[1]).replace(/\.git$/i, "");
    if (RESERVED.has(owner.toLowerCase())) return null;
    if (RESERVED.has(name.toLowerCase())) return null;
    if (!/^[A-Za-z0-9_.-]+$/.test(owner) || !/^[A-Za-z0-9_.-]+$/.test(name)) return null;
    return { owner, name, fullName: `${owner}/${name}` };
  }

  function buttonTitle(repo) {
    return `${repo.fullName} をフォークし、Issues を有効化して保存先へ clone`;
  }

  function ensureButton() {
    scheduled = false;
    lastHref = location.href;
    const repo = currentRepo();
    const existing = document.getElementById(BUTTON_ID);
    if (!repo) {
      existing?.remove();
      return;
    }
    if (existing) {
      // Turbo replaces the page body but can keep our button: keep its label and
      // target in sync with the URL that is visible now.
      existing.dataset.repo = repo.fullName;
      existing.title = buttonTitle(repo);
      if (!busy && existing.textContent !== "Fork & Clone") {
        existing.textContent = "Fork & Clone";
      }
      return;
    }
    const button = document.createElement("button");
    button.id = BUTTON_ID;
    button.type = "button";
    button.textContent = "Fork & Clone";
    button.title = buttonTitle(repo);
    button.dataset.repo = repo.fullName;
    button.addEventListener("click", (event) => onButtonClick(event, button));
    document.body.appendChild(button);
  }

  function scheduleRefresh() {
    if (scheduled) return;
    scheduled = true;
    // MutationObserver fires very often on GitHub; coalesce to one check per
    // frame and only do work when the URL or the button actually changed.
    requestAnimationFrame(() => {
      if (location.href !== lastHref || !document.getElementById(BUTTON_ID)) {
        ensureButton();
      } else {
        scheduled = false;
      }
    });
  }

  async function onButtonClick(event, button) {
    // A page script can dispatch a click event on our button. Only a real user
    // gesture (mouse, keyboard, assistive technology) may start a fork/clone.
    if (!event.isTrusted) return;
    if (busy) return;

    // Resolve the repository at click time, not when the listener was created,
    // so SPA navigation cannot make the button act on the previous repo.
    const repo = currentRepo();
    if (!repo) {
      toast("GitHub のリポジトリページで実行してください。", true);
      return;
    }
    if (button.dataset.repo !== repo.fullName) {
      button.dataset.repo = repo.fullName;
      button.title = buttonTitle(repo);
    }

    busy = true;
    button.disabled = true;
    button.setAttribute("aria-busy", "true");
    button.textContent = "処理中…";
    try {
      const response = await chrome.runtime.sendMessage({
        type: "forkClone",
        repo: { fullName: repo.fullName },
      });
      if (!response?.ok || !response.jobId) {
        throw new Error(response?.error || "処理を開始できませんでした。");
      }
      const job = await waitForJob(response.jobId);
      if (job.status === "done") {
        toast(`clone しました: ${job.path}`);
        button.textContent = "完了";
      } else {
        throw new Error(job.error || "失敗しました");
      }
    } catch (error) {
      toast(error?.message || String(error), true);
      button.textContent = "Fork & Clone";
    } finally {
      busy = false;
      button.disabled = false;
      button.removeAttribute("aria-busy");
      setTimeout(() => {
        const current = document.getElementById(BUTTON_ID);
        if (current && !busy) current.textContent = "Fork & Clone";
      }, 3000);
    }
  }

  async function waitForJob(jobId) {
    const deadline = Date.now() + 12 * 60 * 1000;
    for (;;) {
      const response = await chrome.runtime.sendMessage({ type: "jobStatus", jobId });
      if (!response?.ok || !response.job) {
        throw new Error(response?.error || "処理状況を取得できませんでした。");
      }
      const job = response.job;
      if (job.status === "done" || job.status === "error") return job;
      if (Date.now() > deadline) throw new Error("処理がタイムアウトしました。");
      const button = document.getElementById(BUTTON_ID);
      if (button && job.step) button.textContent = String(job.step).slice(0, 28);
      await new Promise((resolve) => setTimeout(resolve, 1200));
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

  document.addEventListener("turbo:load", ensureButton);
  document.addEventListener("turbo:render", ensureButton);
  window.addEventListener("popstate", ensureButton);
  new MutationObserver(scheduleRefresh).observe(document.documentElement, {
    childList: true,
    subtree: true,
  });
  ensureButton();
})();
