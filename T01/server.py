"""One loopback origin for the ten T01 image workstations."""
from __future__ import annotations

import argparse
import hashlib
import http.client
import json
import os
import re
import subprocess
import threading
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, unquote, urlsplit

ROOT = Path(__file__).resolve().parents[1]
PAGES = [f'{i:02d}' for i in range(1, 11) if (ROOT / f'{i:02d}' / 'index.html').is_file()]
HOST = '127.0.0.1'
def deployment_id():
    signature = hashlib.sha256(str(ROOT).encode('utf-8'))
    for script in ('server.py', 'vision.py', 'objects.py'):
        signature.update((ROOT / 'T01' / script).read_bytes())
    signature.update(','.join(PAGES).encode('ascii'))
    return signature.hexdigest()[:16]


BUILD = deployment_id()
TYPES = {'.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
         '.html': 'text/html; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png',
         '.jpg': 'image/jpeg', '.webp': 'image/webp', '.json': 'application/json'}
ANALYSIS = threading.Lock()
MAX_BYTES = 16 * 1024 * 1024


def static_file(path):
    if path == '/':
        path = '/T01/web/index.html'
    if path.endswith('/'):
        path += 'index.html'
    match = re.fullmatch(r'/(T01/web|0[1-9]|10)/((?:assets/)?[\w.-]+\.[a-z]+)', unquote(path))
    if not match or match[1] not in [*PAGES, 'T01/web']:
        return None
    folder = ROOT / match[1]
    file = (folder / match[2]).resolve()
    if file.is_relative_to(folder) and file.suffix in TYPES and file.is_file():
        return file
    return None


class LocalServer(ThreadingHTTPServer):
    # On Windows SO_REUSEADDR lets two listeners bind the same live port.
    # A busy port must reach available_server() so the launcher can reuse it.
    allow_reuse_address = os.name != 'nt'


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def handle_one_request(self):
        try:
            super().handle_one_request()
        except ConnectionError:
            # Switching topics may close an in-flight image request.
            self.close_connection = True

    def send_data(self, code, data=b'', mime='text/plain'):
        self.send_response(code)
        self.send_header('Content-Type', mime)
        self.send_header('Cache-Control', 'no-store')
        self.send_header('Content-Length', str(len(data)))
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.send_header('Referrer-Policy', 'no-referrer')
        self.send_header('Content-Security-Policy', "default-src 'self'; img-src 'self' data: blob:; "
                         "style-src 'self' 'unsafe-inline'; object-src 'none'; frame-ancestors 'none'; "
                         "base-uri 'none'; form-action 'self'")
        self.end_headers()
        if self.command != 'HEAD':
            self.wfile.write(data)

    def reply(self, status, payload):
        self.send_data(status, json.dumps(payload, ensure_ascii=False, allow_nan=False).encode('utf-8'),
                       'application/json; charset=utf-8')

    def same_origin(self):
        host = f'{HOST}:{self.server.server_port}'
        return self.headers.get('Host') == host and self.headers.get('Origin', 'http://' + host) == 'http://' + host

    def do_HEAD(self):
        self.do_GET()

    def do_GET(self):
        if not self.same_origin():
            return self.send_data(403)
        path = urlsplit(self.path).path
        if path == '/favicon.ico':
            return self.send_data(204)
        if path == '/api/status':
            return self.reply(200, dict(ready=True, vision=True, pages=PAGES, build=BUILD,
                                        detector='RF-DETR Medium'))
        if path == '/':
            self.send_response(302)
            self.send_header('Location', '/T01/web/index.html')
            self.end_headers()
            return
        if path.strip('/') in PAGES and not path.endswith('/'):
            self.send_response(302)
            self.send_header('Location', path + '/')
            self.end_headers()
            return
        file = static_file(path)
        if not file:
            return self.send_data(404, b'Page not found')
        self.send_data(200, file.read_bytes(), TYPES[file.suffix])

    def do_POST(self):
        url = urlsplit(self.path)
        if url.path != '/api/analyze' or not self.same_origin():
            return self.send_data(403)
        if self.headers.get_content_type() != 'application/octet-stream':
            return self.reply(415, {'error': '仅接受本机页面选择的静态图片。'})
        params = parse_qs(url.query)
        mode = params.get('mode', [''])[0]
        if mode not in PAGES and not (mode == '01' and '10' in PAGES):
            return self.reply(400, {'error': '请从当前套件选择题目。'})
        try:
            size = int(self.headers.get('Content-Length', '0'))
        except ValueError:
            size = 0
        if not 0 < size <= MAX_BYTES:
            return self.reply(413, {'error': '请选择大小在 16 MB 以内的非空图片。'})
        self.connection.settimeout(35)
        try:
            raw = self.rfile.read(size)
        except (TimeoutError, ConnectionError):
            self.close_connection = True
            return
        if len(raw) != size:
            return self.reply(400, {'error': '读取中断，请重新选择图片。'})
        try:
            with ANALYSIS:
                result = self.server.vision.analyze(raw, mode, pose=mode in ('03', '04'))
        except ValueError as exc:
            return self.reply(422, {'error': str(exc)})
        except Exception as exc:
            print('本机识别失败', type(exc).__name__, flush=True)
            return self.reply(500, {'error': '图像分析未完成，请检查图片或重启本机服务。'})
        self.reply(200, result)


def available_server(port):
    if not port:
        return False
    conn = http.client.HTTPConnection(HOST, port, timeout=.6)
    try:
        conn.request('GET', '/api/status')
        response = conn.getresponse()
        return response.status == 200 and json.loads(response.read(4096)).get('build') == BUILD
    except (OSError, http.client.HTTPException, ValueError, AttributeError):
        return False
    finally:
        conn.close()


def open_page(port, page, launch):
    path = f'/{page}/' if page else '/'
    url = f'http://{HOST}:{port}{path}'
    print('平安街区  ' + url, flush=True)
    if not launch:
        return
    for variable in ('LOCALAPPDATA', 'ProgramFiles', 'ProgramFiles(x86)'):
        base = os.environ.get(variable)
        if base:
            chrome = Path(base) / 'Google/Chrome/Application/chrome.exe'
            if chrome.is_file():
                subprocess.Popen([str(chrome), url])
                return
    webbrowser.open(url)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('page', nargs='?', choices=PAGES)
    parser.add_argument('--port', type=int, default=18771)
    parser.add_argument('--no-browser', action='store_true')
    args = parser.parse_args()
    if not PAGES:
        raise SystemExit('请完整解压压缩包，再运行启动脚本。')
    for port in range(args.port, min(args.port + 10, 65536)):
        try:
            server = LocalServer((HOST, port), Handler)
            break
        except OSError:
            if available_server(port):
                open_page(port, args.page, not args.no_browser)
                return
    else:
        raise SystemExit('本机端口繁忙，请关闭其他演示窗口后重试。')
    with server:
        print('正在载入本地模型，请保留这个窗口。按 Ctrl+C 可退出。', flush=True)
        from vision import Vision
        server.vision = Vision(PAGES)
        open_page(server.server_port, args.page, not args.no_browser)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            print('本机服务已退出。')


if __name__ == '__main__':
    main()
