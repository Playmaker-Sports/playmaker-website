(function () {
  var esc = pageUtils.esc;
  var safeUrl = pageUtils.safeUrl;

  function buildTeamMeta(team, includeClub) {
    var parts = [];
    if (includeClub && team.club) parts.push(team.club);
    if (team.gender) parts.push(team.gender);
    if (team.age) parts.push(team.age);
    if (team.bracket) parts.push(team.bracket);
    return parts;
  }

  function logoImg(url, lazy) {
    var src = safeUrl(url);
    return src ? '<img src="' + src + '" alt=""' + (lazy ? ' loading="lazy"' : "") + " />" : "";
  }

  // Round club badge. Shows the club's first letter when there is no logo or it fails to load.
  function clubBadge(url, name) {
    // GotSport keeps a small copy of every logo next to the full-size one.
    var src = safeUrl(String(url || "").replace(/(\/\/system\.gotsport\.com\/.*)\/full\//, "$1/icon/"));
    var letter = esc((String(name || "").match(/[a-z0-9]/i) || ["?"])[0].toUpperCase());
    return '<span class="club-badge" data-letter="' + letter + '" aria-hidden="true">' +
      (src ? '<img src="' + src + '" alt="" loading="lazy" decoding="async" />' : letter) + "</span>";
  }

  document.addEventListener("error", function (e) {
    var badge = e.target.parentNode;
    if (badge && badge.classList && badge.classList.contains("club-badge")) badge.textContent = badge.getAttribute("data-letter");
  }, true);

  function renderTeamCards(teams, options) {
    return teams.map(function (team) {
      var secondaryLine = options.secondaryLine ? options.secondaryLine(team) : (team.club || "");
      var metaLine = buildTeamMeta(team, !options.hideClubInMeta).join(" • ");

      return '<div class="team-card">' +
        '<a href="' + esc(options.hrefBuilder(team)) + '">' +
          '<div class="team-logo">' + logoImg(team.logoUrl, true) + "</div>" +
          '<div class="team-info">' +
            '<div class="team-name">' + esc(team.name) + "</div>" +
            '<div class="team-club">' + esc(secondaryLine) + "</div>" +
            '<div class="team-age">' + esc(metaLine) + "</div>" +
            '<div class="team-stats">' + team.mp + "MP • " + team.w + "W-" + team.l + "L-" + team.d + "D • " + team.pts + " pts</div>" +
          "</div>" +
        "</a>" +
      "</div>";
    }).join("");
  }

  function renderTeamHeader(targetId, team) {
    var el = document.getElementById(targetId);
    if (!el) return;

    el.innerHTML =
      '<div class="team-detail-logo">' + logoImg(team.logoUrl, false) + "</div>" +
      "<div>" +
        '<div class="team-detail-name">' + esc(team.name) + "</div>" +
        '<div class="team-detail-meta">' + esc(buildTeamMeta(team, true).join(" • ")) + "</div>" +
      "</div>";
  }

  function renderTeamRecord(targetId, team) {
    var el = document.getElementById(targetId);
    if (!el) return;

    function stat(value, label) {
      return '<div class="record-stat"><div class="record-stat-value">' + esc(value) + '</div><div class="record-stat-label">' + label + "</div></div>";
    }
    el.innerHTML = '<div class="record-box">' +
      stat(team.w, "Wins") + stat(team.l, "Losses") + stat(team.d, "Draws") + stat(team.pts, "Points") +
      stat(team.gf + "-" + team.ga, "GF-GA") +
      "</div>";
  }

  // One standings table (teams already in official rank order).
  function renderStandingsTable(teams, highlightTeamId) {
    var rows = teams.map(function (row, index) {
      var style = row.id === highlightTeamId ? ' style="background:var(--accent-soft);"' : "";
      return "<tr" + style + ">" +
        "<td>" + (row.rank || index + 1) + "</td>" +
        '<td><span class="standings-team">' + clubBadge(row.logoUrl, row.club || row.name) + "<span>" + esc(row.name) + "</span></span></td>" +
        "<td>" + row.mp + "</td><td>" + row.w + "</td><td>" + row.d + "</td><td>" + row.l + "</td>" +
        '<td class="standings-goals">' + row.gf + '</td><td class="standings-goals">' + row.ga + "</td><td>" + (row.gd > 0 ? "+" : "") + row.gd + '</td><td class="standings-points">' + row.pts + "</td>" +
      "</tr>";
    }).join("");
    return '<table class="standings-table"><thead><tr>' +
      "<th>#</th><th>Team</th><th>GP</th><th>W</th><th>D</th><th>L</th><th class='standings-goals'>GF</th><th class='standings-goals'>GA</th><th>GD</th><th>Pts</th>" +
      "</tr></thead><tbody>" + rows + "</tbody></table>";
  }

  function renderTeamStandings(targetId, team, allTeams) {
    var el = document.getElementById(targetId);
    if (!el) return;

    var table = PlaymakerData.standingsTables(allTeams).find(function (t) { return t.key === team.standingsKey; });
    if (!table || !team.bracket) {
      el.innerHTML = pageUtils.renderStateMessage("No bracket standings available.");
      return;
    }
    el.innerHTML = renderStandingsTable(table.teams, team.id);
  }

  // The division's title game, not a semifinal or a placement game.
  function isFinal(match) {
    return match.type === "Playoffs" && /^(championship )?finals?$/i.test(String(match.stage || "").trim());
  }

  function matchSide(match, side, won, lost) {
    var name = match[side + "Team"] || "TBD";
    return '<div class="match-team match-team-' + side + (won ? " match-won" : lost ? " match-lost" : "") + '">' +
      clubBadge(match[side + "LogoUrl"], match[side + "Club"] || name) +
      '<div class="match-team-name">' + esc(name) + "</div>" +
    "</div>";
  }

  // Match cards for any list of matches (team pages, the schedule and the fields view).
  // options.teams fills in missing logos; options.hideDate when the cards sit under a day
  // heading; options.hideField and options.showDivision for one field's games.
  function renderMatchCards(matches, options) {
    options = options || {};
    var logos = {};
    (options.teams || []).forEach(function (t) { if (t.id) logos[t.id] = t.logoUrl; });

    return matches.map(function (raw) {
      var match = Object.assign({}, raw, {
        homeLogoUrl: raw.homeLogoUrl || logos[raw.homeTeamId],
        awayLogoUrl: raw.awayLogoUrl || logos[raw.awayTeamId]
      });
      var played = !PlaymakerData.isUpcoming(match);
      var place = PlaymakerData.matchPlace(match);
      var pks = played && match.hasPKs && match.homePK !== null && match.awayPK !== null;
      var margin = played ? (match.homeScore - match.awayScore) || (pks ? match.homePK - match.awayPK : 0) : 0;
      var division = [match.gender, match.age, match.bracket].filter(Boolean).join(" ");
      var when = options.hideDate ? match.startTime || "Time TBD" : formatMatchWhen(match);
      var where = options.hideField ? "" : [options.hideVenue ? "" : place.venue, place.field].filter(Boolean).join(" • ");
      var final = isFinal(match);
      var champion = final && margin ? (margin > 0 ? match.homeTeam : match.awayTeam) : "";
      var tags = [
        options.showDivision && !final ? division : "",
        match.type === "Playoffs" && !final ? match.stage || "Playoffs" : "",
        // "Scheduled" is GotSport's default and adds nothing; Forfeit, Postponed etc. do.
        match.status && match.status !== "Scheduled" ? match.status : ""
      ].filter(Boolean);

      return '<div class="match-card' + (final ? " match-final" : "") + '">' +
        (final ? '<div class="match-final-title">' + esc([division, "Final"].filter(Boolean).join(" ")) + "</div>" : "") +
        '<div class="match-head">' +
          '<span class="match-when">' + esc(when) + "</span>" +
          tags.map(function (tag) { return '<span class="match-tag">' + esc(tag) + "</span>"; }).join("") +
          '<span class="match-where">' + esc(where || (match.matchNum ? "Game " + match.matchNum : "")) + "</span>" +
        "</div>" +
        matchSide(match, "home", margin > 0, margin < 0) +
        '<div class="match-center">' +
          '<div class="match-score' + (played ? " score-final" : "") + '">' + (played ? match.homeScore + "<i>–</i>" + match.awayScore : "vs") + "</div>" +
          (pks ? '<div class="match-time">PKs ' + match.homePK + "–" + match.awayPK + "</div>" : "") +
        "</div>" +
        matchSide(match, "away", margin < 0, margin > 0) +
        (champion ? '<div class="match-champion"><span>Champion</span> ' + esc(champion) + "</div>" : "") +
      "</div>";
    }).join("");
  }

  // Match cards under a heading for each day.
  function renderMatchDays(matches, options) {
    return PlaymakerData.matchDays(matches).map(function (day) {
      return '<section class="match-day"><h3 class="match-day-title">' + esc([day.weekday, day.date].filter(Boolean).join(", ")) +
        "<span>" + day.matches.length + (day.matches.length === 1 ? " game" : " games") + "</span></h3>" +
        '<div class="matches-list">' + renderMatchCards(day.matches, Object.assign({ hideDate: true }, options)) + "</div></section>";
    }).join("");
  }

  function renderTeamMatches(targetId, team, allMatches) {
    var el = document.getElementById(targetId);
    if (!el) return;

    var matches = PlaymakerData.teamMatches(team, allMatches);
    el.innerHTML = matches.length ? renderMatchCards(matches, { teams: [team] }) : pageUtils.renderStateMessage("No matches found for this team.");
  }

  window.teamDirectory = {
    renderMatchCards: renderMatchCards,
    renderMatchDays: renderMatchDays,
    renderStandingsTable: renderStandingsTable,
    renderTeamCards: renderTeamCards,
    renderTeamHeader: renderTeamHeader,
    renderTeamMatches: renderTeamMatches,
    renderTeamRecord: renderTeamRecord,
    renderTeamStandings: renderTeamStandings
  };
})();
