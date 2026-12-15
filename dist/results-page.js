document.addEventListener("DOMContentLoaded", async function () {
  var slug = getParam("slug");
  var eventId = getParam("event");
  var container = document.getElementById("data-container");

  try {
    var config = await fetchConfig();
    var event;

    // No event in the link (the app's Schedule by Field button): open the current one.
    if (!slug && !eventId) {
      var current = getUpcomingEvent(config);
      if (!current) {
        document.getElementById("results-title-plain").textContent = "Schedule & Standings";
        container.innerHTML = pageUtils.renderStateMessage("Please select an event from one of the event pages.");
        return;
      }
      slug = eventSlug(current);
    }

    if (slug) {
      event = getEventBySlug(config, slug);
      if (!event) throw new Error("Could not find event for slug: " + slug);

      pageUtils.setBackLink("back-link", slug + ".html");
      document.getElementById("page-kicker").textContent = "Schedule & Standings";
      document.title = event.eventName + " — Schedule & Standings | Playmaker Sports";
    } else {
      event = config.events[eventId];
      if (!event) throw new Error("Could not find event with ID: " + eventId);
      event = PlaymakerData.withId(event, eventId);
      document.getElementById("page-kicker").textContent = "Previous Results";
      document.title = event.eventName + " — Results | Playmaker Sports";
    }

    renderResultsHeader(event);
    await loadResultsData(event);
  } catch (error) {
    container.innerHTML = pageUtils.renderStateMessage("Failed to load data: " + error.message, "error");
  }
});

function renderResultsHeader(event) {
  if (event.logoPath) {
    document.getElementById("results-logo").src = staticUrl(event.logoPath);
    document.getElementById("results-header-row").style.display = "";
    document.getElementById("results-title-plain").style.display = "none";
    document.getElementById("results-title").textContent = event.eventName || "Results";
  } else {
    document.getElementById("results-title-plain").textContent = event.eventName || "Results";
  }

  var parts = [];
  if (event.dateText) parts.push(event.dateText);
  if (event.locationText) parts.push(event.locationText);
  document.getElementById("results-subtitle").textContent = parts.join(" • ");
}

async function loadResultsData(event) {
  var container = document.getElementById("data-container");

  if (event.scheduleDisabled && !event.archived) {
    container.innerHTML =
      '<div class="data-empty">' +
        "<p>Schedule and standings will be available closer to the event.</p>" +
        '<p style="margin-top:8px;color:var(--accent);">Check back soon!</p>' +
      "</div>";
    return;
  }

  container.innerHTML = '<div class="data-loading">Loading event data...</div>';

  try {
    var data = await fetchEventData(event);
    container.innerHTML = "";
    // results.html?slug=...&view=fields opens the fields view (a link to send referees).
    var view = renderScheduleStandingsSection(container, data, !event.archived, { view: getParam("view") });
    if (!event.archived) keepLiveResultsFresh(event, container, data.dataAsOf, view);
  } catch (error) {
    container.innerHTML = pageUtils.renderStateMessage("Could not load event data: " + error.message, "error");
  }
}

// Live events: re-read the API every 2 minutes while the page is visible (and
// on returning to the tab), and redraw only when a new scrape has arrived,
// keeping the visitor's view, division, field and day.
var LIVE_REFRESH_MS = 2 * 60 * 1000;

function keepLiveResultsFresh(event, container, dataAsOf, view) {
  var busy = false;
  var lastCheck = Date.now();

  async function check() {
    if (busy || document.hidden) return;
    busy = true;
    lastCheck = Date.now();
    try {
      var data = await fetchEventData(event, { fresh: true });
      if (data.dataAsOf && data.dataAsOf !== dataAsOf) {
        var state = view ? view.state() : null;
        var scrollY = window.scrollY;
        dataAsOf = data.dataAsOf;
        container.innerHTML = "";
        view = renderScheduleStandingsSection(container, data, true, state);
        window.scrollTo(0, scrollY);
      }
    } catch (e) {
      // Keep showing the last data; the next check tries again.
    } finally {
      busy = false;
    }
  }

  setInterval(check, LIVE_REFRESH_MS);
  document.addEventListener("visibilitychange", function () {
    if (!document.hidden && Date.now() - lastCheck > 30 * 1000) check();
  });
}

// An open menu closes on a tap anywhere else, or Escape.
function closePickers(except) {
  document.querySelectorAll(".picker[open]").forEach(function (picker) { if (picker !== except) picker.open = false; });
}
document.addEventListener("click", function (e) { closePickers(e.target.closest(".picker")); });
document.addEventListener("keydown", function (e) {
  var open = e.key === "Escape" && document.querySelector(".picker[open]");
  if (!open) return;
  open.open = false;
  open.querySelector("summary").focus();
});

function renderScheduleStandingsSection(container, data, isLive, initialState) {
  var esc = pageUtils.esc;
  var divisions = PlaymakerData.divisions(data.teams);

  if (!divisions.length && !data.matches.length) {
    container.innerHTML = pageUtils.renderStateMessage("Results are not available for this event yet.");
    return;
  }

  var updated = isLive && data.dataAsOf ? PlaymakerData.formatUpdated(data.dataAsOf) : "";

  var fields = PlaymakerData.fieldSchedules(data.matches);
  var days = PlaymakerData.matchDays(data.matches).filter(function (day) { return day.key; });
  var venues = Array.from(new Set(fields.map(function (f) { return f.venue; })));

  function toggleButton(attribute, value, label) {
    return '<button type="button" class="gender-toggle-btn" ' + attribute + '="' + esc(value) + '">' + esc(label) + "</button>";
  }

  var section = document.createElement("div");
  section.className = "data-section";
  section.innerHTML =
    '<div class="data-section-header">' +
      '<div><span class="data-section-title">Schedule &amp; Standings</span>' +
        (updated ? '<p class="page-lead" id="ep-updated">Updated ' + esc(updated) + "</p>" : "") + "</div>" +
      '<div class="view-toggle">' +
        (fields.length ? '<button type="button" class="btn btn-primary btn-sm" id="ep-view-divisions">Divisions</button>' : "") +
        (fields.length ? '<button type="button" class="btn btn-ghost btn-sm" id="ep-view-fields">Fields</button>' : "") +
      "</div>" +
    "</div>" +
    '<div class="field-filters" id="ep-division-filters">' +
      '<div id="ep-division-picker" class="division-picker"></div>' +
    "</div>" +
    '<div class="field-filters" id="ep-field-filters" style="display:none;">' +
      (days.length > 1 ? '<div class="gender-toggle" id="ep-day-toggle">' + toggleButton("data-day", "", "All days") +
        days.map(function (d) { return toggleButton("data-day", d.key, d.weekday.slice(0, 3) + ", " + d.date.replace(/, \d{4}$/, "")); }).join("") + "</div>" : "") +
      '<div id="ep-field-picker"></div>' +
    "</div>" +
    '<div id="ep-division-view"><div id="ep-standings-container"></div><div id="ep-schedule-container"></div></div>' +
    '<div id="ep-fields-container" style="display:none;"></div>';
  container.appendChild(section);

  var today = new Date();
  today = [today.getFullYear(), String(today.getMonth() + 1).padStart(2, "0"), String(today.getDate()).padStart(2, "0")].join("-");
  function knownDay(key) { return days.length > 1 && days.some(function (d) { return d.key === key; }) ? key : ""; }

  // On a game day the fields view opens on today's games.
  var state = { view: "divisions", divisionKey: "", fieldKey: fields.length ? fields[0].key : "", day: knownDay(today) };
  if (initialState) {
    if (initialState.view === "fields" && fields.length) state.view = "fields";
    if (fields.some(function (f) { return f.key === initialState.fieldKey; })) state.fieldKey = initialState.fieldKey;
    if (initialState.day !== undefined) state.day = knownDay(initialState.day);
    state.divisionKey = initialState.divisionKey || "";
  }
  var divisionPicker = document.getElementById("ep-division-picker");
  var fieldPicker = document.getElementById("ep-field-picker");
  var divisionEl = document.getElementById("ep-division-view");
  var standingsEl = document.getElementById("ep-standings-container");
  var scheduleEl = document.getElementById("ep-schedule-container");
  var fieldsEl = document.getElementById("ep-fields-container");
  var fieldFilters = document.getElementById("ep-field-filters");

  // A button showing the current choice; tapping it opens a menu of every other choice.
  function menu(id, label, body) {
    return '<details class="picker" id="' + id + '"><summary>' + esc(label) + '</summary><div class="picker-menu">' + body + "</div></details>";
  }

  function choice(attribute, value, label, active) {
    return '<button type="button" class="picker-choice' + (active ? " active" : "") + '" ' + attribute + '="' + esc(value) + '" aria-pressed="' + active + '">' + esc(label) + "</button>";
  }

  // Pick a division with three rows of buttons: gender, age, bracket. Every row
  // always shows, even with one choice, so visitors can see which bracket it is.
  var LEVELS = ["gender", "age", "bracket"];

  function renderDivisionPicker() {
    var current = currentDivision();
    divisionPicker.innerHTML = !current ? "" : LEVELS.map(function (name, level) {
      var matching = divisions.filter(function (d) {
        return LEVELS.slice(0, level).every(function (above) { return d[above] === current[above]; });
      });
      var options = Array.from(new Set(matching.map(function (d) { return d[name]; })));
      if (options.length === 1 && !options[0]) return "";
      return '<div class="gender-toggle division-level" role="group" aria-label="' + name + '">' +
        options.map(function (value) {
          return '<button type="button" class="gender-toggle-btn' + (value === current[name] ? " active" : "") + '" data-level="' + level +
            '" data-value="' + esc(value) + '" aria-pressed="' + (value === current[name]) + '">' + esc(value || "Other") + "</button>";
        }).join("") + "</div>";
    }).join("");
  }

  // Keep the visitor's age and bracket when the new gender or age has them too.
  function chooseDivision(level, value) {
    var current = currentDivision();
    var options = divisions.filter(function (d) {
      return d[LEVELS[level]] === value && LEVELS.slice(0, level).every(function (name) { return d[name] === current[name]; });
    });
    LEVELS.slice(level + 1).forEach(function (name) {
      var same = options.filter(function (d) { return d[name] === current[name]; });
      if (same.length) options = same;
    });
    state.divisionKey = options[0].key;
  }

  function currentDivision() {
    return divisions.find(function (d) { return d.key === state.divisionKey; });
  }

  // One division on one page: its played final, its standings, then its games.
  function renderDivision() {
    var division = currentDivision();
    var matches = division ? PlaymakerData.divisionMatches(division, data.teams, data.matches) : data.matches.slice();
    var options = { teams: data.teams, hideVenue: venues.length < 2 };
    var finals = division ? matches.filter(function (m) { return teamDirectory.isFinal(m) && !PlaymakerData.isUpcoming(m); }) : [];
    var games = matches.filter(function (m) { return finals.indexOf(m) === -1; });

    standingsEl.innerHTML = !division ? "" : '<h2 class="field-title">' + esc(division.label) + "</h2>" +
      (finals.length ? '<div class="matches-list division-final">' + teamDirectory.renderMatchCards(finals, options) + "</div>" : "") +
      division.tables.map(function (table) {
        return '<h3 class="division-heading">' + esc(table.group && division.tables.length > 1 ? table.group + " standings" : "Standings") + "</h3>" +
          teamDirectory.renderStandingsTable(table.teams);
      }).join("");
    scheduleEl.innerHTML = games.length ? '<h3 class="division-heading">Games</h3>' + teamDirectory.renderMatchDays(games, options) : "";
  }

  function renderFields() {
    var field = fields.find(function (f) { return f.key === state.fieldKey; });
    fieldPicker.innerHTML = menu("ep-field-menu", (venues.length > 1 && field.field ? field.venue + " " : "") + field.label, venues.map(function (venue) {
      return (venues.length > 1 ? '<div class="field-venue">' + esc(venue) + "</div>" : "") + '<div class="picker-fields">' +
        fields.filter(function (f) { return f.venue === venue; }).map(function (f) {
          return choice("data-field", f.key, f.label, f === field);
        }).join("") + "</div>";
    }).join(""));
    fieldFilters.querySelectorAll("[data-day]").forEach(function (b) { b.classList.toggle("active", b.getAttribute("data-day") === state.day); });
    var matches = field.matches.filter(function (m) { return !state.day || m.kickoff.slice(0, 10) === state.day; });
    fieldsEl.innerHTML = '<h2 class="field-title">' + esc(field.label) + "</h2>" + (matches.length
      ? teamDirectory.renderMatchDays(matches, { teams: data.teams, hideField: true, showDivision: true })
      : pageUtils.renderStateMessage("No games on this field that day."));
  }

  var views = { divisions: [divisionEl, renderDivision], fields: [fieldsEl, renderFields] };

  function render() {
    Object.keys(views).forEach(function (name) {
      var active = name === state.view;
      var button = document.getElementById("ep-view-" + name);
      views[name][0].style.display = active ? "" : "none";
      if (button) {
        button.className = "btn btn-" + (active ? "primary" : "ghost") + " btn-sm";
        button.setAttribute("aria-pressed", String(active));
      }
    });
    document.getElementById("ep-division-filters").style.display = state.view === "fields" ? "none" : "";
    fieldFilters.style.display = state.view === "fields" ? "" : "none";
    renderDivisionPicker();
    views[state.view][1]();
  }

  Object.keys(views).forEach(function (name) {
    var button = document.getElementById("ep-view-" + name);
    if (button) button.addEventListener("click", function () { state.view = name; render(); });
  });
  fieldFilters.addEventListener("click", function (e) {
    var btn = e.target.closest("button");
    if (!btn) return;
    if (btn.hasAttribute("data-field")) state.fieldKey = btn.getAttribute("data-field");
    else state.day = btn.getAttribute("data-day");
    renderFields();
    if (btn.hasAttribute("data-field")) fieldPicker.querySelector("summary").focus({ preventScroll: true });
  });
  divisionPicker.addEventListener("click", function (e) {
    var btn = e.target.closest("button");
    if (!btn) return;
    var level = btn.getAttribute("data-level");
    chooseDivision(Number(level), btn.getAttribute("data-value"));
    render();
    // The buttons were redrawn; keep keyboard focus on the chosen one.
    divisionPicker.querySelector('[data-level="' + level + '"].active').focus({ preventScroll: true });
  });
  if (!currentDivision() && divisions.length) state.divisionKey = divisions[0].key;
  render();

  return {
    state: function () {
      return { view: state.view, divisionKey: state.divisionKey, fieldKey: state.fieldKey, day: state.day };
    },
  };
}
