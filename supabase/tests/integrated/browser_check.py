"""Browser check of the integrated candidate: real sign-in against the isolated backend, the gateway built
from server-held grants, and genuine grant management in the Access Management Center.
Needs setup.sh (stack "candidate") and the harness server on 127.0.0.1:55580. Every request to any host
other than 127.0.0.1 is blocked and reported. Usage: python3 browser_check.py [evidence-folder]"""
import asyncio, sys
from pathlib import Path
from urllib.parse import urlparse
from playwright.async_api import async_playwright, expect

OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "/tmp/integrated/evidence") / "browser"
OUT.mkdir(parents=True, exist_ok=True)
APP = "http://127.0.0.1:55580/staging"
expect.set_options(timeout=20_000)
blocked: list[str] = []
lines: list[str] = []
def ok(text: str):
    lines.append(f"ok: {text}"); print(f"ok: {text}")

async def guard(route):
    host = urlparse(route.request.url).hostname or ""
    if host in ("127.0.0.1", "localhost"): await route.continue_()
    else: blocked.append(host); await route.abort()

async def sign_in(page, username: str, password: str):
    await expect(page.get_by_role("form", name="Sign in to the isolated backend")).to_be_visible()
    await page.get_by_label("Username").fill(username)
    await page.get_by_label("Password").fill(password)
    await page.get_by_role("button", name="Sign in", exact=True).click()

async def sign_out(page):
    await page.get_by_role("button", name="Sign out", exact=True).click()
    await expect(page.get_by_role("form", name="Sign in to the isolated backend")).to_be_visible()

async def open_access(page, workspace: str | None):
    await page.get_by_role("link", name="Access", exact=True).click()
    await expect(page.get_by_text("Access Management Center")).to_be_visible()
    if workspace: await page.get_by_role("tablist", name="Workspace").get_by_role("tab", name=workspace, exact=True).click()
    await expect(page.get_by_role("heading", name=f"{workspace or 'Healthcare'} workspace")).to_be_visible()

async def main():
    async with async_playwright() as pw:
        browser = await pw.chromium.launch(headless=True)
        context = await browser.new_context(viewport={"width": 1280, "height": 1800})
        await context.route("**/*", guard)
        page = await context.new_page()
        errors: list[str] = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        try:
            await page.goto(APP, wait_until="domcontentloaded")
            await expect(page.get_by_text("Isolated test backend · synthetic accounts")).to_be_visible()
            # 1. The real sign-in service decides.
            await sign_in(page, "t_fresh5", "Wrong-Password-1!")
            await expect(page.get_by_role("alert")).to_have_text("Invalid username or password.")
            await sign_in(page, "no_such_account", "Wrong-Password-1!")
            await expect(page.get_by_role("alert")).to_have_text("Invalid username or password.")
            ok("wrong password and unknown username are refused with the same message")
            await page.screenshot(path=str(OUT / "1_sign_in_refused.png"))

            # 2. An account without any grant is offered nothing.
            await sign_in(page, "t_fresh5", "Pw-t_fresh5-1!")
            await expect(page.get_by_text("No access has been granted yet")).to_be_visible()
            await expect(page.get_by_role("link", name="Access", exact=True)).to_have_count(0)
            ok("account without grants: empty gateway, no administration")
            await page.screenshot(path=str(OUT / "2_no_access.png"))
            await sign_out(page)

            # 3. Administrator: gateway from server-held grants, then a genuine grant.
            await sign_in(page, "t_admin", "Pw-t_admin-1!")
            await expect(page.get_by_role("article", name="University workspace")).to_be_visible()
            await expect(page.get_by_role("article", name="Healthcare workspace")).to_be_visible()
            await expect(page.get_by_role("article", name="Administration")).to_be_visible()
            await page.screenshot(path=str(OUT / "3_administrator_gateway.png"))
            await open_access(page, "University")
            row = page.get_by_role("listitem", name="T Fresh5", exact=True)
            await expect(row.get_by_text("No University access")).to_be_visible()
            await row.get_by_role("button", name="Grant", exact=True).click()
            dialog = page.get_by_role("dialog")
            await dialog.get_by_role("combobox", name="Role").click()
            await page.get_by_role("option", name="University Board viewer", exact=True).click()
            await dialog.get_by_label("Reason").fill("Browser check: joins the Board")
            await dialog.get_by_role("button", name="Grant access", exact=True).click()
            await expect(row.get_by_text("University Board viewer")).to_be_visible()
            ok("administrator granted University Board viewer to T Fresh5 through the backend")
            await page.get_by_role("tab", name="History", exact=True).click()
            await expect(page.get_by_text("Browser check: joins the Board")).to_be_visible()
            ok("the grant is in the history with its reason")
            await page.screenshot(path=str(OUT / "4_grant_recorded.png"))
            # A refusal by the server is shown as a refusal.
            await page.get_by_role("tablist", name="Workspace").get_by_role("tab", name="Platform", exact=True).click()
            await page.get_by_role("tab", name="Rules", exact=True).click()
            switch = page.get_by_role("switch", name="Two-person rule for Platform administrator")
            await switch.click()
            await expect(page.get_by_text("The two-person rule needs a second Platform administrator first.")).to_be_visible()
            await expect(switch).to_have_attribute("aria-checked", "false")
            ok("the server refused the two-person rule without a second administrator; the screen shows the refusal")
            await sign_out(page)

            # 4. The person now has exactly what was granted.
            await sign_in(page, "t_fresh5", "Pw-t_fresh5-1!")
            uni = page.get_by_role("article", name="University workspace")
            await expect(uni.get_by_text("Executive Dashboard")).to_be_visible()
            await expect(page.get_by_role("article", name="Healthcare workspace")).to_have_count(0)
            await expect(page.get_by_role("article", name="Administration")).to_have_count(0)
            await expect(page.get_by_role("link", name="Access", exact=True)).to_have_count(0)
            ok("T Fresh5 sees the University workspace only, no Healthcare, no administration")
            await page.screenshot(path=str(OUT / "5_granted_person_gateway.png"))
            await sign_out(page)

            # 5. A Healthcare administrator administers Healthcare only.
            await sign_in(page, "t_hc_admin", "Pw-t_hc_admin-1!")
            await expect(page.get_by_role("article", name="University workspace")).to_have_count(0)
            await open_access(page, None)
            await expect(page.get_by_role("tablist", name="Workspace")).to_have_count(0)
            await expect(page.get_by_role("listitem", name="T Fresh5", exact=True).get_by_text("No Healthcare access")).to_be_visible()
            await expect(page.get_by_text("University Board viewer")).to_have_count(0)
            ok("Healthcare administrator: Healthcare workspace only; University grants are not even listed")
            await page.screenshot(path=str(OUT / "6_healthcare_administrator.png"))
            await sign_out(page)

            # 6. Revocation takes effect for the person's next sign-in.
            await sign_in(page, "t_admin", "Pw-t_admin-1!")
            await open_access(page, "University")
            await page.get_by_role("button", name="Revoke University Board viewer from T Fresh5", exact=True).click()
            dialog = page.get_by_role("dialog")
            await dialog.get_by_label("Reason (kept in the audit history)").fill("Browser check: end of term")
            await dialog.get_by_role("button", name="Revoke", exact=True).click()
            await expect(page.get_by_role("listitem", name="T Fresh5", exact=True).get_by_text("No University access")).to_be_visible()
            ok("administrator revoked the grant through the backend")
            await sign_out(page)
            await sign_in(page, "t_fresh5", "Pw-t_fresh5-1!")
            await expect(page.get_by_text("No access has been granted yet")).to_be_visible()
            ok("after revocation T Fresh5 is offered nothing again")
            await sign_out(page)

            # 7. Phone width: unit account, no sideways scrolling.
            await page.set_viewport_size({"width": 390, "height": 844})
            await sign_in(page, "t_unit_gsr", "Pw-t_unit_gsr-1!")
            await expect(page.get_by_role("article", name="University workspace")).to_be_visible()
            await expect(page.get_by_role("article", name="University workspace").get_by_text("GSR Unit Dashboard")).to_be_visible()
            await expect(page.get_by_text("SON Unit Dashboard")).to_have_count(0)
            overflow = await page.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
            assert overflow <= 0, f"horizontal overflow of {overflow}px at 390px"
            ok("phone width: unit account sees its own unit only, no sideways scrolling")
            await page.screenshot(path=str(OUT / "7_phone_unit_account.png"))

            live = [h for h in blocked if "supabase" in h or "lovable" in h]
            assert not live, f"a request tried to reach the live backend: {live}"
            assert not errors, f"page errors: {errors}"
            ok(f"no request to the live backend; other outside hosts blocked: {sorted(set(blocked)) or 'none'}")
        except Exception:
            print("FAILED at", page.url)
            print(await page.locator("body").aria_snapshot())
            await page.screenshot(path=str(OUT / "failure.png"))
            raise
        finally:
            (OUT / "browser_check.txt").write_text("\n".join(lines) + "\n")
        await browser.close()

asyncio.run(main())
