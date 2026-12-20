// Thư mục việc giao app (20/12/2026): D:\VIET NAM TIEU DIEM\APP NTS DUNG PHIM\viec\. Xưởng thả tệp <tên>.json, app làm
// rồi ghi kết quả vào viec\xong\<tên>.ket-qua.json (lỗi: viec\loi\<tên>.loi.txt), tệp việc chuyển sang da-lam\ hoặc loi\.
// Các loại: soat-canh, dich, cau-lenh, tu-do (Claude API); giong (VieNeu, Kokoro trên Kaggle CPU); tai (tải tư liệu về ổ D);
// to-mau (tô màu ảnh, phim đen trắng trên Kaggle CPU); dung (đổi bảng dựng thành .oreel rồi tự xuất); ban-do (vẽ bản đồ động ra MP4).
// Việc nào chưa đủ điều kiện (chưa có khóa Claude, chưa nối Kaggle, đang đọc giọng việc khác) thì nằm chờ, không bỏ.
// Mã riêng của Nguyen Toan Studio.
import { net } from "electron";
import fs from "node:fs";
import path from "node:path";
import { bayGio, ghiJson, ghiNhatKy } from "./kho";
import { viecBanDo } from "./ban-do";
import { viecDung } from "./bang-dung";
import { thuMucViec, VIEC_CLAUDE, type TramClaude, docTienClaude } from "./tram-claude";
import { TramGiong } from "./tram-giong";
import { TramToMau } from "./tram-to-mau";
import type { TramKaggle } from "./tram-kaggle";

const ngu = (ms: number) => new Promise((r) => setTimeout(r, ms));

function chuyen(tep: string, thu: string, ten: string): void {
  try {
    fs.renameSync(tep, path.join(thuMucViec(), thu, `${ten}-${Date.now()}.json`));
  } catch {
    // bỏ qua
  }
}

function hong(tep: string, ten: string, loi: string): void {
  fs.writeFileSync(path.join(thuMucViec(), "loi", `${ten}.loi.txt`), `${bayGio()} ${loi}\n`, "utf8");
  chuyen(tep, "loi", ten);
  ghiNhatKy(`Việc ${ten} hỏng: ${loi.slice(0, 200)}`);
}

/** Tải tư liệu (Commons, Pixabay, kho phim tư liệu...) bằng mạng của máy bàn về thư mục "ve" trên ổ D. */
async function tai(v: Record<string, unknown>): Promise<Record<string, unknown>> {
  const ve = String(v.ve ?? "");
  if (!/^[A-Za-z]:\\/.test(ve) && !path.isAbsolute(ve)) throw new Error("việc tai cần \"ve\": thư mục đích (đường dẫn đầy đủ)");
  const ds = Array.isArray(v.tep) ? (v.tep as (string | { url: string; ten?: string })[]) : [];
  if (!ds.length) throw new Error("việc tai cần mảng tep");
  fs.mkdirSync(ve, { recursive: true });
  const kq: { ten: string; byte?: number; loi?: string; co_san?: boolean }[] = [];
  for (const x of ds) {
    const url = typeof x === "string" ? x : x.url;
    let ten = typeof x === "string" ? "" : x.ten ?? "";
    if (!ten) ten = decodeURIComponent(new URL(url).pathname.split("/").pop() || `tep-${kq.length + 1}`);
    ten = ten.replace(/[<>:"/\\|?*]+/g, "_");
    const dich = path.join(ve, ten);
    if (fs.existsSync(dich) && fs.statSync(dich).size > 0) {
      kq.push({ ten, byte: fs.statSync(dich).size, co_san: true });
      continue;
    }
    let loi = "";
    for (let lan = 0; lan < 3; lan++) {
      try {
        const r = await net.fetch(url, { headers: { "User-Agent": "NTSDungPhim/0.10 (Nguyen Toan Studio; nguyentoanstudio.com)" } });
        if (r.status === 429) {
          await ngu(15_000 * (lan + 1));
          loi = "HTTP 429";
          continue;
        }
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        const tam = `${dich}.tai`;
        fs.writeFileSync(tam, Buffer.from(await r.arrayBuffer()));
        fs.renameSync(tam, dich);
        kq.push({ ten, byte: fs.statSync(dich).size });
        loi = "";
        break;
      } catch (e) {
        loi = (e as Error).message;
        await ngu(3000);
      }
    }
    if (loi) kq.push({ ten, loi });
    await ngu(1200); // nhẹ tay với máy chủ tư liệu
  }
  const loiN = kq.filter((x) => x.loi).length;
  return { ve, so_tep: kq.length, so_loi: loiN, tep: kq };
}

export class ViecApp {
  readonly giong: TramGiong;
  readonly toMau: TramToMau;
  dangLam = false;
  constructor(private claude: TramClaude, private kaggle: TramKaggle) {
    this.giong = new TramGiong(kaggle);
    this.toMau = new TramToMau(kaggle);
  }

  /** Số việc đang chờ trong thư mục (cho giao diện). */
  demCho(): number {
    try {
      return fs.readdirSync(thuMucViec()).filter((f) => f.toLowerCase().endsWith(".json")).length;
    } catch {
      return 0;
    }
  }

  async motLuot(baoDoi: () => void, tuSoat = true): Promise<void> {
    if (this.dangLam) return;
    this.dangLam = true;
    try {
      // giọng đang đọc trên Kaggle: hỏi trạng thái
      if (this.giong.dang() && (await this.kaggle.daNoi())) {
        await this.giong.hoi().catch((e) => {
          this.giong.loiGanNhat = (e as Error).message;
          ghiNhatKy(`Giọng: hỏi Kaggle lỗi: ${(e as Error).message}`);
        });
      }
      if (this.toMau.dang() && (await this.kaggle.daNoi())) {
        await this.toMau.hoi().catch((e) => {
          this.toMau.loiGanNhat = (e as Error).message;
          ghiNhatKy(`Tô màu: hỏi Kaggle lỗi: ${(e as Error).message}`);
        });
      }
      const g = thuMucViec();
      const ds = fs
        .readdirSync(g)
        .filter((f) => f.toLowerCase().endsWith(".json"))
        .map((f) => ({ f, t: fs.statSync(path.join(g, f)).mtimeMs }))
        .filter((x) => Date.now() - x.t > 3000)
        .sort((a, b) => a.t - b.t);
      const coClaude = await this.claude.daNoi();
      for (const { f } of ds) {
        const tep = path.join(g, f);
        const ten = f.replace(/\.json$/i, "");
        let v: Record<string, unknown>;
        try {
          v = JSON.parse(fs.readFileSync(tep, "utf8").replace(/^\uFEFF/, "")) as Record<string, unknown>;
        } catch (e) {
          hong(tep, ten, `tệp việc không đọc được: ${(e as Error).message}`);
          continue;
        }
        const loai = String(v.loai ?? "");
        if (VIEC_CLAUDE.includes(loai)) {
          if (!coClaude || !this.claude.conTien()) continue; // chờ khóa hoặc tháng sau
          const truoc = docTienClaude().usd;
          ghiNhatKy(`Claude: bắt đầu việc ${f} (${loai})`);
          try {
            const ra = await this.claude.lamViec(ten, v);
            const tien = docTienClaude().usd - truoc;
            ghiJson(path.join(g, "xong", `${ten}.ket-qua.json`), { viec: f, loai, xong: bayGio(), usd: Math.round(tien * 1e4) / 1e4, ...ra });
            chuyen(tep, "da-lam", ten);
            ghiNhatKy(`Claude: xong việc ${f}, ${tien.toFixed(3)} USD`);
          } catch (e) {
            const m = (e as Error).message;
            if (/trần|tín dụng|credit|401|khóa|529|overloaded/i.test(m)) {
              ghiNhatKy(`Claude: việc ${f} tạm dừng: ${m.slice(0, 200)}`);
              break; // để nguyên tệp việc, lượt sau làm lại
            }
            hong(tep, ten, m);
          }
        } else if (loai === "giong") {
          const sai = TramGiong.kiem(v);
          if (sai) {
            hong(tep, ten, sai);
            continue;
          }
          if (this.giong.dang() || !(await this.kaggle.daNoi())) continue; // mỗi lần đọc một việc
          try {
            await this.giong.gui(ten, v);
            chuyen(tep, "dang", ten);
          } catch (e) {
            this.giong.loiGanNhat = (e as Error).message;
            ghiNhatKy(`Giọng: gửi ${f} lỗi (thử lại lượt sau): ${(e as Error).message}`);
          }
        } else if (loai === "to-mau") {
          const sai = TramToMau.kiem(v);
          if (sai) {
            hong(tep, ten, sai);
            continue;
          }
          if (this.toMau.dang() || !this.toMau.nenGui(ten) || !(await this.kaggle.daNoi())) continue; // mỗi lần tô một việc
          try {
            await this.toMau.gui(ten, v);
            chuyen(tep, "dang", ten);
          } catch (e) {
            const m = (e as Error).message;
            this.toMau.loiGanNhat = m;
            // tệp sai (không thấy, quá lớn, loại lạ) hoặc lỗi 3 lần thì bỏ việc; lỗi mạng, Kaggle thì 15 phút sau thử lại
            const lan = this.toMau.ghiLoiGui(ten);
            if (lan >= 3 || /không thấy tệp|quá lớn|chưa tô được|tải http/i.test(m)) hong(tep, ten, m);
            else ghiNhatKy(`Tô màu: gửi ${f} lỗi lần ${lan} (15 phút sau thử lại): ${m}`);
          }
        } else if (loai === "dung") {
          try {
            ghiNhatKy(`Bảng dựng: bắt đầu ${f}`);
            const ra = await viecDung(v);
            ghiJson(path.join(g, "xong", `${ten}.ket-qua.json`), { viec: f, loai, xong: bayGio(), ...ra });
            chuyen(tep, "da-lam", ten);
            ghiNhatKy(`Bảng dựng: ${f} đã thành ${ra.oreel} (${ra.giay} giây, ${ra.canh_bao.length} cảnh báo)${ra.mp4 ? `, app tự xuất ra ${ra.mp4}` : ""}`);
          } catch (e) {
            hong(tep, ten, (e as Error).message);
          }
        } else if (loai === "ban-do") {
          try {
            ghiNhatKy(`Bản đồ: bắt đầu vẽ ${f}`);
            const ra = await viecBanDo(ten, v);
            ghiJson(path.join(g, "xong", `${ten}.ket-qua.json`), { viec: f, loai, xong: bayGio(), ...ra });
            chuyen(tep, "da-lam", ten);
            ghiNhatKy(`Bản đồ: xong ${f} -> ${String(ra.ra)} (${String(ra.giay)} giây, ${String(ra.giay_lam)} giây vẽ)`);
          } catch (e) {
            hong(tep, ten, (e as Error).message);
          }
        } else if (loai === "tai") {
          try {
            ghiNhatKy(`Tải tư liệu: bắt đầu ${f}`);
            const ra = await tai(v);
            ghiJson(path.join(g, "xong", `${ten}.ket-qua.json`), { viec: f, loai, xong: bayGio(), ...ra });
            chuyen(tep, "da-lam", ten);
            ghiNhatKy(`Tải tư liệu: xong ${f} (${String(ra.so_tep)} tệp, ${String(ra.so_loi)} lỗi)`);
          } catch (e) {
            hong(tep, ten, (e as Error).message);
          }
        } else {
          hong(tep, ten, `loại việc lạ "${loai}" (có: ${[...VIEC_CLAUDE, "giong", "to-mau", "dung", "ban-do", "tai"].join(", ")})`);
        }
        baoDoi();
      }
      // rảnh việc: Claude tự soát video cảnh AI mới trong kho
      if (tuSoat && coClaude && this.claude.conTien()) await this.claude.tuSoatKho(baoDoi).catch((e) => ghiNhatKy(`Claude tự soát lỗi: ${(e as Error).message}`));
    } finally {
      this.dangLam = false;
    }
  }
}
