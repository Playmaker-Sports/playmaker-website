# Editing the website with Claude

Open Claude in the `playmaker-website` folder. It reads the rules in `CLAUDE.md` by itself.

## First, is it a website edit?
- **Anything about a tournament** (name, date, location, field map, schedule, registration, which event is
  next): change it in **Playmaker Ops**, not here. The website and app both update from it.
- **Words, photos, news, partners, layout, colors**: ask Claude here.

## How to ask
Say the **page**, the **section**, and **what it should say or look like**. Add whether it is for
**every event** or just **one news story**.

> On the **[page]**, in the **[section: the nearest heading]**, change **[what it is now]** to **[what you want]**.
> Show me before you publish.

Examples:
- "On the homepage, in Stay in the Loop, change the text to: ... Show me before you publish."
- "Add a news article dated January 5 with this title, text and photo. Show me before you publish."
- "On every tournament page, move the field map above Event Details. It should work for every event."

Instead of "put the Winter Fest field map on the homepage", say: "The homepage should show **the current
event's** field map once it's released." The first one gets stuck on Winter Fest; the second keeps working.

## Before you say "publish"
1. Check it on a computer width and a phone width.
2. Ask Claude: "Did you type any event name, date or link into the page?" The answer should be no, except in a news article.
3. Say "publish it". It goes live a few minutes later. Then check playmakersports.us.

If something looks wrong after publishing, say: "Undo the last change you published, and show me first."
