#!/usr/bin/env bash
# 在 obsv01 部署：從 GitHub 拉取、跑測試，再用 clasp 上傳。
#   tools/deploy.sh            拉取 + 測試 + 列出 clasp 將上傳的檔案（不上傳）
#   tools/deploy.sh --push     拉取 + 測試 + clasp push（「測試部署」網址立即生效）
#   tools/deploy.sh --deploy   --push 後把網頁應用程式部署更新到新版本（網址不變）
# 網頁應用程式服務的是固定版本，只 --push 時正式網址看到的仍是舊版。
# 部署 ID 放在 .deployment-id（不進版控）；查詢：clasp.sh list-deployments
# clasp 透過 netmon 的包裝腳本在一次性容器內執行，登入憑證在 ~/.clasp-home。
set -euo pipefail
cd "$(dirname "$0")/.."
CLASP="${CLASP_SH:-/opt/stacks/netmon/tools/clasp.sh}"
MODE="${1:-}"
[ -f .clasp.json ] || { echo "missing .clasp.json - copy .clasp.json.example and set scriptId"; exit 1; }
if [ "$MODE" = "--deploy" ] && [ ! -s .deployment-id ]; then
  echo "missing .deployment-id - put the web app deployment ID in it"; exit 1
fi

echo "== 1/3 git pull"
git pull --ff-only

echo "== 2/3 tests (node:22-alpine)"
docker run --rm --user "$(id -u):$(id -g)" -v "$PWD":/w -w /w node:22-alpine node test/run-tests.js

echo "== 3/3 clasp"
export CLASP_WORKDIR="$PWD"
"$CLASP" show-file-status
case "$MODE" in
  --push|--deploy)
    "$CLASP" push
    echo "pushed $(git log -1 --format='%h %s')"
    ;;
  "") echo "dry run only - run with --push or --deploy to upload" ;;
  *) echo "unknown option $MODE"; exit 1 ;;
esac
if [ "$MODE" = "--deploy" ]; then
  VERSION_TEXT="$(sed -n "s/^const APP_VERSION = '\(.*\)';/\1/p" Code.gs) $(git log -1 --format=%h)"
  "$CLASP" update-deployment "$(tr -d '[:space:]' < .deployment-id)" -d "$VERSION_TEXT"
  echo "web app deployment now runs $VERSION_TEXT"
fi
