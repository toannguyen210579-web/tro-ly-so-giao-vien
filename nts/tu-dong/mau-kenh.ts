// Bản công cộng — "mẫu kênh": mọi lựa chọn lặp lại của một kênh gom vào một chỗ, hỏi một lần lúc đầu,
// các lần sau người dùng chỉ dán kịch bản và bấm Dựng. Lưu trên máy người dùng (localStorage), không gửi đi đâu.
// Mã riêng của Nguyen Toan Studio (NTS Dựng Phim), không thuộc OpenReel.

export type Khung = "ngang" | "doc";

export interface MauKenh {
  id: string;
  ten: string; // tên kênh, hiện ở cảnh cuối
  khung: Khung;
  /** Giọng đọc: nhà cung cấp và tên giọng. "may" = giọng chạy trên máy (Piper/Web Speech), "gemini" = Gemini TTS (khóa người dùng). */
  giong: { noi: "may" | "gemini"; ten: string; vung: "bac" | "nam"; kieu: "ban-tin" | "ke-chuyen" | "soi-noi" };
  /** Bộ chữ, màu: tên bộ có sẵn trong app. */
  boChu: "goncham" | "thanhlich" | "manhme";
  mauChinh: string; // màu nhấn, dạng #rrggbb
  phuDe: boolean;
  /** Tô màu đậm cho ảnh sống (như phim lịch sử của xưởng) hay giữ màu gốc. */
  mauDam: boolean;
  /** Nhạc nền: "khong", hoặc tên tệp người dùng đã chọn (lưu trong IndexedDB của app). */
  nhacNen: string;
  /** Thước phim cuối (quảng bá kênh): tên tệp người dùng đã chọn, hoặc "" để chỉ hiện tên kênh 3 giây. */
  thuocPhimCuoi: string;
  /** Chú thích nguồn tư liệu ở góc hình (bắt buộc với CC BY; người dùng có thể tắt với kho Pexels/Pixabay). */
  chuThichNguon: boolean;
  /** Tự chèn nhãn "Cảnh minh họa tạo bằng AI" trên cảnh AI. Luôn bật; để đây cho rõ. */
  nhanAi: true;
  /** Ngôn ngữ thứ hai (ra thêm một bản phim cùng hình): "" = không. */
  ngonNguHai: "" | "en";
  /** Nơi lấy hình: "tu-dong" máy tự tìm; "cua-toi" chỉ dùng ảnh người dùng đưa; "tron" ảnh người dùng ưu tiên, máy lấp chỗ trống. */
  nguonHinh: "tu-dong" | "cua-toi" | "tron";
}

const KHOA = "nts-mau-kenh";
const KHOA_DANG_DUNG = "nts-mau-kenh-dang-dung";

export function mauMacDinh(khung: Khung = "ngang"): MauKenh {
  return {
    id: `mk-${Date.now().toString(36)}`,
    ten: "Kênh của tôi",
    khung,
    giong: { noi: "may", ten: "", vung: "bac", kieu: "ban-tin" },
    boChu: "goncham",
    mauChinh: "#f59e0b",
    phuDe: true,
    mauDam: true,
    nhacNen: "khong",
    thuocPhimCuoi: "",
    chuThichNguon: true,
    nhanAi: true,
    ngonNguHai: "",
    nguonHinh: "tron",
  };
}

function docKho(): MauKenh[] {
  try {
    const j = JSON.parse(localStorage.getItem(KHOA) || "[]") as MauKenh[];
    return Array.isArray(j) ? j : [];
  } catch {
    return [];
  }
}

export function danhSachMau(): MauKenh[] {
  return docKho();
}

export function luuMau(m: MauKenh): void {
  const ds = docKho().filter((x) => x.id !== m.id);
  ds.unshift(m);
  try {
    localStorage.setItem(KHOA, JSON.stringify(ds.slice(0, 20)));
    localStorage.setItem(KHOA_DANG_DUNG, m.id);
  } catch {
    /* bộ nhớ trình duyệt đầy hoặc bị chặn: bỏ qua, phiên này vẫn dùng được */
  }
}

export function xoaMau(id: string): void {
  try {
    localStorage.setItem(KHOA, JSON.stringify(docKho().filter((x) => x.id !== id)));
  } catch {
    /* bỏ qua */
  }
}

/** Mẫu đang dùng; chưa có thì tạo mẫu mặc định theo khung (điện thoại dọc, máy tính ngang). */
export function mauDangDung(khungMacDinh: Khung): MauKenh {
  const ds = docKho();
  let id = "";
  try {
    id = localStorage.getItem(KHOA_DANG_DUNG) || "";
  } catch {
    /* bỏ qua */
  }
  return ds.find((x) => x.id === id) ?? ds[0] ?? mauMacDinh(khungMacDinh);
}

/** Điện thoại hay máy tính: quyết định khung mặc định và giới hạn độ dài. */
export function laDienThoai(): boolean {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent;
  const cham = "maxTouchPoints" in navigator && navigator.maxTouchPoints > 1;
  return /Android|iPhone|iPad|iPod/i.test(ua) || (cham && Math.min(screen.width, screen.height) < 900);
}
