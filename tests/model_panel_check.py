"""The Model panel in headless Chromium against a server started with --dev-mode (python app_live.py --dev-mode --model NAME --port 7871):
playback runs, the Steps and Semantic attention knobs are there (and no Past attention), the solver and schedule menus sit side by side above
the log and reach the server, the phase shares appear in the log. Run: python tests/model_panel_check.py [port]"""
import glob, sys, time
from playwright.sync_api import sync_playwright

port = sys.argv[1] if len(sys.argv) > 1 else "7871"
chrome = glob.glob("/home/esteban/.cache/ms-playwright/chromium-*/chrome-linux64/chrome")[0]
problems = []


def check(cond, text):
    print(("ok   " if cond else "FAIL ") + text)
    if not cond:
        problems.append(text)


with sync_playwright() as p:
    b = p.chromium.launch(executable_path=chrome, args=["--autoplay-policy=no-user-gesture-required"])
    page = b.new_page(viewport={"width": 1600, "height": 1000})
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(f"http://127.0.0.1:{port}/")
    page.wait_for_function("window.__demo && window.__demo.player && window.__demo.player.connected()", timeout=90000)
    g = page.locator("[data-block=generation]")
    text = g.inner_text()
    check("Steps" in text and "Semantic attention" in text, "the Steps and Semantic attention knobs are there")
    check("Past attention" not in text, "no Past attention knob")
    sels = g.locator(".m-dev select")
    check(sels.count() == 2, "two dev menus")
    if sels.count() == 2:
        a, c = sels.nth(0).bounding_box(), sels.nth(1).bounding_box()
        log = g.locator(".m-log").bounding_box()
        check(abs(a["y"] - c["y"]) < 2 and c["x"] > a["x"] + a["width"] - 1, "the menus are side by side")
        check(a["y"] + a["height"] <= log["y"] + 1, "the menus are above the log")
        sels.nth(0).select_option("midpoint"); sels.nth(1).select_option("cosine"); time.sleep(0.5)
        lines = g.locator(".m-log .lines").inner_text()
        check("solver midpoint" in lines and "schedule cosine" in lines, "the menus write to the log")
    page.click("[data-block=generation] [data-ref=play]"); time.sleep(6)
    live = g.locator(".m-log .live").inner_text()
    print(live)
    check("past" in live and "ode" in live and "decode" in live, "the phase shares are in the log line")
    check(not errors, "no page errors: " + "; ".join(errors))
    b.close()
print("FAILED" if problems else "all ok")
sys.exit(1 if problems else 0)
