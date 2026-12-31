import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "chrome" });
try {
  for (const width of [1440, 390, 320, 768]) {
    const p = await browser.newPage({ viewport: { width, height: 980 } });
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    await p.goto(process.env.URL || "http://127.0.0.1:4186", {
      waitUntil: "networkidle",
    });
    await p.waitForTimeout(750);
    if (process.env.SHOTS)
      await p.screenshot({ path: "/tmp/wb" + width + ".png" });
    for (const tab of await p.locator(".screenTabs button").all()) {
      await tab.click();
      await p.locator(".screenShot img").evaluate((img) => img.decode());
      assert.equal(
        await p.locator(".screenShot img").evaluate((img) => img.naturalWidth),
        2220,
      );
    }
    await p.locator(".screenShot").click();
    await p.locator(".lightbox[open]").waitFor();
    await p.locator(".lightTools button").first().click();
    await p.keyboard.press("Escape");
    await p.locator(".lightbox").waitFor({ state: "hidden" });
    if (process.env.SHOTS) {
      await p
        .locator("#screens")
        .evaluate((el) => el.scrollIntoView({ behavior: "instant" }));
      await p.waitForTimeout(450);
      await p.screenshot({ path: "/tmp/gallery" + width + ".png" });
    }
    await p.locator(".secondary").click();
    p.setDefaultTimeout(4500);
    p.on("console", (m) => {
      if (m.type() === "error") console.log(m.text().slice(0, 180));
    });
    const app = p.frameLocator("#demo iframe");
    const step = async (id) =>
      app
        .locator('[data-id="' + id + '"]')
        .first()
        .click();
    await p.waitForTimeout(1000);
    if (process.env.SHOTS)
      await p.screenshot({ path: "/tmp/real" + width + ".png" });
    // Click the visible scaled task through screen coordinates.
    const frameBox = await p.locator("#demo iframe").boundingBox();
    const point = await app.locator("[data-id=t1]").evaluate((el) => {
      const box = el.getBoundingClientRect();
      return [
        (box.x + box.width / 2) / innerWidth,
        (box.y + box.height / 2) / innerHeight,
      ];
    });
    await p.mouse.click(
      frameBox.x + frameBox.width * point[0],
      frameBox.y + frameBox.height * point[1],
    );
    await app
      .locator("#top")
      .getByText("search-input", { exact: false })
      .first()
      .waitFor();
    await p.locator(".demoHeader button").first().click();
    await app
      .locator("#top")
      .getByText("checkout-cart", { exact: false })
      .first()
      .waitFor();
    console.log(width, "scaled click and reset passed");
    await p.locator(".demoHeader button").nth(1).click();
    await app.locator("#changeFiles .active").waitFor();
    await app.locator("#screen .xterm").first().waitFor();
    await p.waitForTimeout(400);
    await step("r1");
    await app
      .locator("#top")
      .getByText("checkout-pay", { exact: false })
      .first()
      .waitFor();
    await step("t1");
    await step("r0");
    await app
      .locator("#top")
      .getByText("search-input", { exact: false })
      .first()
      .waitFor();
    await step("t0");
    await step("r0");
    await step("check");
    await step("chat");
    await app.locator("#resumeChat").click();
    await p.waitForTimeout(400);
    await app.locator("#chatDraft textarea").fill("캐시 수정");
    await app.locator("#sendDraft").click();
    await p.waitForTimeout(500);
    if (process.env.SHOTS)
      await p.screenshot({ path: "/tmp/chat" + width + ".png" });
    await step("since");
    assert.match(
      await app.locator("#work").innerText(),
      /기존 비교로 돌아가기/,
    );
    await app.locator("#hideChat").click();
    await step("g0");
    await app.locator('[title*="Unstage"]').first().waitFor();
    await step("pr");
    await app.locator("#threads button").first().waitFor();
    await p.locator(".demoHeader button").last().click();
    await p.locator(".demoExpanded").waitFor();
    await p.locator(".demoHeader button").last().click();
    await p.locator(".lang").click();
    await p.reload({ waitUntil: "networkidle" });
    await p.locator("html[lang=ko]").waitFor();
    assert.deepEqual(errors, []);
    await p.close();
  }
} finally {
  await browser.close();
}
