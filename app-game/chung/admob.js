// Phần dùng chung cho mọi app game (Capacitor): quảng cáo AdMob, lưu tiến độ, tạm dừng khi rời app.
// Mỗi game có một lớp nối riêng (ban_app/ban_app.js) giả đúng SDK cổng mà game đã có sẵn,
// rồi gọi các hàm ở đây. Quy tắc quảng cáo:
// - Quảng cáo xen kẽ: chỉ khi game gọi (sau khi người chơi bấm sang màn, chơi lại); chưa tải xong thì bỏ qua.
// - Quảng cáo thưởng: xem hết mới có thưởng; không tải được quảng cáo (mất mạng, hết quảng cáo)
//   thì vẫn cho thưởng như bản web không quảng cáo; người chơi tự tắt giữa chừng thì không thưởng.
import { Capacitor } from '@capacitor/core';
import { AdMob, InterstitialAdPluginEvents as IE, RewardAdPluginEvents as RE, AdmobConsentStatus, MaxAdContentRating } from '@capacitor-community/admob';
import { Preferences } from '@capacitor/preferences';
import { App } from '@capacitor/app';
import { StatusBar } from '@capacitor/status-bar';

export const native = Capacitor.isNativePlatform();
export const plat = Capacitor.getPlatform();

// ---- rời app (chuyển ứng dụng, khóa máy): báo game tắt tiếng, tạm dừng ----
const pauseCbs = [];
export const onAppPause = cb => pauseCbs.push(cb);
export function setupApp() {
  if (!native) return;
  const fire = p => pauseCbs.forEach(cb => { try { cb(p); } catch (e) { } });
  App.addListener('pause', () => fire(true));
  App.addListener('resume', () => fire(false));
  StatusBar.hide().catch(() => { });
}

// ---- lưu tiến độ: localStorage để game đọc ngay, kèm bản trong Preferences của máy
// (iPhone có thể dọn bộ nhớ web khi máy đầy, Preferences thì không) ----
export function makeStore(key) {
  let t = null;
  const keep = v => { if (!native) return; clearTimeout(t); t = setTimeout(() => { Preferences.set({ key, value: v }).catch(() => { }); }, 300); };
  async function restore() {
    if (!native) return;
    try {
      const have = localStorage.getItem(key);
      const { value } = await Promise.race([Preferences.get({ key }), new Promise(r => setTimeout(() => r({ value: null }), 1500))]);
      if (!have && value) localStorage.setItem(key, value);
      else if (have && have !== value) keep(have);
    } catch (e) { }
  }
  return { restore, keep };
}

// ---- quảng cáo ----
export function makeAds(CFG) {
  const ids = CFG[plat] || null;
  let on = false, interOk = false, rewardOk = false, loadingR = null;
  const listen = (ev, fn) => AdMob.addListener(ev, fn).catch(() => null);
  const off = h => { try { h && h.remove && h.remove(); } catch (e) { } };
  async function prepInter() {
    if (!on || interOk) return;
    try { await AdMob.prepareInterstitial({ adId: ids.interstitial, npa: !!CFG.npa }); interOk = true; } catch (e) { interOk = false; }
  }
  function prepReward() {
    if (!on || rewardOk) return Promise.resolve(rewardOk);
    if (!loadingR) loadingR = AdMob.prepareRewardVideoAd({ adId: ids.rewarded, npa: !!CFG.npa })
      .then(() => { rewardOk = true; return true; }).catch(() => { rewardOk = false; return false; })
      .finally(() => { loadingR = null; });
    return loadingR;
  }
  async function init() {
    if (!native || !ids) return;
    try {
      await AdMob.initialize({ maxAdContentRating: MaxAdContentRating.Teen, tagForChildDirectedTreatment: false });
      // Biểu mẫu đồng ý của Google: chỉ hiện ở nơi luật yêu cầu (châu Âu, Anh...)
      try {
        const info = await AdMob.requestConsentInfo();
        if (info.isConsentFormAvailable && info.status === AdmobConsentStatus.REQUIRED) await AdMob.showConsentForm();
        const after = await AdMob.requestConsentInfo().catch(() => info);
        if (after && after.canRequestAds === false) return;
      } catch (e) { }
      on = true;
      prepInter(); prepReward();
    } catch (e) { on = false; }
  }
  // cb.started(): quảng cáo bắt đầu hiện; cb.done(daHien)
  function inter(cb) {
    if (!on || !interOk) { prepInter(); cb.done && cb.done(false); return; }
    let fin = false, opened = false, hs = [];
    const end = ok => { if (fin) return; fin = true; hs.forEach(off); interOk = false; setTimeout(prepInter, 1000); cb.done && cb.done(ok); };
    Promise.all([
      listen(IE.Showed, () => { opened = true; cb.started && cb.started(); }),
      listen(IE.Dismissed, () => end(true)),
      listen(IE.FailedToShow, () => end(false)),
    ]).then(h => { hs = h; if (fin) hs.forEach(off); return AdMob.showInterstitial(); }).catch(() => end(false));
    setTimeout(() => { if (!fin && !opened) end(false); }, 6000);
  }
  // cb.started(); cb.done(coThuong)
  async function reward(cb) {
    if (!on) { cb.done && cb.done(true); return; }
    const ready = rewardOk || await Promise.race([prepReward(), new Promise(r => setTimeout(() => r(false), 5000))]);
    if (!ready) { cb.done && cb.done(true); return; }
    let fin = false, got = false, opened = false, hs = [];
    const end = ok => { if (fin) return; fin = true; hs.forEach(off); rewardOk = false; setTimeout(prepReward, 1000); cb.done && cb.done(ok); };
    Promise.all([
      listen(RE.Showed, () => { opened = true; cb.started && cb.started(); }),
      listen(RE.Rewarded, () => { got = true; }),
      listen(RE.Dismissed, () => setTimeout(() => end(got), 300)),
      listen(RE.FailedToShow, () => end(!opened)),
    ]).then(h => { hs = h; if (fin) hs.forEach(off); return AdMob.showRewardVideoAd(); }).then(r => { if (r) got = true; }).catch(() => end(!opened));
  }
  return { init, inter, reward, get on() { return on; } };
}
