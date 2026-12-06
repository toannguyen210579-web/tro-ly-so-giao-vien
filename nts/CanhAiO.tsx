// Ô cảnh AI trong thẻ Đề tài: soát thời đại + câu lệnh Flow → gắn video tải từ Flow → soát 4 khung → đưa vào phim.
// Mã riêng của Nguyen Toan Studio (NTS Dựng Phim), không thuộc OpenReel.
import React, { useRef } from "react";
import { Button, Textarea } from "@openreel/ui";
import { toast } from "../stores/notification-store";
import type { Canh } from "./phim-de-tai";
import { soatKhung, tachKhung, vietCauLenh, type CanhAi, type ThongTinPhim } from "./canh-ai";

const oNhap =
  "h-8 w-full min-w-0 rounded-[7px] border border-border bg-bg-1 px-2 text-[12px] text-fg-2 outline-none focus:border-accent";
const FLOW = "https://labs.google/fx/tools/flow";

interface Props {
  so: number;
  canh: Canh;
  khoa: string;
  phim: ThongTinPhim;
  /** Lời đọc cảnh trước và sau, để câu lệnh hợp mạch phim. */
  quanh: string;
  ban: boolean;
  chay: (ten: string, viec: (sig: AbortSignal) => Promise<void>) => Promise<void>;
  suaAi: (sua: Partial<CanhAi>) => void;
  /** Phong cách chung vừa được Gemini đặt (cảnh AI đầu tiên của phim). */
  datPhongCach: (pc: string) => void;
  /** Thay thẻ chờ trên dòng thời gian bằng video đã soát. */
  thayVaoPhim: () => Promise<void>;
}

export const CanhAiO: React.FC<Props> = ({ so, canh, khoa, phim, quanh, ban, chay, suaAi, datPhongCach, thayVaoPhim }) => {
  const chonTep = useRef<HTMLInputElement>(null);
  const ai = canh.ai ?? {};
  const p = ai.phieu;

  const viet = (saiThem?: string) =>
    chay(`Gemini đang soát lịch sử và viết câu lệnh cảnh ${so} (có thể mất 1–2 phút)…`, async (sig) => {
      const c = saiThem ? { ...canh, ai: { ...ai, saiLanTruoc: saiThem } } : canh;
      const kq = await vietCauLenh(khoa, phim, c, quanh, sig);
      suaAi({ phieu: kq.phieu, cauLenh: kq.cauLenh });
      if (!phim.phongCach.trim()) datPhongCach(kq.phongCach);
    });

  const chep = async () => {
    try {
      await navigator.clipboard.writeText(ai.cauLenh ?? "");
      toast.success("Đã chép câu lệnh", "Dán vào ô câu lệnh của Flow.");
    } catch {
      toast.error("Chưa chép được", "Bôi đen câu lệnh rồi bấm Ctrl+C.");
    }
  };

  const gan = async (tep: File) => {
    let anh = "";
    await chay(`Đang trích 4 khung cảnh ${so}…`, async () => {
      const k = await tachKhung(tep);
      anh = k.anh;
      suaAi({ tep, soat: { anh: k.anh, daXem: false } });
      if (k.dai < 2) toast.warning("Video rất ngắn", `${k.dai.toFixed(1)} giây. Kiểm tra lại tệp tải từ Flow.`);
    });
    if (!anh || !khoa) return;
    // chưa có phiếu soát thì soát lịch sử trước: không có phiếu, Gemini xem hình hay bỏ sót lỗi sai thời
    let c = canh;
    if (!ai.phieu) {
      await chay(`Cảnh ${so} chưa có phiếu soát: Gemini soát lịch sử trước (1–2 phút)…`, async (sig) => {
        const kq = await vietCauLenh(khoa, phim, canh, quanh, sig);
        suaAi({ phieu: kq.phieu, cauLenh: kq.cauLenh });
        if (!phim.phongCach.trim()) datPhongCach(kq.phongCach);
        c = { ...canh, ai: { ...ai, phieu: kq.phieu } };
      });
      if (!c.ai?.phieu) return;
    }
    await chay(`Gemini đang soát 4 khung cảnh ${so} (khoảng nửa phút)…`, async (sig) => {
      let s = await soatKhung(khoa, anh, c, sig);
      // lần đầu báo đạt thì soát thêm lần nữa: bỏ sót lỗi nguy hiểm hơn báo nhầm
      if (s.dat) s = await soatKhung(khoa, anh, c, sig);
      suaAi({ tep, soat: { anh, daXem: false, dat: s.dat, loi: s.loi } });
    });
  };

  const soatLai = () =>
    chay(`Gemini đang soát lại cảnh ${so}…`, async (sig) => {
      if (!ai.soat) return;
      let s = await soatKhung(khoa, ai.soat.anh, canh, sig);
      if (s.dat) s = await soatKhung(khoa, ai.soat.anh, canh, sig);
      suaAi({ soat: { ...ai.soat, dat: s.dat, loi: s.loi } });
    });

  return (
    <div className="space-y-1.5 rounded-[7px] border border-accent/30 bg-bg-2/40 p-1.5">
      <Button type="button" variant="secondary" className="h-8 w-full text-[11px]" disabled={ban || !khoa}
        onClick={() => void viet()}>
        {ai.cauLenh ? "Soát và viết lại câu lệnh" : "Soát lịch sử và viết câu lệnh Flow"}
      </Button>

      {p && (
        <div className="space-y-0.5 rounded-[7px] border border-border p-1.5 text-[10px] leading-4 text-fg-2">
          <b className="block text-fg">Phiếu soát trước khi tạo</b>
          <span className="block"><b>Kiến trúc, địa hình:</b> {p.kienTruc}</span>
          <span className="block"><b>Trang phục, vũ khí:</b> {p.trangPhuc}</span>
          <span className="block"><b>Phải có:</b> {p.vatChinh}</span>
          <span className="block"><b>Không được có:</b> {p.cam.join(", ")}</span>
          {p.chuaChac && <span className="block text-amber-300"><b>Cần anh kiểm với tư liệu:</b> {p.chuaChac}</span>}
        </div>
      )}

      {ai.cauLenh !== undefined && (
        <>
          <Textarea value={ai.cauLenh} rows={6} onChange={(e) => suaAi({ cauLenh: e.currentTarget.value })}
            className="w-full resize-y rounded-[7px] border border-border bg-bg-1 px-2 py-1 font-mono text-[10px] leading-4 text-fg-2 outline-none focus:border-accent" />
          <div className="flex gap-1.5">
            <Button type="button" variant="secondary" className="h-8 flex-1 text-[10px]" onClick={() => void chep()}>Chép câu lệnh</Button>
            <a href={FLOW} target="_blank" rel="noreferrer"
              className="flex h-8 flex-1 items-center justify-center rounded-[7px] border border-border text-[10px] text-fg-2 hover:border-accent">
              Mở Google Flow
            </a>
          </div>
          <span className="block text-[10px] text-fg-3">
            Trong Flow: Veo 3.1 Lite, 8 giây, khung {phim.khung === "doc" ? "dọc 9:16" : "ngang 16:9"}. Tạo xong tải về MP4 rồi bấm "Gắn video Flow".
          </span>
        </>
      )}

      <input ref={chonTep} type="file" accept="video/*" className="hidden"
        onChange={(e) => { const f = e.currentTarget.files?.[0]; e.currentTarget.value = ""; if (f) void gan(f); }} />
      <Button type="button" variant="secondary" className="h-8 w-full text-[11px]" disabled={ban} onClick={() => chonTep.current?.click()}>
        {ai.tep ? `Đổi video (${ai.tep.name})` : "Gắn video Flow"}
      </Button>

      {ai.soat && (
        <div className="space-y-1">
          <img src={ai.soat.anh} alt={`4 khung cảnh ${so}`} className="block w-full rounded" />
          {ai.soat.dat === true && <span className="block text-[10px] text-emerald-400">Gemini soát 4 khung: chưa thấy lỗi.</span>}
          {ai.soat.dat === false && (
            <div className="rounded-[7px] border border-red-500/30 bg-status-error/10 p-1.5 text-[10px] text-red-400">
              <b className="block">Gemini thấy lỗi:</b>
              {(ai.soat.loi ?? []).map((l, k) => <span key={k} className="block">• {l}</span>)}
            </div>
          )}
          {ai.soat.dat === undefined && khoa && (
            <button type="button" className="text-[10px] underline text-fg-3" disabled={ban} onClick={() => void soatLai()}>Nhờ Gemini soát 4 khung</button>
          )}
          <label className="flex items-start gap-1.5 text-[10px] text-fg-2">
            <input type="checkbox" checked={ai.soat.daXem} className="mt-0.5"
              onChange={(e) => suaAi({ soat: { ...ai.soat!, daXem: e.currentTarget.checked } })} />
            <span>Tôi đã xem tấm ghép: kiến trúc, trang phục, người và vật chính đúng thời; không có chữ, đồ hiện đại; người, ngựa không méo.</span>
          </label>
          <div className="flex gap-1.5">
            <input className={oNhap} value={ai.saiLanTruoc ?? ""} placeholder="sai ở đâu (để viết lại câu lệnh)"
              onChange={(e) => suaAi({ saiLanTruoc: e.currentTarget.value })} />
            <Button type="button" variant="secondary" className="h-8 px-2 text-[10px] shrink-0" disabled={ban || !khoa}
              onClick={() => {
                const sai = ai.saiLanTruoc?.trim() || (ai.soat?.loi ?? []).join("; ");
                if (sai) suaAi({ saiLanTruoc: sai });
                void viet(sai || undefined);
              }}>
              Viết lại
            </Button>
          </div>
          <Button type="button" className="h-8 w-full text-[11px]" disabled={ban || !ai.soat.daXem}
            onClick={() => void chay(`Đang đưa cảnh ${so} vào phim…`, () => thayVaoPhim())}>
            {ai.choMediaId ? "Thay thẻ chờ trên dòng thời gian" : "Dùng cảnh này khi dựng bản nháp"}
          </Button>
        </div>
      )}
    </div>
  );
};
