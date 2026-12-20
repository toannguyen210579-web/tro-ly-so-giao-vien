#!/usr/bin/env python3
"""Gom vật liệu của một dự án .oreel để chép lên ổ D máy bàn, cho app NTS Dựng Phim tự xuất (20/12/2026).

Vì sao: app dựng trên máy bàn, đọc vật liệu ở ổ D. Xưởng dựng bảng ở máy làm việc, vật liệu nằm ở máy làm việc.
Công cụ chép tệp lên máy bàn (device_commit_files) chỉ nhận tệp dưới 25 MB, mỗi lượt tối đa 50 tệp, 1.024 MB.
Công cụ này:
  - tệp vật liệu nhỏ (dưới --toi-da-mb, mặc định 24): chép nguyên vào thư mục gom, đúng đường dẫn tương đối;
  - video lớn (phim tư liệu 100–300 MB): chỉ cắt các khúc phim thật sự dùng (gộp khúc gần nhau, chừa 0,3 giây hai đầu),
    mã lại H.264 CRF 17 (rộng tối đa 1920), đặt ở <thư mục nguồn>/_cat/<tên>__<mili giây>.mp4, sửa dự án trỏ sang khúc đó;
  - ảnh lớn: đổi JPEG chất lượng 92, cạnh dài tối đa 3840;
  - tiếng lớn (phim dài bản Anh): mã lại AAC vừa dưới giới hạn;
  - cảnh "ai:<mã>" của Trạm AI: đã nằm trong kho cảnh của app trên ổ D, bỏ qua;
  - ghi dự án đã sửa <thư mục gom>/<tên>.oreel và danh-sach-chep.json (các lượt chép, mỗi lượt ≤ 50 tệp, ≤ 900 MB,
    dán thẳng vào device_commit_files).

Chạy:
  python3 -I gom_vat_lieu_len_d.py du_an.oreel <goc_may> "<goc_d>" /mnt/user-data/outputs/<ten> [--da-co liet_ke.json]
  - du_an.oreel: tệp bang_dung_sang_oreel.py vừa làm (đường dẫn trong đó là đường dẫn ổ D).
  - goc_may, goc_d: như trong bảng dựng.
  - --da-co: kết quả device_list_dir(goc_d, recursive=true) lưu thành JSON. Tệp đã có trên D (cùng tên, cùng cỡ; khúc _cat
    cùng tên) thì không chép lại. Lần xuất lại sau khi thêm vài cảnh chỉ chép phần mới.
Sau đó: chép từng lượt trong danh-sach-chep.json; chép <ten>.oreel vào hang-dung SAU CÙNG (app thấy tệp là xuất ngay).
Chép xong thì xóa thư mục gom ở máy làm việc cho nhẹ ổ.
"""
import copy
import json
import os
import shutil
import subprocess
import sys

DUOI_ANH = ('.jpg', '.jpeg', '.png', '.webp', '.bmp')
CHUA = 0.3        # giây chừa hai đầu khúc cắt
GOP = 2.0         # hai khúc cách nhau dưới chừng này giây thì gộp
GOP_TOI_DA = 8.0  # ... miễn khúc gộp không dài quá chừng này giây (tệp khúc nhỏ, dưới giới hạn)


def do(f):
    j = json.loads(subprocess.check_output(['ffprobe', '-v', 'error', '-show_entries',
                                            'format=duration:stream=codec_type,codec_name,width,height,r_frame_rate',
                                            '-of', 'json', f]))
    v = next((s for s in j.get('streams', []) if s.get('codec_type') == 'video'), None)
    try:
        dur = float(j['format'].get('duration') or 0)
    except ValueError:
        dur = 0.0
    return dur, (v or {}).get('width', 0), (v or {}).get('height', 0), (v or {}).get('codec_name', '')


def cat_video(src, a, b, ra, crf):
    os.makedirs(os.path.dirname(ra), exist_ok=True)
    subprocess.check_call(['ffmpeg', '-v', 'error', '-y', '-ss', '%.3f' % a, '-i', src, '-t', '%.3f' % (b - a), '-an',
                           '-vf', "scale='min(1920,iw)':-2:flags=lanczos", '-c:v', 'libx264', '-preset', 'veryfast',
                           '-crf', str(crf), '-pix_fmt', 'yuv420p', '-movflags', '+faststart', ra])


def main():
    args = sys.argv[1:]
    da_co_f = None
    toi_da = 24.0
    if '--da-co' in args:
        i = args.index('--da-co'); da_co_f = args[i + 1]; del args[i:i + 2]
    if '--toi-da-mb' in args:
        i = args.index('--toi-da-mb'); toi_da = float(args[i + 1]); del args[i:i + 2]
    if len(args) != 4:
        sys.exit(__doc__)
    tep_du_an, goc_may, goc_d, ra = args
    goc_d = goc_d.rstrip('\\')
    GIOI = toi_da * 1e6
    da_co = {}
    if da_co_f:
        for e in json.load(open(da_co_f, encoding='utf-8')).get('entries', []):
            if e.get('type') == 'file':
                da_co[e['name'].replace('\\', '/')] = e.get('size')

    O = json.load(open(tep_du_an, encoding='utf-8'))
    P = O['project']
    items = P['mediaLibrary']['items']
    clips_hinh = [c for t in P['timeline']['tracks'] if t['type'] == 'video' for c in t['clips']]
    clips_tieng = [c for t in P['timeline']['tracks'] if t['type'] == 'audio' for c in t['clips']]
    os.makedirs(ra, exist_ok=True)

    chep = []        # (rel, tep ở máy làm việc)
    bo_qua = 0
    them_items, bo_items = [], set()
    pre = goc_d.lower() + '\\'

    def ghi(rel, src):
        nonlocal bo_qua
        if rel in da_co and (da_co[rel] == os.path.getsize(src) or '/_cat/' in '/' + rel):
            bo_qua += 1
            return
        dst = os.path.join(ra, rel)
        if os.path.abspath(dst) != os.path.abspath(src):
            os.makedirs(os.path.dirname(dst), exist_ok=True)
            shutil.copyfile(src, dst)
        chep.append((rel, dst))

    for it in items:
        p = it['sourceFile']['path']
        if not p.lower().startswith(pre):
            continue  # cảnh AI trong kho của app, đã ở ổ D
        rel = p[len(pre):].replace('\\', '/')
        src = os.path.join(goc_may, rel)
        if not os.path.isfile(src):
            sys.exit('thieu vat lieu o may lam viec: ' + src)
        sz = os.path.getsize(src)
        if sz <= GIOI:
            ghi(rel, src)
            continue
        thu, ten = os.path.split(rel)
        goc_ten = os.path.splitext(ten)[0]
        if it['type'] == 'image' or ten.lower().endswith(DUOI_ANH):
            rel2 = (thu + '/' if thu else '') + '_cat/' + goc_ten + '.jpg'
            dst = os.path.join(ra, rel2)
            os.makedirs(os.path.dirname(dst), exist_ok=True)
            subprocess.check_call(['ffmpeg', '-v', 'error', '-y', '-i', src, '-vf',
                                   "scale='if(gt(iw,ih),min(3840,iw),-2)':'if(gt(iw,ih),-2,min(3840,ih))'", '-q:v', '2', dst])
            _, w, h, _ = do(dst)
            ni = copy.deepcopy(it)
            ni['name'] = ni['sourceFile']['name'] = os.path.basename(rel2)
            ni['sourceFile']['path'] = goc_d + '\\' + rel2.replace('/', '\\')
            ni['sourceFile']['size'] = ni['metadata']['fileSize'] = os.path.getsize(dst)
            ni['metadata'].update(width=w, height=h, codec='mjpeg')
            it.update(ni)
            ghi(rel2, dst)
            continue
        if it['type'] == 'audio' or not it['metadata'].get('hasVideo'):
            dur = it['metadata']['duration']
            br = int(min(192000, GIOI * 8 / max(dur, 1) * 0.95))
            rel2 = (thu + '/' if thu else '') + '_cat/' + goc_ten + '.m4a'
            dst = os.path.join(ra, rel2)
            os.makedirs(os.path.dirname(dst), exist_ok=True)
            subprocess.check_call(['ffmpeg', '-v', 'error', '-y', '-i', src, '-vn', '-c:a', 'aac', '-b:a', str(br), dst])
            it['name'] = it['sourceFile']['name'] = os.path.basename(rel2)
            it['sourceFile']['path'] = goc_d + '\\' + rel2.replace('/', '\\')
            it['sourceFile']['size'] = it['metadata']['fileSize'] = os.path.getsize(dst)
            ghi(rel2, dst)
            continue
        # video lớn: cắt các khúc dùng
        dung = [c for c in clips_hinh if c['mediaId'] == it['id']]
        dai = it['metadata']['duration']
        khoang = sorted((max(0.0, min(c['inPoint'], c['outPoint']) - CHUA), min(dai, max(c['inPoint'], c['outPoint']) + CHUA))
                        for c in dung)
        gop = []
        for a, b in khoang:
            if gop and a - gop[-1][1] < GOP and max(gop[-1][1], b) - gop[-1][0] <= GOP_TOI_DA:
                gop[-1][1] = max(gop[-1][1], b)
            else:
                gop.append([a, b])
        bo_items.add(it['id'])
        for a, b in gop:
            rel2 = (thu + '/' if thu else '') + '_cat/' + goc_ten + '__%07d.mp4' % round(a * 1000)
            dst = os.path.join(ra, rel2)
            if not (rel2 in da_co):
                for crf in (17, 21, 25, 28):
                    cat_video(src, a, b, dst, crf)
                    if os.path.getsize(dst) <= GIOI:
                        break
                else:
                    sys.exit('khuc %s %.1f-%.1f giay van qua %d MB: chia nho canh trong bang dung' % (rel, a, b, toi_da))
                d2, w, h, codec = do(dst)
                sz2 = os.path.getsize(dst)
            else:
                bo_qua += 1
                d2, w, h, codec, sz2 = b - a, it['metadata']['width'], it['metadata']['height'], 'h264', da_co[rel2]
            ni = copy.deepcopy(it)
            ni['id'] = it['id'] + '-%d' % round(a * 1000)
            ni['name'] = ni['sourceFile']['name'] = os.path.basename(rel2)
            ni['sourceFile']['path'] = goc_d + '\\' + rel2.replace('/', '\\')
            ni['sourceFile']['folder'] = ((thu + '/' if thu else '') + '_cat').replace('/', '\\')
            ni['sourceFile']['size'] = ni['metadata']['fileSize'] = sz2
            ni['metadata'].update(duration=round(d2, 3), width=w or it['metadata']['width'],
                                  height=h or it['metadata']['height'], codec=codec, hasAudio=False)
            them_items.append(ni)
            for c in dung:
                lo, hi = min(c['inPoint'], c['outPoint']), max(c['inPoint'], c['outPoint'])
                if lo >= a - 1e-6 and hi <= b + 1e-6:
                    c['mediaId'] = ni['id']
                    c['inPoint'] = round(c['inPoint'] - a, 4)
                    c['outPoint'] = round(c['outPoint'] - a, 4)
            if os.path.isfile(dst):
                ghi(rel2, dst)

    con_dung = {c['mediaId'] for c in clips_hinh + clips_tieng}
    P['mediaLibrary']['items'] = [x for x in items if x['id'] not in bo_items] + them_items
    thieu = con_dung - {x['id'] for x in P['mediaLibrary']['items']}
    if thieu:
        sys.exit('loi: con doan tro toi vat lieu khong co (%d)' % len(thieu))
    ten_du_an = os.path.basename(tep_du_an)
    json.dump(O, open(os.path.join(ra, ten_du_an), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)

    luot, cur, mb = [], [], 0.0
    for rel, dst in chep:
        s = os.path.getsize(dst) / 1e6
        if cur and (len(cur) >= 50 or mb + s > 900):
            luot.append(cur); cur, mb = [], 0.0
        cur.append({'devicePath': goc_d + '\\' + rel.replace('/', '\\'), 'stagedPath': os.path.abspath(dst)})
        mb += s
    if cur:
        luot.append(cur)
    json.dump({'luot': luot, 'du_an': os.path.abspath(os.path.join(ra, ten_du_an))},
              open(os.path.join(ra, 'danh-sach-chep.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    tong = sum(os.path.getsize(d) for _, d in chep) / 1e6
    print('gom xong: %d tep can chep (%.0f MB, %d luot), bo qua %d tep da co tren D, %d video lon da cat thanh %d khuc. '
          'Du an: %s' % (len(chep), tong, len(luot), bo_qua, len(bo_items), len(them_items), os.path.join(ra, ten_du_an)))


if __name__ == '__main__':
    main()
