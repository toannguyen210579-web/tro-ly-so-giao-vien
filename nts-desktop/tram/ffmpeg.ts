// Việc ffmpeg cho trạm cảnh AI: đo video, tấm ghép 4 khung để soát, ảnh sống chạy trên máy (không chiều sâu).
// Dùng ffmpeg đi kèm app (resources/bin).
import { spawn } from "node:child_process";
import fs from "node:fs";
import { resolveFfmpegPath } from "../sidecar/ffmpeg-path";

export function chayFfmpeg(args: string[], gioiHanGiay = 600): Promise<{ ma: number; loi: string }> {
  return new Promise((ok) => {
    const p = spawn(resolveFfmpegPath(), ["-hide_banner", ...args], { windowsHide: true });
    let loi = "";
    p.stderr.on("data", (b: Buffer) => {
      loi += b.toString("utf8");
      if (loi.length > 200_000) loi = loi.slice(-100_000);
    });
    const hen = setTimeout(() => p.kill("SIGKILL"), gioiHanGiay * 1000);
    p.on("error", (e) => {
      clearTimeout(hen);
      ok({ ma: -1, loi: String(e) });
    });
    p.on("close", (ma) => {
      clearTimeout(hen);
      ok({ ma: ma ?? -1, loi });
    });
  });
}

export interface SoDoVideo {
  giay: number;
  rong: number;
  cao: number;
  /** Số hình mỗi giây, cỡ tệp, có tiếng, giờ sửa (mili giây): để công cụ bảng dựng của xưởng khỏi phải chép video về đo. */
  fps: number;
  byte: number;
  coTieng: boolean;
  sua: number;
}

/** Độ dài, cỡ khung của video (đọc dòng Duration và dòng Video trong lời ffmpeg). */
export async function doVideo(tep: string): Promise<SoDoVideo> {
  const { loi } = await chayFfmpeg(["-i", tep], 60);
  const d = /Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(loi);
  const dongV = /Stream[^\n]*Video:[^\n]*/.exec(loi)?.[0] ?? "";
  const v = /\b(\d{2,5})x(\d{2,5})\b/.exec(dongV.replace(/\b0x[0-9a-f]+/gi, ""));
  const f = /([\d.]+)\s*fps/.exec(dongV);
  const giay = d ? Number(d[1]) * 3600 + Number(d[2]) * 60 + Number(d[3]) : 0;
  if (!giay || !v) throw new Error(`Không đọc được video ${tep}`);
  const st = fs.statSync(tep);
  return {
    giay, rong: Number(v[1]), cao: Number(v[2]), fps: f ? Number(f[1]) : 30, byte: st.size,
    coTieng: /Stream[^\n]*Audio:/.test(loi), sua: Math.round(st.mtimeMs),
  };
}

/** Tấm ghép 4 khung (2 cột) ở 12,5%, 37,5%, 62,5%, 87,5% độ dài, mỗi khung rộng 480. */
export async function tamGhep(tep: string, giay: number, ra: string): Promise<string | undefined> {
  const ts = [0.125, 0.375, 0.625, 0.875].map((u) => Math.max(0, Math.min(giay - 0.1, u * giay)).toFixed(2));
  const args: string[] = ["-y"];
  for (const t of ts) args.push("-ss", t, "-i", tep);
  args.push(
    "-filter_complex",
    "[0:v]scale=480:-2,setsar=1[a];[1:v]scale=480:-2,setsar=1[b];[2:v]scale=480:-2,setsar=1[c];[3:v]scale=480:-2,setsar=1[d];" +
      "[a][b]hstack=2[t];[c][d]hstack=2[u];[t][u]vstack=2[o]",
    "-map", "[o]", "-frames:v", "1", "-q:v", "4", ra,
  );
  const r = await chayFfmpeg(args, 120);
  return r.ma === 0 && fs.existsSync(ra) ? ra : undefined;
}

/** Ảnh sống bản trên máy (không chiều sâu): phóng ảnh lên rồi đẩy máy quay chậm, êm đầu cuối, 1920x1080 30 hình/giây. */
export async function anhSongMay(anh: string, ra: string, giay: number, kieu = "day", huong = 1): Promise<void> {
  const n = Math.max(30, Math.round(giay * 30));
  // e = đường cong êm (smoothstep) theo số khung; dùng zoompan trên ảnh đã phóng 4K để khỏi rung
  const e = `(3*pow(on/${n - 1},2)-2*pow(on/${n - 1},3))`;
  let z = `1.0+0.07*${e}`;
  let x = `iw/2-(iw/zoom/2)`;
  const y = `ih/2-(ih/zoom/2)-ih*0.006*${e}`;
  if (kieu === "lia") {
    z = "1.06";
    x = `(iw-iw/zoom)*(${huong > 0 ? `${e}` : `1-${e}`})`;
  } else if (kieu === "day_lia") {
    z = `1.03+0.05*${e}`;
    x = `(iw-iw/zoom)*(0.5+${huong > 0 ? "" : "-"}0.35*(${e}-0.5))`;
  }
  const vf =
    "scale=3840:2160:force_original_aspect_ratio=increase,crop=3840:2160," +
    `zoompan=z='${z}':x='${x}':y='${y}':d=1:s=1920x1080:fps=30,` +
    "noise=alls=4:allf=t,format=yuv420p";
  const r = await chayFfmpeg(
    ["-y", "-loop", "1", "-framerate", "30", "-t", (n / 30).toFixed(3), "-i", anh, "-vf", vf, "-frames:v", String(n),
      "-c:v", "libx264", "-preset", "veryfast", "-crf", "18", "-movflags", "+faststart", ra],
    900,
  );
  if (r.ma !== 0 || !fs.existsSync(ra)) throw new Error(`ffmpeg ảnh sống lỗi: ${r.loi.slice(-400)}`);
}

/** Thu ảnh về JPEG cỡ vừa (cạnh dài tối đa `dai`) để gửi lên trạm cho nhẹ. */
export async function thuAnh(anh: string, ra: string, dai = 1344): Promise<string> {
  const r = await chayFfmpeg(
    ["-y", "-i", anh, "-vf", `scale='if(gt(iw,ih),min(${dai},iw),-2)':'if(gt(iw,ih),-2,min(${dai},ih))'`, "-q:v", "2", ra],
    60,
  );
  if (r.ma !== 0 || !fs.existsSync(ra)) throw new Error(`Không thu được ảnh ${anh}: ${r.loi.slice(-300)}`);
  return ra;
}
