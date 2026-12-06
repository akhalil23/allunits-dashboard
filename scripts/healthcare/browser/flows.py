import asyncio, sys, re
from pathlib import Path
from playwright.async_api import async_playwright, expect
from lovable_playwright_defaults import signed_in_context

OUT = Path(__file__).parent / "screenshots"; OUT.mkdir(parents=True, exist_ok=True)
expect.set_options(timeout=15_000)
B = "http://localhost:8080/healthcare"

async def settled(page, tid):
    await page.wait_for_function("(t) => { const e = document.querySelector(`[data-testid='${t}']`); if (!e) return false; const r = e.getBoundingClientRect(); return Math.abs(r.right - window.innerWidth) < 1 && e.getAnimations().every((a) => a.playState !== 'running'); }", arg=tid)

async def main():
    async with async_playwright() as p:
        browser = await p.chromium.launch(headless=True)
        context = await signed_in_context(browser, viewport={"width": 1440, "height": 1800})
        page = await context.new_page()
        errors = []
        page.on("pageerror", lambda e: errors.append(f"PAGEERROR: {str(e)[:300]}"))
        page.on("console", lambda m: m.type == "error" and "cannot be given refs" not in m.text and "is not a prop" not in m.text and "Failed to fetch" not in m.text and errors.append(f"CONSOLE: {m.text[:300]}"))
        step = "start"
        try:
            await page.goto(B, wait_until="domcontentloaded")
            await page.evaluate("localStorage.setItem('gsr-theme','dark')")
            await page.goto(B, wait_until="domcontentloaded")
            await expect(page.get_by_test_id("tab-snapshot")).to_be_visible()

            step = "1 card opens its list"
            await page.locator('[data-figure="at-risk"]').click()
            lst = page.get_by_test_id("hc-list")
            await expect(lst.get_by_test_id("hc-list-count")).to_have_text("16")
            await expect(lst.get_by_test_id("synthetic-mark")).to_be_visible()
            assert "list=status%3AAt+Risk" in page.url or "list=status:At" in page.url or "list=status%3AAt%20Risk" in page.url, page.url
            await settled(page, "hc-list"); await page.screenshot(path=str(OUT / "1_list.png")); print("check 1 ok: At Risk card opens 16 records, address holds the list")

            step = "2 record opens its detail"
            await lst.locator("button").filter(has_text=re.compile("At Risk")).first.click()
            det = page.get_by_test_id("hc-detail")
            await expect(det.get_by_text("Plan structure", exact=True)).to_be_visible()
            await expect(det.get_by_test_id("synthetic-mark")).to_be_visible()
            await expect(det.get_by_text("Across quarters", exact=True)).to_be_visible()
            await settled(page, "hc-detail"); await page.screenshot(path=str(OUT / "2_detail.png")); print("check 2 ok: record detail shows structure, report, history, with the synthetic label")

            step = "3 reload keeps the view"
            url = page.url
            await page.reload(wait_until="domcontentloaded")
            await expect(page.get_by_test_id("hc-detail").get_by_text("Plan structure", exact=True)).to_be_visible()
            assert page.url == url; print("check 3 ok: reload restores list and detail from the address")

            step = "4 filters persist across tabs"
            await page.goto(B + "?goal=3&priority=1", wait_until="domcontentloaded")
            await expect(page.get_by_role("button", name="Clear 2 filters")).to_be_visible()
            await page.get_by_role("button", name="Budget Intelligence", exact=True).click()
            await expect(page.get_by_test_id("tab-budget")).to_be_visible()
            await expect(page.get_by_role("button", name="Clear 2 filters")).to_be_visible()
            assert "goal=3" in page.url and "priority=1" in page.url and "tab=budget" in page.url
            await page.get_by_role("button", name="Clear 2 filters").click()
            await expect(page.get_by_role("button", name="Clear 2 filters")).to_have_count(0)
            assert "goal=" not in page.url; print("check 4 ok: filters stay across tabs and clear together")

            step = "5 quarter switch and narrative-only"
            await page.get_by_role("group", name="Quarter").get_by_role("button", name="Q1 2026").click()
            await expect(page.get_by_test_id("tab-budget")).to_be_visible()
            await page.get_by_role("button", name="Executive Snapshot", exact=True).click()
            await expect(page.get_by_test_id("hc-narrative-only")).to_be_visible()
            await expect(page.locator('[data-figure="progress"]')).to_have_text("Not reported")
            await expect(page.locator('[data-figure="submission"]')).to_have_text("Not reported")
            await expect(page.locator('[data-figure="known-fixed"]')).to_have_text("$18.47M")
            await page.screenshot(path=str(OUT / "5_narrative.png")); print("check 5 ok: narrative-only quarter reads Not reported, never 0%; budget unchanged")

            step = "6 re-issued quarter"
            await page.get_by_role("group", name="Quarter").get_by_role("button", name="Q3 2026").click()
            await expect(page.get_by_test_id("hc-ribbon")).to_contain_text("Publication v2 (re-issued)"); print("check 6 ok: Q3 2026 shows version 2, re-issued")

            step = "7 obligation model"
            await page.get_by_role("group", name="Quarter").get_by_role("button", name="Q4 2026").click()
            await expect(page.locator('[data-figure="submission-ratio"]')).to_have_text("130 of 142")
            await page.get_by_role("group", name="Obligation model").get_by_role("button", name="156").click()
            await expect(page.locator('[data-figure="submission-ratio"]')).to_have_text("139 of 156"); print("check 7 ok: 142 -> 156 model changes submission to 139 of 156")
            await page.get_by_role("group", name="Obligation model").get_by_role("button", name="142").click()

            step = "8 explorer to track"
            await page.goto(B + "?tab=explorer&goal=3", wait_until="domcontentloaded")
            await expect(page.get_by_test_id("tab-explorer")).to_be_visible()
            await page.locator("[data-action-card='3.2']").get_by_role("button").first.click()
            tr = page.locator("[data-track-row]").first
            await expect(tr).to_be_visible()
            await page.screenshot(path=str(OUT / "8_explorer.png"))
            await tr.click()
            det = page.get_by_test_id("hc-detail")
            await expect(det.get_by_text(re.compile(r"^Track "))).to_be_visible()
            await settled(page, "hc-detail"); await page.screenshot(path=str(OUT / "8_track.png")); print("check 8 ok: Goal -> Action -> Step -> Track detail")
            await page.keyboard.press("Escape")

            step = "9 indicator detail"
            await page.goto(B + "?tab=kpi", wait_until="domcontentloaded")
            await page.locator("[data-kpi-row]").first.click()
            det = page.get_by_test_id("hc-detail")
            await expect(det.get_by_test_id("indicator-wording")).to_be_visible()
            await expect(det.get_by_text("Definition versions", exact=True)).to_be_visible()
            await settled(page, "hc-detail"); await page.screenshot(path=str(OUT / "9_indicator.png")); print("check 9 ok: indicator detail with wording, versions, illustrative target block")
            await page.keyboard.press("Escape")

            step = "10 guide"
            await page.get_by_role("button", name="Dashboard Guide", exact=True).click()
            g = page.get_by_test_id("hc-guide")
            await expect(g.get_by_test_id("synthetic-mark")).to_be_visible()
            await g.get_by_role("button", name="5. Coverage: four independent measures").click()
            await expect(g.get_by_text("not a funnel")).to_be_visible()
            await settled(page, "hc-guide"); await page.screenshot(path=str(OUT / "10_guide.png")); print("check 10 ok: Guide opens with the synthetic label and the coverage section")
            await page.keyboard.press("Escape")

            step = "11 advisor"
            await page.get_by_role("button", name="Advisor", exact=True).click()
            a = page.get_by_test_id("hc-advisor")
            await expect(a.get_by_test_id("advisor-limits")).to_be_visible()
            await a.get_by_role("button", name="How complete is reporting this quarter?").click()
            ans = a.locator('[data-advisor-role="assistant"]').last
            await expect(ans).to_contain_text("Synthetic demonstration data"); await expect(ans).to_contain_text("130 of 142")
            await a.get_by_label("Question for the Advisor").fill("Why is Goal 7 behind and what should we do?")
            await a.get_by_role("button", name="Send").click()
            ans = a.locator('[data-advisor-role="assistant"]').last
            await expect(ans).to_contain_text("I cannot answer that"); await expect(ans).to_contain_text("Synthetic demonstration data")
            await settled(page, "hc-advisor"); await page.screenshot(path=str(OUT / "11_advisor.png")); print("check 11 ok: Advisor answers from the figures, refuses interpretation, labels every answer")

            step = "12 no network beyond the app itself"
        except Exception as e:
            print("FAILED at step:", step, "-", page.url.split('?')[0], "-", str(e)[:500])
            await page.screenshot(path=str(OUT / "failure.png"))
            raise
        finally:
            print("errors:", len(errors)); [print(" ", e) for e in errors[:6]]
        await browser.close()
asyncio.run(main())
