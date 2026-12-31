import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "chrome" });
try {
  for (const javaScriptEnabled of [false, true]) {
    const page = await browser.newPage({
      javaScriptEnabled,
      viewport: { width: 390, height: 844 },
    });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(process.env.URL || "http://127.0.0.1:4186/", {
      waitUntil: "networkidle",
    });
    for (const lang of ["en", "ko"]) {
      assert.equal(await page.locator("html").getAttribute("lang"), lang);
      assert.equal(await page.locator("#faq summary").count(), 4);
      await page.locator("#faq summary").first().click();
      assert.match(
        await page.locator("#faq details[open] p").innerText(),
        /Workbench/,
      );
      assert.equal(
        await page
          .locator("h1 [aria-hidden]")
          .first()
          .evaluate((el) => getComputedStyle(el).opacity),
        "1",
      );
      await page.locator(".lang").click();
      await page.waitForURL(lang === "en" ? "**/ko/" : "**/", {
        waitUntil: "networkidle",
      });
    }
    assert.deepEqual(errors, []);
    console.log(
      "Language links, FAQ and hero passed, JS enabled:",
      javaScriptEnabled,
    );
    await page.close();
  }
} finally {
  await browser.close();
}
