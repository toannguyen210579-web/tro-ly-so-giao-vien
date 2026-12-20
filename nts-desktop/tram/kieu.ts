// Kiểu dữ liệu chung của Trạm cảnh AI (phần máy tính của NTS Dựng Phim). Mã riêng của Nguyen Toan Studio.
// Bản sao kiểu cho giao diện nằm ở nts/tram-ai.ts: sửa ở đây thì sửa cả bên đó.

/** Các trạm. Trạm gọi máy (modal, kaggle, zerogpu, anh-song) do app tự chạy; trạm trình duyệt
 *  (flow, firefly, fal, vids, colab, khac) thì người hoặc xưởng làm trên trình duyệt, app nhặt video tải về. */
export const TRAM_MAY = ["modal", "kaggle", "zerogpu", "anh-song"] as const;
export const TRAM_TAI_VE = ["flow", "firefly", "fal", "vids", "colab", "khac"] as const;
export type TramMay = (typeof TRAM_MAY)[number];
export type TramTaiVe = (typeof TRAM_TAI_VE)[number];
export type TramId = TramMay | TramTaiVe;
export const MOI_TRAM: readonly TramId[] = [...TRAM_MAY, ...TRAM_TAI_VE];

export const TEN_TRAM: Record<TramId, string> = {
  modal: "Modal (Wan 2.2 A14B)",
  kaggle: "Kaggle (FastWan)",
  zerogpu: "Hugging Face ZeroGPU",
  "anh-song": "Ảnh sống",
  flow: "Google Flow",
  firefly: "Adobe Firefly",
  fal: "fal H3 Max",
  vids: "Google Vids",
  colab: "Colab",
  khac: "Nguồn khác",
};

/** Giấy phép, mô hình ghi kèm mỗi video (để soát quyền dùng). */
export const MO_HINH_TRAM: Record<TramId, string> = {
  modal: "Wan 2.2 I2V A14B (Apache 2.0) chạy trên Modal",
  kaggle: "FastWan 2.2 TI2V 5B (Apache 2.0) chạy trên Kaggle",
  zerogpu: "Wan 2.2 I2V 14B Lightning (Apache 2.0), Space Hugging Face",
  "anh-song": "Ảnh tĩnh + chuyển động máy quay theo chiều sâu (MiDaS, MIT)",
  flow: "Google Flow (Veo)",
  firefly: "Adobe Firefly",
  fal: "fal MiniMax H3 Max (Commercial use)",
  vids: "Google Vids",
  colab: "Colab (Wan 2.2)",
  khac: "",
};

/** cho: chờ trạm máy chạy; dang: đang chạy; cho-tai: chờ video tải về từ trạm trình duyệt;
 *  xong: có video; loi: hỏng hết các trạm; bo: bỏ. */
export type TrangThai = "cho" | "dang" | "cho-tai" | "xong" | "loi" | "bo";

/** Kết quả Claude soát lịch sử một video (6 khung trải đều). */
export interface SoatClaude {
  dat: boolean;
  muc: Record<string, { dat?: boolean; ghi_chu?: string }>;
  khungLoi: number[];
  dungDuocDenGiay: number | null;
  tomTat: string;
  luc: string;
  moHinh: string;
}

export interface KetQua {
  /** Đường dẫn đầy đủ của video trong kho. */
  tep: string;
  tram: TramId;
  moHinh: string;
  giay: number;
  rong: number;
  cao: number;
  fps?: number;
  byte?: number;
  coTieng?: boolean;
  /** Giờ sửa tệp (mili giây). */
  sua?: number;
  /** Tấm ghép 4 khung (jpg) để soát. */
  tamGhep?: string;
  /** Thời điểm nhận (ISO). */
  luc: string;
  /** Tên tệp gốc (tệp tải về) để khỏi nhận trùng. */
  nguon?: string;
  ghiChu?: string;
  /** Claude soát (tự động khi có khóa Claude API). */
  soat?: SoatClaude;
  /** Tấm ghép 6 khung Claude đã xem. */
  tamGhep6?: string;
}

export interface TuyChon {
  /** Modal: "nhanh" (Lightning, 6 bước) hoặc "day-du" (40 bước). */
  che_do?: string;
  steps?: number;
  guidance?: number;
  guidance_2?: number;
  w?: number;
  h?: number;
  frames?: number;
  fps?: number;
  /** Ảnh sống: day | lia | day_lia; huong 1/-1; suong 0–1; lua, bui. */
  kieu?: string;
  huong?: number;
  suong?: number;
  lua?: boolean;
  bui?: boolean;
  [k: string]: unknown;
}

export interface CanhAi {
  id: string;
  phim: string;
  moTa?: string;
  /** Câu lệnh tiếng Anh đã soát lịch sử. */
  prompt: string;
  /** Danh sách cấm (negative prompt). */
  neg?: string;
  /** Ảnh khung đầu đã soát (đường dẫn trong kho). */
  anh?: string;
  giay: number;
  seed?: number;
  tram: TramId;
  duPhong: TramId[];
  trangThai: TrangThai;
  lanThu: number;
  tuyChon?: TuyChon;
  ketQua: KetQua[];
  /** Video đã chọn để dựng (đường dẫn); trống thì lấy kết quả mới nhất. */
  chon?: string;
  loi?: string;
  nhatKy: string[];
  taoLuc: string;
  capNhat: string;
  nguonPhieu?: string;
}

export interface TrangThaiTram {
  id: TramId;
  ten: string;
  /** Đã nối (có mã, đăng nhập) chưa; trạm tải về và ảnh sống luôn sẵn. */
  daNoi: boolean;
  tamDung: boolean;
  /** Một dòng tình trạng cho người xem. */
  moTa: string;
  /** Đường dẫn cần mở trên trình duyệt để nối (Modal, Kaggle), nếu đang chờ bấm. */
  choBam?: string;
  dangChay: number;
  loiGanNhat?: string;
}

/** Trợ lý Claude, trạm giọng, thư mục việc (20/12/2026). */
export interface TroLy {
  claudeNoi: boolean;
  claudeMoTa: string;
  claudeLoi?: string;
  giongMoTa: string;
  giongLoi?: string;
  toMauMoTa?: string;
  toMauLoi?: string;
  viecCho: number;
  thuMucViec: string;
  tuSoat: boolean;
}

export interface AnhChup {
  kho: string;
  taiVe: string[];
  tram: TrangThaiTram[];
  canh: CanhAi[];
  troLy?: TroLy;
}
