"""Galaxy Device Issue Triage Console - static + API server.

Python standard library only. No pip install, no external framework.
Run:
    py server.py            (Windows)
    python server.py
    python3 server.py       (macOS / Linux)

Options:
    --host 127.0.0.1  (default)
    --port 8000       (default)

Routes:
    GET  /                 -> index.html
    GET  /index.html       -> index.html
    GET  /src/app.js       -> src/app.js
    GET  /src/styles.css   -> src/styles.css
    GET  /api/health       -> {"ok": true, "service": "galaxy-issue-triage"}
    GET  /api/issues       -> data/issues.json (re-read every request)
    POST /api/triage       -> classification result for one issue
"""

import argparse
import json
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

BASE = Path(__file__).resolve().parent
DATA_FILE = BASE / "data" / "issues.json"

# Only these paths are served as static files (no directory traversal).
STATIC_ROUTES = {
    "/": (BASE / "index.html", "text/html; charset=utf-8"),
    "/index.html": (BASE / "index.html", "text/html; charset=utf-8"),
    "/src/app.js": (BASE / "src" / "app.js", "text/javascript; charset=utf-8"),
    "/src/styles.css": (BASE / "src" / "styles.css", "text/css; charset=utf-8"),
}

CRITICAL_AREAS = ("Camera", "Battery", "Connectivity", "Foldable UX")
OWNER_BY_AREA = {
    "Camera": "Camera QA",
    "Battery": "Power QA",
    "Connectivity": "Connectivity QA",
    "Foldable UX": "Foldable UX QA",
    "Performance": "Performance QA",
    "UI": "UX QA",
}


def classify_issue(issue):
    """Classify one issue according to tasks/acceptance.json."""
    area = issue.get("area")
    severity = issue.get("severity")
    impact_scope = issue.get("impactScope")
    repro_rate = issue.get("reproRate")

    priority = "P2"
    if (severity == "High" and impact_scope in ("System", "Multi-device")) or (
        isinstance(repro_rate, (int, float)) and repro_rate >= 70 and area in CRITICAL_AREAS
    ):
        priority = "P0"
    elif severity == "Medium" or (
        isinstance(repro_rate, (int, float)) and repro_rate >= 40
    ) or impact_scope == "App-wide":
        priority = "P1"

    required_tests = ["Smoke"]
    if priority in ("P0", "P1"):
        required_tests.append("Regression")
    if impact_scope == "Multi-device":
        required_tests.append("Device Matrix")
    if area == "Camera":
        required_tests.append("Camera Smoke")
    if area == "Battery":
        required_tests.append("Battery Drain")
    if area == "Connectivity":
        required_tests.append("Reconnect")
    if area == "Foldable UX":
        required_tests.append("Foldable Layout")

    deduped_tests = []
    for test_name in required_tests:
        if test_name not in deduped_tests:
            deduped_tests.append(test_name)

    owner_review = priority == "P0" or (
        priority == "P1" and area in ("Camera", "Battery", "Connectivity", "Foldable UX")
    )

    return {
        "id": issue.get("id"),
        "priority": priority,
        "requiredTests": deduped_tests,
        "ownerReview": owner_review,
        "owner": OWNER_BY_AREA.get(area, ""),
        "reasons": [],
    }


class Handler(BaseHTTPRequestHandler):
    server_version = "GalaxyTriage/0.1"

    def _send_json(self, obj, code=200):
        body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _send_file(self, path, ctype):
        try:
            data = path.read_bytes()
        except FileNotFoundError:
            self._send_json({"error": "file not found", "path": self.path}, 404)
            return
        self.send_response(200)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        path = self.path.split("?", 1)[0]
        if path == "/api/health":
            self._send_json({"ok": True, "service": "galaxy-issue-triage"})
            return
        if path == "/api/issues":
            try:
                # Re-read every request so new data shows up on browser refresh.
                text = DATA_FILE.read_text(encoding="utf-8-sig")
                issues = json.loads(text)
            except FileNotFoundError:
                self._send_json({"error": "issues.json not found"}, 500)
                return
            except json.JSONDecodeError as exc:
                self._send_json({"error": "issues.json is not valid JSON", "detail": str(exc)}, 500)
                return
            self._send_json(issues)
            return
        if path in STATIC_ROUTES:
            file_path, ctype = STATIC_ROUTES[path]
            self._send_file(file_path, ctype)
            return
        self._send_json({"error": "not found", "path": path}, 404)

    def do_POST(self):
        path = self.path.split("?", 1)[0]
        if path == "/api/triage":
            try:
                length = int(self.headers.get("Content-Length") or 0)
            except ValueError:
                length = 0
            raw = self.rfile.read(length) if length > 0 else b"{}"
            try:
                issue = json.loads(raw.decode("utf-8"))
            except (json.JSONDecodeError, UnicodeDecodeError):
                self._send_json({"error": "request body is not valid JSON"}, 400)
                return
            self._send_json(classify_issue(issue))
            return
        self._send_json({"error": "not found", "path": path}, 404)

    def log_message(self, *args):
        # Keep the console quiet; tests capture responses over HTTP.
        return


def main():
    parser = argparse.ArgumentParser(description="Galaxy Device Issue Triage Console server")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8000)
    args = parser.parse_args()

    httpd = ThreadingHTTPServer((args.host, args.port), Handler)
    print("[server] galaxy-issue-triage listening on http://%s:%d" % (args.host, args.port))
    print("[server] press Ctrl+C to stop")
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\n[server] stopping")
    finally:
        httpd.server_close()


if __name__ == "__main__":
    main()
