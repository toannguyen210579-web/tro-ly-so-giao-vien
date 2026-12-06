// Phim từ đề tài: Gemini soạn lời đọc chia cảnh, tìm video kho cho từng cảnh, tính thời lượng cảnh theo giọng.
// Mã riêng của Nguyen Toan Studio (NTS Dựng Phim), không thuộc OpenReel.
import { tachCau, type Cau } from "./giong-viet";

export type LoaiCanh = "kho" | "ban-do" | "ai";

export interface Canh {
  loi: string;
  tuKhoa: string;
  loai: LoaiCanh;
  moTa: string;
  /** Phần riêng của cảnh AI (câu lệnh Flow, video đã tạo, kết quả soát). */
  ai?: import("./canh-ai").CanhAi;
}

export interface KichBanPhim {
  tieuDe: string;
  canh: Canh[];
}

export interface VideoKho {
  nguon: "Pexels" | "Pixabay" | "Wikimedia Commons";
  url: string;
  anhNho: string;
  dai: number;
  tacGia: string;
  giayPhep: string;
  trang: string;
}

const MAU_CHU = ["gemini-3.5-flash", "gemini-3.8-flash", "gemini-3.5-flash-lite"];

interface TraLoiChu {
  candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
}

export type PhanGemini = { text: string } | { inlineData: { mimeType: string; data: string } };

/** Gọi mẫu chữ Gemini, trả JSON dạng chữ; hết lượt hoặc lỗi thì chuyển mẫu sau. */
export async function goiGemini(khoa: string, phan: PhanGemini[], viec: string, signal?: AbortSignal): Promise<string> {
  let loiCuoi = "";
  for (const mau of MAU_CHU) {
    // mỗi mẫu chờ tối đa 2 phút; máy chủ treo thì chuyển mẫu sau thay vì đứng mãi
    const hen = AbortSignal.timeout(120_000);
    let res: Response;
    try {
      res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${mau}:generateContent`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": khoa.trim() },
        body: JSON.stringify({ contents: [{ parts: phan }], generationConfig: { responseMimeType: "application/json", temperature: 0.4 } }),
        signal: signal ? AbortSignal.any([signal, hen]) : hen,
      });
    } catch (e) {
      if (signal?.aborted) throw e;
      if (hen.aborted) {
        loiCuoi = `${mau}: quá 2 phút không trả lời`;
        continue;
      }
      throw e;
    }
    if (res.ok) {
      const j = (await res.json()) as TraLoiChu;
      const t = j.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
      if (t.trim()) return t;
      loiCuoi = `${mau}: không có nội dung`;
      continue;
    }
    const than = (await res.text()).slice(0, 300);
    if (res.status === 400 && /API key|API_KEY/i.test(than)) throw new Error("Khóa Gemini không đúng. Kiểm tra lại khóa ở ô Giọng đọc tiếng Việt.");
    loiCuoi = `${mau}: lỗi ${res.status}`;
  }
  throw new Error(`Gemini không ${viec} được (${loiCuoi}). Thử lại sau ít phút.`);
}

/** Đọc JSON Gemini trả về (bỏ rào ```json nếu có). */
export function docJson(raw: string, loi: string): unknown {
  try {
    return JSON.parse(raw.replace(/^```(json)?|```$/g, "").trim());
  } catch {
    throw new Error(loi);
  }
}

const goiChu = (khoa: string, noiDung: string, signal?: AbortSignal) => goiGemini(khoa, [{ text: noiDung }], "soạn kịch bản", signal);

/** Gemini soạn lời đọc chia cảnh. Người dùng phải soát lại số liệu trước khi dùng. */
export async function soanKichBan(
  khoa: string,
  deTai: string,
  phut: number,
  khung: "ngang" | "doc",
  signal?: AbortSignal,
): Promise<KichBanPhim> {
  const soCanh = Math.max(4, Math.round(phut * 8));
  const loiDan = `Bạn là biên kịch phim tài liệu tiếng Việt. Viết lời đọc cho một phim ${phut} phút (khung ${khung === "doc" ? "dọc 9:16" : "ngang 16:9"}) về đề tài sau:
"${deTai}"

Yêu cầu:
- Khoảng ${Math.round(phut * 190)} chữ, chia khoảng ${soCanh} cảnh. Mỗi cảnh 1 đến 3 câu ngắn, viết cho tai nghe, mỗi câu tối đa một con số.
- Chỉ dùng sự kiện, số liệu đã được ghi nhận rộng rãi. Không bịa lời trích dẫn, không bịa con số. Chỗ nào các nguồn còn vênh thì nói rõ là ước tính hoặc bỏ đi.
- Câu mở đầu gây tò mò, nêu đúng điều phim sẽ trả lời. Không chào hỏi, không giới thiệu kênh.
- Văn tự nhiên: không dùng "Hơn nữa", "Bên cạnh đó", "Tóm lại", "đóng vai trò then chốt", "hành trình".
- Với mỗi cảnh, chọn loại hình:
  "kho": dùng video có sẵn trên kho miễn phí (phong cảnh, đồ vật, thành phố, thiên nhiên, cảnh đời thường ngày nay);
  "ban-do": cần bản đồ động (địa danh, đường hành quân, lãnh thổ);
  "ai": cảnh tái hiện người, sự kiện xa xưa mà kho video không thể có.
  Ưu tiên "kho"; "ai" tối đa 1/4 số cảnh và không quá 6 cảnh; cảnh có tư liệu thật hoặc bản đồ thì không dùng "ai".
- "tuKhoa": 2 đến 4 từ tiếng Anh để tìm video kho (ví dụ "andes mountains clouds"), không ghi tên người.
- "moTa": mô tả ngắn hình cần có, tiếng Việt.
- Viết xong, tự soát từng câu với hiểu biết đã được kiểm chứng: câu nào không chắc đúng thì viết lại thận trọng hơn hoặc bỏ; không phóng đại ("vĩ đại", "tột cùng", "hoàn toàn").

Trả về đúng JSON dạng: {"tieuDe": "...", "canh": [{"loi": "...", "tuKhoa": "...", "loai": "kho", "moTa": "..."}]}`;
  const raw = await goiChu(khoa, loiDan, signal);
  const k = docJson(raw, "Gemini trả về kịch bản sai định dạng. Bấm soạn lại.") as Partial<KichBanPhim>;
  const canh = (k.canh ?? [])
    .filter((c) => c && typeof c.loi === "string" && c.loi.trim())
    .map((c) => ({
      loi: c.loi.trim(),
      tuKhoa: (c.tuKhoa ?? "").toString().trim(),
      loai: (["kho", "ban-do", "ai"].includes(c.loai) ? c.loai : "kho") as LoaiCanh,
      moTa: (c.moTa ?? "").toString().trim(),
    }));
  if (!canh.length) throw new Error("Gemini không trả về cảnh nào. Bấm soạn lại.");
  return { tieuDe: (k.tieuDe ?? deTai).toString(), canh };
}

// ---------- tìm video kho ----------
interface PexelsVideo {
  url: string;
  duration: number;
  image: string;
  user?: { name?: string };
  video_files: Array<{ link: string; width: number; height: number; file_type: string }>;
}

async function timPexels(khoa: string, q: string, doc: boolean, signal?: AbortSignal): Promise<VideoKho[]> {
  const r = await fetch(`https://api.pexels.com/videos/search?query=${encodeURIComponent(q)}&per_page=6&orientation=${doc ? "portrait" : "landscape"}`, {
    headers: { Authorization: khoa.trim() },
    signal,
  });
  if (!r.ok) throw new Error(r.status === 401 ? "Khóa Pexels không đúng." : `Pexels lỗi ${r.status}`);
  const j = (await r.json()) as { videos?: PexelsVideo[] };
  return (j.videos ?? []).flatMap((v) => {
    const files = v.video_files.filter((f) => f.file_type === "video/mp4" && Math.max(f.width, f.height) <= 1920).sort((a, b) => b.width * b.height - a.width * a.height);
    const f = files[0];
    return f ? [{ nguon: "Pexels" as const, url: f.link, anhNho: v.image, dai: v.duration, tacGia: v.user?.name ?? "", giayPhep: "Giấy phép Pexels", trang: v.url }] : [];
  });
}

interface PixabayHit {
  pageURL: string;
  duration: number;
  user: string;
  videos: Record<string, { url: string; width: number; height: number; thumbnail?: string }>;
}

async function timPixabay(khoa: string, q: string, doc: boolean, signal?: AbortSignal): Promise<VideoKho[]> {
  const r = await fetch(`https://pixabay.com/api/videos/?key=${encodeURIComponent(khoa.trim())}&q=${encodeURIComponent(q)}&per_page=6&safesearch=true`, { signal });
  if (!r.ok) throw new Error(r.status === 400 ? "Khóa Pixabay không đúng." : `Pixabay lỗi ${r.status}`);
  const j = (await r.json()) as { hits?: PixabayHit[] };
  return (j.hits ?? []).flatMap((h) => {
    const f = h.videos.large?.url ? h.videos.large : h.videos.medium;
    if (!f?.url) return [];
    if (doc && f.width > f.height) return [];
    return [{ nguon: "Pixabay" as const, url: f.url, anhNho: f.thumbnail ?? h.videos.small?.thumbnail ?? "", dai: h.duration, tacGia: h.user, giayPhep: "Giấy phép Pixabay", trang: h.pageURL }];
  });
}

interface CommonsPage {
  title: string;
  videoinfo?: Array<{
    url: string;
    duration?: number;
    thumburl?: string;
    descriptionurl: string;
    extmetadata?: Record<string, { value: string }>;
    derivatives?: Array<{ src: string; type: string; width: number; height: number }>;
  }>;
}

/** Tên tệp có dấu hiệu cảnh bạo lực, khỏa thân: không đưa vào kết quả (Commons không có lọc an toàn). */
const COMMONS_TRANH = /shoot|shot dead|kill|dead|death|corpse|murder|execut|gore|blood|massacre|suicide|police|deput|attack|bomb|nude|naked|sex|porn|injur|wound/i;

async function timCommonsMot(q: string, signal?: AbortSignal): Promise<VideoKho[]> {
  const u = `https://commons.wikimedia.org/w/api.php?action=query&format=json&origin=*&generator=search&gsrnamespace=6&gsrlimit=12&gsrsearch=${encodeURIComponent(q + " filetype:video")}&prop=videoinfo&viprop=url|size|derivatives|extmetadata&viurlwidth=320`;
  const r = await fetch(u, { signal });
  if (!r.ok) return [];
  const j = (await r.json()) as { query?: { pages?: Record<string, CommonsPage> } };
  const bo = (s?: string) => (s ?? "").replace(/<[^>]+>/g, "").trim();
  return Object.values(j.query?.pages ?? {}).flatMap((p) => {
    const vi = p.videoinfo?.[0];
    if (!vi || COMMONS_TRANH.test(p.title)) return [];
    const dai = vi.duration ?? 0;
    if (dai < 2 || dai > 900) return [];
    // bản chuyển mã WebM VP9 (trình duyệt nào cũng mở được), lấy bản lớn nhất không quá 1080 dòng
    const webm = (vi.derivatives ?? [])
      .filter((d) => d.type.startsWith("video/webm") && d.height <= 1080)
      .sort((a, b) => b.height - a.height)[0];
    const goc = vi.url.split("?")[0];
    const url = webm?.src.split("?")[0] ?? (/\.(webm|mp4)$/i.test(goc) ? goc : "");
    if (!url) return [];
    const m = vi.extmetadata ?? {};
    return [{
      nguon: "Wikimedia Commons" as const,
      url,
      anhNho: vi.thumburl?.split("?")[0] ?? "",
      dai,
      tacGia: bo(m.Artist?.value).slice(0, 80),
      giayPhep: bo(m.LicenseShortName?.value) || "xem trang tệp",
      trang: vi.descriptionurl,
    }];
  });
}

/** Commons tìm theo cả cụm từ khóa; không thấy thì bớt dần từ (cụm dài thường không khớp tệp nào). */
async function timCommons(q: string, signal?: AbortSignal): Promise<VideoKho[]> {
  const tu = q.trim().split(/\s+/).filter(Boolean);
  const thu = [...new Set([tu.join(" "), tu.slice(0, 3).join(" "), tu.slice(0, 2).join(" ")])].filter(Boolean);
  for (const x of thu) {
    const ra = await timCommonsMot(x, signal);
    if (ra.length) return ra.slice(0, 6);
  }
  return [];
}

export interface KhoaKho {
  pexels?: string;
  pixabay?: string;
}

/** Tìm video cho một cảnh ở mọi kho có khóa (Commons không cần khóa). */
export async function timVideo(tuKhoa: string, khoa: KhoaKho, doc: boolean, signal?: AbortSignal): Promise<VideoKho[]> {
  const viec: Array<Promise<VideoKho[]>> = [];
  if (khoa.pexels?.trim()) viec.push(timPexels(khoa.pexels, tuKhoa, doc, signal));
  if (khoa.pixabay?.trim()) viec.push(timPixabay(khoa.pixabay, tuKhoa, doc, signal));
  viec.push(timCommons(tuKhoa, signal));
  const kq = await Promise.allSettled(viec);
  const ra = kq.flatMap((x) => (x.status === "fulfilled" ? x.value : []));
  const loi = kq.flatMap((x) => (x.status === "rejected" ? [(x.reason as Error).message] : []));
  if (!ra.length && loi.length) throw new Error(loi.join("; "));
  return ra;
}

/** Thời điểm bắt đầu, kết thúc của từng cảnh theo câu trong giọng đọc. */
export function thoiGianCanh(canh: Canh[], cauCau: Cau[], tong: number): Array<{ bd: number; kt: number }> {
  const ra: Array<{ bd: number; kt: number }> = [];
  let i = 0;
  for (let k = 0; k < canh.length; k++) {
    const n = tachCau(canh[k].loi).length;
    const dau = cauCau[Math.min(i, cauCau.length - 1)];
    i += n;
    ra.push({ bd: k === 0 ? 0 : dau?.bd ?? 0, kt: 0 });
  }
  for (let k = 0; k < ra.length; k++) ra[k].kt = k + 1 < ra.length ? ra[k + 1].bd : tong;
  return ra;
}

/** Ghi nguồn video để dán vào mô tả phim. */
export function ghiNguon(ds: Array<VideoKho[]>): string {
  const dong = ds.flatMap((vs, i) => vs.map((v) => `Cảnh ${i + 1}: ${v.tacGia || "không rõ tác giả"}, ${v.nguon} (${v.giayPhep}) ${v.trang}`));
  return dong.length ? `Nguồn video:\n${dong.join("\n")}` : "";
}
