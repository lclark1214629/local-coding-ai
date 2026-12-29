"""A separate household page serving public preparation tasks only."""
import ipaddress
import json
import socket
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse

import volunteer

ROOT = Path(__file__).resolve().parent
PORT = 8766
SERVER = None
ERROR = ""
LOCAL_NETS = tuple(ipaddress.ip_network(n) for n in ("127.0.0.0/8", "10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16", "169.254.0.0/16"))

def local_address(address):
    try:
        ip = ipaddress.ip_address(address)
        return any(ip in network for network in LOCAL_NETS)
    except ValueError:
        return False

def urls():
    addresses = set()
    try:
        for address in socket.gethostbyname_ex(socket.gethostname())[2]:
            if local_address(address) and not address.startswith(("127.", "169.254.")):
                addresses.add(address)
    except OSError:
        pass
    return {"lan": [f"http://{a}:{PORT}/" for a in sorted(addresses)], "local": f"http://127.0.0.1:{PORT}/",
            "available": SERVER is not None, "error": ERROR}

class Handler(BaseHTTPRequestHandler):
    def send_bytes(self, status, content, kind):
        self.send_response(status)
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(len(content)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(content)

    def reply(self, status, value):
        self.send_bytes(status, json.dumps(value).encode("utf-8"), "application/json; charset=utf-8")

    def allowed(self):
        if not local_address(self.client_address[0]):
            self.reply(403, {"error": "Household connections only."})
            return False
        return True

    def do_GET(self):
        if not self.allowed():
            return
        path = urlparse(self.path).path
        files = {"/": ("volunteer.html", "text/html; charset=utf-8"),
                 "/volunteer-worker.js": ("volunteer-worker.js", "text/javascript; charset=utf-8"),
                 "/volunteer.js": ("volunteer.js", "text/javascript; charset=utf-8")}
        if path == "/api/status":
            return self.reply(200, {"prepared": volunteer.count()})
        if path not in files:
            return self.reply(404, {"error": "Not found."})
        name, kind = files[path]
        self.send_bytes(200, (ROOT / name).read_bytes(), kind)

    def do_POST(self):
        if not self.allowed():
            return
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if length < 0 or length > 1_000_000:
                return self.reply(413, {"error": "Request too large."})
            body = json.loads(self.rfile.read(length) or b"{}")
            path = urlparse(self.path).path
            if path == "/api/claim":
                return self.reply(200, volunteer.claim(body.get("limit", 100)))
            if path == "/api/submit":
                return self.reply(200, volunteer.submit(body.get("token", ""), body.get("examples", [])))
            return self.reply(404, {"error": "Not found."})
        except (ValueError, KeyError, TypeError) as exc:
            return self.reply(400, {"error": str(exc)})
        except Exception as exc:
            return self.reply(500, {"error": str(exc)})

    def log_message(self, fmt, *args):
        pass

def start():
    global SERVER, ERROR
    try:
        SERVER = ThreadingHTTPServer(("0.0.0.0", PORT), Handler)
        threading.Thread(target=SERVER.serve_forever, daemon=True).start()
    except OSError as exc:
        ERROR = str(exc)
