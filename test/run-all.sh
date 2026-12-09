#!/bin/sh
# Runs every Penumbra – Wall Murals test from the module folder. Needs Node 22,
# and for the browser tests playwright (PLAYWRIGHT_PATH to override) and
# pixi.js@7 (npm install in this folder). render.test.mjs also checks the patch
# against Penumbra's own shader patches when Penumbra sits next to this folder
# (../penumbra, or PENUMBRA_PATH).
cd "$(dirname "$0")/.." || exit 1
[ -z "$PLAYWRIGHT_PATH" ] && [ -d "$(npm root -g)/playwright" ] && export PLAYWRIGHT_PATH="$(npm root -g)/playwright"
fail=0
run() { echo "== $*"; node "$@" > /tmp/murals-test.log 2>&1 || { cat /tmp/murals-test.log; fail=1; }; tail -1 /tmp/murals-test.log; }
run test/geometry.test.mjs
run test/pattern.test.mjs
run test/render.test.mjs
run test/glass-view.test.mjs
run test/mock.test.mjs
run test/look.mjs
run test/stone-wall.mjs
run test/scenes/preview-mural-test.mjs
run test/glass-lab-eye.mjs
[ $fail = 0 ] && echo "ALL PASSED" || echo "SOME FAILED"
exit $fail
