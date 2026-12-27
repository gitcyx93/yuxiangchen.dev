#!/usr/bin/env python3
"""Playwright verification and screenshot script for interactive web works."""
import argparse
import functools
import http.server
import os
import socketserver
import sys
import threading
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright

DIST_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "dist"))


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, format, *args):
        pass


def start_server():
    handler = functools.partial(QuietHandler, directory=DIST_DIR)
    httpd = socketserver.TCPServer(("127.0.0.1", 0), handler)
    port = httpd.server_address[1]
    thread = threading.Thread(target=httpd.serve_forever, daemon=True)
    thread.start()
    return httpd, f"http://127.0.0.1:{port}"


def attach_monitors(page, base_url):
    console_errors = []
    page_errors = []
    external_reqs = []

    def on_console(msg):
        if msg.type == "error":
            console_errors.append(msg.text)

    def on_pageerror(err):
        page_errors.append(str(err))

    def on_request(req):
        url = req.url
        if url.startswith(("data:", "blob:", "about:")):
            return
        host = urlparse(url).hostname
        if host not in ("127.0.0.1", "localhost"):
            external_reqs.append(url)

    page.on("console", on_console)
    page.on("pageerror", on_pageerror)
    page.on("request", on_request)
    return console_errors, page_errors, external_reqs


def assert_no_issues(label, console_errors, page_errors, external_reqs):
    assert not console_errors, f"[{label}] console errors: {console_errors}"
    assert not page_errors, f"[{label}] page errors: {page_errors}"
    assert not external_reqs, f"[{label}] external requests: {external_reqs}"


def check_layout(page, label):
    metrics = page.evaluate(
        """() => ({
            sw: document.documentElement.scrollWidth,
            cw: document.documentElement.clientWidth,
            bodyText: document.body.innerText.trim().length,
        })"""
    )
    assert metrics["bodyText"] > 10, f"[{label}] empty body"
    assert metrics["sw"] <= metrics["cw"] + 1, (
        f"[{label}] horizontal overflow: scrollWidth={metrics['sw']} > clientWidth={metrics['cw']}"
    )


def verify_trilingual_and_home(browser, base_url, slug):
    titles = {}
    for lang, path, home in [
        ("zh", f"/{slug}/", "/"),
        ("en", f"/en/{slug}/", "/en/"),
        ("ja", f"/ja/{slug}/", "/ja/"),
    ]:
        ctx = browser.new_context(viewport={"width": 1280, "height": 860})
        page = ctx.new_page()
        ce, pe, er = attach_monitors(page, base_url)
        resp = page.goto(base_url + home, wait_until="networkidle")
        assert resp and resp.status == 200, f"Home {home} failed"
        link = page.locator(f'a[href="{path}"]')
        assert link.count() >= 1, f"Home {home} missing link to {path}"

        resp = page.goto(base_url + path, wait_until="networkidle")
        assert resp and resp.status == 200, f"Work {path} returned {resp.status if resp else None}"
        check_layout(page, f"{slug}:{lang}:1280")
        h1 = page.locator("h1").first.inner_text().strip()
        assert h1, f"{path} missing h1"
        titles[lang] = h1
        assert_no_issues(f"{slug}:{lang}:1280", ce, pe, er)
        ctx.close()
    assert len(set(titles.values())) == 3, f"Expected 3 distinct localized titles, got {titles}"
    print(f"PASS trilingual & home links for {slug}: {titles}")


def verify_musicbox(browser, base_url, shots_dir=None, shot_prefix="musicbox"):
    verify_trilingual_and_home(browser, base_url, "musicbox")

    for width, height, tag in [(1280, 860, "1280"), (390, 844, "390")]:
        ctx = browser.new_context(viewport={"width": width, "height": height}, device_scale_factor=2)
        page = ctx.new_page()
        ce, pe, er = attach_monitors(page, base_url)
        page.goto(base_url + "/musicbox/", wait_until="networkidle")
        page.wait_for_timeout(250)
        check_layout(page, f"musicbox:{tag}")

        # Canvas must be rendered with real pixels
        non_empty = page.evaluate(
            """() => {
                const c = document.querySelector('#stage');
                if (!c) return false;
                const d = c.getContext('2d').getImageData(0, 0, Math.min(c.width, 64), Math.min(c.height, 64)).data;
                let diff = 0;
                for (let i = 4; i < d.length; i += 4) {
                    if (d[i] !== d[0] || d[i+1] !== d[1] || d[i+2] !== d[2]) diff++;
                }
                return diff > 20;
            }"""
        )
        assert non_empty, f"musicbox:{tag} canvas appears blank"

        # Keyboard cranking advances beat/step
        crank = page.locator("#crank-control")
        assert crank.count() == 1, "missing #crank-control"
        before_angle = float(page.locator("[data-angle]").first.get_attribute("data-angle") or "0")
        crank.focus()
        for _ in range(4):
            page.keyboard.press("ArrowRight")
            page.wait_for_timeout(60)
        after_angle = float(page.locator("[data-angle]").first.get_attribute("data-angle") or "0")
        assert after_angle > before_angle, f"crank angle did not advance: {before_angle} -> {after_angle}"

        # Switch preset updates hash and lang links
        presets = page.locator("[data-preset]")
        assert presets.count() >= 3, "expected at least 3 melody presets"
        presets.nth(1).click()
        page.wait_for_timeout(150)
        h1 = page.evaluate("() => location.hash")
        assert h1.startswith("#box="), f"expected #box= hash after preset switch, got {h1!r}"

        # Toggle a pin cell via synthetic click
        pin_btn = page.locator(".pin-cell").first
        assert pin_btn.count() == 1, "missing .pin-cell pin editor buttons"
        pressed_before = pin_btn.get_attribute("aria-pressed")
        pin_btn.click()
        page.wait_for_timeout(100)
        pressed_after = pin_btn.get_attribute("aria-pressed")
        assert pressed_before != pressed_after, "pin cell did not toggle"

        if shots_dir:
            # Switch back to preset 0 for clean hero screenshot after cranking a little
            presets.nth(0).click()
            page.wait_for_timeout(180)
            out_path = os.path.join(shots_dir, f"{shot_prefix}-{tag}.png")
            page.screenshot(path=out_path, full_page=True)
            print(f"Saved screenshot: {out_path}")

        assert_no_issues(f"musicbox:{tag}", ce, pe, er)
        ctx.close()

    # Reduced motion check
    ctx = browser.new_context(viewport={"width": 1280, "height": 860}, reduced_motion="reduce")
    page = ctx.new_page()
    ce, pe, er = attach_monitors(page, base_url)
    page.goto(base_url + "/musicbox/", wait_until="networkidle")
    page.locator("#crank-control").focus()
    page.keyboard.press("Space")
    page.wait_for_timeout(120)
    assert_no_issues("musicbox:reduced-motion", ce, pe, er)
    ctx.close()
    print("PASS musicbox full suite")


def verify_lantern(browser, base_url, shots_dir=None, shot_prefix="lantern"):
    verify_trilingual_and_home(browser, base_url, "lantern")

    for width, height, tag in [(1280, 860, "1280"), (390, 844, "390")]:
        ctx = browser.new_context(viewport={"width": width, "height": height}, device_scale_factor=2)
        page = ctx.new_page()
        ce, pe, er = attach_monitors(page, base_url)
        page.goto(base_url + "/lantern/", wait_until="networkidle")
        page.wait_for_timeout(250)
        check_layout(page, f"lantern:{tag}")

        # Canvas must render non-blank garden scene
        non_empty = page.evaluate(
            """() => {
                const c = document.querySelector('#garden');
                if (!c) return false;
                const d = c.getContext('2d').getImageData(0, 0, Math.min(c.width, 64), Math.min(c.height, 64)).data;
                let diff = 0;
                for (let i = 4; i < d.length; i += 4) {
                    if (d[i] !== d[0] || d[i+1] !== d[1] || d[i+2] !== d[2]) diff++;
                }
                return diff > 20;
            }"""
        )
        assert non_empty, f"lantern:{tag} canvas appears blank"

        # 4 interactive garden hotspots exist and respond to click/keyboard
        lamp_btn = page.locator("#spot-lamp")
        bamboo_btn = page.locator("#spot-bamboo")
        basin_btn = page.locator("#spot-basin")
        maple_btn = page.locator("#spot-maple")
        for name, loc in [("lamp", lamp_btn), ("bamboo", bamboo_btn), ("basin", basin_btn), ("maple", maple_btn)]:
            assert loc.count() == 1, f"missing #spot-{name}"

        # Click lantern flame cycles glow level (e.g. 1 -> 2 -> 0) and updates hash
        state_el = page.locator("#garden-state")
        lvl0 = state_el.get_attribute("data-flame")
        lamp_btn.click()
        page.wait_for_timeout(120)
        lvl1 = state_el.get_attribute("data-flame")
        assert lvl1 != lvl0, f"lantern flame level did not change on click: {lvl0}"

        # Keyboard activate bamboo shishi-odoshi & maple branch
        bamboo_btn.focus()
        page.keyboard.press("Enter")
        page.wait_for_timeout(120)
        maple_btn.focus()
        page.keyboard.press("Space")
        page.wait_for_timeout(120)
        basin_btn.click()
        page.wait_for_timeout(120)

        # Rain control switches rain mode and syncs hash
        rain_btns = page.locator("[data-rain]")
        assert rain_btns.count() == 3, "expected 3 rain intensity controls"
        rain_btns.nth(1).click()
        page.wait_for_timeout(160)
        h = page.evaluate("() => location.hash")
        assert h.startswith("#garden="), f"expected #garden= hash, got {h!r}"

        if shots_dir:
            # Make sure lantern is glowing brightly for rich hero screenshot
            while page.locator("#garden-state").get_attribute("data-flame") != "2":
                lamp_btn.click()
                page.wait_for_timeout(80)
            maple_btn.click()
            page.wait_for_timeout(240)
            out_path = os.path.join(shots_dir, f"{shot_prefix}-{tag}.png")
            page.screenshot(path=out_path, full_page=True)
            print(f"Saved screenshot: {out_path}")

        assert_no_issues(f"lantern:{tag}", ce, pe, er)
        ctx.close()

    # Reduced motion check
    ctx = browser.new_context(viewport={"width": 1280, "height": 860}, reduced_motion="reduce")
    page = ctx.new_page()
    ce, pe, er = attach_monitors(page, base_url)
    page.goto(base_url + "/lantern/", wait_until="networkidle")
    page.locator("#spot-lamp").click()
    page.wait_for_timeout(120)
    assert_no_issues("lantern:reduced-motion", ce, pe, er)
    ctx.close()
    print("PASS lantern full suite")


def verify_herbarium(browser, base_url, shots_dir=None, shot_prefix="herbarium"):
    verify_trilingual_and_home(browser, base_url, "herbarium")

    for width, height, tag in [(1280, 860, "1280"), (390, 844, "390")]:
        ctx = browser.new_context(viewport={"width": width, "height": height}, device_scale_factor=2, has_touch=width == 390)
        page = ctx.new_page()
        ce, pe, er = attach_monitors(page, base_url)
        page.goto(base_url + "/herbarium/", wait_until="networkidle")
        page.wait_for_timeout(250)
        check_layout(page, f"herbarium:{tag}")

        # Canvas must render non-blank folio
        non_empty = page.evaluate(
            """() => {
                const c = document.querySelector('#folio');
                if (!c) return false;
                const d = c.getContext('2d').getImageData(0, 0, Math.min(c.width, 64), Math.min(c.height, 64)).data;
                let diff = 0;
                for (let i = 4; i < d.length; i += 4) {
                    if (d[i] !== d[0] || d[i+1] !== d[1] || d[i+2] !== d[2]) diff++;
                }
                return diff > 10;
            }"""
        )
        assert non_empty, f"herbarium:{tag} canvas appears blank"

        state = page.locator("#folio-state")
        count0 = int(state.get_attribute("data-count") or "0")
        assert count0 >= 2, f"expected starter arrangement with >=2 specimens, got {count0}"

        first_angle = state.get_attribute('data-selected-rot')
        # Add a specimen from the 6-item tray
        spec_btns = page.locator("[data-specimen]")
        assert spec_btns.count() == 6, f"expected 6 specimen tray buttons, got {spec_btns.count()}"
        spec_btns.nth(5).click()
        page.wait_for_timeout(120)
        count1 = int(state.get_attribute("data-count") or "0")
        assert count1 == count0 + 1, f"expected specimen count to increase {count0} -> {count1}"

        # Keyboard rotate and toggle tape on selected specimen
        canvas_el = page.locator("#folio")
        canvas_el.focus()
        rot_before = state.get_attribute("data-selected-rot")
        page.keyboard.press("]")
        page.keyboard.press("t")
        page.wait_for_timeout(100)
        rot_after = state.get_attribute("data-selected-rot")
        assert rot_before != rot_after, f"keyboard rotation failed: {rot_before} -> {rot_after}"

        # Paper tint buttons & layout presets
        paper_btns = page.locator("[data-paper]")
        assert paper_btns.count() == 3, "expected 3 paper tint options"
        paper_btns.nth(2).click()
        page.wait_for_timeout(80)

        # Specimen caption note updates hash
        note_input = page.locator("#specimen-note")
        note_input.fill("弥彦山道 · 十一月")
        page.wait_for_timeout(120)
        h = page.evaluate("() => location.hash")
        assert h.startswith("#sheet="), f"expected #sheet= hash, got {h!r}"

        # Verify PNG export button works without errors
        export_btn = page.locator("#export-btn")
        assert export_btn.count() == 1, "missing #export-btn"
        png_ok = page.evaluate("() => document.querySelector('#folio').toDataURL('image/png').startsWith('data:image/png')")
        assert png_ok, "canvas PNG export failed"

        def saved_card():
            with page.expect_download() as download:
                export_btn.click()
            return download.value.path().read_bytes()

        original = saved_card()
        assert original.startswith(b'\x89PNG\r\n\x1a\n')
        page.reload(wait_until="networkidle")
        assert note_input.input_value() == "弥彦山道 · 十一月"
        assert saved_card() == original, "shared sheet changed the exported illustration"
        assert page.locator('.langs a').first.get_attribute('href').endswith(h), "language switch loses shared sheet"
        canvas_el.focus()
        page.keyboard.press('Space')
        assert state.get_attribute('data-selected-rot') == first_angle, 'keyboard cannot cycle specimens'

        if width == 390:
            page.locator('[data-layout]').nth(2).tap()
            assert state.get_attribute('data-count') == '0'
            spec_btns.first.tap()
            position = page.url.split('|')[1].split(':')
            box = canvas_el.bounding_box()
            x = box['x'] + box['width'] * (36 + float(position[1]) * 1008) / 1080
            y = box['y'] + box['height'] * (36 + float(position[2]) * 1148) / 1220
            touch = ctx.new_cdp_session(page)
            for event, points in [('touchStart', [{'x': x, 'y': y}]),
                                  ('touchMove', [{'x': x + 42, 'y': y}]), ('touchEnd', [])]:
                touch.send('Input.dispatchTouchEvent', {'type': event, 'touchPoints': points})
            page.wait_for_function('x => Number(location.hash.split("|")[1].split(":")[1]) > x + 0.1', arg=float(position[1]), timeout=2000)
            touch.detach()

        if shots_dir:
            # Restore curated starter arrangement 0 + cotton paper for crisp gallery screenshot
            page.locator("[data-layout]").nth(0).click()
            paper_btns.nth(0).click()
            page.goto(base_url + '/herbarium/', wait_until='networkidle')
            page.wait_for_timeout(200)
            out_path = os.path.join(shots_dir, f"{shot_prefix}-{tag}.png")
            page.screenshot(path=out_path, full_page=True)
            print(f"Saved screenshot: {out_path}")

        assert_no_issues(f"herbarium:{tag}", ce, pe, er)
        ctx.close()

    # Reduced motion check
    ctx = browser.new_context(viewport={"width": 1280, "height": 860}, reduced_motion="reduce")
    page = ctx.new_page()
    ce, pe, er = attach_monitors(page, base_url)
    page.goto(base_url + "/herbarium/", wait_until="networkidle")
    page.locator("[data-specimen]").first.click()
    assert page.locator('[data-specimen]').first.evaluate('el => getComputedStyle(el).transitionDuration') == '0s'
    page.wait_for_timeout(100)
    assert_no_issues("herbarium:reduced-motion", ce, pe, er)
    ctx.close()
    print("PASS herbarium full suite")


def verify_smoke(browser, base_url):
    for path in ["/", "/en/", "/ja/", "/pond/", "/tiles/", "/chime/", "/optics/", "/sea/"]:
        ctx = browser.new_context(viewport={"width": 1280, "height": 860})
        page = ctx.new_page()
        ce, pe, er = attach_monitors(page, base_url)
        resp = page.goto(base_url + path, wait_until="networkidle")
        assert resp and resp.status == 200, f"Smoke failed on {path}"
        assert_no_issues(f"smoke:{path}", ce, pe, er)
        ctx.close()
    print("PASS smoke check on 8 existing pages")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--work", choices=["musicbox", "lantern", "herbarium", "smoke"], required=True)
    parser.add_argument("--shots", default=None)
    parser.add_argument("--prefix", default=None)
    args = parser.parse_args()

    httpd, base_url = start_server()
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch()
            try:
                if args.work == "smoke":
                    verify_smoke(browser, base_url)
                elif args.work == "musicbox":
                    verify_musicbox(browser, base_url, args.shots, args.prefix or "musicbox")
                elif args.work == "lantern":
                    verify_lantern(browser, base_url, args.shots, args.prefix or "lantern")
                elif args.work == "herbarium":
                    verify_herbarium(browser, base_url, args.shots, args.prefix or "herbarium")
                else:
                    raise NotImplementedError(args.work)
            finally:
                browser.close()
    finally:
        httpd.shutdown()


if __name__ == "__main__":
    main()
