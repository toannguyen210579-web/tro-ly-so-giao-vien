// Giọng đọc tiếng Việt bằng Gemini và phụ đề khớp giọng.
// Mã riêng của Nguyen Toan Studio (NTS Dựng Phim), không thuộc OpenReel.
// Cách làm giống công cụ dựng clip đang dùng: gọi Gemini một lần cho cả lời đọc,
// dặn nghỉ giữa các câu, rồi tìm các khoảng lặng dài nhất để biết mỗi câu bắt đầu, kết thúc lúc nào.

export const GIONG = [
  { id: "Kore", ten: "Kore · nữ, chắc giọng" },
  { id: "Aoede", ten: "Aoede · nữ, nhẹ nhàng" },
  { id: "Leda", ten: "Leda · nữ, trẻ trung" },
  { id: "Zephyr", ten: "Zephyr · nữ, tươi sáng" },
  { id: "Charon", ten: "Charon · nam, rõ ràng" },
  { id: "Orus", ten: "Orus · nam, chắc giọng" },
  { id: "Puck", ten: "Puck · nam, vui" },
  { id: "Fenrir", ten: "Fenrir · nam, sôi nổi" },
] as const;

export const VUNG = [
  { id: "bac", ten: "Miền Bắc", loi: "giọng miền Bắc" },
  { id: "nam", ten: "Miền Nam", loi: "giọng miền Nam" },
] as const;

export const KIEU_DOC = [
  { id: "ban-tin", ten: "Bản tin", loi: "rõ ràng, như phát thanh viên đọc bản tin, nhịp vừa phải" },
  { id: "ke-chuyen", ten: "Kể chuyện lịch sử", loi: "trầm ấm, chậm rãi, như người kể chuyện lịch sử, có cảm xúc" },
  { id: "soi-noi", ten: "Sôi nổi", loi: "tươi vui, sôi nổi, nhịp hơi nhanh" },
] as const;

// Thứ tự thử khi mẫu trước hết lượt trong ngày (gói miễn phí giới hạn lượt mỗi ngày cho từng mẫu)
export const MAU_GEMINI = [
  "gemini-3.1-flash-tts-preview",
  "gemini-3.8-flash-tts",
  "gemini-2.5-flash-preview-tts",
] as const;

// Mẫu 3.8 đọc thành tiếng cả câu dặn kiểu đọc, nên chỉ gửi lời trơn
const MAU_KHONG_DAN = new Set<string>(["gemini-3.8-flash-tts"]);

export interface Cau {
  text: string;
  bd: number; // giây bắt đầu
  kt: number; // giây kết thúc
}

export interface KetQuaGiong {
  wav: Blob;
  thoiLuong: number;
  cau: Cau[]; // từng dòng phụ đề (cụm trong câu)
  cauCau: Cau[]; // từng câu trọn vẹn, để biết mỗi cảnh dài bao lâu
  soCau: number;
  mau: string;
  canhBao?: string;
}

export class LoiGiong extends Error {}

/** Tách lời đọc thành câu: mỗi dòng là một đoạn, trong đoạn tách sau dấu . ! ? … có khoảng trắng phía sau. */
export function tachCau(vanBan: string): string[] {
  const ra: string[] = [];
  for (const doan of vanBan.split(/\n+/)) {
    const s = doan.trim();
    if (!s) continue;
    for (const p of s.split(/(?<=[.!?…])\s+(?=\S)/u)) {
      const q = p.trim();
      if (q) ra.push(q);
    }
  }
  return ra;
}

/**
 * Số tiếng (âm tiết) khi đọc câu tiếng Việt, dùng để ước thời lượng và chia thời gian.
 * Con số đọc thành nhiều tiếng: "1288" là "một nghìn hai trăm tám mươi tám", tính gần đúng 2 tiếng mỗi chữ số.
 */
export function soTieng(cau: string): number {
  let n = 0;
  for (const w of cau.split(/\s+/)) {
    if (!/[\p{L}\p{N}]/u.test(w)) continue;
    const so = w.replace(/\D/g, "").replace(/^0+(?=\d)/, "");
    n += so.length && !/\p{L}/u.test(w) ? Math.max(1, 2 * so.length - 1) : 1;
  }
  return n || 1;
}

export function uocGiay(vanBan: string): number {
  return tachCau(vanBan).reduce((s, c) => s + soTieng(c), 0) / 3.2;
}

function dongDan(vung: string, kieu: string): string {
  const v = VUNG.find((x) => x.id === vung) ?? VUNG[0];
  const k = KIEU_DOC.find((x) => x.id === kieu) ?? KIEU_DOC[0];
  return `Đọc bằng tiếng Việt, ${v.loi}, ${k.loi}. Giữa các câu dưới đây nghỉ khoảng một giây:\n\n`;
}

/** Giải base64 PCM 16 bit thành mẫu số thực -1..1 */
export function giaiPcm(base64: string): Float32Array {
  const nhi = atob(base64);
  const n = Math.floor(nhi.length / 2);
  const ra = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let v = nhi.charCodeAt(2 * i) | (nhi.charCodeAt(2 * i + 1) << 8);
    if (v >= 0x8000) v -= 0x10000;
    ra[i] = v / 32768;
  }
  return ra;
}

export interface KhoangLang {
  bd: number;
  kt: number;
}

/** Tìm các khoảng lặng (độ lớn dưới ngưỡng dB) dài ít nhất `toiThieu` giây, đo theo khung 10 ms. */
export function timKhoangLang(mau: Float32Array, tanSo: number, nguongDb = -40, toiThieu = 0.3): KhoangLang[] {
  const khung = Math.max(1, Math.round(tanSo * 0.01));
  const nguong = Math.pow(10, nguongDb / 20);
  const soKhung = Math.floor(mau.length / khung);
  const ra: KhoangLang[] = [];
  let dau = -1;
  for (let f = 0; f < soKhung; f++) {
    let tong = 0;
    for (let i = f * khung; i < (f + 1) * khung; i++) tong += mau[i] * mau[i];
    const lang = Math.sqrt(tong / khung) < nguong;
    if (lang) {
      if (dau < 0) dau = f;
    } else if (dau >= 0) {
      if ((f - dau) * 0.01 >= toiThieu) ra.push({ bd: dau * 0.01, kt: f * 0.01 });
      dau = -1;
    }
  }
  if (dau >= 0 && (soKhung - dau) * 0.01 >= toiThieu) ra.push({ bd: dau * 0.01, kt: soKhung * 0.01 });
  return ra;
}

/**
 * Chia thời gian cho từng câu. Ranh giới giữa các câu là N-1 khoảng lặng dài nhất nằm giữa lúc bắt đầu
 * và kết thúc nói. Không đủ khoảng lặng thì chia theo số tiếng của từng câu.
 */
export function chiaThoiGian(cau: string[], lang: KhoangLang[], tong: number): { cau: Cau[]; chiaTheoTieng: boolean } {
  const n = cau.length;
  const dauNoi = lang.length && lang[0].bd <= 0.02 ? lang[0].kt : 0;
  const cuoi = lang.length ? lang[lang.length - 1] : undefined;
  const cuoiNoi = cuoi && cuoi.kt >= tong - 0.02 ? cuoi.bd : tong;
  if (n === 0) return { cau: [], chiaTheoTieng: false };
  if (n === 1) return { cau: [{ text: cau[0], bd: dauNoi, kt: cuoiNoi }], chiaTheoTieng: false };

  const giua = lang.filter((g) => g.bd > dauNoi + 0.2 && g.kt < cuoiNoi - 0.1);
  if (giua.length >= n - 1) {
    const chon = [...giua].sort((a, b) => b.kt - b.bd - (a.kt - a.bd)).slice(0, n - 1).sort((a, b) => a.bd - b.bd);
    return {
      cau: cau.map((text, i) => ({
        text,
        bd: i === 0 ? dauNoi : chon[i - 1].kt,
        kt: i === n - 1 ? cuoiNoi : chon[i].bd,
      })),
      chiaTheoTieng: false,
    };
  }
  const tieng = cau.map(soTieng);
  const tongTieng = tieng.reduce((a, b) => a + b, 0);
  const dai = cuoiNoi - dauNoi;
  let daQua = 0;
  return {
    cau: cau.map((text, i) => {
      const bd = dauNoi + (dai * daQua) / tongTieng;
      daQua += tieng[i];
      return { text, bd, kt: dauNoi + (dai * daQua) / tongTieng };
    }),
    chiaTheoTieng: true,
  };
}

/**
 * Chia một câu thành các cụm theo dấu phẩy, chấm phẩy, hai chấm để phụ đề hiện đúng lúc người đọc ngừng.
 * Mỗi dấu ứng với khoảng lặng gần chỗ dự tính (theo số tiếng) nhất; lệch quá xa thì giữ nguyên cả câu.
 */
/** Dòng phụ đề dài hơn `toiDa` chữ thì chia thành các dòng dài gần bằng nhau (không để sót một chữ lẻ ở dòng sau),
 * thời gian chia theo số tiếng. Dùng trước importSRT để trình dựng không cắt dòng kiểu 7 chữ + 1 chữ. */
export function canBangDong(cau: Cau[], toiDa: number): Cau[] {
  const ra: Cau[] = [];
  for (const c of cau) {
    const tu = c.text.split(/\s+/).filter(Boolean);
    if (toiDa < 1 || tu.length <= toiDa) {
      ra.push(c);
      continue;
    }
    const k = Math.ceil(tu.length / toiDa);
    const nhom: string[] = [];
    for (let i = 0, dau = 0; i < k; i++) {
      const cuoi = Math.round(((i + 1) * tu.length) / k);
      nhom.push(tu.slice(dau, cuoi).join(" "));
      dau = cuoi;
    }
    const tieng = nhom.map((x) => Math.max(1, soTieng(x)));
    const tong = tieng.reduce((a, b) => a + b, 0);
    let t = c.bd;
    nhom.forEach((text, i) => {
      const kt = i === nhom.length - 1 ? c.kt : t + ((c.kt - c.bd) * tieng[i]) / tong;
      ra.push({ text, bd: t, kt });
      t = kt;
    });
  }
  return ra;
}

export function chiaCum(c: Cau, lang: KhoangLang[]): Cau[] {
  const cum = c.text.split(/(?<=[,;:])\s+/u).filter(Boolean);
  if (cum.length < 2) return [c];
  const trong = lang.filter((g) => g.bd > c.bd + 0.15 && g.kt < c.kt - 0.15);
  if (trong.length < cum.length - 1) return [c];
  const tieng = cum.map(soTieng);
  const tong = tieng.reduce((a, b) => a + b, 0);
  const dai = c.kt - c.bd;
  const ra: Cau[] = [];
  let truoc = c.bd;
  let tichLuy = 0;
  let tu = 0;
  for (let k = 0; k < cum.length - 1; k++) {
    tichLuy += tieng[k];
    const mong = c.bd + (dai * tichLuy) / tong;
    let tot = -1;
    let kc = Infinity;
    for (let j = tu; j < trong.length - (cum.length - 2 - k); j++) {
      const d = Math.abs((trong[j].bd + trong[j].kt) / 2 - mong);
      if (d < kc) {
        kc = d;
        tot = j;
      }
    }
    if (tot < 0 || kc > 0.3 * dai) return [c];
    ra.push({ text: cum[k], bd: truoc, kt: trong[tot].bd });
    truoc = trong[tot].kt;
    tu = tot + 1;
  }
  ra.push({ text: cum[cum.length - 1], bd: truoc, kt: c.kt });
  return ra;
}

/** Đóng gói mẫu số thực thành tệp WAV 16 bit một kênh. */
export function taoWav(mau: Float32Array, tanSo: number): Blob {
  const buf = new ArrayBuffer(44 + mau.length * 2);
  const v = new DataView(buf);
  const ghi = (o: number, s: string) => {
    for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i));
  };
  ghi(0, "RIFF");
  v.setUint32(4, 36 + mau.length * 2, true);
  ghi(8, "WAVE");
  ghi(12, "fmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, tanSo, true);
  v.setUint32(28, tanSo * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  ghi(36, "data");
  v.setUint32(40, mau.length * 2, true);
  for (let i = 0; i < mau.length; i++) {
    const x = Math.max(-1, Math.min(1, mau[i]));
    v.setInt16(44 + i * 2, x < 0 ? x * 0x8000 : x * 0x7fff, true);
  }
  return new Blob([buf], { type: "audio/wav" });
}

function gioSrt(giay: number): string {
  const ms = Math.max(0, Math.round(giay * 1000));
  const h = Math.floor(ms / 3600000);
  const m = Math.floor((ms % 3600000) / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  const p = (x: number, d = 2) => String(x).padStart(d, "0");
  return `${p(h)}:${p(m)}:${p(s)},${p(ms % 1000, 3)}`;
}

/** Phụ đề SRT, lệch thêm `lech` giây (vị trí đặt giọng trên dòng thời gian). */
export function taoSrt(cau: Cau[], lech = 0): string {
  return cau
    .map((c, i) => `${i + 1}\n${gioSrt(c.bd + lech)} --> ${gioSrt(c.kt + lech)}\n${c.text}\n`)
    .join("\n");
}

interface TraLoiGemini {
  candidates?: Array<{ content?: { parts?: Array<{ inlineData?: { data?: string; mimeType?: string } }> } }>;
}

async function goiMot(
  khoa: string,
  mau: string,
  noiDung: string,
  giong: string,
  signal?: AbortSignal,
): Promise<{ pcm: Float32Array; tanSo: number }> {
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${mau}:generateContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": khoa },
    body: JSON.stringify({
      contents: [{ parts: [{ text: noiDung }] }],
      generationConfig: {
        responseModalities: ["AUDIO"],
        speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: giong } } },
      },
    }),
    signal,
  });
  if (!res.ok) {
    const than = (await res.text()).slice(0, 600);
    throw Object.assign(new LoiGiong(`Gemini báo lỗi ${res.status}`), { status: res.status, than });
  }
  const json = (await res.json()) as TraLoiGemini;
  const phan = json.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data)?.inlineData;
  if (!phan?.data) throw new LoiGiong("Gemini không trả về giọng đọc. Thử lại hoặc rút ngắn lời đọc.");
  const tanSo = Number(/rate=(\d+)/.exec(phan.mimeType ?? "")?.[1] ?? 24000);
  return { pcm: giaiPcm(phan.data), tanSo };
}

function cho(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((ok, loi) => {
    const t = setTimeout(ok, ms);
    signal?.addEventListener("abort", () => {
      clearTimeout(t);
      loi(new DOMException("Đã dừng", "AbortError"));
    }, { once: true });
  });
}

export interface TuyChonGiong {
  khoa: string;
  vanBan: string;
  giong: string;
  vung: string;
  kieu: string;
  signal?: AbortSignal;
  baoTinh?: (thongBao: string) => void;
  /** Đổi chữ trước khi đọc (số, ngày, viết tắt); phụ đề vẫn giữ chữ gốc. */
  docThanh?: (cau: string) => string;
}

/** Tạo giọng đọc cho cả lời đọc và thời gian từng câu để làm phụ đề. */
export async function taoGiongViet(tc: TuyChonGiong): Promise<KetQuaGiong> {
  const cau = tachCau(tc.vanBan);
  if (!cau.length) throw new LoiGiong("Chưa có lời đọc.");
  if (!tc.khoa.trim()) throw new LoiGiong("Chưa có khóa Gemini.");
  let loiCuoi = "";
  for (const mau of MAU_GEMINI) {
    const doc = tc.docThanh ? cau.map((c) => tc.docThanh!(c)) : cau;
    const noiDung = (MAU_KHONG_DAN.has(mau) ? "" : dongDan(tc.vung, tc.kieu)) + doc.join("\n\n");
    for (let lan = 0; lan < 2; lan++) {
      tc.baoTinh?.(`Đang tạo giọng (${mau})…`);
      try {
        const { pcm, tanSo } = await goiMot(tc.khoa.trim(), mau, noiDung, tc.giong, tc.signal);
        tc.baoTinh?.("Đang chia câu cho phụ đề…");
        const tong = pcm.length / tanSo;
        const lang = timKhoangLang(pcm, tanSo);
        const chia = chiaThoiGian(cau, lang, tong);
        const dong = chia.chiaTheoTieng ? chia.cau : chia.cau.flatMap((c) => chiaCum(c, lang));
        // Cắt bớt khoảng lặng đầu và cuối, chừa 0,1 giây trước và 0,3 giây sau
        const dau = Math.max(0, (chia.cau[0]?.bd ?? 0) - 0.1);
        const cuoi = Math.min(tong, (chia.cau[chia.cau.length - 1]?.kt ?? tong) + 0.3);
        const cat = pcm.subarray(Math.floor(dau * tanSo), Math.ceil(cuoi * tanSo));
        return {
          wav: taoWav(cat, tanSo),
          thoiLuong: cat.length / tanSo,
          cau: dong.map((c) => ({ text: c.text, bd: Math.max(0, c.bd - dau), kt: c.kt - dau })),
          cauCau: chia.cau.map((c) => ({ text: c.text, bd: Math.max(0, c.bd - dau), kt: c.kt - dau })),
          soCau: cau.length,
          mau,
          canhBao: chia.chiaTheoTieng
            ? "Không tìm đủ chỗ ngừng giữa các câu, phụ đề được chia theo số tiếng; nên xem lại vài câu."
            : undefined,
        };
      } catch (e) {
        if ((e as Error).name === "AbortError") throw e;
        const status = (e as { status?: number }).status;
        const than = (e as { than?: string }).than ?? "";
        if (status === 400 || status === 401 || status === 403) {
          if (/API key|API_KEY|PERMISSION|permission/i.test(than)) {
            throw new LoiGiong("Khóa Gemini không đúng hoặc chưa được bật. Kiểm tra lại khóa.");
          }
        }
        if (status === 429 && /PerMinute|per minute/i.test(than) && lan === 0) {
          tc.baoTinh?.("Gemini đang giới hạn lượt mỗi phút, chờ 60 giây rồi thử lại…");
          await cho(60000, tc.signal);
          continue;
        }
        loiCuoi = status ? `${mau}: lỗi ${status} ${than.slice(0, 160)}` : (e as Error).message;
        // Hết lượt trong ngày hoặc mẫu không dùng được: chuyển sang mẫu sau
        break;
      }
    }
  }
  throw new LoiGiong(`Không tạo được giọng. ${loiCuoi}`);
}
