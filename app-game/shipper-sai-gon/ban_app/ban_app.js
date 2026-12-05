// Lớp nối Shipper Sài Gòn với app (Capacitor). Game dùng bản dựng Playgama (node build.mjs --pg):
// lớp này giả đúng phần Playgama Bridge v2 mà src/portal.js của game gọi (initialize, storage,
// platform, advertisement, EVENT_NAME) nhưng chạy bằng AdMob và bộ nhớ của máy, nên không sửa mã game.
// Thay thẻ <script> tải playgama-bridge.js, chạy trước mã game.
import { native, plat, setupApp, onAppPause, makeStore, makeAds } from '../../chung/admob.js';
import CFG from './quang_cao.json';

const KEY = 'saigon-shipper-v1'; // trùng khóa bản web
const store = makeStore(KEY);
const ads = makeAds(CFG);
window.SR_APP = { platform: plat, testAds: !!CFG.thu };

const EVENT_NAME = {
  AUDIO_STATE_CHANGED: 'audio_state_changed',
  PAUSE_STATE_CHANGED: 'pause_state_changed',
  INTERSTITIAL_STATE_CHANGED: 'interstitial_state_changed',
  REWARDED_STATE_CHANGED: 'rewarded_state_changed',
};
const subs = {};
const on = (e, h) => { (subs[e] = subs[e] || []).push(h); };
const off = (e, h) => { subs[e] = (subs[e] || []).filter(x => x !== h); };
const emit = (e, v) => { for (const h of (subs[e] || []).slice()) { try { h(v); } catch (er) { } } };

onAppPause(p => emit(EVENT_NAME.PAUSE_STATE_CHANGED, p));
setupApp();

const k = name => name === 'save' ? KEY : KEY + ':' + name;
window.bridge = {
  EVENT_NAME,
  async initialize() { await store.restore(); ads.init(); },
  platform: {
    get language() { return (navigator.language || 'en').split('-')[0].toLowerCase(); },
    isAudioEnabled: true,
    on, off,
    sendMessage() { },
  },
  storage: {
    async get(keys) { return keys.map(n => { try { return localStorage.getItem(k(n)); } catch (e) { return null; } }); },
    async set(keys, vals) {
      keys.forEach((n, i) => {
        const v = typeof vals[i] === 'string' ? vals[i] : JSON.stringify(vals[i]);
        try { localStorage.setItem(k(n), v); } catch (e) { }
        if (n === 'save') store.keep(v);
      });
    },
  },
  advertisement: {
    get isRewardedSupported() { return true; },
    on, off,
    showInterstitial() {
      const E = EVENT_NAME.INTERSTITIAL_STATE_CHANGED;
      if (!native) { emit(E, 'failed'); return; }
      emit(E, 'loading');
      ads.inter({ started: () => emit(E, 'opened'), done: ok => emit(E, ok ? 'closed' : 'failed') });
    },
    showRewarded() {
      const E = EVENT_NAME.REWARDED_STATE_CHANGED;
      emit(E, 'loading');
      if (!native) { emit(E, 'rewarded'); emit(E, 'closed'); return; }
      ads.reward({ started: () => emit(E, 'opened'), done: got => { if (got) emit(E, 'rewarded'); emit(E, 'closed'); } });
    },
  },
};
