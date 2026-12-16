import time
import urllib.request
from http.client import HTTPException


class DirectOnly(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def check(url, proof=None):
    start = time.monotonic()
    try:
        opener = urllib.request.build_opener(DirectOnly())
        with opener.open(url, timeout=3) as response:
            data = response.read(256 if proof else 1)
            ok = response.status == 200 and (data.strip() == proof.encode() if proof else bool(data))
    except (OSError, HTTPException, ValueError):
        ok = False
    return dict(ok=ok, ms=round((time.monotonic()-start)*1000))
