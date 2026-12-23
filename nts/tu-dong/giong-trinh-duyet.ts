// Bản công cộng — giọng nhẹ chạy ngay trong trình duyệt (điện thoại, máy yếu, bản web), 22/12/2026.
// Piper "vi_VN vais1000 medium" (mô hình MIT, dữ liệu VAIS-1000 CC BY 4.0, phải ghi công),
// chạy bằng onnxruntime-web (MIT); đổi chữ ra âm bằng piper_phonemize (bản WASM của @diffusionstudio/piper-wasm, MIT,
// bên trong có espeak-ng giấy phép GPL-3.0: tải riêng như một tệp độc lập, có ghi giấy phép và nguồn ở GIAY_PHEP).
// Lần đầu tải khoảng 80–90 MB (lưu trong bộ nhớ đệm của trình duyệt), sau đó đọc không cần mạng.
// Mã riêng của Nguyen Toan Studio (NTS Dựng Phim).

import { soTieng, tachCau, taoWav, type Cau } from "../giong-viet";
import { chuanHoa, tuDienRieng } from "./chuan-hoa";
import { hauKyGiong } from "./hau-ky-giong";
import { chiaPhuDe } from "./giong-may";

const ORT = "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.18.0/dist/";
const PIPER_WASM = "https://cdn.jsdelivr.net/npm/@diffusionstudio/piper-wasm@1.0.0/build/piper_phonemize";
const MO_HINH = "https://huggingface.co/rhasspy/piper-voices/resolve/main/vi/vi_VN/vais1000/medium/vi_VN-vais1000-medium.onnx";
const KHO_DEM = "nts-giong-trinh-duyet-v1";
// Bản web đặt sẵn mô hình trên chính trang của app, cắt phần dưới 25 MB (thử 23/12/2026: trang gọi thẳng huggingface.co bị trình duyệt từ chối).
const TREN_TRANG = "/nts/giong/vais1000";

export const GIAY_PHEP =
  "Giọng nhẹ: Piper vi_VN vais1000 (MIT), dữ liệu VAIS-1000 của Quoc Truong Do, Chi Mai Luong (CC BY 4.0); " +
  "onnxruntime-web (MIT); piper_phonemize/espeak-ng (GPL-3.0, mã nguồn: github.com/espeak-ng/espeak-ng, github.com/rhasspy/piper-phonemize).";

/** Cho phép đổi địa chỉ (để tự lưu trữ trên máy chủ của mình sau này, hoặc để thử). */
const diaChi = (k: string, mac: string) => {
  try {
    return localStorage.getItem(k) || mac;
  } catch {
    return mac;
  }
};

type Ort = {
  env: { wasm: { wasmPaths: string; numThreads: number } };
  InferenceSession: { create(b: ArrayBuffer): Promise<{ run(i: Record<string, unknown>): Promise<Record<string, { data: Float32Array }>> }> };
  Tensor: new (t: string, d: unknown, s: number[]) => unknown;
};
type CauHinh = { audio: { sample_rate: number }; espeak: { voice: string }; inference: { noise_scale: number; length_scale: number; noise_w: number } };

function napScript(url: string, tenToanCuc: string): Promise<unknown> {
  const g = globalThis as Record<string, unknown>;
  if (g[tenToanCuc]) return Promise.resolve(g[tenToanCuc]);
  return new Promise((ok, loi) => {
    const s = document.createElement("script");
    s.src = url;
    s.async = true;
    s.crossOrigin = "anonymous";
    s.onload = () => (g[tenToanCuc] ? ok(g[tenToanCuc]) : loi(new Error(`Không nạp được ${tenToanCuc}`)));
    s.onerror = () => loi(new Error(`Không tải được ${url}`));
    document.head.appendChild(s);
  });
}

/** Tải có lưu đệm (Cache Storage), báo tiến độ 0..1. */
async function taiDem(url: string, bao?: (u: number) => void): Promise<ArrayBuffer> {
  let kho: Cache | null = null;
  try {
    kho = await caches.open(KHO_DEM);
    const co = await kho.match(url);
    if (co) return await co.arrayBuffer();
  } catch {
    kho = null;
  }
  const r = await fetch(url);
  if (!r.ok || !r.body) throw new Error(`Tải ${url} lỗi ${r.status}`);
  const tong = Number(r.headers.get("content-length") || 0);
  const doc = r.body.getReader();
  const phan: Uint8Array[] = [];
  let da = 0;
  for (;;) {
    const { done, value } = await doc.read();
    if (done) break;
    phan.push(value);
    da += value.byteLength;
    if (tong) bao?.(da / tong);
  }
  const b = new Uint8Array(da);
  let o = 0;
  for (const p of phan) {
    b.set(p, o);
    o += p.byteLength;
  }
  try {
    await kho?.put(url, new Response(b.slice().buffer, { headers: { "content-type": "application/octet-stream" } }));
  } catch {
    /* hết chỗ lưu: lần sau tải lại */
  }
  return b.buffer;
}

export async function daCoGiongTrinhDuyet(): Promise<boolean> {
  try {
    const kho = await caches.open(KHO_DEM);
    return !!((await kho.match(`${TREN_TRANG}.phan0`)) ?? (await kho.match(diaChi("nts-piper-mo-hinh", MO_HINH))));
  } catch {
    return false;
  }
}

/** Mô hình đặt trên trang của app: { phan, byte, cauHinh }. Không có (bản máy tính, bản dựng thiếu tệp) thì null. */
async function moHinhTrenTrang(): Promise<{ phan: number; byte: number; cauHinh: CauHinh } | null> {
  try {
    const r = await fetch(`${TREN_TRANG}.json`);
    if (!r.ok) return null;
    const j = (await r.json()) as { phan?: number; byte?: number; cauHinh?: CauHinh };
    return j.phan && j.byte && j.cauHinh ? { phan: j.phan, byte: j.byte, cauHinh: j.cauHinh } : null;
  } catch {
    return null;
  }
}

async function taiMoHinh(bao?: (t: string) => void): Promise<{ b: ArrayBuffer; ch: CauHinh }> {
  const chu = (u: number) => bao?.(`Đang tải giọng nhẹ ${Math.round(u * 100)}% (khoảng 63 MB, một lần)`);
  const m = await moHinhTrenTrang();
  if (m) {
    const b = new Uint8Array(m.byte);
    let o = 0;
    for (let i = 0; i < m.phan; i++) {
      const p = new Uint8Array(await taiDem(`${TREN_TRANG}.phan${i}`, (u) => chu((i + u) / m.phan)));
      if (o + p.byteLength > m.byte) throw new Error("Tệp giọng nhẹ tải về không đúng, thử lại.");
      b.set(p, o);
      o += p.byteLength;
    }
    if (o !== m.byte) throw new Error("Tệp giọng nhẹ tải về chưa đủ, thử lại.");
    return { b: b.buffer, ch: m.cauHinh };
  }
  const mh = diaChi("nts-piper-mo-hinh", MO_HINH);
  const ch = JSON.parse(new TextDecoder().decode(await taiDem(`${mh}.json`))) as CauHinh;
  return { b: await taiDem(mh, chu), ch };
}

let phien: Promise<{ ort: Ort; s: Awaited<ReturnType<Ort["InferenceSession"]["create"]>>; ch: CauHinh }> | null = null;

function napMay(bao?: (t: string) => void) {
  if (phien) return phien;
  phien = (async () => {
    bao?.("Đang nạp bộ chạy giọng…");
    const ort = (await napScript(`${diaChi("nts-ort", ORT)}ort.min.js`, "ort")) as Ort;
    ort.env.wasm.wasmPaths = diaChi("nts-ort", ORT);
    ort.env.wasm.numThreads = globalThis.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 1) : 1;
    await napScript(`${diaChi("nts-piper-wasm", PIPER_WASM)}.js`, "createPiperPhonemize");
    const { b, ch } = await taiMoHinh(bao);
    bao?.("Đang mở giọng…");
    const s = await ort.InferenceSession.create(b);
    return { ort, s, ch };
  })();
  phien.catch(() => {
    phien = null;
  });
  return phien;
}

/** Đổi chữ ra mã âm bằng piper_phonemize (mỗi lần gọi một bộ mới, như cách bản gốc dùng). */
async function maAm(text: string, giong: string): Promise<number[]> {
  const tao = (globalThis as Record<string, unknown>).createPiperPhonemize as (m: Record<string, unknown>) => Promise<{ callMain(a: string[]): void }>;
  const goc = diaChi("nts-piper-wasm", PIPER_WASM);
  return new Promise((ok, loi) => {
    let xong = false;
    void tao({
      print: (l: string) => {
        try {
          const j = JSON.parse(l) as { phoneme_ids?: number[] };
          if (j.phoneme_ids && !xong) {
            xong = true;
            ok(j.phoneme_ids);
          }
        } catch {
          /* dòng khác */
        }
      },
      printErr: (l: string) => {
        if (!xong && /error/i.test(l)) {
          xong = true;
          loi(new Error(l));
        }
      },
      locateFile: (f: string) => (f.endsWith(".wasm") ? `${goc}.wasm` : f.endsWith(".data") ? `${goc}.data` : f),
    })
      .then((m) => m.callMain(["-l", giong, "--input", JSON.stringify([{ text }]), "--espeak_data", "/espeak-ng-data"]))
      .catch((e: Error) => {
        if (!xong) loi(e);
      });
  });
}

/** Đọc một câu, trả PCM float ở tần số của mô hình. */
async function docCau(text: string): Promise<{ pcm: Float32Array; tanSo: number }> {
  const { ort, s, ch } = await napMay();
  const id = await maAm(text, ch.espeak.voice);
  const out = await s.run({
    input: new ort.Tensor("int64", BigInt64Array.from(id.map((x) => BigInt(x))), [1, id.length]),
    input_lengths: new ort.Tensor("int64", BigInt64Array.from([BigInt(id.length)]), [1]),
    scales: new ort.Tensor("float32", Float32Array.from([ch.inference.noise_scale, ch.inference.length_scale, ch.inference.noise_w]), [3]),
  });
  const ra = (out.output ?? Object.values(out)[0]).data;
  return { pcm: Float32Array.from(ra), tanSo: ch.audio.sample_rate };
}

/**
 * Đọc lời các cảnh bằng giọng nhẹ trong trình duyệt. Trả về giống giọng trên máy: WAV, phụ đề ngắn, mốc từng câu
 * (đúng thứ tự tachCau của từng cảnh, để chia cảnh).
 */
export async function docGiongTrinhDuyet(
  loiCanh: string[],
  bao?: (t: string) => void,
  signal?: AbortSignal,
): Promise<{ wav: Blob; thoiLuong: number; cau: Cau[]; cauCau: Cau[] }> {
  await napMay(bao);
  const rieng = tuDienRieng();
  const ds = loiCanh.flatMap((loi) => {
    const c = tachCau(loi);
    return c.map((text, i) => ({ text, hetDoan: i === c.length - 1 }));
  });
  const doc: Array<{ text: string; pcm: Float32Array; hetDoan: boolean }> = [];
  let tanSo = 22050;
  for (let i = 0; i < ds.length; i++) {
    if (signal?.aborted) throw new DOMException("Đã dừng", "AbortError");
    bao?.(`Đang đọc câu ${i + 1}/${ds.length} (giọng nhẹ)…`);
    const r = await docCau(chuanHoa(ds[i].text, rieng));
    tanSo = r.tanSo;
    doc.push({ text: ds[i].text, pcm: r.pcm, hetDoan: ds[i].hetDoan });
  }
  const kq = hauKyGiong(doc, { tanSo });
  const cauCau = kq.cau.map((c) => ({ text: c.text, bd: c.bd, kt: c.kt }));
  return {
    wav: taoWav(kq.pcm, tanSo),
    thoiLuong: kq.pcm.length / tanSo,
    cauCau,
    cau: cauCau.flatMap((c) => chiaPhuDe(c.text, c.bd, c.kt)),
  };
}

export const uocTieng = (loi: string[]) => loi.reduce((a, l) => a + soTieng(l), 0);
