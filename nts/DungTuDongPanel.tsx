// Bản công cộng — màn "Dựng tự động": một ô chữ, một nút. Gõ một dòng chủ đề (AI viết kịch bản) hoặc dán kịch bản,
// chọn nơi lấy hình, bấm Dựng phim: app tự chia cảnh, tìm hình hợp pháp, đọc giọng, dựng phim có phụ đề, ghi công nguồn.
// Điện thoại: phim dọc ngắn tối đa 3 phút. Máy tính: phim dài. Sửa tay sau đó trên dòng thời gian như thường.
// Mã riêng của Nguyen Toan Studio (NTS Dựng Phim), không thuộc OpenReel.

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Button, Card, Textarea } from "@openreel/ui";
import { useProjectStore } from "../stores/project-store";
import { useTimelineStore } from "../stores/timeline-store";
import { toast } from "../stores/notification-store";
import { insertTimelineOverlay } from "../stores/project/insert-timeline-overlay";
import { canBangDong, soTieng, tachCau, taoGiongViet, taoSrt, type Cau } from "./giong-viet";
import { chuanHoa, tuDienRieng } from "./tu-dong/chuan-hoa";
import { docGiongTrinhDuyet, GIAY_PHEP as GIAY_PHEP_GIONG_NHE } from "./tu-dong/giong-trinh-duyet";
import { caiGiongMay, coGiongMay, docGiongMay, GIONG_MAY, trangThaiGiongMay, type TrangThaiGiongMay } from "./tu-dong/giong-may";
import { datKhoaPro, HetLuot, khoaPro, layLuot, nhanLuotThuong, trangPro, trangXemQuangCao, type Luot } from "./tu-dong/may-chu";
import { thoiGianCanh } from "./phim-de-tai";
import { napPhong } from "./ban-do/kich-ban";
import { laBanMayTinh, useKhoaGemini } from "./khoa-gemini";
import { GIOI_HAN_DIEN_THOAI_GIAY, type CanhTuDong, type KichBanTuDong } from "./tu-dong/kich-ban";
import { ghiCongGop, tuLieuNguoiDung, type TuLieu } from "./tu-dong/nguon-hinh";
import { laDienThoai, luuMau, mauDangDung, type MauKenh } from "./tu-dong/mau-kenh";
import { chonHinh, dungDoanCanh, dungTamChu, laKichBanDan, lapKichBan, sangCanh, taiHinh, type CheDoHinh } from "./tu-dong/dung";
import { chiaSeHoacTai, xuatPhim } from "./tu-dong/xuat";

const oNhap =
  "h-8 w-full min-w-0 rounded-[7px] border border-border bg-bg-1 px-2 text-[12px] text-fg-2 outline-none focus:border-accent";
const nhan = "block text-[11px] font-medium text-text-secondary mb-1";

const doc = (k: string) => {
  try {
    return localStorage.getItem(k) ?? "";
  } catch {
    return "";
  }
};

const TIT = 2.5; // giây tấm tên phim ở đầu
const CUOI = 3; // giây tấm tên kênh ở cuối

/** Không có giọng (chưa có khóa): mỗi cảnh dài theo số tiếng, phụ đề chia đều theo câu. */
function thoiGianKhongGiong(canh: CanhTuDong[]): { tg: Array<{ bd: number; kt: number }>; cau: Cau[]; tong: number } {
  const tg: Array<{ bd: number; kt: number }> = [];
  const cau: Cau[] = [];
  let t = 0;
  for (const c of canh) {
    const ds = tachCau(c.loi);
    const bd = t;
    for (const s of ds) {
      const d = Math.max(1.6, soTieng(s) / 3.2);
      cau.push({ text: s, bd: t, kt: t + d });
      t += d;
    }
    tg.push({ bd, kt: t });
  }
  return { tg, cau, tong: t };
}

async function themChuong(ten: string, bd: number, doc: boolean, rang?: string): Promise<string | undefined> {
  const dai = 2.6;
  const tc = await insertTimelineOverlay(
    bd,
    dai,
    (tid) =>
      useProjectStore.getState().createTextClip(tid, bd, ten.toUpperCase(), dai, {
        fontSize: doc ? 56 : 52,
        fontWeight: 800,
        color: "#ffffff",
        strokeWidth: 0,
        textAlign: "center",
        backgroundBox: { color: "rgba(0,0,0,0.55)", paddingX: 22, paddingY: 12, radius: 8 },
      }),
    rang,
  );
  if (!tc) return rang;
  useProjectStore.getState().updateTextTransform(tc.id, { position: { x: 0.5, y: doc ? 0.2 : 0.12 }, anchor: { x: 0.5, y: 0.5 } });
  return tc.trackId;
}

export const DungTuDongPanel: React.FC = () => {
  const dienThoai = useMemo(() => laDienThoai(), []);
  const [mau, setMau] = useState<MauKenh>(() => mauDangDung(dienThoai ? "doc" : "ngang"));
  const [vao, setVao] = useState("");
  const [tuDien, setTuDien] = useState(() => tuDienRieng().map(([a, b]) => `${a} = ${b}`).join("\n"));
  const [phut, setPhut] = useState(dienThoai ? 1 : 3);
  const [anhCuaToi, setAnhCuaToi] = useState<TuLieu[]>([]);
  const [ban, setBan] = useState("");
  const [loi, setLoi] = useState("");
  const [luot, setLuot] = useState<Luot | null>(null);
  const [hetLuot, setHetLuot] = useState<Luot | null>(null);
  const [oPro, setOPro] = useState(() => khoaPro());
  const hopBao = useRef<HTMLDivElement>(null);
  const [giongMay, setGiongMay] = useState<TrangThaiGiongMay | null>(null);
  const [giongNhe, setGiongNhe] = useState(() => {
    try {
      return localStorage.getItem("nts-giong-nhe") !== "0";
    } catch {
      return true;
    }
  });
  const giongMayTen = (GIONG_MAY as readonly string[]).includes(mau.giong.ten) ? mau.giong.ten : GIONG_MAY[0];
  // bản máy tính: xem giọng trên máy đã cài chưa; đang cài, đang đọc thì cứ 1,5 giây xem lại tiến độ
  useEffect(() => {
    if (!coGiongMay()) return;
    let tat = false;
    let hen: ReturnType<typeof setTimeout> | null = null;
    const xem = async () => {
      const t = await trangThaiGiongMay();
      if (tat) return;
      setGiongMay(t);
      hen = setTimeout(() => void xem(), t?.dangLam ? 1500 : 10000);
    };
    void xem();
    return () => {
      tat = true;
      if (hen) clearTimeout(hen);
    };
  }, []);
  // lỗi, hết lượt hiện dưới nút Dựng: cuộn tới cho người dùng thấy (điện thoại màn nhỏ)
  useEffect(() => {
    if (loi || hetLuot) hopBao.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [loi, hetLuot]);
  const [kq, setKq] = useState<{ kb: KichBanTuDong; nguon: string; giay: number } | null>(null);
  // xuất một chạm: tiến độ 0..1, tệp đã xuất (điện thoại, trình duyệt) để chia sẻ lại
  const [xuat, setXuat] = useState<{ phan: number; buoc: string } | null>(null);
  const [tepXuat, setTepXuat] = useState<File | null>(null);
  const dung = useRef<AbortController | null>(null);
  const chonTep = useRef<HTMLInputElement>(null);
  const { khoa: khoaGemini } = useKhoaGemini();
  const laDan = laKichBanDan(vao);

  // lượt AI viết kịch bản còn hôm nay; trang xem quảng cáo quay về kèm ?phieu= thì nhận lượt thưởng
  useEffect(() => {
    const ac = new AbortController();
    const xem = () => void layLuot(ac.signal).then((l) => l && setLuot(l));
    const u = new URL(window.location.href);
    const phieu = u.searchParams.get("phieu");
    if (phieu) {
      u.searchParams.delete("phieu");
      window.history.replaceState(null, "", u.toString());
      nhanLuotThuong(phieu)
        .then(() => toast.success("Đã thêm một lượt AI", "Cảm ơn bạn đã xem quảng cáo."))
        .catch((e: Error) => toast.error("Chưa thêm được lượt", e.message))
        .finally(xem);
    } else xem();
    // quay lại từ trang quảng cáo, trang Pro (mở ở thẻ khác) thì xem lại lượt
    window.addEventListener("focus", xem);
    return () => {
      ac.abort();
      window.removeEventListener("focus", xem);
    };
  }, []);

  const doiMau = (m: Partial<MauKenh>) => {
    const moi = { ...mau, ...m };
    setMau(moi);
    luuMau(moi);
  };

  const themAnh = async (ds: FileList | null) => {
    if (!ds?.length) return;
    const moi: TuLieu[] = [];
    for (const f of Array.from(ds)) {
      if (!f.type.startsWith("image/")) continue;
      try {
        const b = await createImageBitmap(f);
        moi.push(tuLieuNguoiDung(f, b.width, b.height));
        b.close();
      } catch {
        /* tệp hỏng: bỏ qua */
      }
    }
    setAnhCuaToi((o) => [...o, ...moi]);
  };

  const dungPhim = async () => {
    setLoi("");
    setHetLuot(null);
    setKq(null);
    setTepXuat(null);
    const ac = new AbortController();
    dung.current = ac;
    const sig = ac.signal;
    try {
      const doc = mau.khung === "doc";
      const W = doc ? 1080 : 1920;
      const H = doc ? 1920 : 1080;
      setBan(laDan ? "Đang chia kịch bản thành cảnh…" : "AI đang viết kịch bản…");
      const kb = await lapKichBan(vao, phut, mau.khung, khoaGemini, sig);
      const luotMoi = (kb as { luot?: Luot }).luot;
      if (luotMoi) setLuot(luotMoi);
      await napPhong("/nts/ban-do/");

      // giọng đọc và thời lượng từng cảnh
      let tg: Array<{ bd: number; kt: number }>;
      let cau: Cau[];
      let tong: number;
      let wav: Blob | null = null;
      if (khoaGemini.trim()) {
        setBan("Đang đọc giọng…");
        const g = await taoGiongViet({
          khoa: khoaGemini,
          vanBan: kb.canh.map((c) => c.loi).join("\n"),
          giong: mau.giong.noi === "gemini" && mau.giong.ten ? mau.giong.ten : "Kore",
          vung: mau.giong.vung,
          kieu: mau.giong.kieu,
          signal: sig,
          baoTinh: setBan,
          docThanh: (c) => chuanHoa(c, tuDienRieng()),
        });
        tg = thoiGianCanh(kb.canh.map(sangCanh), g.cauCau, g.thoiLuong);
        cau = g.cau;
        tong = g.thoiLuong;
        wav = g.wav;
      } else if (giongMay?.sanSang) {
        setBan("Đang đọc giọng trên máy…");
        const g = await docGiongMay(kb.canh.map((c) => c.loi), giongMayTen);
        tg = thoiGianCanh(kb.canh.map(sangCanh), g.cauCau, g.thoiLuong);
        cau = g.cau;
        tong = g.thoiLuong;
        wav = g.wav;
        if (g.nghiHong) toast.error("Có câu đọc chưa chuẩn", `${g.nghiHong} câu đã đọc lại 3 lần mà máy vẫn nghi; nghe lại trước khi đăng.`);
      } else if (giongNhe) {
        const g = await docGiongTrinhDuyet(kb.canh.map((c) => c.loi), setBan, sig);
        tg = thoiGianCanh(kb.canh.map(sangCanh), g.cauCau, g.thoiLuong);
        cau = g.cau;
        tong = g.thoiLuong;
        wav = g.wav;
      } else {
        ({ tg, cau, tong } = thoiGianKhongGiong(kb.canh));
      }
      if (dienThoai && tong > GIOI_HAN_DIEN_THOAI_GIAY) {
        throw new Error(`Phim dài ${Math.round(tong)} giây, quá 3 phút của bản điện thoại. Rút ngắn kịch bản hoặc dựng trên máy tính.`);
      }

      // hình từng cảnh
      const { chon, ungVien } = await chonHinh(kb.canh, mau.nguonHinh, anhCuaToi, {
        pexels: khoaKho("nts-pexels-khoa"),
        pixabay: khoaKho("nts-pixabay-khoa"),
      }, doc, sig, setBan);

      // dựng từng đoạn
      const doan: Array<{ file: File; bd: number; dai: number }> = [];
      const daDungHinh: TuLieu[] = [];
      setBan("Đang dựng tấm tên phim…");
      doan.push({ file: await dungTamChu("ten-phim.mp4", mau.ten, kb.tieuDe, W, H, TIT, mau.mauChinh, sig), bd: 0, dai: TIT });
      for (let i = 0; i < kb.canh.length; i++) {
        setBan(`Đang dựng cảnh ${i + 1}/${kb.canh.length}…`);
        const dai = Math.max(0.6, tg[i].kt - tg[i].bd);
        let t = chon[i];
        let bmp: ImageBitmap | null = null;
        // hình chọn không tải được thì thử ứng viên kế tiếp
        const hang = t ? [t, ...ungVien[i].filter((x) => x !== t)] : [];
        for (const x of hang.slice(0, 4)) {
          try {
            bmp = await taiHinh(x, sig);
            t = x;
            break;
          } catch (e) {
            if ((e as Error).name === "AbortError") throw e;
          }
        }
        if (!bmp) t = null;
        const d = await dungDoanCanh(i, t, bmp, kb.canh[i], W, H, dai, mau, sig);
        bmp?.close();
        if (t) daDungHinh.push(t);
        doan.push({ file: d.file, bd: TIT + tg[i].bd, dai });
      }
      setBan("Đang dựng tấm cuối…");
      doan.push({ file: await dungTamChu("ten-kenh.mp4", "Cảm ơn bạn đã xem", mau.ten, W, H, CUOI, mau.mauChinh, sig), bd: TIT + tong, dai: CUOI });

      // đưa vào dòng thời gian
      setBan("Đang đưa vào dòng thời gian…");
      const st = useProjectStore.getState();
      const caiDat = st.project.settings;
      if (caiDat && (caiDat.width !== W || caiDat.height !== H) && st.project.timeline.tracks.every((t) => !t.clips.length)) {
        await st.updateSettings({ width: W, height: H });
      }
      const batDau = Math.max(0, useTimelineStore.getState().playheadPosition ?? 0);
      let trackId = "";
      for (let j = 0; j < doan.length; j++) {
        const r = await useProjectStore.getState().importMedia(doan[j].file);
        if (!r.success || !r.actionId) throw new Error(r.error?.message ?? `Không nhập được ${doan[j].file.name}.`);
        const bd = batDau + doan[j].bd;
        const them = j === 0 ? await useProjectStore.getState().addClipToNewTrack(r.actionId, bd) : await useProjectStore.getState().addClip(trackId, r.actionId, bd);
        if (!them.success) throw new Error(them.error?.message ?? `Không đặt được đoạn ${j + 1}.`);
        const p = useProjectStore.getState().project;
        const clip = p.timeline.tracks.flatMap((t) => t.clips).find((c) => c.mediaId === r.actionId && Math.abs(c.startTime - bd) < 0.01);
        if (!clip) continue;
        trackId = clip.trackId;
        if (clip.duration > doan[j].dai + 0.05) await useProjectStore.getState().trimClip(clip.id, clip.inPoint, clip.inPoint + doan[j].dai);
      }
      let rang: string | undefined;
      for (let i = 0; i < kb.canh.length; i++) {
        const ten = kb.canh[i].chuong;
        if (ten) rang = await themChuong(ten, batDau + TIT + tg[i].bd, doc, rang);
      }
      if (wav) {
        const g = await useProjectStore.getState().importMedia(new File([wav], "giong-doc.wav", { type: "audio/wav" }));
        if (!g.success || !g.actionId) throw new Error("Không nhập được giọng đọc.");
        await useProjectStore.getState().addClipToNewTrack(g.actionId, batDau + TIT);
      }
      if (mau.phuDe) {
        const chuDong = doc ? 5 : 7;
        const truoc = new Set(useProjectStore.getState().getAllTextClips().map((c) => c.id));
        const pd = await useProjectStore.getState().importSRT(taoSrt(canBangDong(cau, chuDong), batDau + TIT), { maxWordsPerLine: chuDong });
        if (!pd.success) toast.error("Chưa thêm được phụ đề", pd.errors.join("; "));
        // phụ đề mặc định của OpenReel nhỏ, khó đọc trên điện thoại: chữ to, viền đen dày, kiểu thước phim
        for (const c of useProjectStore.getState().getAllTextClips()) {
          if (truoc.has(c.id)) continue;
          useProjectStore.getState().updateTextStyle(c.id, {
            fontFamily: "Montserrat",
            fontSize: doc ? 64 : 52,
            fontWeight: 700,
            color: "#ffffff",
            strokeColor: "#000000",
            strokeWidth: doc ? 7 : 6,
            backgroundColor: "transparent",
          });
        }
      }
      const nguon = ghiCongGop(daDungHinh);
      setKq({ kb, nguon, giay: TIT + tong + CUOI });
      const thieu = doan.length - 2 - daDungHinh.length;
      toast.success(
        "Đã dựng xong",
        `${kb.canh.length} cảnh, ${Math.round(TIT + tong + CUOI)} giây${wav ? "" : coGiongMay() ? ", chưa có giọng (cài giọng trên máy, bật giọng nhẹ hoặc dán khóa Gemini)" : ", chưa có giọng (bật giọng nhẹ hoặc dán khóa Gemini)"}${thieu > 0 ? `; ${thieu} cảnh chưa tìm được hình, đang là tấm chữ` : ""}.`,
      );
    } catch (e) {
      if (e instanceof HetLuot) {
        setHetLuot(e.luot);
        setLuot(e.luot);
      } else if ((e as Error).name !== "AbortError") setLoi((e as Error).message);
    } finally {
      setBan("");
      dung.current = null;
    }
  };

  const CHE_DO: Array<{ v: CheDoHinh; ten: string }> = [
    { v: "tu-dong", ten: "Máy tự tìm" },
    { v: "cua-toi", ten: "Ảnh của tôi" },
    { v: "tron", ten: "Trộn cả hai" },
  ];

  return (
    <Card className="min-w-0 rounded-[7px] shadow-none bg-bg-1 text-fg p-2.5 border border-accent/40 space-y-2.5">
      <div>
        <span className="block text-[12px] font-bold text-fg">Dựng tự động</span>
        <span className="block text-[10px] text-fg-3">
          Gõ một dòng chủ đề để AI viết kịch bản, hoặc dán kịch bản của bạn. Bấm Dựng phim: app tự tìm hình hợp pháp, đọc giọng, thêm phụ đề.
        </span>
      </div>

      {/* Chỉ báo khi không có giọng nào: AI viết kịch bản đã đi qua máy chủ của app, không cần khóa Gemini */}
      {!khoaGemini.trim() && !giongMay?.sanSang && !giongNhe && (
        <div className="rounded-[7px] border border-amber-500/30 bg-status-warning/10 p-2 text-[10px] text-amber-300">
          {laBanMayTinh()
            ? "Chưa có giọng đọc: bấm \"Cài giọng đọc trên máy\" ở khung Giọng đọc (một lần), hoặc bật giọng nhẹ. Không có giọng thì phim chỉ có phụ đề."
            : "Chưa có giọng đọc: bật \"Giọng nhẹ\" ở khung Giọng đọc để app đọc ngay trên điện thoại. Không có giọng thì phim chỉ có phụ đề."}
        </div>
      )}

      <label className="block">
        <span className={nhan}>{laDan ? "Kịch bản (giữ nguyên lời)" : "Chủ đề"}</span>
        <Textarea
          value={vao}
          rows={laDan ? 8 : 3}
          placeholder="Ví dụ: Vì sao tháp Eiffel suýt bị tháo dỡ năm 1909"
          onChange={(e) => setVao(e.currentTarget.value)}
          className="w-full min-h-[4.5rem] resize-y rounded-[7px] border border-border bg-bg-1 px-2.5 py-1.5 text-[13px] leading-5 text-fg-2 outline-none focus:border-accent"
        />
        {!laDan && !khoaGemini.trim() && luot && (
          <span className="mt-1 block text-[10px] text-fg-3">
            {luot.pro ? "Pro: AI viết kịch bản không giới hạn." : `AI viết kịch bản: còn ${luot.con} lượt hôm nay. Dán sẵn kịch bản thì không tốn lượt.`}
          </span>
        )}
      </label>

      <div className="grid grid-cols-2 gap-2">
        {!laDan && (
          <label className="block">
            <span className={nhan}>Độ dài</span>
            <select className={oNhap} value={phut} onChange={(e) => setPhut(Number(e.currentTarget.value))}>
              {(dienThoai ? [1, 2, 3] : [1, 3, 5, 10, 15]).map((p) => (
                <option key={p} value={p}>{p} phút</option>
              ))}
            </select>
          </label>
        )}
        <label className="block">
          <span className={nhan}>Khung</span>
          <select className={oNhap} value={mau.khung} onChange={(e) => doiMau({ khung: e.currentTarget.value as MauKenh["khung"] })}>
            <option value="doc">Dọc 9:16</option>
            <option value="ngang">Ngang 16:9</option>
          </select>
        </label>
      </div>

      <div>
        <span className={nhan}>Hình</span>
        <div className="grid grid-cols-3 gap-1">
          {CHE_DO.map((c) => (
            <button
              key={c.v}
              type="button"
              className={`h-8 rounded-[7px] border text-[11px] ${mau.nguonHinh === c.v ? "border-accent bg-accent/15 text-fg" : "border-border text-fg-3"}`}
              onClick={() => doiMau({ nguonHinh: c.v })}
            >
              {c.ten}
            </button>
          ))}
        </div>
        {mau.nguonHinh !== "tu-dong" && (
          <div className="mt-1.5 flex items-center gap-2">
            <Button type="button" variant="outline" className="h-7 text-[11px]" onClick={() => chonTep.current?.click()}>
              Thêm ảnh của tôi
            </Button>
            <span className="text-[10px] text-fg-3">{anhCuaToi.length ? `${anhCuaToi.length} ảnh, xếp theo thứ tự cảnh` : "chưa có ảnh"}</span>
            {anhCuaToi.length > 0 && (
              <button type="button" className="text-[10px] text-fg-3 underline" onClick={() => setAnhCuaToi([])}>Bỏ hết</button>
            )}
            <input ref={chonTep} type="file" accept="image/*" multiple hidden onChange={(e) => void themAnh(e.currentTarget.files)} />
          </div>
        )}
        {mau.nguonHinh !== "cua-toi" && (
          <span className="mt-1 block text-[10px] text-fg-3">
            Máy chỉ lấy hình được phép dùng cho phim (phạm vi công cộng, CC0, CC BY, CC BY-SA, Pexels, Pixabay) và tự ghi nguồn.
          </span>
        )}
      </div>

      <div className="rounded-[7px] border border-border p-2 text-[11px] text-fg-2">
        <span className={nhan}>Giọng đọc</span>
        {khoaGemini.trim() ? (
          <span className="block text-[10px] text-fg-3">Giọng Gemini (khóa của bạn).</span>
        ) : giongMay?.sanSang && !giongMay.dangLam ? (
          <label className="flex items-center gap-2 text-[11px]">
            Giọng trên máy
            <select className={oNhap} value={giongMayTen} onChange={(e) => doiMau({ giong: { ...mau.giong, noi: "may", ten: e.currentTarget.value } })}>
              {GIONG_MAY.map((g) => (
                <option key={g} value={g}>{g}</option>
              ))}
            </select>
          </label>
        ) : giongMay?.dangLam ? (
          <div className="space-y-1">
            <div className="text-[10px] text-fg-3">{giongMay.buoc} {giongMay.phanTram}%</div>
            <div className="h-1.5 w-full rounded bg-bg-1">
              <div className="h-1.5 rounded bg-accent" style={{ width: `${giongMay.phanTram}%` }} />
            </div>
          </div>
        ) : coGiongMay() ? (
          <div className="space-y-1">
            <Button
              type="button"
              variant="outline"
              className="h-8 w-full text-[12px]"
              onClick={() =>
                void caiGiongMay()
                  .then(setGiongMay)
                  .catch((e: Error) => setLoi(e.message))
              }
            >
              Cài giọng đọc trên máy
            </Button>
            <span className="block text-[10px] text-fg-3">
              Tải một lần khoảng 800 MB (Python, mô hình VieNeu). Sau đó đọc không cần mạng, không cần khóa, miễn phí.
            </span>
            {giongMay?.loi && <span className="block text-[10px] text-red-300">Lần cài trước lỗi: {giongMay.loi.slice(-200)}</span>}
          </div>
        ) : null}
        {!khoaGemini.trim() && !(giongMay?.sanSang && !giongMay.dangLam) && (
          <label className="mt-1 flex items-start gap-2 text-[11px]">
            <input
              type="checkbox"
              checked={giongNhe}
              onChange={(e) => {
                const v = e.currentTarget.checked;
                setGiongNhe(v);
                try {
                  localStorage.setItem("nts-giong-nhe", v ? "1" : "0");
                } catch {
                  /* bỏ qua */
                }
              }}
            />
            <span>
              Giọng nhẹ đọc ngay trong trình duyệt (miễn phí, tải khoảng 80 MB lần đầu)
              <span className="block text-[9px] text-fg-3">{GIAY_PHEP_GIONG_NHE}</span>
            </span>
          </label>
        )}
      </div>

      <details className="rounded-[7px] border border-border p-2 text-[10px] text-fg-3">
        <summary className="cursor-pointer">Kênh của tôi (hỏi một lần, lần sau tự dùng lại)</summary>
        <div className="mt-2 space-y-1.5">
          <label className="block">
            <span className={nhan}>Tên kênh (hiện ở đầu và cuối phim)</span>
            <input className={oNhap} value={mau.ten} onChange={(e) => doiMau({ ten: e.currentTarget.value })} />
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={mau.phuDe} onChange={(e) => doiMau({ phuDe: e.currentTarget.checked })} /> Phụ đề
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={mau.chuThichNguon} onChange={(e) => doiMau({ chuThichNguon: e.currentTarget.checked })} /> Ghi nguồn ở góc hình
            <span className="text-fg-3">(ảnh CC BY bắt buộc ghi)</span>
          </label>
          <label className="flex items-center gap-2">
            Màu nhấn <input type="color" value={mau.mauChinh} onChange={(e) => doiMau({ mauChinh: e.currentTarget.value })} />
          </label>
          <label className="block">
            <span className={nhan}>Cách đọc riêng (mỗi dòng: chữ viết = chữ đọc)</span>
            <textarea
              className="h-16 w-full rounded-[7px] border border-border bg-bg-1 p-2 text-[11px] text-fg-2 outline-none focus:border-accent"
              placeholder={"Ê Đê = Ê-đê\nWHO = Tổ chức Y tế Thế giới"}
              value={tuDien}
              onChange={(e) => {
                const v = e.currentTarget.value;
                setTuDien(v);
                const ds = v
                  .split("\n")
                  .map((d) => d.split("="))
                  .filter((d) => d.length === 2 && d[0].trim() && d[1].trim())
                  .map((d) => [d[0].trim(), d[1].trim()]);
                try {
                  localStorage.setItem("nts-tu-dien-doc", JSON.stringify(ds));
                } catch {
                  /* trình duyệt chặn lưu: vẫn dùng trong phiên */
                }
              }}
            />
          </label>
        </div>
      </details>

      {ban ? (
        <div className="space-y-1.5">
          <div className="text-[11px] text-fg-2">{ban}</div>
          <Button type="button" variant="outline" className="h-8 w-full text-[12px]" onClick={() => dung.current?.abort()}>
            Dừng
          </Button>
        </div>
      ) : (
        <Button type="button" className="h-9 w-full text-[13px] font-semibold" disabled={!vao.trim()} onClick={() => void dungPhim()}>
          Dựng phim
        </Button>
      )}

      <div ref={hopBao} />
      {loi && <div className="rounded-[7px] border border-red-500/30 bg-red-500/10 p-2 text-[11px] text-red-300">{loi}</div>}

      {hetLuot && (
        <div className="space-y-1.5 rounded-[7px] border border-amber-500/30 bg-amber-500/10 p-2 text-[11px] text-fg-2">
          <div>Hôm nay bạn đã dùng hết {hetLuot.mienPhi + hetLuot.thuong} lượt AI viết kịch bản. Dán sẵn kịch bản vẫn dựng được, không tốn lượt.</div>
          <div className="grid grid-cols-2 gap-2">
            <Button
              type="button"
              variant="outline"
              className="h-8 text-[12px]"
              disabled={!hetLuot.coQuangCao || hetLuot.thuongCon <= 0}
              title={!hetLuot.coQuangCao ? "Sắp có" : hetLuot.thuongCon <= 0 ? "Hôm nay đã nhận đủ lượt thưởng" : ""}
              onClick={() => window.open(trangXemQuangCao(), "_blank", "noopener")}
            >
              Xem quảng cáo, thêm lượt
            </Button>
            <Button type="button" className="h-8 text-[12px]" onClick={() => window.open(trangPro(), "_blank", "noopener")}>
              Nâng Pro
            </Button>
          </div>
          <label className="flex items-center gap-2 text-[10px] text-fg-3">
            Đã có khóa Pro
            <input className={oNhap} value={oPro} onChange={(e) => setOPro(e.currentTarget.value)} />
            <Button
              type="button"
              variant="outline"
              className="h-8 text-[11px]"
              disabled={!oPro.trim()}
              onClick={() => {
                datKhoaPro(oPro);
                void layLuot().then((l) => {
                  if (!l) return;
                  setLuot(l);
                  if (l.pro) {
                    setHetLuot(null);
                    toast.success("Đã bật Pro", "Bấm Dựng phim lại.");
                  } else toast.error("Khóa Pro không đúng hoặc đã hết hạn", "");
                });
              }}
            >
              Dùng
            </Button>
          </label>
        </div>
      )}

      {kq && (
        <div className="space-y-1.5 rounded-[7px] border border-border p-2 text-[10px] text-fg-3">
          <div className="text-[11px] text-fg-2">
            {kq.kb.tieuDe}: {kq.kb.canh.length} cảnh, {Math.round(kq.giay)} giây. Xem lại rồi bấm Xuất phim (muốn sửa thì sửa trên dòng thời gian trước).
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              type="button"
              className="h-8 text-[12px]"
              disabled={!!xuat}
              onClick={async () => {
                setXuat({ phan: 0, buoc: "" });
                try {
                  const tep = await xuatPhim(kq.kb.tieuDe, (t) => setXuat(t), laBanMayTinh());
                  if (tep) {
                    setTepXuat(tep);
                    const cach = await chiaSeHoacTai(tep);
                    toast.success("Đã xuất phim", cach === "tai" ? "Phim đã tải về máy." : "Chọn nơi đăng hoặc Lưu video.");
                  } else toast.success("Đã xuất phim", "Phim đã lưu vào chỗ bạn chọn.");
                } catch (e) {
                  if ((e as Error)?.name !== "AbortError") toast.error("Xuất phim không thành", (e as Error)?.message ?? "");
                } finally {
                  setXuat(null);
                }
              }}
            >
              {xuat ? `Đang xuất ${Math.round(xuat.phan * 100)}%` : "Xuất phim"}
            </Button>
            {tepXuat && !xuat && (
              <Button type="button" variant="outline" className="h-8 text-[12px]" onClick={() => void chiaSeHoacTai(tepXuat)}>
                Chia sẻ / Lưu lại
              </Button>
            )}
          </div>
          {xuat && (
            <div className="h-1.5 w-full overflow-hidden rounded bg-bg-1">
              <div className="h-full bg-accent transition-all" style={{ width: `${Math.round(xuat.phan * 100)}%` }} />
            </div>
          )}
          {kq.kb.nguon === "de-tai" && <div className="text-amber-300">Kịch bản do AI viết: soát lại tên, năm, số liệu trước khi đăng.</div>}
          {kq.nguon && (
            <>
              <span className="block">Nguồn hình (dán vào mô tả phim):</span>
              <textarea readOnly value={kq.nguon} rows={4} className="w-full rounded-[7px] border border-border bg-bg-1 p-1.5 text-[10px] text-fg-2" />
              <Button type="button" variant="outline" className="h-7 text-[11px]" onClick={() => void navigator.clipboard?.writeText(kq.nguon)}>
                Chép nguồn hình
              </Button>
            </>
          )}
        </div>
      )}
    </Card>
  );
};

/** Khóa kho ảnh người dùng đã dán ở thẻ Đề tài (Pexels, Pixabay); không có thì chỉ dùng kho không cần khóa. */
function khoaKho(k: string): string {
  return doc(k).trim();
}
