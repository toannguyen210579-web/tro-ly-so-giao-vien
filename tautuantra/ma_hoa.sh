#!/usr/bin/env bash
# Đóng gói mã nguồn Unity Tàu tuần tra thành tautuantra/nguon.enc (khóa đọc từ biến môi trường K = THANHCO_KEY).
# Cách dùng: K=... bash tautuantra/ma_hoa.sh /duong/dan/toi/unity
set -euo pipefail
[ -n "${K:-}" ] || { echo "thieu bien K"; exit 1; }
tar -C "$1" -cz Assets Packages ProjectSettings | openssl enc -aes-256-cbc -pbkdf2 -iter 200000 -salt -pass env:K -out "$(dirname "$0")/nguon.enc"
ls -la "$(dirname "$0")/nguon.enc"
