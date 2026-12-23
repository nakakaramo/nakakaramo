# 2026-12-24 審査の状況・TestFlightのビルドを、Appleの鍵（APIキー）で読むだけ（何も変えない）
# App Store Connect のサインインが切れていても、審査の状況を見られるように
import os, time, json, urllib.request, urllib.parse
import jwt
tok = jwt.encode({'iss': os.environ['ASC_ISSUER_ID'], 'iat': int(time.time()), 'exp': int(time.time()) + 600, 'aud': 'appstoreconnect-v1'}, os.environ['ASC_KEY_P8'], algorithm='ES256', headers={'kid': os.environ['ASC_KEY_ID'], 'typ': 'JWT'})
def get(path):
    req = urllib.request.Request('https://api.appstoreconnect.apple.com' + path, headers={'Authorization': 'Bearer ' + tok})
    with urllib.request.urlopen(req) as r: return json.loads(r.read())
app = get('/v1/apps?filter[bundleId]=com.nakakaramo.app')['data'][0]
print('アプリ：', app['attributes']['name'])
for v in get('/v1/apps/%s/appStoreVersions?limit=5' % app['id'])['data']:
    a = v['attributes']; print('バージョン', a['versionString'], '：', a.get('appVersionState') or a.get('appStoreState'), '（', a.get('appStoreState'), '）')
for b in get('/v1/builds?filter[app]=%s&sort=-uploadedDate&limit=5' % app['id'])['data']:
    a = b['attributes']; print('ビルド', a['version'], '：', a['processingState'], a['uploadedDate'])
