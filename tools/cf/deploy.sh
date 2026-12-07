#!/usr/bin/env bash
# Cloudflare 배포: 게임 파일을 Workers KV에 올리고, tools/cf/worker.js가 그걸 서빙한다.
# 필요: CF_ACCOUNT, CF_KV(네임스페이스 id), Cloudflare API 인증(Authorization 헤더 또는 프록시 주입)
# 사용: CF_ACCOUNT=... CF_KV=... tools/cf/deploy.sh
set -euo pipefail
cd "$(dirname "$0")/../.."
API="https://api.cloudflare.com/client/v4/accounts/$CF_ACCOUNT"
AUTH=(); [ -n "${CF_TOKEN:-}" ] && AUTH=(-H "Authorization: Bearer $CF_TOKEN")
node tools/preload.mjs                       # index.html 미리 받기 목록 갱신
built=$(mktemp --suffix .js); node tools/cf/build-worker.mjs "$built"   # 작은 파일은 워커 안에
files=$( find assets/fonts assets/audio -type f ! -name galmuri.css ! -name sfx.json )   # 큰 파일만 KV로
for f in $files; do
  k=$(python3 -c "import urllib.parse,sys;print(urllib.parse.quote(sys.argv[1],safe=''))" "$f")
  curl -sf "${AUTH[@]}" -X PUT "$API/storage/kv/namespaces/$CF_KV/values/$k" -H 'Content-Type: application/octet-stream' --data-binary @"$f" >/dev/null || echo "실패: $f"
done
meta=$(mktemp); printf '{"main_module":"worker.js","compatibility_date":"2026-11-01","bindings":[{"type":"kv_namespace","name":"FILES","namespace_id":"%s"}]}' "$CF_KV" > "$meta"
curl -sf "${AUTH[@]}" -X PUT "$API/workers/scripts/necro-lord" -F "metadata=@$meta;type=application/json" -F "worker.js=@$built;filename=worker.js;type=application/javascript+module" >/dev/null
curl -sf "${AUTH[@]}" -X POST "$API/workers/scripts/necro-lord/subdomain" -H 'Content-Type: application/json' -d '{"enabled":true,"previews_enabled":false}' >/dev/null
echo "배포 완료"
