# 2026-12-31 App Store の画面写真を、store/screenshots の6枚（アプリの順番）に入れ替える（提出準備中のバージョンだけ）
# Keiichiro が 12/30 に決めた：アプリの大きさそのまま・並びはアプリの順番
import os, time, json, glob, hashlib, urllib.request
import jwt
tok = jwt.encode({'iss': os.environ['ASC_ISSUER_ID'], 'iat': int(time.time()), 'exp': int(time.time()) + 1100, 'aud': 'appstoreconnect-v1'}, os.environ['ASC_KEY_P8'], algorithm='ES256', headers={'kid': os.environ['ASC_KEY_ID'], 'typ': 'JWT'})
API = 'https://api.appstoreconnect.apple.com'
def call(method, path, body=None, raw=None, headers=None, url=None):
    h = {'Authorization': 'Bearer ' + tok} if not url else {}
    if body is not None: h['Content-Type'] = 'application/json'
    h.update(headers or {})
    req = urllib.request.Request(url or API + path, data=raw if raw is not None else (json.dumps(body).encode() if body is not None else None), method=method, headers=h)
    try:
        with urllib.request.urlopen(req) as r:
            t = r.read(); return json.loads(t) if t and r.headers.get('Content-Type', '').startswith('application/json') else {}
    except urllib.error.HTTPError as e:
        print('HTTP', e.code, method, path or url, e.read().decode()[:800]); raise
app = call('GET', '/v1/apps?filter[bundleId]=com.nakakaramo.app')['data'][0]
vers = call('GET', '/v1/apps/%s/appStoreVersions?limit=10' % app['id'])['data']
ver = next((v for v in vers if (v['attributes'].get('appVersionState') or v['attributes'].get('appStoreState')) in ('PREPARE_FOR_SUBMISSION', 'DEVELOPER_REJECTED', 'REJECTED', 'METADATA_REJECTED')), None)
if not ver: raise SystemExit('提出準備中のバージョンがありません（審査待ちの間は画面写真を変えられません）')
print('バージョン', ver['attributes']['versionString'])
locs = call('GET', '/v1/appStoreVersions/%s/appStoreVersionLocalizations' % ver['id'])['data']
loc = next((l for l in locs if l['attributes']['locale'].startswith('ja')), locs[0]); print('言語', loc['attributes']['locale'])
sets = call('GET', '/v1/appStoreVersionLocalizations/%s/appScreenshotSets' % loc['id'])['data']
for s in sets: print('今ある枠', s['attributes']['screenshotDisplayType'])
files = sorted(glob.glob(os.path.join(os.path.dirname(__file__), '..', 'store', 'screenshots', '*.png')))
assert len(files) == 6, files
from struct import unpack
def size(p):
    with open(p, 'rb') as f: d = f.read(24)
    return unpack('>II', d[16:24])
w, hgt = size(files[0]); print('大きさ', w, hgt)
# 1206×2622 は「Dynamic Island搭載iPhone（中型ディスプレイ）」＝ APP_IPHONE_61 の枠。今の写真が入っている枠を優先して使う
want = os.environ.get('DISPLAY_TYPE') or next((s['attributes']['screenshotDisplayType'] for s in sets if s['attributes']['screenshotDisplayType'] in ('APP_IPHONE_61', 'APP_IPHONE_63')), 'APP_IPHONE_61')
st = next((s for s in sets if s['attributes']['screenshotDisplayType'] == want), None)
if not st:
    st = call('POST', '/v1/appScreenshotSets', {'data': {'type': 'appScreenshotSets', 'attributes': {'screenshotDisplayType': want}, 'relationships': {'appStoreVersionLocalization': {'data': {'type': 'appStoreVersionLocalizations', 'id': loc['id']}}}}})['data']
print('使う枠', want)
old = call('GET', '/v1/appScreenshotSets/%s/appScreenshots?limit=50' % st['id'])['data']
for o in old: call('DELETE', '/v1/appScreenshots/%s' % o['id']); print('消した', o['attributes'].get('fileName'))
for p in files:
    data = open(p, 'rb').read(); name = os.path.basename(p).encode('ascii', 'ignore').decode() or 'shot.png'
    name = '%s.png' % os.path.basename(p).split('_')[0] if not name.strip('.png') else name
    r = call('POST', '/v1/appScreenshots', {'data': {'type': 'appScreenshots', 'attributes': {'fileName': 'nakakaramo_' + os.path.basename(p).split('_')[0] + '.png', 'fileSize': len(data)}, 'relationships': {'appScreenshotSet': {'data': {'type': 'appScreenshotSets', 'id': st['id']}}}}})['data']
    for op in r['attributes']['uploadOperations']:
        part = data[op['offset']: op['offset'] + op['length']]
        call(op['method'], None, raw=part, headers={hh['name']: hh['value'] for hh in op.get('requestHeaders', [])}, url=op['url'])
    call('PATCH', '/v1/appScreenshots/%s' % r['id'], {'data': {'type': 'appScreenshots', 'id': r['id'], 'attributes': {'uploaded': True, 'sourceFileChecksum': hashlib.md5(data).hexdigest()}}})
    print('入れた', os.path.basename(p))
time.sleep(20)
for o in call('GET', '/v1/appScreenshotSets/%s/appScreenshots?limit=50' % st['id'])['data']:
    print('状態', o['attributes'].get('fileName'), (o['attributes'].get('assetDeliveryState') or {}).get('state'))
