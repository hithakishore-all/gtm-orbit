#!/usr/bin/env python3
"""Record the GTM Orbit version 2 walkthrough (captioned, no voice).

Drives the REAL app offline with Playwright and captures frames with the Chrome screencast.
Writes frames/, timeline.json and chapters.json to scripts/video/out. Run make_video.sh to do everything.
"""
import argparse, asyncio, base64, json, time
from pathlib import Path
from playwright.async_api import async_playwright

HERE = Path(__file__).resolve().parent
TOTAL, W, H = 20, 1440, 900
TEAL, RUST, SAND = "#3cbfae", "#f08a4b", "#e9b04f"      # quota gap, accounts, agents
LOGO = ('<div class="fw-logo"><svg viewBox="0 0 32 32" width="46" height="46"><circle cx="16" cy="16" r="11" fill="none" stroke="#3cbfae" '
        'stroke-width="2.6"/><circle cx="16" cy="16" r="4" fill="#fff"/><circle cx="26" cy="9" r="3.4" fill="#f08a4b"/></svg>GTM Orbit</div>')


async def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--url", required=True)
    ap.add_argument("--chrome")
    ap.add_argument("--out", default=str(HERE / "out"))
    a = ap.parse_args()
    out = Path(a.out); (out / "frames").mkdir(parents=True, exist_ok=True)
    frames, chapters, step = [], [], {"n": 0}
    async with async_playwright() as pw:
        b = await pw.chromium.launch(executable_path=a.chrome, args=["--no-sandbox"])
        ctx = await b.new_context(viewport={"width": W, "height": H}, device_scale_factor=1, color_scheme="light")
        await ctx.add_init_script((HERE / "overlay.js").read_text())
        p = await ctx.new_page()
        await p.goto(a.url, wait_until="domcontentloaded"); await p.wait_for_selector(".deal"); await p.wait_for_timeout(800)
        cdp = await ctx.new_cdp_session(p); t0 = time.monotonic(); now = lambda: time.monotonic() - t0

        def on_frame(e):
            f = out / "frames" / f"{len(frames) + 1:06d}.jpg"; f.write_bytes(base64.b64decode(e["data"]))
            frames.append({"file": f.name, "t": now()})
            asyncio.ensure_future(cdp.send("Page.screencastFrameAck", {"sessionId": e["sessionId"]}))
        cdp.on("Page.screencastFrame", on_frame)
        await cdp.send("Page.startScreencast", {"format": "jpeg", "quality": 92, "maxWidth": W, "maxHeight": H})

        wait = lambda s: p.wait_for_timeout(int(s * 1000))
        L = p.locator

        async def cap(part, title, body, color, right=False):
            step["n"] += 1
            chapters.append({"t": round(now(), 2), "title": title, "persona": part})
            await p.evaluate("([k,t,b,c,r]) => window.__fw.cap(k,t,b,c,false,r)", [f"{step['n']:02d} / {TOTAL} · {part}", title, body, color, right])
            await wait(.5)

        async def click(loc):
            await loc.scroll_into_view_if_needed(); await wait(.25)
            r = await loc.bounding_box(); x, y = r["x"] + min(r["width"] / 2, 80), r["y"] + r["height"] / 2
            await p.evaluate("([x,y]) => window.__fw.cur(x,y)", [x, y]); await wait(.85)
            await p.evaluate("([x,y]) => window.__fw.ripple(x,y)", [x, y]); await wait(.25)
            await loc.click(); await wait(.8)

        async def show(loc, label, secs, top=90, max_h=None, scroll=True):
            if scroll:
                await loc.evaluate("(el, top) => window.scrollBy({top: el.getBoundingClientRect().top - top, behavior: 'smooth'})", top); await wait(.8)
            r = await loc.bounding_box(); h = min(r["height"], max_h or H - r["y"] - 20)
            await p.evaluate("([x,y,w,h,l]) => window.__fw.hl(x,y,w,h,l)", [r["x"], r["y"], r["width"], h, label]); await wait(secs)

        nohl = lambda: p.evaluate("window.__fw.nohl()")
        async def top():
            await nohl(); await p.evaluate("window.scrollTo({top:0,behavior:'smooth'})"); await wait(.7)
        card = lambda html: p.evaluate("(h) => window.__fw.card(h)", html)
        deal = lambda name: L(".deal", has_text=name)
        G, A, B = "Quota gap", "Accounts", "Agents and approval"

        chapters.append({"t": 0, "title": "What's new in version 2", "persona": "Title"})
        await card(LOGO + '<h1>Version 2: start with the gap.</h1><p>See what is left to close, which accounts can close it, who is missing, and what the buyer said back.</p>'
                   '<div class="fw-small">No sound · all companies, people and numbers are fictional</div>')
        await wait(5.5); await p.evaluate("window.__fw.nocard()"); await wait(.8)

        # ---- quota gap
        await cap(G, "One number starts the day", "Alex has closed $120K of a $600K quota. That leaves $480K, with 69 days to go.", TEAL)
        await show(L(".gap-hero h1"), "What is left to close", 4.5, scroll=False)
        await cap(G, "Half the gap isn't covered", "Open deals are expected to bring $237K. The striped part, $243K, has nothing behind it yet.", TEAL)
        await show(L(".gap-bar"), "Closed · expected · uncovered", 5, scroll=False)
        await cap(G, "Three deals can still close in time", "Each one shows its new revenue, who is missing, the outreach brief and the buyer's reply.", TEAL)
        await show(deal("Brightwater"), "Biggest deal first", 5, top=150)
        await cap(G, "A renewal counts only its growth", "Harborline is a $520K renewal, but $480K is existing revenue. Only $40K closes the gap.", TEAL)
        await show(deal("Harborline").locator(".deal-money"), "$40K, not $520K", 5, top=330); await nohl()
        await cap(G, "What isn't counted, and why", "Next-quarter and lost deals stay out. With no open deal, the amount is unknown, never zero.", TEAL, right=True)
        await show(L(".notcounted"), "7 accounts left out", 5.5, top=170); await nohl()
        await cap(G, "The math is open", "Every rule is written down. The stage rates are illustrative, and the screen says so.", TEAL)
        await click(L(".gap-more summary").nth(1))
        await show(L(".gap-more details").nth(1), "How this is worked out", 5.5, top=120); await nohl()
        await cap(G, "A plan is a choice, not progress", "Alex drops Harborline and saves. The plan is recorded, and the gap stays at $480K.", TEAL)
        await show(L(".plan"), "", .1, top=560); await nohl()
        await click(L('[data-pick="GTM-0004-1"]')); await click(L("[data-gap=save]"))
        await show(L(".plan"), "Saved · gap unchanged", 4, scroll=False); await top()

        # ---- accounts
        await cap(A, "The gap leads to a missing person", "Northstar is worth $185K, but nobody has reached its budget owner. One click shows who to look for.", RUST)
        await click(deal("Northstar").locator("[data-gap=people]"))
        await show(L(".tabpanel"), "Buying group · 2 of 4 roles", 6, top=120, max_h=520); await top()
        await cap(A, "Every account, ranked and flagged", "Scores come from the scoring model. Stale and unscored accounts are labeled, not buried.", RUST, right=True)
        await show(L(".rail"), "Ranked queue", 5, scroll=False); await nohl()
        await cap(A, "Signals say why now", "Calls, deals, usage and intent, each with its source, date and record ID.", RUST)
        await click(L("[data-tab=signals]"))
        await show(L(".tabpanel"), "13 cited signals", 5.5, top=120, max_h=480); await nohl()
        await cap(A, "Unknown stays unknown", "Score and inputs shows what the model knew, how fresh it was, and what it never saw.", RUST)
        await click(L("[data-tab=inputs]"))
        await show(L(".tabpanel"), "Score and inputs", 5, top=120, max_h=480); await top()

        # ---- agents
        await cap(B, "Four agents prepare the brief", "Discover, Research, Compose and Validate run in order. Each stage lights up as it finishes.", SAND)
        await click(L("#runBtn")); await show(L(".orbit-wrap"), "Agents at work", .1, scroll=False)
        await p.wait_for_selector("#approveBtn", timeout=25000); await nohl(); await wait(.5)
        await p.evaluate("document.querySelectorAll('#briefBody details')[0].scrollIntoView({block:'center',behavior:'smooth'})"); await wait(.7)
        await L("#briefBody details summary").first.click(); await wait(.3)
        await p.evaluate("document.querySelector('.brief').scrollTo({top:document.querySelector('.brief').scrollTop+260,behavior:'smooth'})"); await wait(.7)
        await cap(B, "It catches its own mistake", "A draft claimed Northstar was expanding into three new regions. Nothing supports that, so it goes back.", SAND)
        await show(L("#briefBody .flagline").first, "Unsupported claim", 5, scroll=False)
        await nohl(); await top(); await p.evaluate("document.querySelector('.brief').scrollTo({top:170,behavior:'smooth'})"); await wait(.7)
        await cap(B, "Every claim cites its evidence", "The final draft, its record IDs and the check that passed. Alex can edit any of it.", SAND)
        await show(L("#briefBody .section", has_text="Draft v").first, "Cited draft", 5.5, scroll=False); await nohl()
        await cap(B, "Alex decides. Nothing is sent.", "Approving records the decision. Sending the email stays with the seller.", SAND)
        await click(L("#approveBtn")); await p.wait_for_selector(".decided.approved"); await show(L(".decided.approved"), "Approved, not sent", 3.8, scroll=False); await nohl()
        await cap(B, "Every step is on the record", "Agents, checks and people: who did what, and when.", SAND)
        await show(L(".trail"), "Audit trail", 5.5, top=90); await top()
        await cap(B, "It knows when to stop", "Everyone at Verdant Grid has opted out of email. Orbit stops and writes no draft.", SAND)
        await click(L(".qitem", has_text="Verdant")); await click(L("#runBtn")); await p.wait_for_selector("#briefBody .stop", timeout=15000)
        await show(L("#briefBody .stop"), "No permitted contact", 4.5, scroll=False); await nohl()

        # ---- back to the gap
        await cap(G, "Good work doesn't move the number", "Northstar's outreach is approved, yet the gap is still $480K. Only a closed deal changes it.", TEAL)
        await click(L(".views [data-view=gap]")); await show(deal("Northstar").locator(".chain"), "Brief approved", 4.5, top=300); await top()
        await cap(G, "Then the buyer writes back", "Brightwater likes it but has no budget this quarter. Alex logs their exact words.", TEAL)
        await click(deal("Brightwater").locator("[data-gap=reply]"))
        await L("#replyText").press_sequentially("We like it, but we don't have budget this quarter.", delay=40)
        await click(L("input[value=later]")); await click(L("#replyDialog button.primary")); await top()
        await cap(G, "Bad news shows up at once", "The uncovered part jumps from $243K to $413K, while there's still time to act.", TEAL)
        await show(L(".gap-hero"), "$170K just became uncovered", 6, scroll=False); await nohl()
        await p.evaluate("window.__fw.nocap()"); await wait(.4)
        chapters.append({"t": round(now(), 2), "title": "Try it yourself", "persona": "Closing"})
        await card(LOGO + '<h1>Good news never adds money. Bad news can take it away.</h1><p>Try it: hithakishore-all.github.io/gtm-orbit</p>'
                   '<p>Code: github.com/hithakishore-all/gtm-orbit</p><div class="fw-small">Version 2 · fictional data · © 2026 Hitha Kishore. All rights reserved.</div>')
        await wait(5.5); end = now(); await cdp.send("Page.stopScreencast"); await b.close()
    assert step["n"] == TOTAL, step
    (out / "timeline.json").write_text(json.dumps({"frames": frames, "segments": [{"start": 0, "end": end}]}))
    (out / "chapters.json").write_text(json.dumps(chapters, indent=1))
    print(f"recorded {len(frames)} frames, {len(chapters)} chapters, {end:.1f}s")

asyncio.run(main())
