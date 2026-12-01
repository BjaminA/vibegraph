"""Seed the orders table on a host."""
import os


def main() -> None:
    print(os.environ.get("DATABASE_URL", ""))


if __name__ == "__main__":
    main()
