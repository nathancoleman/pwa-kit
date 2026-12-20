// Run with node refresh.test.cjs with Playwright and its Chromium build installed.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch();
  try {
    for (const [ua, installed, mode, expected] of [
      ["iPhone", true, "", true],
      ["iPhone", false, "", false],
      ["Android Chrome/120", true, "", false],
      ["Android Chrome/120", true, "on", true],
      ["iPhone", true, "off", false],
      ["Linux", true, "", true],
    ]) {
      const page = await browser.newPage({
        hasTouch: true,
        userAgent: ua,
        viewport: { width: 390, height: 800 },
      });
      await page.addInitScript(
        (installed) =>
          Object.defineProperty(navigator, "standalone", { value: installed }),
        installed,
      );
      let loads = 0;
      await page.route("https://example.org/**", (r) => {
        if (r.request().url().endsWith("kit.js"))
          return r.fulfill({
            path: __dirname + "/assets/kit.js",
            contentType: "application/javascript",
          });
        loads++;
        return r.fulfill({
          contentType: "text/html",
          body:
            '<!doctype html><html data-pwa-refresh="' +
            mode +
            '"><script type=module src="/kit.js"></script><body style="height:200vh"><div style="touch-action:none;height:80px"></div><div style="height:80px;overflow:auto"><section style="height:200px"></section></div></body></html>',
        });
      });
      await page.goto("https://example.org/");
      await page.evaluate(() => customElements.whenDefined("pwa-settings"));
      const session = await page.context().newCDPSession(page);
      const send = (type, ...touchPoints) =>
        session.send("Input.dispatchTouchEvent", { type, touchPoints });
      async function drag(y, dx, dy, ready = false, cancel = false) {
        await page.waitForTimeout(250);
        await send("touchStart", { x: 110, y });
        for (let i = 1; i <= 4; i++)
          await send("touchMove", {
            x: 110 + (dx * i) / 4,
            y: y + (dy * i) / 4,
          });
        assert.equal(
          await page.getByText("Release to refresh").count(),
          +ready,
          JSON.stringify({ ua, y, dx, dy, installed, mode }),
        );
        await send(cancel ? "touchCancel" : "touchEnd");
      }
      if (expected) {
        await page.evaluate(() => scrollTo(0, 500));
        await drag(300, 0, 120);
        await page.evaluate(() => scrollTo(0, 0));
        await drag(40, 0, 120);
        await drag(115, 0, 120);
        await drag(300, 0, 45);
        await drag(300, 150, 100);
        await drag(300, 0, 120, true, true);
        assert.equal(loads, 1);
      }
      const reloaded = expected
        ? page.waitForEvent("load", { timeout: 4000 })
        : null;
      await drag(300, 0, 120, expected);
      await reloaded;
      assert.equal(loads, 1 + expected);
      console.log("pass", ua, installed, mode);
      await page.close();
    }
  } finally {
    await browser.close();
  }
})();
