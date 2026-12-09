"""The command line: sync and heartbeat."""
import argparse

from app import net
from app.classify import classify
from app.review import review


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("command", choices=["sync", "heartbeat"])
    args = parser.parse_args()
    if args.command == "heartbeat":
        print("ok" if net.health() else "down")
        return
    verdict = classify({"text": "a record"}, net.post)
    print(review(verdict, net.post))


if __name__ == "__main__":
    main()
