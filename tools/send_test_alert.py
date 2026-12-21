"""Send a test alert to a caregiver's phone through ntfy, without any hardware.

Use it to check the phone side of Home Alert Hub before the node is built.

    set NTFY_TOPIC=home-alert-7f3k9x2q8m
    python tools/send_test_alert.py

The topic is read from the NTFY_TOPIC environment variable so the secret never
ends up in the repository. Set NTFY_SERVER to use a self-hosted ntfy server.
"""

from __future__ import annotations

import os
import sys
import urllib.error
import urllib.request

DEFAULT_SERVER = "https://ntfy.sh"


def build_request(topic: str, server: str = DEFAULT_SERVER,
                  message: str = "This is only a test. Home Alert Hub is working.") -> urllib.request.Request:
    """Build (but do not send) the ntfy publish request."""
    if not topic or "/" in topic or " " in topic:
        raise ValueError("NTFY_TOPIC must be a non-empty topic name with no slashes or spaces")
    url = f"{server.rstrip('/')}/{topic}"
    return urllib.request.Request(
        url,
        data=message.encode("utf-8"),
        method="POST",
        headers={
            "Title": "Test: Home Alert Hub",
            "Priority": "urgent",
            "Tags": "white_check_mark",
        },
    )


def send(topic: str, server: str = DEFAULT_SERVER, timeout: float = 5.0) -> int:
    """Send the alert and return the HTTP status code."""
    request = build_request(topic, server)
    with urllib.request.urlopen(request, timeout=timeout) as response:
        return response.status


def main() -> int:
    topic = os.environ.get("NTFY_TOPIC", "")
    server = os.environ.get("NTFY_SERVER", DEFAULT_SERVER)
    try:
        status = send(topic, server)
    except ValueError as error:
        print(f"Error: {error}", file=sys.stderr)
        return 2
    except (urllib.error.URLError, TimeoutError) as error:
        print(f"Could not reach ntfy: {error}", file=sys.stderr)
        return 1
    print(f"Test alert sent (HTTP {status}). Check the caregiver phone.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
