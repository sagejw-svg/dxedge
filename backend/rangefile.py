"""Byte-range responses for long audio served out of frontend/dist.

FastAPI 0.115 pins Starlette below 0.39, whose FileResponse ignores the Range
header. A browser can still play a long MP3 from a plain 200, but it cannot
seek past what it has buffered, and Safari on iOS refuses to play audio at all
without a 206. The audiobooks page streams twenty minute chapters from
/audiobooks/media/, so those files go through here instead.

Single ranges only ("bytes=a-b", "bytes=a-", "bytes=-n"). A multi-range or
unparseable header gets the whole file, which RFC 9110 allows.
"""
import os
import re

from fastapi.responses import FileResponse, Response, StreamingResponse

_RANGE = re.compile(r"^bytes=(\d*)-(\d*)$")
CHUNK = 64 * 1024


def _parse(header: str | None, size: int):
    if not header:
        return None
    m = _RANGE.match(header.strip())
    if not m:
        return None
    a, b = m.groups()
    if a == "" and b == "":
        return None
    if a == "":
        n = int(b)
        if n == 0:
            return "unsatisfiable"
        start, end = max(size - n, 0), size - 1
    else:
        start = int(a)
        end = int(b) if b else size - 1
        end = min(end, size - 1)
    if start >= size or start > end:
        return "unsatisfiable"
    return start, end


def range_file_response(path: str, range_header: str | None, media_type: str = "audio/mpeg",
                        headers: dict | None = None) -> Response:
    size = os.path.getsize(path)
    base = {"Accept-Ranges": "bytes", **(headers or {})}
    parsed = _parse(range_header, size)
    if parsed is None:
        return FileResponse(path, media_type=media_type, headers=base)
    if parsed == "unsatisfiable":
        return Response(status_code=416, headers={**base, "Content-Range": f"bytes */{size}"})
    start, end = parsed
    length = end - start + 1

    def body():
        with open(path, "rb") as f:
            f.seek(start)
            left = length
            while left > 0:
                data = f.read(min(CHUNK, left))
                if not data:
                    break
                left -= len(data)
                yield data

    return StreamingResponse(body(), status_code=206, media_type=media_type, headers={
        **base,
        "Content-Range": f"bytes {start}-{end}/{size}",
        "Content-Length": str(length),
    })
