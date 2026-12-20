// Máy vẽ bản đồ ẩn (20/12/2026): app mở một cửa sổ ẩn ở địa chỉ #/nts-ban-do khi xưởng thả việc {"loai": "ban-do"} vào
// thư mục viec\. Trang này lấy việc từ phần lõi, vẽ từng khung bằng đúng bộ vẽ của thẻ Bản đồ (kịch bản JSON hoặc mẫu
// Bạch Đằng), mã hóa MP4 bằng WebCodecs rồi trả tệp về phần lõi ghi ra ổ D. Không hiện gì, không đụng dự án đang mở.
// Mã riêng của Nguyen Toan Studio (NTS Dựng Phim), không thuộc OpenReel.
import { MAC_DINH_BACH_DANG, taiBachDang, veBachDang, type TuyChonBachDang } from "./ban-do/bach-dang";
import { FPS, SH, SW, kiemKichBan, napPhong, veKichBan } from "./ban-do/kich-ban";
import { xuatPhimBanDo, type MauBanDo } from "./ban-do/xuat-phim";

const BASE = "/nts/ban-do/";

interface ViecVe {
  /** Kịch bản bản đồ (JSON như tệp trong kich-ban/). */
  kichBan?: unknown;
  /** "bach-dang", hoặc mã một kịch bản có sẵn trong kich-ban/danh-sach.json. */
  mau?: string;
  /** Chữ thay cho mẫu: {ten, phu, caps}. */
  chu?: Partial<TuyChonBachDang> & { chuThich?: Array<[number, number, string, string]> };
}

interface CauBanDo {
  lay(): Promise<ViecVe | null>;
  tienDo(khung: number, tong: number): void;
  xong(du: Uint8Array): Promise<void>;
  loi(chu: string): Promise<void>;
}

async function taoMau(v: ViecVe): Promise<MauBanDo> {
  await napPhong(BASE);
  if (v.mau === "bach-dang") {
    const info = await taiBachDang(BASE);
    const chu: TuyChonBachDang = {
      ten: v.chu?.ten ?? MAC_DINH_BACH_DANG.ten,
      phu: v.chu?.phu ?? MAC_DINH_BACH_DANG.phu,
      caps: v.chu?.caps ?? MAC_DINH_BACH_DANG.caps,
    };
    return { W: info.W, H: info.H, FPS: info.FPS, DUR: info.DUR, ve: (c2d, t) => veBachDang(c2d, t, chu) };
  }
  let goc = v.kichBan;
  if (!goc && v.mau) {
    const r = await fetch(`${BASE}kich-ban/danh-sach.json`);
    const ds = r.ok ? ((await r.json()) as Array<{ id: string; tep: string }>) : [];
    const muc = ds.find((m) => m.id === v.mau);
    if (!muc) throw new Error(`không có mẫu bản đồ "${v.mau}" (có: bach-dang, ${ds.map((m) => m.id).join(", ")})`);
    goc = await (await fetch(`${BASE}kich-ban/${muc.tep}`)).json();
  }
  if (!goc) throw new Error("việc bản đồ cần kich_ban (kịch bản JSON), tep (tệp kịch bản) hoặc mau");
  const kb = kiemKichBan(goc);
  if (v.chu?.ten) kb.ten = v.chu.ten;
  if (v.chu?.phu) kb.phu = v.chu.phu;
  const cap = v.chu?.chuThich ?? v.chu?.caps;
  if (cap) kb.chuThich = cap;
  return { W: SW, H: SH, FPS, DUR: kb.thoiLuong, ve: (c2d, t) => veKichBan(c2d, kb, t) };
}

/** Chạy trong cửa sổ ẩn #/nts-ban-do. */
export async function chayMayVeBanDo(): Promise<void> {
  const cau = (window as unknown as { ntsBanDo?: CauBanDo }).ntsBanDo;
  if (!cau) return;
  try {
    const v = await cau.lay();
    if (!v) throw new Error("không có việc bản đồ cho cửa sổ này");
    const mau = await taoMau(v);
    let lan = 0;
    const tep = await xuatPhimBanDo(mau, "ban-do.mp4", (td) => {
      if (td.khung - lan >= 30 || td.khung === td.tong) {
        lan = td.khung;
        cau.tienDo(td.khung, td.tong);
      }
    });
    await cau.xong(new Uint8Array(await tep.arrayBuffer()));
  } catch (e) {
    await cau.loi(String((e as Error)?.message ?? e));
  }
}
