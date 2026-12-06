// Thẻ "Đề tài" trong mục Tạo AI: gõ đề tài → Gemini soạn lời chia cảnh (người dùng sửa) → tìm video kho từng cảnh
// → dựng: giọng đọc, phụ đề, video theo đúng thời lượng từng cảnh, cảnh bản đồ/AI để thẻ chờ thay.
// Mã riêng của Nguyen Toan Studio (NTS Dựng Phim), không thuộc OpenReel.
import React, { useRef, useState } from "react";
import { Button, Card, Textarea } from "@openreel/ui";
import { useProjectStore } from "../stores/project-store";
import { useTimelineStore } from "../stores/timeline-store";
import { toast } from "../stores/notification-store";
import { taoGiongViet, taoSrt } from "./giong-viet";
import { ghiNguon, soanKichBan, thoiGianCanh, timVideo, type Canh, type LoaiCanh, type VideoKho } from "./phim-de-tai";
import { xuatPhimBanDo } from "./ban-do/xuat-phim";
import { napPhong } from "./ban-do/kich-ban";

const doc = (k: string) => {
  try {
    return localStorage.getItem(k) ?? "";
  } catch {
    return "";
  }
};
const ghi = (k: string, v: string) => {
  try {
    localStorage.setItem(k, v);
  } catch {
    // trình duyệt chặn lưu: chỉ dùng trong phiên
  }
};

const oNhap =
  "h-8 w-full min-w-0 rounded-[7px] border border-border bg-bg-1 px-2 text-[12px] text-fg-2 outline-none focus:border-accent";
const nhan = "block text-[11px] font-medium text-text-secondary mb-1";
const TEN_LOAI: Record<LoaiCanh, string> = { kho: "Video kho", "ban-do": "Bản đồ", ai: "Cảnh AI" };

interface CaiDatGiong {
  giong: string;
  vung: string;
  kieu: string;
}

function caiDatGiong(): CaiDatGiong {
  try {
    const j = JSON.parse(doc("nts-giong-cai-dat") || "{}") as Partial<CaiDatGiong>;
    return { giong: j.giong ?? "Kore", vung: j.vung ?? "bac", kieu: j.kieu ?? "ban-tin" };
  } catch {
    return { giong: "Kore", vung: "bac", kieu: "ban-tin" };
  }
}

/** Thẻ chờ cho cảnh bản đồ, cảnh AI: nền tối, ghi loại cảnh và mô tả, để thay sau. */
function veTheCho(c2d: OffscreenCanvasRenderingContext2D, W: number, H: number, canh: Canh, so: number) {
  const g = c2d.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, "#1d2433");
  g.addColorStop(1, "#2d2318");
  c2d.fillStyle = g;
  c2d.fillRect(0, 0, W, H);
  c2d.strokeStyle = "rgba(232,190,96,0.8)";
  c2d.lineWidth = 6;
  c2d.setLineDash([24, 16]);
  c2d.strokeRect(40, 40, W - 80, H - 80);
  c2d.setLineDash([]);
  c2d.textAlign = "center";
  c2d.textBaseline = "middle";
  c2d.fillStyle = "#e8be60";
  c2d.font = `700 ${Math.round(W / 26)}px Mont, sans-serif`;
  c2d.fillText(`CẢNH ${so}: ${TEN_LOAI[canh.loai].toUpperCase()} (CHỜ THAY)`, W / 2, H * 0.36);
  c2d.fillStyle = "#f4ecd8";
  c2d.font = `500 ${Math.round(W / 40)}px Mont, sans-serif`;
  const tu = (canh.moTa || canh.loi).split(/\s+/);
  const dong: string[] = [];
  let hang = "";
  for (const w of tu) {
    const thu = hang ? `${hang} ${w}` : w;
    if (c2d.measureText(thu).width > W * 0.78 && hang) {
      dong.push(hang);
      hang = w;
    } else hang = thu;
  }
  if (hang) dong.push(hang);
  dong.slice(0, 5).forEach((d, i) => c2d.fillText(d, W / 2, H * 0.5 + i * (W / 30)));
}

export const PhimDeTaiPanel: React.FC = () => {
  const [deTai, setDeTai] = useState("");
  const [phut, setPhut] = useState(3);
  const [khung, setKhung] = useState<"ngang" | "doc">("ngang");
  const [tieuDe, setTieuDe] = useState("");
  const [canh, setCanh] = useState<Canh[]>([]);
  const [ketQua, setKetQua] = useState<Array<VideoKho[] | null>>([]);
  const [chon, setChon] = useState<Array<VideoKho | null>>([]);
  const [khoaPexels, setKhoaPexels] = useState(() => doc("nts-pexels-khoa"));
  const [khoaPixabay, setKhoaPixabay] = useState(() => doc("nts-pixabay-khoa"));
  const [ban, setBan] = useState("");
  const [loi, setLoi] = useState("");
  const [nguon, setNguon] = useState("");
  const dung = useRef<AbortController | null>(null);

  const khoaGemini = doc("nts-gemini-khoa");

  const chay = async (ten: string, viec: (sig: AbortSignal) => Promise<void>) => {
    setLoi("");
    setBan(ten);
    const ac = new AbortController();
    dung.current = ac;
    try {
      await viec(ac.signal);
    } catch (e) {
      if ((e as Error).name !== "AbortError") setLoi((e as Error).message);
    } finally {
      setBan("");
      dung.current = null;
    }
  };

  const soan = () =>
    chay("Gemini đang soạn kịch bản…", async (sig) => {
      const kb = await soanKichBan(khoaGemini, deTai, phut, khung, sig);
      setTieuDe(kb.tieuDe);
      setCanh(kb.canh);
      setKetQua(kb.canh.map(() => null));
      setChon(kb.canh.map(() => null));
      setNguon("");
    });

  const timMot = async (i: number, sig?: AbortSignal) => {
    const ds = await timVideo(canh[i].tuKhoa || canh[i].moTa, { pexels: khoaPexels, pixabay: khoaPixabay }, khung === "doc", sig);
    setKetQua((o) => o.map((x, k) => (k === i ? ds : x)));
    setChon((o) => o.map((x, k) => (k === i ? ds[0] ?? null : x)));
  };

  const timTatCa = () =>
    chay("Đang tìm video cho các cảnh…", async (sig) => {
      for (let i = 0; i < canh.length; i++) {
        if (canh[i].loai !== "kho") continue;
        setBan(`Đang tìm video cảnh ${i + 1}/${canh.length}…`);
        await timMot(i, sig);
      }
    });

  const suaCanh = (i: number, sua: Partial<Canh>) => setCanh((o) => o.map((c, k) => (k === i ? { ...c, ...sua } : c)));
  const boCanh = (i: number) => {
    setCanh((o) => o.filter((_, k) => k !== i));
    setKetQua((o) => o.filter((_, k) => k !== i));
    setChon((o) => o.filter((_, k) => k !== i));
  };

  const dungPhim = () =>
    chay("Đang dựng phim…", async (sig) => {
      if (!khoaGemini.trim()) throw new Error("Chưa có khóa Gemini. Dán khóa ở ô Giọng đọc tiếng Việt (Âm thanh > Lời thuyết minh).");
      const W = khung === "doc" ? 1080 : 1920;
      const H = khung === "doc" ? 1920 : 1080;
      const cd = caiDatGiong();
      setBan("Đang tạo giọng đọc…");
      const giong = await taoGiongViet({ khoa: khoaGemini, vanBan: canh.map((c) => c.loi).join("\n"), ...cd, signal: sig, baoTinh: setBan });
      const tg = thoiGianCanh(canh, giong.cauCau, giong.thoiLuong);
      await napPhong("/nts/ban-do/");
      const tep: File[] = [];
      for (let i = 0; i < canh.length; i++) {
        const dai = Math.max(0.5, tg[i].kt - tg[i].bd);
        const v = canh[i].loai === "kho" ? chon[i] : null;
        if (v) {
          setBan(`Đang tải video cảnh ${i + 1}/${canh.length}…`);
          const r = await fetch(v.url, { signal: sig });
          if (!r.ok) throw new Error(`Không tải được video cảnh ${i + 1} (${v.nguon}, lỗi ${r.status}). Chọn video khác.`);
          const b = await r.blob();
          tep.push(new File([b], `canh-${String(i + 1).padStart(2, "0")}.${v.url.includes(".webm") ? "webm" : "mp4"}`, { type: b.type || "video/mp4" }));
        } else {
          setBan(`Đang tạo thẻ chờ cảnh ${i + 1}/${canh.length}…`);
          tep.push(await xuatPhimBanDo({ W, H, FPS: 30, DUR: dai, ve: (c2d) => veTheCho(c2d, W, H, canh[i], i + 1) }, `canh-${String(i + 1).padStart(2, "0")}-cho-thay.mp4`, undefined, sig));
        }
      }
      setBan("Đang đưa vào dòng thời gian…");
      const st = useProjectStore.getState();
      const batDau = Math.max(0, useTimelineStore.getState().playheadPosition ?? 0);
      const ids: string[] = [];
      for (const f of tep) {
        const r = await st.importMedia(f);
        if (!r.success || !r.actionId) throw new Error(r.error?.message ?? `Không nhập được ${f.name}.`);
        ids.push(r.actionId);
      }
      let trackId = "";
      let thieu = 0;
      for (let i = 0; i < ids.length; i++) {
        const bd = batDau + tg[i].bd;
        const dai = tg[i].kt - tg[i].bd;
        const r = i === 0 ? await useProjectStore.getState().addClipToNewTrack(ids[i], bd) : await useProjectStore.getState().addClip(trackId, ids[i], bd);
        if (!r.success) throw new Error(r.error?.message ?? `Không đặt được cảnh ${i + 1}.`);
        const p = useProjectStore.getState().project;
        const clip = p.timeline.tracks.flatMap((t) => t.clips).find((c) => c.mediaId === ids[i] && Math.abs(c.startTime - bd) < 0.01);
        if (!clip) continue;
        trackId = clip.trackId;
        const nguonDai = p.mediaLibrary.items.find((m) => m.id === ids[i])?.metadata.duration ?? dai;
        if (nguonDai > dai + 0.05) await useProjectStore.getState().trimClip(clip.id, clip.inPoint, clip.inPoint + dai);
        else if (nguonDai < dai - 0.2) thieu++;
      }
      const g = await useProjectStore.getState().importMedia(new File([giong.wav], "giong-doc.wav", { type: "audio/wav" }));
      if (!g.success || !g.actionId) throw new Error("Không nhập được giọng đọc.");
      await useProjectStore.getState().addClipToNewTrack(g.actionId, batDau);
      const pd = await useProjectStore.getState().importSRT(taoSrt(giong.cau, batDau), { maxWordsPerLine: khung === "doc" ? 5 : 7 });
      if (!pd.success) throw new Error(`Đã đặt hình và giọng, nhưng chưa thêm được phụ đề: ${pd.errors.join("; ")}`);
      setNguon(ghiNguon(canh.map((c, i) => (c.loai === "kho" ? chon[i] : null))));
      toast.success("Đã dựng xong bản nháp", `${canh.length} cảnh, ${giong.thoiLuong.toFixed(0)} giây${thieu ? `; ${thieu} video ngắn hơn cảnh, nên chọn video dài hơn` : ""}.`);
    });

  const soCho = canh.filter((c, i) => c.loai !== "kho" || !chon[i]).length;

  return (
    <Card className="min-w-0 rounded-[7px] shadow-none bg-bg-1 text-fg p-2.5 border border-accent/40 space-y-2.5">
      <div>
        <span className="block text-[12px] font-bold text-fg">Phim từ đề tài</span>
        <span className="block text-[10px] text-fg-3">
          Gõ đề tài, AI soạn lời đọc chia cảnh, anh sửa, app tìm video kho cho từng cảnh rồi dựng bản nháp có giọng, phụ đề.
        </span>
      </div>

      {!khoaGemini && (
        <div className="rounded-[7px] border border-amber-500/30 bg-status-warning/10 p-2 text-[10px] text-amber-300">
          Cần khóa Gemini: dán ở ô Giọng đọc tiếng Việt (Âm thanh &gt; Lời thuyết minh &gt; Text to phát biểu) rồi mở lại thẻ này.
        </div>
      )}

      <label className="block">
        <span className={nhan}>Đề tài</span>
        <Textarea
          value={deTai}
          rows={3}
          placeholder="Ví dụ: Vì sao 168 người Tây Ban Nha bắt được hoàng đế Inca năm 1532"
          onChange={(e) => setDeTai(e.currentTarget.value)}
          className="w-full min-h-[4.5rem] resize-y rounded-[7px] border border-border bg-bg-1 px-2.5 py-1.5 text-[13px] leading-5 text-fg-2 outline-none focus:border-accent"
        />
      </label>
      <div className="grid grid-cols-2 gap-2">
        <label className="block">
          <span className={nhan}>Độ dài</span>
          <select className={oNhap} value={phut} onChange={(e) => setPhut(Number(e.currentTarget.value))}>
            {[1, 3, 5, 10, 15].map((p) => (
              <option key={p} value={p}>{p} phút</option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className={nhan}>Khung</span>
          <select className={oNhap} value={khung} onChange={(e) => setKhung(e.currentTarget.value as "ngang" | "doc")}>
            <option value="ngang">Ngang 16:9</option>
            <option value="doc">Dọc 9:16</option>
          </select>
        </label>
      </div>
      <Button type="button" className="h-8 w-full text-[12px]" disabled={!!ban || !deTai.trim() || !khoaGemini} onClick={() => void soan()}>
        {canh.length ? "Soạn lại kịch bản" : "Soạn kịch bản"}
      </Button>

      <details className="rounded-[7px] border border-border p-2 text-[10px] text-fg-3">
        <summary className="cursor-pointer">Khóa kho video (Pexels, Pixabay: miễn phí; không có vẫn tìm được ở Wikimedia Commons)</summary>
        <div className="mt-2 space-y-1.5">
          <input type="password" autoComplete="off" className={oNhap} placeholder="Khóa Pexels (pexels.com/api)" value={khoaPexels}
            onChange={(e) => { const v = e.currentTarget.value.trim(); setKhoaPexels(v); ghi("nts-pexels-khoa", v); }} />
          <input type="password" autoComplete="off" className={oNhap} placeholder="Khóa Pixabay (pixabay.com/api/docs)" value={khoaPixabay}
            onChange={(e) => { const v = e.currentTarget.value.trim(); setKhoaPixabay(v); ghi("nts-pixabay-khoa", v); }} />
          <span className="block">Khóa chỉ lưu trên máy này và chỉ gửi tới kho tương ứng.</span>
        </div>
      </details>

      {canh.length > 0 && (
        <div className="space-y-2">
          <div className="rounded-[7px] border border-amber-500/30 bg-status-warning/10 p-2 text-[10px] text-amber-300">
            Kịch bản do AI soạn: soát lại tên, năm, số liệu với nguồn trước khi dựng.
          </div>
          <label className="block">
            <span className={nhan}>Tên phim</span>
            <input className={oNhap} value={tieuDe} onChange={(e) => setTieuDe(e.currentTarget.value)} />
          </label>
          {canh.map((c, i) => (
            <div key={i} className="space-y-1 rounded-[7px] border border-border p-1.5">
              <div className="flex items-center gap-1.5">
                <span className="text-[11px] font-bold text-fg w-14 shrink-0">Cảnh {i + 1}</span>
                <select className={oNhap} value={c.loai} onChange={(e) => suaCanh(i, { loai: e.currentTarget.value as LoaiCanh })}>
                  <option value="kho">Video kho</option>
                  <option value="ban-do">Bản đồ (chờ thay)</option>
                  <option value="ai">Cảnh AI (chờ thay)</option>
                </select>
                <button type="button" className="text-[10px] text-fg-3 underline shrink-0" onClick={() => boCanh(i)}>Bỏ</button>
              </div>
              <Textarea value={c.loi} rows={2} onChange={(e) => suaCanh(i, { loi: e.currentTarget.value })}
                className="w-full resize-y rounded-[7px] border border-border bg-bg-1 px-2 py-1 text-[12px] leading-5 text-fg-2 outline-none focus:border-accent" />
              {c.loai === "kho" ? (
                <>
                  <div className="flex gap-1.5">
                    <input className={oNhap} value={c.tuKhoa} placeholder="từ khóa tiếng Anh" onChange={(e) => suaCanh(i, { tuKhoa: e.currentTarget.value })} />
                    <Button type="button" variant="secondary" className="h-8 px-2 text-[10px] shrink-0" disabled={!!ban}
                      onClick={() => void chay(`Đang tìm video cảnh ${i + 1}…`, (sig) => timMot(i, sig))}>Tìm</Button>
                  </div>
                  {ketQua[i] && (ketQua[i]!.length ? (
                    <div className="grid grid-cols-3 gap-1">
                      {ketQua[i]!.slice(0, 6).map((v) => (
                        <button key={v.url} type="button" onClick={() => setChon((o) => o.map((x, k) => (k === i ? v : x)))}
                          className={`relative rounded overflow-hidden border-2 ${chon[i]?.url === v.url ? "border-accent" : "border-transparent"}`}
                          title={`${v.nguon} · ${v.tacGia} · ${Math.round(v.dai)} giây`}>
                          {v.anhNho ? <img src={v.anhNho} crossOrigin="anonymous" alt="" className="block w-full aspect-video object-cover" /> : <div className="aspect-video bg-bg-3" />}
                          <span className="absolute bottom-0 right-0 bg-black/70 px-1 text-[9px] text-white">{Math.round(v.dai)}s</span>
                        </button>
                      ))}
                    </div>
                  ) : <span className="block text-[10px] text-fg-3">Không thấy video. Đổi từ khóa, hoặc chuyển cảnh sang loại khác.</span>)}
                </>
              ) : (
                <input className={oNhap} value={c.moTa} placeholder="mô tả cảnh cần làm" onChange={(e) => suaCanh(i, { moTa: e.currentTarget.value })} />
              )}
            </div>
          ))}
          <Button type="button" variant="secondary" className="h-8 w-full text-[11px]" disabled={!!ban} onClick={() => void timTatCa()}>
            Tìm video cho mọi cảnh "Video kho"
          </Button>
          <Button type="button" className="h-8 w-full text-[12px]" disabled={!!ban || !canh.length} onClick={() => void dungPhim()}>
            Dựng bản nháp ({canh.length} cảnh{soCho ? `, ${soCho} thẻ chờ thay` : ""})
          </Button>
        </div>
      )}

      {ban && (
        <div className="flex items-center justify-between gap-2 text-[11px] text-fg-2">
          <span>{ban}</span>
          <button type="button" className="text-[10px] underline" onClick={() => dung.current?.abort()}>Dừng</button>
        </div>
      )}
      {loi && <div className="rounded-[7px] border border-red-500/30 bg-status-error/10 p-2 text-[10px] text-red-400">{loi}</div>}
      {nguon && (
        <label className="block">
          <span className={nhan}>Nguồn video (dán vào mô tả phim)</span>
          <Textarea readOnly value={nguon} rows={4} className="w-full rounded-[7px] border border-border bg-bg-1 px-2 py-1 text-[10px] text-fg-2" />
        </label>
      )}
    </Card>
  );
};
