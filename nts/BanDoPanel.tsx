// Thẻ "Bản đồ" trong mục Tạo (Generate): dựng đoạn phim bản đồ trận đánh từ mẫu, sửa chữ, xem trước, đưa vào phim.
// Mã riêng của Nguyen Toan Studio (NTS Dựng Phim), không thuộc OpenReel.
import React, { useCallback, useEffect, useRef, useState } from "react";
import { Button, Card } from "@openreel/ui";
import { useProjectStore } from "../stores/project-store";
import { useTimelineStore } from "../stores/timeline-store";
import { toast } from "../stores/notification-store";
import { MAC_DINH_BACH_DANG, taiBachDang, veBachDang, type TuyChonBachDang } from "./ban-do/bach-dang";
import { xuatPhimBanDo } from "./ban-do/xuat-phim";

const BASE = "/nts/ban-do/";
const W = 1920;
const H = 1080;

const oNhap =
  "h-8 w-full min-w-0 rounded-[7px] border border-border bg-bg-1 px-2 text-[12px] text-fg-2 outline-none focus:border-accent";
const nhan = "block text-[11px] font-medium text-text-secondary mb-1";

function sao(o: TuyChonBachDang): TuyChonBachDang {
  return { ten: o.ten, phu: o.phu, caps: o.caps.map((c) => [c[0], c[1], c[2], c[3]] as [number, number, string, string]) };
}

export const BanDoPanel: React.FC = () => {
  const [opt, setOpt] = useState<TuyChonBachDang>(() => sao(MAC_DINH_BACH_DANG));
  const [daTai, setDaTai] = useState(false);
  const [loi, setLoi] = useState("");
  const [t, setT] = useState(3);
  const [dangChay, setDangChay] = useState(false);
  const [tienDo, setTienDo] = useState<number | null>(null);
  const [tep, setTep] = useState<File | null>(null);
  const [dangDua, setDangDua] = useState(false);
  const xem = useRef<HTMLCanvasElement | null>(null);
  const nen = useRef<OffscreenCanvas | null>(null);
  const dung = useRef<AbortController | null>(null);
  const optRef = useRef(opt);
  optRef.current = opt;

  useEffect(() => {
    let huy = false;
    taiBachDang(BASE)
      .then(() => { if (!huy) setDaTai(true); })
      .catch((e: unknown) => { if (!huy) setLoi(`Không nạp được mẫu bản đồ: ${(e as Error).message}`); });
    return () => {
      huy = true;
      dung.current?.abort();
    };
  }, []);

  const veXem = useCallback((giay: number) => {
    const c = xem.current;
    if (!c || !daTai) return;
    if (!nen.current) nen.current = new OffscreenCanvas(W, H);
    const n = nen.current.getContext("2d");
    const k = c.getContext("2d");
    if (!n || !k) return;
    veBachDang(n, giay, optRef.current);
    k.drawImage(nen.current, 0, 0, c.width, c.height);
  }, [daTai]);

  useEffect(() => { veXem(t); }, [t, opt, veXem]);

  useEffect(() => {
    if (!dangChay) return;
    let id = 0;
    let truoc = performance.now();
    const buoc = (bay: number) => {
      const dt = (bay - truoc) / 1000;
      truoc = bay;
      setT((x) => (x + dt >= 30 ? 0 : x + dt));
      id = requestAnimationFrame(buoc);
    };
    id = requestAnimationFrame(buoc);
    return () => cancelAnimationFrame(id);
  }, [dangChay]);

  const sua = (i: number, j: 2 | 3, v: string) => {
    setTep(null);
    setOpt((o) => {
      const caps = o.caps.map((c) => [...c] as [number, number, string, string]);
      caps[i][j] = v;
      return { ...o, caps };
    });
  };

  const tao = async () => {
    setLoi("");
    setTep(null);
    setDangChay(false);
    setTienDo(0);
    const ac = new AbortController();
    dung.current = ac;
    try {
      const info = await taiBachDang(BASE);
      const chot = sao(optRef.current);
      const f = await xuatPhimBanDo(
        { ...info, ve: (c2d, giay) => veBachDang(c2d, giay, chot) },
        "ban-do-bach-dang-1288.mp4",
        (td) => setTienDo(td.khung / td.tong),
        ac.signal,
      );
      setTep(f);
    } catch (e) {
      if ((e as Error).name !== "AbortError") setLoi((e as Error).message);
    } finally {
      setTienDo(null);
      dung.current = null;
    }
  };

  const duaVao = async () => {
    if (!tep) return;
    setDangDua(true);
    setLoi("");
    try {
      const batDau = Math.max(0, useTimelineStore.getState().playheadPosition ?? 0);
      const { importMedia, addClipToNewTrack } = useProjectStore.getState();
      const r = await importMedia(tep);
      if (!r.success || !r.actionId) throw new Error(r.error?.message ?? "Không đưa được đoạn phim vào thư viện.");
      const them = await addClipToNewTrack(r.actionId, batDau);
      if (!them.success) throw new Error(them.error?.message ?? "Không đặt được đoạn phim lên dòng thời gian.");
      toast.success("Đã đưa bản đồ vào phim", "Đoạn 30 giây, khung ngang 1920×1080.");
    } catch (e) {
      setLoi((e as Error).message);
    } finally {
      setDangDua(false);
    }
  };

  const taiVe = () => {
    if (!tep) return;
    const url = URL.createObjectURL(tep);
    const a = document.createElement("a");
    a.href = url;
    a.download = tep.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  };

  return (
    <Card className="min-w-0 rounded-[7px] shadow-none bg-bg-1 text-fg p-2.5 border border-accent/40 space-y-2.5">
      <div>
        <span className="block text-[12px] font-bold text-fg">Bản đồ trận đánh</span>
        <span className="block text-[10px] text-fg-3">
          Bản đồ động có đoàn quân di chuyển, mũi tên tấn công, chú thích. Sửa chữ, xem trước, rồi tạo đoạn phim.
        </span>
      </div>

      <label className="block">
        <span className={nhan}>Mẫu</span>
        <select className={oNhap} value="bach-dang" disabled>
          <option value="bach-dang">Trận Bạch Đằng 1288 · 30 giây · khung ngang</option>
        </select>
      </label>

      <div className="rounded-[7px] overflow-hidden border border-border bg-black">
        <canvas ref={xem} width={384} height={216} className="block w-full h-auto" />
      </div>
      <div className="flex items-center gap-2">
        <Button type="button" variant="secondary" className="h-7 px-2.5 text-[11px]" disabled={!daTai} onClick={() => setDangChay((x) => !x)}>
          {dangChay ? "Dừng" : "Chạy thử"}
        </Button>
        <input
          type="range"
          min={0}
          max={30}
          step={0.1}
          value={t}
          aria-label="Thời điểm xem trước"
          onChange={(e) => { setDangChay(false); setT(Number(e.currentTarget.value)); }}
          className="flex-1"
        />
        <span className="text-[10px] text-fg-3 w-10 text-right">{t.toFixed(1)}s</span>
      </div>

      <label className="block">
        <span className={nhan}>Tên trận</span>
        <input className={oNhap} value={opt.ten} onChange={(e) => { const v = e.currentTarget.value; setTep(null); setOpt((o) => ({ ...o, ten: v })); }} />
      </label>
      <label className="block">
        <span className={nhan}>Dòng dưới tên trận</span>
        <input className={oNhap} value={opt.phu} onChange={(e) => { const v = e.currentTarget.value; setTep(null); setOpt((o) => ({ ...o, phu: v })); }} />
      </label>

      <div className="space-y-2">
        <span className={nhan}>Chú thích theo từng đoạn</span>
        {opt.caps.map((c, i) => (
          <div key={i} className="space-y-1 rounded-[7px] border border-border p-1.5">
            <button type="button" className="text-[10px] text-accent hover:underline" onClick={() => { setDangChay(false); setT(c[0] + 1); }}>
              Giây {c[0].toFixed(1)}–{c[1].toFixed(1)} (bấm để xem)
            </button>
            <input className={oNhap} value={c[2]} aria-label={`Chú thích ${i + 1}, dòng chính`} onChange={(e) => sua(i, 2, e.currentTarget.value)} />
            <input className={oNhap} value={c[3]} aria-label={`Chú thích ${i + 1}, dòng phụ`} onChange={(e) => sua(i, 3, e.currentTarget.value)} />
          </div>
        ))}
        <button type="button" className="text-[10px] text-fg-3 underline hover:text-fg" onClick={() => { setTep(null); setOpt(sao(MAC_DINH_BACH_DANG)); }}>
          Trả về chữ mặc định
        </button>
      </div>

      {tienDo !== null ? (
        <div className="space-y-1">
          <div className="h-2 w-full rounded bg-bg-3 overflow-hidden">
            <div className="h-full bg-accent" style={{ width: `${Math.round(tienDo * 100)}%` }} />
          </div>
          <div className="flex items-center justify-between text-[10px] text-fg-3">
            <span>Đang tạo đoạn phim… {Math.round(tienDo * 100)}%</span>
            <button type="button" className="underline hover:text-fg" onClick={() => dung.current?.abort()}>Dừng</button>
          </div>
        </div>
      ) : (
        <Button type="button" className="h-8 w-full text-[12px]" disabled={!daTai} onClick={() => void tao()}>
          {daTai ? "Tạo đoạn phim bản đồ" : "Đang nạp mẫu…"}
        </Button>
      )}

      {loi && <div className="rounded-[7px] border border-red-500/30 bg-status-error/10 p-2 text-[10px] text-red-400">{loi}</div>}

      {tep && (
        <div className="space-y-1.5 rounded-[7px] border border-border p-2">
          <span className="block text-[10px] text-fg-3">Xong: {(tep.size / 1048576).toFixed(1)} MB · 30 giây · 1920×1080</span>
          <Button type="button" className="h-8 w-full text-[12px]" disabled={dangDua} onClick={() => void duaVao()}>
            {dangDua ? "Đang đưa vào…" : "Đưa vào phim"}
          </Button>
          <Button type="button" variant="secondary" className="h-7 w-full text-[10px]" onClick={taiVe}>
            Tải tệp MP4
          </Button>
        </div>
      )}
    </Card>
  );
};
