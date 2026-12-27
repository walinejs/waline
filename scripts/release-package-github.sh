#!/usr/bin/env bash
set -euo pipefail

usage() {
  echo "Usage: bash scripts/release-package-github.sh <package> <version> <commit-sha> [--backfill [--dry-run]]" >&2
  exit 2
}

(( $# >= 3 && $# <= 5 )) || usage
package=$1
VERSION=$2
GITHUB_SHA=$3
mode=${4:-}
preview=${5:-}
case "$package" in
  @waline/vercel)
    [[ "$mode" == --backfill ]] || usage
    directory=server
    ;;
  @waline/admin|@waline/client|@waline/api|@waline/core|@waline/server|@waline/worker) directory=${package#@waline/} ;;
  *) usage ;;
esac
[[ "$VERSION" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ && "$GITHUB_SHA" =~ ^[0-9a-f]{40}$ ]] || usage
[[ -z "$mode" || "$mode" == --backfill ]] || usage
[[ -z "$preview" || ( "$mode" == --backfill && "$preview" == --dry-run ) ]] || usage
GITHUB_REPOSITORY=walinejs/waline

if [[ "$mode" == --backfill ]]; then
  git fetch --quiet --tags https://github.com/walinejs/waline.git refs/heads/main
  git merge-base --is-ancestor "$GITHUB_SHA" FETCH_HEAD
  git show "$GITHUB_SHA:packages/$directory/package.json" | node -e '
    const pkg = JSON.parse(require("node:fs").readFileSync(0, "utf8"));
    if (pkg.name !== process.argv[1] || pkg.version !== process.argv[2]) {
      throw new Error("Package manifest does not match the requested version");
    }
  ' "$package" "$VERSION"
  # npm 11 enforces the repository's pnpm-only devEngines from inside the checkout.
  registry_dir=$(mktemp -d)
  trap 'rm -rf -- "$registry_dir"' EXIT
  published=$(cd "$registry_dir" && npm view "$package@$VERSION" version --registry https://registry.npmjs.org)
  [[ "$published" == "$VERSION" ]] || { echo "Exact npm version not found" >&2; exit 1; }
fi

tag="$package@$VERSION"
if git show-ref --verify --quiet "refs/tags/$tag"; then
  tagged_commit=$(git rev-parse "refs/tags/$tag^{commit}")
  if [[ "$tagged_commit" != "$GITHUB_SHA" ]]; then
    echo "::error::Existing tag $tag points to $tagged_commit, not $GITHUB_SHA"
    exit 1
  fi
fi

if [[ "$preview" == --dry-run ]]; then
  printf 'Would create %s from %s (if not already released)\n' "$tag" "$GITHUB_SHA"
  exit 0
fi

if gh release view "$tag" --repo "$GITHUB_REPOSITORY" >/dev/null 2>&1; then
  echo "Release $tag already exists"
  exit 0
fi

previous=$(git tag --merged "$GITHUB_SHA" --list "$package@*" --sort=-version:refname |
  grep -Fxv "$tag" | sed -n '1p') || true
args=(--repo "$GITHUB_REPOSITORY" --target "$GITHUB_SHA" --title "$tag" --generate-notes)
if [[ "$tag" == @waline/server@3.0.0 ]]; then
  # Continue the release history across the rename without changing old tags.
  previous=$(git tag --merged "$GITHUB_SHA" --list '@waline/vercel@*' --sort=-version:refname | sed -n '1p')
  args+=(--notes-file .github/server-3.0.0.md)
fi
if [[ -n "$previous" ]]; then
  args+=(--notes-start-tag "$previous")
fi
if [[ "$package" != @waline/server ]]; then
  args+=(--latest=false)
fi
gh release create "$tag" "${args[@]}"
