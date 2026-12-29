# Shared with Artwork.swift. Coordinates are in Finder points, relative to the icon view.
import json
from pathlib import Path

layout = json.loads(Path("Scripts/InstallerLayout.json").read_text())
format = "UDZO"
filesystem = "HFS+"
compression_level = 9
files = [defines["app"]]
symlinks = {"Applications": "/Applications"}
icon = "Config/Ovateo.icns"
background = "dist/Install.png"
window_rect = ((180, 112), (layout["width"], layout["height"]))
icon_size = layout["iconSize"]
text_size = layout["textSize"]
icon_locations = {
    "Ovateo.app": (layout["inset"], layout["iconY"]),
    "Applications": (layout["width"] - layout["inset"], layout["iconY"]),
}
default_view = "icon-view"
arrange_by = None
label_pos = "bottom"
scroll_position = (0, 0)
show_toolbar = False
show_sidebar = False
show_status_bar = False
show_tab_view = False
show_pathbar = False
