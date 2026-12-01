"""A job whose program, port and database come from the environment."""
import os
import subprocess

DB = os.environ.get("DATABASE_URL")
PORT = os.getenv("PORT", "8080")


def transcode(path):
    subprocess.run([os.environ["RUNNER_CMD"], "-i", path], check=True)


if __name__ == "__main__":
    transcode("in.mp4")
