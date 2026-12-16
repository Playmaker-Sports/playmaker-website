# Playmaker website: rules for Claude

Read this before editing. Full detail: `CONTRIBUTING.md`. How Kian phrases requests: `EDITING_GUIDE.md`.

## The main rule
**Never write tournament facts into this repo.** Event names, years, dates, venues, field maps, schedule
links, registration links, event IDs and "coming soon" states come from
`../playmaker-static/event_config.json` at run time. Playmaker Ops changes that file when an event is made
current, archived or released. Anything typed into a page stays there after the next event becomes current.

If a request needs a fact like that, do one of these and say which:
1. It is wrong or missing: tell the person to change it in Playmaker Ops (or ask Cam). Don't edit this repo.
2. The page doesn't show it yet: make the page read it from the event config, so it works for every event.

## Where each edit goes
| Request | File |
|---|---|
| News article | `src/data/news.json` (newest first) + image in `assets/news/` |
| Homepage wording (not event facts) | `src/data/home.json` |
| Homepage section under the big photo | `renderHomeUpcoming` in `home-page.js` (follows the current event) |
| Homepage photo beside the current tournament | `HOME_LATEST_PHOTO` in `site.js` (from the newest tournament; stays until replaced) |
| Homepage layout | `src/pages/index.content.html` |
| Event page wording | `src/data/event-marketing.json` |
| Event page layout or behavior | `src/partials/`, `event-page.js` |
| Contact details | `src/data/contact.json` |
| Partner logos | `src/data/partners.json` |
| Menu, footer, social and app links | `src/site.json` |
| Colors, spacing, fonts | `styles.css` |
| Event name, date, venue, map, schedule, registration, current event | **Not here: Playmaker Ops** |

A news article may name its event, because it is a dated story.

## Every time
1. Run `git pull` in this repo and in `../playmaker-static` first. The build copies event data from there.
2. Never edit `dist/` by hand. Edit the source, then run `node scripts/build-pages.js`.
3. Run `node scripts/test-current-event.js` and `node scripts/qa-dist.js`. Both must pass. Then look at the page at desktop and phone width.
4. Show the person the result and ask before pushing. Pushing `main` puts it on the live site.
5. Commit source and `dist/` together. Never force-push.
