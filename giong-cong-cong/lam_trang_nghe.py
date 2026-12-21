# Dựng trang nghe mù từ kết quả thi giọng: chọn câu khó tiêu biểu, mỗi câu các giọng xếp ngẫu nhiên A, B, C...
# Anh bấm "hay nhất" từng câu; cuối trang mới hiện tên giọng và bảng đếm, kèm điểm máy chấm.
# Dùng: python3 lam_trang_nghe.py <thư mục wav (he__giong/id.wav)> <bang_diem.json> <ra.html>
import base64, html, json, random, subprocess, sys, os, collections

THU, BANG, RA = sys.argv[1], sys.argv[2], sys.argv[3]
CAU = ["so02", "so04", "so09", "vt02", "vt08", "tn01", "tn03", "tn04", "ta02", "ta06", "tk03", "tk05", "nd02", "nd06"]
TEN = {"vieneu": "VieNeu", "zerotts": "ZeroTTS", "korvatts": "KorvaTTS", "piper": "Piper"}

bang = json.load(open(BANG, encoding="utf-8"))
diem = collections.defaultdict(list)
text = {}
for k in bang:
    text[k["id"]] = k["text"]
    v = k.get("cer2", k.get("cer"))
    if v is not None:
        diem[f'{k["he"]}__{k["giong"]}'.replace(" ", "_")].append(v)
giong = sorted(d for d in os.listdir(THU) if os.path.isdir(os.path.join(THU, d)))
random.seed(2112)


def mp3(f):
    if f.endswith(".wav") and not os.path.exists(f) and os.path.exists(f[:-4] + ".mp3"):
        return base64.b64encode(open(f[:-4] + ".mp3", "rb").read()).decode()
    r = subprocess.run(["ffmpeg", "-v", "error", "-i", f, "-ac", "1", "-ar", "24000", "-b:a", "48k", "-f", "mp3", "-"], capture_output=True)
    return base64.b64encode(r.stdout).decode() if r.returncode == 0 and r.stdout else ""


muc = []
for cid in CAU:
    ds = [g for g in giong if any(os.path.exists(os.path.join(THU, g, cid + d)) for d in (".wav", ".mp3"))]
    random.shuffle(ds)
    muc.append({"id": cid, "text": text.get(cid, cid), "giong": [{"g": g, "a": mp3(os.path.join(THU, g, cid + ".wav"))} for g in ds]})

ten_dep = {}
for g in giong:
    he, _, gi = g.partition("__")
    ten_dep[g] = f"{TEN.get(he, he)} – {gi.replace('_', ' ')}"
may = {g: (round(100 * sum(v) / len(v), 1) if v else None) for g, v in diem.items()}

trang = """<!DOCTYPE html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Nghe mù giọng đọc tiếng Việt</title>
<meta name="claude:search" content="Trang nghe mù so sánh các giọng đọc máy tiếng Việt. Mỗi câu khó có vài bản đọc xếp ngẫu nhiên A, B, C; người nghe bấm chọn bản hay nhất, cuối trang mới hiện tên giọng và bảng đếm kèm tỷ lệ sai chữ máy chấm. Giống một bài kiểm tra nghe mù, phiếu chấm giọng đọc.">
<style>
body{font:16px/1.5 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;margin:0;background:#101317;color:#e9ecef}
main{max-width:720px;margin:0 auto;padding:20px 16px 80px}h1{font-size:22px;margin:0 0 6px}p.g{color:#9aa4ad;margin:0 0 18px}
.cau{background:#181c22;border:1px solid #262c34;border-radius:12px;padding:14px;margin:0 0 14px}
.cau .t{font-size:17px;margin:0 0 10px}.hang{display:flex;align-items:center;gap:10px;margin:6px 0}
.hang b{width:22px}.hang audio{flex:1;height:36px}.hang button{border:1px solid #3a424d;background:#222831;color:#e9ecef;border-radius:8px;padding:6px 10px;font-size:14px}
.hang button.chon{background:#1f8f5f;border-color:#1f8f5f}#ket{display:none;background:#181c22;border:1px solid #1f8f5f;border-radius:12px;padding:14px}
table{border-collapse:collapse;width:100%}td,th{border-bottom:1px solid #262c34;padding:6px;text-align:left}
#xem{width:100%;padding:12px;border-radius:10px;border:0;background:#1f8f5f;color:#fff;font-size:16px;margin-top:6px}
textarea{width:100%;height:90px;background:#101317;color:#e9ecef;border:1px solid #262c34;border-radius:8px}
</style></head><body><main>
<h1>Nghe mù giọng đọc tiếng Việt</h1>
<p class="g">Mỗi câu có vài giọng xếp ngẫu nhiên A, B, C… Anh nghe rồi bấm "Hay nhất" cho giọng anh thích nhất ở từng câu (đọc đúng, tự nhiên, dễ nghe). Làm xong bấm nút cuối trang để xem tên giọng.</p>
<div id="ds"></div><button id="xem">Xem kết quả</button><div id="ket"></div></main>
<script>
const MUC=__MUC__, TEN=__TEN__, MAY=__MAY__;
const chon={};
const ds=document.getElementById('ds');
MUC.forEach((m,i)=>{const d=document.createElement('div');d.className='cau';
 d.innerHTML='<div class="t">'+(i+1)+'. '+m.text.replace(/</g,'&lt;')+'</div>';
 m.giong.forEach((g,j)=>{const h=document.createElement('div');h.className='hang';const L=String.fromCharCode(65+j);
  h.innerHTML='<b>'+L+'</b><audio controls preload="none" src="data:audio/mpeg;base64,'+g.a+'"></audio><button>Hay nhất</button>';
  h.querySelector('button').onclick=()=>{chon[m.id]=g.g;d.querySelectorAll('button').forEach(b=>b.classList.remove('chon'));h.querySelector('button').classList.add('chon');};
  d.appendChild(h);});
 ds.appendChild(d);});
document.getElementById('xem').onclick=()=>{const dem={};Object.values(chon).forEach(g=>dem[g]=(dem[g]||0)+1);
 const all=Object.keys(TEN).sort((a,b)=>(dem[b]||0)-(dem[a]||0));
 let s='<h2>Kết quả nghe mù ('+Object.keys(chon).length+'/'+MUC.length+' câu)</h2><table><tr><th>Giọng</th><th>Số câu anh chọn</th><th>Máy chấm sai chữ</th></tr>';
 all.forEach(g=>{s+='<tr><td>'+TEN[g]+'</td><td>'+(dem[g]||0)+'</td><td>'+(MAY[g]==null?'–':MAY[g]+'%')+'</td></tr>'});
 s+='</table><p>Chép đoạn dưới gửi lại cho Claude:</p><textarea readonly>'+all.map(g=>TEN[g]+': '+(dem[g]||0)).join('; ')+'</textarea>';
 const k=document.getElementById('ket');k.innerHTML=s;k.style.display='block';k.scrollIntoView({behavior:'smooth'});};
</script></body></html>"""
trang = trang.replace("__MUC__", json.dumps(muc)).replace("__TEN__", json.dumps(ten_dep, ensure_ascii=False)).replace("__MAY__", json.dumps(may))
open(RA, "w", encoding="utf-8").write(trang)
print("xong", RA, os.path.getsize(RA), "byte;", len(muc), "câu,", len(giong), "giọng")
