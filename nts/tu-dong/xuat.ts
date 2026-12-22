// Bản công cộng — xuất phim một chạm sau khi Dựng tự động: không mở hộp Xuất của trình dựng.
// Điện thoại, trình duyệt: phim giữ trong bộ nhớ rồi mở bảng Chia sẻ (TikTok, Facebook, YouTube, Lưu vào máy);
// máy không chia sẻ được tệp thì tải về. Bản máy tính: hộp chọn chỗ lưu của app.
// Mã riêng của Nguyen Toan Studio (NTS Dựng Phim), không thuộc OpenReel.

import { DEFAULT_VIDEO_SETTINGS, getExportEngine, type ExportResult, type VideoExportSettings } from "@openreel/core";
import { createDownloadWritable, exportFilename } from "../../services/export-runner";
import { ensureProjectFonts } from "../../services/project-fonts";
import { useProjectStore } from "../../stores/project-store";

export interface TienDoXuat {
  phan: number; // 0..1
  buoc: string;
}

/** Tệp ghi trong bộ nhớ: nhận cả ghi thẳng lẫn ghi theo vị trí (bộ trộn MP4 quay lại sửa đầu tệp). */
export function tepTrongBoNho(): { tep: FileSystemWritableFileStream; lay: (mime: string) => Blob; co: () => number } {
  let buf = new Uint8Array(8 << 20);
  let dai = 0;
  let viTri = 0;
  const dam = (n: number) => {
    if (n <= buf.length) return;
    let m = buf.length;
    while (m < n) m *= 2;
    const moi = new Uint8Array(m);
    moi.set(buf.subarray(0, dai));
    buf = moi;
  };
  const sangByte = (d: unknown): Uint8Array | null => {
    if (d instanceof Uint8Array) return d;
    if (d instanceof ArrayBuffer) return new Uint8Array(d);
    if (ArrayBuffer.isView(d)) return new Uint8Array(d.buffer as ArrayBuffer, d.byteOffset, d.byteLength);
    return null;
  };
  const ghi = (b: Uint8Array, o: number) => {
    dam(o + b.byteLength);
    buf.set(b, o);
    viTri = o + b.byteLength;
    if (viTri > dai) dai = viTri;
  };
  const tep = {
    async seek(p: number) {
      viTri = p;
    },
    async write(d: unknown) {
      if (d && typeof d === "object" && "type" in (d as Record<string, unknown>)) {
        const o = d as { type: string; position?: number; data?: unknown; size?: number };
        if (o.type === "seek") viTri = o.position ?? viTri;
        else if (o.type === "truncate") {
          dai = Math.min(dai, o.size ?? dai);
          viTri = Math.min(viTri, dai);
        } else if (o.type === "write") {
          const b = sangByte(o.data);
          if (b) ghi(b, o.position ?? viTri);
        }
        return;
      }
      if (d instanceof Blob) {
        ghi(new Uint8Array(await d.arrayBuffer()), viTri);
        return;
      }
      const b = sangByte(d);
      if (b) ghi(b, viTri);
    },
    async truncate(n: number) {
      dai = Math.min(dai, n);
      viTri = Math.min(viTri, dai);
    },
    async close() {},
    async abort() {},
  } as unknown as FileSystemWritableFileStream;
  return { tep, lay: (mime) => new Blob([buf.slice(0, dai)], { type: mime }), co: () => dai };
}

/** Cỡ khung theo dự án: dọc 1080×1920 (điện thoại), ngang 1920×1080 (máy tính). */
function caiDatXuat(): Partial<VideoExportSettings> {
  const p = useProjectStore.getState().project;
  const w = p?.settings?.width ?? 1920;
  const h = p?.settings?.height ?? 1080;
  const doc = h > w;
  return {
    ...DEFAULT_VIDEO_SETTINGS,
    format: "mp4",
    codec: "h264",
    width: doc ? 1080 : 1920,
    height: doc ? 1920 : 1080,
    frameRate: 30,
    // phim dọc ngắn giữ trong bộ nhớ điện thoại: 4 Mb/s đủ nét, 3 phút khoảng 90 MB
    bitrate: doc ? 4000 : 8000,
  };
}

/**
 * Xuất dự án đang mở thành MP4. Trình duyệt: trả tệp (để chia sẻ hoặc tải); bản máy tính: ghi thẳng vào chỗ người dùng chọn
 * và trả null.
 */
export async function xuatPhim(ten: string, bao: (t: TienDoXuat) => void, laMayTinh: boolean): Promise<File | null> {
  const project = useProjectStore.getState().project;
  if (!project) throw new Error("Chưa có phim để xuất.");
  const tenTep = exportFilename(ten || project.name, "mp4");
  const engine = getExportEngine();
  await engine.initialize();
  await ensureProjectFonts(project);
  const boNho = laMayTinh ? null : tepTrongBoNho();
  const dich = laMayTinh ? await createDownloadWritable(tenTep, "video/mp4") : boNho!.tep;
  const gen = engine.exportVideo(project, caiDatXuat(), dich, {});
  let kq: ExportResult | undefined;
  try {
    while (true) {
      const { value, done } = await gen.next();
      if (done) {
        kq = value;
        break;
      }
      bao({ phan: Math.max(0, Math.min(1, value.progress)), buoc: String(value.phase ?? "") });
    }
  } catch (e) {
    await dich.abort().catch(() => undefined);
    throw e;
  }
  if (!kq?.success) {
    await dich.abort().catch(() => undefined);
    throw new Error(kq?.error?.message || "Xuất phim không thành.");
  }
  if (!boNho) return null;
  return new File([boNho.lay("video/mp4")], tenTep, { type: "video/mp4" });
}

/** Điện thoại: mở bảng Chia sẻ của máy (TikTok, Facebook, YouTube, Lưu video); không được thì tải về. */
export async function chiaSeHoacTai(tep: File): Promise<"chia-se" | "tai"> {
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
  if (typeof nav.share === "function" && nav.canShare?.({ files: [tep] })) {
    try {
      await nav.share({ files: [tep], title: tep.name.replace(/\.mp4$/i, "") });
      return "chia-se";
    } catch (e) {
      if ((e as Error)?.name === "AbortError") return "chia-se"; // người dùng đóng bảng chia sẻ
    }
  }
  const url = URL.createObjectURL(tep);
  const a = document.createElement("a");
  a.href = url;
  a.download = tep.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return "tai";
}
