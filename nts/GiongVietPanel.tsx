// Ô "Giọng đọc tiếng Việt" trong mục Âm thanh > Văn bản thành giọng nói.
// Mã riêng của Nguyen Toan Studio (NTS Dựng Phim), không thuộc OpenReel.
import React, { useEffect, useMemo, useRef, useState } from "react";
import { Button, Card, Textarea } from "@openreel/ui";
import { useProjectStore } from "../stores/project-store";
import { useTimelineStore } from "../stores/timeline-store";
import { toast } from "../stores/notification-store";
import {
  GIONG,
  KIEU_DOC,
  VUNG,
  canBangDong,
  taoGiongViet,
  taoSrt,
  tachCau,
  uocGiay,
  type KetQuaGiong,
} from "./giong-viet";
import { KHOA_MAY, chonTepKhoa, docKhoaDaLuu, laBanMayTinh, moTaNguon, timKhoa } from "./khoa-gemini";

const CAI_DAT = "nts-giong-cai-dat";


interface CaiDat {
  giong: string;
  vung: string;
  kieu: string;
  phuDe: boolean;
  chuMoiDong: number;
}

const MAC_DINH: CaiDat = { giong: "Kore", vung: "bac", kieu: "ban-tin", phuDe: true, chuMoiDong: 7 };

function docCaiDat(): CaiDat {
  try {
    return { ...MAC_DINH, ...(JSON.parse(localStorage.getItem(CAI_DAT) ?? "{}") as Partial<CaiDat>) };
  } catch {
    return MAC_DINH;
  }
}

function taiXuong(blob: Blob, ten: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = ten;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

const oChon =
  "h-8 w-full min-w-0 rounded-[7px] border border-border bg-bg-1 px-2 text-[12px] text-fg-2 outline-none focus:border-accent";
const nhan = "block text-[11px] font-medium text-text-secondary mb-1";

export const GiongVietPanel: React.FC = () => {
  const [khoa, setKhoa] = useState(docKhoaDaLuu);
  const [nguonKhoa, setNguonKhoa] = useState(() => (docKhoaDaLuu() ? "may" : ""));
  const [nhapKhoa, setNhapKhoa] = useState("");
  const [doiKhoa, setDoiKhoa] = useState(false);
  const [vanBan, setVanBan] = useState("");
  const [cd, setCd] = useState<CaiDat>(docCaiDat);
  const [dangTao, setDangTao] = useState(false);
  const [tinh, setTinh] = useState("");
  const [loi, setLoi] = useState("");
  const [kq, setKq] = useState<KetQuaGiong | null>(null);
  const [dangDua, setDangDua] = useState(false);
  const dung = useRef<AbortController | null>(null);

  const url = useMemo(() => (kq ? URL.createObjectURL(kq.wav) : ""), [kq]);
  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);
  useEffect(() => () => dung.current?.abort(), []);
  // Bản máy tính: chưa dán khóa thì tự đọc tệp khóa có sẵn trên ổ đĩa
  useEffect(() => {
    if (khoa) return;
    let huy = false;
    void timKhoa().then((r) => {
      if (!huy && r.khoa) {
        setKhoa(r.khoa);
        setNguonKhoa(r.nguon);
      }
    });
    return () => {
      huy = true;
    };
  }, [khoa]);
  const chonTep = async () => {
    const r = await chonTepKhoa();
    if (r.khoa) {
      setKhoa(r.khoa);
      setNguonKhoa(r.nguon);
      setDoiKhoa(false);
    }
  };
  useEffect(() => {
    try {
      localStorage.setItem(CAI_DAT, JSON.stringify(cd));
    } catch {
      // Không lưu được cài đặt thì vẫn dùng trong phiên này
    }
  }, [cd]);

  const soCau = tachCau(vanBan).length;
  const uoc = Math.round(uocGiay(vanBan));

  const luuKhoa = () => {
    const k = nhapKhoa.trim();
    if (!k) return;
    try {
      localStorage.setItem(KHOA_MAY, k);
    } catch {
      // Trình duyệt chặn lưu: khóa chỉ dùng trong phiên này
    }
    setKhoa(k);
    setNguonKhoa("may");
    setNhapKhoa("");
    setDoiKhoa(false);
  };

  const tao = async () => {
    setLoi("");
    setKq(null);
    setDangTao(true);
    const ac = new AbortController();
    dung.current = ac;
    try {
      const ra = await taoGiongViet({
        khoa,
        vanBan,
        giong: cd.giong,
        vung: cd.vung,
        kieu: cd.kieu,
        signal: ac.signal,
        baoTinh: setTinh,
      });
      setKq(ra);
    } catch (e) {
      if ((e as Error).name !== "AbortError") setLoi((e as Error).message);
    } finally {
      setDangTao(false);
      setTinh("");
      dung.current = null;
    }
  };

  const duaVao = async () => {
    if (!kq) return;
    setDangDua(true);
    setLoi("");
    try {
      const batDau = Math.max(0, useTimelineStore.getState().playheadPosition ?? 0);
      const ten = `giong-doc_${cd.giong}_${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}.wav`;
      const { importMedia, addClipToNewTrack, importSRT } = useProjectStore.getState();
      const nhapVao = await importMedia(new File([kq.wav], ten, { type: "audio/wav" }));
      if (!nhapVao.success || !nhapVao.actionId) {
        throw new Error(nhapVao.error?.message ?? "Không đưa được giọng đọc vào thư viện.");
      }
      const them = await addClipToNewTrack(nhapVao.actionId, batDau);
      if (!them.success) throw new Error(them.error?.message ?? "Không đặt được giọng đọc lên dòng thời gian.");
      if (cd.phuDe) {
        const pd = await importSRT(taoSrt(canBangDong(kq.cau, cd.chuMoiDong), batDau), { maxWordsPerLine: cd.chuMoiDong });
        if (!pd.success) throw new Error(`Đã đặt giọng, nhưng chưa thêm được phụ đề: ${pd.errors.join("; ")}`);
      }
      toast.success("Đã đưa giọng đọc vào phim", cd.phuDe ? `Kèm ${kq.cau.length} dòng phụ đề.` : undefined);
    } catch (e) {
      setLoi((e as Error).message);
    } finally {
      setDangDua(false);
    }
  };

  return (
    <Card className="min-w-0 rounded-[7px] shadow-none bg-bg-1 text-fg p-2.5 border border-accent/40 space-y-2.5">
      <div>
        <span className="block text-[12px] font-bold text-fg">Giọng đọc tiếng Việt</span>
        <span className="block text-[10px] text-fg-3">
          Gemini đọc cả lời một lần, tự chia câu để làm phụ đề khớp giọng.
        </span>
      </div>

      {!khoa || doiKhoa ? (
        <div className="space-y-1.5 rounded-[7px] border border-amber-500/30 bg-status-warning/10 p-2">
          <span className="block text-[10px] text-amber-300">
            Cần khóa Gemini (miễn phí) lấy tại aistudio.google.com/apikey. Khóa chỉ lưu trên máy này và chỉ gửi tới Google.
          </span>
          <div className="flex gap-1.5">
            <input
              type="password"
              autoComplete="off"
              value={nhapKhoa}
              placeholder="Dán khóa Gemini"
              aria-label="Khóa Gemini"
              onChange={(e) => setNhapKhoa(e.currentTarget.value)}
              className={oChon}
            />
            <Button type="button" onClick={luuKhoa} disabled={!nhapKhoa.trim()} className="h-8 px-3 text-[11px] shrink-0">
              Lưu khóa
            </Button>
          </div>
          {laBanMayTinh() && (
            <button type="button" className="text-[10px] text-amber-200 underline hover:text-fg" onClick={() => void chonTep()}>
              Hoặc chọn tệp khóa trên máy (tệp .txt chỉ chứa khóa)
            </button>
          )}
        </div>
      ) : (
        <div className="flex items-center justify-between text-[10px] text-fg-3">
          <span className="min-w-0 truncate" title={moTaNguon(nguonKhoa)}>{moTaNguon(nguonKhoa) || "Đã có khóa Gemini."}</span>
          <button type="button" className="underline hover:text-fg" onClick={() => setDoiKhoa(true)}>
            Đổi khóa
          </button>
        </div>
      )}

      <label className="block">
        <span className={nhan}>Lời đọc (mỗi câu kết thúc bằng dấu chấm; xuống dòng để tách đoạn)</span>
        <Textarea
          value={vanBan}
          rows={6}
          maxLength={6000}
          placeholder="Năm 1288, quân Nguyên theo sông Bạch Đằng rút về nước…"
          aria-label="Lời đọc"
          onChange={(e) => setVanBan(e.currentTarget.value)}
          className="w-full min-h-[7rem] resize-y rounded-[7px] border border-border bg-bg-1 px-2.5 py-1.5 text-[13px] leading-5 text-fg-2 outline-none focus:border-accent"
        />
        <span className="block text-[10px] text-fg-3 mt-1">
          {soCau} câu · khoảng {uoc} giây
        </span>
      </label>

      <div className="grid grid-cols-2 gap-2">
        <label className="block col-span-2">
          <span className={nhan}>Giọng</span>
          <select className={oChon} value={cd.giong} onChange={(e) => setCd({ ...cd, giong: e.currentTarget.value })}>
            {GIONG.map((g) => (
              <option key={g.id} value={g.id}>{g.ten}</option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className={nhan}>Vùng miền</span>
          <select className={oChon} value={cd.vung} onChange={(e) => setCd({ ...cd, vung: e.currentTarget.value })}>
            {VUNG.map((g) => (
              <option key={g.id} value={g.id}>{g.ten}</option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className={nhan}>Kiểu đọc</span>
          <select className={oChon} value={cd.kieu} onChange={(e) => setCd({ ...cd, kieu: e.currentTarget.value })}>
            {KIEU_DOC.map((g) => (
              <option key={g.id} value={g.id}>{g.ten}</option>
            ))}
          </select>
        </label>
      </div>

      <div className="flex items-center justify-between gap-2 text-[11px] text-fg-2">
        <label className="flex items-center gap-1.5">
          <input type="checkbox" checked={cd.phuDe} onChange={(e) => setCd({ ...cd, phuDe: e.currentTarget.checked })} />
          Kèm phụ đề
        </label>
        <label className="flex items-center gap-1.5">
          Chữ mỗi dòng
          <input
            type="number"
            min={3}
            max={14}
            value={cd.chuMoiDong}
            disabled={!cd.phuDe}
            onChange={(e) => setCd({ ...cd, chuMoiDong: Math.max(3, Math.min(14, Number(e.currentTarget.value) || 7)) })}
            className="h-7 w-14 rounded-[7px] border border-border bg-bg-1 px-1.5 text-[12px]"
          />
        </label>
      </div>

      {dangTao ? (
        <div className="flex gap-1.5">
          <div className="flex-1 text-[11px] text-fg-2 self-center">{tinh || "Đang tạo…"}</div>
          <Button type="button" variant="secondary" className="h-8 px-3 text-[11px]" onClick={() => dung.current?.abort()}>
            Dừng
          </Button>
        </div>
      ) : (
        <Button type="button" className="h-8 w-full text-[12px]" disabled={!khoa || !soCau} onClick={() => void tao()}>
          Tạo giọng đọc
        </Button>
      )}

      {loi && <div className="rounded-[7px] border border-red-500/30 bg-status-error/10 p-2 text-[10px] text-red-400">{loi}</div>}

      {kq && (
        <div className="space-y-1.5 rounded-[7px] border border-border p-2">
          <audio controls src={url} className="w-full h-8" />
          <span className="block text-[10px] text-fg-3">
            {kq.thoiLuong.toFixed(1)} giây · {kq.soCau} câu · {kq.cau.length} dòng phụ đề · mẫu {kq.mau}
          </span>
          {kq.canhBao && <span className="block text-[10px] text-amber-300">{kq.canhBao}</span>}
          <Button type="button" className="h-8 w-full text-[12px]" disabled={dangDua} onClick={() => void duaVao()}>
            {dangDua ? "Đang đưa vào…" : cd.phuDe ? "Đưa giọng và phụ đề vào phim" : "Đưa giọng vào phim"}
          </Button>
          <div className="flex gap-1.5">
            <Button type="button" variant="secondary" className="h-7 flex-1 text-[10px]" onClick={() => taiXuong(kq.wav, "giong-doc.wav")}>
              Tải giọng (WAV)
            </Button>
            <Button
              type="button"
              variant="secondary"
              className="h-7 flex-1 text-[10px]"
              onClick={() => taiXuong(new Blob([taoSrt(canBangDong(kq.cau, cd.chuMoiDong))], { type: "application/x-subrip" }), "phu-de.srt")}
            >
              Tải phụ đề (SRT)
            </Button>
          </div>
        </div>
      )}
    </Card>
  );
};
