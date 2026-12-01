"""Yankı: standard-library HTTP server and lightweight shared-room API."""

from __future__ import annotations

import hashlib
import json
import secrets
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, unquote, urlparse

ROOT = Path(__file__).resolve().parent
DATA_DIR = ROOT / "data"
DB_FILE = DATA_DIR / "rooms.json"
import os
PORT = int(os.environ.get("PORT", 3000))
LOCK = threading.RLock()

DATA_DIR.mkdir(exist_ok=True)
try:
    ROOMS = json.loads(DB_FILE.read_text(encoding="utf-8"))
except (OSError, json.JSONDecodeError):
    ROOMS = {}


def save_rooms() -> None:
    DATA_DIR.mkdir(exist_ok=True)
    temporary = DB_FILE.with_suffix(".tmp")
    temporary.write_text(json.dumps(ROOMS, ensure_ascii=False, indent=2), encoding="utf-8")
    temporary.replace(DB_FILE)


def clean(value: object, limit: int) -> str:
    return str(value or "").strip()[:limit]


def room_view(room: dict) -> dict:
    online = sum(1 for member in room["members"].values() if int(time.time() * 1000) - member["seen"] < 45_000)
    return {"id": room["id"], "name": room["name"], "online": online}


class YankiHandler(BaseHTTPRequestHandler):
    server_version = "YankiPython/1.0"

    def log_message(self, fmt: str, *args: object) -> None:
        print(f"{self.address_string()} - {fmt % args}")

    def reply(self, status: int, payload: object) -> None:
        data = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def read_body(self) -> dict:
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if length > 24_000:
                raise ValueError("İstek çok büyük.")
            return json.loads(self.rfile.read(length) or b"{}")
        except (ValueError, json.JSONDecodeError) as exc:
            raise ValueError("Geçersiz veri.") from exc

    def do_GET(self) -> None:
        parsed = urlparse(self.path)
        path = unquote(parsed.path)
        if path == "/api/health":
            return self.reply(200, {"ok": True})

        parts = path.strip("/").split("/")
        if len(parts) in (3, 4) and parts[0:2] == ["api", "rooms"]:
            room_id = parts[2]
            action = parts[3] if len(parts) == 4 else ""
            with LOCK:
                room = ROOMS.get(room_id)
                if not room:
                    return self.reply(404, {"error": "Bu davet koduyla sohbet bulunamadı."})
                if action == "" or action == "join":
                    return self.reply(200, {"room": room_view(room)})
                if action == "messages":
                    query = parse_qs(parsed.query)
                    user_id = clean(query.get("userId", [""])[0], 80)
                    name = clean(query.get("name", [""])[0], 32)
                    if user_id and name:
                        room["members"][user_id] = {"name": name, "seen": int(time.time() * 1000)}
                        save_rooms()
                    return self.reply(200, {"room": room_view(room), "messages": room["messages"][-250:]})

        if path == "/":
            path = "/index.html"
        target = (ROOT / path.lstrip("/")).resolve()
        if not target.is_relative_to(ROOT) or not target.is_file():
            self.send_error(404, "Dosya bulunamadı")
            return
        data = target.read_bytes()
        content_types = {
            ".html": "text/html; charset=utf-8",
            ".css": "text/css; charset=utf-8",
            ".js": "text/javascript; charset=utf-8",
            ".webmanifest": "application/manifest+json; charset=utf-8",
            ".svg": "image/svg+xml; charset=utf-8",
        }
        self.send_response(200)
        self.send_header("Content-Type", content_types.get(target.suffix, "application/octet-stream"))
        self.send_header("Cache-Control", "no-cache")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_POST(self) -> None:
        path = unquote(urlparse(self.path).path)
        try:
            body = self.read_body()
        except ValueError as exc:
            return self.reply(400, {"error": str(exc)})

        if path == "/api/rooms":
            name = clean(body.get("name"), 50)
            creator = clean(body.get("creator"), 32)
            user_id = clean(body.get("userId"), 80)
            if not name or not creator or not user_id:
                return self.reply(400, {"error": "Grup adı ve görünen ad gerekli."})
            room_id = secrets.token_urlsafe(9)
            now = int(time.time() * 1000)
            with LOCK:
                ROOMS[room_id] = {
                    "id": room_id,
                    "name": name,
                    "createdAt": now,
                    "members": {user_id: {"name": creator, "seen": now}},
                    "messages": [],
                }
                save_rooms()
                return self.reply(201, {"room": room_view(ROOMS[room_id])})

        parts = path.strip("/").split("/")
        if len(parts) != 4 or parts[0:2] != ["api", "rooms"]:
            return self.reply(404, {"error": "Bulunamadı."})
        room_id, action = parts[2], parts[3]
        with LOCK:
            room = ROOMS.get(room_id)
            if not room:
                return self.reply(404, {"error": "Bu davet koduyla sohbet bulunamadı."})
            user_id = clean(body.get("userId"), 80)
            name = clean(body.get("name"), 32)
            if action == "join":
                if not user_id or not name:
                    return self.reply(400, {"error": "Görünen adını ekle, sonra tekrar dene."})
                room["members"][user_id] = {"name": name, "seen": int(time.time() * 1000)}
                save_rooms()
                return self.reply(200, {"room": room_view(room)})
            if action == "messages":
                text = clean(body.get("text"), 2000)
                if not user_id or not name or not text:
                    return self.reply(400, {"error": "Mesaj boş olamaz."})
                now = int(time.time() * 1000)
                room["members"][user_id] = {"name": name, "seen": now}
                previous_id = room["messages"][-1]["id"] if room["messages"] else 0
                color_seed = int(hashlib.sha1(user_id.encode()).hexdigest()[:2], 16) % 4
                colors = ["#78959a", "#bd8d6f", "#849d83", "#9c8bb2"]
                message = {"id": max(now, previous_id + 1), "userId": user_id, "name": name, "text": text,
                           "createdAt": now, "color": colors[color_seed]}
                room["messages"].append(message)
                room["messages"] = room["messages"][-1000:]
                save_rooms()
                return self.reply(201, {"message": message})
        return self.reply(405, {"error": "Bu işlem desteklenmiyor."})


if __name__ == "__main__":
    try:
        server = ThreadingHTTPServer(("0.0.0.0", PORT), YankiHandler)
        print(f"Yankı hazır: http://localhost:{PORT}")
        print("Bu pencereyi açık bırak. Durdurmak için Ctrl+C.")
        server.serve_forever()
    except OSError as exc:
        print(f"Sunucu başlatılamadı: {exc}")
        print("3000 portu kullanımda olabilir. Açık Yankı sunucusunu kapatıp tekrar dene.")
