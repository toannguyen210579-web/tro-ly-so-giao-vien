// Bản công cộng — nói chuyện với máy chủ của studio (Worker "nts-cong-cong", mã ở server-cong-cong/worker.js):
// AI viết kịch bản có hạn lượt mỗi máy mỗi ngày, lượt thưởng khi xem quảng cáo, khóa Pro, tìm ảnh Openverse.
// Mã máy là một chuỗi ngẫu nhiên lưu ở máy người dùng, không gắn với tên, email.
// Mã riêng của Nguyen Toan Studio (NTS Dựng Phim), không thuộc OpenReel.

import type { KichBanTuDong } from "./kich-ban";
import { tuKhoaTho } from "./kich-ban";

/** Địa chỉ mặc định khi Worker đã chạy; đổi được bằng localStorage "nts-may-chu" (để thử). */
const MAC_DINH = "https://nts-cong-cong.nguyentoanstudio.com";

const docKho = (k: string): string => {
  try {
    return localStorage.getItem(k) ?? "";
  } catch {
    return "";
  }
};
const ghiKho = (k: string, v: string) => {
  try {
    localStorage.setItem(k, v);
  } catch {
    /* trình duyệt chặn lưu: dùng trong phiên */
  }
};

export function diaChiMayChu(): string {
  return (docKho("nts-may-chu") || MAC_DINH).replace(/\/+$/, "");
}

let maTam = "";
/** Mã máy ngẫu nhiên, tạo một lần. */
export function maMay(): string {
  let m = docKho("nts-ma-may");
  if (!/^[a-z0-9-]{16,64}$/i.test(m)) {
    m = maTam || (crypto.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 14)}`);
    maTam = m;
    ghiKho("nts-ma-may", m);
  }
  return m;
}

export const khoaPro = () => docKho("nts-khoa-pro");
export const datKhoaPro = (k: string) => ghiKho("nts-khoa-pro", k.trim());

export interface Luot {
  con: number;
  mienPhi: number;
  daDung: number;
  thuong: number;
  thuongCon: number;
  coQuangCao: boolean;
  pro: boolean;
}

/** Lỗi hết lượt: giao diện hiện hộp "Xem quảng cáo, thêm lượt" / "Nâng Pro". */
export class HetLuot extends Error {
  constructor(public luot: Luot) {
    super("Hôm nay đã dùng hết lượt AI viết kịch bản miễn phí.");
    this.name = "HetLuot";
  }
}

export async function layLuot(signal?: AbortSignal): Promise<Luot | null> {
  try {
    const u = new URL(`${diaChiMayChu()}/luot`);
    u.searchParams.set("may", maMay());
    const p = khoaPro();
    if (p) u.searchParams.set("pro", p);
    const r = await fetch(u, { signal });
    return r.ok ? ((await r.json()) as Luot) : null;
  } catch {
    return null;
  }
}

/** AI của studio viết kịch bản từ một dòng chủ đề (không cần khóa riêng). */
export async function vietKichBanMayChu(
  chuDe: string,
  phut: number,
  khung: "ngang" | "doc",
  signal?: AbortSignal,
): Promise<KichBanTuDong & { luot?: Luot }> {
  let r: Response;
  try {
    r = await fetch(`${diaChiMayChu()}/kich-ban`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ may: maMay(), chuDe, phut, khung, pro: khoaPro() || undefined }),
      signal,
    });
  } catch (e) {
    if ((e as Error).name === "AbortError") throw e;
    throw new Error("Chưa nối được máy chủ viết kịch bản. Kiểm tra mạng, hoặc dán sẵn kịch bản, hoặc dán khóa Gemini riêng.");
  }
  const j = (await r.json().catch(() => ({}))) as {
    loi?: string;
    lyDo?: string;
    luot?: Luot;
    tieuDe?: string;
    canh?: Array<{ loi: string; tuKhoa: string; loai: "kho" | "ban-do" | "ai" }>;
  };
  if (r.status === 429 && j.loi === "het-luot" && j.luot) throw new HetLuot(j.luot);
  if (r.status === 422) throw new Error(`AI không viết chủ đề này: ${j.lyDo ?? "không phù hợp"}.`);
  if (!r.ok || !j.canh?.length) throw new Error(j.loi ? `Máy chủ: ${j.loi}.` : `Máy chủ lỗi ${r.status}.`);
  return {
    tieuDe: j.tieuDe || chuDe,
    nguon: "de-tai",
    canh: j.canh.map((c) => ({ loi: c.loi, tuKhoa: c.tuKhoa, tuKhoaViet: tuKhoaTho(c.loi), loai: c.loai, uocGiay: 0 })),
    luot: j.luot,
  };
}

/** Nhận một lượt thưởng bằng phiếu trang xem quảng cáo trả về. */
export async function nhanLuotThuong(phieu: string): Promise<void> {
  const r = await fetch(`${diaChiMayChu()}/thuong`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ may: maMay(), phieu }),
  });
  if (!r.ok) {
    const j = (await r.json().catch(() => ({}))) as { loi?: string };
    throw new Error(j.loi ?? `lỗi ${r.status}`);
  }
}

/** Trang xem quảng cáo nhận lượt (mở ở trình duyệt; bản Windows không chạy quảng cáo trong app). */
export const trangXemQuangCao = () => `https://nguyentoanstudio.com/dung-phim/them-luot?may=${encodeURIComponent(maMay())}`;
export const trangPro = () => `https://nguyentoanstudio.com/dung-phim/pro?may=${encodeURIComponent(maMay())}`;
