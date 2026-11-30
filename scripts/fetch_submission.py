#!/usr/bin/env python3
"""Download one public GitHub ZIP attachment for the maintainer intake workflow."""

import argparse
from pathlib import Path
import re
from urllib.parse import urlsplit
from urllib.request import HTTPRedirectHandler, build_opener

from intake_submission import MAX_ARCHIVE


def attachment_url(url):
    parts = urlsplit(url)
    if (
        parts.scheme != "https"
        or parts.netloc != "github.com"
        or parts.query
        or parts.fragment
        or not re.fullmatch(
            r"/user-attachments/files/[0-9]+/[^/]+\.zip", parts.path, re.I
        )
    ):
        raise ValueError(
            "use a public https://github.com/user-attachments/files/.../*.zip attachment"
        )
    return url


def redirect_url(url):
    parts = urlsplit(url)
    host = parts.netloc
    if parts.scheme != "https" or not (
        host == "github.com"
        or host.endswith(".githubusercontent.com")
        or re.fullmatch(
            r"github-production-user-asset-[a-z0-9-]+\.s3\.amazonaws\.com", host
        )
    ):
        raise ValueError("attachment redirect left GitHub storage")


class GitHubRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        redirect_url(newurl)
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("url")
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    url = attachment_url(args.url)
    with build_opener(GitHubRedirect()).open(url, timeout=60) as response:
        data = response.read(MAX_ARCHIVE + 1)
    if len(data) > MAX_ARCHIVE or not data.startswith(b"PK\x03\x04"):
        parser.error("oversized or non-ZIP attachment")
    args.output.write_bytes(data)


if __name__ == "__main__":
    main()
