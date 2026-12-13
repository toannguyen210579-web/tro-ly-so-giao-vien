#!/usr/bin/env python3
"""Đổi BẢNG DỰNG của xưởng phim thành tệp dự án .oreel của app NTS Dựng Phim (nền OpenReel desktop).

App trên máy bàn có thư mục theo dõi để xuất: thả tệp .oreel vào đó thì app tự mở dự án, xuất MP4
vào thư mục ra. Công cụ này chỉ soạn tệp dự án; vật liệu (video, tiếng) phải nằm sẵn trên ổ D của máy bàn.

Chạy:  python3 -I bang_dung_sang_oreel.py bang_dung.json ra.oreel

BẢNG DỰNG (JSON):
{
  "ten": "ca-phe-ban1",                 # tên dự án, tên phim ra
  "rong": 1920, "cao": 1080, "fps": 30,
  "goc_may": "/home/claude/kenh-lich-su/clip-05-ca-phe",   # nơi có bản sao vật liệu ở máy làm việc (để đo độ dài)
  "goc_d": "D:\\VIET NAM TIEU DIEM\\CLip\\lich-su\\clip-05-ca-phe",  # cùng vật liệu trên máy bàn
  "tieng": "dung/tieng_ban1.m4a",         # tiếng đã trộn sẵn (giọng + nhạc, -14 LUFS), đặt từ giây 0
  "canh": [                              # mỗi cảnh: mốc trên phim (giây) và các đoạn nguồn nối nhau
    {"so": 1, "t0": 0.0, "t1": 12.4,
     "doan": [ {"tep": "ai/ai01.mp4", "ss": 0, "n": 7.9, "ai": true},
               {"tep": "kho/px63253.mp4", "ss": 0} ]}
  ],
  "phu_de": [ {"t0": 0.05, "t1": 3.2, "chu": "..."} ],      # mốc trên phim, giây
  "chu": [ {"t0": 30.0, "t1": 34.5, "chu": "CHƯƠNG 2", "kieu": "chuong-so"},
           {"t0": 30.0, "t1": 34.5, "chu": "Đế chế trên dãy Andes", "kieu": "chuong-ten"} ],
  "nhan_ai": "Cảnh minh họa tạo bằng AI"
}
Đoạn nguồn giống công cụ cũ (claude/cong-cu-dung-phim-tu-edl.py): ss = giây bắt đầu ở nguồn; n = số giây ra
(bỏ trống = lấp phần còn lại của cảnh; mỗi cảnh tối đa một đoạn bỏ trống); sp = tốc độ; ee = giây cuối nguồn
(dùng với fit, hold); fit = co giãn [ss, ee] cho vừa n; hold = hết nguồn thì giữ khung cuối; pp = xuôi rồi ngược;
rev = phát ngược; crop = [tâm x, tâm y, phóng] (0..1); ai = cảnh tạo bằng AI (gắn nhãn).
Kiểu chữ: tit-nho, tit-lon, tit-phu, chuong-so, chuong-ten, the, the-phu (vị trí, cỡ chữ đặt sẵn dưới đây).

CẢNH AI TỪ TRẠM AI CỦA APP (13/12/2026): "tep": "ai:<mã cảnh>" lấy video app đã nhận vào kho cảnh
(D:\\VIET NAM TIEU DIEM\\APP NTS DUNG PHIM\\canh-ai), bản đã chọn hoặc bản mới nhất. Cần thêm khóa
"kho_canh_may": thư mục ở máy làm việc có bản sao các tệp canh-ai\\canh\\<mã>.json (chỉ cần JSON, không cần chép video:
độ dài, cỡ khung, cỡ tệp đã ghi sẵn trong JSON). Đoạn "ai:" tự gắn nhãn AI dù không ghi "ai": true.
"""
import json, os, subprocess, sys, time, uuid

SCHEMA_VERSION = "1.2.0"
READER_VERSION = "1.3.0"


def ntpath_dir(p):
    """Thư mục chứa của một đường dẫn Windows (D:\\a\\b.mp4 -> D:\\a)."""
    return p.replace('/', '\\').rsplit('\\', 1)[0]


def uid():
    return str(uuid.uuid4())


_meta = {}


def do_tep(f):
    """Đo tệp ở máy làm việc: độ dài, cỡ khung, có tiếng không."""
    if f in _meta:
        return _meta[f]
    out = subprocess.check_output(['ffprobe', '-v', 'error', '-show_entries',
                                   'format=duration:stream=codec_type,codec_name,width,height,r_frame_rate,sample_rate,channels',
                                   '-of', 'json', f])
    j = json.loads(out)
    dur = float(j['format']['duration'])
    v = next((s for s in j.get('streams', []) if s.get('codec_type') == 'video'), None)
    a = next((s for s in j.get('streams', []) if s.get('codec_type') == 'audio'), None)
    fr = 30.0
    if v and v.get('r_frame_rate') and v['r_frame_rate'] != '0/0':
        p, q = v['r_frame_rate'].split('/')
        fr = round(float(p) / float(q), 3)
    st = os.stat(f)
    _meta[f] = dict(duration=dur, width=v['width'] if v else 0, height=v['height'] if v else 0, frameRate=fr,
                    codec=(v or a or {}).get('codec_name', ''), sampleRate=int(a['sample_rate']) if a else 48000,
                    channels=a.get('channels', 2) if a else 2, fileSize=st.st_size, hasVideo=bool(v), hasAudio=bool(a),
                    mtime=int(st.st_mtime * 1000))
    return _meta[f]


def doc_canh_ai(kho, ma):
    """Bản video sẽ dựng của cảnh <ma> trong kho cảnh AI của app (JSON do app ghi)."""
    f = os.path.join(kho, 'canh', ma + '.json')
    if not os.path.isfile(f):
        f = os.path.join(kho, ma + '.json')
    j = json.load(open(f, encoding='utf-8-sig'))
    kq = j.get('ketQua') or []
    k = next((x for x in kq if x.get('tep') == j.get('chon')), None) or (kq[-1] if kq else None)
    if not k:
        sys.exit('canh AI %s chua co video (trang thai %s)' % (ma, j.get('trangThai')))
    return k


def bien_doi(crop, w, h):
    pos = {'x': 0, 'y': 0}
    sc = 1.0
    if crop:
        cx, cy, z = crop
        sc = float(z)
        # đưa điểm (cx, cy) của khung về giữa, không để lộ mép đen
        lim_x = (sc - 1) * w / 2
        lim_y = (sc - 1) * h / 2
        pos = {'x': max(-lim_x, min(lim_x, (0.5 - cx) * w * sc)), 'y': max(-lim_y, min(lim_y, (0.5 - cy) * h * sc))}
    return {'position': pos, 'scale': {'x': sc, 'y': sc}, 'rotation': 0, 'anchor': {'x': 0.5, 'y': 0.5}, 'opacity': 1}


KIEU_CHU = {
    # cỡ chữ (px trên khung 1080), độ đậm, màu, vị trí (0..1)
    'tit-nho': (34, 'bold', '#F0C860', 0.5, 0.37),
    'tit-lon': (118, 'bold', '#FFFFFF', 0.5, 0.5),
    'tit-phu': (40, 'normal', '#E8E8E8', 0.5, 0.62),
    'chuong-so': (30, 'bold', '#F0C860', 0.5, 0.075),
    'chuong-ten': (54, 'bold', '#FFFFFF', 0.5, 0.14),
    'the': (86, 'bold', '#FFFFFF', 0.5, 0.435),
    'the-phu': (40, 'normal', '#E0E0E0', 0.5, 0.537),
    'nhan-ai': (30, 'normal', '#FFFFFF', 0.86, 0.06),  # 12/12: chữ to hơn, nền tối mờ để đọc được trên hình sáng
}


def chu_clip(track_id, t0, t1, text, kieu):
    size, weight, color, x, y = KIEU_CHU[kieu]
    return {
        'id': uid(), 'trackId': track_id, 'startTime': round(t0, 3), 'duration': round(t1 - t0, 3), 'text': text,
        'style': {'fontFamily': 'Inter', 'fontSize': size, 'fontWeight': weight, 'fontStyle': 'normal', 'color': color,
                  'strokeColor': '#101010', 'strokeWidth': 3 if size >= 40 else 2, 'textAlign': 'center',
                  'verticalAlign': 'middle', 'lineHeight': 1.2, 'letterSpacing': 0,
                  **({'backgroundBox': {'color': 'rgba(0,0,0,0.55)', 'paddingX': 14, 'paddingY': 6, 'radius': 6}}
                     if kieu == 'nhan-ai' else {})},
        'transform': {'position': {'x': x, 'y': y}, 'scale': {'x': 1, 'y': 1}, 'rotation': 0,
                      'anchor': {'x': 0.5, 'y': 0.5}, 'opacity': 1},
        'keyframes': [],
    }


def main(vao, ra):
    B = json.load(open(vao, encoding='utf-8'))
    W, H, FPS = B.get('rong', 1920), B.get('cao', 1080), B.get('fps', 30)
    goc_may, goc_d = B['goc_may'], B['goc_d'].rstrip('\\')
    now = int(time.time() * 1000)
    media = {}

    kho_ai = B.get('kho_canh_may', '')

    def do_nguon(rel):
        """Số đo nguồn và đường dẫn trên ổ D: tệp vật liệu thường, hoặc cảnh AI 'ai:<mã>' trong kho cảnh của app."""
        if rel.startswith('ai:'):
            if not kho_ai:
                sys.exit('bang dung dung "ai:" thi phai co "kho_canh_may"')
            k = doc_canh_ai(kho_ai, rel[3:])
            d_path = k['tep']
            m = dict(duration=float(k['giay']), width=int(k['rong']), height=int(k['cao']), frameRate=float(k.get('fps') or 30),
                     codec='h264', sampleRate=48000, channels=2, fileSize=int(k.get('byte') or 0), hasVideo=True,
                     hasAudio=bool(k.get('coTieng')), mtime=int(k.get('sua') or 0))
            return m, d_path, ntpath_dir(d_path)
        return do_tep(os.path.join(goc_may, rel)), goc_d + '\\' + rel.replace('/', '\\'), os.path.dirname(rel).replace('/', '\\')

    def media_id(rel, kind):
        if rel in media:
            return media[rel]['id']
        m, d_path, thu = do_nguon(rel)
        mid = uid()
        ten = d_path.replace('/', '\\').split('\\')[-1]
        media[rel] = {
            'id': mid, 'name': ten, 'type': kind, 'fileHandle': None, 'blob': None, 'thumbnailUrl': None,
            'waveformData': None,
            'metadata': {k: m[k] for k in ('duration', 'width', 'height', 'frameRate', 'codec', 'sampleRate',
                                            'channels', 'fileSize', 'hasVideo', 'hasAudio')},
            'sourceFile': {'name': ten, 'size': m['fileSize'], 'lastModified': m['mtime'],
                           'path': d_path, 'folder': thu},
            'importedAt': now, 'isPlaceholder': True,
        }
        return mid

    t_hinh, t_tieng, t_chu = uid(), uid(), uid()
    clips, chu, canh_bao = [], [], []
    tong_ai = 0.0

    def them_doan(rel, start, out_len, ss, sp, rev, crop, ai):
        mid = media_id(rel, 'video')
        src_len = out_len * sp
        c = {'id': uid(), 'mediaId': mid, 'trackId': t_hinh, 'startTime': round(start, 4), 'duration': round(out_len, 4),
             'inPoint': round(ss, 4), 'outPoint': round(ss + src_len, 4), 'effects': [], 'audioEffects': [],
             'transform': bien_doi(crop, W, H), 'volume': 0, 'keyframes': [], 'speed': round(sp, 5)}
        if rev:
            c['reversed'] = True
        clips.append(c)

    for cn in B['canh']:
        t0, t1 = cn['t0'], cn['t1']
        N = t1 - t0
        segs = cn['doan']
        cho = [s.get('n') for s in segs]
        con = N - sum(x for x in cho if x)
        if sum(1 for x in cho if not x) > 1:
            sys.exit('canh %s: qua mot doan bo trong n' % cn['so'])
        lens = [x if x else con for x in cho]
        if all(cho):
            lens[-1] += N - sum(lens)
        t = t0
        for s, L in zip(segs, lens):
            if L <= 0.02:
                canh_bao.append('canh %s: doan %s qua ngan, bo' % (cn['so'], s['tep']))
                continue
            rel = s['tep']
            D = do_nguon(rel)[0]['duration']
            ss = float(s.get('ss', 0))
            ee = s.get('ee')
            sp = float(s.get('sp', 1.0))
            avail = (ee if ee else D) - ss
            crop, ai, rev = s.get('crop'), bool(s.get('ai')) or rel.startswith('ai:'), bool(s.get('rev'))
            if s.get('fit'):
                them_doan(rel, t, L, ss, avail / L, rev, crop, ai)
            elif s.get('pp'):
                half = L / 2
                sp2 = min(max(avail / half, 0.45), 1.3)
                them_doan(rel, t, half, ss, sp2, False, crop, ai)
                them_doan(rel, t + half, L - half, ss, sp2 * (L - half) / half, True, crop, ai)
            else:
                need = L * sp
                if need <= avail + 0.02:
                    them_doan(rel, t, L, ss, sp, rev, crop, ai)
                else:
                    # nguồn thiếu: phát hết phần có, rồi giữ gần như đứng khung cuối (đoạn 0,1 giây phát rất chậm)
                    play = max(avail - 0.1, 0.05) / sp
                    them_doan(rel, t, play, ss, sp, rev, crop, ai)
                    rest = L - play
                    them_doan(rel, t + play, rest, ss + avail - 0.1, 0.1 / rest, rev, crop, ai)
                    if not s.get('hold'):
                        canh_bao.append('canh %s: nguon %s thieu %.1fs, da giu khung cuoi' % (cn['so'], rel, need - avail))
            if ai:
                chu.append(chu_clip(t_chu, t + 0.1, t + L - 0.05, B.get('nhan_ai', 'Cảnh minh họa tạo bằng AI'), 'nhan-ai'))
                tong_ai += L
            t += L

    for c in B.get('chu', []):
        chu.append(chu_clip(t_chu, c['t0'], c['t1'], c['chu'], c['kieu']))

    tong = max(cn['t1'] for cn in B['canh'])
    am = []
    if B.get('tieng'):
        mid = media_id(B['tieng'], 'audio')
        D = do_tep(os.path.join(goc_may, B['tieng']))['duration']
        L = min(D, tong)
        am.append({'id': uid(), 'mediaId': mid, 'trackId': t_tieng, 'startTime': 0, 'duration': round(L, 4),
                   'inPoint': 0, 'outPoint': round(L, 4), 'effects': [], 'audioEffects': [],
                   'transform': bien_doi(None, W, H), 'volume': 1, 'keyframes': [], 'speed': 1})

    sub_style = {'fontFamily': 'Inter', 'fontSize': 44, 'color': '#FFFFFF', 'backgroundColor': 'rgba(0,0,0,0)',
                 'position': 'bottom', 'strokeColor': '#101010', 'strokeWidth': 3, 'shadowColor': 'rgba(0,0,0,0.6)',
                 'shadowBlur': 4, 'shadowOffsetX': 0, 'shadowOffsetY': 2, 'safeMargin': 0.06}
    subs = [{'id': uid(), 'text': p['chu'], 'startTime': round(p['t0'], 3), 'endTime': round(p['t1'], 3),
             'style': sub_style, 'language': B.get('ngon_ngu', 'vi')} for p in B.get('phu_de', [])]

    def track(tid, ten, kind, cl):
        return {'id': tid, 'name': ten, 'type': kind, 'role': 'general', 'mode': 'standard', 'clips': cl,
                'transitions': [], 'locked': False, 'hidden': False, 'muted': False, 'solo': False}

    settings = {'width': W, 'height': H, 'frameRate': FPS, 'sampleRate': 48000, 'channels': 2}
    timeline = {'tracks': [track(t_chu, 'Chữ', 'text', []), track(t_hinh, 'Hình', 'video', clips),
                           track(t_tieng, 'Tiếng', 'audio', am)],
                'subtitles': subs, 'duration': round(tong, 3), 'markers': []}
    project = {'id': uid(), 'name': B['ten'], 'createdAt': now, 'modifiedAt': now, 'settings': settings,
               'mediaLibrary': {'items': list(media.values())}, 'timeline': timeline, 'textClips': chu}
    out = {'version': SCHEMA_VERSION, 'minimumReaderVersion': READER_VERSION, 'capabilities': [], 'project': project}
    json.dump(out, open(ra, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    for c in canh_bao:
        print('CANH BAO', c)
    print('xong %s: %d canh, %d doan hinh, %d dong chu, %d phu de, %.1f giay, AI %.1f giay (%.0f%%)' % (
        ra, len(B['canh']), len(clips), len(chu), len(subs), tong, tong_ai, 100 * tong_ai / max(tong, 1)))


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
