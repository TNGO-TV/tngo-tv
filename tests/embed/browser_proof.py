"""Browser proof. Run from the repo root after the production build."""
import html
import shutil
import subprocess
import tempfile
import time
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

from playwright.sync_api import TimeoutError as PlaywrightTimeoutError, expect, sync_playwright

HOST = "https://localhost:14430"
STORE = "https://store.example"
HLS = "https://stream.mux.com/"


def exercise(browser, address, directory, width):
    context = browser.new_context(viewport={"width": width, "height": 900})
    # Only the proof's synthetic HTTPS host needs browser permission to reach the loopback Worker.
    for origin in (HOST, "https://localhost:14431"):
        context.grant_permissions(["local-network-access"], origin=origin)
    page = context.new_page()
    page_errors = []
    page.on("pageerror", lambda error: page_errors.append(str(error)))
    loads = []

    def record(response):
        if response.url.startswith(address + "/embed/"):
            loads.append((response.status, response.headers))

    page.on("response", record)

    def fixture(route):
        request = route.request
        url = urlsplit(request.url)
        if request.url.startswith(address + "/"):
            route.continue_()
        elif request.url == "https://cdn.store.example/tripod.png":
            route.fulfill(path="public/branding/tngo-white.png", content_type="image/png")
        elif request.url.startswith(HLS):
            # Each signed playback manifest is served from the one local HLS rendition.
            name = Path(url.path).name
            file = directory / ("video.m3u8" if name.endswith(".m3u8") else name)
            mime = "application/vnd.apple.mpegurl" if file.suffix == ".m3u8" else "video/mp2t"
            route.fulfill(path=file, content_type=mime, headers={"Access-Control-Allow-Origin": "*"})
        elif url.netloc in ("store.example", "localhost:14430", "localhost:14431"):
            if url.path == "/rig/cart/CT-01":
                route.fulfill(content_type="text/html", body="<main>CT-01</main>")
                return
            params = parse_qs(url.query)
            key = html.escape(params.get("key", ["first"])[0], quote=True)
            video = html.escape(params.get("video", ["film"])[0], quote=True)
            # The slot is sized in the host's HTML, before the external loader arrives.
            route.fulfill(content_type="text/html", body=f'''<!doctype html><style>
                body {{ margin: 0 }} #before {{ height: 140vh }}
                </style><div id="before"></div><div id="slot" style="width:100%;aspect-ratio:16/9;min-height:270px">
                <script async src="{address}/embed.js" data-key="{key}" data-video="{video}"></script></div>
                <p id="after">After</p>''')
        else:
            route.abort()

    context.route("**/*", fixture)

    def load(origin=HOST, video="film", key="first"):
        loads.clear()
        page.goto(f"{origin}/?video={video}&key={key}")
        expect(page.locator("iframe")).to_have_count(0)
        before = page.locator("#after").evaluate("el => el.offsetTop")
        with page.expect_response(lambda r: r.url.startswith(address + "/embed/")) as document:
            page.locator("#slot").scroll_into_view_if_needed()
        assert page.locator("#after").evaluate("el => el.offsetTop") == before
        assert document.value.status == loads[-1][0]
        return page.frame_locator("iframe")

    def play(frame):
        gate = frame.get_by_role("button", name="I am 18 or older")
        # Each page may restore the age confirmation from partitioned session storage.
        button = frame.get_by_role("button", name="Play Official film")
        # The server renders the gate; hydration may then restore an earlier confirmation and remove it.
        deadline = time.monotonic() + 15
        while not button.is_visible():
            if time.monotonic() > deadline:
                raise AssertionError("neither the age gate nor the player became usable")
            try:
                gate.click(timeout=1000)
            except PlaywrightTimeoutError:
                pass
        expect(button).to_be_enabled(timeout=15000)
        button.focus()
        button.press("Enter")
        video = frame.locator("video")
        expect(frame.get_by_role("button", name="Pause video")).to_be_focused()
        assert video.evaluate("v => v.currentSrc.startsWith('blob:')"), "HLS attached through MediaSource"
        return video

    try:
        frame = load()
        policy = loads[-1][1]["content-security-policy"].split("; ")
        assert [rule for rule in policy if rule.startswith("frame-ancestors ")] == ["frame-ancestors " + HOST], policy
        assert "default-src 'self'" in policy and "object-src 'none'" in policy
        assert "x-frame-options" not in loads[-1][1]
        assert "no-store" in loads[-1][1]["cache-control"]
        media = play(frame)
        chip = frame.get_by_role("button", name="COMPACT TRIPOD")
        expect(chip).to_have_count(0)
        media.evaluate("v => { v.currentTime = 11.7 }")
        expect(chip).to_be_visible()
        assert 12 <= media.evaluate("v => v.currentTime") < 18
        chip.focus()
        chip.press("Enter")
        dialog = frame.get_by_role("dialog", name="COMPACT TRIPOD")
        expect(dialog).to_be_visible()
        assert media.evaluate("v => v.paused")
        artwork = dialog.locator("img")
        expect(artwork).to_be_visible()
        artwork.evaluate("img => img.decode()")
        assert artwork.evaluate("img => img.naturalWidth > 0")
        expect(dialog.get_by_text("$120.00")).to_be_visible()
        expect(dialog.get_by_text("2–3 business days")).to_be_visible()
        cart = dialog.get_by_role("link", name="Cart", exact=True)
        expect(cart).to_have_text("Cart", use_inner_text=True)
        expect(cart).to_be_visible()
        expect(cart).to_have_accessible_description("COMPACT TRIPOD")
        cart.focus()
        with context.expect_page() as popup:
            cart.press("Enter")
        expect(popup.value).to_have_url(STORE + "/rig/cart/CT-01")
        expect(popup.value.get_by_text("CT-01")).to_be_visible()
        popup.value.close()
        dialog.get_by_role("button", name="Close").press("Escape")
        expect(dialog).not_to_be_visible()
        expect(chip).to_be_focused()
        media.evaluate("v => { v.currentTime = 17.5 }")
        frame.get_by_role("button", name="Play video").press("Enter")
        expect(chip).to_have_count(0)
        assert media.evaluate("v => v.currentTime >= 18 && !v.paused")
        for origin, video, key, status in [
            ("https://localhost:14431", "film", "first", 403),
            (HOST, "film", "unknown", 403),
            (HOST, "film", "invalid.key", 403),
            (HOST, "other-film", "first", 404),
            (HOST, "draft", "first", 404),
            (HOST, "wrong-size", "first", 404),
            (HOST, "unmeasured", "first", 404),
        ]:
            frame = load(origin, video, key)
            assert loads[-1][0] == status, (video, key, loads[-1][0])
            notice = frame.get_by_role("status")
            expect(notice).to_have_text("This video isn't available here.")
            expect(notice).to_be_visible()
            expect(frame.locator("video")).to_have_count(0)
        # The same released film works with its own creator channel's key and origin.
        frame = load("https://localhost:14431", "other-film", "second")
        play(frame)
        frame = load(video="offline")
        media = play(frame)
        media.evaluate("v => { v.currentTime = 12.5 }")
        media.evaluate("v => new Promise(resolve => v.addEventListener('timeupdate',resolve,{once:true}))")
        expect(frame.get_by_role("button", name="COMPACT TRIPOD")).to_have_count(0)
        assert media.evaluate("v => v.currentTime >= 12.5 && !v.paused")
        assert page.goto(address + "/").status == 200
        home = page.get_by_role("main", name="TNGO TV")
        expect(home).to_be_visible()
        expect(home.locator("a[href]").first).to_be_visible()
        assert page.goto(address + "/watch/films/film").status == 200
        gate = page.get_by_role("button", name="I am 18 or older")
        if gate.is_visible():
            gate.click()
        film = page.get_by_role("region", name="Official film")
        expect(page.get_by_role("heading", name="Official film", exact=True)).to_be_visible()
        film.get_by_role("button", name="Play", exact=True).click()
        expect(film).to_have_attribute("data-playing", "true")
        video = film.locator("video")
        deadline = time.monotonic() + 10
        while video.evaluate("v => v.currentTime") <= 0:
            assert time.monotonic() < deadline, "film clock did not advance after Play"
            time.sleep(0.1)
        film.get_by_role("button", name="Pause", exact=True).click()
        assert film.locator("video").evaluate("v => v.paused")
        assert not page_errors, page_errors
        print(f"{width}px passed", flush=True)
    finally:
        context.close()


def main():
    with tempfile.TemporaryDirectory() as temp:
        directory = Path(temp)
        subprocess.run(["ffmpeg", "-v", "error", "-stream_loop", "-1", "-i", "tests/figma/zinzan-player/film-1920x1080.mp4",
                        "-t", "30", "-c", "copy", "-f", "hls", "-hls_list_size", "0", str(directory / "video.m3u8")], check=True)
        server = subprocess.Popen(["node", "tests/embed/worker.mjs"], stdout=subprocess.PIPE, text=True)
        try:
            address = server.stdout.readline().strip()
            if not address.startswith("http://127.0.0.1:"):
                raise RuntimeError("Local Worker failed to start: " + address)
            with sync_playwright() as p:
                browser = p.chromium.launch(executable_path=shutil.which("chromium"))
                for width in (390, 1440, 1920):
                    exercise(browser, address, directory, width)
                browser.close()
        finally:
            server.terminate()
            server.wait(timeout=15)


if __name__ == "__main__":
    main()
