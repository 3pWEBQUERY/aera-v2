"""Write the Finder background reference while the target volume is still mounted."""
import subprocess
import sys
from pathlib import Path

from dmgbuild import build_dmg
from ds_store import DSStore, DSStoreEntry


class FinderLayout:
    volume = None
    written = False

    def __call__(self, event):
        if event["type"] == "command::finished" and event.get("command") == "hdiutil::attach" and not event["ret"]:
            self.volume = Path(next(entry["mount-point"] for entry in event["output"]["system-entities"]
                                    if "mount-point" in entry))
        if event["type"] == "operation::finished" and event.get("operation") == "dsstore::create":
            background = self.volume / ".background.tiff"
            blob = subprocess.check_output(["swift", "Scripts/FinderBookmark.swift", background])
            # Insert the original bytes directly. Re-serializing this through mac_alias
            # loses parts of the system bookmark on recent macOS versions.
            with DSStore.open(str(self.volume / ".DS_Store"), "r+") as store:
                store.insert(DSStoreEntry(".", b"pBBk", b"blob", blob))
            self.written = True


layout = FinderLayout()
build_dmg(sys.argv[2], "Ovateo", settings_file="Scripts/image.py",
          defines={"app": sys.argv[1]}, callback=layout)
if not layout.written:
    raise RuntimeError("No Finder background bookmark was written")
