#!/usr/bin/env bash
# deploy.yml が、いま走っているコミット（GITHUB_SHA）で本番を上書きしてよいかを決める。
#
# 出力: `stale=true|false` を標準出力と $GITHUB_OUTPUT に書く。常に exit 0。
#
# ## なぜ要るか
# 2026-12-02 に #1951 と #1952 を続けてマージしたところ、古い #1951 のデプロイが
# 後から終わり、#1952 を含まない版で本番が上書きされた。concurrency で順番に
# 走らせても、待たされた古い実行が「もう最新ではない」ことには気付けない。
# ここで master の先端と見比べて、古ければ出さない。
#
# ## stale=true にする条件（すべて満たすとき）
#   1. push で起動した（手動 workflow_dispatch は常に出す。切り戻しに使うため）
#   2. master の先端が GITHUB_SHA と違う
#   3. GITHUB_SHA が先端の祖先である（履歴が書き換わっていない）
#   4. GITHUB_SHA..先端 に、paths-ignore に当たらない変更がある
#      → 新しい側が自分のデプロイを起動するので、古い側は譲ってよい。
#      先端が docs だけの変更だと、その push はデプロイを起動しない。
#      そこで古い側まで飛ばすと、コードの変更が本番に出なくなる。
#
# GitHub API が失敗したときは stale=false（これまでどおり出す）にする。
# 検査の不調でデプロイが止まるほうが、古い版が一瞬出るより困る。
#
# 必要な環境変数: GH_TOKEN, GITHUB_REPOSITORY, GITHUB_SHA, GITHUB_EVENT_NAME
set -u

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
out="${GITHUB_OUTPUT:-/dev/null}"

emit() {
  echo "stale=$1" | tee -a "$out"
  [ -n "${GITHUB_STEP_SUMMARY:-}" ] && echo "- 鮮度の検査: stale=$1 ($2)" >> "$GITHUB_STEP_SUMMARY"
  echo "$2"
  exit 0
}

if [ "${GITHUB_EVENT_NAME:-}" != "push" ]; then
  emit false "push 以外（${GITHUB_EVENT_NAME:-?}）なので検査しない"
fi

tip="$(gh api "repos/${GITHUB_REPOSITORY}/commits/master" --jq .sha 2>/dev/null)" || tip=""
if ! echo "$tip" | grep -Eq '^[0-9a-f]{40}$'; then
  emit false "master の先端を取れなかったので検査を飛ばす"
fi
if [ "$tip" = "$GITHUB_SHA" ]; then
  emit false "master の先端と一致 (${GITHUB_SHA:0:7})"
fi

cmp="$(gh api "repos/${GITHUB_REPOSITORY}/compare/${GITHUB_SHA}...${tip}" \
  --jq '[.status, (.files | length)] | @tsv' 2>/dev/null)" || cmp=""
status="$(echo "$cmp" | cut -f1)"
nfiles="$(echo "$cmp" | cut -f2)"
if [ "$status" != "ahead" ]; then
  emit false "先端 ${tip:0:7} は ${GITHUB_SHA:0:7} の子孫ではない（status=${status:-不明}）ので検査を飛ばす"
fi
# compare API は変更ファイルを 300 件までしか返さない。超えたら見切れないので
# 「デプロイを起動する変更あり」とみなす。
if [ "${nfiles:-0}" -ge 300 ]; then
  emit true "先端 ${tip:0:7} は ${GITHUB_SHA:0:7} より新しい（変更 300 件以上）"
fi

files="$(gh api "repos/${GITHUB_REPOSITORY}/compare/${GITHUB_SHA}...${tip}" \
  --jq '.files[] | .filename, (.previous_filename // empty)' 2>/dev/null)" || files=""
if [ -z "$files" ]; then
  emit false "差分のファイル一覧を取れなかったので検査を飛ばす"
fi
if echo "$files" | bash "$here/deploy_relevant_paths.sh"; then
  emit true "先端 ${tip:0:7} は ${GITHUB_SHA:0:7} より新しく、そちらがデプロイを起動する"
fi
emit false "先端 ${tip:0:7} までの差分は paths-ignore の変更だけ（そちらはデプロイされない）ので、この版を出す"
