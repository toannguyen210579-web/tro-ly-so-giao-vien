// Lớp nối Sky Raid với app (Capacitor). Game đã có nhánh CrazyGames SDK v3 (src/sdk.js của game):
// lớp này giả đúng các hàm game gọi (init, ad.requestAd, game.*, data.*, user.*) nhưng chạy bằng
// AdMob và bộ nhớ của máy, nên không phải sửa mã game. Chèn vào đầu <head>, chạy trước mã game.
import { native, plat, setupApp, onAppPause, makeStore, makeAds } from '../../chung/admob.js';
import CFG from './quang_cao.json';

const KEY = 'skyraid-save-v1';
const store = makeStore(KEY);
const ads = makeAds(CFG);
window.SR_APP = { platform: plat, testAds: !!CFG.thu };

const muteCbs = [];
let bg = false, inAd = false;
const pushMute = () => { for (const cb of muteCbs) { try { cb({ muteAudio: bg || inAd }); } catch (e) { } } };
onAppPause(p => { bg = p; pushMute(); });
setupApp();

const SDK = {
  environment: native ? 'app' : 'local',
  async init() { await store.restore(); ads.init(); },
  ad: {
    requestAd(type, cb = {}) {
      if (!native) { cb.adFinished && cb.adFinished(); return; }
      const started = () => { inAd = true; pushMute(); cb.adStarted && cb.adStarted(); };
      const done = ok => { inAd = false; pushMute(); ok ? cb.adFinished && cb.adFinished() : cb.adError && cb.adError(); };
      if (type === 'rewarded') ads.reward({ started, done }); else ads.inter({ started, done });
    },
  },
  game: {
    settings: { muteAudio: false },
    addSettingsChangeListener(cb) { muteCbs.push(cb); },
    loadingStart() { }, loadingStop() { }, gameplayStart() { }, gameplayStop() { },
    inviteLink() { return ''; }, getInviteParam() { return null; },
    isInstantMultiplayer: false,
  },
  user: {
    isUserAccountAvailable: false,
    systemInfo: { locale: navigator.language || 'en' },
    async getUser() { return null; },
  },
  data: {
    getItem(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    setItem(k, v) { try { localStorage.setItem(k, v); } catch (e) { } if (k === KEY) store.keep(v); },
  },
};
window.CrazyGames = { SDK };
