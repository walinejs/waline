#!/usr/bin/env bash
set -euo pipefail

usage() {
  echo "Usage: bash scripts/release-server-github.sh <version> <commit-sha> [--backfill [--dry-run]]" >&2
  exit 2
}

(( $# >= 2 && $# <= 4 )) || usage
VERSION=$1
GITHUB_SHA=$2
mode=${3:-}
preview=${4:-}
[[ "$VERSION" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ && "$GITHUB_SHA" =~ ^[0-9a-f]{40}$ ]] || usage
[[ -z "$mode" || "$mode" == --backfill ]] || usage
[[ -z "$preview" || ( "$mode" == --backfill && "$preview" == --dry-run ) ]] || usage
GITHUB_REPOSITORY=walinejs/waline

if [[ "$mode" == --backfill ]]; then
  git fetch --quiet --tags https://github.com/walinejs/waline.git refs/heads/main
  git merge-base --is-ancestor "$GITHUB_SHA" FETCH_HEAD
  git show "$GITHUB_SHA:packages/server/package.json" | node -e '
    const pkg = JSON.parse(require("node:fs").readFileSync(0, "utf8"));
    if (pkg.name !== "@waline/vercel" || pkg.version !== process.argv[1]) {
      throw new Error("Server manifest does not match the requested version");
    }
  ' "$VERSION"
  published=$(npm view "@waline/vercel@$VERSION" version --registry https://registry.npmjs.org)
  [[ "$published" == "$VERSION" ]] || { echo "Exact npm version not found" >&2; exit 1; }
fi

tag="@waline/vercel@$VERSION"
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

previous=$(git tag --merged "$GITHUB_SHA" --list '@waline/vercel@*' --sort=-version:refname |
  grep -Fxv "$tag" | sed -n '1p') || true
args=(--repo "$GITHUB_REPOSITORY" --target "$GITHUB_SHA" --title "$tag" --generate-notes)
if [[ -n "$previous" ]]; then
  args+=(--notes-start-tag "$previous")
fi
gh release create "$tag" "${args[@]}"
