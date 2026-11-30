-- =====================================================================
-- Trojan War Pottery Catalogue: demonstration queries
-- MySQL 8.0. Run after create_pottery_schema.sql and pottery_all_inserts.sql.
-- =====================================================================

USE pottery;
SET NAMES utf8mb4 COLLATE utf8mb4_unicode_ci;  -- match the database collation


-- ---------------------------------------------------------------------
-- Query 1: Find every vase showing a hero, under any spelling.
-- "Ancient painters spelled names their own way (Hektor, Achilleus,
-- Olytteus). Given any spelling, list every vase that shows that
-- character: the Iliad scene and book, the character's role, how they
-- were identified, the painter or potter, and where the vase is now."
-- This is the search behind the catalogue's user interface; change
-- @search to look up anyone else.
-- Concepts: 10-table join, subquery (UNION) that matches alternate
-- spellings in character_aliases, GROUP_CONCAT to collapse several
-- artists into one row.
-- ---------------------------------------------------------------------
SET @search := 'Hektor';

SELECT v.vessel_name,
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
ORDER BY v.date_start;


-- ---------------------------------------------------------------------
-- Query 2: Which parts of the Iliad did painters choose to show?
-- "Walk through the Iliad in book order. For each episode, how many
-- vases show it, over what span of years, in which techniques, and by
-- how many different artists? Include episodes no vase in our catalogue
-- shows."
-- Concepts: LEFT JOINs so episodes with no vases still appear, REGEXP
-- to sort by Iliad book number, aggregation with COUNT(DISTINCT), and
-- a correlated subquery to count artists per episode.
-- ---------------------------------------------------------------------
SELECT ss.passage                                          AS iliad_book,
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
ORDER BY CAST(REGEXP_SUBSTR(ss.passage, '[0-9]+') AS UNSIGNED), st.story_id;


-- ---------------------------------------------------------------------
-- Query 3: Who is shown together?
-- "Which pairs of characters appear in the same scene most often, and
-- in which episodes? Count only figures in the foreground (central or
-- secondary role)."
-- Concepts: self-join on the depiction_characters linking table
-- (a.character_id < b.character_id keeps each pair once), joins to two
-- copies of characters, HAVING to keep pairs seen more than once.
-- ---------------------------------------------------------------------
SELECT c1.name                                             AS character_1,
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
ORDER BY scenes_together DESC, character_1, character_2;


-- ---------------------------------------------------------------------
-- Query 4: How far did these vases travel?
-- "For each vase, where was it made, where was it found (and in which
-- wider region), how far apart are those two places in kilometres, and
-- which country's museum holds it today?"
-- (Most Athenian vases with Iliad scenes were found in Etruscan tombs
-- in Italy, not in Greece.)
-- Concepts: three joins to the regions table in different roles
-- (production, findspot, findspot's parent region), the haversine
-- formula on latitude/longitude, LEFT JOIN for unknown findspots.
-- ---------------------------------------------------------------------
SELECT v.vessel_name,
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
ORDER BY km_travelled IS NULL, km_travelled DESC;


-- ---------------------------------------------------------------------
-- Query 5: The visual formula for each episode.
-- "When several painters show the same episode, which visual elements
-- do they all agree on, and which appear only once? For each episode
-- shown at least twice, list each element with the share of
-- depictions that include it."
-- (An element in 100% of depictions is part of the standard way to
-- show that story.)
-- Concepts: derived table counting depictions per story, joins through
-- the depiction_elements linking table, percentage computed against
-- that derived count, CASE to label the result.
-- ---------------------------------------------------------------------
SELECT st.name                                            AS episode,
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
ORDER BY st.name, pct DESC, e.name;


-- ---------------------------------------------------------------------
-- Query 6: How sure are we about who is shown?
-- "For each depiction, what share of its characters are named by an
-- inscription on the vase, rather than identified by scholars or by
-- their attributes? Flag depictions where our confidence score is high
-- (0.90 or more) but fewer than half the characters are confirmed by
-- inscription, so they can be reviewed first."
-- (The depictions were entered with AI help, so this query checks that
-- work against the evidence.)
-- Concepts: conditional aggregation, correlated subquery for the
-- per-depiction total, HAVING, CASE to flag rows for review.
-- ---------------------------------------------------------------------
SELECT v.vessel_name,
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
ORDER BY flag DESC, pct_inscribed, v.vessel_name;
