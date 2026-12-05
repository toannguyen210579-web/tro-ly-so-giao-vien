// Lớp nối game Sky Raid với app iPhone, Android (Capacitor).
// Game đã có sẵn nhánh dùng CrazyGames SDK v3 (src/sdk.js): lớp này giả đúng các hàm game gọi tới
// (init, ad.requestAd, game.*, data.*, user.*) nhưng chạy bằng AdMob và bộ nhớ của máy,
// nên không phải sửa mã game. Chạy trước mã game (chèn vào đầu <head>).
import { Capacitor } from '@capacitor/core';
import { AdMob, InterstitialAdPluginEvents, RewardAdPluginEvents, AdmobConsentStatus, MaxAdContentRating } from '@capacitor-community/admob';
import { Preferences } from '@capacitor/preferences';
import { App } from '@capacitor/app';
import { StatusBar } from '@capacitor/status-bar';
import CFG from './quang_cao.json';

const KEY = 'skyraid-save-v1';
const native = Capacitor.isNativePlatform();
const plat = Capacitor.getPlatform();
const ids = CFG[plat] || null;
window.SR_APP = { platform: plat, testAds: !!CFG.thu };

// ---- tiếng, tạm dừng khi rời app ----
const muteCbs = [];
let muted = false, adMuted = false;
const pushMute = () => { const m = muted || adMuted; for (const cb of muteCbs) { try { cb({ muteAudio: m }); } catch (e) { } } };
if (native) {
  App.addListener('pause', () => { muted = true; pushMute(); });
  App.addListener('resume', () => { muted = false; pushMute(); });
  StatusBar.hide().catch(() => { });
}

// ---- lưu tiến độ: localStorage (đọc ngay) + Preferences của máy (giữ khi hệ điều hành dọn bộ nhớ web) ----
let saveT = null;
const keep = v => { clearTimeout(saveT); saveT = setTimeout(() => { Preferences.set({ key: KEY, value: v }).catch(() => { }); }, 300); };
async function restore() {
  if (!native) return;
  try {
    const have = localStorage.getItem(KEY);
    const { value } = await Promise.race([Preferences.get({ key: KEY }), new Promise(r => setTimeout(() => r({ value: null }), 1500))]);
    if (!have && value) localStorage.setItem(KEY, value);
    else if (have && !value) keep(have);
  } catch (e) { }
}

// ---- quảng cáo AdMob ----
let adsOn = false, interOk = false, rewardOk = false, loadingR = null;
const listen = (ev, fn) => AdMob.addListener(ev, fn).then(h => h).catch(() => null);
const off = h => { try { h && h.remove && h.remove(); } catch (e) { } };
async function prepInter() {
  if (!adsOn || interOk) return;
  try { await AdMob.prepareInterstitial({ adId: ids.interstitial, npa: !!CFG.npa }); interOk = true; } catch (e) { interOk = false; }
}
function prepReward() {
  if (!adsOn || rewardOk) return Promise.resolve(rewardOk);
  if (!loadingR) loadingR = AdMob.prepareRewardVideoAd({ adId: ids.rewarded, npa: !!CFG.npa })
    .then(() => { rewardOk = true; return true; }).catch(() => { rewardOk = false; return false; })
    .finally(() => { loadingR = null; });
  return loadingR;
}
async function initAds() {
  if (!native || !ids) return;
  try {
    await AdMob.initialize({ maxAdContentRating: MaxAdContentRating.Teen, tagForChildDirectedTreatment: false });
    // Biểu mẫu đồng ý của Google (châu Âu, Anh...): chỉ hiện khi luật nơi người chơi yêu cầu
    try {
      const info = await AdMob.requestConsentInfo();
      if (info.isConsentFormAvailable && info.status === AdmobConsentStatus.REQUIRED) await AdMob.showConsentForm();
      const after = await AdMob.requestConsentInfo().catch(() => info);
      if (after && after.canRequestAds === false) return;
    } catch (e) { }
    adsOn = true;
    prepInter(); prepReward();
  } catch (e) { adsOn = false; }
}

function showInter(cb) {
  if (!adsOn || !interOk) { prepInter(); cb.adError && cb.adError(); return; }
  let fin = false, hs = [];
  const end = ok => { if (fin) return; fin = true; hs.forEach(off); adMuted = false; pushMute(); interOk = false; setTimeout(prepInter, 1000); ok ? cb.adFinished && cb.adFinished() : cb.adError && cb.adError(); };
  Promise.all([
    listen(InterstitialAdPluginEvents.Showed, () => { adMuted = true; pushMute(); cb.adStarted && cb.adStarted(); }),
    listen(InterstitialAdPluginEvents.Dismissed, () => end(true)),
    listen(InterstitialAdPluginEvents.FailedToShow, () => end(false)),
  ]).then(h => { hs = h; if (fin) hs.forEach(off); return AdMob.showInterstitial(); }).catch(() => end(false));
  setTimeout(() => { if (!fin && !adMuted) end(false); }, 6000);
}

async function showReward(cb) {
  // Không tải được quảng cáo (mất mạng, hết quảng cáo): vẫn cho phần thưởng, như bản web không quảng cáo.
  // Người chơi tự tắt quảng cáo giữa chừng thì không có thưởng.
  if (!adsOn) { cb.adFinished && cb.adFinished(); return; }
  const ready = rewardOk || await Promise.race([prepReward(), new Promise(r => setTimeout(() => r(false), 5000))]);
  if (!ready) { cb.adFinished && cb.adFinished(); return; }
  let fin = false, got = false, opened = false, hs = [];
  const end = ok => { if (fin) return; fin = true; hs.forEach(off); adMuted = false; pushMute(); rewardOk = false; setTimeout(prepReward, 1000); ok ? cb.adFinished && cb.adFinished() : cb.adError && cb.adError(); };
  Promise.all([
    listen(RewardAdPluginEvents.Showed, () => { opened = true; adMuted = true; pushMute(); cb.adStarted && cb.adStarted(); }),
    listen(RewardAdPluginEvents.Rewarded, () => { got = true; }),
    listen(RewardAdPluginEvents.Dismissed, () => setTimeout(() => end(got), 300)),
    listen(RewardAdPluginEvents.FailedToShow, () => end(!opened)),
  ]).then(h => { hs = h; if (fin) hs.forEach(off); return AdMob.showRewardVideoAd(); }).then(r => { if (r) got = true; }).catch(() => end(!opened));
}

// ---- giả CrazyGames SDK v3 cho src/sdk.js của game ----
const SDK = {
  environment: native ? 'app' : 'local',
  async init() { await restore(); initAds(); },
  ad: {
    requestAd(type, cb) {
      if (!native) { cb.adFinished && cb.adFinished(); return; }
      if (type === 'rewarded') showReward(cb || {}); else showInter(cb || {});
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
    setItem(k, v) { try { localStorage.setItem(k, v); } catch (e) { } if (k === KEY && native) keep(v); },
  },
};
window.CrazyGames = { SDK };
