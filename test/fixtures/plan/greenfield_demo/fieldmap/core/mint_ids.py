"""Mint stable record keys for the map (existing code, unrelated to sign-in)."""
import hashlib
import sys


def mint_key(seed: str) -> str:
    return hashlib.sha256(seed.encode()).hexdigest()[:16]


def main() -> None:
    print(mint_key(sys.argv[1] if len(sys.argv) > 1 else "session"))


if __name__ == "__main__":
    main()
