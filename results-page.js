document.addEventListener("DOMContentLoaded", async function () {
  var slug = getParam("slug");
  var eventId = getParam("event");
  var container = document.getElementById("data-container");

  if (!slug && !eventId) {
    document.getElementById("results-title").textContent = "No event specified";
    container.innerHTML = pageUtils.renderStateMessage("Please select an event from one of the event pages.");
    return;
  }

  try {
    var config = await fetchConfig();
    var event;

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
// keeping the visitor's view, division, team filter, field and day.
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
        '<button type="button" class="btn btn-primary btn-sm" id="ep-view-standings">Standings</button>' +
        '<button type="button" class="btn btn-ghost btn-sm" id="ep-view-schedule">Schedule</button>' +
        (fields.length ? '<button type="button" class="btn btn-ghost btn-sm" id="ep-view-fields">Fields</button>' : "") +
      "</div>" +
    "</div>" +
    '<div class="field-filters" id="ep-division-filters">' +
      '<div id="ep-division-picker" class="division-picker"></div>' +
      '<div class="filter-bar" id="ep-team-filter-row"><input type="text" id="ep-team-filter" placeholder="Filter by team name..." aria-label="Filter by team name" /></div>' +
    "</div>" +
    '<div class="field-filters" id="ep-field-filters" style="display:none;">' +
      (days.length > 1 ? '<div class="gender-toggle" id="ep-day-toggle">' + toggleButton("data-day", "", "All days") +
        days.map(function (d) { return toggleButton("data-day", d.key, d.weekday.slice(0, 3) + ", " + d.date.replace(/, \d{4}$/, "")); }).join("") + "</div>" : "") +
      '<div id="ep-field-picker"></div>' +
    "</div>" +
    '<div id="ep-standings-container"></div>' +
    '<div id="ep-schedule-container" style="display:none;"></div>' +
    '<div id="ep-fields-container" style="display:none;"></div>';
  container.appendChild(section);

  var today = new Date();
  today = [today.getFullYear(), String(today.getMonth() + 1).padStart(2, "0"), String(today.getDate()).padStart(2, "0")].join("-");
  function knownDay(key) { return days.length > 1 && days.some(function (d) { return d.key === key; }) ? key : ""; }

  // On a game day the fields view opens on today's games.
  var state = { view: "standings", divisionKey: "", query: "", fieldKey: fields.length ? fields[0].key : "", day: knownDay(today) };
  if (initialState) {
    if (initialState.view === "schedule" || (initialState.view === "fields" && fields.length)) state.view = initialState.view;
    if (fields.some(function (f) { return f.key === initialState.fieldKey; })) state.fieldKey = initialState.fieldKey;
    if (initialState.day !== undefined) state.day = knownDay(initialState.day);
    state.divisionKey = initialState.divisionKey || "";
    state.query = initialState.query || "";
  }
  var divisionPicker = document.getElementById("ep-division-picker");
  var fieldPicker = document.getElementById("ep-field-picker");
  var teamFilter = document.getElementById("ep-team-filter");
  var standingsEl = document.getElementById("ep-standings-container");
  var scheduleEl = document.getElementById("ep-schedule-container");
  var fieldsEl = document.getElementById("ep-fields-container");
  var fieldFilters = document.getElementById("ep-field-filters");

  var genders = Array.from(new Set(divisions.map(function (d) { return d.gender; })));

  // A button showing the current choice; tapping it opens a menu of every other choice.
  function menu(id, label, body) {
    return '<details class="picker" id="' + id + '"><summary>' + esc(label) + '</summary><div class="picker-menu">' + body + "</div></details>";
  }

  function choice(attribute, value, label, active) {
    return '<button type="button" class="picker-choice' + (active ? " active" : "") + '" ' + attribute + '="' + esc(value) + '" aria-pressed="' + active + '">' + esc(label) + "</button>";
  }

  function renderDivisionPicker() {
    var current = currentDivision();
    if (!current) {
      divisionPicker.innerHTML = "";
      return;
    }
    var sameGender = divisions.filter(function (d) { return d.gender === current.gender; });
    var ages = Array.from(new Set(sameGender.map(function (d) { return d.age; })));
    divisionPicker.innerHTML =
      (genders.length > 1 ? '<div class="gender-toggle">' + genders.map(function (g) {
        return '<button type="button" class="gender-toggle-btn' + (g === current.gender ? " active" : "") + '" data-gender="' + esc(g) + '" aria-pressed="' + (g === current.gender) + '">' + esc(g || "Other") + "</button>";
      }).join("") + "</div>" : "") +
      menu("ep-division-menu", [current.age, current.bracket].filter(Boolean).join(" ") || current.label, ages.map(function (age) {
        return '<div class="picker-row"><span class="picker-label">' + esc(age || "Other") + '</span><div class="picker-choices">' +
          sameGender.filter(function (d) { return d.age === age; }).map(function (d) {
            return choice("data-division", d.key, d.bracket || "All teams", d === current);
          }).join("") + "</div></div>";
      }).join(""));
  }

  // Keep the visitor's age and bracket when the other gender has them too.
  function chooseGender(gender) {
    var current = currentDivision();
    var options = divisions.filter(function (d) { return d.gender === gender; });
    ["age", "bracket"].forEach(function (name) {
      var same = options.filter(function (d) { return d[name] === current[name]; });
      if (same.length) options = same;
    });
    state.divisionKey = options[0].key;
  }

  function currentDivision() {
    return divisions.find(function (d) { return d.key === state.divisionKey; });
  }

  function renderStandings() {
    var division = currentDivision();
    if (!division) {
      standingsEl.innerHTML = pageUtils.renderStateMessage("No standings available.");
      return;
    }
    var multiple = division.tables.length > 1;
    standingsEl.innerHTML = '<h2 class="field-title">' + esc(division.label) + "</h2>" + division.tables.map(function (table) {
      return (multiple ? '<h3 class="standings-group-title">' + esc(table.group || "Standings") + "</h3>" : "") +
        teamDirectory.renderStandingsTable(table.teams);
    }).join("");
  }

  function renderSchedule() {
    var division = currentDivision();
    var matches = division ? PlaymakerData.divisionMatches(division, data.teams, data.matches) : data.matches.slice();
    var query = teamFilter.value.trim().toLowerCase();
    if (query) {
      matches = matches.filter(function (m) {
        return m.homeTeam.toLowerCase().indexOf(query) !== -1 || m.awayTeam.toLowerCase().indexOf(query) !== -1;
      });
    }
    scheduleEl.innerHTML = (division ? '<h2 class="field-title">' + esc(division.label) + "</h2>" : "") + (matches.length
      ? teamDirectory.renderMatchDays(matches, { teams: data.teams, hideVenue: venues.length < 2 })
      : pageUtils.renderStateMessage("No matches match the current filters."));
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

  var views = { standings: [standingsEl, renderStandings], schedule: [scheduleEl, renderSchedule], fields: [fieldsEl, renderFields] };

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
    document.getElementById("ep-team-filter-row").style.display = state.view === "schedule" ? "" : "none";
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
    var byGender = btn.hasAttribute("data-gender");
    if (byGender) chooseGender(btn.getAttribute("data-gender"));
    else state.divisionKey = btn.getAttribute("data-division");
    render();
    // The buttons were redrawn; keep keyboard focus where it was.
    divisionPicker.querySelector(byGender ? ".gender-toggle .active" : "summary").focus({ preventScroll: true });
  });
  teamFilter.addEventListener("input", renderSchedule);

  teamFilter.value = state.query;

  if (!currentDivision() && divisions.length) state.divisionKey = divisions[0].key;
  if (!divisions.length && state.view === "standings") state.view = "schedule";
  render();

  return {
    state: function () {
      return { view: state.view, divisionKey: state.divisionKey, query: teamFilter.value, fieldKey: state.fieldKey, day: state.day };
    },
  };
}
