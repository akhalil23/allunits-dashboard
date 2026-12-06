"""Every request made while using the Healthcare screens, by kind. Fails on any Healthcare backend or AI call."""
import asyncio, re, sys
from collections import Counter
from playwright.async_api import async_playwright, expect
from lovable_playwright_defaults import signed_in_context
expect.set_options(timeout=15_000)
async def main():
    async with async_playwright() as p:
        browser = await p.chromium.launch(headless=True)
        context = await signed_in_context(browser, viewport={"width": 1440, "height": 1800})
        page = await context.new_page(); kinds = Counter(); bad = []
        def on(req):
            u = req.url.split("?")[0]
            if u.startswith("http://localhost:8080/"): kinds["app files (local dev server)"] += 1; return
            if u.startswith("data:") or u.startswith("blob:"): kinds["inline data"] += 1; return
            m = re.search(r"/(auth/v1|rest/v1|functions/v1|storage/v1|realtime/v1)/((?:rpc/)?[^/?]*)", u)
            k = f"draft backend {m.group(1)}/{m.group(2)}" if m else "other: " + re.sub(r"^(https?://[^/]+).*", r"\1", u)
            kinds[k] += 1
            if m and (m.group(1) == "functions/v1" or "hc_" in m.group(2) or "healthcare" in m.group(2)): bad.append(k)
            if "ai.gateway" in u or "openai" in u or "googleapis.com/v1" in u: bad.append(k)
        page.on("request", on)
        for tab in ["snapshot", "goals", "explorer", "quarterly", "blockers", "kpi", "budget"]:
            await page.goto(f"http://localhost:8080/healthcare?tab={tab}", wait_until="domcontentloaded")
            await expect(page.get_by_test_id(f"tab-{tab}")).to_be_visible()
        await page.get_by_role("button", name="Advisor", exact=True).click()
        a = page.get_by_test_id("hc-advisor")
        await a.get_by_label("Question for the Advisor").fill("Summarise the planned budget of goal 4")
        await a.get_by_role("button", name="Send").click()
        await expect(a.locator('[data-advisor-role="assistant"]').last).to_contain_text("Known Fixed Planned Budget")
        for k, v in sorted(kinds.items()): print(f"  {v:5d}  {k}")
        print("Healthcare backend, function or AI requests:", len(bad))
        await browser.close(); sys.exit(1 if bad else 0)
asyncio.run(main())
