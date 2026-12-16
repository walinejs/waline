#!/usr/bin/env bash
set -euo pipefail

root=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
mkdir -p "${1:?usage: check-core-package.sh <pack-directory>}"
destination=$(cd "$1" && pwd)
consumer=$(mktemp -d)
trap 'rm -rf "$consumer"' EXIT

# Pack the same npm artifact downstream consumers will install, not a workspace link.
(
  cd "$consumer"
  pack=$(npm pack "$root/packages/core" --ignore-scripts --pack-destination "$destination" --silent)
  npm install --offline --ignore-scripts --no-audit --no-fund "$destination/$pack"
  node --input-type=module -e '
    import assert from "node:assert/strict";
    import { createWalineCore } from "@waline/core";

    assert.equal(typeof createWalineCore, "function");
  '
  node -e '
    const assert = require("node:assert/strict");
    const { createWalineCore } = require("@waline/core");
    assert.equal(typeof createWalineCore, "function");
  '
  cat > consumer.mts <<'TS'
import { createWalineCore, type WalineCore } from '@waline/core';

const create: (...args: Parameters<typeof createWalineCore>) => WalineCore = createWalineCore;
void create;
TS
  cat > consumer.cts <<'TS'
import waline = require('@waline/core');

const create: (...args: Parameters<typeof waline.createWalineCore>) => waline.WalineCore =
  waline.createWalineCore;
void create;
TS
  "$root/node_modules/.bin/tsc" --noEmit --strict --module NodeNext consumer.mts consumer.cts
)
