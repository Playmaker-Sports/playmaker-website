document.addEventListener("DOMContentLoaded", async function () {
  renderLatestNews();
  try {
    var config = await fetchConfig();
    renderHomeHero(config);
    renderHomeUpcoming(config);
    renderHomeEventsGrid(config);
    enableHomeMotion();
  } catch (error) {
    console.error("Failed to load config:", error);
  }
});

function renderLatestNews() {
  var card = document.getElementById("latest-news-card");
  if (!card) return;

  fetch("data/news.json")
    .then(function (response) { return response.json(); })
    .then(function (posts) {
      var post = posts && posts[0];
      if (!post) return;

      card.href = "post-" + post.slug + ".html";
      var image = document.getElementById("latest-news-image");
      image.src = post.image;
      image.alt = post.imageAlt || post.title;
      image.style.objectPosition = post.imagePosition || "";
      document.getElementById("latest-news-date").textContent = post.date;
      document.getElementById("latest-news-heading").textContent = post.title;
      document.getElementById("latest-news-snippet").textContent = post.snippet;
    })
    .catch(function (error) {
      console.error("Failed to load latest news:", error);
    });
}

function renderHomeHero(config) {
  var firstId = config.eventOrder[0];
  var event = config.events[firstId];
  if (!event) return;

  setupHomeHeroSlideshow(event);
}

/* The section under the hero always follows the current event in event_config.json:
   dates and registration, then its field map and schedule once released, then its results. */
function renderHomeUpcoming(config) {
  var section = document.getElementById("upcoming-event");
  var event = getUpcomingEvent(config);
  if (!section) return;
  if (!event) {
    section.hidden = true;
    return;
  }

  var esc = pageUtils.esc;
  var slug = eventSlug(event);
  var name = event.eventName.replace(/ \d{4}$/, "");
  var ended = eventHasEnded(event);
  var mapReady = !ended && Boolean(event.fieldMapPath) && !event.fieldMapDisabled;
  var scheduleReady = Boolean(event.gotsportUrl) && !event.scheduleDisabled;
  var photo = (ended && HOME_RESULTS_PHOTOS[slug]) || HOME_EVENT_CARD_PHOTOS[slug] || (EVENT_PHOTOS[slug] || [])[0] || "";
  var media = document.getElementById("upcoming-media");
  var kicker = document.getElementById("upcoming-kicker");
  var meta = document.getElementById("upcoming-meta");
  var title = name;
  var summary = (event.ageRange ? event.ageRange + ". " : "") + "A competitive tournament weekend designed for players, clubs, and families.";
  var actions = [];

  if (mapReady) {
    var mapUrl = esc(staticUrl(event.fieldMapPath));
    section.classList.add("home-fieldmap");
    media.innerHTML =
      '<a class="home-fieldmap-link" href="' + mapUrl + '" target="_blank" rel="noopener" aria-label="Open the full-size ' + esc(event.eventName) + ' field map">' +
        '<img class="home-fieldmap-img" src="' + mapUrl + '" alt="' + esc(event.eventName) + ' field map" decoding="async" />' +
      '</a>';
    title = scheduleReady ? "Field Map & Schedule" : "Field Map";
    summary = "Find your field, check-in, restrooms, and parking before game day. Select the map to view it full size.";
  } else {
    media.classList.add("home-results-photo");
    section.classList.add("home-results");
    media.innerHTML = photo ? '<img class="home-results-img" src="' + esc(photo) + '" alt="' + esc(event.eventName) + '" decoding="async" />' : "";
  }
  if (ended) {
    title = event.eventName + " Results";
    summary = "Final results, standings, and champions from " + event.eventName + ".";
  } else {
    kicker.textContent = mapReady ? event.eventName : "Next tournament";
    kicker.hidden = false;
    meta.innerHTML = '<span>' + esc(event.dateText || "Dates coming soon") + '</span><span>' + esc(getFullAddress(event)) + '</span>';
    meta.hidden = false;
  }

  if (scheduleReady) {
    actions.push('<a class="btn btn-primary" href="' + esc(event.gotsportUrl) + '" target="_blank" rel="noopener">Click here to view ' + (ended ? "results" : "schedule") + '</a>');
  } else if (event.registrationUrl && !ended) {
    actions.push('<a class="btn btn-primary" href="' + esc(event.registrationUrl) + '" target="_blank" rel="noopener">Register Now</a>');
  }
  if (slug && !ended) actions.push('<a class="text-link" href="' + esc(eventPageUrl(slug)) + '">Tournament details <span aria-hidden="true">&rarr;</span></a>');

  document.getElementById("upcoming-title").textContent = title;
  document.getElementById("upcoming-summary").textContent = summary;
  document.getElementById("upcoming-actions").innerHTML = actions.join("");
}

function renderHomeEventsGrid(config) {
  var grid = document.getElementById("events-grid");
  grid.innerHTML = "";

  config.eventOrder.forEach(function (id, index) {
    var event = config.events[id];
    if (!event || !event.eventName) return;

    var slug = eventSlug(event);
    if (!slug) return;
    var esc = pageUtils.esc;
    var photos = EVENT_PHOTOS[slug] || [];
    var bgPhoto = HOME_EVENT_CARD_PHOTOS[slug] || photos[0] || "";
    var article = document.createElement("a");
    article.className = "event-card event-story event-story-" + slug + " reveal-on-scroll";
    article.href = eventPageUrl(slug);
    article.innerHTML =
      '<div class="event-card-img">' +
        (bgPhoto ? '<img class="event-card-bg" src="' + esc(bgPhoto) + '" alt="' + esc(event.eventName) + '" />' : "") +
      '</div>' +
      '<div class="event-card-body">' +
        '<div class="event-name">' + esc(event.eventName.replace(/ \d{4}$/, "")) + '</div>' +
        '<div class="event-card-text">' +
          '<div class="event-date">' + esc(event.dateText || "") + '</div>' +
          '<div class="event-row">' + esc(getFullAddress(event)).replace(/\s\u2013\s/, "<br>") + '</div>' +
          (event.ageRange ? '<div class="event-meta">' + esc(event.ageRange) + '</div>' : "") +
        '</div>' +
        '<span class="event-story-arrow" aria-hidden="true">View event &rarr;</span>' +
      '</div>';
    grid.appendChild(article);
  });
}

function enableHomeMotion() {
  window.requestAnimationFrame(function () {
    document.body.classList.add("home-ready");
  });

  var heroImages = document.querySelectorAll(".home-hero-media");
  window.addEventListener("scroll", function () {
    var shift = Math.min(window.scrollY * 0.08, 36);
    heroImages.forEach(function (heroImage) {
      heroImage.style.transform = "scale(1.035) translateY(" + shift + "px)";
    });
  }, { passive: true });

  if (!("IntersectionObserver" in window)) return;
  var observer = new IntersectionObserver(function (entries) {
    entries.forEach(function (entry) {
      if (entry.isIntersecting) {
        entry.target.classList.add("is-visible");
        observer.unobserve(entry.target);
      }
    });
  }, { threshold: 0.15 });
  document.querySelectorAll(".reveal-on-scroll").forEach(function (element) {
    observer.observe(element);
  });
}

function setupHomeHeroSlideshow(event) {
  var layers = Array.prototype.slice.call(document.querySelectorAll(".home-hero-media"));
  var pagination = document.getElementById("home-hero-pagination");
  var photos = HOME_HERO_PHOTOS.slice();
  if (!layers.length || !photos.length) return;

  var currentIndex = 0;
  var activeLayer = 0;
  var timer = null;

  // Group photos listed in HOME_HERO_FIT are shown whole (zoomed out) on wide screens,
  // with a blurred copy of the photo filling the sides.
  var backdrops = layers.map(function (layer) {
    var backdrop = document.createElement("img");
    backdrop.className = "home-hero-backdrop";
    backdrop.alt = "";
    backdrop.setAttribute("aria-hidden", "true");
    layer.parentNode.insertBefore(backdrop, layer.nextSibling);
    return backdrop;
  });

  function setLayer(layerIndex, photoIndex) {
    var layer = layers[layerIndex];
    layer.src = photos[photoIndex];
    layer.alt = event.eventName + " tournament photo " + (photoIndex + 1);
    layer.style.objectPosition = HOME_HERO_POSITIONS[photoIndex] || "center";
    var fit = HOME_HERO_FIT.indexOf(photos[photoIndex]) !== -1;
    layer.classList.toggle("is-fit", fit);
    if (fit) backdrops[layerIndex].src = photos[photoIndex];
    else backdrops[layerIndex].removeAttribute("src");
  }

  setLayer(0, 0);
  if (photos[1]) setLayer(1, 1);

  function updateDots() {
    if (!pagination) return;
    pagination.querySelectorAll("button").forEach(function (button, index) {
      button.classList.toggle("is-active", index === currentIndex);
      button.setAttribute("aria-current", index === currentIndex ? "true" : "false");
    });
  }

  function showPhoto(index) {
    if (index === currentIndex) return;
    var nextLayer = activeLayer === 0 ? 1 : 0;
    setLayer(nextLayer, index);
    layers[nextLayer].classList.add("is-active");
    layers[activeLayer].classList.remove("is-active");
    activeLayer = nextLayer;
    currentIndex = index;
    updateDots();
  }

  if (pagination) {
    photos.forEach(function (_, index) {
      var button = document.createElement("button");
      button.type = "button";
      button.setAttribute("aria-label", "Show homepage photo " + (index + 1));
      button.addEventListener("click", function () {
        showPhoto(index);
        restartTimer();
      });
      pagination.appendChild(button);
    });
    updateDots();
  }

  function restartTimer() {
    if (timer) window.clearInterval(timer);
    if (photos.length < 2 || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    timer = window.setInterval(function () {
      showPhoto((currentIndex + 1) % photos.length);
    }, 6000);
  }

  restartTimer();
}
