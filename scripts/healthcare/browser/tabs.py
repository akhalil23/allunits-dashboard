import asyncio, sys
from pathlib import Path
from playwright.async_api import async_playwright, expect
from lovable_playwright_defaults import signed_in_context

MODE = sys.argv[1] if len(sys.argv) > 1 else "desktop"
VP = {"desktop": {"width": 1440, "height": 1800}, "tablet": {"width": 1024, "height": 1366}}[MODE]
OUT = Path(__file__).parent / "screenshots" / (MODE + "-" + (sys.argv[3] if len(sys.argv) > 3 else "dark"))
OUT.mkdir(parents=True, exist_ok=True)
expect.set_options(timeout=15_000)
TABS = ["snapshot", "goals", "explorer", "quarterly", "blockers", "kpi", "budget"]
ONLY = sys.argv[2].split(",") if len(sys.argv) > 2 else TABS

async def main():
    async with async_playwright() as p:
        browser = await p.chromium.launch(headless=True)
        context = await signed_in_context(browser, viewport=VP, has_touch=(MODE == "tablet"))
        page = await context.new_page()
        errors = []
        page.on("pageerror", lambda e: errors.append(f"PAGEERROR: {str(e)[:300]}"))
        page.on("console", lambda m: m.type == "error" and "cannot be given refs" not in m.text and errors.append(f"CONSOLE: {m.text[:200]} || {m.text[-260:]}"))
        THEME = sys.argv[3] if len(sys.argv) > 3 else "dark"
        await page.goto("http://localhost:8080/healthcare", wait_until="domcontentloaded")
        await page.evaluate("t => localStorage.setItem('gsr-theme', t)", THEME)
        try:
            for tab in ONLY:
                await page.goto(f"http://localhost:8080/healthcare?tab={tab}" + ("&goal=4&action=4.2" if tab == "explorer" else ""), wait_until="domcontentloaded")
                await expect(page.get_by_test_id(f"tab-{tab}")).to_be_visible()
                await expect(page.get_by_test_id("hc-ribbon")).to_be_visible()
                main_el = page.get_by_test_id("hc-main")
                h = await main_el.evaluate("e => e.scrollHeight"); ch = await main_el.evaluate("e => e.clientHeight")
                ow = await main_el.evaluate("e => e.scrollWidth - e.clientWidth")
                n = 0; y = 0
                while y < h and n < 4:
                    await main_el.evaluate("(e, y) => e.scrollTo(0, y)", y)
                    await page.wait_for_function("(y) => Math.abs(document.querySelector('[data-testid=hc-main]').scrollTop - y) < 2 || document.querySelector('[data-testid=hc-main]').scrollTop + document.querySelector('[data-testid=hc-main]').clientHeight >= document.querySelector('[data-testid=hc-main]').scrollHeight - 2", arg=y)
                    await page.screenshot(path=str(OUT / f"{tab}_{n+1}.png"))
                    n += 1; y += ch - 80
                print(f"{tab}: ok, content height {h}, shots {n}, horizontal overflow {ow}px")
        except Exception as e:
            print("FAILED at", page.url, "-", str(e)[:400])
            await page.screenshot(path=str(OUT / "failure.png"))
            raise
        finally:
            print("errors:", len(errors)); [print(" ", e) for e in errors[:8]]
        await browser.close()
asyncio.run(main())
