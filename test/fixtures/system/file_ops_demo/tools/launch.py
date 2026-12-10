"""Starts the daily job."""
import subprocess


def main():
    steps = list(["tools/job.py"])
    subprocess.run(["python3", "tools/job.py"])
    return steps


if __name__ == "__main__":
    main()
