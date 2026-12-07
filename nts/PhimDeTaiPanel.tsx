// Thẻ "Đề tài" trong mục Tạo AI: gõ đề tài → Gemini soạn lời chia cảnh (người dùng sửa) → tìm video kho từng cảnh
// → dựng: giọng đọc, phụ đề, video theo đúng thời lượng từng cảnh, cảnh bản đồ/AI để thẻ chờ thay.
// Mã riêng của Nguyen Toan Studio (NTS Dựng Phim), không thuộc OpenReel.
import React, { useEffect, useRef, useState } from "react";
import { Button, Card, Textarea } from "@openreel/ui";
import { useProjectStore } from "../stores/project-store";
import { useTimelineStore } from "../stores/timeline-store";
import { toast } from "../stores/notification-store";
import { canBangDong, taoGiongViet, taoSrt } from "./giong-viet";
import { ghiNguon, soanKichBan, thoiGianCanh, timVideo, type Canh, type LoaiCanh, type VideoKho } from "./phim-de-tai";
import { xuatPhimBanDo } from "./ban-do/xuat-phim";
import { napPhong } from "./ban-do/kich-ban";
import { insertTimelineOverlay } from "../stores/project/insert-timeline-overlay";
import { planClipSpeedEdit } from "@openreel/core";
import { v4 as uuidv4 } from "uuid";
import { commit } from "../services/premiere-edit-commands";
import { CanhAiO } from "./CanhAiO";
import { NHAN_AI, type CanhAi } from "./canh-ai";
import { laBanMayTinh, useKhoaGemini } from "./khoa-gemini";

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

/** Nháp lưu trên máy (không gồm tệp video), để hôm sau gắn tiếp cảnh AI vào đúng thẻ chờ. */
interface Nhap {
  deTai: string;
  phut: number;
  khung: "ngang" | "doc";
  tieuDe: string;
  canh: Canh[];
  chon: Array<VideoKho | null>;
  tuLieu: string;
  phongCach: string;
}
const KHOA_NHAP = "nts-de-tai-nhap";
function docNhap(): Partial<Nhap> {
  try {
    return JSON.parse(doc(KHOA_NHAP) || "{}") as Partial<Nhap>;
  } catch {
    return {};
  }
}

/** Nhãn "Cảnh minh họa tạo bằng AI" ở góc trên bên trái trong lúc cảnh AI hiện. */
async function themNhanAi(bd: number, dai: number, doc: boolean, rang?: string): Promise<string | undefined> {
  const tc = await insertTimelineOverlay(
    bd,
    dai,
    (tid) =>
      useProjectStore.getState().createTextClip(tid, bd, NHAN_AI, dai, {
        fontSize: doc ? 34 : 30,
        fontWeight: 600,
        color: "#ffffff",
        strokeWidth: 0,
        textAlign: "left",
        backgroundBox: { color: "rgba(0,0,0,0.55)", paddingX: 14, paddingY: 8, radius: 6 },
      }),
    rang,
  );
  if (!tc) return rang;
  useProjectStore.getState().updateTextTransform(tc.id, { position: { x: 0.03, y: doc ? 0.23 : 0.05 }, anchor: { x: 0, y: 0 } });
  return tc.trackId;
}

/** Video Flow ngắn hơn chỗ trống không quá 25%: cho chạy chậm lại vừa khít, khỏi để khoảng đen. */
function keoVua(clipId: string, cho: number, nguon: number): boolean {
  if (nguon < cho * 0.75 || nguon >= cho - 0.05) return false;
  return commit((p) => planClipSpeedEdit(p, [clipId], { duration: cho, maintainPitch: true }, { ripple: false }, uuidv4()), "Không đổi được tốc độ.").success;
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
  const [nhap] = useState(docNhap);
  const [deTai, setDeTai] = useState(nhap.deTai ?? "");
  const [phut, setPhut] = useState(nhap.phut ?? 3);
  const [khung, setKhung] = useState<"ngang" | "doc">(nhap.khung ?? "ngang");
  const [tieuDe, setTieuDe] = useState(nhap.tieuDe ?? "");
  const [canh, setCanh] = useState<Canh[]>(nhap.canh ?? []);
  const [ketQua, setKetQua] = useState<Array<VideoKho[] | null>>(() => (nhap.canh ?? []).map(() => null));
  const [chon, setChon] = useState<Array<VideoKho | null>>(() => (nhap.canh ?? []).map((_, i) => nhap.chon?.[i] ?? null));
  const [tuLieu, setTuLieu] = useState(nhap.tuLieu ?? "");
  const [phongCach, setPhongCach] = useState(nhap.phongCach ?? "");
  const [khoaPexels, setKhoaPexels] = useState(() => doc("nts-pexels-khoa"));
  const [khoaPixabay, setKhoaPixabay] = useState(() => doc("nts-pixabay-khoa"));
  const [ban, setBan] = useState("");
  const [loi, setLoi] = useState("");
  const [nguon, setNguon] = useState("");
  const dung = useRef<AbortController | null>(null);

  const { khoa: khoaGemini } = useKhoaGemini();

  useEffect(() => {
    const t = setTimeout(() => {
      const gon: Nhap = {
        deTai, phut, khung, tieuDe, chon, tuLieu, phongCach,
        canh: canh.map((c) => (c.ai ? { ...c, ai: { phieu: c.ai.phieu, cauLenh: c.ai.cauLenh, choMediaId: c.ai.choMediaId, saiLanTruoc: c.ai.saiLanTruoc } } : c)),
      };
      ghi(KHOA_NHAP, JSON.stringify(gon));
    }, 400);
    return () => clearTimeout(t);
  }, [deTai, phut, khung, tieuDe, canh, chon, tuLieu, phongCach]);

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
      setPhongCach("");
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
  const suaAi = (i: number, sua: Partial<CanhAi>) => setCanh((o) => o.map((c, k) => (k === i ? { ...c, ai: { ...c.ai, ...sua } } : c)));
  const lamMoi = () => {
    setDeTai(""); setTieuDe(""); setCanh([]); setKetQua([]); setChon([]); setTuLieu(""); setPhongCach(""); setNguon("");
  };

  /** Cảnh AI đã soát: thay thẻ chờ trên dòng thời gian (giữ đúng chỗ và thời lượng). */
  const thayVaoPhim = async (i: number) => {
    const ai = canh[i].ai;
    if (!ai?.tep || !ai.soat?.daXem) throw new Error("Cần gắn video Flow và xác nhận đã soát trước.");
    const st = useProjectStore.getState();
    const p = st.project;
    const cho = ai.choMediaId ? p.timeline.tracks.flatMap((t) => t.clips).find((c) => c.mediaId === ai.choMediaId) : undefined;
    if (!cho) {
      toast.success(`Cảnh ${i + 1} đã sẵn sàng`, ai.choMediaId ? "Không thấy thẻ chờ trên dòng thời gian (có thể đã xóa hoặc đang mở phim khác); video sẽ được dùng khi dựng lại bản nháp." : "Video này sẽ được dùng khi bấm Dựng bản nháp.");
      return;
    }
    const { trackId, startTime, duration } = cho;
    const r = await st.importMedia(ai.tep);
    if (!r.success || !r.actionId) throw new Error(r.error?.message ?? `Không nhập được ${ai.tep.name}.`);
    const moi = r.actionId;
    st.beginHistoryGroup(`Thay cảnh AI ${i + 1}`);
    try {
      const xoa = await useProjectStore.getState().removeClip(cho.id);
      if (!xoa.success) throw new Error(xoa.error?.message ?? "Không gỡ được thẻ chờ.");
      const them = await useProjectStore.getState().addClip(trackId, moi, startTime);
      if (!them.success) throw new Error(them.error?.message ?? "Không đặt được cảnh vào chỗ thẻ chờ.");
      const p2 = useProjectStore.getState().project;
      const clip = p2.timeline.tracks.flatMap((t) => t.clips).find((c) => c.mediaId === moi && Math.abs(c.startTime - startTime) < 0.01);
      const dai = p2.mediaLibrary.items.find((m) => m.id === moi)?.metadata.duration ?? duration;
      if (clip && dai > duration + 0.05) await useProjectStore.getState().trimClip(clip.id, clip.inPoint, clip.inPoint + duration);
      if (dai < duration - 0.2) {
        if (clip && keoVua(clip.id, duration, dai)) toast.info(`Cảnh ${i + 1} chạy chậm lại cho vừa`, `Video ${dai.toFixed(1)} giây, chỗ cần ${duration.toFixed(1)} giây: tốc độ ${Math.round((dai / duration) * 100)}%.`);
        else toast.warning(`Cảnh ${i + 1} ngắn hơn chỗ trống`, `Video ${dai.toFixed(1)} giây, chỗ cần ${duration.toFixed(1)} giây. Tạo thêm một cảnh Flow nối tiếp hoặc rút lời đọc.`);
      }
    } finally {
      useProjectStore.getState().endHistoryGroup();
    }
    await useProjectStore.getState().deleteMedia(ai.choMediaId!).catch(() => undefined);
    suaAi(i, { choMediaId: undefined });
    toast.success(`Đã thay cảnh ${i + 1}`, "Nhãn \"Cảnh minh họa tạo bằng AI\" đã có sẵn ở đoạn này.");
  };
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
      // mỗi cảnh gồm một hay nhiều đoạn nối nhau; video kho ngắn hơn cảnh thì nối thêm video khác tìm được cho cảnh đó
      interface Doan { canh: number; file: File; bd: number; dai: number; cho?: boolean; flow?: boolean }
      const doan: Doan[] = [];
      const daDung: VideoKho[][] = canh.map(() => []);
      const taiVideo = async (v: VideoKho, ten: string) => {
        const r = await fetch(v.url, { signal: sig });
        if (!r.ok) throw new Error(`lỗi ${r.status}`);
        const b = await r.blob();
        return new File([b], `${ten}.${v.url.includes(".webm") ? "webm" : "mp4"}`, { type: b.type || "video/mp4" });
      };
      for (let i = 0; i < canh.length; i++) {
        const bdC = tg[i].bd;
        const daiC = Math.max(0.5, tg[i].kt - tg[i].bd);
        const so = String(i + 1).padStart(2, "0");
        const v = canh[i].loai === "kho" ? chon[i] : null;
        const flow = canh[i].loai === "ai" && canh[i].ai?.tep && canh[i].ai?.soat?.daXem ? canh[i].ai!.tep! : null;
        if (flow) {
          doan.push({ canh: i, file: flow, bd: bdC, dai: daiC, flow: true });
        } else if (v) {
          setBan(`Đang tải video cảnh ${i + 1}/${canh.length}…`);
          const khac = (ketQua[i] ?? []).filter((x) => x.url !== v.url && x.dai >= 2);
          const hang = [v, ...khac];
          let con = daiC;
          let t = bdC;
          for (let k = 0; con > 0.3 && k < 6; k++) {
            // hết video khác thì lặp lại video đã chọn để không để màn hình đen
            const x = hang[k] ?? v;
            let f: File;
            try {
              f = await taiVideo(x, `canh-${so}${k ? `-${k + 1}` : ""}`);
            } catch (e) {
              if (k === 0) throw new Error(`Không tải được video cảnh ${i + 1} (${x.nguon}, ${(e as Error).message}). Chọn video khác.`);
              continue;
            }
            const lay = Math.min(con, x.dai > 0.5 ? x.dai : con);
            doan.push({ canh: i, file: f, bd: t, dai: lay });
            if (!daDung[i].includes(x)) daDung[i].push(x);
            t += lay;
            con -= lay;
          }
        } else {
          setBan(`Đang tạo thẻ chờ cảnh ${i + 1}/${canh.length}…`);
          doan.push({ canh: i, bd: bdC, dai: daiC, cho: true, file: await xuatPhimBanDo({ W, H, FPS: 30, DUR: daiC, ve: (c2d) => veTheCho(c2d, W, H, canh[i], i + 1) }, `canh-${so}-cho-thay.mp4`, undefined, sig) });
        }
      }
      setBan("Đang đưa vào dòng thời gian…");
      const st = useProjectStore.getState();
      const batDau = Math.max(0, useTimelineStore.getState().playheadPosition ?? 0);
      const ids: string[] = [];
      for (const d of doan) {
        const r = await st.importMedia(d.file);
        if (!r.success || !r.actionId) throw new Error(r.error?.message ?? `Không nhập được ${d.file.name}.`);
        ids.push(r.actionId);
      }
      let trackId = "";
      let thieu = 0;
      for (let j = 0; j < doan.length; j++) {
        const bd = batDau + doan[j].bd;
        const dai = doan[j].dai;
        const r = j === 0 ? await useProjectStore.getState().addClipToNewTrack(ids[j], bd) : await useProjectStore.getState().addClip(trackId, ids[j], bd);
        if (!r.success) throw new Error(r.error?.message ?? `Không đặt được cảnh ${doan[j].canh + 1}.`);
        const p = useProjectStore.getState().project;
        const clip = p.timeline.tracks.flatMap((t) => t.clips).find((c) => c.mediaId === ids[j] && Math.abs(c.startTime - bd) < 0.01);
        if (!clip) continue;
        trackId = clip.trackId;
        const nguonDai = p.mediaLibrary.items.find((m) => m.id === ids[j])?.metadata.duration ?? dai;
        if (nguonDai > dai + 0.05) await useProjectStore.getState().trimClip(clip.id, clip.inPoint, clip.inPoint + dai);
        else if (nguonDai < dai - 0.2 && !(doan[j].flow && keoVua(clip.id, dai, nguonDai))) thieu++;
      }
      const choCua = (i: number) => { const j = doan.findIndex((d) => d.canh === i && d.cho); return j >= 0 ? ids[j] : undefined; };
      // thẻ chờ của cảnh AI: nhớ lại để gắn video Flow sau; cảnh AI nào cũng có nhãn
      const dungFlow = canh.map((c) => c.loai === "ai" && !!c.ai?.tep && !!c.ai?.soat?.daXem);
      setCanh((o) => o.map((c, i) => (c.loai === "ai" ? { ...c, ai: { ...c.ai, choMediaId: dungFlow[i] ? undefined : choCua(i) } } : c)));
      let rangNhan: string | undefined;
      for (let i = 0; i < canh.length; i++) {
        if (canh[i].loai !== "ai") continue;
        setBan(`Đang gắn nhãn AI cảnh ${i + 1}…`);
        rangNhan = await themNhanAi(batDau + tg[i].bd, tg[i].kt - tg[i].bd, khung === "doc", rangNhan);
      }
      const g = await useProjectStore.getState().importMedia(new File([giong.wav], "giong-doc.wav", { type: "audio/wav" }));
      if (!g.success || !g.actionId) throw new Error("Không nhập được giọng đọc.");
      await useProjectStore.getState().addClipToNewTrack(g.actionId, batDau);
      const chuDong = khung === "doc" ? 5 : 7;
      const pd = await useProjectStore.getState().importSRT(taoSrt(canBangDong(giong.cau, chuDong), batDau), { maxWordsPerLine: chuDong });
      if (!pd.success) throw new Error(`Đã đặt hình và giọng, nhưng chưa thêm được phụ đề: ${pd.errors.join("; ")}`);
      setNguon(ghiNguon(daDung));
      const lap = daDung.filter((ds, i) => ds.length && doan.filter((d) => d.canh === i).length > ds.length).length;
      toast.success("Đã dựng xong bản nháp", `${canh.length} cảnh, ${giong.thoiLuong.toFixed(0)} giây${lap ? `; ${lap} cảnh phải lặp lại video vì video ngắn, nên tìm thêm video` : ""}${thieu ? `; ${thieu} đoạn video ngắn hơn dự kiến` : ""}.`);
    });

  const soCho = canh.filter((c, i) => (c.loai === "kho" ? !chon[i] : !(c.loai === "ai" && c.ai?.tep && c.ai.soat?.daXem))).length;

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
          {laBanMayTinh()
            ? "Chưa tìm thấy khóa Gemini: để tệp gemini_key.txt (chỉ chứa khóa) ở D:\\VIET NAM TIEU DIEM, hoặc dán khóa hay chọn tệp khóa ở ô Giọng đọc tiếng Việt (Âm thanh > Lời thuyết minh > Text to phát biểu), rồi mở lại thẻ này."
            : "Cần khóa Gemini: dán ở ô Giọng đọc tiếng Việt (Âm thanh > Lời thuyết minh > Text to phát biểu) rồi mở lại thẻ này."}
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
          {canh.some((c) => c.loai === "ai") && (
            <details className="rounded-[7px] border border-border p-2 text-[10px] text-fg-3" open={!tuLieu}>
              <summary className="cursor-pointer text-fg-2">Cảnh AI: tư liệu đã kiểm, phong cách chung</summary>
              <div className="mt-2 space-y-1.5">
                <span className="block">
                  Dán ghi chép tư liệu đã kiểm (kiến trúc, trang phục, vũ khí, người và vật chính, có nguồn). Gemini soát và viết câu lệnh theo tư liệu này trước, rồi mới tới hiểu biết của nó.
                </span>
                <Textarea value={tuLieu} rows={4} placeholder="Ví dụ: Cajamarca 1532: quảng trường tam giác, ba dãy nhà dài thấp bằng đá và gạch bùn, cửa hình thang, không có vòm..."
                  onChange={(e) => setTuLieu(e.currentTarget.value)}
                  className="w-full resize-y rounded-[7px] border border-border bg-bg-1 px-2 py-1 text-[11px] leading-4 text-fg-2 outline-none focus:border-accent" />
                <span className="block">Phong cách chung (giống nhau cho mọi cảnh AI để liền mạch; để trống thì cảnh AI đầu tiên tự đặt):</span>
                <input className={oNhap} value={phongCach} placeholder="Style: ..." onChange={(e) => setPhongCach(e.currentTarget.value)} />
                <span className="block">Mỗi ngày Flow miễn phí khoảng 5 cảnh 8 giây. Phim nên có tối đa 5–6 cảnh AI, dưới 1/4 thời lượng.</span>
              </div>
            </details>
          )}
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
              {c.loai === "ai" && (
                <CanhAiO
                  so={i + 1}
                  canh={c}
                  khoa={khoaGemini}
                  phim={{ deTai, tieuDe, tuLieu, phongCach, khung }}
                  quanh={[canh[i - 1]?.loi, c.loi, canh[i + 1]?.loi].filter(Boolean).join(" / ")}
                  ban={!!ban}
                  chay={chay}
                  suaAi={(sua) => suaAi(i, sua)}
                  datPhongCach={setPhongCach}
                  thayVaoPhim={() => thayVaoPhim(i)}
                />
              )}
            </div>
          ))}
          <Button type="button" variant="secondary" className="h-8 w-full text-[11px]" disabled={!!ban} onClick={() => void timTatCa()}>
            Tìm video cho mọi cảnh "Video kho"
          </Button>
          <Button type="button" className="h-8 w-full text-[12px]" disabled={!!ban || !canh.length} onClick={() => void dungPhim()}>
            Dựng bản nháp ({canh.length} cảnh{soCho ? `, ${soCho} thẻ chờ thay` : ""})
          </Button>
          <button type="button" className="block text-[10px] text-fg-3 underline" disabled={!!ban} onClick={lamMoi}>Bắt đầu phim mới (xóa kịch bản đang soạn)</button>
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
