import json
import os
from pathlib import Path

import mysql.connector

SNAPSHOT_PATH = Path(__file__).parent / "snapshot.json"


class QueryFailed(Exception):
    """Raised when a query can't be answered, whether MySQL rejected it
    or the snapshot file has no usable result for it."""


def data_source():
    return os.environ.get("DATA_SOURCE", "mysql")


def get_connection():
    return mysql.connector.connect(
        host=os.environ.get("DB_HOST", "localhost"),
        port=int(os.environ.get("DB_PORT", "3306")),
        user=os.environ["DB_USER"],
        password=os.environ["DB_PASSWORD"],
        database=os.environ.get("DB_NAME", "pottery"),
        charset="utf8mb4",
        # Match the schema's collation. Without this the connection uses
        # utf8mb4_0900_ai_ci, and comparing a column to the @search session
        # variable fails with "Illegal mix of collations".
        collation="utf8mb4_unicode_ci",
    )


def run_live(sql, params=None, setup_sql=None, setup_params=None):
    conn = get_connection()
    try:
        cursor = conn.cursor()
        try:
            if setup_sql:
                cursor.execute(setup_sql, setup_params or ())
            cursor.execute(sql, params or ())
            columns = [d[0] for d in cursor.description]
            rows = cursor.fetchall()
            return columns, rows
        except mysql.connector.Error as e:
            raise QueryFailed(str(e)) from e
        finally:
            cursor.close()
    finally:
        conn.close()


def run_live_many(statements):
    """Run several (sql, params) statements over ONE connection and return
    a list of (columns, rows), in order. Used by pages that need a handful
    of small lookups (like Compare) without reconnecting for each one."""
    conn = get_connection()
    try:
        cursor = conn.cursor()
        try:
            results = []
            for sql, params in statements:
                cursor.execute(sql, params or ())
                results.append(([d[0] for d in cursor.description], cursor.fetchall()))
            return results
        except mysql.connector.Error as e:
            raise QueryFailed(str(e)) from e
        finally:
            cursor.close()
    finally:
        conn.close()


def run_snapshot(key):
    with open(SNAPSHOT_PATH) as f:
        data = json.load(f)
    entry = data[key]
    if "error" in entry:
        raise QueryFailed(entry["error"])
    return entry["columns"], [tuple(row) for row in entry["rows"]]


def fetch(key, sql, params=None, setup_sql=None, setup_params=None):
    if data_source() == "snapshot":
        return run_snapshot(key)
    return run_live(sql, params=params, setup_sql=setup_sql, setup_params=setup_params)
