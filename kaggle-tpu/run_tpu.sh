#!/bin/bash
# Wan 2.2 A14B + LoRA Lightning 4 buoc tren TPU v5e-8 Kaggle, qua MaxDiffusion (Google, Apache 2.0).
# Thu 3 canh trong lo Tran Hung Dao de so voi ban Wan 2.2 5B tren T4. Ghi nhat ky vao /kaggle/working/log_tpu.txt
W=/kaggle/working
LOG=$W/log_tpu.txt
exec > >(tee -a "$LOG") 2>&1
t0=$(date +%s)
moc() { echo "== $1 sau $(( $(date +%s)-t0 ))s ($(date -u +%H:%M:%S) UTC)"; }
moc "bat dau"
python3 --version; nproc; free -g; df -h 2>/dev/null | grep -v -e tmpfs -e overlay2
ls /dev/accel* 2>/dev/null | head -3

# O dia con trong nhieu nhat de chua trong so (~130 GB)
BIG=$(for d in /tmp /kaggle/tmp /kaggle/working /mnt /; do [ -d "$d" ] && df -P -B1G "$d" | awk -v d="$d" 'NR==2{print $4, d}'; done | sort -nr | head -1 | awk '{print $2}')
echo "o dia dung cho trong so: $BIG"; df -h "$BIG"
export HF_HUB_CACHE=$BIG/hf_cache; mkdir -p "$HF_HUB_CACHE"
export HF_HUB_ENABLE_HF_TRANSFER=1

# Python 3.12 rieng (MaxDiffusion can 3.12). Sua 9/12/2026: luot 1 (8/12) hong vi cai base_requirements (ban moi nhat,
# co goi phai dung tu ma nguon bang Rust). Nay cai dung nhu setup.sh chinh thuc: generated_requirements, --resolution=lowest
# (217 goi, chi promise 2.3 la goi Python thuan khong co wheel), roi jax[tpu], roi maxdiffusion --no-deps.
echo "python he thong:"; python3 -c "import importlib.metadata as m
for k in ('jax','jaxlib','libtpu','torch'):
    try: print(' ', k, m.version(k))
    except Exception: print(' ', k, '-')"
pip install -q uv
uv venv -q -p 3.12 /tmp/venv --seed || { echo "LOI: khong tao duoc venv 3.12"; exit 1; }
source /tmp/venv/bin/activate
cd /tmp && rm -rf md && git clone -q https://github.com/AI-Hypercomputer/maxdiffusion.git md && cd md && git checkout -q b77ecf7 || { echo "LOI: git"; exit 1; }
uv pip install -U --resolution=lowest \
  -r dependencies/requirements/generated_requirements/requirements.txt \
  -r src/install_maxdiffusion_extra_deps/extra_deps_from_github.txt > $W/cai_tpu.txt 2>&1
echo "cai goi: ma thoat $?"; tail -25 $W/cai_tpu.txt
uv pip install 'jax[tpu]>0.4' -f https://storage.googleapis.com/jax-releases/libtpu_releases.html >> $W/cai_tpu.txt 2>&1
echo "cai jax[tpu]: ma thoat $?"; tail -5 $W/cai_tpu.txt
uv pip install -q --no-deps . hf_transfer >> $W/cai_tpu.txt 2>&1
export PYTHONPATH=/tmp/md/src
# Lan 2 (9/12) hong vi MPLBACKEND cua so Kaggle (matplotlib_inline) khong co trong venv, va transformers keo tensorflow.
export MPLBACKEND=Agg
export USE_TF=0 TRANSFORMERS_NO_TF=1 USE_TORCH=1
python -c "import importlib.metadata as m
for k in ('jax','jaxlib','libtpu','flax','maxdiffusion','torch','transformers'):
    try: print(' ', k, m.version(k))
    except Exception: print(' ', k, '-')"
python -c "import jax; print('jax', jax.__version__); print(jax.devices())" || { echo "LOI: jax khong thay TPU"; exit 1; }
python -c "import maxdiffusion, maxdiffusion.generate_wan" 2>&1 | tail -5
moc "cai xong"

STYLE="Cinematic historical documentary footage, photorealistic, 35mm film look, natural light, muted earthy colors, slow steady camera. Northern Vietnam in the 13th century. "
cat > $W/prompts_tpu.txt <<P
${STYLE}A quiet fishing village on the bank of a wide river at dawn. Wooden fishing boats with curved woven bamboo canopies rest at the shore, fishing nets hang to dry on bamboo poles, small thatched stilt houses, thick morning mist over the water, distant limestone hills. Wide shot, slow sideways camera move. No people in close-up.
${STYLE}A plain red silk war banner on a bamboo pole flutters hard in the wind at the bow of a wooden war boat on a wide grey river, other wooden boats with square sails behind, overcast sky, low angle close shot. The banner is plain with no writing.
${STYLE}Wide shot of farmers in plain brown and indigo clothes and conical palm-leaf hats transplanting green rice seedlings in a flooded paddy field, reflections in the water, morning mist, bamboo groves and thatched roofs in the distance, seen from far away, slow pan.
P

export LIBTPU_INIT_ARGS="--xla_tpu_enable_async_collective_fusion=true --xla_tpu_enable_async_collective_fusion_fuse_all_reduce=true --xla_tpu_enable_async_collective_fusion_multiple_steps=true --xla_tpu_overlap_compute_collective_tc=true --xla_enable_async_all_reduce=true"

chay() { # $1 = cao, $2 = rong, $3 = thu muc ra
  python src/maxdiffusion/generate_wan.py src/maxdiffusion/configs/base_wan_27b.yml \
    run_name=tpu_thu output_dir=$3 jax_cache_dir=/tmp/jax_cache \
    prompt_file=$W/prompts_tpu.txt \
    attention=flash height=$1 width=$2 num_frames=81 fps=16 \
    num_inference_steps=4 guidance_scale_low=1.0 guidance_scale_high=1.0 flow_shift=5.0 \
    enable_lora=True per_device_batch_size=0.125 seed=1000 write_metrics=False
}
chay 720 1280 $W/out_tpu_720
moc "lan 720p xong"
ls -la $W/out_tpu_720 2>/dev/null
if ! ls $W/out_tpu_720/*.mp4 >/dev/null 2>&1; then
  echo "720p khong ra video, thu 480p"
  chay 480 832 $W/out_tpu_480
  moc "lan 480p xong"
  ls -la $W/out_tpu_480 2>/dev/null
fi
grep -h -i -e "generation time" -e "compile" -e "load" $LOG | grep -v "^+" | tail -30 > $W/ket_qua_tpu.txt
moc "het"
