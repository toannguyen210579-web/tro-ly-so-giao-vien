// Thẻ "Trạm AI" trong mục Tạo AI: các trạm làm cảnh video AI nối thẳng vào app (Modal, Kaggle, ZeroGPU, ảnh sống;
// Flow, Firefly, fal, Vids qua tệp tải về). Xem trạng thái, nối trạm, thêm cảnh, xem tấm ghép, đưa video vào phim.
// Phần chạy thật ở phần lõi bản máy tính (nts-desktop/tram). Mã riêng của Nguyen Toan Studio, không thuộc OpenReel.
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button, Card, Textarea } from "@openreel/ui";
import { useProjectStore } from "../stores/project-store";
import { useTimelineStore } from "../stores/timeline-store";
import { toast } from "../stores/notification-store";
import { insertTimelineOverlay } from "../stores/project/insert-timeline-overlay";
import { NHAN_AI } from "./canh-ai";
import {
  MOI_TRAM, TEN_TRAM, TEN_TRANG_THAI, TRAM_MAY, cauNoi, goiTram, tenTep, videoDung,
  type AnhChup, type CanhAi, type TramId, type TrangThai, type TrangThaiTram, type TroLy,
} from "./tram-ai";

const oNhap =
  "h-8 w-full min-w-0 rounded-[7px] border border-border bg-bg-1 px-2 text-[12px] text-fg-2 outline-none focus:border-accent";
const nhan = "block text-[10px] text-fg-3 mb-1";
const nutNho = "text-[10px] text-accent hover:underline disabled:opacity-40 disabled:no-underline";

const MAU_TRANG_THAI: Record<TrangThai, string> = {
  cho: "text-amber-400",
  dang: "text-sky-400",
  "cho-tai": "text-amber-300",
  xong: "text-emerald-400",
  loi: "text-red-400",
  bo: "text-fg-3",
};

/** Đọc tệp trong kho cảnh qua phần lõi, trả URL tạm cho thẻ <img>, <video>. */
async function urlTep(tep: string, kieu: string): Promise<string> {
  const b = await goiTram<ArrayBuffer>("doc-tep", { tep });
  return URL.createObjectURL(new Blob([b], { type: kieu }));
}

const TamGhep: React.FC<{ tep?: string }> = ({ tep }) => {
  const [url, setUrl] = useState("");
  useEffect(() => {
    if (!tep) return;
    let u = "";
    let huy = false;
    urlTep(tep, "image/jpeg")
      .then((x) => {
        if (huy) URL.revokeObjectURL(x);
        else setUrl((u = x));
      })
      .catch(() => undefined);
    return () => {
      huy = true;
      if (u) URL.revokeObjectURL(u);
    };
  }, [tep]);
  if (!tep) return null;
  return url ? <img src={url} alt="Tấm ghép 4 khung" className="block w-full rounded-[5px] border border-border" /> : <div className="h-16 rounded-[5px] bg-bg-3" />;
};

/** Trợ lý Claude (khóa API của tổ chức Console nối với gói Max), trạm giọng, thư mục việc giao app. */
const OTroLy: React.FC<{ t: TroLy; lam: (f: () => Promise<unknown>) => void }> = ({ t, lam }) => {
  const [khoa, setKhoa] = useState("");
  const [bao, setBao] = useState("");
  const luu = () =>
    lam(async () => {
      const kq = await goiTram<{ ok: boolean; loi?: string }>("claude-khoa", { khoa });
      setKhoa("");
      setBao(kq.ok ? "Đã lưu khóa, app bắt đầu dùng." : kq.loi ?? "Khóa không dùng được");
    });
  return (
    <div className="rounded-[7px] border border-border p-1.5 space-y-1">
      <div className="flex items-center gap-1.5">
        <span className={`h-2 w-2 shrink-0 rounded-full ${t.claudeNoi ? "bg-emerald-400" : "bg-amber-400"}`} />
        <span className="text-[11px] font-semibold text-fg">Trợ lý Claude (tín dụng API của gói Max)</span>
        <span className="flex-1" />
        {t.claudeNoi && (
          <button type="button" className="text-[10px] text-fg-3 hover:underline" onClick={() => lam(() => goiTram("claude-ngat"))}>Xóa khóa</button>
        )}
      </div>
      <span className="block text-[10px] text-fg-3">{t.claudeMoTa}</span>
      {t.claudeLoi && <span className="block text-[10px] text-red-400">{t.claudeLoi}</span>}
      {!t.claudeNoi && (
        <>
          <span className="block text-[10px] text-fg-3">
            Nhận tín dụng: claude.ai → Cài đặt → Thanh toán → Tín dụng API, chọn tổ chức Console. Tạo khóa ở platform.claude.com → API Keys, dán vào đây.
          </span>
          <div className="flex gap-1.5">
            <input type="password" autoComplete="off" className={oNhap} value={khoa} placeholder="sk-ant-..."
              onChange={(e) => { const v = e.currentTarget.value; setKhoa(v); }} />
            <Button type="button" className="h-8 px-3 text-[11px]" disabled={khoa.trim().length < 20} onClick={luu}>Lưu</Button>
          </div>
        </>
      )}
      {bao && <span className="block text-[10px] text-fg-2">{bao}</span>}
      {t.claudeNoi && (
        <label className="flex items-center gap-1.5 text-[10px] text-fg-2">
          <input type="checkbox" checked={t.tuSoat} onChange={(e) => { const b = e.currentTarget.checked; lam(() => goiTram("claude-tu-soat", { bat: b })); }} />
          Tự soát lịch sử mỗi video cảnh AI mới
        </label>
      )}
      <span className="block text-[10px] text-fg-3">Giọng (VieNeu, Kokoro trên Kaggle CPU): {t.giongMoTa}</span>
      {t.giongLoi && <span className="block text-[10px] text-red-400">{t.giongLoi}</span>}
      {t.toMauMoTa && <span className="block text-[10px] text-fg-3">Tô màu ảnh, phim đen trắng (Kaggle CPU): {t.toMauMoTa}</span>}
      {t.toMauLoi && <span className="block text-[10px] text-red-400">{t.toMauLoi}</span>}
      <span className="block text-[10px] text-fg-3 break-all">
        Thư mục việc ({t.viecCho} việc chờ): {t.thuMucViec}{" "}
        <button type="button" className={nutNho} onClick={() => lam(() => goiTram("mo-viec"))}>Mở</button>
      </span>
    </div>
  );
};

const DongTram: React.FC<{ t: TrangThaiTram; anhSongModal: boolean; lam: (f: () => Promise<unknown>) => void }> = ({ t, anhSongModal, lam }) => {
  const may = t.id === "modal" || t.id === "kaggle" || t.id === "zerogpu";
  return (
    <div className="rounded-[7px] border border-border p-1.5 space-y-1">
      <div className="flex items-center gap-1.5">
        <span className={`h-2 w-2 shrink-0 rounded-full ${t.tamDung ? "bg-fg-3" : t.daNoi ? "bg-emerald-400" : "bg-amber-400"}`} />
        <span className="text-[11px] font-semibold text-fg">{t.ten}</span>
        {t.dangChay > 0 && <span className="text-[10px] text-sky-400">· đang làm {t.dangChay}</span>}
        <span className="flex-1" />
        {may && !t.daNoi && (
          <button type="button" className={nutNho} onClick={() => lam(() => goiTram("noi", { tram: t.id }))}>Nối</button>
        )}
        {may && t.daNoi && (
          <button type="button" className="text-[10px] text-fg-3 hover:underline" onClick={() => lam(() => goiTram("ngat", { tram: t.id }))}>Ngắt</button>
        )}
        {(may || t.id === "anh-song") && (
          <button type="button" className="text-[10px] text-fg-3 hover:underline" onClick={() => lam(() => goiTram("tam-dung", { tram: t.id, dung: !t.tamDung }))}>
            {t.tamDung ? "Chạy" : "Tạm dừng"}
          </button>
        )}
      </div>
      <span className="block text-[10px] text-fg-3">{t.tamDung ? "Đang tạm dừng. " : ""}{t.moTa}</span>
      {t.choBam && (
        <div className="text-[10px] text-amber-300">
          Đang chờ bấm Cho phép trên trang {t.ten}.{" "}
          <button type="button" className={nutNho} onClick={() => lam(() => goiTram("mo-link", { url: t.choBam }))}>Mở lại trang</button>
        </div>
      )}
      {t.id === "anh-song" && (
        <button type="button" className="text-[10px] text-fg-3 underline hover:text-fg" onClick={() => lam(() => goiTram("anh-song-kieu", { kieu: anhSongModal ? "may" : "modal" }))}>
          {anhSongModal ? "Chuyển sang chạy trên máy (không chiều sâu)" : "Chuyển sang có chiều sâu (cần Modal)"}
        </button>
      )}
      {t.loiGanNhat && <span className="block text-[10px] text-red-400">Lỗi gần nhất: {t.loiGanNhat}</span>}
    </div>
  );
};

export const TramAiPanel: React.FC = () => {
  const co = !!cauNoi();
  const [ac, setAc] = useState<AnhChup | null>(null);
  const [loi, setLoi] = useState("");
  const [locPhim, setLocPhim] = useState("");
  const [locTT, setLocTT] = useState<"" | TrangThai>("");
  const [moThem, setMoThem] = useState(false);
  const [moTram, setMoTram] = useState(true);
  const [xem, setXem] = useState<{ id: string; url: string } | null>(null);
  const [dangDua, setDangDua] = useState("");
  const [m, setM] = useState({ id: "", phim: "", prompt: "", anh: "", giay: "5", tram: "modal" as TramId });
  const xemRef = useRef(xem);
  xemRef.current = xem;

  const nap = useCallback(async () => {
    try {
      setAc(await goiTram<AnhChup>("anh-chup"));
      setLoi("");
    } catch (e) {
      setLoi((e as Error).message);
    }
  }, []);

  useEffect(() => {
    if (!co) return;
    void nap();
    const bo = cauNoi()!.khiDoi(() => void nap());
    const h = setInterval(() => void nap(), 30_000);
    return () => {
      bo();
      clearInterval(h);
      if (xemRef.current) URL.revokeObjectURL(xemRef.current.url);
    };
  }, [co, nap]);

  const lam = useCallback(
    (f: () => Promise<unknown>) => {
      void f()
        .then(() => nap())
        .catch((e) => {
          setLoi((e as Error).message);
          toast.error("Trạm AI", (e as Error).message);
        });
    },
    [nap],
  );

  const dsPhim = useMemo(() => [...new Set((ac?.canh ?? []).map((c) => c.phim))].sort(), [ac]);
  const ds = useMemo(
    () => (ac?.canh ?? []).filter((c) => (!locPhim || c.phim === locPhim) && (!locTT || c.trangThai === locTT)),
    [ac, locPhim, locTT],
  );
  const dem = useMemo(() => {
    const d: Partial<Record<TrangThai, number>> = {};
    for (const c of ac?.canh ?? []) d[c.trangThai] = (d[c.trangThai] ?? 0) + 1;
    return d;
  }, [ac]);

  const xemVideo = async (c: CanhAi) => {
    const k = videoDung(c);
    if (!k) return;
    if (xem) URL.revokeObjectURL(xem.url);
    setXem(null);
    try {
      setXem({ id: c.id, url: await urlTep(k.tep, "video/mp4") });
    } catch (e) {
      setLoi((e as Error).message);
    }
  };

  /** Đưa video của cảnh vào phim ở đầu đọc, kèm nhãn "Cảnh minh họa tạo bằng AI" suốt cảnh. */
  const duaVao = async (c: CanhAi) => {
    const k = videoDung(c);
    if (!k) return;
    setDangDua(c.id);
    try {
      const b = await goiTram<ArrayBuffer>("doc-tep", { tep: k.tep });
      const tep = new File([b], tenTep(k.tep), { type: "video/mp4" });
      const bd = Math.max(0, useTimelineStore.getState().playheadPosition ?? 0);
      const st = useProjectStore.getState();
      const r = await st.importMedia(tep);
      if (!r.success || !r.actionId) throw new Error(r.error?.message ?? "Không đưa được video vào thư viện.");
      const them = await useProjectStore.getState().addClipToNewTrack(r.actionId, bd);
      if (!them.success) throw new Error(them.error?.message ?? "Không đặt được video lên dòng thời gian.");
      const doc = (useProjectStore.getState().project.settings?.height ?? 1080) > (useProjectStore.getState().project.settings?.width ?? 1920);
      const tc = await insertTimelineOverlay(bd, k.giay, (tid) =>
        useProjectStore.getState().createTextClip(tid, bd, NHAN_AI, k.giay, {
          fontSize: doc ? 34 : 30, fontWeight: 600, color: "#ffffff", strokeWidth: 0, textAlign: "left",
          backgroundBox: { color: "rgba(0,0,0,0.55)", paddingX: 14, paddingY: 8, radius: 6 },
        }),
      );
      if (tc) useProjectStore.getState().updateTextTransform(tc.id, { position: { x: 0.03, y: doc ? 0.23 : 0.05 }, anchor: { x: 0, y: 0 } });
      toast.success("Đã đưa cảnh AI vào phim", `${c.id}: ${k.giay.toFixed(1)} giây, có nhãn AI.`);
    } catch (e) {
      setLoi((e as Error).message);
    } finally {
      setDangDua("");
    }
  };

  const themCanh = () =>
    lam(async () => {
      if (!m.id.trim()) throw new Error("Chưa có mã cảnh.");
      await goiTram("them", { ...m, giay: Number(m.giay) || 5 });
      toast.success("Đã thêm cảnh", `${m.id} vào hàng ${TEN_TRAM[m.tram]}.`);
      setM((o) => ({ ...o, id: "", prompt: "", anh: "" }));
      setMoThem(false);
    });

  if (!co) {
    return (
      <Card className="min-w-0 rounded-[7px] shadow-none bg-bg-1 text-fg p-2.5 border border-accent/40 space-y-2">
        <span className="block text-[12px] font-bold text-fg">Trạm cảnh AI</span>
        <span className="block text-[10px] text-fg-3">Thẻ này chạy trong bản máy tính NTS Dựng Phim (cài trên máy bàn), trang web không có.</span>
      </Card>
    );
  }

  const anhSongModal = !!ac?.tram.find((t) => t.id === "anh-song")?.moTa.startsWith("Có chiều sâu");
  const soChoTai = dem["cho-tai"] ?? 0;

  return (
    <Card className="min-w-0 rounded-[7px] shadow-none bg-bg-1 text-fg p-2.5 border border-accent/40 space-y-2.5">
      <div>
        <span className="block text-[12px] font-bold text-fg">Trạm cảnh AI</span>
        <span className="block text-[10px] text-fg-3">
          App tự gửi cảnh cho Modal, Kaggle, ZeroGPU, ảnh sống và tự nhận video Flow, Firefly, fal, Vids tải về (tên tệp có mã cảnh).
          Mỗi video có tấm ghép 4 khung để soát.
        </span>
        {ac && (
          <span className="block text-[10px] text-fg-3 mt-1 break-all">
            Kho: {ac.kho}{" "}
            <button type="button" className={nutNho} onClick={() => lam(() => goiTram("mo-kho"))}>Mở</button>
          </span>
        )}
      </div>

      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <button type="button" className="text-[11px] font-semibold text-fg hover:underline" onClick={() => setMoTram((x) => !x)}>
            {moTram ? "▾" : "▸"} Các trạm
          </button>
          <button type="button" className={nutNho} onClick={() => lam(() => goiTram("chay-ngay"))}>Chạy lượt ngay</button>
        </div>
        {moTram && (ac?.tram ?? []).filter((t) => (TRAM_MAY as readonly string[]).includes(t.id)).map((t) => (
          <DongTram key={t.id} t={t} anhSongModal={anhSongModal} lam={lam} />
        ))}
        {moTram && ac?.troLy && <OTroLy t={ac.troLy} lam={lam} />}
        {moTram && ac && (
          <div className="rounded-[7px] border border-border p-1.5 space-y-1">
            <div className="flex items-center gap-1.5">
              <span className="h-2 w-2 shrink-0 rounded-full bg-emerald-400" />
              <span className="text-[11px] font-semibold text-fg">Trạm trình duyệt: Flow, Firefly, fal, Vids</span>
            </div>
            <span className="block text-[10px] text-fg-3">
              Tải video về với tên tệp có mã cảnh (vd. Flow_cp-ai5.mp4), app tự nhận vào kho.
              {soChoTai > 0 ? ` Đang chờ ${soChoTai} cảnh.` : ""}
            </span>
            <span className="block text-[10px] text-fg-3 break-all">Theo dõi: {ac.taiVe.join(" · ")}</span>
          </div>
        )}
      </div>

      <div className="space-y-1.5">
        <button type="button" className="text-[11px] font-semibold text-fg hover:underline" onClick={() => setMoThem((x) => !x)}>
          {moThem ? "▾" : "▸"} Thêm cảnh
        </button>
        {moThem && (
          <div className="space-y-1.5 rounded-[7px] border border-border p-1.5">
            <div className="flex gap-1.5">
              <label className="flex-1">
                <span className={nhan}>Mã cảnh (có trong tên tệp tải về)</span>
                <input className={oNhap} value={m.id} placeholder="vd. cp-ai5" onChange={(e) => { const v = e.currentTarget.value; setM((o) => ({ ...o, id: v })); }} />
              </label>
              <label className="w-24">
                <span className={nhan}>Phim</span>
                <input className={oNhap} value={m.phim} placeholder="ca-phe" onChange={(e) => { const v = e.currentTarget.value; setM((o) => ({ ...o, phim: v })); }} />
              </label>
            </div>
            <label className="block">
              <span className={nhan}>Câu lệnh tiếng Anh đã soát lịch sử</span>
              <Textarea className="min-h-[70px] text-[11px]" value={m.prompt} onChange={(e) => { const v = e.currentTarget.value; setM((o) => ({ ...o, prompt: v })); }} />
            </label>
            <div className="flex items-end gap-1.5">
              <label className="flex-1 min-w-0">
                <span className={nhan}>Ảnh khung đầu đã soát</span>
                <span className="block truncate text-[10px] text-fg-2">{m.anh ? tenTep(m.anh) : "(chưa chọn)"}</span>
              </label>
              <Button type="button" variant="secondary" className="h-7 px-2 text-[10px]"
                onClick={() => lam(async () => { const p = await goiTram<string>("chon-tep", { loai: "anh" }); if (p) setM((o) => ({ ...o, anh: p })); })}>
                Chọn ảnh
              </Button>
            </div>
            <div className="flex gap-1.5">
              <label className="flex-1">
                <span className={nhan}>Trạm</span>
                <select className={oNhap} value={m.tram} onChange={(e) => { const v = e.currentTarget.value as TramId; setM((o) => ({ ...o, tram: v })); }}>
                  {MOI_TRAM.map((t) => <option key={t} value={t}>{TEN_TRAM[t]}</option>)}
                </select>
              </label>
              <label className="w-16">
                <span className={nhan}>Giây</span>
                <input className={oNhap} value={m.giay} inputMode="decimal" onChange={(e) => { const v = e.currentTarget.value; setM((o) => ({ ...o, giay: v })); }} />
              </label>
            </div>
            <Button type="button" className="h-8 w-full text-[12px]" onClick={themCanh}>Thêm vào hàng</Button>
            <span className="block text-[10px] text-fg-3">
              Modal, ZeroGPU, ảnh sống cần ảnh khung đầu; Kaggle làm từ câu lệnh. Trạm trình duyệt (Flow, Firefly, fal, Vids): tải video về với tên có mã cảnh, app tự nhận.
            </span>
          </div>
        )}
      </div>

      <div className="space-y-1.5">
        <div className="flex items-center gap-1.5">
          <span className="text-[11px] font-semibold text-fg">Cảnh ({ac?.canh.length ?? 0})</span>
          <span className="text-[10px] text-fg-3 truncate">
            {(Object.keys(dem) as TrangThai[]).map((k) => `${TEN_TRANG_THAI[k]} ${dem[k]}`).join(" · ")}
          </span>
        </div>
        <div className="flex gap-1.5">
          <select className={oNhap} value={locPhim} aria-label="Lọc theo phim" onChange={(e) => setLocPhim(e.currentTarget.value)}>
            <option value="">Mọi phim</option>
            {dsPhim.map((p) => <option key={p} value={p}>{p}</option>)}
          </select>
          <select className={oNhap} value={locTT} aria-label="Lọc theo trạng thái" onChange={(e) => setLocTT(e.currentTarget.value as "" | TrangThai)}>
            <option value="">Mọi trạng thái</option>
            {(Object.keys(TEN_TRANG_THAI) as TrangThai[]).map((k) => <option key={k} value={k}>{TEN_TRANG_THAI[k]}</option>)}
          </select>
        </div>
        {ds.length === 0 && <span className="block text-[10px] text-fg-3">Chưa có cảnh. Xưởng thả phiếu việc (.json) vào thư mục phieu của kho, hoặc bấm Thêm cảnh.</span>}
        {ds.map((c) => {
          const k = videoDung(c);
          return (
            <div key={c.id} className="space-y-1 rounded-[7px] border border-border p-1.5">
              <div className="flex items-center gap-1.5">
                <span className="text-[11px] font-semibold text-fg truncate">{c.id}</span>
                <span className={`text-[10px] ${MAU_TRANG_THAI[c.trangThai]}`}>{TEN_TRANG_THAI[c.trangThai]}</span>
                <span className="flex-1" />
                <span className="text-[10px] text-fg-3">{TEN_TRAM[c.tram]}</span>
              </div>
              {(c.moTa || c.prompt) && <span className="block text-[10px] text-fg-3 line-clamp-2">{c.moTa || c.prompt}</span>}
              {c.nhatKy.length > 0 && <span className="block text-[10px] text-fg-2">{c.nhatKy[c.nhatKy.length - 1]}</span>}
              {c.loi && c.trangThai !== "xong" && <span className="block text-[10px] text-red-400">{c.loi}</span>}
              {k && (
                <>
                  <TamGhep tep={k.tamGhep} />
                  <span className="block text-[10px] text-fg-3">
                    {tenTep(k.tep)} · {k.giay.toFixed(1)} giây · {k.rong}×{k.cao}
                  </span>
                  {k.soat && (
                    <span className={`block text-[10px] ${k.soat.dat ? "text-emerald-400" : "text-red-400"}`}>
                      Claude soát: {k.soat.dat ? "ĐẠT" : "SAI"}
                      {k.soat.dungDuocDenGiay != null ? ` · dùng được đến giây ${k.soat.dungDuocDenGiay}` : ""} · {k.soat.tomTat}
                    </span>
                  )}
                </>
              )}
              {xem?.id === c.id && <video src={xem.url} controls autoPlay muted className="block w-full rounded-[5px] bg-black" />}
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                {k && <button type="button" className={nutNho} onClick={() => void xemVideo(c)}>Xem</button>}
                {k && (
                  <button type="button" className={nutNho} disabled={!!dangDua} onClick={() => void duaVao(c)}>
                    {dangDua === c.id ? "Đang đưa vào…" : "Đưa vào phim"}
                  </button>
                )}
                {c.ketQua.length > 1 &&
                  c.ketQua.map((x, i) => (
                    <button key={x.tep} type="button" className={`text-[10px] ${x.tep === k?.tep ? "text-fg font-semibold" : "text-fg-3 hover:underline"}`}
                      onClick={() => lam(() => goiTram("lenh", { lam: "chon", id: c.id, tep: x.tep }))}>
                      Bản {i + 1} ({x.tram})
                    </button>
                  ))}
                {c.trangThai !== "dang" && (
                  <button type="button" className={nutNho} onClick={() => lam(() => goiTram("lenh", { lam: "lam-lai", id: c.id }))}>Làm lại</button>
                )}
                {c.trangThai !== "dang" && (
                  <select className="h-6 rounded-[5px] border border-border bg-bg-1 px-1 text-[10px] text-fg-2" value="" aria-label="Đổi trạm"
                    onChange={(e) => { const t = e.currentTarget.value; if (t) lam(() => goiTram("lenh", { lam: "lam-lai", id: c.id, tram: t })); }}>
                    <option value="">Đổi trạm…</option>
                    {MOI_TRAM.filter((t) => t !== c.tram).map((t) => <option key={t} value={t}>{TEN_TRAM[t]}</option>)}
                  </select>
                )}
                {c.trangThai !== "bo" && c.trangThai !== "dang" && (
                  <button type="button" className="text-[10px] text-fg-3 hover:underline" onClick={() => lam(() => goiTram("lenh", { lam: "bo", id: c.id }))}>Bỏ</button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {loi && <div className="rounded-[7px] border border-red-500/30 bg-status-error/10 p-2 text-[10px] text-red-400">{loi}</div>}
    </Card>
  );
};
