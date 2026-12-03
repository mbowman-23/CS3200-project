# Six demonstration queries for the Trojan War Pottery Catalogue.
# Copied verbatim from final_project_queries.sql. These constants are the
# exact SQL that gets executed AND the exact SQL shown in the "Show the
# SQL" panel on each page -- there is no separate copy in the templates.
#
# Q1 and Q2 were updated for the normalized (3NF) schema: they now use
# character_aliases and story_sources instead of the removed
# characters.alt_spellings and stories.literary_source columns. Keep these
# identical to final_project_queries.sql.

# Query 1: Find every vase showing a hero, under any spelling.
# @search is bound as a parameter by the /search route, never
# string-concatenated. Two statements: SET the session variable, then the
# SELECT that uses it.
Q1_SET_SEARCH = "SET @search := %s"

Q1_SEARCH = """SELECT v.vessel_name,
       st.name                                       AS iliad_scene,
       ss.passage                                    AS iliad_book,
       dc.role,
       dc.identified_by,
       t.name                                        AS technique,
       GROUP_CONCAT(CONCAT(a.name, ' (', va.attribution_type, ')')
                    ORDER BY a.name SEPARATOR ', ')  AS artists,
       CONCAT(m.name, ', ', m.city)                  AS museum
FROM characters c
JOIN depiction_characters dc ON dc.character_id = c.character_id
JOIN depictions d            ON d.depiction_id  = dc.depiction_id
JOIN vessels v               ON v.vessel_id     = d.vessel_id
JOIN stories st              ON st.story_id     = d.story_id
LEFT JOIN story_sources ss   ON ss.story_id     = st.story_id
JOIN techniques t            ON t.technique_id  = v.technique_id
JOIN museums m               ON m.museum_id     = v.museum_id
LEFT JOIN vessel_artists va  ON va.vessel_id    = v.vessel_id
LEFT JOIN artists a          ON a.artist_id     = va.artist_id
WHERE c.character_id IN (
        SELECT character_id FROM characters WHERE name = @search
        UNION
        SELECT character_id FROM character_aliases WHERE alias = @search)
GROUP BY d.depiction_id, v.vessel_name, st.name, ss.passage,
         dc.role, dc.identified_by, t.name, m.name, m.city, v.date_start
ORDER BY v.date_start;"""

# Query 2: Which parts of the Iliad did painters choose to show?
Q2_EPISODES = """SELECT ss.passage                                          AS iliad_book,
       st.name                                             AS episode,
       COUNT(DISTINCT v.vessel_id)                         AS vases,
       CASE WHEN COUNT(v.vessel_id) = 0 THEN '-'
            ELSE CONCAT(-MIN(v.date_start), '-', -MAX(v.date_end), ' BCE') END AS date_span,
       COALESCE(GROUP_CONCAT(DISTINCT t.name ORDER BY t.name SEPARATOR ', '), '-') AS techniques,
       (SELECT COUNT(DISTINCT va.artist_id)
        FROM depictions d2
        JOIN vessel_artists va ON va.vessel_id = d2.vessel_id
        WHERE d2.story_id = st.story_id)                   AS artists
FROM stories st
LEFT JOIN story_sources ss ON ss.story_id    = st.story_id
LEFT JOIN depictions d     ON d.story_id     = st.story_id
LEFT JOIN vessels v        ON v.vessel_id    = d.vessel_id
LEFT JOIN techniques t     ON t.technique_id = v.technique_id
GROUP BY st.story_id, ss.passage, st.name
ORDER BY CAST(REGEXP_SUBSTR(ss.passage, '[0-9]+') AS UNSIGNED), st.story_id;"""

# Query 3: Which pairs of characters appear in the same scene most often,
# and in which episodes?
Q3_PAIRS = """SELECT c1.name                                             AS character_1,
       c2.name                                             AS character_2,
       COUNT(*)                                            AS scenes_together,
       COUNT(DISTINCT d.vessel_id)                         AS vases,
       GROUP_CONCAT(DISTINCT st.name ORDER BY st.name SEPARATOR '; ') AS episodes
FROM depiction_characters a
JOIN depiction_characters b ON b.depiction_id = a.depiction_id
                           AND a.character_id < b.character_id
JOIN characters c1 ON c1.character_id = a.character_id
JOIN characters c2 ON c2.character_id = b.character_id
JOIN depictions d  ON d.depiction_id  = a.depiction_id
JOIN stories st    ON st.story_id     = d.story_id
WHERE a.role <> 'background' AND b.role <> 'background'
GROUP BY c1.name, c2.name
HAVING scenes_together > 1
ORDER BY scenes_together DESC, character_1, character_2;"""

# Query 4: How far did these vases travel?
Q4_JOURNEYS = """SELECT v.vessel_name,
       prod.name                                           AS made_in,
       COALESCE(CONCAT(find.name, ' (', fparent.name, ')'), find.name, 'unknown') AS found_at,
       CASE WHEN find.region_id IS NULL THEN NULL
            ELSE ROUND(6371 * 2 * ASIN(SQRT(
                   POW(SIN(RADIANS(find.latitude  - prod.latitude)  / 2), 2) +
                   COS(RADIANS(prod.latitude)) * COS(RADIANS(find.latitude)) *
                   POW(SIN(RADIANS(find.longitude - prod.longitude) / 2), 2)))) END AS km_travelled,
       m.country                                           AS museum_country_today
FROM vessels v
JOIN regions prod         ON prod.region_id    = v.production_region_id
LEFT JOIN regions find    ON find.region_id    = v.findspot_region_id
LEFT JOIN regions fparent ON fparent.region_id = find.parent_region_id
JOIN museums m            ON m.museum_id       = v.museum_id
ORDER BY km_travelled IS NULL, km_travelled DESC;"""

# Query 5: The visual formula for each episode.
Q5_ICONOGRAPHY = """SELECT st.name                                            AS episode,
       e.name                                             AS element,
       e.category,
       COUNT(*)                                           AS depictions_with_it,
       n.total                                            AS depictions_of_episode,
       ROUND(100 * COUNT(*) / n.total)                    AS pct,
       CASE WHEN COUNT(*) = n.total THEN 'always'
            WHEN COUNT(*) = 1       THEN 'on only one vase'
            ELSE 'common' END                             AS pattern
FROM (SELECT story_id, COUNT(*) AS total
      FROM depictions GROUP BY story_id HAVING COUNT(*) >= 2) n
JOIN stories st             ON st.story_id     = n.story_id
JOIN depictions d           ON d.story_id      = n.story_id
JOIN depiction_elements de  ON de.depiction_id = d.depiction_id
JOIN elements e             ON e.element_id    = de.element_id
GROUP BY st.name, e.name, e.category, n.total
ORDER BY st.name, pct DESC, e.name;"""

# Query 6: How sure are we about who is shown?
Q6_CONFIDENCE = """SELECT v.vessel_name,
       st.name                                            AS episode,
       d.confidence,
       SUM(dc.identified_by = 'inscription')              AS by_inscription,
       SUM(dc.identified_by <> 'inscription')             AS by_other_means,
       ROUND(100 * SUM(dc.identified_by = 'inscription') /
             (SELECT COUNT(*) FROM depiction_characters x
              WHERE x.depiction_id = d.depiction_id))     AS pct_inscribed,
       CASE WHEN d.confidence >= 0.90
             AND SUM(dc.identified_by = 'inscription') < 0.5 * COUNT(*)
            THEN 'REVIEW: high score, little inscription evidence'
            ELSE 'ok' END                                 AS flag
FROM depictions d
JOIN vessels v               ON v.vessel_id    = d.vessel_id
JOIN stories st              ON st.story_id    = d.story_id
JOIN depiction_characters dc ON dc.depiction_id = d.depiction_id
GROUP BY d.depiction_id, v.vessel_name, st.name, d.confidence
ORDER BY flag DESC, pct_inscribed, v.vessel_name;"""

# Not one of the six demo queries -- a small supporting lookup that feeds
# the schematic map on the Journeys page with the raw coordinates Q4
# doesn't select (it only returns human-readable place names). Same joins
# as Q4_JOURNEYS, just a different SELECT list.
JOURNEYS_MAP_COORDS = """SELECT v.vessel_name,
       prod.latitude  AS prod_lat,
       prod.longitude AS prod_lon,
       find.latitude  AS find_lat,
       find.longitude AS find_lon
FROM vessels v
JOIN regions prod      ON prod.region_id = v.production_region_id
LEFT JOIN regions find ON find.region_id = v.findspot_region_id;"""

# Also not one of the six -- the ancient place names (Athens, Chiusi, ...)
# to label on the Journeys map, limited to regions actually used as a
# production or findspot site so the labels always match what's plotted.
JOURNEYS_PLACE_LABELS = """SELECT DISTINCT name, latitude, longitude
FROM regions
WHERE region_id IN (
        SELECT production_region_id FROM vessels WHERE production_region_id IS NOT NULL
        UNION
        SELECT findspot_region_id FROM vessels WHERE findspot_region_id IS NOT NULL
      );"""

# ---------------------------------------------------------------------
# Compare page (not one of the six demo queries). Everything is looked up
# for one vessel at a time by vessel_id (%s is bound as a parameter), and
# the page runs this set once for each of the two vessels being compared.
# ---------------------------------------------------------------------
COMPARE_VESSEL_LIST = """SELECT vessel_id, vessel_name
FROM vessels
WHERE vessel_name IS NOT NULL
ORDER BY vessel_name;"""

COMPARE_VESSEL_DETAIL = """SELECT v.vessel_id, v.vessel_name,
       sh.name  AS shape,
       t.name   AS technique,
       v.date_start, v.date_end,
       prod.name AS made_in,
       find.name AS found_at,
       m.name AS museum, m.city AS museum_city, m.country AS museum_country,
       v.accession_number, v.dating_basis, v.vessel_description
FROM vessels v
LEFT JOIN shapes     sh   ON sh.shape_id      = v.shape_id
LEFT JOIN techniques t    ON t.technique_id   = v.technique_id
LEFT JOIN regions    prod ON prod.region_id   = v.production_region_id
LEFT JOIN regions    find ON find.region_id   = v.findspot_region_id
LEFT JOIN museums    m    ON m.museum_id      = v.museum_id
WHERE v.vessel_id = %s;"""

COMPARE_ARTISTS = """SELECT a.name, va.attribution_type
FROM vessel_artists va
JOIN artists a ON a.artist_id = va.artist_id
WHERE va.vessel_id = %s
ORDER BY a.name;"""

COMPARE_SCENES = """SELECT COALESCE(st.name, '(scene not identified)') AS episode,
       d.location_on_vessel, d.moment_depicted
FROM depictions d
LEFT JOIN stories st ON st.story_id = d.story_id
WHERE d.vessel_id = %s
ORDER BY d.depiction_id;"""

COMPARE_CHARACTERS = """SELECT DISTINCT c.name
FROM depictions d
JOIN depiction_characters dc ON dc.depiction_id = d.depiction_id
JOIN characters c            ON c.character_id  = dc.character_id
WHERE d.vessel_id = %s
ORDER BY c.name;"""

COMPARE_ELEMENTS = """SELECT DISTINCT e.name, e.category
FROM depictions d
JOIN depiction_elements de ON de.depiction_id = d.depiction_id
JOIN elements e            ON e.element_id    = de.element_id
WHERE d.vessel_id = %s
ORDER BY e.category, e.name;"""

# What the "Show the SQL" panel displays on the Compare page.
COMPARE_SQL_DISPLAY = "\n\n".join([
    "-- Vessel dropdown\n" + COMPARE_VESSEL_LIST,
    "-- For each chosen vessel (%s = its vessel_id)\n" + COMPARE_VESSEL_DETAIL,
    COMPARE_ARTISTS,
    COMPARE_SCENES,
    COMPARE_CHARACTERS,
    COMPARE_ELEMENTS,
])
