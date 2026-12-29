"""Check the compressed image after remounting it outside the original build location."""
import re
import subprocess
import sys
from pathlib import Path

from ds_store import DSStore
from ds_store.store import codecs

volume = Path(sys.argv[1])
# Read the exact bookmark Finder receives without decoding and re-encoding it.
codecs.pop(b"pBBk", None)
with DSStore.open(str(volume / ".DS_Store"), "r") as store:
    entries = {(entry.filename, entry.code): entry.value for entry in store}
window = entries[".", b"bwsp"]
view = entries[".", b"icvp"]
_, _, width, height = map(int, re.findall(r"-?\d+", window["WindowBounds"]))
left, row = entries["Ovateo.app", b"Iloc"]
right, target_row = entries["Applications", b"Iloc"]

assert entries[".", b"icvl"] == b"icnv" and view["arrangeBy"] == "none"
assert not any(window[key] for key in ("ShowToolbar", "ShowSidebar", "ShowTabView", "ShowStatusBar", "ShowPathbar"))
assert view["backgroundType"] == 2 and view["backgroundImageAlias"]
assert view["scrollPositionX"] == view["scrollPositionY"] == 0
assert left + right == width and row == target_row
assert left >= view["iconSize"] and right - left >= 2 * view["iconSize"]
# Keep space for title, tabs, status and path bars plus two lines of icon text.
assert row + view["iconSize"] / 2 + view["textSize"] * 2 + 24 <= height - 120
subprocess.run(["swift", "Scripts/FinderBookmark.swift", volume / ".background.tiff", "--verify"],
               input=entries[".", b"pBBk"], check=True)
print(f"Finder {width} × {height} · Hintergrund (1× und 2×), Symbolpositionen und Platz für Finder-Leisten geprüft.")
