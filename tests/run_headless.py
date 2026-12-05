#!/usr/bin/env python3
"""
Run the test suite (tests/index.html) in headless Chrome and print the results.
Works on macOS, Linux and Windows. Needs only Python 3 and Chrome/Chromium.

Usage:
    python3 tests/run_headless.py [filter]
    CHROME=/path/to/chrome python3 tests/run_headless.py

Exit code: 0 if all tests pass, 1 if any fail, 2 on setup errors.

You can also just open tests/index.html in Chrome to see the results.
"""
import json
import os
import pathlib
import shutil
import socket
import subprocess
import sys
import tempfile
import time
import urllib.parse
import urllib.request

TIMEOUT_SECONDS = 300

CANDIDATES = [
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Chromium.app/Contents/MacOS/Chromium",
    r"C:\Program Files\Google\Chrome\Application\chrome.exe",
    r"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe",
    os.path.expandvars(r"%LOCALAPPDATA%\Google\Chrome\Application\chrome.exe"),
    "google-chrome", "google-chrome-stable", "chromium", "chromium-browser", "chrome",
]


def find_chrome():
    if os.environ.get("CHROME"):
        return os.environ["CHROME"]
    for candidate in CANDIDATES:
        if os.path.isfile(candidate):
            return candidate
        found = shutil.which(candidate)
        if found:
            return found
    return None


def free_port():
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def main():
    chrome = find_chrome()
    if not chrome:
        print("Chrome not found. Set CHROME=/path/to/chrome, or open tests/index.html in Chrome.", file=sys.stderr)
        return 2

    url = (pathlib.Path(__file__).resolve().parent / "index.html").as_uri()
    if len(sys.argv) > 1:
        url += "?filter=" + urllib.parse.quote(sys.argv[1])

    port = free_port()
    profile = tempfile.mkdtemp(prefix="ysc-tests-")
    proc = subprocess.Popen(
        [chrome, "--headless=new", "--no-first-run", "--no-default-browser-check",
         "--disable-background-timer-throttling", "--disable-renderer-backgrounding",
         "--disable-backgrounding-occluded-windows",
         # Lets the test page open tests/key-capture.html (file:// pages are otherwise cross-origin)
         "--allow-file-access-from-files",
         f"--user-data-dir={profile}", f"--remote-debugging-port={port}",
         "--window-size=1400,1000", url],
        stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
    )

    try:
        deadline = time.time() + TIMEOUT_SECONDS
        while time.time() < deadline:
            time.sleep(0.5)
            try:
                with urllib.request.urlopen(f"http://127.0.0.1:{port}/json", timeout=2) as r:
                    targets = json.load(r)
            except OSError:
                continue
            for t in targets:
                if t.get("type") == "page" and "#results=" in t.get("url", ""):
                    results = urllib.parse.unquote(t["url"].split("#results=", 1)[1])
                    print(results)
                    return 0 if results.startswith("RESULT: PASS") else 1
        print(f"RESULT: ERROR (tests did not finish within {TIMEOUT_SECONDS}s)")
        return 1
    finally:
        proc.terminate()
        try:
            proc.wait(timeout=10)
        except subprocess.TimeoutExpired:
            proc.kill()
        shutil.rmtree(profile, ignore_errors=True)


if __name__ == "__main__":
    sys.exit(main())
