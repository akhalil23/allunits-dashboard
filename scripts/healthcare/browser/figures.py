"""Reads the figures printed on the screens and compares them with the independent calculation."""
import asyncio, json, sys
from decimal import Decimal, ROUND_HALF_UP
from pathlib import Path
from playwright.async_api import async_playwright, expect
from lovable_playwright_defaults import signed_in_context

IND = json.load(open("/tmp/hc-validation/independent-result.json"))["independent"]
expect.set_options(timeout=15_000)
B = "http://localhost:8080/healthcare"
def r(v, d=0): return str(Decimal(str(v)).quantize(Decimal(1).scaleb(-d), rounding=ROUND_HALF_UP))
def pct(v, d=0): return "Not reported" if v is None else f"{r(v, d)}%"
def usd(v):
    if abs(v) < 10_000: return f"${v:,}"
    if abs(v) >= 1_000_000: return f"${r(v / 1e6, 2)}M"
    return f"${int(Decimal(str(v / 1000)).quantize(Decimal(1), rounding=ROUND_HALF_UP)):,}K"

async def main():
    async with async_playwright() as p:
        browser = await p.chromium.launch(headless=True)
        context = await signed_in_context(browser, viewport={"width": 1440, "height": 1800})
        page = await context.new_page()
        checked = 0; bad = []
        async def fig(name, want, attr=None):
            nonlocal checked
            loc = page.locator(f'[data-figure="{name}"]').first
            got = (await loc.get_attribute(attr)) if attr else (await loc.inner_text()).strip()
            checked += 1
            if got != str(want): bad.append(f"{page.url.split('?')[-1]} {name}: screen={got} independent={want}")
        async def open_(q, tab, extra=""):
            await page.goto(f"{B}?q={q}&tab={tab}{extra}", wait_until="domcontentloaded")
            await expect(page.get_by_test_id(f"tab-{tab}")).to_be_visible()
        for q in ["2026-Q3", "2026-Q4", "2027-Q1", "2026-Q2"]:
            f = IND[q]; st = f["structured"] == 1
            await open_(q, "snapshot")
            await fig("progress", pct(f["progress.mean"], 1)); await fig("progress-counted", f'{f["progress.counted"]} of {f["progress.total"]}')
            await fig("submission", pct(f["sub.n"] / f["sub.total"] * 100) if st else "Not reported"); await fig("submission-ratio", f'{f["sub.n"]} of {f["sub.total"]}')
            await fig("parents-ratio", f'{f["parents.n"]} of {f["parents.total"]}')
            await fig("at-risk", f["signals.atRisk"]); await fig("blocked", f["signals.blocked"]); await fig("blocker-flags", f["signals.flags"])
            await fig("known-fixed", usd(f["budget.knownFixed"])); await fig("attention", f["signals.attention"])
            for g in range(1, 8): await fig(f"goal-progress-{g}", pct(f[f"goal{g}.progress.mean"]))
            if "changed.completed" in f:
                for k in ["completed", "newlyAtRiskOrBlocked", "blockersRaised", "blockersCleared", "startedReporting", "stoppedReporting"]: await fig(f"changed-{k}", f[f"changed.{k}"], "data-value")
            await open_(q, "quarterly")
            await fig("q-submission", f'{f["sub.n"]} of {f["sub.total"]}'); await fig("q-parents", f'{f["parents.n"]} of {f["parents.total"]}'); await fig("q-spoc", f'{f["spoc.n"]} of {f["spoc.total"]}')
            await fig("q-assignment", f'{f["assign.yes"]} yes · {f["assign.no"]} no · {f["assign.unknown"]} not known')
            await open_(q, "blockers")
            await fig("b-at-risk", f["signals.atRisk"]); await fig("b-blocked", f["signals.blocked"]); await fig("b-flags", f["signals.flags"]); await fig("b-attention", f["signals.attention"])
            await open_(q, "kpi")
            await fig("kpi-total", f["kpi.total"]); await fig("kpi-measured", f["kpi.state.measured"] if st else "No result"); await fig("kpi-no-result", f["kpi.state.no_result"])
            await fig("kpi-illustrative-met", f'{f["ach.met"]} of {f["ach.targets"]}'); await fig("kpi-illustrative-partial", f["ach.partial"]); await fig("kpi-illustrative-not-met", f["ach.notMet"]); await fig("kpi-illustrative-no-value", f["ach.noMeasuredValue"]); await fig("kpi-redefined", f["kpi.redefined"]); await fig("kpi-institutional-targets", "None")
            await open_(q, "budget")
            await fig("b-known-fixed", usd(f["budget.knownFixed"])); await fig("b-lines", f["budget.lines"]); await fig("b-tbd", f["budget.class.tbd.lines"])
            await fig("b-missing", f'{f["budget.class.missing_line.steps"]} of {f["progress.total"]}'); await fig("b-zero", f["budget.class.genuine_zero.lines"])
            if f["budget.alloc.lines"]: await fig("b-allocation", pct(f["budget.alloc.ratio"])); await fig("b-utilization", pct(f["budget.util.ratio"]))
            for el in await page.locator('[data-budget-action]').all():
                code = await el.get_attribute("data-budget-action"); await fig(f"budget-action-progress-{code}", pct(f[f"action{code}.progress.mean"]))
            # one Goal through the filter, and the 156 model
            g = 4
            await open_(q, "snapshot", f"&goal={g}")
            await fig("progress", pct(f[f"goal{g}.progress.mean"], 1)); await fig("submission-ratio", f'{f[f"goal{g}.sub.n"]} of {f[f"goal{g}.sub.total"]}')
            await fig("at-risk", f[f"goal{g}.atRisk"]); await fig("blocked", f[f"goal{g}.blocked"]); await fig("blocker-flags", f[f"goal{g}.flags"]); await fig("known-fixed", usd(f[f"goal{g}.knownFixed"]))
            await open_(q, "snapshot", "&model=156")
            await fig("submission-ratio", f'{f["sub156.n"]} of {f["sub156.total"]}')
            await open_(q, "explorer", "&goal=3")
            for el in await page.locator('[data-action-card]').all():
                code = await el.get_attribute("data-action-card"); v = f[f"action{code}.spoc"]; await fig(f"spoc-{code}", "not reported" if v is None else f"{v}%")
            print(f"{q}: screens read")
        print(f"figures read from the screens: {checked}; different: {len(bad)}")
        for b in bad[:30]: print("  DIFFERENT", b)
        await browser.close()
        sys.exit(1 if bad else 0)
asyncio.run(main())
