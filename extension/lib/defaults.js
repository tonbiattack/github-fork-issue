// Default Issue content. Users can edit it in the popup before submitting.

/**
 * @param {{ owner: string, name: string }} repo
 */
export function defaultIssueTitle(repo) {
  return `${repo.owner}/${repo.name} のフォーク`;
}

/**
 * @param {{ owner: string, name: string }} repo
 */
export function defaultIssueBody(repo) {
  const url = `https://github.com/${repo.owner}/${repo.name}`;
  return [
    "## フォーク元",
    "",
    `- ${url}`,
    "",
    "## 目的",
    "",
    "<!-- このフォークでやりたいことを書いてください -->",
    "",
    "## メモ",
    "",
  ].join("\n");
}
