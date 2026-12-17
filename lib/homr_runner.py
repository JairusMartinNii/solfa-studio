"""Run the installed homr unchanged, but save the text printed above the first staff.

homr picks a title by letter height divided by text length, so a short credit such as
"A.N.Quaye" beats the real title. This runner writes every line it can read, with its position,
to <image>.title.json; the server picks the title with pickTitle() in public/music.js.
"""

import json
import os
import sys
from concurrent.futures import Future

import cv2
import homr.main as homr_main
import numpy as np
from homr import title_detection


def _imread(path, flags=cv2.IMREAD_COLOR):
    """cv2.imread cannot open Windows paths with letters such as é, e.g. in a user name."""
    try:
        data = np.fromfile(path, dtype=np.uint8)
    except OSError:
        return None
    return cv2.imdecode(data, flags) if data.size else None


cv2.imread = _imread
_image_path = next((arg for arg in sys.argv[1:] if os.path.isfile(arg)), None)


def _read_lines(debug, top_staff):
    title_detection._initialize_reader()
    image = debug.original_image
    bottom = int(top_staff.min_y)
    if bottom < 8:
        return {"width": int(image.shape[1]), "lines": []}
    result = title_detection._reader(image[:bottom])
    lines = []
    if result.txts is not None:
        for box, text, score in zip(result.boxes, result.txts, result.scores, strict=True):
            xs, ys = [float(p[0]) for p in box], [float(p[1]) for p in box]
            if float(score) >= 0.5:
                lines.append(
                    {
                        "text": text,
                        "x": min(xs),
                        "y": min(ys),
                        "w": max(xs) - min(xs),
                        "h": max(ys) - min(ys),
                    }
                )
    return {"width": int(image.shape[1]), "lines": lines}


def _detect_title(debug, top_staff):
    future = Future()
    try:
        found = _read_lines(debug, top_staff)
        with open(os.path.splitext(_image_path)[0] + ".title.json", "w", encoding="utf-8") as out:
            json.dump(found, out)
    except Exception as error:  # a missing title must never fail the transcription
        print("Could not read the title:", error, file=sys.stderr)
    future.set_result("")
    return future


homr_main.detect_title = _detect_title

if __name__ == "__main__":
    homr_main.main()
