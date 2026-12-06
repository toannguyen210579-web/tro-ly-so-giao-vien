// Cảnh AI cho phim lịch sử: soát thời đại rồi viết câu lệnh Google Flow (Veo); tạo xong thì trích 4 khung
// để Gemini và người dùng soát lại trước khi đưa vào phim. Làm theo cách đã chốt 6/12/2026:
// soát kiến trúc, trang phục, người và vật chính, danh sách cấm TRƯỚC và SAU khi tạo; gắn nhãn AI khi cảnh hiện.
// Mã riêng của Nguyen Toan Studio (NTS Dựng Phim), không thuộc OpenReel.
import { docJson, goiGemini, type Canh } from "./phim-de-tai";

export interface PhieuSoat {
  kienTruc: string;
  trangPhuc: string;
  vatChinh: string;
  /** Thứ hay lọt vào sai thời (tiếng Việt, cho người xem). */
  cam: string[];
  /** Cùng danh sách cấm, tiếng Anh, ghi thẳng vào câu lệnh. */
  camAnh: string[];
  /** Chỗ còn chưa chắc, người dùng cần kiểm với tư liệu. */
  chuaChac: string;
}

export interface KetQuaSoatKhung {
  /** Tấm ghép 4 khung (data URL JPEG). */
  anh: string;
  /** Gemini nhận xét: đạt hay không, lỗi thấy được. */
  dat?: boolean;
  loi?: string[];
  /** Người dùng đã tự xem tấm ghép và xác nhận đúng thời đại. */
  daXem: boolean;
}

export interface CanhAi {
  phieu?: PhieuSoat;
  cauLenh?: string;
  /** Tệp video tải từ Flow. */
  tep?: File;
  soat?: KetQuaSoatKhung;
  /** Thẻ chờ của cảnh này trên dòng thời gian (sau khi dựng bản nháp). */
  choMediaId?: string;
  /** Lần trước sai ở đâu, để viết lại câu lệnh. */
  saiLanTruoc?: string;
}

/** Cấm mặc định: những thứ hay lọt vào cảnh lịch sử do AI tạo. */
export const CAM_CHUNG = [
  "text", "subtitles", "logos", "watermark", "modern clothing", "modern hats", "sunglasses", "wristwatches",
  "power lines", "cars", "asphalt", "plastic", "festival", "reenactment", "spectators", "tourists", "film crew",
];

export const PHONG_CACH_MAC_DINH =
  "Style: realistic historical documentary footage, natural daylight, muted earthy colors, soft haze, 35mm lens, steady slow camera movement, no close-up talking faces.";

export interface ThongTinPhim {
  deTai: string;
  tieuDe: string;
  /** Tư liệu đã kiểm người dùng dán vào; ưu tiên hơn hiểu biết của AI. */
  tuLieu: string;
  /** Đoạn phong cách chung, giống nhau cho mọi cảnh AI của cùng phim. */
  phongCach: string;
  khung: "ngang" | "doc";
}

/** Bước 1: soát lịch sử rồi viết câu lệnh tiếng Anh cho một cảnh. */
export async function vietCauLenh(
  khoa: string,
  phim: ThongTinPhim,
  canh: Canh,
  canhTruocSau: string,
  signal?: AbortSignal,
): Promise<{ phieu: PhieuSoat; cauLenh: string; phongCach: string }> {
  const loiDan = `Bạn là cố vấn lịch sử của một phim tài liệu, kiêm người viết câu lệnh cho Google Flow (mô hình Veo, cảnh 8 giây).
Phim: "${phim.tieuDe}" (đề tài: ${phim.deTai}). Khung ${phim.khung === "doc" ? "dọc 9:16" : "ngang 16:9"}.
Tư liệu đã kiểm do người làm phim cung cấp (ưu tiên tuyệt đối, không được viết trái với tư liệu này):
"""${phim.tuLieu.trim() || "(không có)"}"""
Lời đọc quanh cảnh: ${canhTruocSau}
CẢNH CẦN LÀM: lời đọc "${canh.loi}"; hình cần có: "${canh.moTa}".
${canh.ai?.saiLanTruoc ? `Lần tạo trước bị sai: ${canh.ai.saiLanTruoc}. Sửa câu lệnh để không lặp lại lỗi này.\n` : ""}
Bước 1, soát lịch sử (viết tiếng Việt, ngắn, cụ thể, đúng nơi và đúng năm):
- "kienTruc": kiến trúc, địa hình, thời tiết, thời điểm trong ngày đúng nơi đúng thời; nêu cả thứ KHÔNG có (ví dụ người Inca không xây vòm cuốn).
- "trangPhuc": trang phục, đầu tóc, vũ khí, ngựa, thuyền của từng bên.
- "vatChinh": người và vật chính bắt buộc phải có trong khung hình.
- "cam": những thứ hay bị AI vẽ sai thời cho cảnh này (vòm cuốn, tháp, lỗ châu mai, khán giả trên tường, mũ vành hiện đại, áo sơ mi hiện đại, chữ, logo...).
- "camAnh": danh sách "cam" bằng tiếng Anh, từ ngắn.
- "chuaChac": chi tiết nào các nguồn còn vênh hoặc bạn không chắc chắn thì ghi ra để người làm phim kiểm; chắc chắn hết thì để trống.
Không bịa chi tiết. Không chắc thì mô tả chung, đừng đoán.

Bước 2, "cauLenh": câu lệnh tiếng Anh 60 đến 110 từ, chỉ mô tả hình ảnh nhìn thấy được và chuyển động máy quay trong 8 giây. Đưa đủ kiến trúc, trang phục, người và vật chính ở bước 1 vào câu lệnh. Ưu tiên cảnh rộng, đám đông, phong cảnh, hành động. Không cận mặt người đang nói, không chữ trên hình, không người nổi tiếng nhận ra được mặt, không tay thao tác phức tạp. Không viết đoạn phong cách, không viết danh sách cấm (app tự ghép thêm).

"phongCach": ${phim.phongCach.trim() ? `chép nguyên văn: "${phim.phongCach.trim()}"` : "một câu tiếng Anh bắt đầu bằng \"Style:\" (màu, ánh sáng, ống kính, chuyển động máy) hợp với đề tài, để dùng chung cho mọi cảnh AI của phim"}.

Trả về đúng JSON: {"kienTruc": "...", "trangPhuc": "...", "vatChinh": "...", "cam": ["..."], "camAnh": ["..."], "chuaChac": "...", "cauLenh": "...", "phongCach": "..."}`;
  const raw = await goiGemini(khoa, [{ text: loiDan }], "viết câu lệnh cảnh AI", signal);
  const j = docJson(raw, "Gemini trả về câu lệnh sai định dạng. Bấm viết lại.") as Record<string, unknown>;
  const chu = (x: unknown) => (typeof x === "string" ? x.trim() : "");
  const ds = (x: unknown) => (Array.isArray(x) ? x.map(chu).filter(Boolean) : []);
  const phieu: PhieuSoat = {
    kienTruc: chu(j.kienTruc),
    trangPhuc: chu(j.trangPhuc),
    vatChinh: chu(j.vatChinh),
    cam: ds(j.cam),
    camAnh: ds(j.camAnh),
    chuaChac: chu(j.chuaChac),
  };
  const than = chu(j.cauLenh);
  if (!than) throw new Error("Gemini chưa viết câu lệnh. Bấm viết lại.");
  const phongCach = phim.phongCach.trim() || chu(j.phongCach) || PHONG_CACH_MAC_DINH;
  return { phieu, cauLenh: ghepCauLenh(than, phongCach, phieu.camAnh), phongCach };
}

/** Câu lệnh đầy đủ = mô tả cảnh + phong cách chung + danh sách cấm (cấm riêng của cảnh và cấm chung). */
export function ghepCauLenh(than: string, phongCach: string, camAnh: string[]): string {
  const cam = [...new Set([...camAnh, ...CAM_CHUNG].map((x) => x.toLowerCase().trim()).filter(Boolean))];
  return `${than.trim()}\n\n${phongCach.trim()}\n\nAvoid: ${cam.join(", ")}.`;
}

/** Trích n khung đều nhau của tệp video, ghép thành một tấm 2 cột (JPEG data URL). */
export async function tachKhung(tep: File, n = 4): Promise<{ anh: string; dai: number; rong: number; cao: number }> {
  const url = URL.createObjectURL(tep);
  const v = document.createElement("video");
  v.muted = true;
  v.playsInline = true;
  v.preload = "auto";
  v.src = url;
  try {
    await new Promise<void>((ok, hong) => {
      v.onloadedmetadata = () => ok();
      v.onerror = () => hong(new Error("Trình duyệt không mở được tệp video này. Tải lại từ Flow dạng MP4."));
    });
    const dai = v.duration;
    const rong = v.videoWidth;
    const cao = v.videoHeight;
    const o = 480;
    const oc = Math.round((o * cao) / Math.max(1, rong));
    const cot = 2;
    const hang = Math.ceil(n / cot);
    const c = document.createElement("canvas");
    c.width = o * cot;
    c.height = oc * hang;
    const g = c.getContext("2d");
    if (!g) throw new Error("Không vẽ được tấm ghép.");
    for (let k = 0; k < n; k++) {
      const t = Math.min(dai - 0.05, ((k + 0.5) / n) * dai);
      await new Promise<void>((ok) => {
        v.onseeked = () => ok();
        v.currentTime = Math.max(0, t);
      });
      g.drawImage(v, (k % cot) * o, Math.floor(k / cot) * oc, o, oc);
    }
    return { anh: c.toDataURL("image/jpeg", 0.82), dai, rong, cao };
  } finally {
    URL.revokeObjectURL(url);
    v.removeAttribute("src");
  }
}

/** Thứ AI hay vẽ sai thời trong cảnh lịch sử: lần soát nào cũng dò, dù phiếu có ghi hay không. */
const DO_CHUNG =
  "vòm cuốn, mái vòm, tháp, lỗ châu mai, tường thành hay lâu đài kiểu châu Âu, nhà thờ, cửa sổ kính, mái ngói; người ngồi xem trên tường hay khán đài; mũ vành, mũ lưỡi trai, áo sơ mi, quần jeans, giày thể thao, kính, đồng hồ, điện thoại; dây điện, cột điện, xe, đường nhựa, nhựa; chữ, logo, cờ có chữ";

/** Bước 3: Gemini xem tấm ghép 4 khung, soát từng mục theo phiếu. Người dùng vẫn phải tự xem. */
export async function soatKhung(khoa: string, anh: string, canh: Canh, signal?: AbortSignal): Promise<{ dat: boolean; loi: string[] }> {
  const p = canh.ai?.phieu;
  const loiDan = `Bạn là người soát hình cho phim tài liệu lịch sử, rất khó tính. Đây là 4 khung trích đều từ một cảnh video do AI tạo (khung 1 trên trái, 2 trên phải, 3 dưới trái, 4 dưới phải).
Cảnh này phải là: "${canh.moTa}". Lời đọc: "${canh.loi}".
Phiếu soát của cảnh:
- Kiến trúc, địa hình đúng: ${p?.kienTruc || "(chưa có)"}
- Trang phục, vũ khí, ngựa, thuyền đúng: ${p?.trangPhuc || "(chưa có)"}
- Người và vật chính phải có: ${p?.vatChinh || "(chưa có)"}
- Không được có: ${(p?.cam ?? []).join(", ") || "(chưa có)"}

Làm lần lượt, mỗi mục tả đúng cái nhìn thấy trong hình rồi mới kết luận:
1. "kienTruc": tả các công trình, tường, mái, cửa nhìn thấy; so với phiếu.
2. "trangPhuc": tả trang phục, mũ, vũ khí của người trong hình (cả đám đông phía xa); so với phiếu.
3. "vatChinh": người và vật chính trong phiếu có mặt không.
4. "doSaiThoi": dò từng thứ sau có xuất hiện không: ${DO_CHUNG}.
5. "meoMo": người, ngựa méo, thừa thiếu chân tay, mặt biến dạng.
6. "noiDung": hình có đúng việc đang diễn ra trong lời đọc không.
Chữ "Veo" nhỏ ở góc dưới bên phải là dấu bắt buộc của Google, không tính.
"loi": mỗi điểm sai một câu tiếng Việt ngắn, nói rõ ở khung nào. Có bất kỳ điểm sai nào ở mục 1 đến 6 thì "dat": false.
Trả về đúng JSON: {"kienTruc": "...", "trangPhuc": "...", "vatChinh": "...", "doSaiThoi": "...", "meoMo": "...", "noiDung": "...", "loi": ["..."], "dat": true}`;
  const data = anh.replace(/^data:image\/jpeg;base64,/, "");
  const raw = await goiGemini(khoa, [{ text: loiDan }, { inlineData: { mimeType: "image/jpeg", data } }], "soát khung hình", signal);
  const j = docJson(raw, "Gemini trả về kết quả soát sai định dạng. Bấm soát lại.") as { dat?: unknown; loi?: unknown };
  const loi = Array.isArray(j.loi) ? j.loi.filter((x): x is string => typeof x === "string" && !!x.trim()) : [];
  return { dat: j.dat === true && loi.length === 0, loi };
}

export const NHAN_AI = "Cảnh minh họa tạo bằng AI";
