"""Ovateo · lokale FM27-Bildauswahl. Python 3.14, fmsave.zip wie im Web-Reader.
Liest Spielstände und Grafikpakete ausschliesslich lokal, ohne Netzwerkzugriff.
"""
import argparse
import base64
from collections import Counter, defaultdict
from hashlib import sha256
from html import escape
import json
import os
from pathlib import Path
import re
import sys
from tempfile import NamedTemporaryFile
from urllib.parse import quote
from xml.parsers import expat

ROOT = Path.home() / "Library/Application Support"
DIGEST = "06ef083a3e6ffef252d0da80ea730db837c6c2a452a9d22dffcaf71b629c3457"
MAX_BYTES = 10 * 1024 * 1024
MAX_PACK = 128 * 1024 * 1024
FORMATS = (".png", ".jpg", ".jpeg", ".webp")


def load_reader():
    lib = Path(__file__).resolve().parent / "runtime/fmsave.zip"
    if sys.version_info < (3, 14) or not lib.is_file() or sha256(lib.read_bytes()).hexdigest() != DIGEST:
        raise RuntimeError("Python 3.14 und der geprüfte lokale Ovateo-Reader werden benötigt.")
    sys.path.insert(0, str(lib))
    import fmsave
    return fmsave


def picture_key(target):
    m = re.fullmatch(r"graphics/pictures/(person|club|stadium)/(r-)?([0-9]{1,18})/([a-z]+)",
                     target.replace("\\", "/").lower().strip("/"))
    if not m:
        return None
    entity, regen, uid, role = m.groups()
    if entity == "person" and role in ("portrait", "icon"):
        return ("player", uid), 1 if role == "portrait" else 3
    if regen:
        return None
    if entity == "club" and role in ("logo", "stadium"):
        return ("crest" if role == "logo" else "clubGround", uid), 1
    if entity == "stadium" and role in ("stadium", "picture", "background"):
        return ("stadium", uid), 1 if role != "background" else 2
    return None


def mappings(xml, wanted):
    # Never expand DTDs or collect the entire face pack into an XML tree.
    parser = expat.ParserCreate()
    rows = []

    def block(*_):
        raise ValueError("DTD")

    def start(tag, attr):
        if tag != "record" or "from" not in attr or "to" not in attr:
            return
        row = picture_key(attr["to"])
        if not row or row[0] not in wanted:
            return
        name = attr["from"].replace("\\", "/")
        if (not name or len(name) > 240 or name.startswith("/") or ":" in name
                or any(piece in ("", ".", "..") for piece in name.split("/"))):
            return
        if len(rows) >= 4096:
            raise ValueError("Zu viele Zuordnungen")
        rows.append((*row, name))

    parser.StartDoctypeDeclHandler = block
    parser.StartElementHandler = start
    if xml.stat().st_size > 160 * 1024 * 1024:
        raise ValueError("Konfiguration zu gross")
    with xml.open("rb") as file:
        parser.ParseFile(file)
    return rows


def photo(path):
    if not 12 <= path.stat().st_size <= MAX_BYTES:
        raise ValueError("Bildgrösse")
    data = path.read_bytes()
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "png", data
    if data.startswith(b"\xff\xd8\xff"):
        return "jpeg", data
    if data.startswith(b"RIFF") and data[8:12] == b"WEBP":
        return "webp", data
    raise ValueError("Bildformat")


def find_pictures(graphics, wanted, custom):
    choices = defaultdict(lambda: defaultdict(set))
    errors = 0

    def offer(base, filename, key, priority):
        source = base / filename
        paths = [source] if source.suffix.lower() in FORMATS else [Path(str(source) + ext) for ext in FORMATS]
        for path in paths:
            try:
                if path.is_file() and not path.is_symlink() and path.resolve().is_relative_to(base.resolve()):
                    choices[key][priority].add(path.resolve())
            except (OSError, ValueError):
                continue

    for directory, dirs, files in os.walk(graphics, followlinks=False):
        base = Path(directory)
        dirs[:] = [d for d in dirs if not d.startswith(".") and not (base / d).is_symlink()]
        xml = next((base / f for f in files if f.lower() == "config.xml"), None)
        if xml:
            if xml.is_symlink():
                continue
            try:
                for key, priority, filename in mappings(xml, wanted):
                    offer(base, filename, key, priority)
            except (OSError, ValueError, LookupError, expat.ExpatError):
                errors += 1
            continue
        # Without a config, bare numbers are only meaningful within a typed folder.
        group = base.name.lower()
        for key in wanted:
            kind, uid = key
            if kind == "player" and group in ("faces", "portraits", "players"):
                for name in (uid, "face_" + uid):
                    offer(base, name, key, 2)
            elif kind == "crest" and group in ("clubs", "logos", "crests"):
                for name in (uid, "TCM1_" + uid):
                    offer(base, name, key, 2)
            elif kind == "stadium" and group in ("stadiums", "stadien", "stadia", "stadium"):
                for name in (uid, "stadium_" + uid):
                    offer(base, name, key, 2)

    for key in wanted:
        folder = {"stadium": "Stadien", "player": "Spieler", "crest": "Wappen"}.get(key[0])
        if folder:
            offer(custom / folder, key[1], key, 0)
    matched, conflicts = {}, set()
    for key, ranks in choices.items():
        candidates = ranks[min(ranks)]
        if len(candidates) == 1:
            matched[key] = next(iter(candidates))
        else:
            conflicts.add(key)
    return matched, conflicts, errors


def read_squads(reader, path):
    before = path.stat()
    if path.is_symlink() or not path.is_file() or not 0 < before.st_size <= 512 * 1024 * 1024:
        raise ValueError("Ungeeignete Speicherdatei")
    with reader.open(path, strict=True) as save:
        info = save.info
        if (info.game != "FM27" or not info.career_id or not info.game_date
                or sum(s.decompressed_size for s in info.sections) > 2_500_000_000):
            raise ValueError("Spielwelt nicht eindeutig lesbar")
        managed = {m.club_uid for m in save.managed_clubs()}
        clubs = [c for c in save.clubs() if c.uid in managed and c.unique_id is not None and c.teams]
        if not clubs:
            raise ValueError("Kein betreuter Verein mit FM-Kennung gefunden")
        players = save.players()
        try:
            grounds = save.stadiums()
            matches = save.fixtures()
        except Exception:
            grounds, matches = [], []
        result = []
        for club in clubs:
            first = next((t.team_id for t in club.teams if t.slot == 0), club.teams[0].team_id)
            teams = {t.team_id for t in club.teams}
            roster = [p for p in players if p.club_uid == club.uid or p.team_id in teams
                      or p.loan_parent_club_uid == club.uid]
            roster.sort(key=lambda p: (p.team_id != first, p.name or ""))
            people = [(str(p.unique_id) if p.unique_id is not None else "", p.name or "–", p.team_id == first)
                      for p in roster]
            home = {str(g.uid): (g.name or "", g.total_capacity) for g in grounds
                    if club.uid in (g.home_club_uids or ())}
            venues = dict.fromkeys(home)
            hosts = defaultdict(set)
            for m in matches:
                if first in (m.home_team_id, m.away_team_id) and m.stadium_uid is not None:
                    venues.setdefault(str(m.stadium_uid), m.stadium_name or m.home_club_name or "")
                    if m.home_club_name:
                        hosts[str(m.stadium_uid)].add(m.home_club_name)
            result.append(dict(club=str(club.unique_id), world=str(info.career_id), name=club.name,
                               game=info.game, build=info.build, day=info.game_date.isoformat(),
                               players=people, home=home, venues=venues, hosts=hosts))
    after = path.stat()
    if (before.st_size, before.st_mtime_ns) != (after.st_size, after.st_mtime_ns):
        raise ValueError("Spielstand wurde während des Lesens geändert")
    return result


def targets(squad):
    yield "crest", squad["club"]
    yield "clubGround", squad["club"]
    for uid in squad["venues"]:
        yield "stadium", uid
    for uid, _, _ in squad["players"]:
        if uid:
            yield "player", uid


def atomic(path, chunks):
    with NamedTemporaryFile(dir=path.parent, delete=False) as file:
        try:
            for block in chunks:
                file.write(block)
            file.flush()
            os.replace(file.name, path)
        finally:
            Path(file.name).unlink(missing_ok=True)


STYLE = """
body{font:16px system-ui;margin:auto;max-width:1100px;padding:20px;background:#f8f5ec;color:#13243c}
header{border-block:4px double;display:flex;flex-wrap:wrap;align-items:center;gap:20px;padding:16px 0}
header img{width:85px}h1,h2{font-family:Georgia,serif}h1{font-size:clamp(28px,5vw,50px);margin:0}
h2{margin-top:32px}small{color:#596476}p{line-height:1.5}b{letter-spacing:.12em;font-size:13px}
section{display:grid;gap:10px;grid-template-columns:repeat(auto-fill,minmax(148px,1fr))}
article{display:grid;gap:6px;padding:9px;background:#fff;border:1px solid #dbd6cb;overflow-wrap:anywhere}
article img,article span{background:#ecebe6;aspect-ratio:1;width:100%;object-fit:contain}
article span{display:grid;place-items:center;font-size:13px}.ground img{width:min(100%,580px)}
.ground{min-width:0;overflow-wrap:anywhere;margin-bottom:18px}.ground p{margin:6px 0;font-weight:bold}
.ground a{color:inherit}summary{padding:16px 0;cursor:pointer;font-weight:bold}
.away{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,310px),1fr));gap:16px}
.away img{aspect-ratio:1.85;object-fit:cover}
"""


def catalogue(base):
    try:
        rows = json.loads((base / "runtime/fm-stadiums.json").read_text("utf-8"))
        return {row["id"]: row for row in rows if re.fullmatch(r"[a-z0-9-]+", row["slug"])}
    except (OSError, ValueError, KeyError, TypeError):
        return {}


def ground_preview(squad, uid, entry, base):
    """The library is already in Ovateo. Keep its attribution and never re-upload it as a personal image."""
    if not entry or squad["game"] != "FM27":
        return None
    teams = entry["teams"]
    if uid in squad["home"]:
        if squad["club"] not in teams:
            return None
    elif not squad.get("hosts", {}).get(uid, set()).intersection(teams.values()):
        return None
    path = base / "stadia" / (entry["slug"] + ".jpg")
    if path.is_symlink() or not path.is_file():
        return None
    try:
        kind, data = photo(path)
    except (OSError, ValueError):
        return None
    if not entry["link"].startswith(("https://creativecommons.org/", "https://commons.wikimedia.org/")):
        return None
    source = "https://commons.wikimedia.org/wiki/File:" + quote(entry["file"].replace(" ", "_"), safe="")
    name = entry["stadium"]
    credit = (f'<small><a rel="noreferrer" href="{source}">{escape(entry["file"])}</a>'
              f' · {escape(entry["credit"])} · <a rel="license noreferrer" href="{escape(entry["link"])}">'
              f'{escape(entry["license"])}</a> · Wikimedia Commons · verkleinert</small>')
    content = (f'<img loading="lazy" alt="{escape(name)}" src="data:image/{kind};base64,'
               + base64.b64encode(data).decode() + '">')
    return name, content, credit


def export(squad, output, index, conflicts, library=None):
    club, home = squad["club"], squad["home"]
    records, blocks = [], []
    sizes = Counter()
    total = 0
    counts = Counter(uid for uid, _, _ in squad["players"])
    missing, ambiguous = 0, 0

    def picture(kind, uid, name):
        nonlocal total, ambiguous
        key = kind, uid
        if key in conflicts or (kind == "player" and counts[uid] > 1):
            ambiguous += 1
            return ""
        path = index.get(key)
        if not path and kind == "stadium" and len(home) == 1 and uid in home:
            path = index.get(("clubGround", club))
        if not uid or not path or sizes[kind] >= {"player": 120, "crest": 1, "stadium": 65}[kind]:
            return ""
        try:
            mime, data = photo(path)
        except (OSError, ValueError):
            return ""
        if total + len(data) > MAX_PACK:
            return ""
        total += len(data)
        sizes[kind] += 1
        records.append(dict(kind=kind, id=uid, size=len(data)))
        blocks.append(data)
        return ('<img alt="' + escape(name) + '" src="data:image/' + mime
                + ';base64,' + base64.b64encode(data).decode() + '">')

    title = escape(squad["name"])
    crest = picture("crest", club, squad["name"])
    grounds = []
    library_count = 0
    for uid, place in squad["venues"].items():
        label = home[uid][0] if uid in home else place
        image = picture("stadium", uid, label or uid)
        credit = ""
        if not image and library:
            match = ground_preview(squad, uid, library.get(uid), Path(__file__).resolve().parent)
            if match:
                label, image, credit = match
                library_count += 1
        if image or uid in home:
            capacity = f' · {home[uid][1]:,} Plätze'.replace(",", " ") if uid in home and home[uid][1] else ""
            grounds.append('<div class="ground">' + image + "<p>" + escape(label or "Heimstadion")
                           + " · #" + escape(uid) + capacity + ("" if image else " · Kein Foto im Paket")
                           + "</p>" + credit + "</div>")
        elif uid not in home:
            grounds.append('<div class="ground"><p>' + escape(label or "Spielort") + ' · #' + escape(uid)
                           + " · Kein Foto im Paket</p></div>")
    cards = {True: [], False: []}
    first = 0
    for uid, name, is_first in squad["players"]:
        image = picture("player", uid, name)
        if not image:
            missing += 1
        elif is_first:
            first += 1
        cards[is_first].append('<article>' + (image or '<span>Kein Bild</span>') + '<strong>' + escape(name)
                               + '</strong><small>FM · ' + escape(uid or "–") + '</small></article>')
    header = {k: squad[k] for k in ("world", "club", "game", "day")}
    header.update(format="ovateo.fm-pictures/1", pictures=records)
    prefix = json.dumps(header, separators=(",", ":"), allow_nan=False).encode() + b"\n"
    if len(prefix) > 32768:
        raise ValueError("Bildindex zu gross")
    slug = re.sub(r"[^\w .-]+", "", squad["name"]).strip(" .")[:54] or "Verein"
    identifier = sha256(squad["world"].encode()).hexdigest()[:8]
    folder = output / f"{slug} - {club} - {identifier}"
    folder.mkdir(exist_ok=True)
    if folder.is_symlink():
        raise ValueError("Ungeeigneter Ausgabeordner")
    atomic(folder / "Bilder.ovateobilder", [prefix, *blocks])
    report = (f'{sizes["player"]} von {len(squad["players"])} Spielerbildern · '
              f'{first} von {len(cards[True])} in der ersten Mannschaft · '
              f'{sizes["crest"]} Wappen · {sizes["stadium"] + library_count} von {len(squad["venues"])} Stadionfotos')
    html = f"""<!doctype html><html lang="de"><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; base-uri 'none'">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>{title} · Private Bildvorschau</title><style>{STYLE}</style>
<b>OVATEO &nbsp; / &nbsp; MEIN VEREINSHEFT &nbsp; · &nbsp; LOKAL AUF DIESEM MAC</b>
<header>{crest}<div><h1>{title}</h1><small>FM27 · {escape(squad['day'])} · Vereins-ID {escape(club)}</small></div></header>
<p>{report}</p><small>Zuordnung nach FM-Kennung. {missing} Spieler ohne Treffer. {ambiguous} mehrdeutige Zuordnungen ausgelassen.
Nur für deine private Vorschau. Vor einer Veröffentlichung die Bildrechte prüfen.</small>
<h2>Stadion</h2>{''.join(grounds[:len(home)]) or '<p>Kein eindeutiger Heimspielort verfügbar.</p>'}
<details><summary>Weitere Spielorte · {len(grounds) - len(home)}</summary>
<div class="away">{''.join(grounds[len(home):])}</div></details>
<small>{library_count} Fotos stammen aus dem Ovateo-Stadionpaket. Sie erscheinen automatisch im Vereinsheft und benötigen keinen Upload.</small>
<h2>Erste Mannschaft</h2><section>{''.join(cards[True])}</section>
<h2>Weitere Spieler und Leihen</h2><section>{''.join(cards[False])}</section></html>"""
    atomic(folder / "Vorschau.html", [html.encode()])
    print(squad["name"], "·", report, "·", ambiguous, "mehrdeutig")
    return folder


def main():
    parser = argparse.ArgumentParser(description="FM27-Bilder auf diesem Mac zuordnen")
    parser.add_argument("--fm-home", type=Path, default=ROOT / "Sports Interactive/Football Manager 27")
    parser.add_argument("--output", type=Path, default=ROOT / "Ovateo/Vereinsheft")
    parser.add_argument("saves", type=Path, nargs="*")
    args = parser.parse_args()
    os.umask(0o077)
    reader = load_reader()
    base, output = args.fm_home, args.output
    sources = args.saves or [p for p in (base / "games").glob("*.fm")
                             if not re.search(r"backup|autosave|\(v\d+\)$", p.stem, re.I)]
    if not sources:
        raise SystemExit("Keine Hauptspielstände gefunden. Bitte eine .fm-Datei angeben.")
    for folder in ["Stadien", "Wappen", "Spieler"]:
        (output / folder).mkdir(parents=True, exist_ok=True)
    squads = {}
    for num, path in enumerate(sorted(sources, key=lambda p: p.stat().st_mtime, reverse=True), 1):
        print(f"Spielstand {num} / {len(sources)} wird lokal gelesen …", flush=True)
        try:
            for squad in read_squads(reader, path):
                squads.setdefault((squad["world"], squad["club"]), squad)
        except Exception as error:
            print("Spielstand übersprungen.", type(error).__name__)
    if not squads:
        raise SystemExit("Keine eindeutige FM27-Karriere. Vorhandene Dateien bleiben erhalten.")
    wanted = {k for squad in squads.values() for k in targets(squad)}
    print("Grafikpakete werden durchsucht …", flush=True)
    index, conflicts, errors = find_pictures(base / "graphics", wanted, output)
    if errors:
        print(errors, "Konfigurationsdateien übersprungen.")
    library = catalogue(Path(__file__).resolve().parent)
    for squad in squads.values():
        export(squad, output, index, conflicts, library)
    print("Lokal gespeichert in", output)


if __name__ == "__main__":
    main()
