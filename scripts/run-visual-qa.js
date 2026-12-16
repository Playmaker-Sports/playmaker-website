const { chromium } = require("playwright");

const baseUrl = process.env.PLAYMAKER_QA_BASE_URL || "http://localhost:4173";
const failures = [];

function fail(message) {
  failures.push(message);
  console.error("FAIL:", message);
}

async function expectVisible(page, selector, message) {
  const locator = page.locator(selector).first();
  if ((await locator.count()) === 0) {
    fail(message + ` (missing selector: ${selector})`);
    return false;
  }
  const visible = await locator.isVisible().catch(() => false);
  if (!visible) {
    fail(message + ` (not visible: ${selector})`);
    return false;
  }
  return true;
}

async function expectTextNotContaining(page, selector, disallowed, message) {
  const text = await page.locator(selector).first().textContent().catch(() => "");
  if ((text || "").includes(disallowed)) {
    fail(message + ` (found "${disallowed}")`);
  }
}

async function expectCount(page, selector, expected, message) {
  const count = await page.locator(selector).count();
  if (count !== expected) {
    fail(`${message} (expected ${expected}, got ${count})`);
  }
}

async function expectCountAtLeast(page, selector, minimum, message) {
  const count = await page.locator(selector).count();
  if (count < minimum) {
    fail(`${message} (expected at least ${minimum}, got ${count})`);
  }
}

async function expectImagesLoaded(page, selector, message) {
  const unloadedCount = await page.locator(selector).evaluateAll((images) =>
    images.filter((image) => !image.complete || image.naturalWidth === 0).length
  );
  if (unloadedCount > 0) {
    fail(`${message} (${unloadedCount} image${unloadedCount === 1 ? "" : "s"} failed to load)`);
  }
}

async function expectFooter(page) {
  await expectVisible(page, ".site-footer", "Footer should be visible");
  await expectVisible(page, '.footer-app-links a[href*="apps.apple.com"]', "App Store link should be visible");
  await expectVisible(page, '.footer-app-links a[href*="play.google.com"]', "Google Play link should be visible");
  await expectCount(page, ".footer-socials .social-btn", 4, "Footer should show four social buttons");
}

async function expectNoErrorState(page, selector, message) {
  const errorText = (await page.locator(selector + " .data-error").allTextContents()).join(" ");
  if (errorText) fail(`${message} (${errorText.trim()})`);
}

async function run() {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 1200 } });
  // Any uncaught exception fails QA (this is how a missing renderer shipped).
  page.on("pageerror", (error) => fail(`Uncaught page error on ${page.url()}: ${error.message}`));

  await page.goto(`${baseUrl}/index.html`, { waitUntil: "networkidle" });
  await expectTextNotContaining(page, "#hero-title", "Loading", "Homepage hero should load event content");
  const heroTitle = (await page.locator("#hero-title").textContent().catch(() => "")) || "";
  if (!heroTitle.includes("Playmaker Sports")) {
    fail(`Homepage should lead with the Playmaker Sports brand (got "${heroTitle.trim()}")`);
  }
  await expectCount(page, ".home-hero-watermark", 0, "Homepage hero should remain image-only");
  const heroHeight = await page.locator(".home-hero").evaluate((element) => Math.round(element.getBoundingClientRect().height));
  if (heroHeight >= 1000) {
    fail(`Homepage hero should be shorter than a full viewport (got ${heroHeight}px)`);
  }
  await expectCount(page, ".home-hero-mark", 0, "Homepage hero should not show decorative vertical text");
  await expectCount(page, ".home-hero .hero-text-eyebrow, .home-hero .hero-footnote, .home-hero .hero-buttons", 0, "Homepage hero should keep its copy and controls minimal");
  // Expectations that change with the season come from the site's own event settings,
  // photo list and articles, so a new event or article doesn't fail QA.
  const config = await page.evaluate(() => fetchConfig());
  const expectedEventNames = config.eventOrder.map((id) => config.events[id].eventName.replace(/ \d{4}$/, ""));
  await expectCount(page, "#events-grid .event-card", expectedEventNames.length, "Homepage should render a card for every listed event");
  const eventImageSizes = await page.locator("#events-grid .event-card-img").evaluateAll((images) =>
    images.map((image) => {
      const box = image.getBoundingClientRect();
      return { width: Math.round(box.width), height: Math.round(box.height) };
    })
  );
  if (eventImageSizes.some((size) => size.width !== eventImageSizes[0].width || size.height !== eventImageSizes[0].height)) {
    fail(`Homepage event images should use equal proportions (got ${JSON.stringify(eventImageSizes)})`);
  }
  const playmakersCupCardPhoto = await page.locator(".event-story-playmakers-cup .event-card-bg").getAttribute("src");
  if (playmakersCupCardPhoto !== "assets/news/first-playmakers-cup-recap.webp") {
    fail(`Playmakers Cup card should use color photography (got ${playmakersCupCardPhoto || "no image"})`);
  }
  const homepageEventNames = await page.locator("#events-grid .event-name").allTextContents();
  if (JSON.stringify(homepageEventNames) !== JSON.stringify(expectedEventNames)) {
    fail(`Homepage events should follow the event settings order ${JSON.stringify(expectedEventNames)} (got ${JSON.stringify(homepageEventNames)})`);
  }
  const grayCards = await page.locator("#events-grid .event-card-bg").evaluateAll((images) => images.filter((image) => getComputedStyle(image).filter.includes("grayscale")).length);
  if (grayCards) fail(`Event cards should all be in color (${grayCards} in black and white)`);
  const cutNames = await page.locator("#events-grid .event-story").evaluateAll((cards) => cards.filter((card) => {
    const text = document.createRange();
    text.selectNodeContents(card.querySelector(".event-name"));
    return text.getBoundingClientRect().right > card.getBoundingClientRect().right;
  }).length);
  if (cutNames) fail(`${cutNames} event card name(s) are cut off`);
  await expectVisible(page, ".home-hero-media.is-active", "Homepage should lead with tournament photography");
  await expectImagesLoaded(page, ".home-hero-media.is-active", "Homepage hero media should load");
  const heroPhotoCount = await page.evaluate(() => HOME_HERO_PHOTOS.length);
  if (heroPhotoCount < 2) fail(`Homepage hero should have at least two photos (got ${heroPhotoCount})`);
  await expectCount(page, "#home-hero-pagination button", heroPhotoCount, "Homepage hero should provide one slideshow control per photo");
  await expectCount(page, "#home-countdown", 0, "Homepage hero should not show an event countdown");
  await expectVisible(page, "#upcoming-event #upcoming-title", "Homepage second section should show the current event");
  const secondSectionId = await page.locator("main > section").nth(1).getAttribute("id");
  if (secondSectionId !== "upcoming-event") {
    fail(`Homepage current event should be the second section (got "${secondSectionId || "no id"}")`);
  }
  await expectTextNotContaining(page, "#upcoming-title", "Loading", "Homepage next-tournament section should load event content");
  await expectCount(page, ".home-event-logo, .event-story-logo", 0, "Homepage should not show tournament logos");
  await expectVisible(page, ".home-join-section .join-title", "Homepage contact CTA should show its heading");
  const joinTitleColor = await page.locator(".home-join-section .join-title").evaluate((element) => getComputedStyle(element).color);
  if (joinTitleColor !== "rgb(255, 255, 255)") {
    fail(`Homepage contact CTA heading should be white (got ${joinTitleColor})`);
  }
  await expectFooter(page);

  await page.goto(`${baseUrl}/news.html`, { waitUntil: "networkidle" });
  const posts = require("../dist/data/news.json");
  if (!posts.length) fail("News should have at least one post");
  await expectCount(page, "#news-grid .news-card", posts.length, "News page should render every post");
  await expectImagesLoaded(page, "#news-grid .news-card img", "News images should load from the built site");
  const firstArticleHref = await page.locator("#news-grid .news-card").first().getAttribute("href");
  if (!firstArticleHref) {
    fail("News cards should link to complete article pages");
  } else {
    await page.goto(`${baseUrl}/${firstArticleHref}`, { waitUntil: "networkidle" });
    await expectVisible(page, ".news-article .article-body", "News article should render its full body");
    await expectCountAtLeast(page, ".news-article .article-body p", 4, "News article should contain its full body copy");
    await expectImagesLoaded(page, ".article-hero img", "News article hero image should load");
  }
  await expectFooter(page);

  await page.goto(`${baseUrl}/partners.html`, { waitUntil: "networkidle" });
  await expectCount(page, ".partner-grid .partner-logo", 11, "Partners page should render all migrated logos");
  await expectImagesLoaded(page, ".partner-grid img", "Partner logos should load from the built site");
  await expectFooter(page);

  await page.goto(`${baseUrl}/contact.html`, { waitUntil: "networkidle" });
  await expectVisible(page, '#contact-form[action="https://playmakersportsapp-api.onrender.com/api/contact"]', "Contact form should use the Playmaker API delivery backend");
  await expectCount(page, "#contact-form [name]", 6, "Contact form fields should be named for delivery");
  await expectFooter(page);

  for (const eventPage of ["playmakers-cup.html", "winter-fest.html", "summer-championship.html"]) {
    await page.goto(`${baseUrl}/${eventPage}`, { waitUntil: "networkidle" });
    await expectCount(page, ".clubs-wall-section", 0, `${eventPage} should not show the club logo wall`);
    await expectCount(page, "#data-container", 0, `${eventPage} should not fetch club data for a hidden logo wall`);
    await expectVisible(page, ".event-info-intro .event-info-logo", `${eventPage} should show its tournament logo above the information`);
    await expectImagesLoaded(page, ".event-info-intro .event-info-logo", `${eventPage} tournament logo should load`);
    await expectCount(page, "#previous-results-section", 0, `${eventPage} should not show previous-results links`);
    await expectCount(page, '.event-nav a[href*="system.gotsport.com"]', 0, `${eventPage} should not show the original GotSport button`);
    await expectFooter(page);
  }

  // Countdown: shown before an event, gone after it. Fixed dates, so the result never depends on today's.
  await withEventSettings(page, "playmakers-cup", { archived: false, startDate: "2099-11-28", endDate: "2099-11-29" }, async () => {
    await page.goto(`${baseUrl}/playmakers-cup.html`, { waitUntil: "networkidle" });
    await expectVisible(page, ".event-info-intro .event-countdown", "An upcoming event should show its countdown with the tournament information");
  });
  await withEventSettings(page, "playmakers-cup", { archived: false, startDate: "2020-11-28", endDate: "2020-11-29" }, async () => {
    await page.goto(`${baseUrl}/playmakers-cup.html`, { waitUntil: "networkidle" });
    await expectVisible(page, ".event-info-intro .event-info-logo", "A finished event should still show its information");
    if (await page.locator(".event-countdown").isVisible()) fail("A finished event should not show a countdown");
  });

  await page.goto(`${baseUrl}/winter-fest.html`, { waitUntil: "networkidle" });
  const winterFestText = await page.locator(".event-page-shell").textContent().catch(() => "");
  if (!(winterFestText || "").includes("February 27–28, 2027")) {
    fail("Winter Fest should show its February 27–28, 2027 dates");
  }

  await page.goto(`${baseUrl}/summer-championship.html`, { waitUntil: "networkidle" });
  await expectVisible(page, '.event-nav a[href="results.html?slug=summer-championship"]', "Summer Championship should link to Playmaker's imported results");

  await page.goto(`${baseUrl}/rules.html?slug=playmakers-cup`, { waitUntil: "networkidle" });
  await expectVisible(page, "#rules-container .rules-header", "Rules page should render the rules header");
  await expectFooter(page);

  await page.goto(`${baseUrl}/results.html?slug=winter-fest`, { waitUntil: "networkidle" });
  await expectTextNotContaining(page, "#data-container", "Loading event data...", "Results page should finish loading");
  await expectVisible(page, "#data-container", "Results data container should be visible");
  await expectNoErrorState(page, "#data-container", "Upcoming-event results page should not show an error");
  await expectFooter(page);

  // Archived results: real standings and schedule must render.
  await page.goto(`${baseUrl}/results.html?event=50767`, { waitUntil: "networkidle" });
  await expectNoErrorState(page, "#data-container", "Winter Fest 2026 results should load");
  await expectCountAtLeast(page, "#ep-standings-container .standings-table tbody tr", 3, "Results page should render standings rows");
  const winterDivisions = await eachDivision(page, async () => {});
  if (winterDivisions.length < 10 || new Set(winterDivisions).size !== winterDivisions.length) {
    fail(`Division buttons should reach every division once (got ${winterDivisions.join(", ")})`);
  }
  await expectCountAtLeast(page, "#ep-schedule-container .match-card", 3, "A division's games should show under its standings");

  await expectCountAtLeast(page, "#ep-schedule-container .match-day-title", 1, "Schedule should group games by day");
  await expectCountAtLeast(page, "#ep-standings-container .club-badge", 3, "Standings should show club badges");

  // Fields view: every game with a location appears under exactly one field.
  await page.goto(`${baseUrl}/results.html?event=51438&view=fields`, { waitUntil: "networkidle" });
  const fieldButtons = page.locator("#ep-field-filters [data-field]");
  let fieldGames = 0;
  for (let i = 0; i < (await fieldButtons.count()); i++) {
    await page.click("#ep-field-menu summary");
    await fieldButtons.nth(i).click();
    fieldGames += await page.locator("#ep-fields-container .match-card").count();
  }
  const locatedGames = await page.evaluate(() =>
    fetch("archived/summer-championship-2026.json").then((r) => r.json()).then((d) => d.matches.filter((m) => m.location).length));
  if (!locatedGames || fieldGames !== locatedGames) fail(`Fields view should show every game once (expected ${locatedGames}, got ${fieldGames})`);

  await page.goto(`${baseUrl}/results.html?view=fields`, { waitUntil: "networkidle" });
  if (((await page.locator("h1:visible").first().textContent()) || "").includes("Loading")) fail("A results link with no event should open the current event");
  await page.goto(`${baseUrl}/results.html?event=51438`, { waitUntil: "networkidle" });
  await expectNoErrorState(page, "#data-container", "Summer Championship 2026 results should load");
  const scheduleText = await page.locator("#ep-schedule-container").textContent().catch(() => "");
  if (!/Aug 0[12], 2026/.test(scheduleText || "")) fail("Schedule should show match dates for the logged-in data shape");
  let sawPks = false;
  await eachDivision(page, async () => {
    sawPks = sawPks || ((await page.locator("#ep-division-view").textContent()) || "").includes("PKs");
  });
  await page.evaluate(() => {
    const game = (stage, homeScore, awayScore, pks) => ({
      type: "Playoffs", stage, homeTeam: "Home FC", awayTeam: "Away FC", homeScore, awayScore, location: "", kickoff: "", status: "",
      hasPKs: Boolean(pks), homePK: pks ? pks[0] : null, awayPK: pks ? pks[1] : null
    });
    const box = document.createElement("div");
    box.id = "qa-finals";
    box.innerHTML = teamDirectory.renderMatchCards([game("Final", 1, 1, [3, 4]), game("Semifinal", 2, 0), game("Final", null, null)]);
    document.body.appendChild(box);
  });
  await expectCount(page, "#qa-finals .match-final", 2, "Only title games should get the Final card");
  const champions = await page.locator("#qa-finals .match-final .match-won .match-team-name").allTextContents();
  if (champions.join() !== "Away FC Champion") fail(`Final card should name the penalty-kick winner and nobody before it is played (got ${JSON.stringify(champions)})`);
  if (!sawPks) fail("Schedule should show penalty-kick results (Summer Championship 2026 final went to PKs)");

  await withEventSettings(page, "playmakers-cup", { archived: false, scheduleDisabled: true }, async () => {
    await page.goto(`${baseUrl}/teams.html?slug=playmakers-cup`, { waitUntil: "networkidle" });
    await expectTextNotContaining(page, "#teams-grid", "Loading teams...", "Teams page should finish loading");
    await expectVisible(page, "#teams-grid", "Teams page grid should be visible");
    const teamsText = await page.locator("#teams-grid").textContent().catch(() => "");
    if (!(teamsText || "").includes("Team data will be available closer to the event.")) {
      fail("Teams page should show the coming-soon placeholder for schedule-disabled events");
    }
    await expectFooter(page);
  });

  await page.goto(`${baseUrl}/teams.html?slug=summer-championship`, { waitUntil: "networkidle" });
  await expectVisible(page, "#teams-grid .team-card", "Archived teams page should render team cards");
  await expectCount(page, "#teams-grid .team-card", 98, "Teams page should list every team, including teams without a club entry");
  const teamHref = await page.locator("#teams-grid .team-card a").first().getAttribute("href");
  if (teamHref) {
    await page.goto(`${baseUrl}/${teamHref}`, { waitUntil: "networkidle" });
    await expectVisible(page, "#team-detail-view", "Team detail route should render detail view");
    await expectVisible(page, "#team-header .team-detail-name", "Team detail should show team name");
  } else {
    fail("Teams page did not provide a detail link");
  }
  await expectFooter(page);

  // Match lookup uses team IDs: this team used to also show another team's games.
  await page.goto(`${baseUrl}/teams.html?slug=summer-championship&team=${encodeURIComponent(await teamIdByName(page, "California United FC 2014B"))}`, { waitUntil: "networkidle" });
  await expectCount(page, "#team-matches-container .match-card", 4, "Team detail should show only that team's matches");

  // Third-party names must be escaped, never executed.
  await page.route("**/archived/summer-championship-2026.json", async (route) => {
    const response = await route.fetch();
    const data = await response.json();
    data.teams[0].name = '<img src=x onerror="window.__xss=1">';
    await route.fulfill({ response, json: data });
  });
  await page.goto(`${baseUrl}/teams.html?slug=summer-championship`, { waitUntil: "networkidle" });
  if (await page.evaluate(() => window.__xss === 1)) fail("Team names must be HTML-escaped");
  await page.unroute("**/archived/summer-championship-2026.json");

  await page.goto(`${baseUrl}/clubs.html?slug=summer-championship`, { waitUntil: "networkidle" });
  await expectVisible(page, "#clubs-grid .club-card", "Archived clubs page should render club cards");
  await page.click("#ct-view-teams");
  await expectVisible(page, "#teams-grid .team-card", "Clubs page team toggle should render team cards");
  await expectFooter(page);

  await browser.close();

  if (failures.length) {
    console.error(`\n${failures.length} QA check(s) failed.`);
    process.exit(1);
  }

  console.log("Visual QA checks passed.");
}

// Load pages as if the series' current event had these settings, whatever Ops has published.
async function withEventSettings(page, slug, settings, check) {
  const published = await page.evaluate(() => fetchConfig());
  const id = await page.evaluate((s) => fetchConfig().then((c) => getEventBySlug(c, s).eventId), slug);
  const config = { ...published, events: { ...published.events, [id]: { ...published.events[id], ...settings } } };
  const serve = (route) => route.fulfill({ json: config, headers: { "access-control-allow-origin": "*" } });
  await page.route("**/event_config.json", serve);
  try {
    await check();
  } finally {
    await page.unroute("**/event_config.json", serve);
  }
}

// Tap through every gender, age and bracket button; returns the division titles shown.
async function eachDivision(page, visit) {
  const titles = [];
  const walk = async (level) => {
    if (level === 3) {
      titles.push(await page.locator(".field-title:visible").first().textContent());
      await visit();
      return;
    }
    const buttons = page.locator(`#ep-division-picker [data-level="${level}"]`);
    const count = await buttons.count();
    if (!count) fail(`Division button row ${level + 1} should show even with one choice`);
    for (let i = 0; i < count; i++) {
      await buttons.nth(i).click();
      await walk(level + 1);
    }
  };
  await walk(0);
  return titles;
}

async function teamIdByName(page, name) {
  return page.evaluate(async (teamName) => {
    const response = await fetch("archived/summer-championship-2026.json");
    const data = await response.json();
    const team = data.teams.find((t) => t.name === teamName);
    return team ? team.id : "";
  }, name);
}

run().catch((error) => {
  console.error(error);
  process.exit(1);
});
