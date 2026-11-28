#!/usr/bin/env bash
# Đẩy các tệp kết quả lên nhánh tau-tuan-tra-ket-qua (tạo nhánh mới nếu chưa có).
# Cách dùng: day_ket_qua.sh <thư mục con> <tệp 1> [tệp 2 ...]
set -euo pipefail
con="$1"; shift
url="https://x-access-token:${GH_TOKEN}@github.com/${GITHUB_REPOSITORY}.git"
rm -rf /tmp/kq
if git ls-remote --exit-code --heads "$url" tau-tuan-tra-ket-qua >/dev/null 2>&1; then
  git clone -q --depth 1 --branch tau-tuan-tra-ket-qua "$url" /tmp/kq
else
  mkdir -p /tmp/kq && git -C /tmp/kq init -q -b tau-tuan-tra-ket-qua && git -C /tmp/kq remote add origin "$url"
fi
mkdir -p "/tmp/kq/$con"
for f in "$@"; do cp "$f" "/tmp/kq/$con/"; done
cd /tmp/kq
git config user.name "may-dung-tau-tuan-tra"
git config user.email "may-dung-tau-tuan-tra@users.noreply.github.com"
git add -A
git commit -q -m "ket qua $con $(date -u +%Y%m%dT%H%M%S)" || { echo "khong co gi moi"; exit 0; }
for i in 1 2 3; do
  git push -q origin HEAD:tau-tuan-tra-ket-qua && exit 0
  git fetch -q --depth 1 origin tau-tuan-tra-ket-qua && git rebase -q origin/tau-tuan-tra-ket-qua || true
done
exit 1
