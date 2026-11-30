from decimal import Decimal

from dotenv import load_dotenv
from flask import Flask, render_template, request

import db
import queries as q

load_dotenv()

app = Flask(__name__)

NAV = [
    ("home", "Home"),
    ("episodes", "Episodes"),
    ("search", "Search"),
    ("pairs", "Pairs"),
    ("journeys", "Journeys"),
    ("iconography", "Iconography"),
    ("confidence", "Confidence"),
]


def render_page(template, active, question, summary, sql, **extra):
    return render_template(
        template,
        nav=NAV,
        active=active,
        question=question,
        summary=summary,
        sql=sql,
        **extra,
    )


def jsonable(value):
    """MySQL returns Decimal for ROUND()/DECIMAL columns; Flask's JSON
    encoder doesn't know how to serialize that, so charts need plain
    floats instead."""
    return float(value) if isinstance(value, Decimal) else value


def rows_to_dicts(columns, rows):
    return [dict(zip(columns, row)) for row in rows]


HOME_CARDS = [
    ("episodes", "Episodes",
     "Which parts of the Iliad did painters choose to show?",
     "Walk through the poem in book order and see which episodes appear on "
     "many vases, and which on none."),
    ("search", "Search",
     "Find every vase showing a hero, under any spelling.",
     "Ancient painters spelled names their own way. Look up Hektor or "
     "Achilleus and get every vase that shows them."),
    ("pairs", "Pairs",
     "Who is shown together?",
     "The pairs of characters that appear in the same scene most often."),
    ("journeys", "Journeys",
     "How far did these vases travel?",
     "Made in Athens, found in Etruscan tombs: a map of where each vase "
     "was made and where it turned up."),
    ("iconography", "Iconography",
     "The visual formula for each episode.",
     "Which visual elements painters always include, and which appear on "
     "only one vase."),
    ("confidence", "Confidence",
     "How sure are we about who is shown?",
     "Depictions with a high confidence score but little inscription "
     "evidence, flagged for review."),
]


@app.route("/")
def home():
    return render_template(
        "home.html", nav=NAV, active="home",
        question="Home", cards=HOME_CARDS,
    )


@app.route("/episodes")
def episodes():
    question = "Which parts of the Iliad did painters choose to show?"
    summary = (
        "Painters returned again and again to a handful of dramatic high points — "
        "deaths, duels, the ransom of a body — while several episodes the Iliad "
        "describes show up on none of our vases at all."
    )
    error, columns, rows = None, None, None
    try:
        columns, rows = db.fetch("episodes", q.Q2_EPISODES)
    except db.QueryFailed as e:
        error = str(e)
    return render_page(
        "episodes.html", "episodes", question, summary, q.Q2_EPISODES,
        columns=columns, rows=rows, error=error,
    )


@app.route("/search")
def search():
    question = "Find every vase showing a hero, under any spelling."
    term = (request.args.get("name") or "Hektor").strip() or "Hektor"
    summary = (
        "Ancient painters spelled names their own way, so a search by exact name "
        "alone would miss vases — this page is meant to match any spelling of the "
        "same character."
    )
    error, columns, rows = None, None, None
    try:
        columns, rows = db.fetch(
            "search", q.Q1_SEARCH,
            setup_sql=q.Q1_SET_SEARCH, setup_params=(term,),
        )
    except db.QueryFailed as e:
        error = str(e)
    return render_page(
        "search.html", "search", question, summary, q.Q1_SEARCH,
        columns=columns, rows=rows, error=error, term=term,
    )


@app.route("/pairs")
def pairs():
    question = "Which pairs of characters appear in the same scene most often, and in which episodes?"
    summary = (
        "Achilles shows up paired with more characters, more often, than anyone "
        "else — a reflection of how many of the catalogue's scenes come from his "
        "part of the story."
    )
    columns, rows = db.fetch("pairs", q.Q3_PAIRS)
    top = rows_to_dicts(columns, rows)[:10]
    chart_data = {
        "labels": [f"{r['character_1']} & {r['character_2']}" for r in top],
        "values": [jsonable(r["scenes_together"]) for r in top],
    }
    return render_page(
        "pairs.html", "pairs", question, summary, q.Q3_PAIRS,
        columns=columns, rows=rows, chart_data=chart_data,
    )


@app.route("/journeys")
def journeys():
    question = "How far did these vases travel?"
    summary = (
        "Most of these vases were made in Athens but found far away in Etruscan "
        "tombs in Italy, over a thousand kilometres from where they were painted."
    )
    columns, rows = db.fetch("journeys", q.Q4_JOURNEYS)
    table = {r["vessel_name"]: r for r in rows_to_dicts(columns, rows)}

    coord_columns, coord_rows = db.fetch("journeys_map", q.JOURNEYS_MAP_COORDS)
    map_data = []
    for coord in rows_to_dicts(coord_columns, coord_rows):
        info = table.get(coord["vessel_name"], {})
        map_data.append({
            "name": coord["vessel_name"],
            "prod_lat": jsonable(coord["prod_lat"]),
            "prod_lon": jsonable(coord["prod_lon"]),
            "find_lat": jsonable(coord["find_lat"]),
            "find_lon": jsonable(coord["find_lon"]),
            "km": jsonable(info.get("km_travelled")),
            "country": info.get("museum_country_today"),
        })

    label_columns, label_rows = db.fetch("journeys_place_labels", q.JOURNEYS_PLACE_LABELS)
    place_labels = [
        {"name": r["name"], "lat": jsonable(r["latitude"]), "lon": jsonable(r["longitude"])}
        for r in rows_to_dicts(label_columns, label_rows)
    ]

    return render_page(
        "journeys.html", "journeys", question, summary, q.Q4_JOURNEYS,
        columns=columns, rows=rows, map_data=map_data, place_labels=place_labels,
    )


@app.route("/iconography")
def iconography():
    question = "The visual formula for each episode."
    summary = (
        "Some elements — like a name inscription or a particular object — show up "
        "on every surviving depiction of an episode, suggesting painters were "
        "following a shared visual convention rather than inventing the scene "
        "from scratch."
    )
    columns, rows = db.fetch("iconography", q.Q5_ICONOGRAPHY)
    by_episode = {}
    for r in rows_to_dicts(columns, rows):
        by_episode.setdefault(r["episode"], {"labels": [], "values": []})
        by_episode[r["episode"]]["labels"].append(r["element"])
        by_episode[r["episode"]]["values"].append(jsonable(r["pct"]))
    return render_page(
        "iconography.html", "iconography", question, summary, q.Q5_ICONOGRAPHY,
        columns=columns, rows=rows, chart_data=by_episode,
    )


@app.route("/confidence")
def confidence():
    question = "How sure are we about who is shown?"
    summary = (
        "Several depictions were flagged for review: our AI-assisted confidence "
        "score was high, but fewer than half of the named characters are actually "
        "confirmed by an inscription on the vase."
    )
    columns, rows = db.fetch("confidence", q.Q6_CONFIDENCE)
    points = [
        {
            "label": r["vessel_name"],
            "x": jsonable(r["pct_inscribed"]),
            "y": jsonable(r["confidence"]),
            "flagged": r["flag"].startswith("REVIEW"),
        }
        for r in rows_to_dicts(columns, rows)
    ]
    return render_page(
        "confidence.html", "confidence", question, summary, q.Q6_CONFIDENCE,
        columns=columns, rows=rows, chart_data=points,
    )


if __name__ == "__main__":
    app.run(debug=True)
