#!/usr/bin/env python3
"""Áp các thay đổi của Nguyen Toan Studio lên mã OpenReel Video (giấy phép MIT).

Chạy: python3 ap_dung.py <thư mục mã OpenReel>
Mỗi thay đổi kiểm tra chuỗi gốc có đúng một lần; không khớp thì dừng với lỗi
(để biết bản OpenReel đã đổi, không âm thầm bỏ qua).
"""
import json, os, pathlib, re, shutil, sys

UP = pathlib.Path(sys.argv[1]).resolve()
# Bản thử app bản công cộng (NTS_BAN_THU=1): tên khác, cài song song, không đụng việc của xưởng (22/12/2026).
BAN_THU = os.environ.get("NTS_BAN_THU") == "1"
TEN = "NTS Dựng Phim Thử" if BAN_THU else "NTS Dựng Phim"
TEN_DAI = f"{TEN} · Nguyen Toan Studio"
DUOI = "-Thu" if BAN_THU else ""


def sua(rel, cu, moi, so_lan=1):
    p = UP / rel
    s = p.read_text(encoding="utf-8")
    n = s.count(cu)
    if n != so_lan:
        sys.exit(f"LỖI {rel}: tìm thấy {n} lần, cần {so_lan}: {cu[:70]!r}")
    p.write_text(s.replace(cu, moi), encoding="utf-8")
    print("đã sửa", rel)


web = "apps/web"

# 1. Tên trên thẻ trình duyệt, màn hình chào, trang chia sẻ
sua(f"{web}/index.html", "<title>OpenReel Video - Professional Video Editor</title>", f"<title>{TEN_DAI}</title>")
sua(f"{web}/src/components/welcome/WelcomeScreen.tsx", "                  Open Reel Video\n", f"                  {TEN}\n")
sua(f"{web}/src/pages/SharePage.tsx", '<a href="#/editor">Open Reel Video</a>', f'<a href="#/editor">{TEN}</a>')
# Tên hãng ở góc trên bên trái trình dựng
sua(f"{web}/src/components/editor/Toolbar.tsx", 'icons/editor-reel.svg`} alt="" />OpenReel', f'icons/editor-reel.svg`}} alt="" />{TEN}')
# Sau mỗi lần cập nhật, tab đang mở có thể còn trỏ tới tệp cũ đã bị thay: tự tải lại trang một lần
sua(f"{web}/index.html", "  </head>", '''    <script>
      window.addEventListener("vite:preloadError", function (e) {
        try {
          if (sessionStorage.getItem("nts-tai-lai")) return;
          sessionStorage.setItem("nts-tai-lai", "1");
        } catch (_) {}
        e.preventDefault();
        location.reload();
      });
    </script>
  </head>''')

# 2. Tệp manifest (cài như ứng dụng)
mp = UP / web / "public/manifest.json"
m = json.loads(mp.read_text(encoding="utf-8"))
m["name"], m["short_name"] = TEN_DAI, TEN
m["description"] = "Dựng phim ngay trên trình duyệt: dòng thời gian, chữ động, phụ đề, xuất MP4. Dựa trên OpenReel Video (MIT)."
m["lang"] = "vi"
mp.write_text(json.dumps(m, ensure_ascii=False, indent=2), encoding="utf-8")
print("đã sửa manifest.json")

# 3. Tắt mọi dịch vụ đám mây của OpenReel (chia sẻ, đồng bộ): không gửi dữ liệu người dùng ra máy chủ ngoài
sua(f"{web}/src/config/api-endpoints.ts", '  : "https://api.openreel.video";', '  : "/khong-dung-dich-vu-ngoai";')
sua(f"{web}/src/config/api-endpoints.ts", 'isDev ? OPENREEL_CLOUD_URL : "https://openreel-3pq.pages.dev/api";', 'isDev ? OPENREEL_CLOUD_URL : "/khong-dung-dich-vu-ngoai";')
# PostHog chỉ bật khi có khóa VITE_PUBLIC_POSTHOG_*; máy đóng gói không đặt khóa này. Chặn thêm cho chắc.
sua(f"{web}/src/hooks/useAnalytics.ts", "const analyticsKey = import.meta.env.VITE_PUBLIC_POSTHOG_KEY;", "const analyticsKey = undefined as string | undefined;")

# 4. Tiếng Việt là ngôn ngữ mặc định khi máy không khai báo ngôn ngữ nào có trong app
sua("packages/i18n/src/index.ts", '    if (match) return match;\n  }\n  return "en";', '    if (match) return match;\n  }\n  return "vi";')
sua("packages/i18n/src/index.ts", 'let snapshot: LanguageSnapshot = { preference: "system", locale: "en" };', 'let snapshot: LanguageSnapshot = { preference: "system", locale: "vi" };')
# Chưa chọn ngôn ngữ thì dùng tiếng Việt (không theo ngôn ngữ máy); người dùng vẫn đổi được trong Cài đặt
sua("packages/i18n/src/index.ts", '  const preference: LanguagePreference = saved ?? "system";', '  const preference: LanguagePreference = saved ?? "vi";')

# 5. Trong bản dịch tiếng Việt, gọi đúng tên app (chỉ sửa phần dịch, giữ nguyên khóa tiếng Anh)
vp = UP / "packages/i18n/src/vi.json"
v = json.loads(vp.read_text(encoding="utf-8"))
dem = 0
for k, val in v.items():
    if isinstance(val, str) and re.search(r"Open ?Reel", val):
        v[k] = re.sub(r"Open ?Reel( Video)?", TEN, val)
        dem += 1
vp.write_text(json.dumps(v, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
print(f"đã sửa vi.json: {dem} câu")

# 6. Định tuyến: dùng chế độ một trang của Cloudflare Workers thay cho _redirects kiểu Pages
(UP / web / "public/_redirects").unlink()
print("đã bỏ public/_redirects")

# 7. Giữ thông báo bản quyền MIT của OpenReel trong bản phát hành
shutil.copy(UP / "LICENSE", UP / web / "public/giay-phep-openreel.txt")
(UP / web / "public/nguon-goc.txt").write_text(
    f"{TEN} do Nguyen Toan Studio phát triển trên nền OpenReel Video\n"
    "(https://github.com/Augani/openreel-video), giấy phép MIT, xem giay-phep-openreel.txt.\n",
    encoding="utf-8")
print("đã thêm giấy phép")

# 8. Giọng đọc tiếng Việt (Gemini) và phụ đề khớp giọng: mã riêng trong thư mục nts/
GOC = pathlib.Path(__file__).resolve().parent
shutil.copytree(GOC / "nts", UP / web / "src/nts", dirs_exist_ok=True)
print("đã chép nts/:", sorted(str(p.relative_to(GOC / "nts")) for p in (GOC / "nts").rglob("*") if p.is_file()))
# Tệp tĩnh của phần riêng (bản đồ, phông chữ OFL) phục vụ ở /nts/
shutil.copytree(GOC / "nts-public", UP / web / "public/nts", dirs_exist_ok=True)
print("đã chép nts-public/ vào public/nts/")
tts = f"{web}/src/components/editor/inspector/TextToSpeechPanel.tsx"
sua(tts, 'import { useT } from "@openreel/i18n/react";\n',
    'import { useT } from "@openreel/i18n/react";\nimport { GiongVietPanel } from "../../../nts/GiongVietPanel";\n')
sua(tts, '      <audio ref={audioRef as React.RefObject<HTMLAudioElement>} onEnded={handleAudioEnded} className="hidden" />\n',
    '      <audio ref={audioRef as React.RefObject<HTMLAudioElement>} onEnded={handleAudioEnded} className="hidden" />\n\n      <GiongVietPanel />\n')
# Phụ đề tự động (Whisper trên máy) mặc định nghe tiếng Việt
sua(f"{web}/src/components/editor/WorkspaceTextPanel.tsx", 'const [language, setLanguage] = useState("en");', 'const [language, setLanguage] = useState("vi");')
sua(f"{web}/src/components/editor/inspector/useAutoCaptions.ts", 'initialLanguage = "en",', 'initialLanguage = "vi",')
# 9. Thẻ "Bản đồ" (bản đồ trận đánh) trong mục Tạo
gp = f"{web}/src/components/editor/WorkspaceGeneratePanel.tsx"
sua(gp, 'import { translateNow } from "@openreel/i18n/translate";\n',
    'import { translateNow } from "@openreel/i18n/translate";\nimport { BanDoPanel } from "../../nts/BanDoPanel";\nimport { DungTuDongPanel } from "../../nts/DungTuDongPanel";\nimport { PhimDeTaiPanel } from "../../nts/PhimDeTaiPanel";\nimport { TramAiPanel } from "../../nts/TramAiPanel";\n')
# hai thẻ của mình đứng đầu hàng thẻ (hàng thẻ hẹp, thẻ cuối hay bị khuất)
sua(gp, '        options={[\n          { value: "image", label: "Image" },',
    '        options={[\n          { value: "tudong", label: "Dựng tự động" },\n'
    # bản thử (bản công cộng): không có thẻ Đề tài (công cụ cũ của xưởng, trùng việc với Dựng tự động) và Trạm AI của xưởng
    + ('' if BAN_THU else '          { value: "detai", label: "Đề tài" },\n          { value: "tram", label: "Trạm AI" },\n')
    + '          { value: "bando", label: "Bản đồ" },\n          { value: "image", label: "Image" },')
# mở mục Tạo AI là thấy ngay thẻ Đề tài
sua(gp, '  const [tab, setTab] = useState("image");', '  const [tab, setTab] = useState("tudong");')
sua(gp, '          {tab === "voice" ? (\n            <TextToSpeechPanel />',
    '          {tab === "tudong" ? (\n            <DungTuDongPanel />\n          ) : tab === "detai" ? (\n            <PhimDeTaiPanel />\n          ) : tab === "tram" ? (\n            <TramAiPanel />\n          ) : tab === "bando" ? (\n            <BanDoPanel />\n          ) : tab === "voice" ? (\n            <TextToSpeechPanel />')
# 10. Bản chạy trên máy tính (Electron, thư mục apps/desktop của OpenReel): tên, biểu tượng, tắt tự cập nhật
#     và tắt gửi báo lỗi về máy chủ OpenReel. Không ảnh hưởng bản trang web.
dk = "apps/desktop"
if (UP / dk).is_dir():
    sua(f"{dk}/electron-builder.yml", "appId: video.openreel.desktop", "appId: vn.nguyentoanstudio.dungphim" + (".thu" if BAN_THU else ""))
    sua(f"{dk}/electron-builder.yml", "productName: OpenReel\n", f"productName: {TEN}\nexecutableName: NTS-Dung-Phim{DUOI}\n"
        # Tên gói trong bản đóng gói: thư mục cài và thư mục dữ liệu mang tên mình (không còn @openreel/desktop)
        f"extraMetadata:\n  name: nts-dung-phim{DUOI.lower()}\n  productName: {TEN}\n")
    sua(f"{dk}/electron-builder.yml", "artifactName: ${productName}-${version}-${arch}.${ext}",
        "artifactName: NTS-Dung-Phim" + DUOI + "-${version}-${arch}.${ext}")
    sua(f"{dk}/electron-builder.yml",
        "publish:\n  provider: generic\n  url: https://github.com/Augani/openreel-video/releases/latest/download\n  channel: latest\n",
        "publish: null\n")
    # Cài một chạm cho riêng người dùng (không hỏi quyền quản trị), tạo lối tắt trên màn hình
    sua(f"{dk}/electron-builder.yml", "win:\n  icon: build/icon.png\n",
        "nsis:\n  oneClick: true\n  perMachine: false\n  createDesktopShortcut: always\n  shortcutName: " + TEN + "\nwin:\n  icon: build/icon.png\n")
    pj = UP / dk / "package.json"
    j = json.loads(pj.read_text(encoding="utf-8"))
    j["version"] = (GOC_VERSION := (pathlib.Path(__file__).resolve().parent / "nts-desktop/PHIEN_BAN").read_text().strip())
    j["description"] = f"{TEN}: dựng phim trên máy tính, dựa trên OpenReel Video (MIT)"
    j["author"] = {"name": "Nguyen Toan Studio", "email": "contact@nguyentoanstudio.com"}
    j["homepage"] = "https://nguyentoanstudio.com"
    pj.write_text(json.dumps(j, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print("đã sửa apps/desktop/package.json, phiên bản", GOC_VERSION)
    shutil.copy(pathlib.Path(__file__).resolve().parent / "nts-desktop/icon.png", UP / dk / "build/icon.png")
    print("đã thay biểu tượng")
    # Không tự tải bản cập nhật của OpenReel đè lên app của mình
    sua(f"{dk}/src/main/updater.ts", "  if (!app.isPackaged) return;\n  // Called once per window shown",
        "  if (!app.isPackaged || process.env.NTS_CAP_NHAT !== \"1\") return;\n  // Called once per window shown")
    # Không gửi báo lỗi (kèm thông tin máy) về api.openreel.video
    sua(f"{dk}/src/main/crash-reporter.ts", "async function send(report: CrashReportInput): Promise<void> {\n",
        "async function send(report: CrashReportInput): Promise<void> {\n  if (!process.env.OPENREEL_CRASH_ENDPOINT) return;\n")
    sua(f"{dk}/src/preload/index.ts", 'publicOrigin: "https://openreel-3pq.pages.dev",',
        'publicOrigin: "https://dung-phim.toannguyen210579.workers.dev",')
# 11. Thư mục theo dõi để xuất (11/12/2026): lần đầu chạy trên máy có ổ D của xưởng phim thì tự đặt sẵn thư mục
#     D:\VIET NAM TIEU DIEM\APP NTS DUNG PHIM\hang-dung: thả tệp dự án .oreel vào là app tự xuất MP4 1080p vào hang-dung\xong.
#     Chỉ ghi khi chưa có tệp cấu hình thư mục theo dõi (không đè cấu hình người dùng đã đặt). Bản thử không đặt.
if (UP / dk).is_dir() and not BAN_THU:
    sua(f"{dk}/src/main/watch/ipc.ts",
        '  const userData = app.getPath("userData");\n  ledger = new Ledger(',
        r'''  const userData = app.getPath("userData");
  try {
    const cauHinh = path.join(userData, "watch-folders.json");
    const goc = "D:\\VIET NAM TIEU DIEM\\APP NTS DUNG PHIM";
    if (process.platform === "win32" && !fs.existsSync(cauHinh) && fs.existsSync(goc)) {
      const hang = path.join(goc, "hang-dung");
      fs.mkdirSync(path.join(hang, "xong"), { recursive: true });
      fs.mkdirSync(userData, { recursive: true });
      fs.writeFileSync(cauHinh, JSON.stringify({ version: 1, folders: [{ id: "nts-hang-dung", kind: "export", path: hang,
        paused: false, bin: "", createProxies: false, presetId: "1080p-high", outputDir: path.join(hang, "xong"),
        includeProjects: true, baselined: false, processExisting: false }] }, null, 2));
    }
  } catch {
    // Không đặt được thì người dùng vẫn tự thêm thư mục trong Cài đặt.
  }
  ledger = new Ledger(''')
# 12. Xuất phim khi cửa sổ app bị cửa sổ khác che (12/12/2026): thử phim 15 phút thấy app bị che thì xuất chậm khoảng 4 lần
#     (Windows báo cửa sổ bị che, Chromium ngừng vẽ trang). Tắt dò cửa sổ bị che và giảm nhịp nền để thư mục tự xuất chạy đủ tốc độ
#     cả khi người dùng đang làm việc khác hay thu nhỏ app.
if (UP / dk).is_dir():
    sua(f"{dk}/src/main/index.ts", "registerAppSchemePrivileges();\n",
        "registerAppSchemePrivileges();\n"
        "app.commandLine.appendSwitch(\"disable-features\", \"CalculateNativeWinOcclusion\");\n"
        "app.commandLine.appendSwitch(\"disable-renderer-backgrounding\");\n"
        "app.commandLine.appendSwitch(\"disable-background-timer-throttling\");\n"
        "app.commandLine.appendSwitch(\"disable-backgrounding-occluded-windows\");\n")
# 13. Trạm cảnh AI (13/12/2026): app tự lấy cảnh từ các trạm. Phần lõi (Electron) ở nts-desktop/tram/ chép vào
#     apps/desktop/src/main/nts-tram/: kho cảnh trên ổ D (canh-ai\), nhận phiếu việc của xưởng, nhặt video tải về
#     (Flow, Firefly, fal, Vids...), tự chạy Modal (Wan 2.2 A14B), Kaggle (FastWan), Hugging Face ZeroGPU, ảnh sống.
#     Thư viện Modal cho JavaScript cài riêng ở apps/desktop/nts-vendor (npm ci theo nts-desktop/tram-vendor) để không đổi
#     lockfile pnpm của OpenReel; tsup gói thẳng vào phần lõi. Giao diện: thẻ "Trạm AI" trong mục Tạo AI (nts/TramAiPanel.tsx).
if (UP / dk).is_dir():
    shutil.copytree(GOC / "nts-desktop/tram", UP / dk / "src/main/nts-tram", dirs_exist_ok=True)
    print("đã chép nts-desktop/tram vào", dk + "/src/main/nts-tram")
    if BAN_THU:
        (UP / dk / "src/main/nts-tram/ban-thu.ts").write_text("export const BAN_THU: boolean = true;\n", encoding="utf-8")
        print("bản thử: BAN_THU = true")
    sua(f"{dk}/src/main/index.ts",
        'import { registerWatchFoldersIpc, startWatchFolders, stopWatchFolders } from "./watch/ipc";\n',
        'import { registerWatchFoldersIpc, startWatchFolders, stopWatchFolders } from "./watch/ipc";\n'
        'import { batDauTramAi, dungTramAi } from "./nts-tram";\n')
    sua(f"{dk}/src/main/index.ts", "  setTimeout(() => startWatchFolders(), 1500);\n",
        "  setTimeout(() => startWatchFolders(), 1500);\n  setTimeout(() => batDauTramAi(), 3000);\n")
    sua(f"{dk}/src/main/index.ts", "  stopWatchFolders();\n", "  stopWatchFolders();\n  dungTramAi();\n")
    pl = UP / dk / "src/preload/index.ts"
    pl.write_text(pl.read_text(encoding="utf-8") + '''
// Trạm cảnh AI của NTS Dựng Phim (mã riêng Nguyen Toan Studio): thẻ "Trạm AI" gọi phần lõi qua các kênh nts-tram:*.
const NTS_TRAM_KENH = ["anh-chup", "chay-ngay", "noi", "ngat", "tam-dung", "anh-song-kieu", "them", "lenh", "doc-tep", "chon-tep", "mo-kho", "mo-link",
  "claude-khoa", "claude-ngat", "claude-tu-soat", "mo-viec", "giong-may-trang-thai", "giong-may-cai", "giong-may-doc"];
contextBridge.exposeInMainWorld("ntsTram", {
  goi: (kenh: string, du?: unknown) => {
    if (!NTS_TRAM_KENH.includes(kenh)) return Promise.reject(new Error("kênh lạ"));
    return ipcRenderer.invoke(`nts-tram:${kenh}`, du);
  },
  khiDoi: (fn: () => void) => {
    const h = () => fn();
    ipcRenderer.on("nts-tram:doi", h);
    return () => ipcRenderer.removeListener("nts-tram:doi", h);
  },
});
// Máy vẽ bản đồ ẩn (20/12/2026): cửa sổ ẩn #/nts-ban-do lấy việc, báo tiến độ, trả tệp MP4 cho phần lõi.
contextBridge.exposeInMainWorld("ntsBanDo", {
  lay: () => ipcRenderer.invoke("nts-ban-do:lay"),
  tienDo: (khung: number, tong: number) => ipcRenderer.send("nts-ban-do:tien-do", khung, tong),
  xong: (du: Uint8Array) => ipcRenderer.invoke("nts-ban-do:xong", du),
  loi: (chu: string) => ipcRenderer.invoke("nts-ban-do:loi", chu),
});
''', encoding="utf-8")
    print("đã thêm cầu nối ntsTram, ntsBanDo vào preload")
    # Cửa sổ ẩn #/nts-ban-do: chỉ chạy máy vẽ bản đồ (nts/may-ve-ban-do.ts), không dựng trình dựng
    sua(f"{web}/src/main.tsx", "async function renderApplication(): Promise<void> {\n",
        "async function renderApplication(): Promise<void> {\n"
        "  // NTS Dựng Phim: cửa sổ ẩn vẽ bản đồ động cho việc \"ban-do\" của thư mục viec (mã riêng Nguyen Toan Studio)\n"
        "  if (isDesktop && window.location.hash.startsWith(\"#/nts-ban-do\")) {\n"
        "    void import(\"./nts/may-ve-ban-do\").then((m) => m.chayMayVeBanDo());\n"
        "    return;\n"
        "  }\n")
    sua(f"{dk}/tsup.config.ts", '  external: ["electron"],\n',
        '  external: ["electron", "cbor-extract"],\n'
        '  // Trạm cảnh AI: mã Python của trạm đóng kèm thành chuỗi; thư viện Modal tìm ở nts-vendor (cài ngoài pnpm)\n'
        '  loader: { ".py": "text", ".ttf": "base64" },\n'
        '  esbuildOptions(o) {\n    o.nodePaths = [process.cwd() + "/nts-vendor/node_modules"];\n  },\n')
# 14. Xuất nhanh bằng ffmpeg (13/12/2026, 0.10.3): thư mục tự xuất hang-dung mở dự án trong cửa sổ trình dựng rồi xuất từng
#     khung bằng trình duyệt; phim cà phê 830 giây hỏng 2/2 lần ("The video export stopped responding") và lần thứ ba chạy quá
#     90 phút chưa xong. Dự án đơn giản (một rãnh hình, không hiệu ứng, chuyển cảnh, khung khóa; chữ phông Inter) như tệp bảng
#     dựng của xưởng nay dựng thẳng bằng ffmpeg đi kèm trong phần lõi (nts-desktop/xuat-nhanh, phông Inter OFL đóng kèm), ghi
#     tiến độ ra hang-dung\xong\<tên>.tien-do.txt và xuất kèm bản xem 720p; dự án khác vẫn xuất qua trình dựng như cũ.
if (UP / dk).is_dir():
    shutil.copytree(GOC / "nts-desktop/xuat-nhanh", UP / dk / "src/main/nts-xuat-nhanh", dirs_exist_ok=True)
    print("đã chép nts-desktop/xuat-nhanh vào", dk + "/src/main/nts-xuat-nhanh")
    sua(f"{dk}/src/main/watch/editor-handlers.ts",
        'import { nativeT } from "../language-state";\n',
        'import { nativeT } from "../language-state";\nimport { thuXuatNhanh } from "../nts-xuat-nhanh";\n')
    sua(f"{dk}/src/main/watch/editor-handlers.ts",
        '  const opened = await caller.call("open_project_file", { path: file.path });\n',
        '  // NTS Dựng Phim: dự án đơn giản (tệp bảng dựng của xưởng) dựng thẳng bằng ffmpeg, không qua cửa sổ trình dựng.\n'
        '  const nhanh = await thuXuatNhanh({ tepDuAn: file.path, thuMucRa: folder.outputDir, signal, khiTienDo: (f) => context.onProgress(f) });\n'
        '  if (nhanh) return { outputPath: nhanh };\n'
        '  const opened = await caller.call("open_project_file", { path: file.path });\n')
# 15. Tự cập nhật (13/12/2026, 0.10.4): anh dặn "tự làm, tôi không bấm mà cũng không ở máy bàn để bấm. Làm nút tự động hoàn
#     toàn đi". App tự hỏi nhánh dung-phim-ban-windows (tệp phien-ban.json do bản dựng ghi), có bản mới thì tự tải, kiểm mã
#     băm, chờ lúc rảnh (hàng dựng trống, không cảnh AI đang làm, máy không ai đụng 10 phút; hoặc có tệp cai-ngay.txt) rồi tự
#     cài im lặng và mở lại. Bộ cập nhật gốc của OpenReel vẫn tắt (mục 3).
if (UP / dk).is_dir() and not BAN_THU:
    shutil.copytree(GOC / "nts-desktop/cap-nhat", UP / dk / "src/main/nts-cap-nhat", dirs_exist_ok=True)
    print("đã chép nts-desktop/cap-nhat vào", dk + "/src/main/nts-cap-nhat")
    sua(f"{dk}/src/main/index.ts",
        'import { batDauTramAi, dungTramAi } from "./nts-tram";\n',
        'import { batDauTramAi, dungTramAi } from "./nts-tram";\nimport { batDauTuCapNhat, dungTuCapNhat } from "./nts-cap-nhat";\n')
    sua(f"{dk}/src/main/index.ts", "  setTimeout(() => batDauTramAi(), 3000);\n",
        "  setTimeout(() => batDauTramAi(), 3000);\n  batDauTuCapNhat();\n")
    sua(f"{dk}/src/main/index.ts", "  dungTramAi();\n", "  dungTramAi();\n  dungTuCapNhat();\n")
# 16. Bản công cộng trên điện thoại (22/12/2026): mở app là vào thẳng thẻ "Dựng tự động" (mục Tạo AI), mỗi phiên một lần,
#     không phải tìm trong "Tìm công cụ". Chỉ khi trình dựng ở chế độ điện thoại; máy tính, bản xưởng không đổi.
ei = f"{web}/src/components/editor/EditorInterface.tsx"
sua(ei, 'import React, { useEffect, useState, useRef, useCallback } from "react";\n',
    'import React, { useEffect, useState, useRef, useCallback } from "react";\n'
    'import { useEditorWorkspaceStore as ntsWorkspace } from "../../stores/editor-workspace-store";\n')
sua(ei, '  const [compactPanel, setCompactPanel] = useState<"timeline" | "media" | "inspector" | "chat">("timeline");\n',
    '  const [compactPanel, setCompactPanel] = useState<"timeline" | "media" | "inspector" | "chat">("timeline");\n'
    '  // NTS Dựng Phim: điện thoại vào thẳng thẻ "Dựng tự động" (mỗi phiên một lần)\n'
    '  useEffect(() => {\n'
    '    if (!phone) return;\n'
    '    try {\n'
    '      if (sessionStorage.getItem("nts-mo-dung-tu-dong")) return;\n'
    '      sessionStorage.setItem("nts-mo-dung-tu-dong", "1");\n'
    '    } catch {\n'
    '      // không có sessionStorage thì vẫn mở\n'
    '    }\n'
    '    setCompactPanel("media");\n'
    '    ntsWorkspace.getState().setSection("ai");\n'
    '  }, [phone]);\n')

print("XONG")
