// Thử bảng xếp hạng: 1 người chơi giả có mã, ở lại T giây, đếm số lần hết trận nhận được
import WebSocket from 'ws';
const URL0 = 'http://127.0.0.1:8787', T = +(process.argv[2] || 80), MA = 'thu' + Date.now().toString(36).padEnd(12, 'x');
const v = await (await fetch(URL0 + '/vao')).json();
const ws = new WebSocket(URL0.replace('http', 'ws') + '/ws/' + v.phong);
let het = 0, moi = 0; const t0 = Date.now();
ws.on('open', () => ws.send(JSON.stringify({ t: 'vao', ten: 'Bxh', loai: 'falcon', ma: MA })));
ws.on('message', m => { const d = JSON.parse(m); if (d.t === 'het') { het++; console.log('het tran', ((Date.now() - t0) / 1000).toFixed(1)); } if (d.t === 's') for (const e of d.e) if (e[0] === 'n') { moi++; console.log('tran moi', ((Date.now() - t0) / 1000).toFixed(1)); } });
setTimeout(async () => { ws.close(); await new Promise(r => setTimeout(r, 800)); const b = await (await fetch(URL0 + '/bxh?ma=' + MA)).json(); console.log('het', het, 'moi', moi, 'bxh toi', JSON.stringify(b.toi)); process.exit(0); }, T * 1000);
