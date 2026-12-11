#!/bin/bash
# Thử FastWan 3 cảnh THĐ trên Kaggle T4 x2 (11/12/2026). Ô sổ chỉ một dòng:
#   !curl -sL https://raw.githubusercontent.com/toannguyen210579-web/tro-ly-so-giao-vien/canh-ai-kaggle/kaggle-gpu/thu_fastwan.sh | bash
# Lô khác: LO=<tên> (tệp jobs_<tên>.json trong thư mục này của nhánh), vd. LO=phu2.
LO=${LO:-fastwan_thu}
pip install -q -U diffusers transformers accelerate ftfy imageio imageio-ffmpeg hf_transfer 2>&1 | tail -2
cd /kaggle/working || exit 1
R=https://raw.githubusercontent.com/toannguyen210579-web/tro-ly-so-giao-vien/canh-ai-kaggle/kaggle-gpu
for f in wan_run.py chay_lo.py; do curl -sfLO "$R/$f" || exit 1; done
[ -f "jobs_$LO.json" ] || curl -sfLO "$R/jobs_$LO.json"
export HF_HUB_ENABLE_HF_TRANSFER=1
nvidia-smi -L
KHONG_TAI=1 python chay_lo.py "$LO"
echo "== ma thoat $?"
tail -40 log.txt
ls -la out
