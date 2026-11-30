# Trojan War Pottery Catalogue — demo app

Group 4, CS3200. A read-only Flask app with one page per query, built on
top of the `pottery` MySQL database.

## 1. Load the database

From the repo root (one level up from this folder), with MySQL running:

```
mysql -u root -p < ../create_pottery_schema.sql
mysql -u root -p < ../pottery_all_inserts.sql
```

Do not run `archive_inserts.sql`, `shapes_inserts.sql`, or
`technique_inserts.sql` — they're earlier standalone pieces already folded
into `pottery_all_inserts.sql` and will throw duplicate-key errors.

## 2. Configure

```
cp .env.example .env
```

Fill in `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME` (the
database is named `pottery`). Set `DATA_SOURCE=mysql` to query the live
database, or `DATA_SOURCE=snapshot` to read from `snapshot.json` instead —
useful if MySQL won't start during the demo.

## 3. Install and run

```
pip install -r requirements.txt
flask run
```

Open http://127.0.0.1:5000 — it opens on the Episodes page. A header links
to all six pages.

## Regenerating the snapshot

If the seed data changes, refresh the fallback file:

```
python snapshot.py
```

This runs all six queries once against live MySQL and writes
`snapshot.json`.

## Known issue: Q1 and Q2

Two of the six queries — the character search (Q1) and the episode
breakdown (Q2) — were written against an earlier version of the schema and
reference columns that no longer exist (`characters.alt_spellings`,
`stories.literary_source`) after the schema was normalized to 3NF. The app
does not work around this: it runs the queries exactly as written, and the
Search and Episodes pages show a "query needs updating for the 3NF schema"
notice in place of results until they're rewritten against
`character_aliases` and `story_sources` / `literary_sources`.

## Visualizations

- **Pairs** — bar chart of the top character pairs by scenes together.
- **Iconography** — bar chart of element frequency, switchable by episode
  via a dropdown.
- **Confidence** — scatter plot of confidence score vs. % identified by
  inscription, with flagged depictions highlighted.
- **Journeys** — a real, zoomable/pannable world map (actual country
  shapes, not a tile basemap) plotting where each vessel was made vs.
  found; scroll or use the +/− buttons to zoom, drag to pan, click a
  marker or a table row to see that vessel's journey.

Charts use Chart.js, vendored into `static/vendor/` so the demo doesn't
need internet access. The map draws real country borders from a vendored
Natural Earth TopoJSON file (`static/vendor/world-110m.json`, decoded with
`topojson-client`) onto plain SVG with a hand-rolled equirectangular
projection and custom zoom/pan (`static/map.js`) — no tile server, so it
still works with no internet at demo time. Tables on every page are
click-to-sort (`static/interactive.js`).

## Project layout

- `app.py` — routes, one per page
- `queries.py` — the six queries as string constants (also what the
  "Show the SQL" panel displays — no separate copy), plus one small
  supporting query for the Journeys map's coordinates
- `db.py` — MySQL connection + the live/snapshot switch
- `snapshot.py` — one-off script that writes `snapshot.json`
- `templates/`, `static/style.css` — plain HTML/CSS, no build step
- `static/vendor/chart.umd.min.js` — vendored Chart.js
- `static/vendor/world-110m.json`, `static/vendor/topojson-client.min.js`
  — vendored world country boundaries + decoder, for the Journeys map
- `static/map.js`, `static/interactive.js` — the map and table sorting/
  scroll-reveal behavior
