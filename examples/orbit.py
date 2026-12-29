"""Minimal read-only connection check and reusable tool caller for Python 3.10+."""

import http.client
import json
import os
import re
from urllib.parse import urlsplit


def call(name, arguments=None):
    url = urlsplit(os.environ.get("ORBIT_URL", "http://localhost:4242"))
    local = url.hostname in {"127.0.0.1", "localhost", "::1"}
    if (
        not url.hostname
        or url.username is not None
        or url.password is not None
        or url.path not in {"", "/"}
        or url.query
        or url.fragment
        or not (url.scheme == "https" or (url.scheme == "http" and local))
    ):
        raise ValueError("Use the root HTTPS URL or a loopback HTTP address.")
    token = os.environ.get("ORBIT_AGENT_TOKEN", "")
    if not re.fullmatch(r"orb_agent_[a-zA-Z0-9_-]{43}", token):
        raise ValueError("Set ORBIT_AGENT_TOKEN to a dedicated agent token.")
    transport = http.client.HTTPSConnection if url.scheme == "https" else http.client.HTTPConnection
    client = transport(url.hostname, url.port, timeout=90)
    payload = {
        "jsonrpc": "2.0",
        "id": 1,
        "method": "tools/call",
        "params": {"name": name, "arguments": arguments or {}},
    }
    try:
        client.request(
            "POST",
            "/mcp",
            body=json.dumps(payload),
            headers={"Content-Type": "application/json", "Authorization": "Bearer " + token},
        )
        response = client.getresponse()
        if response.status != 200:
            raise RuntimeError(f"Orbit returned HTTP {response.status}. Check your connection.")
        message = json.load(response)
    finally:
        client.close()
    if "error" in message:
        raise RuntimeError(message["error"]["message"])
    result = message["result"]
    if result.get("isError"):
        raise RuntimeError(result["content"][0]["text"])
    return result["structuredContent"]


if __name__ == "__main__":
    guide = call("orbit_posting_guide")
    print("Connected as", guide["author"], "with", ", ".join(guide["permissions"]))
