// Điều phối Trạm cảnh AI: cứ 20 giây nhận phiếu, nhặt tệp tải về, giao cảnh đang chờ cho trạm còn rảnh.
// Trạm chưa nối thì cảnh nằm chờ (nối xong tự chạy); trạm hỏng hay hết lượt thì cảnh sang trạm dự phòng.
import fs from "node:fs";
import path from "node:path";
import { anhSongMay, doVideo, tamGhep } from "./ffmpeg";
import { baoDoi, bayGio, chuyenDuPhong, docJson, dsCanh, duongDan, ghiJson, ghiNhatKy, khoGoc, luuCanh, tenVideoMoi, themKetQua } from "./kho";
import { MO_HINH_TRAM, TEN_TRAM, TRAM_MAY, TRAM_TAI_VE, type AnhChup, type CanhAi, type TramId, type TrangThaiTram } from "./kieu";
import { nhanPhieu } from "./phieu";
import { TramKaggle } from "./tram-kaggle";
import { docTien, TramModal } from "./tram-modal";
import { quetTaiVe, thuMucTaiVe } from "./tram-tai-ve";
import { TramZeroGpu } from "./tram-zerogpu";
import { TramClaude, thuMucViec } from "./tram-claude";
import { ViecApp } from "./viec";

interface CaiDat {
  tamDung: TramId[];
  /** Ảnh sống: "modal" (có chiều sâu, cần Modal) hoặc "may" (chạy trên máy, không chiều sâu). */
  anhSong?: "modal" | "may";
  /** Số cảnh tối đa mỗi lô Modal. */
  loModal?: number;
  /** Claude tự soát video cảnh AI mới (mặc định bật khi có khóa). */
  claudeTuSoat?: boolean;
}

export const modal = new TramModal();
export const kaggle = new TramKaggle();
export const zerogpu = new TramZeroGpu();
export const claude = new TramClaude();
export const viec = new ViecApp(claude, kaggle);

const dang = new Set<TramId>();
let lanHoiKaggle = 0;

export function caiDat(): CaiDat {
  return { tamDung: [], anhSong: "modal", loModal: 8, ...(docJson<CaiDat>(duongDan.tram()) ?? {}) };
}
export function luuCaiDat(c: CaiDat): void {
  ghiJson(duongDan.tram(), c);
}

function cho(tram: TramId): CanhAi[] {
  return dsCanh().filter((c) => c.tram === tram && c.trangThai === "cho");
}

function chayNen(tram: TramId, viec: () => Promise<void>): void {
  dang.add(tram);
  void viec()
    .catch((e) => {
      ghiNhatKy(`Trạm ${tram} lỗi: ${(e as Error).message}`);
    })
    .finally(() => {
      dang.delete(tram);
      baoDoi();
    });
}

/** Ảnh sống trên máy: phóng ảnh + đẩy máy quay êm (không có chiều sâu). */
async function anhSongTrenMay(c: CanhAi): Promise<void> {
  c.trangThai = "dang";
  luuCanh(c, "Ảnh sống: chạy trên máy (không chiều sâu)");
  const dich = tenVideoMoi(c, "anh-song");
  try {
    await anhSongMay(c.anh!, dich, Math.max(2, Math.min(20, c.giay || 8)), String(c.tuyChon?.kieu ?? "day"), Number(c.tuyChon?.huong ?? 1));
    const d = await doVideo(dich);
    const tg = await tamGhep(dich, d.giay, dich.replace(/\.mp4$/, "_4khung.jpg"));
    themKetQua(c, { tep: dich, tram: "anh-song", moHinh: "Ảnh tĩnh + đẩy máy quay (chạy trên máy, không chiều sâu)", ...d, tamGhep: tg, luc: bayGio() });
  } catch (e) {
    chuyenDuPhong(c, (e as Error).message.slice(0, 300));
  }
}

let dangLuot = false;

export async function motLuot(): Promise<void> {
  if (dangLuot) return;
  dangLuot = true;
  try {
    await nhanPhieu().catch((e) => ghiNhatKy(`đọc phiếu lỗi: ${(e as Error).message}`));
    await quetTaiVe().catch((e) => ghiNhatKy(`quét tải về lỗi: ${(e as Error).message}`));
    await kaggle.nhanKaggleJson().catch(() => false);
    await claude.nhanTepKhoa().catch(() => false);
    const cd = caiDat();
    // Việc giao app (Claude, giọng, tải tư liệu) chạy nền, không giữ lượt điều phối
    if (!viec.dangLam) void viec.motLuot(baoDoi, cd.claudeTuSoat !== false).catch((e) => ghiNhatKy(`Việc app lỗi: ${(e as Error).message}`));
    const dung = new Set(cd.tamDung);

    // Modal (Wan 2.2 A14B)
    const cm = cho("modal");
    if (cm.length && !dang.has("modal") && !dung.has("modal") && (await modal.daNoi())) {
      if (!modal.conTien()) for (const c of cm) chuyenDuPhong(c, `Modal đã chạm trần ${docTien().tran} USD tháng này`);
      else chayNen("modal", () => modal.chayWan(cm.slice(0, cd.loModal ?? 8), baoDoi));
    }

    // Ảnh sống
    const ca = cho("anh-song");
    if (ca.length && !dang.has("anh-song") && !dung.has("anh-song")) {
      if (cd.anhSong !== "may" && (await modal.daNoi()) && modal.conTien()) {
        chayNen("anh-song", async () => {
          try {
            await modal.chayAnhSong(ca.slice(0, 12), baoDoi);
          } catch (e) {
            ghiNhatKy(`Ảnh sống trên Modal lỗi (${(e as Error).message}); chạy trên máy`);
            for (const c of dsCanh().filter((x) => x.tram === "anh-song" && x.trangThai === "cho")) await anhSongTrenMay(c);
          }
        });
      } else {
        chayNen("anh-song", async () => {
          for (const c of ca) await anhSongTrenMay(c);
        });
      }
    }

    // ZeroGPU: mỗi lần một cảnh
    const cz = cho("zerogpu");
    if (cz.length && !dang.has("zerogpu") && !dung.has("zerogpu")) {
      if (zerogpu.hetLuot()) {
        // hết lượt hôm nay: cảnh nào có dự phòng thì chuyển luôn, không thì chờ lượt mới
        for (const c of cz) if (c.duPhong.length) chuyenDuPhong(c, `ZeroGPU ${zerogpu.moTaLuot()}`);
      } else if (await zerogpu.daNoi()) {
        chayNen("zerogpu", () => zerogpu.chayMot(cz[0], baoDoi));
      }
    }

    // Kaggle: lô kẹt quá 48 giờ thì bỏ (kể cả khi mất đăng nhập, không hỏi được nữa)
    if (!dang.has("kaggle")) kaggle.boLoQuaHan(baoDoi);
    // Kaggle: gửi lô khi rảnh; hỏi trạng thái 10 phút một lần
    if (!dung.has("kaggle") && !dang.has("kaggle") && (await kaggle.daNoi())) {
      if (kaggle.dangCoLo()) {
        if (Date.now() - lanHoiKaggle > 10 * 60e3) {
          lanHoiKaggle = Date.now();
          chayNen("kaggle", () => kaggle.hoiLo(baoDoi));
        }
      } else {
        const ck = cho("kaggle");
        if (ck.length) chayNen("kaggle", () => kaggle.guiLo(ck.slice(0, 30), baoDoi));
      }
    }
  } finally {
    dangLuot = false;
  }
}

let hen: NodeJS.Timeout | null = null;
export function batDau(): void {
  khoGoc();
  if (hen) return;
  const lap = () => {
    void motLuot().finally(() => {
      hen = setTimeout(lap, 20_000);
    });
  };
  hen = setTimeout(lap, 4000);
  ghiNhatKy("Trạm cảnh AI bắt đầu");
}
export function dung(): void {
  if (hen) clearTimeout(hen);
  hen = null;
}

export async function anhChup(): Promise<AnhChup> {
  const cd = caiDat();
  const ds = dsCanh();
  const dem = (t: TramId, s: CanhAi["trangThai"]) => ds.filter((c) => c.tram === t && c.trangThai === s).length;
  const tram: TrangThaiTram[] = [];
  for (const id of TRAM_MAY) {
    const tamDung = cd.tamDung.includes(id);
    let daNoi = true;
    let moTa = "";
    let choBam: string | undefined;
    let loi: string | undefined;
    if (id === "modal") {
      daNoi = await modal.daNoi();
      const t = docTien();
      moTa = daNoi ? `Tháng này ước đã dùng ${t.usd.toFixed(2)}/${t.tran} USD miễn phí` : "Chưa nối: bấm Nối, rồi bấm Cho phép trên trang Modal";
      choBam = modal.choBam;
      loi = modal.loiGanNhat;
    } else if (id === "kaggle") {
      daNoi = await kaggle.daNoi();
      moTa = daNoi ? kaggle.moTaLo() || `Rảnh (${kaggle.trangThai().nguoiDung ?? ""})` : "Chưa nối: bấm Nối, rồi bấm Cho phép trên trang Kaggle";
      choBam = kaggle.choBam;
      loi = kaggle.loiGanNhat;
    } else if (id === "zerogpu") {
      daNoi = await zerogpu.daNoi();
      moTa = daNoi ? `${zerogpu.ten()}: ${zerogpu.moTaLuot()}` : "Chưa nối: bấm Nối, đăng nhập Hugging Face trong cửa sổ hiện ra";
      loi = zerogpu.loiGanNhat;
    } else {
      const coModal = await modal.daNoi();
      moTa =
        cd.anhSong !== "may" && coModal && modal.conTien()
          ? "Có chiều sâu (máy CPU của Modal, vài xu mỗi cảnh)"
          : cd.anhSong !== "may" && coModal
            ? "Chạy trên máy này (Modal hết tiền tháng này nên tạm không chiều sâu)"
            : "Chạy trên máy này (đẩy máy quay, không chiều sâu)";
    }
    tram.push({
      id, ten: TEN_TRAM[id], daNoi, tamDung, moTa, choBam, loiGanNhat: loi,
      dangChay: dem(id, "dang"),
    });
  }
  for (const id of TRAM_TAI_VE) {
    const n = dem(id, "cho-tai");
    tram.push({
      id, ten: TEN_TRAM[id], daNoi: true, tamDung: false,
      moTa: n ? `${n} cảnh chờ tải về (tên tệp có mã cảnh)` : "Tải video về thư mục Tải về, tên tệp có mã cảnh", dangChay: 0,
    });
  }
  const claudeNoi = await claude.daNoi();
  return {
    kho: khoGoc(), taiVe: thuMucTaiVe(), tram, canh: ds,
    troLy: {
      claudeNoi,
      claudeMoTa: claudeNoi ? claude.moTa() : "Chưa có khóa Claude API",
      claudeLoi: claude.loiGanNhat,
      giongMoTa: viec.giong.moTa(),
      giongLoi: viec.giong.loiGanNhat,
      toMauMoTa: viec.toMau.moTa(),
      toMauLoi: viec.toMau.loiGanNhat,
      viecCho: viec.demCho(),
      thuMucViec: thuMucViec(),
      tuSoat: cd.claudeTuSoat !== false,
    },
  };
}

/** Thêm cảnh từ giao diện (ghi thành phiếu để đi đúng một đường với xưởng). */
export function themTuGiaoDien(c: { id: string; phim: string; prompt: string; anh?: string; giay?: number; tram: TramId; duPhong?: TramId[]; moTa?: string }): string {
  const ten = `giao-dien-${Date.now()}.json`;
  const tep = path.join(duongDan.phieu(), ten);
  fs.writeFileSync(tep, JSON.stringify({ phim: c.phim, canh: [{ id: c.id, prompt: c.prompt, anh: c.anh, giay: c.giay, tram: c.tram, du_phong: c.duPhong, mo_ta: c.moTa }] }), "utf8");
  // đặt giờ sửa lùi để lượt tới đọc ngay
  const t = new Date(Date.now() - 5000);
  fs.utimesSync(tep, t, t);
  return ten;
}

export { MO_HINH_TRAM };
