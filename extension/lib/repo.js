// Helpers to recognize GitHub repository URLs. Kept free of Chrome APIs so
// the same code runs in the popup, the service worker, content scripts, and
// Node tests.

const RESERVED_OWNERS = new Set([
  "about",
  "account",
  "apps",
  "blog",
  "codespaces",
  "collections",
  "contact",
  "customer-stories",
  "dashboard",
  "discussions",
  "education",
  "enterprise",
  "events",
  "explore",
  "features",
  "github",
  "home",
  "issues",
  "join",
  "login",
  "marketplace",
  "new",
  "nonprofit",
  "notifications",
  "organizations",
  "orgs",
  "pricing",
  "pulls",
  "readme",
  "search",
  "security",
  "settings",
  "site",
  "sponsors",
  "team",
  "topics",
  "trending",
  "users",
]);

/**
 * Extract { owner, name } from a github.com repository URL.
 * Returns null for non-repository pages (settings, search, profiles, ...).
 *
 * @param {string | URL | null | undefined} value
 * @returns {{ owner: string, name: string, fullName: string } | null}
 */
export function parseRepoFromUrl(value) {
  if (!value) return null;
  let url;
  try {
    url = value instanceof URL ? value : new URL(String(value));
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  const host = url.hostname.toLowerCase();
  if (host !== "github.com" && host !== "www.github.com") return null;

  const parts = url.pathname.split("/").filter(Boolean);
  if (parts.length < 2) return null;

  const owner = decodeURIComponent(parts[0]);
  let name = decodeURIComponent(parts[1]);
  name = name.replace(/\.git$/i, "");

  if (!owner || !name || owner === "." || owner === ".." || name === "." || name === "..") {
    return null;
  }
  if (RESERVED_OWNERS.has(owner.toLowerCase())) return null;
  if (RESERVED_OWNERS.has(name.toLowerCase()) && parts.length >= 2) {
    // e.g. /owner/settings is a profile tab, not a repository.
    return null;
  }
  // Repository names cannot contain these characters.
  if (/[\s/\\?#]/.test(name)) return null;

  return { owner, name, fullName: `${owner}/${name}` };
}

/**
 * Normalize user input such as "owner/repo", a github.com URL, or a URL with
 * a trailing slash into { owner, name, fullName }. Returns null when invalid.
 *
 * @param {string} input
 */
export function parseRepoInput(input) {
  const text = String(input || "").trim();
  if (!text) return null;
  if (text.includes("github.com")) return parseRepoFromUrl(text);
  const match = text.match(/^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(?:\.git)?\/?$/);
  if (!match) return null;
  const [, owner, name] = match;
  if (owner === "." || owner === ".." || name === "." || name === "..") return null;
  if (RESERVED_OWNERS.has(owner.toLowerCase())) return null;
  return { owner, name, fullName: `${owner}/${name}` };
}

export { RESERVED_OWNERS };
