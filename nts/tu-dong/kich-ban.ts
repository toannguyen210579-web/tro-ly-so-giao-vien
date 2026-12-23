// Bản công cộng — lõi "kịch bản thành bảng dựng".
// Người dùng dán kịch bản (hoặc chỉ gõ một dòng chủ đề); app tự chia cảnh, rút từ khóa tìm hình,
// nhận ra tên chương, đánh dấu cảnh cần bản đồ hay cảnh AI. Chạy được KHÔNG CẦN khóa AI
// (chia theo đoạn, câu và từ khóa thô); có khóa Gemini thì làm kỹ hơn.
// Mã riêng của Nguyen Toan Studio (NTS Dựng Phim), không thuộc OpenReel.

import { tachCau, soTieng } from "../giong-viet";
import { goiGemini, docJson, type LoaiCanh } from "../phim-de-tai";

export interface CanhTuDong {
  /** Lời đọc của cảnh (1–3 câu). */
  loi: string;
  /** Từ khóa tiếng Anh để tìm hình (2–4 từ). */
  tuKhoa: string;
  /** Từ khóa tiếng Việt (để tìm trong thư viện ảnh người dùng). */
  tuKhoaViet: string;
  loai: LoaiCanh;
  /** Tên chương nếu cảnh này mở một chương mới. */
  chuong?: string;
  /** Cảnh được chọn làm "tình huống đắt nhất" đưa lên mở đầu. */
  moDau?: boolean;
  /** Thời lượng ước (giây) theo số tiếng. */
  uocGiay: number;
}

export interface KichBanTuDong {
  tieuDe: string;
  canh: CanhTuDong[];
  /** Nguồn: "dan" = người dùng dán kịch bản; "de-tai" = app soạn từ một dòng chủ đề. */
  nguon: "dan" | "de-tai";
}

/** Dòng ngắn, không dấu chấm cuối, đứng một mình: coi là tên chương. */
export function laTenChuong(dong: string): boolean {
  const s = dong.trim();
  if (!s || s.length > 60) return false;
  if (/[.!?…:;,]$/.test(s)) return false;
  if (/^(chương|phần|part|chapter)\s*\d+/i.test(s)) return true;
  // dòng ngắn 2–8 chữ, không phải câu kể (không có động từ nối thường gặp)
  const tu = s.split(/\s+/);
  if (tu.length < 2 || tu.length > 8) return false;
  return !/\b(là|đã|đang|sẽ|có|được|bị|của|và|với|cho|từ|trong|khi)\b/i.test(s) || /^[A-ZÀ-Ỹ0-9 ,'’"-]+$/.test(s);
}

/** Dòng gạch đầu dòng "- Bản đồ: ..." hoặc "[bản đồ]" trong kịch bản: người dùng tự chỉ loại cảnh. */
function docLoaiTuDanhDau(loi: string): { loi: string; loai?: LoaiCanh } {
  const m = loi.match(/^\s*[\[(]\s*(bản đồ|ban do|map|ai|cảnh ai|canh ai|kho|video)\s*[\])]\s*/i);
  if (!m) return { loi };
  const nhan = m[1].toLowerCase();
  const loai: LoaiCanh = /bản đồ|ban do|map/.test(nhan) ? "ban-do" : /ai/.test(nhan) ? "ai" : "kho";
  return { loi: loi.slice(m[0].length).trim(), loai };
}

const TU_DUNG = new Set(
  "và với của là có được bị đã đang sẽ những các một hai ba bốn năm sáu bảy tám chín mười này đó kia khi thì mà để cho từ trong ngoài trên dưới về đến tới ra vào lại cũng rất quá nhiều ít hơn nhất không chưa còn đều vẫn nên vì do bởi nếu như theo tại ở người ta họ chúng tôi anh chị em ông bà".split(/\s+/),
);

/**
 * Các bậc từ khóa tiếng Việt để tìm hình, hẹp trước rộng sau: hai tên riêng gộp, từng tên riêng, rồi từ khóa thô.
 * Kho ảnh khớp mọi từ nên một chuỗi dài gần như không ra gì (thử 23/12/2026).
 */
export function bacTuKhoa(loi: string): string[] {
  const ten = (loi.match(/(?<!\p{L})\p{Lu}\p{Ll}+(?:\s+\p{Lu}\p{Ll}+){0,3}/gu) ?? []).filter(
    (t, i) => !(i === 0 && loi.startsWith(t) && !t.includes(" ")),
  );
  const rieng = [...new Set(ten)].slice(0, 3);
  return [...new Set([rieng.slice(0, 2).join(" "), ...rieng, tuKhoaTho(loi)])].filter(Boolean);
}

/** Từ khóa thô tiếng Việt: các cụm viết hoa (tên riêng) và danh từ dài, bỏ từ dừng. */
export function tuKhoaTho(loi: string): string {
  // cụm chữ viết hoa liền nhau (tên riêng); dùng \p{Lu} vì chữ Việt có dấu nằm ngoài khoảng A-Z
  const tenRieng = loi.match(/(?<!\p{L})\p{Lu}\p{Ll}+(?:\s+\p{Lu}\p{Ll}+){0,3}/gu) ?? [];
  const tu = loi
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter((w) => w.length > 2 && !TU_DUNG.has(w) && !/^\d+$/.test(w));
  const dem = new Map<string, number>();
  for (const w of tu) dem.set(w, (dem.get(w) ?? 0) + 1);
  const thuong = [...dem.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([w]) => w);
  // bỏ tên riêng ở đầu câu nếu chỉ là chữ hoa đầu câu
  const ten = tenRieng.filter((t, i) => !(i === 0 && loi.startsWith(t) && !t.includes(" "))).slice(0, 2);
  return [...ten, ...thuong].join(" ").trim();
}

/**
 * Chia kịch bản dán vào thành cảnh, không cần AI:
 * mỗi đoạn văn là một nhóm; đoạn dài chia theo câu, mỗi cảnh 1–3 câu, nhắm 6–12 giây đọc.
 */
export function chiaCanhTho(kichBan: string): KichBanTuDong {
  const dong = kichBan.replace(/\r/g, "").split("\n");
  const canh: CanhTuDong[] = [];
  let chuongCho: string | undefined;
  let tieuDe = "";
  let doan: string[] = [];

  const xa = () => {
    const vanBan = doan.join(" ").trim();
    doan = [];
    if (!vanBan) return;
    const { loi: loiSach, loai } = docLoaiTuDanhDau(vanBan);
    const cau = tachCau(loiSach);
    let nhom: string[] = [];
    let giay = 0;
    const day = () => {
      if (!nhom.length) return;
      const loi = nhom.join(" ");
      canh.push({
        loi,
        tuKhoa: "",
        tuKhoaViet: tuKhoaTho(loi),
        loai: loai ?? "kho",
        chuong: chuongCho,
        uocGiay: Math.round((soTieng(loi) / 3.2) * 10) / 10,
      });
      chuongCho = undefined;
      nhom = [];
      giay = 0;
    };
    for (const c of cau) {
      const g = soTieng(c) / 3.2;
      if (nhom.length && (giay + g > 12 || nhom.length >= 3)) day();
      nhom.push(c);
      giay += g;
    }
    day();
  };

  for (const d of dong) {
    const s = d.trim();
    if (!s) {
      xa();
      continue;
    }
    if (!tieuDe && !canh.length && !doan.length && laTenChuong(s) && s.length <= 80) {
      tieuDe = s;
      continue;
    }
    if (laTenChuong(s) && !doan.length) {
      xa();
      chuongCho = s.replace(/^(chương|phần|part|chapter)\s*\d+\s*[:.-]?\s*/i, "").trim() || s;
      continue;
    }
    doan.push(s);
  }
  xa();
  // cảnh "đắt nhất" mặc định: cảnh có nhiều con số hoặc dấu chấm than nhất, không phải cảnh đầu
  let tot = -1;
  let diem = 0;
  canh.forEach((c, i) => {
    if (i === 0) return;
    const d = (c.loi.match(/\d/g)?.length ?? 0) + (c.loi.match(/[!?]/g)?.length ?? 0) * 2;
    if (d > diem) {
      diem = d;
      tot = i;
    }
  });
  if (tot > 0 && canh.length >= 6) canh[tot].moDau = true;
  return { tieuDe: tieuDe || canh[0]?.loi.slice(0, 60) || "Phim mới", canh, nguon: "dan" };
}

/**
 * Có khóa Gemini: giữ nguyên lời người dùng, chỉ nhờ AI điền từ khóa tiếng Anh,
 * chọn loại cảnh và chọn cảnh mở đầu. Không cho AI sửa lời.
 */
export async function lamKyBangGemini(khoa: string, kb: KichBanTuDong, signal?: AbortSignal): Promise<KichBanTuDong> {
  const danhSach = kb.canh.map((c, i) => `${i + 1}. ${c.loi}`).join("\n");
  const loiDan = `Dưới đây là các cảnh của một phim tiếng Việt, lời đọc đã chốt, KHÔNG được sửa lời.
Với mỗi cảnh hãy cho:
- "tuKhoa": 2 đến 4 từ tiếng Anh để tìm ảnh, video minh họa trên kho ảnh miễn phí (không ghi tên người thật đương thời, không ghi tên thương hiệu);
- "loai": "kho" nếu kho ảnh miễn phí chắc chắn có hình phù hợp (phong cảnh, đồ vật, thiên nhiên, đời sống nay); "ban-do" nếu lời nói về địa danh, đường đi, lãnh thổ; "ai" nếu là cảnh tái hiện người, sự kiện xưa mà kho ảnh không thể có. Ưu tiên "kho".
Cuối cùng cho "moDau": số thứ tự cảnh gây tò mò nhất để đưa lên mở đầu phim (không phải cảnh 1).

${danhSach}

Trả về đúng JSON: {"canh":[{"so":1,"tuKhoa":"...","loai":"kho"}], "moDau": 3}`;
  const raw = await goiGemini(khoa, [{ text: loiDan }], "điền từ khóa", signal);
  const j = docJson(raw, "AI trả về sai định dạng, dùng từ khóa thô.") as { canh?: Array<{ so: number; tuKhoa?: string; loai?: string }>; moDau?: number };
  const ra = kb.canh.map((c) => ({ ...c, moDau: false }));
  for (const x of j.canh ?? []) {
    const c = ra[(x.so ?? 0) - 1];
    if (!c) continue;
    if (x.tuKhoa?.trim()) c.tuKhoa = x.tuKhoa.trim();
    if (x.loai && ["kho", "ban-do", "ai"].includes(x.loai) && c.loai === "kho") c.loai = x.loai as LoaiCanh;
  }
  const md = (j.moDau ?? 0) - 1;
  if (md > 0 && ra[md] && ra.length >= 6) ra[md].moDau = true;
  return { ...kb, canh: ra };
}

/** Từ khóa dùng để tìm kho nước ngoài: có tiếng Anh thì dùng, không thì dùng tiếng Việt thô. */
export function tuKhoaTim(c: CanhTuDong): string {
  return c.tuKhoa || c.tuKhoaViet || c.loi.split(/\s+/).slice(0, 4).join(" ");
}

/** Tổng thời lượng ước của kịch bản (giây). */
export function tongGiay(kb: KichBanTuDong): number {
  return kb.canh.reduce((s, c) => s + c.uocGiay, 0);
}

/** Giới hạn bản điện thoại: phim ngắn tối đa 3 phút; dài hơn thì gợi ý làm trên máy tính. */
export const GIOI_HAN_DIEN_THOAI_GIAY = 180;
