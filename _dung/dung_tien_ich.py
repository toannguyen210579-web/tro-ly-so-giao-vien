"""Dựng các trang công cụ /tien-ich/ của trolysogiaovien.com cho app TouchDone (Tiện ích số Một chạm), 29/11/2026.

python3 dung_tien_ich.py <thư mục trang web>
Mỗi trang chạy hẳn trên trình duyệt (thư viện đặt ngay trên trang, không gọi máy chủ ngoài trừ phông Google Fonts);
ảnh, chữ của người dùng không gửi đi đâu, trừ nút nói thành chữ (dịch vụ nhận giọng của trình duyệt).
Mỗi trang có phần hỏi đáp kèm dữ liệu FAQPage cho Google và ô giới thiệu app, trong đó AI đứng đầu."""
import html
import json
import os
import sys

GOC = 'https://trolysogiaovien.com'
CAP_NHAT = '29/11/2026'

CSS = r"""
:root{--nen:#f6f9fc;--mat:#fff;--chu:#14263b;--chu-nhat:#55677d;--vien:#d9e3ee;--chinh:#3b5bfd;--chinh-nhat:#e8edff;--troi:#14c8e0;--tim:#8e3bf6;
--f-de:"Bitter","Be Vietnam Pro",Georgia,serif;--f-chu:"Be Vietnam Pro",system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif;color-scheme:light}
@media (prefers-color-scheme:dark){:root{--nen:#0e1722;--mat:#162230;--chu:#e8eef5;--chu-nhat:#9fb0c3;--vien:#2a3a4d;--chinh:#8aa0ff;--chinh-nhat:#1d2850;color-scheme:dark}}
*{box-sizing:border-box}body{margin:0;background:var(--nen);color:var(--chu);font-family:var(--f-chu);font-size:16px;line-height:1.6}
a{color:var(--chinh)}:focus-visible{outline:3px solid var(--troi);outline-offset:2px;border-radius:4px}
.khung{max-width:1080px;margin:0 auto;padding:0 20px}
header.dau{background:var(--mat);border-bottom:1px solid var(--vien);position:sticky;top:0;z-index:5}
.dau .khung{display:flex;align-items:center;gap:14px;flex-wrap:wrap;padding-top:10px;padding-bottom:10px}
.ten{display:flex;align-items:center;gap:10px;font-weight:700;text-decoration:none;color:var(--chu)}
.ten img{width:34px;height:34px;border-radius:9px}
nav{display:flex;gap:4px;flex-wrap:wrap;margin-left:auto}
nav a{padding:6px 10px;border-radius:8px;text-decoration:none;color:var(--chu-nhat);font-weight:500;font-size:15px}
nav a:hover,nav a[aria-current=page]{background:var(--chinh-nhat);color:var(--chinh)}nav a[aria-current=page]{font-weight:700}
.mo{padding-top:34px;padding-bottom:16px}h1{font-family:var(--f-de);font-size:clamp(27px,4.2vw,40px);line-height:1.2;margin:0 0 12px;text-wrap:balance;max-width:24ch}
h2{font-family:var(--f-de);font-size:24px;line-height:1.25;margin:0 0 8px}h3{font-size:17px;margin:0 0 4px}
.dan{color:var(--chu-nhat);max-width:66ch;margin:0 0 14px}.the{display:flex;gap:8px;flex-wrap:wrap}
.nhan{display:inline-flex;align-items:center;padding:4px 10px;border-radius:999px;background:var(--chinh-nhat);color:var(--chinh);font-size:13.5px;font-weight:600}
section{padding:18px 0}.o{background:var(--mat);border:1px solid var(--vien);border-radius:14px;padding:20px}
.hai{display:grid;grid-template-columns:minmax(0,1.2fr) minmax(0,1fr);gap:20px;align-items:start}.cot{display:flex;flex-direction:column;gap:14px}
.nut{display:inline-flex;align-items:center;justify-content:center;gap:8px;padding:11px 18px;border-radius:11px;border:1px solid var(--chinh);background:var(--chinh);color:#fff;font:inherit;font-weight:600;cursor:pointer;text-decoration:none}
.nut.phu{background:transparent;color:var(--chinh)}.nut:disabled{opacity:.5;cursor:not-allowed}.nut:hover:not(:disabled){filter:brightness(1.08)}
.hang-nut{display:flex;gap:10px;flex-wrap:wrap;align-items:center}
.chon{display:flex;gap:6px;flex-wrap:wrap}.chon button{padding:7px 13px;border-radius:999px;border:1px solid var(--vien);background:var(--mat);color:var(--chu);font:inherit;font-size:14.5px;cursor:pointer}
.chon button[aria-pressed=true]{background:var(--chinh-nhat);border-color:var(--chinh);color:var(--chinh);font-weight:600}
.tha{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;border:2px dashed var(--vien);border-radius:14px;padding:26px;text-align:center;cursor:pointer;background:var(--nen)}
.tha.dang{border-color:var(--chinh);background:var(--chinh-nhat)}.tha input{display:none}
.ghi{color:var(--chu-nhat);font-size:14.5px;margin:8px 0 0}.loi{color:#b3261e;font-weight:600}
textarea{width:100%;min-height:220px;padding:12px;border:1px solid var(--vien);border-radius:10px;background:var(--nen);color:var(--chu);font:inherit;resize:vertical}
input[type=range]{width:100%}label.dong{display:flex;flex-direction:column;gap:4px;font-weight:600;font-size:14.5px}
select{padding:8px;border:1px solid var(--vien);border-radius:8px;background:var(--nen);color:var(--chu);font:inherit;max-width:100%}
.ds-anh{display:grid;grid-template-columns:repeat(auto-fill,minmax(110px,1fr));gap:10px;margin-top:12px}
.ds-anh figure{margin:0;background:var(--nen);border:1px solid var(--vien);border-radius:10px;padding:6px;display:flex;flex-direction:column;gap:6px}
.ds-anh img{width:100%;height:120px;object-fit:contain;background:#fff;border-radius:6px}.ds-anh .nho{display:flex;gap:4px;justify-content:center}
.ds-anh .nho button{border:1px solid var(--vien);background:var(--mat);color:var(--chu);border-radius:7px;padding:2px 8px;cursor:pointer;font:inherit}
.tien-do{height:8px;border-radius:99px;background:var(--vien);overflow:hidden}.tien-do i{display:block;height:100%;width:0;background:linear-gradient(90deg,var(--troi),var(--chinh),var(--tim));transition:width .2s}
canvas.xem{max-width:100%;height:auto;border-radius:10px;border:1px solid var(--vien);background:#fff}
.luoi-cc{display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:14px}
.luoi-cc a.o{text-decoration:none;color:var(--chu);display:flex;flex-direction:column;gap:6px}.luoi-cc a.o:hover{border-color:var(--chinh)}
.app{display:grid;grid-template-columns:auto 1fr;gap:18px;align-items:center;color:#fff;border-radius:18px;padding:22px;background:linear-gradient(120deg,#14c8e0,#3b5bfd 55%,#8e3bf6)}
.app img{width:84px;height:84px;border-radius:20px;box-shadow:0 6px 18px rgba(0,0,0,.2)}.app h2{color:#fff;margin:0 0 6px}.app p{margin:0 0 6px}
.app ul{margin:6px 0 8px;padding-left:20px}.app .sap{display:inline-block;background:rgba(255,255,255,.18);border-radius:999px;padding:4px 12px;font-weight:600;font-size:14px}
details{background:var(--mat);border:1px solid var(--vien);border-radius:12px;padding:12px 16px;margin-bottom:10px}summary{font-weight:700;cursor:pointer}
footer{padding:24px 0 40px;color:var(--chu-nhat);font-size:14.5px;border-top:1px solid var(--vien);margin-top:20px}footer p{max-width:75ch;margin:0 0 8px}
@media (max-width:820px){.hai,.app{grid-template-columns:1fr}header.dau{position:static}nav{margin-left:0;flex-wrap:nowrap;overflow-x:auto;width:100%;scrollbar-width:none}nav a{white-space:nowrap}}
"""

NAV = [('/tien-ich/', 'Tiện ích'), ('/tien-ich/ghep-anh-thanh-pdf/', 'Ghép ảnh PDF'), ('/tien-ich/anh-the-online/', 'Ảnh thẻ'),
       ('/tien-ich/anh-sang-word/', 'Ảnh sang Word'), ('/tien-ich/doc-van-ban/', 'Đọc văn bản'), ('/', 'Công cụ giáo viên')]

APP = """<section><div class="khung"><div class="app" id="ung-dung">
<img src="/tien-ich/bieu-tuong-192.png" alt="Biểu tượng app Tiện ích số Một chạm" width="84" height="84">
<div><h2>App Tiện ích số Một chạm: có thêm trợ lý AI</h2>
<p>Mọi công cụ trên trang này đều có trong app, kèm hai việc AI làm thay bạn:</p>
<ul><li><b>Hỏi AI mọi điều:</b> chụp hóa đơn, tờ khai, thông báo, bài tập rồi hỏi nội dung là gì, cần làm gì; nhờ viết đơn, tin nhắn, thư.</li>
<li><b>Dịch tài liệu bằng AI:</b> dịch ảnh chụp, tệp PDF, Word sang 21 thứ tiếng, có bản song ngữ.</li></ul>
<p>Miễn phí, không cần tài khoản. Tên tiếng Anh: TouchDone.</p><span class="sap">Sắp có trên App Store và Google Play</span></div>
</div></div></section>"""


def trang(duong, tieu_de, mo_ta, h1, dan, nhan, than, hoi_dap, js='', thu_vien=()):
    """Ghép một trang đầy đủ."""
    nav = '\n'.join(f'<a href="{u}"{" aria-current=page" if u == duong else ""}>{html.escape(t)}</a>' for u, t in NAV)
    faq = {"@context": "https://schema.org", "@type": "FAQPage", "mainEntity": [
        {"@type": "Question", "name": q, "acceptedAnswer": {"@type": "Answer", "text": a}} for q, a in hoi_dap]}
    cong_cu = {"@context": "https://schema.org", "@type": "WebApplication", "name": h1, "url": GOC + duong,
               "applicationCategory": "UtilitiesApplication", "operatingSystem": "Mọi trình duyệt", "inLanguage": "vi",
               "offers": {"@type": "Offer", "price": "0", "priceCurrency": "VND"}}
    hd = '\n'.join(f'<details><summary>{html.escape(q)}</summary><p>{html.escape(a)}</p></details>' for q, a in hoi_dap)
    tv = '\n'.join(f'<script src="{s}"></script>' for s in thu_vien)
    the = ''.join(f'<span class="nhan">{html.escape(n)}</span>' for n in nhan)
    return f"""<!DOCTYPE html>
<html lang="vi">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{html.escape(tieu_de)}</title>
<meta name="description" content="{html.escape(mo_ta)}">
<link rel="canonical" href="{GOC}{duong}">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<meta property="og:type" content="website"><meta property="og:title" content="{html.escape(tieu_de)}">
<meta property="og:description" content="{html.escape(mo_ta)}"><meta property="og:url" content="{GOC}{duong}">
<meta property="og:image" content="{GOC}/tien-ich/anh-chia-se.png"><meta property="og:locale" content="vi_VN">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Be+Vietnam+Pro:wght@400;500;600;700&family=Bitter:wght@600;700&display=swap" rel="stylesheet">
<style>{CSS}</style>
<script type="application/ld+json">{json.dumps(faq, ensure_ascii=False)}</script>
<script type="application/ld+json">{json.dumps(cong_cu, ensure_ascii=False)}</script>
</head>
<body>
<header class="dau"><div class="khung">
<a class="ten" href="/tien-ich/"><img src="/tien-ich/bieu-tuong-192.png" alt="" width="34" height="34">Tiện ích số Một chạm</a>
<nav aria-label="Các tiện ích">{nav}</nav>
</div></header>
<main>
<div class="khung mo"><h1>{html.escape(h1)}</h1><p class="dan">{dan}</p><div class="the">{the}<span class="nhan">Cập nhật {CAP_NHAT}</span></div></div>
{than}
{APP}
<section><div class="khung"><h2>Hỏi đáp</h2>{hd}</div></section>
</main>
<footer><div class="khung">
<p><b>Riêng tư.</b> Ảnh, tệp, chữ bạn đưa vào trang được xử lý ngay trên trình duyệt của máy này, không tải lên máy chủ nào{", trừ nút Nói thành chữ (xem lưu ý trên trang)" if duong.endswith("doc-van-ban/") else ""}. Đóng trang là mất, bạn nhớ tải tệp về.</p>
<p>Trang do nhóm làm app Trợ lý số Giáo viên và Tiện ích số Một chạm thực hiện. <a href="/quyen-rieng-tu/">Quyền riêng tư</a> · <a href="/">Công cụ cho giáo viên</a></p>
</div></footer>
{tv}
<script>
"use strict";
function $(i){{return document.getElementById(i)}}
function ngay(){{const d=new Date();return d.getFullYear()+String(d.getMonth()+1).padStart(2,"0")+String(d.getDate()).padStart(2,"0")}}
function taiVe(blob,ten){{const a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download=ten;document.body.appendChild(a);a.click();setTimeout(()=>{{URL.revokeObjectURL(a.href);a.remove()}},4000)}}
function moAnh(file){{return new Promise((ok,loi)=>{{const u=URL.createObjectURL(file),i=new Image();i.onload=()=>ok(i);i.onerror=()=>loi(new Error("anh"));i.src=u}})}}
function thaTep(vung,input,goi){{vung.addEventListener("click",e=>{{if(e.target!==input)input.click()}});vung.addEventListener("keydown",e=>{{if(e.key==="Enter"||e.key===" "){{e.preventDefault();input.click()}}}});
input.addEventListener("change",()=>{{if(input.files.length)goi([...input.files]);input.value=""}});
["dragenter","dragover"].forEach(k=>vung.addEventListener(k,e=>{{e.preventDefault();vung.classList.add("dang")}}));
["dragleave","drop"].forEach(k=>vung.addEventListener(k,e=>{{e.preventDefault();vung.classList.remove("dang")}}));
vung.addEventListener("drop",e=>{{const f=[...e.dataTransfer.files].filter(x=>x.type.startsWith("image/"));if(f.length)goi(f)}})}}
{js}
</script>
</body>
</html>
"""


def vung_tha(id_, chu, nhieu=True):
    return (f'<label class="tha" id="{id_}" tabindex="0"><b>{chu}</b><span class="ghi">Bấm để chọn ảnh, chụp bằng máy ảnh điện thoại, '
            f'hoặc kéo thả ảnh vào đây</span><input type="file" accept="image/*" {"multiple" if nhieu else ""} id="{id_}_tep"></label>')


# ---------------------------------------------------------------- Ghép ảnh thành PDF
PDF_THAN = f"""<section><div class="khung"><div class="hai">
<div class="cot"><div class="o">{vung_tha('vao', 'Chọn ảnh các trang giấy tờ')}
<div class="ds-anh" id="ds"></div><p class="ghi" id="dem">Chưa có ảnh nào.</p></div></div>
<div class="cot"><div class="o"><h2>Tạo tệp PDF</h2>
<label class="dong">Khổ giấy<span class="chon" id="kho"><button type="button" aria-pressed="true" data-v="a4">A4, tự xoay theo ảnh</button><button type="button" aria-pressed="false" data-v="anh">Vừa khít ảnh</button></span></label>
<label class="dong" style="margin-top:12px">Dung lượng<span class="chon" id="nen"><button type="button" aria-pressed="true" data-v="vua">Vừa (gửi Zalo, email)</button><button type="button" aria-pressed="false" data-v="net">Nét nhất</button></span></label>
<div class="hang-nut" style="margin-top:16px"><button class="nut" id="tao" disabled>Tạo và tải PDF</button></div>
<p class="ghi" id="bao" role="status"></p></div>
<div class="o"><h3>Mẹo chụp cho rõ</h3><p class="ghi">Đặt giấy trên nền tối, đủ sáng, chụp thẳng từ trên xuống. Dùng nút ↑ ↓ để đổi thứ tự trang, ✕ để bỏ trang.</p></div></div>
</div></div></section>"""
PDF_JS = r"""
const ds=[];let kho="a4",nen="vua";
document.querySelectorAll(".chon").forEach(c=>c.addEventListener("click",e=>{const b=e.target.closest("button");if(!b)return;c.querySelectorAll("button").forEach(x=>x.setAttribute("aria-pressed",x===b));if(c.id==="kho")kho=b.dataset.v;else nen=b.dataset.v}));
function ve(){const k=$("ds");k.innerHTML="";ds.forEach((a,i)=>{const f=document.createElement("figure");f.innerHTML='<img alt="Trang '+(i+1)+'"><div class="nho"><button title="Lên">↑</button><button title="Xuống">↓</button><button title="Bỏ">✕</button></div>';f.querySelector("img").src=a.src;
const [l,x,b]=f.querySelectorAll("button");l.onclick=()=>{if(i>0){[ds[i-1],ds[i]]=[ds[i],ds[i-1]];ve()}};x.onclick=()=>{if(i<ds.length-1){[ds[i+1],ds[i]]=[ds[i],ds[i+1]];ve()}};b.onclick=()=>{ds.splice(i,1);ve()};k.appendChild(f)});
$("dem").textContent=ds.length?ds.length+" trang":"Chưa có ảnh nào.";$("tao").disabled=!ds.length}
thaTep($("vao"),$("vao_tep"),async tep=>{for(const f of tep){try{ds.push(await moAnh(f))}catch(e){$("bao").textContent="Có ảnh không mở được, đã bỏ qua."}}ve()});
$("tao").onclick=async()=>{const b=$("tao");b.disabled=true;$("bao").textContent="Đang tạo PDF…";await new Promise(r=>setTimeout(r,30));
try{const {jsPDF}=window.jspdf;let pdf=null;const toiDa=nen==="net"?3000:1800,cl=nen==="net"?0.92:0.8;
for(const a of ds){const k=Math.min(1,toiDa/Math.max(a.naturalWidth,a.naturalHeight));const c=document.createElement("canvas");c.width=Math.round(a.naturalWidth*k);c.height=Math.round(a.naturalHeight*k);
const g=c.getContext("2d");g.fillStyle="#fff";g.fillRect(0,0,c.width,c.height);g.drawImage(a,0,0,c.width,c.height);const du=c.toDataURL("image/jpeg",cl);const ngang=c.width>c.height;
let pw,ph;if(kho==="a4"){pw=ngang?297:210;ph=ngang?210:297}else{pw=c.width*25.4/150;ph=c.height*25.4/150}
if(!pdf)pdf=new jsPDF({orientation:pw>ph?"l":"p",unit:"mm",format:[pw,ph]});else pdf.addPage([pw,ph],pw>ph?"l":"p");
const le=kho==="a4"?8:0,s=Math.min((pw-2*le)/c.width,(ph-2*le)/c.height),w=c.width*s,h=c.height*s;pdf.addImage(du,"JPEG",(pw-w)/2,(ph-h)/2,w,h)}
const blob=pdf.output("blob");taiVe(blob,"Tai-lieu-"+ngay()+".pdf");$("bao").textContent="Đã tạo PDF "+ds.length+" trang ("+(blob.size/1048576).toFixed(1).replace(".",",")+" MB). Tệp nằm trong mục Tải về của máy."}
catch(e){$("bao").textContent="Chưa tạo được PDF, bạn thử lại với ít ảnh hơn.";console.error(e)}b.disabled=false};
"""

# ---------------------------------------------------------------- Ảnh thẻ
THE_THAN = f"""<section><div class="khung"><div class="hai">
<div class="cot"><div class="o">{vung_tha('vao', 'Chọn một ảnh chân dung', False)}
<p class="ghi">Chụp chính diện, ngang vai, đủ sáng, đứng trước nền đơn giản. Ảnh xử lý ngay trên máy, không gửi đi đâu.</p>
<p class="ghi" id="bao" role="status"></p><div class="tien-do" id="td" hidden><i></i></div>
<canvas class="xem" id="xem" width="354" height="472" hidden style="margin-top:12px;width:min(260px,100%)"></canvas></div></div>
<div class="cot"><div class="o"><h2>Chỉnh ảnh thẻ</h2>
<label class="dong">Màu nền<span class="chon" id="mau"><button type="button" aria-pressed="true" data-v="#4a8fe7">Xanh</button><button type="button" aria-pressed="false" data-v="#ffffff">Trắng</button></span></label>
<label class="dong" style="margin-top:12px">Cỡ ảnh<span class="chon" id="co"><button type="button" aria-pressed="true" data-v="3x4">3 x 4 cm</button><button type="button" aria-pressed="false" data-v="4x6">4 x 6 cm</button></span></label>
<label class="dong" style="margin-top:12px">Phóng to khuôn mặt<input type="range" id="phong" min="1" max="2.2" step="0.02" value="1.15"></label>
<label class="dong" style="margin-top:8px">Dời lên, xuống<input type="range" id="doc" min="-0.15" max="0.25" step="0.01" value="0.06"></label>
<label class="dong" style="margin-top:8px">Dời trái, phải<input type="range" id="ngang" min="-0.25" max="0.25" step="0.01" value="0"></label>
<div class="hang-nut" style="margin-top:16px"><button class="nut" id="tai1" disabled>Tải ảnh thẻ</button><button class="nut phu" id="tai2" disabled>Tải tờ in 10 x 15 cm</button></div>
<p class="ghi" id="so"></p></div>
<div class="o"><h3>In ảnh</h3><p class="ghi">Tờ in 10 x 15 cm in ở tiệm ảnh hoặc máy in ảnh, chọn in đúng cỡ (không phóng, không cắt), rồi cắt theo đường kẻ mờ.</p></div></div>
</div></div></section>"""
THE_JS = r"""
const CO={"3x4":[354,472],"4x6":[472,709]};let mau="#4a8fe7",co="3x4",goc=null,mat=null,ss=null;
document.querySelectorAll(".chon").forEach(c=>c.addEventListener("click",e=>{const b=e.target.closest("button");if(!b)return;c.querySelectorAll("button").forEach(x=>x.setAttribute("aria-pressed",x===b));if(c.id==="mau")mau=b.dataset.v;else co=b.dataset.v;ve()}));
["phong","doc","ngang"].forEach(i=>$(i).addEventListener("input",ve));
function tienDo(p){$("td").hidden=p<0;$("td").firstChild.style.width=Math.round(p*100)+"%"}
async function moHinh(){if(ss)return ss;ss=new SelfieSegmentation({locateFile:f=>"/tien-ich/thu-vien/selfie/"+f});ss.setOptions({modelSelection:0,selfieMode:false});
await ss.initialize();return ss}
// Ghép người lên nền: mặt nạ (độ chắc là người, 0..1) phóng theo ảnh gốc, làm mềm mép
function ghep(){const w=goc.width,h=goc.height,c=document.createElement("canvas");c.width=w;c.height=h;const g=c.getContext("2d");
g.drawImage(mat.anh,0,0,w,h);g.globalCompositeOperation="source-in";g.drawImage(goc,0,0,w,h);
const n=document.createElement("canvas");n.width=w;n.height=h;const gn=n.getContext("2d");gn.fillStyle=mau;gn.fillRect(0,0,w,h);gn.drawImage(c,0,0);return n}
function ve(){if(!goc||!mat)return;const [pw,ph]=CO[co],tl=pw/ph,w=goc.width,h=goc.height,anh=ghep();
let cw=w/parseFloat($("phong").value),ch=cw/tl;if(ch>h){ch=h;cw=ch*tl}
let x0=mat.tamX*w-cw/2+parseFloat($("ngang").value)*cw,y0=mat.dinh*h-ch*parseFloat($("doc").value);
const x=$("xem");x.width=pw;x.height=ph;x.hidden=false;const g=x.getContext("2d");g.fillStyle=mau;g.fillRect(0,0,pw,ph);g.imageSmoothingQuality="high";g.drawImage(anh,x0,y0,cw,ch,0,0,pw,ph);
$("tai1").disabled=$("tai2").disabled=false;const [c,hg]=luoi(pw,ph);$("so").textContent="Tờ in 10 x 15 cm xếp được "+(c*hg)+" ảnh "+co.replace("x"," x ")+" cm."}
function luoi(pw,ph){return [Math.floor((1772+24)/(pw+24)),Math.floor((1181+24)/(ph+24))]}
thaTep($("vao"),$("vao_tep"),async tep=>{$("bao").textContent="Đang tải bộ tách nền (lần đầu khoảng 6 MB)…";tienDo(0.15);
try{const anh=await moAnh(tep[0]);const k=Math.min(1,1600/Math.max(anh.naturalWidth,anh.naturalHeight));const c=document.createElement("canvas");c.width=Math.round(anh.naturalWidth*k);c.height=Math.round(anh.naturalHeight*k);c.getContext("2d").drawImage(anh,0,0,c.width,c.height);goc=c;
const m=await moHinh();tienDo(0.55);$("bao").textContent="Đang tách nền…";
const kq=await new Promise(ok=>{m.onResults(r=>ok(r));m.send({image:c})});
// Chép mặt nạ ra canvas riêng (ảnh của thư viện chỉ dùng được trong lúc gọi lại), tìm đỉnh đầu và tâm ngang của người
const mw=128,mh=Math.round(128*c.height/c.width),mc=document.createElement("canvas");mc.width=c.width;mc.height=c.height;mc.getContext("2d").drawImage(kq.segmentationMask,0,0,c.width,c.height);
const nho=document.createElement("canvas");nho.width=mw;nho.height=mh;const gn=nho.getContext("2d");gn.drawImage(mc,0,0,mw,mh);const d=gn.getImageData(0,0,mw,mh).data;
let kenh=3;for(let i=3;i<d.length;i+=4){if(d[i]<250){kenh=3;break}kenh=0}
let dinh=mh,tong=0,dem=0;for(let y=0;y<mh;y++)for(let x=0;x<mw;x++){if(d[(y*mw+x)*4+kenh]>128){if(y<dinh)dinh=y;if(y<mh*0.6){tong+=x;dem++}}}
if(dinh===mh){$("bao").innerHTML='<span class="loi">Không thấy người trong ảnh.</span> Bạn chọn ảnh chụp chính diện, rõ mặt.';tienDo(-1);return}
// Mặt nạ trong suốt theo độ chắc là người (thư viện có bản ghi ở kênh đỏ, có bản ở kênh trong suốt)
const gm=mc.getContext("2d"),md=gm.getImageData(0,0,mc.width,mc.height),p=md.data;for(let i=0;i<p.length;i+=4){const v=p[i+kenh];p[i]=p[i+1]=p[i+2]=0;p[i+3]=v}gm.putImageData(md,0,0);
const mm=document.createElement("canvas");mm.width=mc.width;mm.height=mc.height;const gmm=mm.getContext("2d");gmm.filter="blur(1.2px)";gmm.drawImage(mc,0,0);
mat={anh:mm,dinh:dinh/mh,tamX:dem?tong/dem/mw:0.5};tienDo(1);setTimeout(()=>tienDo(-1),400);
$("bao").textContent="Xong. Chỉnh màu nền, cỡ ảnh, vị trí ở bên cạnh rồi tải về.";ve()}
catch(e){console.error(e);tienDo(-1);$("bao").innerHTML='<span class="loi">Chưa tách được nền trên trình duyệt này.</span> Bạn thử Chrome, Safari bản mới, hoặc dùng app Tiện ích số Một chạm.'}});
$("tai1").onclick=()=>$("xem").toBlob(b=>taiVe(b,"Anh-the-"+co+"-"+ngay()+".jpg"),"image/jpeg",0.95);
$("tai2").onclick=()=>{const [pw,ph]=CO[co],[c,h]=luoi(pw,ph),t=document.createElement("canvas");t.width=1772;t.height=1181;const g=t.getContext("2d");g.fillStyle="#fff";g.fillRect(0,0,1772,1181);
const lx=(1772-(c*pw+(c-1)*24))/2,ly=(1181-(h*ph+(h-1)*24))/2;g.strokeStyle="#c8c8c8";for(let i=0;i<h;i++)for(let j=0;j<c;j++){const x=lx+j*(pw+24),y=ly+i*(ph+24);g.drawImage($("xem"),x,y);g.strokeRect(x-1,y-1,pw+2,ph+2)}
t.toBlob(b=>taiVe(b,"To-in-anh-the-"+co+"-10x15cm-"+ngay()+".jpg"),"image/jpeg",0.95)};
"""

# ---------------------------------------------------------------- Ảnh sang Word
WORD_THAN = f"""<section><div class="khung"><div class="hai">
<div class="cot"><div class="o">{vung_tha('vao', 'Chọn ảnh trang chữ cần chuyển')}
<p class="ghi">Nhận chữ tiếng Việt (có dấu) và tiếng Anh ngay trên máy. Lần đầu trang tải bộ nhận chữ khoảng 4 MB.</p>
<p class="ghi" id="bao" role="status"></p><div class="tien-do" id="td" hidden><i></i></div></div></div>
<div class="cot"><div class="o"><h2>Chữ nhận được</h2>
<textarea id="chu" placeholder="Chữ trong ảnh hiện ở đây, bạn sửa trực tiếp được."></textarea>
<div class="hang-nut" style="margin-top:12px"><button class="nut" id="word" disabled>Tải tệp Word</button><button class="nut phu" id="chep" disabled>Chép chữ</button><button class="nut phu" id="txt" disabled>Tải .txt</button></div>
<p class="ghi">Máy có thể đọc sai vài dấu, bạn đọc lại và sửa trước khi tải về.</p></div></div>
</div></div></section>"""
WORD_JS = r"""
let tho=null;function tienDo(p){$("td").hidden=p<0;$("td").firstChild.style.width=Math.round(p*100)+"%"}
async function boNhan(){if(tho)return tho;const T="/tien-ich/thu-vien/tess/";tho=await Tesseract.createWorker("vie",1,{workerPath:T+"worker.min.js",corePath:T,langPath:T,gzip:false,
logger:m=>{if(m.status==="recognizing text")tienDo(0.3+m.progress*0.7);else if(m.progress!=null)tienDo(m.progress*0.3)}});return tho}
function nut(b){["word","chep","txt"].forEach(i=>$(i).disabled=!b)}
$("chu").addEventListener("input",()=>nut($("chu").value.trim().length>0));
thaTep($("vao"),$("vao_tep"),async tep=>{tienDo(0.02);try{const w=await boNhan();const phan=[];
for(let i=0;i<tep.length;i++){$("bao").textContent="Đang nhận chữ ảnh "+(i+1)+"/"+tep.length+"…";const a=await moAnh(tep[i]);
const k=Math.min(2.2,2400/Math.max(a.naturalWidth,a.naturalHeight));const c=document.createElement("canvas");c.width=Math.round(a.naturalWidth*k);c.height=Math.round(a.naturalHeight*k);
const g=c.getContext("2d");g.filter="grayscale(1) contrast(1.15)";g.drawImage(a,0,0,c.width,c.height);const r=await w.recognize(c);phan.push(r.data.text.replace(/\n{3,}/g,"\n\n").trim())}
const cu=$("chu").value.trim();$("chu").value=(cu?cu+"\n\n":"")+phan.join("\n\n");nut(true);tienDo(-1);$("bao").textContent="Xong "+tep.length+" ảnh. Đọc lại, sửa rồi tải Word."}
catch(e){console.error(e);tienDo(-1);$("bao").innerHTML='<span class="loi">Chưa nhận được chữ.</span> Bạn thử ảnh rõ hơn, hoặc dùng app Tiện ích số Một chạm.'}});
function xml(s){return s.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;")}
$("word").onclick=async()=>{const z=new JSZip(),doan=$("chu").value.split(/\n/).map(l=>'<w:p><w:r><w:t xml:space="preserve">'+xml(l)+'</w:t></w:r></w:p>').join("");
z.file("[Content_Types].xml",'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>');
z.file("_rels/.rels",'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
z.file("word/_rels/document.xml.rels",'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>');
z.file("word/styles.xml",'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman" w:eastAsia="Times New Roman"/><w:sz w:val="26"/><w:szCs w:val="26"/><w:lang w:val="vi-VN"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="300" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults></w:styles>');
z.file("word/document.xml",'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>'+doan+'<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1701" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr></w:body></w:document>');
taiVe(await z.generateAsync({type:"blob",mimeType:"application/vnd.openxmlformats-officedocument.wordprocessingml.document"}),"Van-ban-"+ngay()+".docx")};
$("txt").onclick=()=>taiVe(new Blob([$("chu").value],{type:"text/plain;charset=utf-8"}),"Van-ban-"+ngay()+".txt");
$("chep").onclick=async()=>{try{await navigator.clipboard.writeText($("chu").value);$("bao").textContent="Đã chép chữ."}catch(e){$("chu").select();document.execCommand("copy")}};
"""

# ---------------------------------------------------------------- Đọc văn bản, nói thành chữ
DOC_THAN = """<section><div class="khung"><div class="hai">
<div class="cot"><div class="o"><h2>Đọc văn bản thành giọng nói</h2>
<textarea id="chu" placeholder="Dán hoặc gõ đoạn chữ cần nghe vào đây."></textarea>
<div class="luoi-cc" style="margin-top:10px;grid-template-columns:repeat(auto-fit,minmax(180px,1fr))">
<label class="dong">Giọng đọc<select id="giong"></select></label>
<label class="dong">Tốc độ: <span id="toc_so">1,0</span><input type="range" id="toc" min="0.5" max="1.8" step="0.1" value="1"></label></div>
<div class="hang-nut" style="margin-top:12px"><button class="nut" id="doc">▶ Đọc to</button><button class="nut phu" id="dung" disabled>■ Dừng</button></div>
<p class="ghi" id="bao_doc" role="status"></p></div></div>
<div class="cot"><div class="o"><h2>Nói thành chữ</h2>
<p class="ghi">Bấm micro rồi nói, chữ hiện vào ô bên cạnh. Ngắt câu bằng cách nói chậm lại.</p>
<div class="hang-nut" style="margin-top:8px"><button class="nut" id="mic">🎤 Bắt đầu nói</button></div>
<p class="ghi" id="bao_noi" role="status"></p>
<p class="ghi"><b>Lưu ý:</b> tính năng nói thành chữ dùng dịch vụ nhận giọng nói của trình duyệt; với Chrome, giọng nói được gửi tới Google để đổi thành chữ. Phần đọc to làm ngay trên máy.</p></div></div>
</div></div></section>"""
DOC_JS = r"""
const tts=window.speechSynthesis;let ds=[];
function napGiong(){if(!tts)return;ds=tts.getVoices();const vi=ds.filter(v=>/^vi/i.test(v.lang)),khac=ds.filter(v=>!/^vi/i.test(v.lang));$("giong").innerHTML="";
[...vi,...khac].forEach(v=>{const o=document.createElement("option");o.value=v.name;o.textContent=v.name+" ("+v.lang+")";$("giong").appendChild(o)});
$("bao_doc").textContent=vi.length?"":"Máy này chưa có giọng tiếng Việt. Android: cài Giọng nói của Google; iPhone: Cài đặt › Trợ năng › Nội dung được đọc › Giọng nói › Tiếng Việt."}
if(tts){napGiong();tts.onvoiceschanged=napGiong}else $("bao_doc").textContent="Trình duyệt này không có chức năng đọc to.";
$("toc").oninput=()=>$("toc_so").textContent=String($("toc").value).replace(".",",");
// Chia đoạn dài thành câu ngắn (vài trình duyệt dừng giữa chừng với đoạn quá dài)
function cau(s){return s.replace(/\s+/g," ").match(/[^.!?。…\n]{1,220}[.!?。…]?/g)||[]}
$("doc").onclick=()=>{if(!tts)return;tts.cancel();const v=ds.find(x=>x.name===$("giong").value);const c=cau($("chu").value);if(!c.length){$("bao_doc").textContent="Bạn dán chữ vào ô trước.";return}
c.forEach((t,i)=>{const u=new SpeechSynthesisUtterance(t.trim());if(v){u.voice=v;u.lang=v.lang}else u.lang="vi-VN";u.rate=parseFloat($("toc").value);if(i===c.length-1)u.onend=()=>{$("dung").disabled=true};tts.speak(u)});$("dung").disabled=false};
$("dung").onclick=()=>{tts&&tts.cancel();$("dung").disabled=true};
const SR=window.SpeechRecognition||window.webkitSpeechRecognition;let nghe=null,dang=false;
if(!SR){$("mic").disabled=true;$("bao_noi").textContent="Trình duyệt này chưa nhận giọng nói. Bạn dùng Chrome hoặc Safari bản mới, hoặc app Tiện ích số Một chạm."}
$("mic").onclick=()=>{if(dang){nghe.stop();return}nghe=new SR();nghe.lang="vi-VN";nghe.continuous=true;nghe.interimResults=true;const goc=$("chu").value;let chot="";
nghe.onresult=e=>{let tam="";for(let i=e.resultIndex;i<e.results.length;i++){const t=e.results[i][0].transcript;if(e.results[i].isFinal)chot+=t.trim()+" ";else tam+=t}$("chu").value=(goc?goc.trim()+" ":"")+chot+tam};
nghe.onerror=e=>{$("bao_noi").textContent=e.error==="not-allowed"?"Trình duyệt chưa cho dùng micro. Bạn bấm biểu tượng ổ khóa trên thanh địa chỉ để cho phép.":"Micro tạm dừng ("+e.error+"), bạn bấm lại."};
nghe.onend=()=>{dang=false;$("mic").textContent="🎤 Bắt đầu nói"};nghe.start();dang=true;$("mic").textContent="■ Dừng nói";$("bao_noi").textContent="Đang nghe…"};
"""

# ---------------------------------------------------------------- Trang chung
CHUNG_THAN = """<section><div class="khung"><div class="luoi-cc">
<a class="o" href="/tien-ich/ghep-anh-thanh-pdf/"><h3>Ghép ảnh thành PDF</h3><span class="ghi">Chụp nhiều trang giấy tờ, gộp thành một tệp PDF gọn để gửi Zalo, email, nộp hồ sơ online.</span></a>
<a class="o" href="/tien-ich/anh-the-online/"><h3>Làm ảnh thẻ online</h3><span class="ghi">Tự tách nền, đổi nền xanh hoặc trắng, cỡ 3 x 4, 4 x 6 cm, ra tờ in 10 x 15 cm.</span></a>
<a class="o" href="/tien-ich/anh-sang-word/"><h3>Chuyển ảnh sang Word</h3><span class="ghi">Chụp trang chữ in, nhận chữ tiếng Việt có dấu, sửa rồi tải tệp Word.</span></a>
<a class="o" href="/tien-ich/doc-van-ban/"><h3>Đọc văn bản, nói thành chữ</h3><span class="ghi">Nghe đoạn chữ bằng giọng tiếng Việt, hoặc nói vào micro để máy gõ giúp.</span></a>
</div></div></section>"""

TRANG = [
    ('/tien-ich/', 'Tiện ích số Một chạm: công cụ giấy tờ miễn phí, có trợ lý AI',
     'Ghép ảnh thành PDF, làm ảnh thẻ, chuyển ảnh sang Word, đọc văn bản tiếng Việt miễn phí ngay trên trình duyệt. App Tiện ích số Một chạm có thêm Hỏi AI và dịch tài liệu bằng AI.',
     'Việc giấy tờ, một chạm là xong',
     'Bốn công cụ miễn phí chạy ngay trên điện thoại, máy tính, không cần cài đặt, không cần tài khoản. Ảnh và chữ của bạn không gửi đi đâu.',
     ['Miễn phí', 'Không cần tài khoản'], CHUNG_THAN,
     [('Các công cụ này có mất tiền không?', 'Không. Mọi công cụ trên trang đều miễn phí, không cần đăng ký tài khoản.'),
      ('Ảnh của tôi có bị tải lên mạng không?', 'Không. Ảnh, tệp và chữ được xử lý ngay trên trình duyệt của máy bạn; đóng trang là xóa.'),
      ('App Tiện ích số Một chạm khác trang web ở đâu?', 'App có đủ các công cụ trên, thêm trợ lý Hỏi AI (chụp giấy tờ để AI giải thích, nhờ AI viết đơn, thư) và dịch tài liệu bằng AI, dùng được cả khi không mở trình duyệt.')], '', ()),
    ('/tien-ich/ghep-anh-thanh-pdf/', 'Ghép ảnh thành PDF online miễn phí, không cần cài app',
     'Ghép nhiều ảnh chụp giấy tờ thành một tệp PDF ngay trên điện thoại hoặc máy tính: khổ A4, sắp xếp trang, nén gọn để gửi Zalo, email. Miễn phí, ảnh không tải lên mạng.',
     'Ghép ảnh thành PDF online',
     'Chọn ảnh các trang giấy tờ, xếp lại thứ tự, bấm tạo là có một tệp PDF khổ A4. Dùng để nộp hồ sơ online, gửi giấy tờ qua Zalo, email.',
     ['Miễn phí', 'Không tải ảnh lên mạng', 'A4'], PDF_THAN,
     [('Ghép ảnh thành PDF trên điện thoại thế nào?', 'Mở trang này trên điện thoại, bấm ô chọn ảnh, chọn hoặc chụp các trang, xếp thứ tự bằng nút lên, xuống rồi bấm Tạo và tải PDF. Tệp nằm trong mục Tải về.'),
      ('Ghép được bao nhiêu ảnh?', 'Không giới hạn số ảnh; máy càng yếu thì nên ghép ít hơn khoảng 40 trang mỗi lần.'),
      ('Tệp PDF có nhẹ để gửi Zalo, email không?', 'Chọn dung lượng Vừa, mỗi trang thường dưới 400 KB. Cần in rõ thì chọn Nét nhất.'),
      ('Ảnh có bị gửi lên máy chủ không?', 'Không. Trang tạo PDF ngay trên trình duyệt của máy bạn.')], PDF_JS,
     ('/tien-ich/thu-vien/jspdf.umd.min.js',)),
    ('/tien-ich/anh-the-online/', 'Làm ảnh thẻ online miễn phí: nền xanh, nền trắng, cỡ 3x4, 4x6',
     'Làm ảnh thẻ online miễn phí từ ảnh chụp điện thoại: tự tách nền, đổi nền xanh hoặc trắng, cắt cỡ 3x4, 4x6 cm, xếp tờ in 10x15 cm. Ảnh xử lý trên máy, không tải lên mạng.',
     'Làm ảnh thẻ online: nền xanh, nền trắng',
     'Chọn một ảnh chân dung chụp bằng điện thoại. Trang tự tách nền, thay nền xanh hoặc trắng, cắt đúng cỡ 3 x 4 hoặc 4 x 6 cm và xếp sẵn tờ in 10 x 15 cm.',
     ['Miễn phí', 'Tách nền tự động', '3 x 4 · 4 x 6 cm'], THE_THAN,
     [('Ảnh thẻ làm online có dùng làm căn cước, hộ chiếu được không?', 'Mỗi nơi nhận hồ sơ có yêu cầu riêng về ảnh (nền, cỡ, ánh sáng, chụp trong bao lâu). Căn cước, hộ chiếu thường chụp tại nơi làm thủ tục; bạn kiểm tra yêu cầu của nơi nộp trước khi dùng.'),
      ('Nền xanh ảnh thẻ là màu gì?', 'Trang dùng màu xanh dương nhạt hay gặp ở ảnh thẻ học sinh, hồ sơ xin việc. Cần nền trắng thì chọn Trắng.'),
      ('In ảnh thẻ 3x4 thế nào cho đúng cỡ?', 'Tải tờ in 10 x 15 cm rồi in ở tiệm ảnh, chọn in đúng cỡ không phóng to, không cắt viền; sau đó cắt theo đường kẻ mờ.'),
      ('Ảnh chân dung có bị gửi lên mạng không?', 'Không. Việc tách nền chạy ngay trên trình duyệt; lần đầu trang chỉ tải bộ tách nền về máy.')], THE_JS,
     ('/tien-ich/thu-vien/selfie/selfie_segmentation.js',)),
    ('/tien-ich/anh-sang-word/', 'Chuyển ảnh sang Word online: nhận chữ tiếng Việt có dấu miễn phí',
     'Chuyển ảnh chụp văn bản sang Word online miễn phí: nhận chữ tiếng Việt có dấu ngay trên trình duyệt, sửa trực tiếp, tải tệp .docx. Ảnh không tải lên mạng.',
     'Chuyển ảnh sang Word, nhận chữ tiếng Việt',
     'Chụp trang văn bản in, trang tự nhận chữ tiếng Việt có dấu. Bạn sửa lại cho đúng rồi tải tệp Word để soạn tiếp.',
     ['Miễn phí', 'Tiếng Việt có dấu', 'Tệp .docx'], WORD_THAN,
     [('Chuyển ảnh sang Word có giữ định dạng không?', 'Trang lấy chữ theo từng dòng, từng đoạn; bảng, cột, phông chữ của bản gốc không giữ được, bạn định dạng lại trong Word.'),
      ('Nhận chữ viết tay được không?', 'Trang nhận tốt chữ in rõ nét. Chữ viết tay, ảnh mờ, ảnh chụp nghiêng thường sai nhiều.'),
      ('Làm sao nhận chữ chính xác hơn?', 'Chụp thẳng, đủ sáng, trang giấy chiếm gần hết khung hình, không bị bóng tay; mỗi ảnh một trang.'),
      ('Ảnh có bị gửi đi đâu không?', 'Không. Việc nhận chữ chạy ngay trên trình duyệt của máy bạn.')], WORD_JS,
     ('/tien-ich/thu-vien/tess/tesseract.min.js', '/tien-ich/thu-vien/jszip.min.js')),
    ('/tien-ich/doc-van-ban/', 'Đọc văn bản thành giọng nói tiếng Việt, nói thành chữ online miễn phí',
     'Đọc văn bản tiếng Việt thành giọng nói miễn phí ngay trên trình duyệt, chỉnh tốc độ đọc; nói vào micro để chuyển giọng nói thành chữ. Không cần cài app.',
     'Đọc văn bản thành giọng nói, nói thành chữ',
     'Dán đoạn chữ để nghe đọc bằng giọng tiếng Việt, chỉnh nhanh chậm tùy ý. Hoặc bấm micro, nói, máy gõ thành chữ giúp bạn.',
     ['Miễn phí', 'Giọng tiếng Việt', 'Không cần cài đặt'], DOC_THAN,
     [('Vì sao không nghe được giọng tiếng Việt?', 'Trang dùng giọng đọc có sẵn của máy. Máy chưa có giọng tiếng Việt thì cài thêm: Android vào Giọng nói của Google, iPhone vào Cài đặt › Trợ năng › Nội dung được đọc › Giọng nói.'),
      ('Nói thành chữ dùng trên trình duyệt nào?', 'Chrome trên Android, máy tính và Safari trên iPhone bản mới. Firefox chưa hỗ trợ.'),
      ('Đọc được đoạn dài không?', 'Được. Trang tự chia đoạn dài thành câu ngắn để đọc liền mạch.'),
      ('Giọng nói của tôi có bị gửi đi không?', 'Phần đọc to chạy trên máy. Phần nói thành chữ dùng dịch vụ nhận giọng của trình duyệt (với Chrome là Google) để đổi giọng nói thành chữ.')], DOC_JS, ()),
]


def main():
    site = sys.argv[1]
    for duong, *a in TRANG:
        thu = os.path.join(site, duong.strip('/'))
        os.makedirs(thu, exist_ok=True)
        open(os.path.join(thu, 'index.html'), 'w', encoding='utf-8').write(trang(duong, *a))
        print('trang', duong)


if __name__ == '__main__':
    main()
