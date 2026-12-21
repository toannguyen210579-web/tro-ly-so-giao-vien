// Máy chủ của NTS Dựng Phim bản công cộng (Cloudflare Worker "nts-cong-cong"), 21/12/2026.
// Việc: (1) AI viết kịch bản từ một dòng chủ đề, có hạn lượt mỗi máy mỗi ngày; hết lượt thì nhận lượt thưởng
// (xem quảng cáo, khi đã nối) hoặc khóa Pro; (2) tìm ảnh Openverse thay trình duyệt (Openverse chặn gọi thẳng
// từ trang lạ); (3) đếm tiền AI và chặn cứng khi chạm trần tháng.
// Không lưu chủ đề, kịch bản của người dùng. Chỉ đếm lượt theo mã máy, địa chỉ IP băm, và tiền đã tiêu.
//
// Ràng buộc (env):
//   LUOT (KV)                    đếm lượt, lượt thưởng, tiền đã tiêu, khóa Pro (pro:<khóa> = JSON)
//   ANTHROPIC_API_KEY (bí mật)   khóa Claude API (tín dụng đi kèm gói của studio)
//   GEMINI_API_KEY (bí mật)      khóa Gemini (tùy chọn, dùng khi Claude lỗi)
//   THUONG_BI_MAT (bí mật)       khóa ký phiếu lượt thưởng (tùy chọn; chưa có thì nút xem quảng cáo tắt)
//   LUOT_NGAY = "3"              lượt miễn phí mỗi máy mỗi ngày
//   LUOT_IP_NGAY = "12"          trần mỗi địa chỉ IP mỗi ngày (chặn đổi mã máy để lấy thêm lượt)
//   THUONG_NGAY = "3"            trần lượt thưởng mỗi máy mỗi ngày
//   TRAN_THANG_USD = "20"        trần tiền AI mỗi tháng, chạm là tắt AI máy chủ
//   MAU_CLAUDE = "claude-haiku-5-5", GIA_VAO_USD = "1", GIA_RA_USD = "5" (USD / 1 triệu token, ước tính)
//   NGUON_CHO_PHEP = "https://dungphim.nguyentoanstudio.com,http://localhost:5173"

const json = (data, status = 200, them = {}) =>
  new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json; charset=utf-8", ...them } });

const homNay = () => new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10); // ngày giờ Việt Nam
const thangNay = () => homNay().slice(0, 7);
const so = (v, mac) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : mac;
};

async function bam(s) {
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(b)].slice(0, 12).map((x) => x.toString(16).padStart(2, "0")).join("");
}

function cors(req, env) {
  const goc = req.headers.get("origin") || "";
  const cho = (env.NGUON_CHO_PHEP || "").split(",").map((s) => s.trim()).filter(Boolean);
  // app máy tính (Electron, file://) gửi origin "null"; trang lạ không được gọi
  const ok = !goc || goc === "null" || cho.includes(goc);
  return {
    ok,
    h: {
      "access-control-allow-origin": goc && ok ? goc : "*",
      "access-control-allow-methods": "GET,POST,OPTIONS",
      "access-control-allow-headers": "content-type",
      "access-control-max-age": "86400",
      vary: "origin",
    },
  };
}

const maMayHopLe = (m) => typeof m === "string" && /^[a-z0-9-]{16,64}$/i.test(m);

// ---------- lượt ----------
async function docSo(env, k) {
  return so(await env.LUOT.get(k), 0);
}
async function congSo(env, k, d, ttl = 172800) {
  const v = (await docSo(env, k)) + d;
  await env.LUOT.put(k, String(v), { expirationTtl: ttl });
  return v;
}

async function khoaPro(env, khoa) {
  if (!khoa || typeof khoa !== "string" || khoa.length > 80) return null;
  const raw = await env.LUOT.get(`pro:${await bam(khoa)}`);
  if (!raw) return null;
  try {
    const p = JSON.parse(raw);
    return p.het && Date.parse(p.het) < Date.now() ? null : p;
  } catch {
    return null;
  }
}

async function tinhLuot(env, may, ipBam, pro) {
  const ngay = homNay();
  const dung = await docSo(env, `dung:${may}:${ngay}`);
  const thuong = await docSo(env, `thuong:${may}:${ngay}`);
  const ip = await docSo(env, `ip:${ipBam}:${ngay}`);
  const mienPhi = so(env.LUOT_NGAY, 3);
  const con = pro ? 999 : Math.max(0, mienPhi + thuong - dung);
  const ipHet = !pro && ip >= so(env.LUOT_IP_NGAY, 12);
  return {
    con: ipHet ? 0 : con,
    mienPhi,
    daDung: dung,
    thuong,
    thuongCon: Math.max(0, so(env.THUONG_NGAY, 3) - thuong),
    coQuangCao: Boolean(env.THUONG_BI_MAT),
    pro: Boolean(pro),
  };
}

// ---------- tiền AI ----------
async function conTien(env) {
  const da = so(await env.LUOT.get(`chi:${thangNay()}`), 0);
  return da < so(env.TRAN_THANG_USD, 20);
}
async function ghiTien(env, usd) {
  const k = `chi:${thangNay()}`;
  const da = so(await env.LUOT.get(k), 0);
  await env.LUOT.put(k, (da + usd).toFixed(5), { expirationTtl: 40 * 86400 });
}

// ---------- AI viết kịch bản ----------
export function loiDanKichBan(chuDe, phut, khung) {
  const soCanh = Math.max(4, Math.round(phut * 8));
  return `Bạn là biên kịch phim tài liệu tiếng Việt. Viết lời đọc cho một phim ${phut} phút (khung ${khung === "doc" ? "dọc 9:16" : "ngang 16:9"}) về đề tài sau:
"${chuDe}"

Yêu cầu:
- Khoảng ${Math.round(phut * 190)} chữ, chia khoảng ${soCanh} cảnh. Mỗi cảnh 1 đến 3 câu ngắn, viết cho tai nghe, mỗi câu tối đa một con số.
- Chỉ dùng sự kiện, số liệu đã được ghi nhận rộng rãi. Không bịa lời trích dẫn, không bịa con số. Chỗ nào các nguồn còn vênh thì nói rõ là ước tính hoặc bỏ đi.
- Câu mở đầu gây tò mò, nêu đúng điều phim sẽ trả lời. Không chào hỏi, không giới thiệu kênh, không giới thiệu phim sau.
- Văn tự nhiên: không dùng "Hơn nữa", "Bên cạnh đó", "Tóm lại", "đóng vai trò then chốt", "hành trình".
- Tên người, địa danh nước ngoài viết đúng chữ gốc (San Francisco, Universal), không phiên âm.
- Với mỗi cảnh, chọn loại hình:
  "kho": ảnh, video có sẵn trên kho miễn phí (phong cảnh, đồ vật, thành phố, thiên nhiên, cảnh đời thường, tư liệu lịch sử);
  "ban-do": cần bản đồ (địa danh, đường đi, lãnh thổ);
  "ai": cảnh tái hiện người, sự kiện xa xưa mà kho không thể có.
  Ưu tiên "kho"; "ai" tối đa 1/4 số cảnh.
- "tuKhoa": 2 đến 4 từ tiếng Anh để tìm ảnh, video kho (ví dụ "andes mountains clouds"), không ghi tên người đương thời.
- "moTa": mô tả ngắn hình cần có, tiếng Việt.
- Viết xong, tự soát từng câu: câu nào không chắc đúng thì viết lại thận trọng hơn hoặc bỏ; không phóng đại.
- Chủ đề cổ vũ bạo lực, thù ghét, lừa đảo, nội dung người lớn hay xúc phạm cá nhân: không viết, trả về {"tuChoi": "lý do ngắn"}.

Chỉ trả về JSON dạng: {"tieuDe": "...", "canh": [{"loi": "...", "tuKhoa": "...", "loai": "kho", "moTa": "..."}]}`;
}

export function docKichBan(raw) {
  const s = String(raw || "");
  const dau = s.indexOf("{");
  const cuoi = s.lastIndexOf("}");
  if (dau < 0 || cuoi <= dau) throw new Error("định dạng");
  const k = JSON.parse(s.slice(dau, cuoi + 1));
  if (k.tuChoi) return { tuChoi: String(k.tuChoi).slice(0, 200) };
  const canh = (Array.isArray(k.canh) ? k.canh : [])
    .filter((c) => c && typeof c.loi === "string" && c.loi.trim())
    .slice(0, 160)
    .map((c) => ({
      loi: c.loi.trim().slice(0, 600),
      tuKhoa: String(c.tuKhoa || "").trim().slice(0, 80),
      loai: ["kho", "ban-do", "ai"].includes(c.loai) ? c.loai : "kho",
      moTa: String(c.moTa || "").trim().slice(0, 200),
    }));
  if (!canh.length) throw new Error("không có cảnh");
  return { tieuDe: String(k.tieuDe || "").trim().slice(0, 120), canh };
}

async function goiClaude(env, loiDan, phut) {
  const mau = env.MAU_CLAUDE || "claude-haiku-5-5";
  const r = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-api-key": env.ANTHROPIC_API_KEY,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model: mau,
      max_tokens: Math.min(16000, 1200 + phut * 700),
      messages: [{ role: "user", content: loiDan }],
    }),
  });
  if (!r.ok) throw Object.assign(new Error(`claude ${r.status}`), { status: r.status });
  const j = await r.json();
  const u = j.usage || {};
  const usd = ((u.input_tokens || 0) * so(env.GIA_VAO_USD, 1) + (u.output_tokens || 0) * so(env.GIA_RA_USD, 5)) / 1e6;
  await ghiTien(env, usd);
  return { text: (j.content || []).map((p) => p.text || "").join(""), nguon: mau, usd };
}

async function goiGemini(env, loiDan) {
  const mau = env.MAU_GEMINI || "gemini-flash-latest";
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${mau}:generateContent`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-goog-api-key": env.GEMINI_API_KEY },
    body: JSON.stringify({
      contents: [{ role: "user", parts: [{ text: loiDan }] }],
      generationConfig: { responseMimeType: "application/json", temperature: 0.6 },
    }),
  });
  if (!r.ok) throw Object.assign(new Error(`gemini ${r.status}`), { status: r.status });
  const j = await r.json();
  return { text: j.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("") || "", nguon: mau, usd: 0 };
}

async function vietKichBan(env, chuDe, phut, khung) {
  const loiDan = loiDanKichBan(chuDe, phut, khung);
  const thu = [];
  if (env.ANTHROPIC_API_KEY && (await conTien(env))) thu.push(() => goiClaude(env, loiDan, phut));
  if (env.GEMINI_API_KEY) thu.push(() => goiGemini(env, loiDan));
  let loi = "chưa có AI nào";
  for (const goi of thu) {
    for (let lan = 0; lan < 2; lan++) {
      try {
        const kq = await goi();
        return { ...docKichBan(kq.text), nguon: kq.nguon };
      } catch (e) {
        loi = e.message;
        if (e.status && e.status !== 429 && e.status < 500) break; // lỗi khóa, lỗi yêu cầu: sang AI khác
      }
    }
  }
  throw Object.assign(new Error(loi), { status: 503 });
}

// ---------- Openverse ----------
async function timOpenverse(url, ctx) {
  const q = (url.searchParams.get("q") || "").trim().slice(0, 100);
  if (!q) return json({ loi: "thiếu từ khóa" }, 400);
  const doc = url.searchParams.get("doc") === "1";
  const api = new URL("https://api.openverse.org/v1/images/");
  api.searchParams.set("q", q);
  api.searchParams.set("license", "cc0,pdm,by,by-sa");
  api.searchParams.set("mature", "false");
  api.searchParams.set("page_size", String(Math.min(20, Math.max(1, so(url.searchParams.get("n"), 12)))));
  api.searchParams.set("size", "large,medium");
  if (doc) api.searchParams.set("aspect_ratio", "tall");
  const cache = caches.default;
  const khoa = new Request(api.toString());
  let r = await cache.match(khoa);
  if (!r) {
    const goc = await fetch(api.toString(), { headers: { "user-agent": "NTS-Dung-Phim/1.0 (nguyentoanstudio.com)" } }).catch(() => null);
    if (!goc) return json({ loi: "openverse không trả lời" }, 502);
    if (!goc.ok) return json({ loi: `openverse ${goc.status}` }, 502);
    const j = await goc.json();
    // giữ đúng dạng Openverse để app dùng chung một bộ đọc (gọi thẳng hay qua máy chủ đều như nhau)
    const results = (j.results || []).map((x) => ({
      id: x.id, title: x.title, url: x.url, thumbnail: x.thumbnail, width: x.width, height: x.height,
      creator: x.creator, license: x.license, license_version: x.license_version,
      foreign_landing_url: x.foreign_landing_url, provider: x.provider, source: x.source, mature: x.mature,
    }));
    r = json({ results }, 200, { "cache-control": "public, max-age=21600" });
    ctx.waitUntil(cache.put(khoa, r.clone()));
  }
  return r;
}

// ---------- lượt thưởng ----------
// Phiếu thưởng do trang xem quảng cáo của studio cấp sau khi bên quảng cáo xác nhận ở máy chủ:
// "<may>.<ngay>.<so ngau nhien>.<chữ ký HMAC-SHA256 base64url>". Mỗi phiếu dùng một lần.
async function kyPhieu(env, s) {
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(env.THUONG_BI_MAT), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const b = new Uint8Array(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(s)));
  return btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function nhanThuong(env, may, phieu) {
  if (!env.THUONG_BI_MAT) return json({ loi: "chưa mở xem quảng cáo" }, 501);
  const p = String(phieu || "").split(".");
  if (p.length !== 4 || p[0] !== may || p[1] !== homNay()) return json({ loi: "phiếu không hợp lệ" }, 400);
  if ((await kyPhieu(env, p.slice(0, 3).join("."))) !== p[3]) return json({ loi: "phiếu không hợp lệ" }, 400);
  const daDung = `phieu:${await bam(phieu)}`;
  if (await env.LUOT.get(daDung)) return json({ loi: "phiếu đã dùng" }, 409);
  const thuong = await docSo(env, `thuong:${may}:${homNay()}`);
  if (thuong >= so(env.THUONG_NGAY, 3)) return json({ loi: "hôm nay đã nhận đủ lượt thưởng" }, 429);
  await env.LUOT.put(daDung, "1", { expirationTtl: 172800 });
  await congSo(env, `thuong:${may}:${homNay()}`, 1);
  return json({ ok: true });
}

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    const { ok, h } = cors(req, env);
    if (req.method === "OPTIONS") return new Response(null, { status: ok ? 204 : 403, headers: h });
    if (!ok) return json({ loi: "nguồn không được phép" }, 403);
    const ip = req.headers.get("cf-connecting-ip") || "0";
    const ipBam = await bam(`${ip}|${homNay()}`);
    const tra = (r) => {
      for (const [k, v] of Object.entries(h)) r.headers.set(k, v);
      return r;
    };
    try {
      if (url.pathname === "/" || url.pathname === "/suc-khoe") return tra(json({ ok: true, ten: "nts-cong-cong" }));

      if (url.pathname === "/openverse" && req.method === "GET") return tra(await timOpenverse(url, ctx));

      if (url.pathname === "/luot" && req.method === "GET") {
        const may = url.searchParams.get("may");
        if (!maMayHopLe(may)) return tra(json({ loi: "mã máy không hợp lệ" }, 400));
        const pro = await khoaPro(env, url.searchParams.get("pro"));
        return tra(json(await tinhLuot(env, may, ipBam, pro)));
      }

      if (url.pathname === "/kich-ban" && req.method === "POST") {
        const b = await req.json().catch(() => ({}));
        const may = b.may;
        if (!maMayHopLe(may)) return tra(json({ loi: "mã máy không hợp lệ" }, 400));
        const chuDe = String(b.chuDe || "").replace(/\s+/g, " ").trim();
        if (chuDe.length < 4 || chuDe.length > 300) return tra(json({ loi: "chủ đề cần 4–300 chữ" }, 400));
        const pro = await khoaPro(env, b.pro);
        const phut = Math.min(pro ? 15 : 3, Math.max(1, Math.round(so(b.phut, 1))));
        const khung = b.khung === "ngang" ? "ngang" : "doc";
        const luot = await tinhLuot(env, may, ipBam, pro);
        if (luot.con <= 0) return tra(json({ loi: "het-luot", luot }, 429));
        const kb = await vietKichBan(env, chuDe, phut, khung);
        if (kb.tuChoi) return tra(json({ loi: "tu-choi", lyDo: kb.tuChoi }, 422));
        await congSo(env, `dung:${may}:${homNay()}`, 1);
        await congSo(env, `ip:${ipBam}:${homNay()}`, 1);
        return tra(json({ ...kb, luot: await tinhLuot(env, may, ipBam, pro) }));
      }

      if (url.pathname === "/thuong" && req.method === "POST") {
        const b = await req.json().catch(() => ({}));
        if (!maMayHopLe(b.may)) return tra(json({ loi: "mã máy không hợp lệ" }, 400));
        return tra(await nhanThuong(env, b.may, b.phieu));
      }

      return tra(json({ loi: "không có" }, 404));
    } catch (e) {
      return tra(json({ loi: e.status === 503 ? "AI đang bận, thử lại sau ít phút" : "lỗi máy chủ" }, e.status === 503 ? 503 : 500));
    }
  },
};

export const _thu = { kyPhieu, homNay, bam };
