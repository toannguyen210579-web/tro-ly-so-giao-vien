// Bản công cộng — chuẩn hóa chữ tiếng Việt trước khi đưa cho máy đọc (bước 2 "dây chuyền giọng").
// Số, năm, ngày, giờ, tiền, phần trăm, đơn vị, số La Mã, số hiệu văn bản, chữ viết tắt tiếng Việt thành chữ đọc được;
// tên nước ngoài GIỮ CHỮ GỐC (anh chốt 21/12/2026: phiên âm làm máy đọc sai); chữ viết tắt đọc thành từ (UNICEF)
// đổi sang viết hoa chữ đầu (Unicef) vì viết toàn chữ hoa máy đánh vần sai; từ điển riêng người dùng sửa được.
// Giọng Bắc. Mã riêng của Nguyen Toan Studio (NTS Dựng Phim), không thuộc OpenReel.

const CS = ["không", "một", "hai", "ba", "bốn", "năm", "sáu", "bảy", "tám", "chín"];

function haiSo(n: number, dayDu: boolean): string {
  const c = Math.floor(n / 10);
  const d = n % 10;
  if (c === 0) return d ? (dayDu ? "linh " : "") + CS[d] : "";
  if (c === 1) return d === 0 ? "mười" : `mười ${d === 5 ? "lăm" : CS[d]}`;
  const duoi = d === 0 ? "" : d === 1 ? "mốt" : d === 4 ? "tư" : d === 5 ? "lăm" : CS[d];
  return `${CS[c]} mươi${duoi ? ` ${duoi}` : ""}`;
}

function baSo(n: number, dayDu: boolean): string {
  const t = Math.floor(n / 100);
  const r = n % 100;
  if (t === 0 && !dayDu) return haiSo(r, false);
  return `${CS[t]} trăm${r ? ` ${haiSo(r, true)}` : ""}`;
}

function duoiTy(x: number, dayDu: boolean): string {
  const nhom: number[] = [];
  while (x > 0) {
    nhom.push(x % 1000);
    x = Math.floor(x / 1000);
  }
  const ten = ["", " nghìn", " triệu"];
  const ra: string[] = [];
  for (let i = nhom.length - 1; i >= 0; i--) {
    if (nhom[i]) ra.push(baSo(nhom[i], dayDu || i !== nhom.length - 1) + ten[i]);
  }
  return ra.join(" ");
}

/** Số nguyên thành chữ (giọng Bắc): 2026 → "hai nghìn không trăm hai mươi sáu"; 1.500 tỷ → "một nghìn năm trăm tỷ". */
export function docSo(n: number | string): string {
  const x = typeof n === "string" ? Number(n.replace(/\D/g, "")) : Math.floor(n);
  if (!Number.isFinite(x)) return String(n);
  if (x === 0) return "không";
  if (x >= 1e9) {
    const ty = Math.floor(x / 1e9);
    const du = x % 1e9;
    return `${docSo(ty)} tỷ${du ? ` ${duoiTy(du, true)}` : ""}`;
  }
  return duoiTy(x, false);
}

/** Đọc từng chữ số (số điện thoại, mã số). */
export function docTungSo(s: string): string {
  return s.replace(/\D/g, "").split("").map((c) => CS[Number(c)]).join(" ");
}

const THANG = ["", "một", "hai", "ba", "tư", "năm", "sáu", "bảy", "tám", "chín", "mười", "mười một", "mười hai"];

function ngayChu(d: number): string {
  return d <= 10 ? `mùng ${docSo(d)}` : docSo(d);
}

const LA_MA: Record<string, number> = { I: 1, V: 5, X: 10, L: 50, C: 100, D: 500, M: 1000 };
function laMa(s: string): number {
  let t = 0;
  for (let i = 0; i < s.length; i++) {
    const v = LA_MA[s[i]];
    const sau = LA_MA[s[i + 1]] ?? 0;
    t += v < sau ? -v : v;
  }
  return t;
}

/** Chữ viết tắt tiếng Việt: đọc thành từ (máy đọc từng chữ cái kiểu tiếng Anh sẽ sai). */
const VIET_TAT: Array<[string, string]> = [
  ["GD&ĐT", "giáo dục và đào tạo"],
  ["GDĐT", "giáo dục đào tạo"],
  ["TP.HCM", "thành phố Hồ Chí Minh"],
  ["TP. HCM", "thành phố Hồ Chí Minh"],
  ["TPHCM", "thành phố Hồ Chí Minh"],
  ["TP.", "thành phố"],
  ["UBND", "ủy ban nhân dân"],
  ["HĐND", "hội đồng nhân dân"],
  ["UBMTTQ", "ủy ban mặt trận tổ quốc"],
  ["MTTQ", "mặt trận tổ quốc"],
  ["THPT", "trung học phổ thông"],
  ["THCS", "trung học cơ sở"],
  ["PTDTNT", "phổ thông dân tộc nội trú"],
  ["ĐH", "đại học"],
  ["CĐ", "cao đẳng"],
  ["SGK", "sách giáo khoa"],
  ["GDPT", "giáo dục phổ thông"],
  ["CNTT", "công nghệ thông tin"],
  ["BCH", "ban chấp hành"],
  ["BTV", "ban thường vụ"],
  ["TƯ", "trung ương"],
  ["TW", "trung ương"],
  ["CP", "chính phủ"],
  ["NĐ", "nghị định"],
  ["TT", "thông tư"],
  ["QĐ", "quyết định"],
  ["NQ", "nghị quyết"],
  ["CT", "chỉ thị"],
  ["KH", "kế hoạch"],
  ["TTg", "thủ tướng"],
  ["BGDĐT", "bộ giáo dục và đào tạo"],
  ["BNV", "bộ nội vụ"],
  ["BTC", "bộ tài chính"],
  ["VNĐ", "đồng"],
  ["VND", "đồng"],
  ["USD", "đô la Mỹ"],
  ["TNHH", "trách nhiệm hữu hạn"],
  ["CSGT", "cảnh sát giao thông"],
  ["BHXH", "bảo hiểm xã hội"],
  ["BHYT", "bảo hiểm y tế"],
];

/** Chữ viết tắt nước ngoài đọc như một từ: viết hoa chữ đầu để máy không đánh vần. */
const DOC_NHU_TU = ["UNICEF", "UNESCO", "NATO", "ASEAN", "FIFA", "NASA", "OPEC", "INTERPOL", "COVID"];

const DON_VI: Array<[RegExp, string]> = [
  [/(\d)\s*km\/h\b/g, "$1 ki-lô-mét một giờ"],
  [/(\d)\s*m²/g, "$1 mét vuông"],
  [/(\d)\s*km²/g, "$1 ki-lô-mét vuông"],
  [/(\d)\s*km\b/g, "$1 ki-lô-mét"],
  [/(\d)\s*kg\b/g, "$1 ki-lô-gam"],
  [/(\d)\s*cm\b/g, "$1 xăng-ti-mét"],
  [/(\d)\s*mm\b/g, "$1 mi-li-mét"],
  [/(\d)\s*ha\b/g, "$1 héc-ta"],
  [/(\d)\s*m\b/g, "$1 mét"],
  [/(\d)\s*°C/g, "$1 độ C"],
  [/(\d)\s*°/g, "$1 độ"],
  [/(\d)\s*%/g, "$1 phần trăm"],
  [/\$\s*(\d[\d.,]*)/g, "$1 đô la"],
  [/(\d)\s*đ\b/g, "$1 đồng"],
];

/** Từ điển riêng (người dùng sửa cách đọc): [chữ viết, chữ đọc]. Lưu trên máy người dùng. */
export function tuDienRieng(): Array<[string, string]> {
  try {
    const j = JSON.parse(localStorage.getItem("nts-tu-dien-doc") || "[]") as Array<[string, string]>;
    return Array.isArray(j) ? j.filter((x) => Array.isArray(x) && x[0] && x[1]) : [];
  } catch {
    return [];
  }
}

const bien = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const KHONG_CHU = "(?<![\\p{L}\\p{N}])";
const HET_CHU = "(?![\\p{L}\\p{N}])";

/** Chuẩn hóa một đoạn lời đọc. */
export function chuanHoa(vao: string, rieng: Array<[string, string]> = []): string {
  let s = vao.normalize("NFC");

  // từ điển riêng trước tiên (người dùng quyết cách đọc)
  for (const [a, b] of rieng) s = s.replace(new RegExp(`${KHONG_CHU}${bien(a)}${HET_CHU}`, "gu"), b);

  // số hiệu văn bản: 161/2024/NĐ-CP → số một trăm sáu mươi mốt năm hai nghìn ... nghị định chính phủ
  s = s.replace(/(số\s+)?(\d+)\/(\d{4})\/([A-ZĐa-z-]+(?:\/[A-ZĐa-z]+)?)/g, (_, _so, a, b, c: string) => {
    const ma = c
      .split(/[-/]/)
      .map((p) => VIET_TAT.find(([k]) => k === p)?.[1] ?? p)
      .join(" ");
    return `số ${docSo(a)} năm ${docSo(b)} ${ma}`;
  });
  s = s.replace(/(số\s+)?(\d+)-(QĐ|KH|NQ|CT|TB|BC|CV|HD)\/([A-ZĐ]+)/g, (_, _so, a, b, c) => {
    const tu = (x: string) => VIET_TAT.find(([k]) => k === x)?.[1] ?? x;
    return `số ${docSo(a)} ${tu(b)} ${tu(c)}`;
  });

  // ngày tháng năm
  s = s.replace(/(\d{1,2})\/(\d{1,2})\/(\d{4})/g, (_, d, m, y) => {
    const dd = Number(d);
    const mm = Number(m);
    if (mm < 1 || mm > 12 || dd < 1 || dd > 31) return _;
    return `${ngayChu(dd)} tháng ${THANG[mm]} năm ${docSo(y)}`;
  });
  // d/m không có năm: là ngày khi đứng sau từ chỉ thời gian, còn lại là phân số (1/3 → một phần ba)
  s = s.replace(/(^|[^\p{L}\d/])((?:\p{L}+\s+){0,1})(\d{1,2})\/(\d{1,2})(?![\d/])/gu, (toan, dau, tu: string, d, m) => {
    const dd = Number(d);
    const mm = Number(m);
    const laNgay = /^(ngày|hôm|từ|đến|tới|trước|sau|đầu|cuối|vào|đêm|sáng|trưa|chiều|tối|lúc|mai|nay|và|hoặc|tết|rằm)\s+$/iu.test(tu);
    if (laNgay && mm >= 1 && mm <= 12 && dd >= 1 && dd <= 31) return `${dau}${tu}${ngayChu(dd)} tháng ${THANG[mm]}`;
    if (Number(m) > 0) return `${dau}${tu}${docSo(d)} phần ${docSo(m)}`;
    return toan;
  });
  s = s.replace(/([Tt]háng)\s+(\d{1,2})(?!\d)/g, (_, t, m) => (Number(m) >= 1 && Number(m) <= 12 ? `${t} ${THANG[Number(m)]}` : _));
  s = s.replace(/([Nn]gày)\s+(\d{1,2})(?![\d/])/g, (_, t, d) => `${t} ${ngayChu(Number(d))}`);
  // "thứ 2" → "thứ hai", "thứ 4" → "thứ tư", "thứ 1" → "thứ nhất"
  s = s.replace(/([Tt]hứ)\s+(\d)(?!\d)/g, (_, t, d) => `${t} ${d === "1" ? "nhất" : d === "4" ? "tư" : CS[Number(d)]}`);

  // giờ: 8h30, 21:00, 8 giờ 30
  s = s.replace(/(\d{1,2})h(\d{2})?(?![\p{L}])/gu, (_, h, m) => `${docSo(h)} giờ${m && Number(m) ? ` ${docSo(m)}` : ""}`);
  s = s.replace(/(?<![\d:])(\d{1,2}):(\d{2})(?![\d:])/g, (_, h, m) => `${docSo(h)} giờ${Number(m) ? ` ${docSo(m)} phút` : ""}`);

  // thế kỷ, số La Mã
  s = s.replace(/([Tt]hế kỷ|[Tt]hế kỉ|[Kk]hóa|[Đđ]ại hội)\s+([IVXLCDM]+)(?![\p{L}])/gu, (_, t, r) => `${t} ${docSo(laMa(r))}`);

  // đơn vị, tiền, phần trăm
  for (const [re, ra] of DON_VI) s = s.replace(re, ra);

  // phút bù giờ 90+3, tỉ số 2-1
  s = s.replace(/(\d+)\+(\d+)/g, (_, a, b) => `${docSo(a)} cộng ${docSo(b)}`);
  s = s.replace(/([Tt]ỉ số|[Tt]ỷ số|[Tt]hắng|[Tt]hua|[Hh]òa)((?:\s+\p{L}+){0,3})\s+(\d{1,2})\s*-\s*(\d{1,2})(?![\d/])/gu, (_, t, giua, a, b) => `${t}${giua} ${docSo(a)} ${docSo(b)}`);
  s = s.replace(/(?<![\d/.,\p{L}])(\d{1,3})\s*[-–]\s*(\d{1,3})(?![\d/.,])/gu, (_, a, b) => `${docSo(a)} đến ${docSo(b)}`);
  // khoảng năm 2027-2028 → hai nghìn ... đến hai nghìn ...
  s = s.replace(/(?<![\d/])(\d{4})\s*[-–]\s*(\d{4})(?![\d/])/g, (_, a, b) => `${docSo(a)} đến ${docSo(b)}`);

  // số điện thoại, tổng đài: đọc từng số
  s = s.replace(/(?<![\d.,])(0\d{2,3}[\s.]?\d{3}[\s.]?\d{3,4}|1[89]00[\s.]?\d{3,4}(?:[\s.]?\d{2,4})?)(?!\d|[.,]\d)/g, (m) => docTungSo(m));

  // chữ dính số: 9A → 9 A, MP4 → MP 4, COVID-19 → COVID 19
  s = s.replace(/(\p{L})-?(\d)/gu, "$1 $2").replace(/(\d)(\p{L})/gu, "$1 $2");
  // số thập phân (dấu phẩy) và số có dấu chấm ngăn nghìn
  s = s.replace(/(\d+),(\d+)/g, (_, a, b: string) => `${docSo(a)} phẩy ${b.length <= 2 ? docSo(b) : docTungSo(b)}`);
  s = s.replace(/\d{1,3}(?:\.\d{3})+(?![\d,])/g, (m) => docSo(m.replace(/\./g, "")));
  s = s.replace(/\d+/g, (m) => (m.length > 15 ? docTungSo(m) : docSo(m)));

  // chữ viết tắt tiếng Việt
  for (const [a, b] of VIET_TAT.slice().sort((x, y) => y[0].length - x[0].length)) {
    const dauCham = a.endsWith(".");
    s = s.replace(new RegExp(`${KHONG_CHU}${bien(a)}${dauCham ? "" : HET_CHU}`, "gu"), `${b}${dauCham ? " " : ""}`);
  }
  // chữ viết tắt đọc như từ: viết hoa chữ đầu
  for (const a of DOC_NHU_TU) {
    s = s.replace(new RegExp(`${KHONG_CHU}${a}${HET_CHU}`, "gu"), a[0] + a.slice(1).toLowerCase());
  }
  s = s.replace(/&/g, " và ");
  // "vắc-xin", "ki-lô-mét": máy đọc gạch nối như ngắt nhẹ, giữ nguyên; gạch đầu dòng thừa bỏ đi
  s = s.replace(/\s[-–—]\s/g, ", ");
  s = s.replace(/\s+/g, " ").replace(/\s+([,.!?;:])/g, "$1").trim();
  // viết hoa lại đầu câu (chữ viết tắt đầu câu vừa đổi thành chữ thường)
  return s.replace(/(^|[.!?]\s+)(\p{Ll})/gu, (_, a, b: string) => a + b.toUpperCase());
}
