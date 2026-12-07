// Khóa Gemini cho các ô của NTS Dựng Phim.
// Thứ tự tìm: (1) khóa người dùng đã dán trên máy này (localStorage);
// (2) chỉ ở bản máy tính: đọc tệp khóa người dùng đã để sẵn trên ổ đĩa (tệp tự chọn, rồi các chỗ mặc định).
// Khóa đọc từ tệp chỉ giữ trong bộ nhớ của app, không chép sang chỗ khác, chỉ gửi tới Google.
import { useEffect, useState } from "react";

export const KHOA_MAY = "nts-gemini-khoa";
const TEP_DA_CHON = "nts-gemini-tep";
export const TEP_MAC_DINH = ["D:\\VIET NAM TIEU DIEM\\gemini_key.txt"];

export interface KhoaGemini {
  khoa: string;
  /** "" khi chưa có; "may" khi khóa dán trên máy; đường dẫn tệp khi đọc từ tệp. */
  nguon: string;
}

interface CauNoiTep {
  readFile: (p: string) => Promise<string>;
  showOpenDialog?: (o: { filters: { name: string; extensions: string[] }[] }) => Promise<string | null>;
}

function cauNoi(): CauNoiTep | null {
  const w = window as unknown as { openreel?: { fs?: CauNoiTep } };
  return w.openreel?.fs?.readFile ? w.openreel.fs : null;
}

export const laBanMayTinh = (): boolean => cauNoi() !== null;

const doc = (k: string): string => {
  try {
    return localStorage.getItem(k) ?? "";
  } catch {
    return "";
  }
};

export function docKhoaDaLuu(): string {
  return doc(KHOA_MAY).trim();
}

function lamSach(noiDung: string): string {
  let t = noiDung.trim();
  // Chấp nhận cả dạng GEMINI_API_KEY=...
  const bang = t.lastIndexOf("=");
  if (bang >= 0 && /^[A-Za-z_][A-Za-z0-9_]*\s*=/.test(t)) t = t.slice(bang + 1);
  return t.replace(/["'\s]/g, "");
}

let boNho: KhoaGemini | null = null;

/** Tìm khóa; ở bản máy tính đọc tệp khóa nếu chưa dán khóa. */
export async function timKhoa(lamMoi = false): Promise<KhoaGemini> {
  const daLuu = docKhoaDaLuu();
  if (daLuu) return { khoa: daLuu, nguon: "may" };
  if (boNho && !lamMoi) return boNho;
  const cn = cauNoi();
  if (!cn) return { khoa: "", nguon: "" };
  const ds = [doc(TEP_DA_CHON), ...TEP_MAC_DINH].filter((p, i, a) => p && a.indexOf(p) === i);
  for (const p of ds) {
    try {
      const k = lamSach(await cn.readFile(p));
      if (k.length >= 20) {
        boNho = { khoa: k, nguon: p };
        return boNho;
      }
    } catch {
      // Không có tệp này: thử chỗ tiếp theo
    }
  }
  return { khoa: "", nguon: "" };
}

/** Bản máy tính: cho người dùng chọn tệp khóa (tệp .txt chỉ chứa khóa). */
export async function chonTepKhoa(): Promise<KhoaGemini> {
  const cn = cauNoi();
  if (!cn?.showOpenDialog) return { khoa: "", nguon: "" };
  const p = await cn.showOpenDialog({ filters: [{ name: "Tệp khóa Gemini", extensions: ["txt"] }] });
  if (!p) return timKhoa();
  try {
    localStorage.setItem(TEP_DA_CHON, p);
  } catch {
    // bỏ qua
  }
  boNho = null;
  return timKhoa(true);
}

/** Dùng trong ô: trả khóa hiện có, tự đọc tệp khóa ở bản máy tính. */
export function useKhoaGemini(): KhoaGemini & { napLai: () => void } {
  const [kq, setKq] = useState<KhoaGemini>(() => {
    const k = docKhoaDaLuu();
    return k ? { khoa: k, nguon: "may" } : boNho ?? { khoa: "", nguon: "" };
  });
  const [lan, setLan] = useState(0);
  useEffect(() => {
    let huy = false;
    void timKhoa(lan > 0).then((r) => {
      if (!huy) setKq(r);
    });
    return () => {
      huy = true;
    };
  }, [lan]);
  return { ...kq, napLai: () => setLan((n) => n + 1) };
}

/** Câu ngắn cho người dùng biết khóa lấy từ đâu. */
export function moTaNguon(nguon: string): string {
  if (!nguon) return "";
  if (nguon === "may") return "Đã có khóa Gemini trên máy này.";
  return `Đang dùng khóa Gemini trong tệp ${nguon}.`;
}
