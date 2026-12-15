#!/usr/bin/env bash
# 공개 저장소에 올리면 안 되는 것(실제 학교 정보, 개인 연락처, 비밀값, 서명 열쇠)이 있는지 찾아요.
set -uo pipefail
cd "$(dirname "$0")/.."
fail=0
hit() { echo "::error::$1"; fail=1; }
FILES=$(git -c core.quotepath=off ls-files 2>/dev/null || find . -type f -not -path './node_modules/*' -not -path './.git/*')
while IFS= read -r f; do
  case "$f" in package-lock.json|renderer/vendor/*|*.png|*.ico) continue;; esac
  grep -nIE -- '-----BEGIN [A-Z ]*PRIVATE KEY-----' "$f" && hit "$f: 비밀 열쇠가 들어 있어요"
  grep -nIiE "(api[_-]?key|secret|token|passw(or)?d)[\"']?\s*[:=]\s*[\"'][A-Za-z0-9_\-]{12,}" "$f" && hit "$f: 비밀값처럼 보여요"
  grep -nIE '[A-Za-z0-9._%+-]+@(gmail\.com|naver\.com|daum\.net|hanmail\.net|[a-z0-9-]+\.go\.kr)' "$f" | grep -vE '(kim|lee|new|owner)@' && hit "$f: 실제 전자우편 주소처럼 보여요"
  [ -n "${BLOCK_WORDS:-}" ] && grep -nIE "$BLOCK_WORDS" "$f" && hit "$f: 막은 낱말(학교명 등)이 있어요"
done <<< "$FILES"
case "$FILES" in *.pem*|*.key*|*열쇠.txt*|*data.json*) hit "열쇠나 기록 파일이 들어 있어요";; esac
[ $fail = 0 ] && echo "공개 점검 통과" ; exit $fail
