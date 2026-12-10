"""The one way out to the web: every request goes through urlopen here."""
import urllib.request


def urlopen(request, timeout=30):
    """Open a request with the project's timeout and user agent."""
    request.add_header("User-Agent", "channels-demo/1.0")
    return urllib.request.urlopen(request, timeout=timeout)
