# Chạy lô ảnh sống trên máy CPU của Modal: đọc /w/jobs.json, ảnh ở /w/anh, ra /w/out/<id>.mp4.
# In cho app đọc: BAT_DAU <id> | XONG <id> <giây> | LOI <id> <lý do> | HET <số cảnh>
import json, os, subprocess, sys, time

cfg = json.load(open("/w/jobs.json"))
os.makedirs("/w/out", exist_ok=True)
lam = 0
for j in cfg["jobs"]:
    jid = j["id"]
    t0 = time.time()
    print("BAT_DAU", jid, flush=True)
    env = dict(os.environ, ANH_SONG_DIR="/opt/anh-song", SUONG=str(j.get("suong", 0)), LUA="1" if j.get("lua") else "0",
               BUI="1" if j.get("bui") else "0", HUONG=str(j.get("huong", 1)), OMP_NUM_THREADS=str(os.cpu_count() or 4))
    r = subprocess.run([sys.executable, "/w/anh_song.py", j["anh"], f"/w/out/{jid}.mp4", j.get("kieu", "day_lia"),
                        str(j.get("giay", 8))], env=env, capture_output=True, text=True)
    if r.returncode == 0 and os.path.isfile(f"/w/out/{jid}.mp4"):
        lam += 1
        print("XONG", jid, round(time.time() - t0), flush=True)
    else:
        print("LOI", jid, (r.stderr or r.stdout)[-400:].replace("\n", " "), flush=True)
print("HET", lam, flush=True)
