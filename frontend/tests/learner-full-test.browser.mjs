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
  state: "done",
  attempts: 3,
  lastResult: "submitted-attempt",
  cefr: "B2",
  startedAt: "2026-10-01T10:00:00Z",
  submittedAt: "2026-10-01T12:00:00Z",
};
try {
  for (const [width, lang, theme] of [1280,768,390].flatMap(width=>['vi','en'].map(lang=>[width,lang,width===390?'dark':'light']))) {
    const locale = JSON.parse(
      readFileSync("./src/i18n/locales/" + lang + ".json", "utf8"),
    );
    const strings = locale.fullTest;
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
      if(p==="comments")data={data:{comments:[],total:0,hasMore:false}};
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
    const shot=async name=>{if(process.env.FULL_TEST_SHOTS){assert.equal(await page.getByText('Unexpected Application Error!').count(),0,name);await page.screenshot({path:join(process.env.FULL_TEST_SHOTS,width+'-'+lang+'-'+name+'.png')});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),name+' overflow '+await page.evaluate(()=>Array.from(document.querySelectorAll('body *')).filter(el=>el.getBoundingClientRect().right>innerWidth+1).slice(0,8).map(el=>el.className).join(',')))}};
    await page.goto(origin+'/full-test/overview');await page.getByRole('heading',{name:locale.fullTestOverview.title,exact:true}).waitFor();
    const comments = page.getByRole('region', {name:locale.comments.title, exact:true});
    assert.equal(await comments.count(), 0);
    assert.equal(await page.getByRole('table', {name:locale.fullTestOverview.bands}).getByRole('row').count(), 5);
    assert.ok(await page.getByText(locale.fullTestOverview.exampleTotal, {exact:true}).isVisible());
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    await shot('overview');
    const button = (name, scope = page) =>
      scope.getByRole("button", { name, exact: true });
    for (purpose of ["EXAM", "PRACTICE"])
      for (const source of ["PRESET", "RANDOM", "MANUAL"]) {
        await page.goto(
          origin + "/full-test/" + (purpose === "EXAM" ? "tests" : "practice"),
          { waitUntil: "domcontentloaded" },
        );
        const custom = page.getByRole("button", {
          name: strings.random, exact:true,
        });
        await custom.waitFor();
        await comments.waitFor();
        await button(strings.start).waitFor();
        await page.getByText('B2', {exact:true}).waitFor();
        await page.getByText('02:00:00', {exact:true}).waitFor();
        assert.ok(
          (await custom.boundingBox()).y <=
            (await button(strings.start).boundingBox()).y,
        );
        await shot("list-"+purpose);
        if (source === "PRESET") {
          await page.screenshot({
            path: join(
              tmpdir(),
              "aptis-full-test-" + width + "-" + lang + ".png",
            ),
          });
          await button(strings.start).click();
        } else {
          await button(source==="RANDOM"?strings.random:strings.manual).click();
          await shot("builder-"+source);
          if (source === "RANDOM") await button(strings.generate).click();
          else {

            for (let i = 0; i < 5; i++) {
              await button(strings.choose).first().click();
              if(i===0)await shot("picker");
              await page
                .getByRole("dialog")
                .getByRole("button", { name: new RegExp("Paper " + i) })
                .click();
            }
          }
          await button(strings.continue).click();
        }
        const dialog = page.getByRole("dialog");
        await shot("confirm-"+purpose);
        await button(strings.continue, dialog).click();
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
        await shot("attempt-"+purpose);
        assert.equal(payload.source, source);
        assert.equal(payload.purpose, purpose);
        const entryUrl = new URL(page.url());
        assert.equal(entryUrl.searchParams.get("attemptId"), "aid");
        assert.ok(!entryUrl.searchParams.has("section"));
        entryUrl.searchParams.set("section","5");
        entryUrl.searchParams.set("finalSection","true");
        await page.goto(entryUrl.href);
        await page.locator('li[aria-current="step"]').first().waitFor();
        assert.equal(await page.locator('ol:has(li[aria-current="step"]) li').first().getAttribute('aria-current'),'step');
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
