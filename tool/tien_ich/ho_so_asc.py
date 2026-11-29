"""Điền hồ sơ App Store Connect cho TouchDone (Tiện ích số Một chạm) bằng khóa API, tiếng Anh và tiếng Việt (29/11/2026).

Chữ lấy từ cua-hang/TOUCHDONE_HO_SO_KHO.md (mục B tiếng Anh, B2 tiếng Việt, C ghi chú cho người duyệt);
ảnh lấy từ cua-hang/touchdone/anh/<tiếng>/ (iphone_69_*, ipad_13_*). Tìm app theo mã gói, không cần mã app.
Chạy lại nhiều lần được. KHÔNG gửi duyệt. Việc nào Apple từ chối thì ghi cảnh báo rồi làm tiếp, cuối cùng liệt kê.
Liên hệ cho người duyệt chép từ app Trợ lý số Giáo viên (không ghi trong kho mã)."""
import glob, hashlib, json, os, re, sys, time, urllib.error, urllib.parse, urllib.request
import jwt

KEY = os.environ["ASC_KEY_P8"]
KID, ISS = os.environ["ASC_KEY_ID"], os.environ["ASC_ISSUER_ID"]
APP_VN = os.environ.get("APP_ID_VN", "6838612892")
PHIEN_BAN = os.environ.get("PHIEN_BAN", "1.0.0")
CO_ANH = os.environ.get("TAI_ANH", "co").lower().startswith("co")
MA_GOI = "vn.vietnamtieudiem.touchdone"
MAY_CHU = "https://tro-ly-gv.toannguyen210579.workers.dev"
BASE = "https://api.appstoreconnect.apple.com"
canh_bao = []


def bao(m):
    print(f"::notice title=TouchDone::{m}")


def token():
    now = int(time.time())
    return jwt.encode({"iss": ISS, "iat": now, "exp": now + 1100, "aud": "appstoreconnect-v1"},
                      KEY, algorithm="ES256", headers={"kid": KID, "typ": "JWT"})


def api(method, path, body=None, raw=None, headers=None):
    data = raw if raw is not None else (json.dumps(body).encode() if body is not None else None)
    h = headers or {"Authorization": "Bearer " + token(), "Content-Type": "application/json"}
    req = urllib.request.Request(path if path.startswith("http") else BASE + path, data=data, method=method, headers=h)
    try:
        with urllib.request.urlopen(req, timeout=120) as r:
            b = r.read()
            return r.status, (json.loads(b) if b and b[:1] in b"{[" else {})
    except urllib.error.HTTPError as e:
        b = e.read()
        try:
            return e.code, json.loads(b)
        except Exception:
            return e.code, {"raw": b.decode("utf-8", "replace")[:500]}


def loi(js):
    return "; ".join(f"{x.get('code')}: {x.get('detail')}" for x in js.get("errors", [])) or str(js)[:300]


def thu(st, js, viec):
    if st in (200, 201, 204):
        bao(f"Xong: {viec}")
        return True
    canh_bao.append(f"{viec}: HTTP {st} {loi(js)}")
    print(f"::warning title=TouchDone::{viec}: HTTP {st} {loi(js)}")
    return False


# ---------- Đọc hồ sơ ----------
hs = open("cua-hang/TOUCHDONE_HO_SO_KHO.md", encoding="utf-8").read()
phan = {"en": hs[hs.index("## B. "):hs.index("## B2. ")], "vi": hs[hs.index("## B2. "):hs.index("## C. ")]}
ghi_chu = hs[hs.index("\n", hs.index("## C. ")) + 1:hs.index("## D. ")].strip()
TEN = {"en": "TouchDone: AI Scan & Translate", "vi": "Tiện ích số Một chạm: Hỏi AI"}
URL = {"en": (MAY_CHU + "/touchdone/privacy", MAY_CHU + "/touchdone/support"),
       "vi": (MAY_CHU + "/touchdone/quyen-rieng-tu", MAY_CHU + "/touchdone/ho-tro")}
LOCALE = {"en": "en-US", "vi": "vi"}


def muc(t, tieu_de):
    a = t.index(tieu_de)
    a = t.index("\n", a) + 1
    b = t.find("\n#", a)
    return t[a:b if b > 0 else len(t)].strip()


chu = {}
for tg, t in phan.items():
    chu[tg] = {"phu_de": muc(t, "### Dòng phụ App Store"), "quang_ba": muc(t, "### Văn bản quảng bá App Store"),
               "tu_khoa": muc(t, "### Từ khóa App Store"), "mo_ta": muc(t, "### Mô tả đầy đủ")}
    for k, toi_da in (("phu_de", 30), ("quang_ba", 170), ("tu_khoa", 100), ("mo_ta", 4000)):
        if not chu[tg][k] or len(chu[tg][k]) > toi_da:
            print(f"::error::{tg} {k}: {len(chu[tg][k])} ký tự (tối đa {toi_da})"); sys.exit(1)
    if len(TEN[tg]) > 30:
        print(f"::error::tên {tg} quá 30 ký tự"); sys.exit(1)
    bao(f"Hồ sơ {tg}: " + ", ".join(f"{k} {len(v)}" for k, v in chu[tg].items()))

# ---------- App ----------
st, js = api("GET", "/v1/apps?" + urllib.parse.urlencode({"filter[bundleId]": MA_GOI, "limit": 5}))
if st != 200 or not js.get("data"):
    print(f"::error title=Chua co app::Chưa có app mã gói {MA_GOI} trên App Store Connect (lập bằng tay trên trang)."); sys.exit(1)
app = js["data"][0]
APP = app["id"]
bao(f"App {app['attributes']['name']} · {app['attributes']['bundleId']} · {app['attributes'].get('primaryLocale')} · id {APP}")
if app["attributes"].get("contentRightsDeclaration") != "DOES_NOT_USE_THIRD_PARTY_CONTENT":
    st, r = api("PATCH", f"/v1/apps/{APP}", {"data": {"type": "apps", "id": APP, "attributes": {
        "contentRightsDeclaration": "DOES_NOT_USE_THIRD_PARTY_CONTENT"}}})
    thu(st, r, "Khai quyền nội dung: không dùng nội dung bên thứ ba")

# ---------- Thông tin app: tên, phụ đề, chính sách theo từng tiếng; danh mục ----------
st, js = api("GET", f"/v1/apps/{APP}/appInfos?limit=5")
info = js["data"][0] if thu(st, js, "Đọc thông tin app") and js.get("data") else None
if info:
    st, r = api("PATCH", f"/v1/appInfos/{info['id']}", {"data": {"type": "appInfos", "id": info["id"], "relationships": {
        "primaryCategory": {"data": {"type": "appCategories", "id": "PRODUCTIVITY"}},
        "secondaryCategory": {"data": {"type": "appCategories", "id": "UTILITIES"}}}}})
    thu(st, r, "Danh mục Productivity, phụ Utilities")
    st, r = api("GET", f"/v1/appInfos/{info['id']}/appInfoLocalizations?limit=50")
    co = {l["attributes"]["locale"]: l for l in r.get("data", [])} if st == 200 else {}
    for tg, loc in LOCALE.items():
        tt = {"name": TEN[tg], "subtitle": chu[tg]["phu_de"], "privacyPolicyUrl": URL[tg][0]}
        if loc in co:
            st2, r2 = api("PATCH", f"/v1/appInfoLocalizations/{co[loc]['id']}", {"data": {
                "type": "appInfoLocalizations", "id": co[loc]["id"], "attributes": tt}})
        else:
            st2, r2 = api("POST", "/v1/appInfoLocalizations", {"data": {"type": "appInfoLocalizations",
                          "attributes": dict(tt, locale=loc), "relationships": {"appInfo": {"data": {"type": "appInfos", "id": info["id"]}}}}})
        thu(st2, r2, f"Tên, phụ đề, chính sách ({loc})")

# ---------- Phân loại tuổi: trợ lý AI có thể trả lời chung về sức khỏe nên khai "ít, nhẹ" ở mục thông tin y tế ----------
if info:
    st, r = api("GET", f"/v1/appInfos/{info['id']}/ageRatingDeclaration")
    if thu(st, r, "Đọc phân loại tuổi") and r.get("data"):
        ar = r["data"]
        muc_do = ["alcoholTobaccoOrDrugUseOrReferences", "contests", "gamblingSimulated", "gunsOrOtherWeapons",
                  "medicalOrTreatmentInformation", "profanityOrCrudeHumor", "sexualContentGraphicAndNudity",
                  "sexualContentOrNudity", "horrorOrFearThemes", "matureOrSuggestiveThemes",
                  "violenceCartoonOrFantasy", "violenceRealisticProlongedGraphicOrSadistic", "violenceRealistic"]
        co_khong = ["gambling", "unrestrictedWebAccess", "lootBox", "advertising", "ageAssurance",
                    "healthOrWellnessTopics", "messagingAndChat", "parentalControls", "userGeneratedContent",
                    "socialMedia", "socialMediaAgeRestricted", "datingAndRelationships", "sharedLocation"]
        cos = set(ar["attributes"].keys())
        tl = {k: "NONE" for k in muc_do if k in cos}
        if "medicalOrTreatmentInformation" in tl:
            tl["medicalOrTreatmentInformation"] = "INFREQUENT_OR_MILD"
        tl.update({k: False for k in co_khong if k in cos})
        la = sorted(cos - set(muc_do) - set(co_khong))
        if la:
            bao("Mục phân loại tuổi chưa trả lời bằng API (trả lời trên trang): " + ", ".join(la))
        for _ in range(8):
            st, r2 = api("PATCH", f"/v1/ageRatingDeclarations/{ar['id']}", {"data": {
                "type": "ageRatingDeclarations", "id": ar["id"], "attributes": tl}})
            if st in (200, 204):
                break
            doi = False
            for e in r2.get("errors", []):
                m = re.search(r"attribute '(\w+)'", e.get("detail") or "") or re.search(r"/attributes/(\w+)", (e.get("source") or {}).get("pointer") or "")
                k = m.group(1) if m else None
                print("  phân loại tuổi:", e.get("code"), e.get("detail"))
                if k and k in tl:
                    tl[k] = "NONE" if tl[k] is False else (False if tl[k] == "NONE" else None)
                    if tl[k] is None:
                        del tl[k]
                    doi = True
            if not doi:
                break
        thu(st, r2, f"Phân loại tuổi ({len(tl)} mục)")

# ---------- Trang phiên bản: mô tả, từ khóa, quảng bá theo từng tiếng; người duyệt ----------
st, js = api("GET", f"/v1/apps/{APP}/appStoreVersions?filter[platform]=IOS&limit=5")
ver = js["data"][0] if thu(st, js, "Đọc trang phiên bản") and js.get("data") else None
locs = {}
if ver:
    st, r = api("PATCH", f"/v1/appStoreVersions/{ver['id']}", {"data": {"type": "appStoreVersions", "id": ver["id"],
               "attributes": {"versionString": PHIEN_BAN, "copyright": "2026 Nguyễn Văn Toàn", "releaseType": "MANUAL"}}})
    thu(st, r, f"Số phiên bản {PHIEN_BAN}, bản quyền, phát hành thủ công")
    st, r = api("GET", f"/v1/appStoreVersions/{ver['id']}/appStoreVersionLocalizations?limit=50")
    co = {l["attributes"]["locale"]: l for l in r.get("data", [])} if st == 200 else {}
    for tg, loc in LOCALE.items():
        tt = {"description": chu[tg]["mo_ta"], "keywords": chu[tg]["tu_khoa"], "promotionalText": chu[tg]["quang_ba"],
              "supportUrl": URL[tg][1]}
        if loc in co:
            st2, r2 = api("PATCH", f"/v1/appStoreVersionLocalizations/{co[loc]['id']}", {"data": {
                "type": "appStoreVersionLocalizations", "id": co[loc]["id"], "attributes": tt}})
            if st2 in (200, 201):
                locs[tg] = co[loc]["id"]
        else:
            st2, r2 = api("POST", "/v1/appStoreVersionLocalizations", {"data": {"type": "appStoreVersionLocalizations",
                          "attributes": dict(tt, locale=loc), "relationships": {"appStoreVersion": {"data": {"type": "appStoreVersions", "id": ver["id"]}}}}})
            if st2 in (200, 201):
                locs[tg] = r2["data"]["id"]
        thu(st2, r2, f"Mô tả, từ khóa, quảng bá, hỗ trợ ({loc})")

    lh = None
    st, r = api("GET", f"/v1/apps/{APP_VN}/appStoreVersions?filter[platform]=IOS&limit=1")
    if st == 200 and r.get("data"):
        st, r = api("GET", f"/v1/appStoreVersions/{r['data'][0]['id']}/appStoreReviewDetail")
        if st == 200 and r.get("data"):
            x = r["data"]["attributes"]
            lh = {k: x.get(k) for k in ("contactFirstName", "contactLastName", "contactPhone", "contactEmail")}
    tt = dict(lh or {})
    tt.update({"demoAccountRequired": False, "notes": ghi_chu})
    st, r = api("GET", f"/v1/appStoreVersions/{ver['id']}/appStoreReviewDetail")
    if st == 200 and r.get("data"):
        st, r = api("PATCH", f"/v1/appStoreReviewDetails/{r['data']['id']}", {"data": {
            "type": "appStoreReviewDetails", "id": r["data"]["id"], "attributes": tt}})
    else:
        st, r = api("POST", "/v1/appStoreReviewDetails", {"data": {"type": "appStoreReviewDetails", "attributes": tt,
                    "relationships": {"appStoreVersion": {"data": {"type": "appStoreVersions", "id": ver["id"]}}}}})
    thu(st, r, "Thông tin cho người duyệt (" + ("có liên hệ" if lh else "CHƯA có liên hệ") + ", ghi chú, không cần đăng nhập)")


# ---------- Ảnh màn hình ----------
def tai_bo(loc_id, loai, tep, ten_bo):
    st, js = api("GET", f"/v1/appStoreVersionLocalizations/{loc_id}/appScreenshotSets?include=appScreenshots&limit=50")
    if not thu(st, js, f"Liệt kê bộ ảnh {ten_bo}"):
        return
    bo = next((s for s in js["data"] if s["attributes"]["screenshotDisplayType"] == loai), None)
    if bo is None:
        st, r = api("POST", "/v1/appScreenshotSets", {"data": {"type": "appScreenshotSets", "attributes": {"screenshotDisplayType": loai},
                    "relationships": {"appStoreVersionLocalization": {"data": {"type": "appStoreVersionLocalizations", "id": loc_id}}}}})
        if not thu(st, r, f"Tạo bộ ảnh {ten_bo}"):
            return
        bo = r["data"]
    else:
        for a in bo.get("relationships", {}).get("appScreenshots", {}).get("data", []):
            api("DELETE", f"/v1/appScreenshots/{a['id']}")
    for p in tep:
        b = open(p, "rb").read()
        st, r = api("POST", "/v1/appScreenshots", {"data": {"type": "appScreenshots", "attributes": {
            "fileName": os.path.basename(p), "fileSize": len(b)},
            "relationships": {"appScreenshotSet": {"data": {"type": "appScreenshotSets", "id": bo["id"]}}}}})
        if not thu(st, r, f"Đặt chỗ ảnh {os.path.basename(p)}"):
            continue
        a = r["data"]
        for op in a["attributes"]["uploadOperations"]:
            h = {x["name"]: x["value"] for x in op.get("requestHeaders", [])}
            api(op["method"], op["url"], raw=b[op["offset"]:op["offset"] + op["length"]], headers=h)
        st, r = api("PATCH", f"/v1/appScreenshots/{a['id']}", {"data": {"type": "appScreenshots", "id": a["id"], "attributes": {
            "uploaded": True, "sourceFileChecksum": hashlib.md5(b).hexdigest()}}})
        thu(st, r, f"Tải ảnh {os.path.basename(p)}")


if CO_ANH:
    for tg, loc_id in locs.items():
        for loai, mau in (("APP_IPHONE_67", "iphone_69_"), ("APP_IPAD_PRO_3GEN_129", "ipad_13_")):
            tep = sorted(glob.glob(f"cua-hang/touchdone/anh/{tg}/{mau}*.jpg"))[:10]
            if tep:
                tai_bo(loc_id, loai, tep, f"{loai} ({tg}, {len(tep)} ảnh)")
            else:
                canh_bao.append(f"Không có ảnh {mau} cho {tg}")

# ---------- Giá: miễn phí ----------
st, js = api("GET", f"/v1/appPriceSchedules/{APP}/manualPrices?include=appPricePoint&limit=10")
if st == 200 and js.get("data"):
    bao("Giá: đã có lịch giá: " + ", ".join(str(i["attributes"].get("customerPrice")) for i in js.get("included", []) if i["type"] == "appPricePoints"))
else:
    st, js = api("GET", f"/v1/apps/{APP}/appPricePoints?filter[territory]=USA&limit=200")
    mp = None
    if thu(st, js, "Đọc bảng giá"):
        for p in js["data"]:
            if float(p["attributes"].get("customerPrice") or 1) == 0:
                mp = p["id"]
                break
    if mp:
        st, r = api("POST", "/v1/appPriceSchedules", {
            "data": {"type": "appPriceSchedules", "relationships": {
                "app": {"data": {"type": "apps", "id": APP}},
                "baseTerritory": {"data": {"type": "territories", "id": "USA"}},
                "manualPrices": {"data": [{"type": "appPrices", "id": "${gia}"}]}}},
            "included": [{"type": "appPrices", "id": "${gia}", "attributes": {"startDate": None},
                          "relationships": {"appPricePoint": {"data": {"type": "appPricePoints", "id": mp}}}}]})
        thu(st, r, "Giá: miễn phí (0 USD)")
    else:
        canh_bao.append("Không tìm thấy mức giá 0 USD")

# ---------- Phạm vi: mọi nước ----------
st, js = api("GET", f"/v2/appAvailabilities/{APP}")
if st == 200 and js.get("data"):
    bao("Phạm vi: đã đặt, giữ nguyên")
else:
    st, js = api("GET", "/v1/territories?limit=200")
    if thu(st, js, "Đọc danh sách nước"):
        ids = [t["id"] for t in js["data"]]
        st, r = api("POST", "/v2/appAvailabilities", {
            "data": {"type": "appAvailabilities", "attributes": {"availableInNewTerritories": True}, "relationships": {
                "app": {"data": {"type": "apps", "id": APP}},
                "territoryAvailabilities": {"data": [{"type": "territoryAvailabilities", "id": "${" + t + "}"} for t in ids]}}},
            "included": [{"type": "territoryAvailabilities", "id": "${" + t + "}", "attributes": {"available": True},
                          "relationships": {"territory": {"data": {"type": "territories", "id": t}}}} for t in ids]})
        thu(st, r, f"Phạm vi: {len(ids)} nước và vùng")

print("\n===== TÌNH TRẠNG =====")
print("Còn vướng:" if canh_bao else "Đã điền đủ, chưa gửi duyệt.")
for c in canh_bao:
    print(" -", c)
