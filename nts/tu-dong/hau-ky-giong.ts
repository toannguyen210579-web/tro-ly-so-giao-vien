// Bản công cộng — hậu kỳ giọng đọc (bước 2 "dây chuyền giọng"), dùng chung cho mọi máy đọc từng câu
// (VieNeu, Piper trong trình duyệt, máy chủ): cắt lặng đầu cuối từng câu, chèn lặng đều giữa câu và giữa đoạn,
// chỉnh tốc độ về khoảng 160–180 tiếng/phút khi lệch nhiều, cân âm về khoảng −16 LUFS, nén nhẹ đỉnh.
// Trả về PCM ghép và mốc thời gian từng câu (để làm phụ đề, chia cảnh). Không phụ thuộc OpenReel.
// Mã riêng của Nguyen Toan Studio (NTS Dựng Phim).

export interface CauDoc {
  text: string;
  pcm: Float32Array;
  /** câu cuối của một đoạn: lặng dài hơn sau câu */
  hetDoan?: boolean;
}

export interface TuyChonHauKy {
  tanSo: number;
  langGiuaCau?: number; // giây, mặc định 0,45
  langGiuaDoan?: number; // giây, mặc định 0,9
  langDau?: number; // giây đệm đầu, mặc định 0,15
  langCuoi?: number; // giây đệm cuối, mặc định 0,4
  tiengMoiPhut?: [number, number]; // khoảng tốc độ chấp nhận, mặc định [150, 190]
  lufs?: number; // mặc định −16
}

export interface KetQuaHauKy {
  pcm: Float32Array;
  cau: Array<{ text: string; bd: number; kt: number }>;
  tiengMoiPhut: number;
  heSoToc: number;
}

/** Cắt lặng đầu, cuối (ngưỡng tương đối so với đỉnh năng lượng), chừa 30 ms. */
export function catLang(pcm: Float32Array, tanSo: number): Float32Array {
  const khung = Math.max(1, Math.round(tanSo * 0.01));
  const n = Math.floor(pcm.length / khung);
  if (!n) return pcm;
  const e = new Float32Array(n);
  let max = 0;
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let j = i * khung; j < (i + 1) * khung; j++) s += pcm[j] * pcm[j];
    e[i] = Math.sqrt(s / khung);
    if (e[i] > max) max = e[i];
  }
  if (max <= 1e-5) return pcm.subarray(0, 0);
  const nguong = Math.max(max * 0.03, 1e-4); // khoảng −30 dB dưới đỉnh
  let a = 0;
  while (a < n && e[a] < nguong) a++;
  let b = n - 1;
  while (b > a && e[b] < nguong) b--;
  const chua = Math.round(tanSo * 0.03);
  return pcm.subarray(Math.max(0, a * khung - chua), Math.min(pcm.length, (b + 1) * khung + chua));
}

/** Đổi tốc độ không đổi cao độ (WSOLA đơn giản). heSo > 1 là nhanh hơn. */
export function doiToc(pcm: Float32Array, tanSo: number, heSo: number): Float32Array {
  if (Math.abs(heSo - 1) < 0.02 || pcm.length < tanSo * 0.1) return pcm;
  const cua = Math.round(tanSo * 0.03); // cửa sổ 30 ms
  const buoc = Math.round(cua / 2);
  const tim = Math.round(tanSo * 0.008); // tìm khớp ±8 ms
  const ra = new Float32Array(Math.ceil(pcm.length / heSo) + cua * 2);
  const w = new Float32Array(cua);
  for (let i = 0; i < cua; i++) w[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (cua - 1));
  const tong = new Float32Array(ra.length);
  let viTriRa = 0;
  let truoc = 0; // vị trí đọc trước (để tìm đoạn khớp)
  while (true) {
    const lyThuyet = Math.round(viTriRa * heSo);
    if (lyThuyet + cua + tim >= pcm.length) break;
    let tot = lyThuyet;
    if (viTriRa > 0) {
      let diemTot = -Infinity;
      const goc = truoc + buoc;
      for (let d = -tim; d <= tim; d++) {
        const p = lyThuyet + d;
        if (p < 0) continue;
        let s = 0;
        for (let i = 0; i < buoc; i += 4) s += pcm[p + i] * (pcm[goc + i] ?? 0);
        if (s > diemTot) {
          diemTot = s;
          tot = p;
        }
      }
    }
    for (let i = 0; i < cua && viTriRa + i < ra.length; i++) {
      ra[viTriRa + i] += pcm[tot + i] * w[i];
      tong[viTriRa + i] += w[i];
    }
    truoc = tot;
    viTriRa += buoc;
  }
  const dai = Math.min(ra.length, viTriRa + buoc);
  for (let i = 0; i < dai; i++) if (tong[i] > 1e-3) ra[i] /= tong[i];
  return ra.subarray(0, dai);
}

/** Độ to tích hợp gần đúng theo BS.1770 (lọc chữ K 2 tầng, cổng −70 LUFS và cổng tương đối −10 LU). */
export function doLufs(pcm: Float32Array, tanSo: number): number {
  const loc = (x: Float32Array, b: number[], a: number[]) => {
    const y = new Float32Array(x.length);
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    for (let i = 0; i < x.length; i++) {
      const v = b[0] * x[i] + b[1] * x1 + b[2] * x2 - a[1] * y1 - a[2] * y2;
      x2 = x1; x1 = x[i]; y2 = y1; y1 = v; y[i] = v;
    }
    return y;
  };
  // hệ số BS.1770 cho 48 kHz; tần số khác dùng gần đúng (sai lệch nhỏ với giọng nói)
  const k1 = loc(pcm, [1.53512485958697, -2.69169618940638, 1.19839281085285], [1, -1.69065929318241, 0.73248077421585]);
  const k = loc(k1, [1, -2, 1], [1, -1.99004745483398, 0.99007225036621]);
  const khoi = Math.round(tanSo * 0.4);
  const buoc = Math.round(tanSo * 0.1);
  const ms: number[] = [];
  for (let s = 0; s + khoi <= k.length; s += buoc) {
    let t = 0;
    for (let i = s; i < s + khoi; i++) t += k[i] * k[i];
    ms.push(t / khoi);
  }
  const l = (m: number) => -0.691 + 10 * Math.log10(m + 1e-12);
  const qua1 = ms.filter((m) => l(m) > -70);
  if (!qua1.length) return -70;
  const tb1 = qua1.reduce((a, b) => a + b, 0) / qua1.length;
  const qua2 = qua1.filter((m) => l(m) > l(tb1) - 10);
  return l(qua2.reduce((a, b) => a + b, 0) / Math.max(1, qua2.length));
}

/** Nén nhẹ đỉnh (giới hạn mềm) để cân âm xong không vỡ tiếng. */
function nenDinh(pcm: Float32Array, tran = 0.89): void {
  for (let i = 0; i < pcm.length; i++) {
    const v = pcm[i];
    const a = Math.abs(v);
    if (a > tran * 0.8) {
      const vuot = a - tran * 0.8;
      pcm[i] = Math.sign(v) * (tran * 0.8 + (tran * 0.2 * vuot) / (vuot + tran * 0.2));
    }
  }
}

const demTieng = (s: string) => (s.match(/[\p{L}\p{N}]+/gu) ?? []).length;

/** Ghép các câu đã đọc thành một tiếng đọc liền, đều nhịp, đủ to. */
export function hauKyGiong(ds: CauDoc[], tc: TuyChonHauKy): KetQuaHauKy {
  const sr = tc.tanSo;
  const lgc = tc.langGiuaCau ?? 0.45;
  const lgd = tc.langGiuaDoan ?? 0.9;
  const [tMin, tMax] = tc.tiengMoiPhut ?? [150, 190];
  const cat = ds.map((c) => ({ ...c, pcm: catLang(c.pcm, sr) })).filter((c) => c.pcm.length > 0);
  const tieng = cat.reduce((a, c) => a + demTieng(c.text), 0);
  const giay = cat.reduce((a, c) => a + c.pcm.length / sr, 0);
  const tpm = giay > 0 ? (tieng / giay) * 60 : 0;
  let heSo = 1;
  if (tpm && tpm < tMin) heSo = Math.min(1.25, tMin / tpm);
  else if (tpm > tMax) heSo = Math.max(0.85, tMax / tpm);
  // cân độ to từng câu về mức giữa (máy đọc từng câu hay lúc to lúc nhỏ), tối đa ±6 dB
  const doToCau = cat.map((c) => doLufs(c.pcm, sr));
  const hopLe = doToCau.filter((v) => v > -60).sort((a, b) => a - b);
  const giua = hopLe.length ? hopLe[Math.floor(hopLe.length / 2)] : -20;
  const doan = cat.map((c, i) => {
    const pcm = doiToc(c.pcm, sr, heSo);
    if (doToCau[i] > -60) {
      const g = Math.pow(10, Math.max(-6, Math.min(6, giua - doToCau[i])) / 20);
      if (Math.abs(g - 1) > 0.05) {
        const moi = new Float32Array(pcm.length);
        for (let k = 0; k < pcm.length; k++) moi[k] = pcm[k] * g;
        return { ...c, pcm: moi };
      }
    }
    return { ...c, pcm };
  });
  const dau = Math.round(sr * (tc.langDau ?? 0.15));
  const cuoi = Math.round(sr * (tc.langCuoi ?? 0.4));
  let tong = dau + cuoi;
  doan.forEach((c, i) => {
    tong += c.pcm.length;
    if (i < doan.length - 1) tong += Math.round(sr * (c.hetDoan ? lgd : lgc));
  });
  const ra = new Float32Array(tong);
  const moc: KetQuaHauKy["cau"] = [];
  let p = dau;
  doan.forEach((c, i) => {
    ra.set(c.pcm, p);
    moc.push({ text: c.text, bd: p / sr, kt: (p + c.pcm.length) / sr });
    p += c.pcm.length;
    if (i < doan.length - 1) p += Math.round(sr * (c.hetDoan ? lgd : lgc));
  });
  const doTo = doLufs(ra, sr);
  const muc = tc.lufs ?? -16;
  if (doTo > -69) {
    const g = Math.min(8, Math.pow(10, (muc - doTo) / 20)); // tăng tối đa khoảng 18 dB
    for (let i = 0; i < ra.length; i++) ra[i] *= g;
    nenDinh(ra);
  }
  return { pcm: ra, cau: moc, tiengMoiPhut: Math.round(tpm * heSo), heSoToc: heSo };
}
