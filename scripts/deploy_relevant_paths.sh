#!/usr/bin/env bash
# 標準入力のファイル名（1 行 1 件）に、デプロイを起動する変更が 1 つでもあれば
# exit 0、全部が deploy.yml の paths-ignore に当たるなら exit 1。
#
# deploy.yml の `on.push.paths-ignore` と同じ一覧。そちらを変えたらここも変える
# （__tests__/deployStaleCheck.test.ts が両者の一致を見ている）。
set -u
relevant=1
while IFS= read -r f || [ -n "$f" ]; do
  [ -z "$f" ] && continue
  case "$f" in
    docs/* | __tests__/* | .github/* | CLAUDE.md | README.md) ;;
    *) relevant=0 ;;
  esac
done
exit "$relevant"
