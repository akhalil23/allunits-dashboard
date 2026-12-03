"""Browser check of the assembled release-candidate app (app.sh serve) against the isolated "st_candidate" stack:
the app's own sign-in page, the capability-based page guard on every existing dashboard address, the gateway,
the Access Management Center and several grants per person, all decided by the isolated server.
Every request to a host other than 127.0.0.1 is blocked and reported. Usage: python3 candidate_browser_check.py [evidence-folder]"""
import asyncio, sys
from pathlib import Path
from urllib.parse import urlparse
from playwright.async_api import async_playwright, expect

OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "/tmp/integrated/evidence") / "candidate_browser"
OUT.mkdir(parents=True, exist_ok=True)
APP = "http://127.0.0.1:55581"
expect.set_options(timeout=30_000)
blocked: list[str] = []
errors: list[str] = []
lines: list[str] = []
def ok(text: str):
    lines.append(f"ok: {text}"); print(f"ok: {text}")

async def guard(route):
    host = urlparse(route.request.url).hostname or ""
    if host in ("127.0.0.1", "localhost"): await route.continue_()
    else: blocked.append(host); await route.abort()

async def person(browser, username: str, password: str, width=1280, height=1800):
    """A separate browser session per person, signed in through the app's own sign-in page."""
    context = await browser.new_context(viewport={"width": width, "height": height})
    await context.route("**/*", guard)
    page = await context.new_page()
    page.on("pageerror", lambda e: errors.append(f"{username}: {e}"))
    await page.goto(APP + "/login", wait_until="domcontentloaded")
    await page.get_by_label("Username").fill(username)
    await page.get_by_label("Password").fill(password)
    await page.get_by_role("button", name="Sign in", exact=True).click()
    return page

async def refused(page, path: str, home: str):
    await page.goto(APP + path, wait_until="domcontentloaded")
    notice = page.get_by_role("alert", name="You do not have access to this page")
    await expect(notice).to_be_visible()
    await expect(notice.get_by_role("link", name="Go to my pages")).to_have_attribute("href", home)

async def no_sideways_scroll(page, what: str):
    overflow = await page.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
    assert overflow <= 0, f"{what}: horizontal overflow of {overflow}px"

async def open_access(page, workspace: str):
    await page.goto(APP + "/hub/access", wait_until="domcontentloaded")
    await expect(page.get_by_text("Access Management Center")).to_be_visible()
    await page.get_by_role("tablist", name="Workspace").get_by_role("tab", name=workspace, exact=True).click()
    await expect(page.get_by_role("heading", name=f"{workspace} workspace")).to_be_visible()

async def grant(page, workspace: str, who: str, role: str, reason: str, unit: str | None = None):
    await open_access(page, workspace)
    row = page.get_by_role("listitem", name=who, exact=True)
    await row.get_by_role("button", name="Grant", exact=True).click()
    dialog = page.get_by_role("dialog")
    await dialog.get_by_role("combobox", name="Role").click()
    await page.get_by_role("option", name=role, exact=True).click()
    if unit:
        await dialog.get_by_role("combobox", name="Scope").click()
        await page.get_by_role("option", name=unit, exact=True).click()
    await dialog.get_by_label("Reason").fill(reason)
    await dialog.get_by_role("button", name="Grant access", exact=True).click()
    await expect(row.get_by_text(role).first).to_be_visible()

async def main():
    async with async_playwright() as pw:
        browser = await pw.chromium.launch(headless=True)
        page = None
        try:
            # 1. The app's own sign-in page, decided by the real sign-in service.
            context = await browser.new_context(viewport={"width": 1280, "height": 1800}); await context.route("**/*", guard)
            page = await context.new_page()
            await page.goto(APP + "/university", wait_until="domcontentloaded")
            await expect(page).to_have_url(APP + "/login")
            for u in ("t_viewer", "no_such_account"):
                await page.get_by_label("Username").fill(u); await page.get_by_label("Password").fill("Wrong-Password-1!")
                await page.get_by_role("button", name="Sign in", exact=True).click()
                await expect(page.get_by_text("Invalid username or password")).to_be_visible()
                await page.reload(wait_until="domcontentloaded")
            ok("a protected address without a session goes to sign-in; wrong password and unknown username get the same message")

            # 2. Every existing kind of account lands where it lands today and is refused elsewhere with an explanation.
            page = await person(browser, "t_viewer", "Pw-t_viewer-1!")
            await expect(page).to_have_url(APP + "/university")
            await expect(page.get_by_role("heading", name="University Executive Command Center")).to_be_visible()
            await expect(page.get_by_role("link", name="SP Hub: all my workspaces")).to_have_count(0)
            await page.screenshot(path=str(OUT / "1_executive_viewer_dashboard.png"))
            for path in ("/pillars", "/units/GSR", "/healthcare", "/admin", "/hub/access"): await refused(page, path, "/university")
            await page.screenshot(path=str(OUT / "2_page_refused_with_explanation.png"))
            ok("executive viewer: Executive Dashboard opens unchanged; Pillar view, unit pages, Healthcare, Admin Panel and access management are refused with an explanation")

            page = await person(browser, "t_board", "t_board")
            await expect(page.get_by_role("heading", name="University Executive Command Center")).to_be_visible()
            page = await person(browser, "t_pillar", "t_pillar")
            await expect(page).to_have_url(APP + "/pillars")
            await expect(page.get_by_role("heading", name="Pillar Champions", exact=True)).to_be_visible()
            await refused(page, "/university", "/pillars")
            page = await person(browser, "t_hc_viewer", "Pw-t_hc_viewer-1!")
            await expect(page).to_have_url(APP + "/healthcare")
            await expect(page.get_by_role("button", name="Goals Overview")).to_be_visible()
            await refused(page, "/university", "/healthcare")
            ok("Board member, Pillar Champion and Healthcare viewer each land on their own dashboard and nowhere else")

            page = await person(browser, "t_unit_gsr", "Pw-t_unit_gsr-1!", 390, 844)
            await expect(page).to_have_url(APP + "/units/GSR")
            await expect(page.get_by_role("heading", name="GSR — Graduate Studies & Research").first).to_be_visible()
            await page.screenshot(path=str(OUT / "3_phone_unit_dashboard.png"))
            await refused(page, "/units/SON", "/units/GSR")
            await no_sideways_scroll(page, "refused page at phone width")
            await page.screenshot(path=str(OUT / "4_phone_refused.png"))
            ok("unit account at phone width: own unit opens, another unit is refused, no sideways scrolling on the notice")

            # 3. Accounts that open nothing are told why.
            page = await person(browser, "t_fresh5", "Pw-t_fresh5-1!")
            await expect(page.get_by_role("alert", name="Access not configured")).to_be_visible()
            await page.screenshot(path=str(OUT / "5_access_not_configured.png"))
            page = await person(browser, "t_inactive", "Pw-t_inactive-1!")
            await expect(page.get_by_role("alert", name="This account is suspended")).to_be_visible()
            page = await person(browser, "t_tworoles", "Pw-t_tworoles-1!")
            await expect(page.get_by_role("alert", name="Access not configured")).to_be_visible()
            ok("no grant: 'Access not configured'; inactive account: 'This account is suspended'; invalid legacy combination of two roles: no access")

            # 4. Administrator: Admin Panel as today, the gateway, and genuine grant management.
            admin = await person(browser, "t_admin", "Pw-t_admin-1!")
            await expect(admin).to_have_url(APP + "/admin")
            await expect(admin.get_by_role("heading", name="Admin Panel — User Management")).to_be_visible()
            await admin.get_by_role("link", name="SP Hub: all my workspaces").click()
            await expect(admin.get_by_role("article", name="University workspace")).to_be_visible()
            await expect(admin.get_by_role("article", name="Healthcare workspace")).to_be_visible()
            await expect(admin.get_by_role("article", name="Administration")).to_be_visible()
            for section in ("Strategic intelligence", "Reporting"):
                await expect(admin.get_by_role("article", name="University workspace").get_by_role("region", name=section)).to_be_visible()
            await admin.screenshot(path=str(OUT / "6_administrator_gateway.png"))
            ok("administrator: Admin Panel first as today; gateway shows University and Healthcare separately, each with Strategic intelligence and Reporting")
            await grant(admin, "University", "T Fresh5", "University Board viewer", "Candidate check: joins the Board")
            # A second grant is refused by the server while the switch is off.
            await open_access(admin, "Healthcare")
            row = admin.get_by_role("listitem", name="T Fresh5", exact=True)
            await row.get_by_role("button", name="Grant", exact=True).click()
            dialog = admin.get_by_role("dialog")
            await dialog.get_by_role("combobox", name="Role").click(); await admin.get_by_role("option", name="Healthcare viewer", exact=True).click()
            await dialog.get_by_label("Reason").fill("Candidate check: second grant"); await dialog.get_by_role("button", name="Grant access", exact=True).click()
            await expect(admin.get_by_text("Several grants per account are switched off until every part of the Hub reads grants.")).to_be_visible()
            await dialog.get_by_role("button", name="Cancel", exact=True).click()
            ok("a second grant is refused by the server while several grants per account are switched off")
            await open_access(admin, "Platform")
            await admin.get_by_role("tab", name="Rules", exact=True).click()
            switch = admin.get_by_role("switch", name="Several grants per account")
            await switch.click(); await expect(switch).to_have_attribute("aria-checked", "true")
            await grant(admin, "Healthcare", "T Fresh5", "Healthcare viewer", "Candidate check: Healthcare committee")
            await admin.get_by_role("tab", name="History", exact=True).click()
            await expect(admin.get_by_text("Candidate check: Healthcare committee")).to_be_visible()
            await admin.screenshot(path=str(OUT / "7_access_center_history.png"))
            ok("switch turned on by the Platform administrator; Healthcare viewer granted in addition; both changes are in the history with their reasons")

            # 5. A person with University and Healthcare access.
            both = await person(browser, "t_fresh5", "Pw-t_fresh5-1!")
            await expect(both).to_have_url(APP + "/hub")
            await expect(both.get_by_role("article", name="University workspace")).to_be_visible()
            await expect(both.get_by_role("article", name="Healthcare workspace")).to_be_visible()
            await expect(both.get_by_role("article", name="Administration")).to_have_count(0)
            await expect(both.get_by_role("link", name="Access management")).to_have_count(0)
            await both.screenshot(path=str(OUT / "8_two_workspaces_gateway.png"))
            await both.get_by_role("link", name="Executive Dashboard").click()
            await expect(both.get_by_role("heading", name="University Executive Command Center")).to_be_visible()
            await both.get_by_role("link", name="SP Hub: all my workspaces").click()
            await both.get_by_role("link", name="Healthcare Strategic Plan Dashboard").click()
            await expect(both).to_have_url(APP + "/healthcare")
            await expect(both.get_by_role("button", name="Goals Overview")).to_be_visible()
            for path in ("/admin", "/pillars", "/units/GSR", "/hub/access"): await refused(both, path, "/hub")
            ok("person with a University and a Healthcare grant: starts at the gateway, opens both dashboards, no administration, everything else refused")

            # 6. Two units for one person.
            await grant(admin, "University", "T Fresh4", "University unit viewer", "Candidate check: GSR liaison", "GSR")
            await grant(admin, "University", "T Fresh4", "University unit viewer", "Candidate check: SON liaison", "SON")
            two = await person(browser, "t_fresh4", "Pw-t_fresh4-1!", 390, 844)
            await expect(two).to_have_url(APP + "/hub")
            uni = two.get_by_role("article", name="University workspace")
            await expect(uni.get_by_text("GSR Unit Dashboard")).to_be_visible(); await expect(uni.get_by_text("SON Unit Dashboard")).to_be_visible()
            await no_sideways_scroll(two, "gateway at phone width")
            await two.screenshot(path=str(OUT / "9_phone_two_units_gateway.png"))
            await uni.get_by_role("link", name="SON Unit Dashboard").click()
            await expect(two).to_have_url(APP + "/units/SON")
            await expect(two.get_by_role("heading", name="SON — School of Nursing").first).to_be_visible()
            await refused(two, "/units/SOP", "/hub")
            ok("person with two unit grants at phone width: gateway lists both units, each opens, a third unit is refused, no sideways scrolling")

            # 7. Revocation and suspension take effect in the open session.
            await open_access(admin, "Healthcare")
            await admin.get_by_role("button", name="Revoke Healthcare viewer from T Fresh5", exact=True).click()
            dialog = admin.get_by_role("dialog")
            await dialog.get_by_label("Reason (kept in the audit history)").fill("Candidate check: committee ended")
            await dialog.get_by_role("button", name="Revoke", exact=True).click()
            await expect(admin.get_by_role("listitem", name="T Fresh5", exact=True).get_by_text("No Healthcare access")).to_be_visible()
            await refused(both, "/healthcare", "/university")
            await both.goto(APP + "/", wait_until="domcontentloaded")
            await expect(both).to_have_url(APP + "/university")
            await expect(both.get_by_role("heading", name="University Executive Command Center")).to_be_visible()
            ok("after the Healthcare grant is revoked the same session is refused on Healthcare and keeps the University dashboard, without signing in again")
            await open_access(admin, "Platform")
            await admin.get_by_role("listitem", name="T Fresh5", exact=True).get_by_role("button", name="Suspend", exact=True).click()
            dialog = admin.get_by_role("dialog")
            await dialog.get_by_label("Reason (kept in the audit history)").fill("Candidate check: suspension")
            await dialog.get_by_role("button", name="Suspend", exact=True).click()
            await expect(admin.get_by_role("listitem", name="T Fresh5", exact=True).get_by_text("Suspended")).to_be_visible()
            await both.goto(APP + "/university", wait_until="domcontentloaded")
            await expect(both.get_by_role("alert", name="This account is suspended")).to_be_visible()
            await both.screenshot(path=str(OUT / "10_suspended.png"))
            ok("a suspended account sees 'This account is suspended' in its open session and nothing else")

            # 8. A Healthcare administrator administers Healthcare only.
            hc = await person(browser, "t_hc_admin", "Pw-t_hc_admin-1!")
            await expect(hc).to_have_url(APP + "/healthcare")
            await hc.goto(APP + "/hub/access", wait_until="domcontentloaded")
            await expect(hc.get_by_role("heading", name="Healthcare workspace")).to_be_visible()
            await expect(hc.get_by_role("tablist", name="Workspace")).to_have_count(0)
            await expect(hc.get_by_text("University Board viewer")).to_have_count(0)
            await refused(hc, "/admin", "/healthcare")
            ok("Healthcare administrator: manages Healthcare access only; University grants are not listed; Admin Panel refused")

            live = [h for h in blocked if "supabase" in h or "lovable" in h]
            assert not live, f"a request tried to reach the live backend: {live}"
            assert not errors, f"page errors: {errors}"
            ok(f"no request to the live backend; other outside hosts blocked: {sorted(set(blocked)) or 'none'}")
        except Exception:
            if page: print("FAILED; last pages:")
            for ctx in browser.contexts:
                for p in ctx.pages:
                    print("---", p.url); print((await p.locator("body").aria_snapshot())[:1800])
            raise
        finally:
            (OUT / "candidate_browser_check.txt").write_text("\n".join(lines) + "\n")
        await browser.close()

asyncio.run(main())
