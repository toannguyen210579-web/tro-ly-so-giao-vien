# Tạo tệp kịch bản bản đồ (JSON) cho thẻ Bản đồ của NTS Dựng Phim.
# Dữ liệu bờ biển, biên giới, sông: Natural Earth 1:50m (phạm vi công cộng),
# tải từ github.com/nvkelso/natural-earth-vector/geojson vào một thư mục rồi chạy:
#   python3 -I tao_kich_ban.py <thư mục Natural Earth> <thư mục ra>
# Mỗi kịch bản là một hàm trả về dict; số liệu, mốc thời gian lấy theo kịch bản clip đã soát.
import json, math, os, sys
from shapely.geometry import box, shape, mapping
from shapely.ops import unary_union

NE, RA = sys.argv[1], sys.argv[2]
os.makedirs(RA, exist_ok=True)


def doc(ten):
    return json.load(open(os.path.join(NE, ten + '.geojson'), encoding='utf-8'))['features']


class Chieu:
    """Phép chiếu trụ đều đơn giản: kinh độ, vĩ độ -> điểm ảnh của tấm bản đồ."""
    def __init__(self, lon0, lon1, lat0, lat1, W):
        self.lon0, self.lat1 = lon0, lat1
        self.k = math.cos(math.radians((lat0 + lat1) / 2))
        self.s = W / ((lon1 - lon0) * self.k)
        self.W = W
        self.H = round((lat1 - lat0) * self.s)
        self.khung = box(lon0 - 1, lat0 - 1, lon1 + 1, lat1 + 1)

    def p(self, lon, lat):
        return [round((lon - self.lon0) * self.k * self.s, 1), round((self.lat1 - lat) * self.s, 1)]

    def vong(self, geom):
        ra = []
        g = geom.intersection(self.khung)
        polys = [g] if g.geom_type == 'Polygon' else list(getattr(g, 'geoms', []))
        for pg in polys:
            if pg.geom_type != 'Polygon' or pg.area < 0.002:
                continue
            pg = pg.simplify(0.01)
            ra.append([self.p(x, y) for x, y in pg.exterior.coords])
        return ra

    def duong(self, geom, toi_thieu=0.05):
        g = geom.intersection(self.khung)
        lines = [g] if g.geom_type == 'LineString' else [x for x in getattr(g, 'geoms', []) if x.geom_type == 'LineString']
        return [[self.p(x, y) for x, y in ln.simplify(0.01).coords] for ln in lines if ln.length > toi_thieu]


def nen_dia_ly(ch, song_ten=None):
    dat = []
    for f in doc('ne_50m_land'):
        g = shape(f['geometry'])
        if g.intersects(ch.khung):
            dat += ch.vong(g)
    bg = []
    for f in doc('ne_50m_admin_0_boundary_lines_land'):
        g = shape(f['geometry'])
        if g.intersects(ch.khung):
            bg += ch.duong(g)
    song = []
    for f in doc('ne_50m_rivers_lake_centerlines'):
        g = shape(f['geometry'])
        if g.intersects(ch.khung) and (song_ten is None or f['properties'].get('name') in song_ten):
            song += [{'diem': d, 'rong': 2.6} for d in ch.duong(g)]
    return dat, bg, song


PHE_TBN_INCA = {'a': {'ten': 'Tây Ban Nha', 'mau': '#2f3f66'}, 'b': {'ten': 'Inca', 'mau': '#b07a1e'}}


# ---------------- 1. Đường hành quân Tumbes → San Miguel → Cajamarca (clip Inca, cảnh 26) ----------------
def inca_hanh_quan():
    ch = Chieu(-85.0, -74.0, -8.6, -2.4, 3840)
    dat, bg, song = nen_dia_ly(ch, {'Marañón', 'Marañon', 'Ucayali', 'Huallaga'})
    P = ch.p
    tumbes, san_miguel, caja = P(-80.45, -3.57), P(-80.75, -4.95), P(-78.51, -7.16)
    # đường đi phỏng theo ghi chép (gần đúng): xuôi đồng bằng ven biển về nam rồi vượt núi lên Cajamarca
    di_bien = [tumbes, P(-80.55, -4.1), P(-80.7, -4.6), san_miguel]
    vuot_nui = [san_miguel, P(-80.2, -5.25), P(-79.9, -5.7), P(-79.72, -6.15), P(-79.55, -6.6),
                P(-79.3, -6.95), P(-79.0, -7.05), P(-78.75, -7.1), caja]
    andes = [[P(-79.75, -3.6), P(-79.55, -4.6), P(-79.3, -5.6), P(-79.05, -6.6), P(-78.75, -7.6), P(-78.3, -8.5)],
             [P(-78.9, -3.4), P(-78.6, -4.5), P(-78.2, -5.6), P(-77.7, -6.7), P(-77.3, -7.8), P(-76.9, -8.5)]]
    t_ve1, t_ve2 = (2.6, 7.0), (13.2, 20.0)
    lo = [[0, *tumbes], [t_ve1[0], *tumbes], [t_ve1[1], *san_miguel], [t_ve2[0], *san_miguel]]
    L = [0]
    for a, b in zip(vuot_nui, vuot_nui[1:]):
        L.append(L[-1] + math.dist(a, b))
    for p, l in zip(vuot_nui[1:], L[1:]):
        lo.append([round(t_ve2[0] + (t_ve2[1] - t_ve2[0]) * l / L[-1], 2), *p])
    return {
        'id': 'inca-hanh-quan', 'ten': 'HÀNH QUÂN TỚI CAJAMARCA', 'phu': 'Năm 1532 · Pizarro và 168 người vượt dãy Andes',
        'thoiLuong': 24, 'the': {'W': ch.W, 'H': ch.H}, 'phe': PHE_TBN_INCA, 'coIcon': 1.7,
        'ghiChu': 'SƠ ĐỒ MINH HỌA', 'nen': {'bien': '#a9c9c7', 'dat': '#eadcb5'},
        'dat': dat, 'bienGioi': bg, 'song': song,
        'nui': [{'diem': a, 'buoc': 16, 'co': 17, 'rong': 46} for a in andes],
        'duong': [{'diem': di_bien, 'tu': t_ve1[0], 'den': t_ve1[1]}, {'diem': vuot_nui, 'tu': t_ve2[0], 'den': t_ve2[1]}],
        'diem': [
            {'ten': 'Tumbes', 'x': tumbes[0], 'y': tumbes[1], 'kieu': 'thanh', 'chu': 'phai', 'tu': 1.2},
            {'ten': 'San Miguel (gần Piura ngày nay)', 'x': san_miguel[0], 'y': san_miguel[1], 'kieu': 'lang', 'chu': 'trai', 'tu': 6.6},
            {'ten': 'Cajamarca', 'x': caja[0], 'y': caja[1], 'kieu': 'thanh', 'chu': 'phai', 'tu': 12.8},
            {'ten': 'Trại quân Inca', 'x': caja[0] + 70, 'y': caja[1] - 70, 'kieu': 'trai', 'chu': 'phai', 'co': 22, 'tu': 19.4},
        ],
        'quan': [{'phe': 'a', 'kieu': 'ky-binh', 'lo': lo, 'tu': 1.8, 'co': 1.1}],
        'nhan': [
            {'chu': 'Thái Bình Dương', 'x': P(-83.3, -6.2)[0], 'y': P(-83.3, -6.2)[1], 'tu': 0.6, 'den': 24, 'co': 36, 'kieu': 'dia-danh'},
            {'chu': 'ECUADOR', 'x': P(-78.9, -2.9)[0], 'y': P(-78.9, -2.9)[1], 'tu': 0.6, 'den': 24, 'co': 26, 'kieu': 'dia-danh'},
            {'chu': 'PERU', 'x': P(-76.6, -6.2)[0], 'y': P(-76.6, -6.2)[1], 'tu': 0.6, 'den': 24, 'co': 30, 'kieu': 'dia-danh'},
            {'chu': 'Dãy Andes', 'x': P(-78.0, -5.0)[0], 'y': P(-78.0, -5.0)[1], 'tu': 0.6, 'den': 24, 'co': 28, 'kieu': 'dia-danh', 'nghieng': 1.15},
            {'chu': 'tên nước ngày nay', 'x': P(-76.6, -6.55)[0], 'y': P(-76.6, -6.55)[1], 'tu': 0.6, 'den': 24, 'co': 18, 'kieu': 'dia-danh'},
        ],
        'mayQuay': [[0, ch.W / 2, ch.H / 2, 0.5], [2.4, ch.W / 2, ch.H / 2, 0.5], [6.5, (tumbes[0] + san_miguel[0]) / 2 + 150, (tumbes[1] + san_miguel[1]) / 2 + 120, 0.78],
                    [12.6, san_miguel[0] + 250, san_miguel[1] + 200, 0.74], [19.8, (san_miguel[0] + caja[0]) / 2 + 200, (san_miguel[1] + caja[1]) / 2 + 100, 0.66],
                    [24, caja[0] - 150, caja[1] - 120, 0.86]],
        'chuThich': [
            [0.8, 6.6, 'Năm 1532, Pizarro tới Tumbes', 'thành phố ven biển đã hoang tàn vì nội chiến'],
            [7.0, 12.8, 'Lập khu định cư San Miguel', 'để lại một số người giữ chỗ'],
            [13.2, 19.4, '168 người vượt dãy Andes', '106 lính bộ, 62 kỵ binh, 4 khẩu pháo nhỏ'],
            [19.8, 23.9, 'Chiều 15/11/1532, tới Cajamarca', 'lều trại quân Inca phủ kín sườn đồi'],
        ],
        'chuGiai': [{'kieu': 'ky-binh', 'phe': 'a', 'chu': 'Đoàn quân Pizarro'}, {'kieu': 'duong', 'phe': 'a', 'chu': 'Đường đi (gần đúng)'}],
    }


# ---------------- 2. Cuộc phục kích ở quảng trường Cajamarca (clip Inca, cảnh 34 và 39) ----------------
def cajamarca_phuc_kich():
    from shapely.geometry import Polygon, LineString
    import random
    random.seed(1532)
    W, H = 3840, 2160
    # Quảng trường hình tam giác, ba phía là dãy nhà dài có nhiều cửa mở ra quảng trường
    # (theo mô tả của người Tây Ban Nha có mặt); lối vào phía đông, hướng suối nước nóng.
    A, B, C = (1250, 640), (2650, 640), (1950, 1760)
    G = (sum(x for x, _ in (A, B, C)) / 3, sum(y for _, y in (A, B, C)) / 3)

    def day_nha(p, q, u0, u1, sau=190):
        dx, dy = q[0] - p[0], q[1] - p[1]
        L = math.hypot(dx, dy)
        ux, uy = dx / L, dy / L
        nx, ny = -uy, ux
        mx, my = (p[0] + q[0]) / 2, (p[1] + q[1]) / 2
        if (mx - G[0]) * nx + (my - G[1]) * ny < 0:
            nx, ny = -nx, -ny
        o = 26
        a0 = (p[0] + dx * u0, p[1] + dy * u0)
        a1 = (p[0] + dx * u1, p[1] + dy * u1)
        return [[round(a0[0] + nx * o), round(a0[1] + ny * o)], [round(a1[0] + nx * o), round(a1[1] + ny * o)],
                [round(a1[0] + nx * (o + sau)), round(a1[1] + ny * (o + sau))], [round(a0[0] + nx * (o + sau)), round(a0[1] + ny * (o + sau))]]

    nha_bac = day_nha(A, B, 0.06, 0.94)
    nha_tay = day_nha(C, A, 0.06, 0.94)
    nha_dong = day_nha(B, C, 0.26, 0.94)
    def tam(p):
        return [sum(x for x, _ in p) / 4, sum(y for _, y in p) / 4]
    cB, cT, cD = tam(nha_bac), tam(nha_tay), tam(nha_dong)
    giua = [G[0], G[1] + 30]
    cong = [round(B[0] + (C[0] - B[0]) * 0.13), round(B[1] + (C[1] - B[1]) * 0.13)]   # lối vào phía đông
    phao = [1950, 560]                                                               # pháo ở chỗ cao phía bắc
    ngoai = [3820, 560]
    duong_vao = [ngoai, [3300, 600], [2900, 680], cong]
    hanh_lang = LineString(duong_vao).buffer(90)
    vung_dong = [[list(map(round, xy)) for xy in hanh_lang.exterior.coords], [list(A), list(B), list(C)]]

    # nhà dân quanh quảng trường: khối nhỏ rải theo lưới, bỏ chỗ trùng quảng trường, dãy nhà, đường vào
    chiem = Polygon([A, B, C]).buffer(250).union(hanh_lang.buffer(30))
    nha_dan = []
    for gx in range(300, 3700, 170):
        for gy in range(330, 2050, 150):
            x, y = gx + random.uniform(-40, 40), gy + random.uniform(-35, 35)
            w, h = random.uniform(70, 125), random.uniform(55, 95)
            o = Polygon([(x, y), (x + w, y), (x + w, y + h), (x, y + h)])
            if o.intersects(chiem) or random.random() < 0.28:
                continue
            nha_dan.append({'diem': [[round(x), round(y)], [round(x + w), round(y)], [round(x + w), round(y + h)], [round(x), round(y + h)]], 'mau': '#cdb68b'})
    kieu_lo = [[0, *ngoai], [12.4, *ngoai], [16.6, *cong], [19.8, *giua], [36, *giua]]
    return {
        'id': 'cajamarca-phuc-kich', 'ten': 'PHỤC KÍCH Ở CAJAMARCA', 'phu': 'Chiều 16/11/1532 · quảng trường Cajamarca',
        'thoiLuong': 36, 'the': {'W': W, 'H': H}, 'phe': PHE_TBN_INCA, 'coIcon': 1.7,
        'ghiChu': 'SƠ ĐỒ MINH HỌA · KHÔNG THEO TỶ LỆ', 'nen': {'dat': '#e2d1a4'},
        'nui': [{'diem': [[0, 120], [1300, 90], [2600, 140], [3840, 100]], 'buoc': 30, 'co': 34, 'rong': 70},
                {'diem': [[60, 2120], [1800, 2140], [3800, 2110]], 'buoc': 34, 'co': 30, 'rong': 40}],
        'nha': nha_dan + [
            {'diem': [list(A), list(B), list(C)], 'mau': '#dccaa0', 'latDa': True, 'tuong': True},
            {'diem': nha_bac, 'mau': '#b08f60', 'cua': {'canh': 0, 'so': 11}},
            {'diem': nha_tay, 'mau': '#b08f60', 'cua': {'canh': 0, 'so': 11}},
            {'diem': nha_dong, 'mau': '#b08f60', 'cua': {'canh': 0, 'so': 8}},
            {'diem': [[phao[0] - 80, phao[1] - 80], [phao[0] + 80, phao[1] - 80], [phao[0] + 80, phao[1] + 80], [phao[0] - 80, phao[1] + 80]], 'mau': '#8e7350'},
        ],
        'duong': [{'diem': duong_vao, 'tu': 11.8, 'den': 16.6, 'mau': '#8a5a14', 'rong': 5}],
        'quan': [
            {'phe': 'a', 'kieu': 'ky-binh', 'lo': [[0, cB[0] - 380, cB[1]], [36, cB[0] - 380, cB[1]]], 'tu': 6.6, 'den': 24.4},
            {'phe': 'a', 'kieu': 'ky-binh', 'lo': [[0, *cT], [36, *cT]], 'tu': 7.0, 'den': 24.4},
            {'phe': 'a', 'kieu': 'ky-binh', 'lo': [[0, cD[0], cD[1] - 70], [36, cD[0], cD[1] - 70]], 'tu': 7.4, 'den': 24.4},
            {'phe': 'a', 'kieu': 'bo-binh', 'lo': [[0, cD[0], cD[1] + 80], [36, cD[0], cD[1] + 80]], 'tu': 7.8, 'den': 36},
            {'phe': 'a', 'kieu': 'phao', 'lo': [[0, *phao], [36, *phao]], 'tu': 8.2, 'den': 36},
            {'phe': 'b', 'kieu': 'dam-dong', 'so': 520, 'trongVung': vung_dong,
             'lo': [[0, *ngoai], [12.4, *ngoai], [16.6, *cong], [19.8, giua[0] + 30, giua[1] - 20], [24.6, giua[0] + 30, giua[1] - 20], [31, giua[0] - 80, giua[1] + 260]],
             'tron': [[12, 80], [16.6, 110], [19.8, 420], [24.6, 420], [31, 300]], 'tu': 11.8, 'den': 36},
            {'phe': 'b', 'kieu': 'kieu', 'lo': kieu_lo, 'tu': 12.2, 'den': 36, 'co': 1.25},
        ],
        'muiTen': [
            {'phe': 'a', 'diem': [[cB[0] - 380, cB[1] + 60], [cB[0] - 300, cB[1] + 280], [giua[0] - 130, giua[1] - 120]], 'tu': 24.6, 'den': 26.6, 'rong': 15, 'mo': 31},
            {'phe': 'a', 'diem': [[cT[0] + 60, cT[1] - 40], [cT[0] + 280, cT[1] - 20], [giua[0] - 150, giua[1] + 40]], 'tu': 24.9, 'den': 26.9, 'rong': 15, 'mo': 31},
            {'phe': 'a', 'diem': [[cD[0] - 60, cD[1] - 90], [cD[0] - 280, cD[1] - 80], [giua[0] + 150, giua[1] - 10]], 'tu': 25.2, 'den': 27.2, 'rong': 15, 'mo': 31},
        ],
        'noTung': [{'x': phao[0], 'y': phao[1] + 40, 'tu': 24.3, 'co': 1.5}],
        'khoanh': [{'x': giua[0], 'y': giua[1], 'r': 95, 'tu': 31.0, 'den': 36, 'chu': 'Atahualpa bị bắt sống'}],
        'nhan': [
            {'chu': 'Quảng trường', 'x': giua[0], 'y': giua[1] - 200, 'tu': 0.8, 'den': 12.4, 'co': 34, 'kieu': 'dia-danh'},
            {'chu': 'Dãy nhà dài', 'x': cT[0] - 40, 'y': cT[1], 'tu': 1.2, 'den': 6.6, 'co': 26, 'kieu': 'dia-danh', 'nghieng': 1.02},
            {'chu': 'Lối vào', 'x': cong[0] + 120, 'y': cong[1] + 90, 'tu': 1.6, 'den': 18, 'co': 22, 'kieu': 'ghi'},
            {'chu': 'Pháo đặt ở chỗ cao', 'x': phao[0], 'y': phao[1] + 170, 'tu': 8.4, 'den': 24, 'co': 22, 'kieu': 'ghi'},
            {'chu': 'Kỵ binh nấp trong nhà', 'x': cT[0] - 30, 'y': cT[1] + 140, 'tu': 7.2, 'den': 12.4, 'co': 22, 'kieu': 'ghi'},
            {'chu': 'Kiệu Atahualpa', 'x': giua[0] + 10, 'y': giua[1] + 120, 'tu': 15.6, 'den': 24.2, 'co': 22, 'kieu': 'ghi'},
            {'chu': 'Valverde đòi quy phục', 'x': giua[0] + 10, 'y': giua[1] - 120, 'tu': 20.2, 'den': 24.2, 'co': 22, 'kieu': 'ghi'},
            {'chu': 'Hiệu lệnh: pháo nổ', 'x': phao[0], 'y': phao[1] + 170, 'tu': 24.3, 'den': 28.5, 'co': 24, 'kieu': 'ghi', 'mau': '#ffd9a8'},
            {'chu': 'Hướng suối nước nóng, trại Inca →', 'x': 3330, 'y': 460, 'tu': 1.6, 'den': 13, 'co': 22, 'kieu': 'ghi'},
        ],
        'mayQuay': [[0, 1950, 980, 0.5], [6.0, 1950, 1000, 0.5], [11.4, 1980, 1000, 0.56], [14.8, 2450, 900, 0.6],
                    [19.8, 2000, 1080, 0.62], [24.0, 1990, 1060, 0.64], [26.0, 1980, 1060, 0.6], [31.0, 1950, 1120, 0.62], [36, 1950, 1120, 0.68]],
        'chuThich': [
            [0.8, 6.4, 'Quảng trường Cajamarca, chiều 16/11/1532', 'ba phía là dãy nhà dài, chỉ có vài lối ra hẹp'],
            [6.8, 12.0, 'Người Tây Ban Nha nấp trong các dãy nhà', 'kỵ binh chia mấy toán, pháo đặt ở chỗ cao'],
            [12.4, 19.8, 'Atahualpa tiến vào cùng năm, sáu nghìn người', 'họ tới để gặp mặt, không phải để đánh trận'],
            [20.2, 24.2, 'Thầy tu Valverde đòi Atahualpa quy phục', 'Atahualpa ném cuốn sách xuống đất'],
            [24.6, 30.6, 'Pháo nổ, kỵ binh lao ra từ các dãy nhà', 'đám đông chen nhau tìm đường thoát'],
            [31.0, 35.9, 'Atahualpa bị bắt sống', 'hàng nghìn người Inca chết, phía Tây Ban Nha không ai thiệt mạng'],
        ],
        'chuGiai': [
            {'kieu': 'ky-binh', 'phe': 'a', 'chu': 'Kỵ binh Tây Ban Nha'}, {'kieu': 'bo-binh', 'phe': 'a', 'chu': 'Lính bộ Tây Ban Nha'},
            {'kieu': 'phao', 'phe': 'a', 'chu': 'Pháo'}, {'kieu': 'kieu', 'phe': 'b', 'chu': 'Kiệu của Atahualpa'},
            {'kieu': 'dam-dong', 'phe': 'b', 'chu': 'Đoàn người Inca'}, {'kieu': 'nha', 'chu': 'Dãy nhà quanh quảng trường'},
        ],
    }


DS = [inca_hanh_quan, cajamarca_phuc_kich]
muc_luc = []
for f in DS:
    kb = f()
    kb['ten_ds'] = {'inca-hanh-quan': 'Inca 1532: hành quân tới Cajamarca', 'cajamarca-phuc-kich': 'Inca 1532: phục kích ở Cajamarca'}[kb['id']]
    json.dump(kb, open(os.path.join(RA, kb['id'] + '.json'), 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    muc_luc.append({'id': kb['id'], 'ten': f"{kb['ten_ds']} · {kb['thoiLuong']} giây", 'tep': kb['id'] + '.json'})
    print(kb['id'], os.path.getsize(os.path.join(RA, kb['id'] + '.json')), 'byte')
json.dump(muc_luc, open(os.path.join(RA, 'danh-sach.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
