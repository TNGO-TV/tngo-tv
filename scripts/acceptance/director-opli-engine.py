"""Explicit loopback harness for unmodified Opli fa805e7. No render doubles or provider transport."""
import hashlib
import json
import os
from pathlib import Path
import socket
import sys

config = json.load(sys.stdin)
root = Path(config["data"]).resolve()
root.mkdir(parents=True, exist_ok=True, mode=0o700)
os.environ["STUDIO_DATA_DIR"] = str(root / "projects")
os.environ["STUDIO_TENANT_KEYS"] = json.dumps(config["keys"])
os.environ["STUDIO_PRIVATE_REVIEW_ENABLED"] = "1"
os.environ.pop("STUDIO_ACCESS_KEY", None)
if config.get("artifactDecisions"):
    os.environ["STUDIO_ARTIFACT_REVIEW_ROLES"] = json.dumps({"editorial_a": "reviewer", "editorial_b": "viewer"})

from PIL import Image, ImageDraw

# Neutral synthetic brand proof permits the engine's real, separate approval action.
logo = root / "synthetic-mark.png"
image = Image.new("RGBA", (160, 64), "#315d61")
ImageDraw.Draw(image).rectangle((16, 16, 144, 48), outline="#ffffff", width=3)
image.save(logo)
font = Path("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf")
assert font.is_file()
digest = lambda p: hashlib.sha256(p.read_bytes()).hexdigest()
brand = root / "synthetic-brand.json"
brand.write_text(json.dumps({"id": "synthetic-editorial", "approved_by": "offline-harness",
    "background": "#102024", "foreground": "#ffffff", "accent": "#b6d98a",
    "font_path": str(font), "font_sha256": digest(font), "logo_path": str(logo), "logo_sha256": digest(logo)}))
os.environ["STUDIO_BRAND_FILE"] = str(brand)
os.environ["STUDIO_BRAND_SHA256"] = digest(brand)

# No DNS/provider sockets. The server accepts loopback HTTP; FFmpeg consumes local originals only.
original_connect = socket.socket.connect
original_connect_ex = socket.socket.connect_ex
def local_address(address):
    return isinstance(address, tuple) and address[0] in ("127.0.0.1", "::1")
def connect(self, address):
    if self.family in (socket.AF_INET, socket.AF_INET6) and not local_address(address):
        raise RuntimeError("External network forbidden in Director offline proof")
    return original_connect(self, address)
def connect_ex(self, address):
    if self.family in (socket.AF_INET, socket.AF_INET6) and not local_address(address):
        raise RuntimeError("External network forbidden in Director offline proof")
    return original_connect_ex(self, address)
socket.socket.connect = connect
socket.socket.connect_ex = connect_ex

from opli_studio import web
from opli_studio.private_review import OfflineReviewGateway, get_review_gateway
import uvicorn

gateway = OfflineReviewGateway()
web.app.dependency_overrides[get_review_gateway] = lambda: gateway
uvicorn.run(web.app, host="127.0.0.1", port=config["port"], access_log=False, log_level="warning")
