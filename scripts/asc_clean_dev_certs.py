# 2026-12-23 自動送信（GitHub Actions）用：前の自動送信が作った「Apple Development」の証明書を消す
# GitHubのMacは毎回まっさらなので、Xcodeが毎回あたらしい開発用の証明書を作り、上限に届いて止まった
# 消すのは、APIキーで作られた（名前に「Created via API」）開発用の証明書だけ。KeiichiroのMacの証明書・配布用の証明書は消さない
import os, time, json, urllib.request
import jwt  # pyjwt
key_id, issuer, p8 = os.environ['ASC_KEY_ID'], os.environ['ASC_ISSUER_ID'], os.environ['ASC_KEY_P8']
tok = jwt.encode({'iss': issuer, 'iat': int(time.time()), 'exp': int(time.time()) + 600, 'aud': 'appstoreconnect-v1'}, p8, algorithm='ES256', headers={'kid': key_id, 'typ': 'JWT'})
H = {'Authorization': 'Bearer ' + tok}
def call(method, url):
    req = urllib.request.Request(url, method=method, headers=H)
    with urllib.request.urlopen(req) as r:
        b = r.read(); return json.loads(b) if b else {}
data = call('GET', 'https://api.appstoreconnect.apple.com/v1/certificates?filter[certificateType]=DEVELOPMENT,IOS_DEVELOPMENT&limit=200')['data']
for c in data:
    a = c['attributes']; name = (a.get('name') or '') + ' ' + (a.get('displayName') or '')
    print('開発用の証明書：', name.strip(), a.get('expirationDate'))
    if 'Created via API' in name:
        call('DELETE', 'https://api.appstoreconnect.apple.com/v1/certificates/' + c['id']); print('  → 消しました（前の自動送信が作ったもの）')
