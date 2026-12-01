"""The nightly report: a host named by a keyword argument, in a chained call,
and one held in a variable."""
import requests

API = "https://reports.example.com"


def main():
    requests.get(url="https://reports.example.com/v1/daily")
    requests.post(f"{API}/v1/upload", json={})
    status = requests.get("https://reports.example.com/v1/status").json()
    return status


if __name__ == "__main__":
    main()
