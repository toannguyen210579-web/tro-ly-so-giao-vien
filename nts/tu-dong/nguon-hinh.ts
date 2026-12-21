// Bản công cộng — kho nguồn hình hợp pháp.
// Quét rộng nhiều kho, nhưng chỉ nhận tư liệu có giấy phép dùng được cho phim (kể cả kênh có doanh thu):
// phạm vi công cộng, CC0, CC BY, CC BY-SA, và giấy phép riêng của Pexels, Pixabay, Unsplash.
// Loại NC, ND, "mọi quyền được bảo lưu". Mỗi tư liệu mang theo dòng ghi công để app tự chèn chú thích.
// Anh chốt 21/12/2026: "quét tất cả các nguồn có thể quét... riêng app của mình mới hạn chế bản quyền".
// Mã riêng của Nguyen Toan Studio (NTS Dựng Phim), không thuộc OpenReel.

import { diaChiMayChu } from "./may-chu";

export type LoaiTuLieu = "anh" | "video";

export interface TuLieu {
  loai: LoaiTuLieu;
  nguon: string; // tên kho: "Openverse/Flickr", "Wikimedia Commons", "Pexels"...
  url: string; // tệp tải về
  anhNho: string;
  rong: number;
  cao: number;
  dai?: number; // giây, với video
  tacGia: string;
  giayPhep: string; // mã ngắn: "CC BY 4.0", "CC0", "Public domain", "Pexels"
  trang: string; // trang gốc để ghi công, kiểm lại
  /** Dòng ghi công app tự chèn vào góc hình hoặc mô tả phim. */
  ghiCong: string;
  /** Tư liệu do người dùng tự đưa (không lọc bản quyền, không ghi công). */
  cuaNguoiDung?: boolean;
}

/** Giấy phép được nhận. Khớp theo mã Openverse và tên ngắn trên Commons. */
const GIAY_PHEP_DUOC = new Set(["cc0", "pdm", "by", "by-sa", "public domain", "publicdomain", "pd", "cc by", "cc by-sa", "cc-by", "cc-by-sa"]);

export function giayPhepDuocDung(ma: string): boolean {
  const m = ma.trim().toLowerCase().replace(/\s+/g, " ");
  if (!m) return false;
  if (/nc|nd|all rights|copyright|fair use|non-free|unknown|sampling/.test(m)) return false;
  if (GIAY_PHEP_DUOC.has(m)) return true;
  // "CC BY 4.0", "CC BY-SA 3.0", "CC0 1.0", "Public domain (expired)"
  if (/^cc[- ]?by(-sa)?(\s*\d)?/.test(m)) return true;
  if (/^cc0/.test(m)) return true;
  if (/^public domain/.test(m) || /^pd[- ]/.test(m)) return true;
  if (/^pexels|^pixabay|^unsplash/.test(m)) return true;
  return false;
}

export function dongGhiCong(t: Pick<TuLieu, "tacGia" | "nguon" | "giayPhep">): string {
  const tg = t.tacGia?.trim();
  if (/^pexels|^pixabay|^unsplash/i.test(t.giayPhep)) return tg ? `${tg} / ${t.nguon}` : t.nguon;
  if (/public domain|cc0|^pd/i.test(t.giayPhep)) return tg ? `${tg}, ${t.nguon}` : t.nguon;
  return `${tg || "không rõ tác giả"}, ${t.nguon}, ${t.giayPhep}`;
}

const bo = (s?: string) => (s ?? "").replace(/<[^>]+>/g, "").trim();

/** Tên tệp, tiêu đề có dấu hiệu bạo lực, khỏa thân: không đưa vào (Commons, Openverse không lọc an toàn). */
const TRANH = /shoot|shot dead|kill|dead body|corpse|murder|execut|gore|blood|massacre|suicide|nude|naked|sex|porn|injur|wound|torture|lynch/i;

// ---------- Openverse: cổng gom hơn 800 triệu tác phẩm CC (Flickr, Europeana, Smithsonian, Met, NASA...) ----------
interface OvKetQua {
  id: string;
  title?: string;
  url: string;
  thumbnail?: string;
  width?: number;
  height?: number;
  duration?: number; // ms với audio/video
  creator?: string;
  license: string; // "by", "by-sa", "cc0", "pdm", "by-nc"...
  license_version?: string;
  foreign_landing_url: string;
  provider: string; // "flickr", "wikimedia", "smithsonian"...
  source?: string;
  mature?: boolean;
}

export async function timOpenverseAnh(q: string, soLuong = 12, signal?: AbortSignal): Promise<TuLieu[]> {
  // chỉ xin đúng giấy phép dùng được: cc0, pdm, by, by-sa
  // đi qua máy chủ của mình trước (Openverse hay chặn gọi thẳng từ trang lạ), lỗi thì gọi thẳng
  const quaMay = `${diaChiMayChu()}/openverse?q=${encodeURIComponent(q)}&n=${soLuong}`;
  const thang = `https://api.openverse.org/v1/images/?q=${encodeURIComponent(q)}&license=cc0,pdm,by,by-sa&mature=false&page_size=${soLuong}&size=large,medium`;
  let r: Response | null = null;
  for (const u of [quaMay, thang]) {
    try {
      r = await fetch(u, { signal, headers: { Accept: "application/json" } });
      if (r.ok) break;
    } catch (e) {
      if ((e as Error).name === "AbortError") throw e;
      r = null;
    }
  }
  if (!r?.ok) return [];
  const j = (await r.json()) as { results?: OvKetQua[] };
  return (j.results ?? []).flatMap((k) => {
    if (k.mature || TRANH.test(k.title ?? "")) return [];
    const maGp = k.license.toLowerCase();
    if (!giayPhepDuocDung(maGp)) return [];
    const rong = k.width ?? 0;
    const cao = k.height ?? 0;
    if (rong && rong < 800) return [];
    const giayPhep = maGp === "cc0" ? "CC0" : maGp === "pdm" ? "Public domain" : `CC ${maGp.toUpperCase()}${k.license_version ? " " + k.license_version : ""}`;
    const nguon = `Openverse/${k.provider}`;
    const t: TuLieu = {
      loai: "anh",
      nguon,
      url: k.url,
      anhNho: k.thumbnail ?? k.url,
      rong,
      cao,
      tacGia: (k.creator ?? "").slice(0, 80),
      giayPhep,
      trang: k.foreign_landing_url,
      ghiCong: "",
    };
    t.ghiCong = dongGhiCong(t);
    return [t];
  });
}

// ---------- Wikimedia Commons: ảnh (video đã có ở phim-de-tai.ts) ----------
interface CommonsTrang {
  title: string;
  imageinfo?: Array<{
    url: string;
    thumburl?: string;
    width?: number;
    height?: number;
    descriptionurl: string;
    mime?: string;
    extmetadata?: Record<string, { value: string }>;
  }>;
}

export async function timCommonsAnh(q: string, soLuong = 12, signal?: AbortSignal): Promise<TuLieu[]> {
  const u = `https://commons.wikimedia.org/w/api.php?action=query&format=json&origin=*&generator=search&gsrnamespace=6&gsrlimit=${soLuong}&gsrsearch=${encodeURIComponent(q + " filetype:bitmap")}&prop=imageinfo&iiprop=url|size|mime|extmetadata&iiurlwidth=2000`;
  const r = await fetch(u, { signal });
  if (!r.ok) return [];
  const j = (await r.json()) as { query?: { pages?: Record<string, CommonsTrang> } };
  return Object.values(j.query?.pages ?? {}).flatMap((p) => {
    const ii = p.imageinfo?.[0];
    if (!ii || TRANH.test(p.title)) return [];
    if (!/^image\/(jpeg|png|webp)/.test(ii.mime ?? "")) return [];
    const m = ii.extmetadata ?? {};
    const gp = bo(m.LicenseShortName?.value);
    if (!giayPhepDuocDung(gp)) return [];
    const rong = ii.width ?? 0;
    const cao = ii.height ?? 0;
    if (rong < 800) return [];
    const t: TuLieu = {
      loai: "anh",
      nguon: "Wikimedia Commons",
      url: (ii.thumburl ?? ii.url).split("?")[0],
      anhNho: ii.thumburl ? ii.thumburl.replace(/\/\d+px-/, "/400px-") : ii.url,
      rong,
      cao,
      tacGia: bo(m.Artist?.value).slice(0, 80),
      giayPhep: gp,
      trang: ii.descriptionurl,
      ghiCong: "",
    };
    t.ghiCong = dongGhiCong(t);
    return [t];
  });
}

// ---------- Pexels, Pixabay ảnh (cần khóa của người dùng; video đã có ở phim-de-tai.ts) ----------
export async function timPexelsAnh(khoa: string, q: string, doc: boolean, signal?: AbortSignal): Promise<TuLieu[]> {
  const r = await fetch(`https://api.pexels.com/v1/search?query=${encodeURIComponent(q)}&per_page=10&orientation=${doc ? "portrait" : "landscape"}`, {
    headers: { Authorization: khoa.trim() },
    signal,
  });
  if (!r.ok) return [];
  const j = (await r.json()) as { photos?: Array<{ url: string; width: number; height: number; photographer: string; src: { large2x: string; medium: string } }> };
  return (j.photos ?? []).map((p) => {
    const t: TuLieu = { loai: "anh", nguon: "Pexels", url: p.src.large2x, anhNho: p.src.medium, rong: p.width, cao: p.height, tacGia: p.photographer, giayPhep: "Pexels", trang: p.url, ghiCong: "" };
    t.ghiCong = dongGhiCong(t);
    return t;
  });
}

export async function timPixabayAnh(khoa: string, q: string, doc: boolean, signal?: AbortSignal): Promise<TuLieu[]> {
  const r = await fetch(`https://pixabay.com/api/?key=${encodeURIComponent(khoa.trim())}&q=${encodeURIComponent(q)}&image_type=photo&per_page=10&safesearch=true&orientation=${doc ? "vertical" : "horizontal"}`, { signal });
  if (!r.ok) return [];
  const j = (await r.json()) as { hits?: Array<{ pageURL: string; largeImageURL: string; webformatURL: string; imageWidth: number; imageHeight: number; user: string }> };
  return (j.hits ?? []).map((h) => {
    const t: TuLieu = { loai: "anh", nguon: "Pixabay", url: h.largeImageURL, anhNho: h.webformatURL, rong: h.imageWidth, cao: h.imageHeight, tacGia: h.user, giayPhep: "Pixabay", trang: h.pageURL, ghiCong: "" };
    t.ghiCong = dongGhiCong(t);
    return t;
  });
}

export interface KhoaNguon {
  pexels?: string;
  pixabay?: string;
}

/** Tìm ảnh cho một cảnh ở mọi kho (Openverse, Commons không cần khóa). Kết quả đã lọc giấy phép. */
export async function timAnh(tuKhoa: string, khoa: KhoaNguon, doc: boolean, signal?: AbortSignal): Promise<TuLieu[]> {
  const viec: Array<Promise<TuLieu[]>> = [timOpenverseAnh(tuKhoa, 12, signal), timCommonsAnh(tuKhoa, 10, signal)];
  if (khoa.pexels?.trim()) viec.push(timPexelsAnh(khoa.pexels, tuKhoa, doc, signal));
  if (khoa.pixabay?.trim()) viec.push(timPixabayAnh(khoa.pixabay, tuKhoa, doc, signal));
  const kq = await Promise.allSettled(viec);
  const ra = kq.flatMap((x) => (x.status === "fulfilled" ? x.value : []));
  // ưu tiên: khung hợp (dọc/ngang), ảnh lớn; kho ảnh đời thường (Pexels, Pixabay) xếp trước Openverse khi từ khóa là cảnh nay
  const hop = (t: TuLieu) => (doc ? t.cao >= t.rong : t.rong >= t.cao);
  return ra
    .filter((t) => t.url)
    .sort((a, b) => Number(hop(b)) - Number(hop(a)) || b.rong * b.cao - a.rong * a.cao);
}

/** Dòng ghi công gộp cho mô tả phim (mỗi nguồn một dòng, bỏ trùng). */
export function ghiCongGop(ds: TuLieu[]): string {
  const dong = [...new Set(ds.filter((t) => !t.cuaNguoiDung).map((t) => `${t.ghiCong} ${t.trang}`))];
  return dong.length ? `Nguồn hình:\n${dong.join("\n")}` : "";
}

/** Tư liệu người dùng tự đưa: bọc thành TuLieu, không lọc, không ghi công. */
export function tuLieuNguoiDung(tep: File, rong = 0, cao = 0, dai?: number): TuLieu {
  const url = URL.createObjectURL(tep);
  return {
    loai: tep.type.startsWith("video/") ? "video" : "anh",
    nguon: "Của tôi",
    url,
    anhNho: url,
    rong,
    cao,
    dai,
    tacGia: "",
    giayPhep: "Của người dùng",
    trang: "",
    ghiCong: "",
    cuaNguoiDung: true,
  };
}
