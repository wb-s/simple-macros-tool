"""
Re-enqueue parse jobs for every entry in entry_raw.
Run after a parser change to backfill entry_parsed with new logic.

Usage (from noteentries-api/):
    python scripts/reparse_all.py
"""
import asyncio
import sys
import os

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from app.core.config import settings
from app.db.pool import init_db, close_db, get_conn
from app.jobs.queue import enqueue_parse, init_arq, close_arq


async def main() -> None:
    await init_db(settings.DATABASE_URL)
    await init_arq()

    async with get_conn() as conn:
        rows = await conn.fetch("SELECT id FROM entry_raw ORDER BY created_at ASC")

    total = len(rows)
    if total == 0:
        print("No entries found.")
        return

    print(f"Re-queuing {total} entries...")
    for i, row in enumerate(rows, 1):
        await enqueue_parse(str(row["id"]))
        if i % 50 == 0 or i == total:
            print(f"  {i}/{total}")

    print("Done. Watch the worker terminal for parse results.")
    await close_arq()
    await close_db()


if __name__ == "__main__":
    asyncio.run(main())
