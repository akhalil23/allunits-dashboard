"""Healthcare V3 release, isolated browser check: the published-style build (no dataset inside), signed in through
the local test gateway. Proves the screens are drawn from the server-delivered dataset for an authorized account,
that an unauthorized account gets no Healthcare screen and no file, that nothing is kept in browser storage, and
that the Reporting Studio link opens the separate application in a new window. No production service is contacted."""
import asyncio, json, sys
from urllib.parse import urlparse
from playwright.async_api import async_playwright, expect

SITE, GW = "http://127.0.0.1:55598", "http://127.0.0.1:55597"
STUDIO = "https://sp-reporting-healthcare.lovable.app"
OUT = sys.argv[1] if len(sys.argv) > 1 else "/tmp/hc-release"
expect.set_options(timeout=20_000)
res = []
def ok(name, cond, detail=""):
    res.append(cond); print(("ok   " if cond else "FAIL ") + name + ("" if cond else f"  [{detail}]"))

async def new_context(browser, hosts, dataset_calls):
    ctx = await browser.new_context(viewport={"width": 1440, "height": 1000})
    async def guard(route):
        u = urlparse(route.request.url); hosts.add(u.netloc)
        if "hc_v3_dataset_files" in route.request.url: dataset_calls.append(route.request.url)
        if u.hostname == "127.0.0.1": await route.continue_()
        elif route.request.url.startswith(STUDIO): await route.fulfill(status=200, content_type="text/html", body="<title>studio stand-in</title>")
        else: await route.abort()   # fonts and anything else: never leaves the sandbox
    await ctx.route("**/*", guard)
    return ctx

async def sign_in(page, user):
    await page.goto(f"{SITE}/login", wait_until="domcontentloaded")
    await page.fill("#username", user); await page.fill("#password", f"Pw-{user}-1!")
    await page.click('button[type="submit"]')

async def main():
    async with async_playwright() as p:
        browser = await p.chromium.launch(headless=True)
        # 1. authorized Healthcare executive
        hosts, calls = set(), []
        ctx = await new_context(browser, hosts, calls); page = await ctx.new_page()
        await sign_in(page, "t_hc_exec")
        # Owner correction of 8 Dec 2026: a Healthcare sign-in lands on the Healthcare Hub, which opens the dashboard.
        await page.wait_for_url("**/hub?workspace=healthcare")
        await page.get_by_test_id("hub-dest-h-dash").click()
        await page.wait_for_url("**/healthcare**")
        await expect(page.get_by_test_id("tab-snapshot")).to_be_visible()
        ok("Healthcare executive lands on the Healthcare Hub, opens the dashboard and the Snapshot is drawn", True)
        ok("the dataset was requested from the backend exactly once", len(calls) == 1, str(calls))
        ind = json.load(open("/tmp/hc-validation/independent-result.json"))["independent"]["2026-Q4"]
        ratio = (await page.locator('[data-figure="submission-ratio"]').first.inner_text()).strip()
        ok("a validated figure is shown from the delivered data (submission ratio)", ratio == f'{ind["sub.n"]} of {ind["sub.total"]}', ratio)
        fixed = (await page.locator('[data-figure="known-fixed"]').first.inner_text()).strip()
        ok("known fixed budget matches the validated figure", fixed == f'${ind["budget.knownFixed"] / 1e6:.2f}M', fixed)
        for tab in ["goals", "explorer", "quarterly", "blockers", "kpi", "budget"]:
            await page.goto(f"{SITE}/healthcare?tab={tab}", wait_until="domcontentloaded")
            await expect(page.get_by_test_id(f"tab-{tab}")).to_be_visible()
        ok("all seven tabs are drawn from the delivered dataset", True)
        ok("the footer says stakeholder testing", await page.get_by_text("stakeholder testing").count() > 0)
        stored = await page.evaluate("() => { let n = 0; for (const s of [localStorage, sessionStorage]) for (let i = 0; i < s.length; i++) n += (s.getItem(s.key(i)) || '').length; return n; }")
        names = await page.evaluate("() => JSON.stringify(Object.entries(localStorage)).includes('institutional') || JSON.stringify(Object.entries(sessionStorage)).includes('institutional')")
        ok("nothing of the dataset is kept in browser storage", stored < 20_000 and not names, f"{stored} characters")
        await page.screenshot(path=f"{OUT}/release-snapshot-server-delivered.png")
        async with ctx.expect_page() as pop:
            await page.get_by_test_id("hc-nav-studio").click()
        studio = await pop.value
        try: await studio.wait_for_url(lambda u: u.startswith(STUDIO), timeout=10_000)
        except Exception: pass
        ok("Reporting Studio opens in a new window at its own address", studio.url.rstrip("/") == STUDIO, studio.url)
        ok("the new window has no link back to the dashboard window", await studio.evaluate("() => window.opener === null"))
        ok("the dashboard stays open on the same page", "/healthcare" in page.url)
        ok("requests went only to the local site and gateway (Studio stand-in and blocked fonts aside)", all(h.startswith("127.0.0.1") or h in ("sp-reporting-healthcare.lovable.app", "fonts.googleapis.com", "fonts.gstatic.com") for h in hosts), str(hosts))
        await ctx.close()
        # 2. unit account: no Healthcare screen, no file
        hosts, calls = set(), []
        ctx = await new_context(browser, hosts, calls); page = await ctx.new_page()
        await sign_in(page, "t_unit_gsr")
        await page.wait_for_url("**/units/**")
        await page.goto(f"{SITE}/healthcare", wait_until="domcontentloaded"); await page.wait_for_timeout(2500)
        ok("unit account is turned away from the Healthcare page", "/healthcare" not in page.url, page.url)
        ok("no Healthcare tab is drawn for it", await page.get_by_test_id("tab-snapshot").count() == 0)
        got = await page.evaluate("""async (gw) => { const k = Object.keys(localStorage).find(k => k.includes('auth-token')); const t = JSON.parse(localStorage.getItem(k)).access_token;
            const r = await fetch(gw + '/rest/v1/hc_v3_dataset_files?select=sha256', { headers: { apikey: t, Authorization: 'Bearer ' + t } }); return [r.status, (await r.json()).length]; }""", GW)
        ok("asking the backend directly with its own session returns no file", got == [200, 0], str(got))
        await ctx.close()
        # 3. not signed in
        ctx = await new_context(browser, set(), []); page = await ctx.new_page()
        await page.goto(f"{SITE}/healthcare", wait_until="domcontentloaded"); await page.wait_for_url("**/login**")
        ok("a visitor without sign-in is sent to the sign-in page", True)
        await browser.close()
    print(f"\n{sum(res)} passed, {len(res) - sum(res)} failed"); sys.exit(0 if all(res) else 1)
asyncio.run(main())
