import assert from "node:assert/strict";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readFileSync } from "node:fs";
import { chromium } from "playwright";
import { preview } from "vite";
const server = await preview({ preview: { host: "127.0.0.1", port: 0 } });
const origin = "http://127.0.0.1:" + server.httpServer.address().port;
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || chromium.executablePath(),
  args: [
    "--use-fake-device-for-media-stream",
    "--use-fake-ui-for-media-stream",
  ],
});
const order = ["GRAMMAR_VOCAB", "READING", "LISTENING", "WRITING", "SPEAKING"];
const components = order.map((component, i) => ({
  testId: "skill-" + i,
  snapshotId: "pin-" + i,
  title: "Paper " + i,
  component,
  durationMinutes: [25, 35, 40, 50, 12][i],
  state: "notDone",
}));
const set = {
  id: "fixture",
  title: "Published fixture",
  order,
  components,
  state: "notDone",
  attempts: 0,
};
try {
  for (const [width, lang, theme] of [
    [1280, "en", "light"],
    [390, "vi", "dark"],
    [1280, "vi", "dark"],
    [390, "en", "light"],
  ]) {
    const strings = JSON.parse(
      readFileSync("./src/i18n/locales/" + lang + ".json", "utf8"),
    ).fullTest;
    const context = await browser.newContext({
      viewport: { width, height: 900 },
      permissions: ["microphone"],
    });
    await context.addInitScript(
      ([l, t]) => {
        localStorage.setItem("aptimate-language", l);
        localStorage.setItem("aptimate-theme", t);
      },
      [lang, theme],
    );
    const page = await context.newPage();
    page.setDefaultTimeout(8000);
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    let purpose, session, payload;
    await page.route("**/api/v1/**", async (route) => {
      const url = new URL(route.request().url()),
        p = url.pathname.replace("/api/v1/", "");
      let data = {};
      if (p.endsWith("/me"))
        data = {
          id: "user",
          role: "STUDENT",
          firstName: "Long Learner Account Name",
          status: "ACTIVE",
        };
      if (p === "full-tests/sets") data = { items: [set], total: 1 };
      if (p === "full-tests/sets/fixture") data = set;
      if (p === "full-tests/candidates")
        data = {
          items: components.filter(
            (c) => c.component === url.searchParams.get("component"),
          ),
          total: 1,
        };
      if (p === "full-tests/random-preview") data = { items: components };
      if (p === "full-tests/settings")
        data = { speaking: false, writing: false };
      if (p === "full-tests/sessions/active") data = null;
      if (p === "full-tests/sessions") {
        payload = route.request().postDataJSON();
        session = {
          sessionId: "sid",
          status: "IN_PROGRESS",
          purpose,
          revision: 0,
          serverTime: new Date().toISOString(),
          children: [],
          progress: {
            title: set.title,
            order,
            currentIndex: 0,
            components: Object.fromEntries(
              components.map((c) => [c.component, c]),
            ),
            practiceExpiresAt: new Date().toISOString(),
          },
        };
        data = session;
      }
      if (p === "full-tests/sessions/sid") data = session;
      if (p.endsWith("/GRAMMAR_VOCAB/start")) {
        session = {
          ...session,
          revision: 1,
          children: [{ id: "aid", component: order[0], status: "IN_PROGRESS" }],
        };
        data = { session, attemptId: "aid" };
      }
      if (p === "test-attempts/aid" || p === "practice-attempts/aid") {
        data = {
          attemptId: "aid",
          fullTest: {sessionId:"sid", order, position:1, completed:[], isFinal:false, purpose},
          status: "IN_PROGRESS",
          component: order[0],
          purpose,
          canAnswer: true,
          answers: {},
          progress: {},
          revision: 0,
          serverTime: new Date().toISOString(),
          expiresAt:
            purpose === "EXAM"
              ? new Date(Date.now() + 600000).toISOString()
              : null,
          paper: {
            component: order[0],
            mode: "full",
            items: [],
            parts: {
              1: {
                instruction: "Original English instruction.",
                questions: [],
              },
              2: { sets: [] },
            },
          },
        };
      }
      await route.fulfill({
        contentType: "application/json",
        body: JSON.stringify(data),
      });
    });
    const button = (name, scope = page) =>
      scope.getByRole("button", { name, exact: true });
    for (purpose of ["EXAM", "PRACTICE"])
      for (const source of ["PRESET", "RANDOM", "MANUAL"]) {
        await page.goto(
          origin + "/full-test/" + (purpose === "EXAM" ? "tests" : "practice"),
          { waitUntil: "domcontentloaded" },
        );
        const custom = page.getByRole("button", {
          name: new RegExp(strings.createRandom),
        });
        await custom.waitFor();
        await button(strings.view).waitFor();
        assert.ok(
          (await custom.boundingBox()).y <=
            (await button(strings.view).boundingBox()).y,
        );
        if (source === "PRESET") {
          await page.screenshot({
            path: join(
              tmpdir(),
              "aptis-full-test-" + width + "-" + lang + ".png",
            ),
          });
          await button(strings.view).click();
        } else {
          await custom.click();
          if (source === "RANDOM") await button(strings.generate).click();
          else {
            await button(strings.manual).click();
            for (let i = 0; i < 5; i++) {
              await button(strings.choose).first().click();
              await page
                .getByRole("dialog")
                .getByRole("button", { name: new RegExp("Paper " + i) })
                .click();
            }
          }
          await button(strings.continue).click();
        }
        const dialog = page.getByRole("dialog");
        await button(strings.speaker, dialog).click();
        await dialog.getByLabel(strings.heard, { exact: true }).check();
        await button(strings.mic, dialog).click();
        await button(strings.start, dialog).click();
        if (purpose === "PRACTICE")
          await page
            .locator("ol")
            .getByRole("button", { name: strings.start, exact: true })
            .first()
            .click();
        await page
          .getByText("Original English instruction.", { exact: true })
          .waitFor();
        assert.equal(payload.source, source);
        assert.equal(payload.purpose, purpose);
        const entryUrl = new URL(page.url());
        assert.equal(entryUrl.searchParams.get("attemptId"), "aid");
        assert.ok(!entryUrl.searchParams.has("section"));
        entryUrl.searchParams.set("section","5");
        entryUrl.searchParams.set("finalSection","true");
        await page.goto(entryUrl.href);
        await page.locator('li[aria-current="step"]').first().waitFor();
        assert.match(await page.locator('li[aria-current="step"]').first().innerText(),/^1\s/);
        assert.equal(
          await page.evaluate(
            () => document.documentElement.scrollWidth > innerWidth,
          ),
          false,
        );
      }
    assert.deepEqual(errors, []);
    await context.close();
    console.log(width, lang, theme, "six learner journeys passed");
  }
} finally {
  await browser.close();
  await new Promise((resolve) => server.httpServer.close(resolve));
}
