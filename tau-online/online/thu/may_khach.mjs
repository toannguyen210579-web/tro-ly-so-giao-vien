// Thử máy chủ: N người chơi giả nối vào, chạy thẳng, bắn liên tục, đếm sự kiện trong T giây
import WebSocket from 'ws';
const URL0 = process.argv[2] || 'http://127.0.0.1:8787', N = +(process.argv[3] || 2), T = +(process.argv[4] || 20);
const dem = { s: 0, d: 0, h: 0, k: 0, x: 0, c: 0, p: 0, r: 0, j: 0, bang: 0 };
let cuoi = null;
async function mot(i, lan = 0) {
  const v = await (await fetch(URL0 + '/vao')).json();
  const ws = new WebSocket(URL0.replace('http', 'ws') + '/ws/' + v.phong);
  ws.on('message', m => { if (JSON.parse(m).t === 'day') { console.log('khach', i, 'phong', v.phong, 'day, tim phong khac'); if (lan < 2) mot(i, lan + 1); } });
  let id = 0, tl = 0, n = 0;
  ws.on('open', () => ws.send(JSON.stringify({ t: 'vao', ten: 'Thu ' + i, loai: ['falcon', 'viper', 'thunder'][i % 3] })));
  ws.on('message', m => {
    const d = JSON.parse(m);
    if (d.t === 'chao') { id = d.id; console.log('khach', i, 'vao phong', d.phong, 'id', id, 'thay', d.ds.length, 'tau'); }
    if (d.t === 's') { if (i === 0) { dem.s++; cuoi = d; for (const e of d.e) dem[e[0]] = (dem[e[0]] || 0) + 1; } }
    if (d.t === 'bang' && i === 0) dem.bang++;
  });
  const h = setInterval(() => { if (ws.readyState !== 1) return; n++; if (n % 60 === 0) tl++; ws.send(JSON.stringify({ t: 'dk', g: 0.8, l: Math.sin(n / 40) * 0.6, b: 1, tt: 0, k: 0, tl, m: 0 })); }, 50);
  setTimeout(() => { clearInterval(h); ws.close(); }, T * 1000);
}
for (let i = 0; i < N; i++) await mot(i);
setTimeout(() => {
  console.log('dem', JSON.stringify(dem));
  if (cuoi) console.log('tau', JSON.stringify(cuoi.b.map(b => b.slice(0, 7))), 'ten lua', cuoi.m.length, 'gio', cuoi.gio);
  process.exit(0);
}, T * 1000 + 500);
