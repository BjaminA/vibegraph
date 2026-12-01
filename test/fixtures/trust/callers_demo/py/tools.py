"""Python callers: an MCP tool a model calls, a task from a queue, a command line."""
import argparse
import os
import sqlite3

from celery import shared_task
from mcp.server.fastmcp import FastMCP

mcp = FastMCP("reports")
conn = sqlite3.connect("reports.db")


@mcp.tool()
def run_query(sql: str) -> str:
    """Run a query the model wrote."""
    return str(conn.execute(sql).fetchall())


@shared_task
def resize(path):
    os.system("resize " + path)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--path")
    args = parser.parse_args()
    os.system("ls " + args.path)


if __name__ == "__main__":
    main()
