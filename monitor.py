import json, ssl, socket, time, urllib.request, urllib.error, urllib.parse
from datetime import datetime, timezone, timedelta
from pathlib import Path

SERVICES = [
    ("website", "大学公式Webサイト", "https://www.kyoto-su.ac.jp/"),
    ("moodle", "moodle", "https://cclms.kyoto-su.ac.jp/"),
    ("gakunin", "学認", "https://gakunin.kyoto-su.ac.jp/user/authselect.php"),
    ("bindnote", "POST（BIND.note）", "https://post.kyoto-su.ac.jp/bn/"),
    ("ccinfo", "コンピュータ環境の使い方", "https://www.kyoto-su.ac.jp/ccinfo/"),
    ("m365", "Microsoft 365", "https://www.microsoft365.com/"),
    ("outlook", "Outlook", "https://outlook.office365.com/owa/"),
    ("teams", "Microsoft Teams", "https://teams.microsoft.com/"),
]
class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None

path = Path("docs/status.json")
now = datetime.now(timezone.utc)
old = json.loads(path.read_text()) if path.exists() else {}
previous = {s["id"]: s for s in old.get("services", [])}
services = []
def probe(ident, url):
    start = time.monotonic()
    code = None
    try:
        headers = {"User-Agent": "KSU-status-test/1.0"}
        if ident == "outlook":
            headers = {"User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36", "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8", "Accept-Language": "ja,en;q=0.8"}
        req = urllib.request.Request(url, headers=headers)
        opener = urllib.request.build_opener(NoRedirect()) if ident == "outlook" else urllib.request.build_opener()
        with opener.open(req, timeout=10) as response:
            code = response.status
    except urllib.error.HTTPError as e:
        code = e.code
    except (OSError, ValueError):
        pass
    ms = round((time.monotonic()-start)*1000)
    state = ("slow" if ms > 3000 else "up") if code and 200 <= code < 400 else ("unknown" if (code in (401,403,429) or (ident == "outlook" and code == 417)) else "down")
    return state, ms, code

for ident, name, url in SERVICES:
    state, ms, code = probe(ident, url)
    initial = None
    if state in ("slow", "down"):
        initial = {"state": state, "ms": ms, "code": code}
        time.sleep(10)
        state, ms, code = probe(ident, url)
    expires = None
    try:
        host = urllib.parse.urlsplit(url).hostname
        with socket.create_connection((host,443), timeout=8) as sock:
            with ssl.create_default_context().wrap_socket(sock,server_hostname=host) as tls:
                expires = datetime.fromtimestamp(ssl.cert_time_to_seconds(tls.getpeercert()["notAfter"]),timezone.utc).isoformat()
    except (OSError, ValueError, KeyError):
        pass
    history = [h for h in (previous.get(ident,{}).get("history",[]) if previous.get(ident,{}).get("url")==url else []) if datetime.fromisoformat(h["at"]) >= now-timedelta(days=30)]
    if ident == "outlook" and previous.get(ident, {}).get("probe_version") != 3:
        history = []
    history.append({"at":now.isoformat(),"state":state,"ms":ms,"code":code,"initial":initial})
    services.append({"id":ident,"name":name,"url":url,"state":state,"ms":ms,"code":code,"expires":expires,"history":history,"probe_version":3 if ident=="outlook" else 1})
path.parent.mkdir(exist_ok=True)
path.write_text(json.dumps({"updated":now.isoformat(),"services":services},ensure_ascii=False,separators=(",",":")))
