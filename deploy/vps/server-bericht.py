#!/usr/bin/env python3
"""Bericht über den Server für den Admin-Bereich (A-11). Läuft jede Minute über systemd, siehe README.md.

Das Skript schreibt eine JSON-Datei, die API liest sie nur. So braucht die Anwendung keinen Zugriff auf Docker oder das
Betriebssystem. Format: packages/core/src/server-report.ts. Fällt eine Messung aus, bleibt ihr Teil leer.
"""

import json
import os
import re
import shutil
import subprocess
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

ENV = os.environ
OUT = Path(ENV.get("BERICHT_ORDNER", "/var/lib/aera-bericht"))
# Bleibt beim Server: Messwerte zwischen zwei Läufen.
STATE = Path(ENV.get("ZUSTAND_ORDNER", "/var/lib/aera-bericht-zustand"))
DISK = ENV.get("PLATTE", "/")
PROC = Path(ENV.get("PROC_ORDNER", "/proc"))
CERTIFICATE = ENV.get("ZERTIFIKAT")
# Je Sicherung ein Ordner «JJJJMMTTThhmmssZ»; den Namen bekommt er erst, wenn sie gelungen ist.
BACKUPS = ENV.get("SICHERUNGEN")
NOW = datetime.now(timezone.utc).replace(microsecond=0)
ERRORS_MAX = 20
HISTORY_MAX = 48


def pairs(name):
    """«api=aera-api worker=aera-worker» als Paare."""
    return [item.split("=", 1) for item in ENV.get(name, "").split() if "=" in item]


def run(*command, timeout=20):
    return subprocess.run(command, capture_output=True, text=True, timeout=timeout, check=True).stdout


def attempt(what, measure, fallback=None):
    try:
        return measure()
    except Exception as err:  # Ein Teil, der ausfällt, hält die übrigen nicht auf.
        print(f"{what}: {type(err).__name__}: {err}", file=sys.stderr)
        return fallback


def iso(moment):
    return moment.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def parse(text):
    # Docker nennt Nanosekunden, die kennt Python erst spät.
    return datetime.fromisoformat(re.sub(r"\.\d+", "", text).replace("Z", "+00:00"))


def read_json(path, fallback):
    try:
        return json.loads(path.read_text())
    except (OSError, ValueError):
        return fallback


def write_json(path, value, mode):
    draft = path.with_suffix(".neu")
    draft.write_text(json.dumps(value, ensure_ascii=False))
    draft.chmod(mode)
    draft.replace(path)


def host(state):
    cpu = [int(n) for n in (PROC / "stat").read_text().split("\n", 1)[0].split()[1:9]]
    total, idle = sum(cpu), cpu[3] + cpu[4]
    before = state.get("cpu")
    state["cpu"] = [total, idle]
    percent = None
    if before and total > before[0]:
        percent = round(min(100, max(0, 100 * (1 - (idle - before[1]) / (total - before[0])))), 1)
    memory = {
        key: int(value.split()[0]) * 1024
        for key, value in (line.split(":", 1) for line in (PROC / "meminfo").read_text().splitlines())
    }
    uptime = float((PROC / "uptime").read_text().split()[0])
    disk = shutil.disk_usage(DISK)
    return {
        "started_at": iso(NOW - timedelta(seconds=int(uptime))),
        "cpus": os.cpu_count() or 1,
        "cpu_percent": percent,
        "memory_total": memory["MemTotal"],
        "memory_used": memory["MemTotal"] - memory["MemAvailable"],
        "disk_total": disk.total,
        "disk_used": disk.used,
        "disk_free": disk.free,
    }


SIZE = re.compile(r"([\d.]+)\s*([kKMGT]?)(i?)B")


def size(text):
    """«1.2GB» oder «310MiB» in Bytes."""
    number, unit, binary = SIZE.search(text).groups()
    return int(float(number) * (1024 if binary else 1000) ** " KMGT".index(unit.upper() or " "))


def usage():
    found = []
    for name, folder in pairs("ORDNER"):
        blocks = attempt(name, lambda: run("nice", "-n19", "du", "-sxB1", folder, timeout=900))
        if blocks:
            found.append({"name": name, "bytes": int(blocks.split()[0])})
    if pairs("CONTAINER"):
        # «Build Cache» gehört zu den Images: Beides entsteht beim Ausrollen.
        kinds = [json.loads(line) for line in run("docker", "system", "df", "--format", "{{json .}}", timeout=120).splitlines()]
        images = sum(size(kind["Size"]) for kind in kinds if kind["Type"] in ("Images", "Build Cache"))
        found.append({"name": "images", "bytes": images})
    return found


def services():
    containers = pairs("CONTAINER")
    found = []
    if containers:
        used = {}
        for line in run("docker", "stats", "--no-stream", "--format", "{{json .}}").splitlines():
            row = json.loads(line)
            used[row["Name"]] = (float(row["CPUPerc"].rstrip("%")), size(row["MemUsage"].split("/")[0]))
    for name, container in containers:
        entry = {"name": name, "running": False, "healthy": None, "restarts": 0, "started_at": None, "cpu_percent": None, "memory": None}
        found.append(entry)
        try:
            [info] = json.loads(run("docker", "inspect", "--type", "container", container))
        except subprocess.CalledProcessError:
            continue  # Den Container gibt es nicht: Der Dienst läuft nicht.
        now = info["State"]
        health = now.get("Health", {}).get("Status")
        entry["running"] = now["Running"] and not now.get("Restarting")
        # «starting» ist noch keine Störung.
        entry["healthy"] = None if health in (None, "none", "starting") else health == "healthy"
        entry["restarts"] = info.get("RestartCount", 0)
        if entry["running"]:
            entry["started_at"] = iso(parse(now["StartedAt"]))
            entry["cpu_percent"], entry["memory"] = used.get(container, (None, None))
    for name, unit in pairs("DIENSTE"):
        active = subprocess.run(["systemctl", "is-active", "--quiet", unit], timeout=20).returncode == 0
        found.append({"name": name, "running": active, "healthy": None, "restarts": 0, "started_at": None, "cpu_percent": None, "memory": None})
    return found


# Angaben zu Personen und Geheimnisse bleiben auf dem Server. Lieber zu viel schwärzen als zu wenig.
PRIVATE = [
    # Kennungen von Stripe wie req_… zuerst und ganz. Bliebe ein Teil stehen, zählte jede Wiederholung als eigener Fehler.
    (re.compile(r"\b[a-z]{2,8}_((test|live)_)?(?=[a-z]*[A-Z0-9])[A-Za-z0-9]{10,}"), "‹…›"),
    (re.compile(r"[\w.+-]+@[\w-]+(\.[\w-]+)+"), "‹E-Mail›"),
    (re.compile(r"\b[a-z][a-z0-9+.-]*://\S+", re.I), "‹Adresse›"),
    (re.compile(r"\"[^\"]*\"|'[^']*'|`[^`]*`|«[^»]*»|“[^”]*”"), "‹…›"),
    (re.compile(r"\b\d{1,3}(\.\d{1,3}){3}\b|\b[0-9a-f]{0,4}(:[0-9a-f]{0,4}){3,}", re.I), "‹IP›"),
    (re.compile(r"[\w+/=-]*\d[\w+/=-]{11,}|[\w+/=-]{24,}"), "‹…›"),
    (re.compile(r"\d{5,}"), "‹…›"),
]
WORD = re.compile(r"^[A-Za-z][\w.]{0,59}$")
PLAIN = re.compile(r"^(\s*⨯|\s*(\w*Error|FATAL|panic)\b)")


def clean(text):
    for pattern, instead in PRIVATE:
        text = pattern.sub(instead, text)
    return " ".join(text.split())


def error_text(line):
    """Art und erste Zeile eines Fehlers; None, wenn die Zeile keiner ist."""
    try:
        entry = json.loads(line)
    except ValueError:
        entry = None
    if not isinstance(entry, dict):
        return clean(line)[:200] if PLAIN.match(line) else None
    level = entry.get("level")
    if not isinstance(level, (int, float)) or level < 50:
        return None
    err = entry.get("err") if isinstance(entry.get("err"), dict) else {}
    # Art, Code und Warteschlange sind feste Wörter aus dem Code; die Meldung kann alles enthalten.
    fixed = [str(value) for value in (entry.get("queue"), err.get("type"), err.get("code")) if value and WORD.match(str(value))]
    message = next(iter(str(err.get("message") or "").strip().splitlines()), "")
    parts = [str(entry.get("msg") or "") if entry.get("msg") != err.get("message") else "", message]
    return ": ".join(filter(None, [" ".join(fixed), *map(clean, parts)]))[:200] or "Fehler"


def errors(state):
    since = state.get("logs_until") or iso(NOW - timedelta(hours=1))
    known = {(e["service"], e["text"]): e for e in state.get("errors", []) if parse(e["at"]) > NOW - timedelta(days=7)}
    for name, container in pairs("CONTAINER"):
        def read():
            # Docker trennt beide Ausgaben; Fehler stehen je nach Dienst in der einen oder der anderen.
            done = subprocess.run(
                ["docker", "logs", "--timestamps", "--since", since, "--until", iso(NOW), container],
                stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, errors="replace", timeout=30, check=True,
            )
            return done.stdout.splitlines()

        for line in attempt(f"Log von {name}", read, []):
            moment, _, rest = line.partition(" ")
            text = error_text(rest)
            if not text:
                continue
            entry = known.setdefault((name, text), {"service": name, "text": text, "count": 0, "at": iso(NOW)})
            entry["count"] += 1
            entry["at"] = attempt("Zeit", lambda: iso(parse(moment)), iso(NOW))
    state["logs_until"] = iso(NOW)
    state["errors"] = sorted(known.values(), key=lambda e: e["at"], reverse=True)[:ERRORS_MAX]
    return state["errors"]


def history(state, now):
    """Schnitt je Stunde. Die laufende Stunde zählt mit."""
    if now["cpu_percent"] is not None:
        hour = iso(NOW.replace(minute=0, second=0))
        hours = state.setdefault("history", [])
        if not hours or hours[-1]["at"] != hour:
            hours.append({"at": hour, "n": 0, "cpu": 0, "memory": 0, "disk": 0})
        last = hours[-1]
        last["n"] += 1
        last["cpu"] += now["cpu_percent"]
        last["memory"] += 100 * now["memory_used"] / now["memory_total"]
        # Wie bei df: Reservierter Platz zählt nicht als frei.
        last["disk"] += 100 * (1 - now["disk_free"] / now["disk_total"])
        del hours[:-HISTORY_MAX]
    return [
        {"at": h["at"], **{f"{key}_percent": round(h[key] / h["n"], 1) for key in ("cpu", "memory", "disk")}}
        for h in state.get("history", [])
    ]


def last_run(state, unit):
    """Ende und Ergebnis des letzten Laufs. systemd vergisst beides beim Neustart, darum merkt es sich der Zustand."""
    if not unit:
        return None
    text = run("systemctl", "show", unit, "--timestamp=unix", "--property=Result,ExecMainStatus,ExecMainExitTimestamp")
    shown = dict(line.split("=", 1) for line in text.splitlines())
    ended = shown.get("ExecMainExitTimestamp", "").lstrip("@")
    runs = state.setdefault("runs", {})
    if ended.isdigit() and int(ended):
        ok = shown["Result"] == "success" and shown["ExecMainStatus"] == "0"
        runs[unit] = {"at": iso(datetime.fromtimestamp(int(ended), timezone.utc)), "ok": ok}
    return runs.get(unit)


def backup(state):
    """Jüngste gelungene Sicherung; scheiterte danach ein Lauf, zählt der."""
    done = None
    if BACKUPS:
        names = sorted(p.name for p in Path(BACKUPS).iterdir() if re.fullmatch(r"\d{8}T\d{6}Z", p.name))
        if names:
            folder = Path(BACKUPS, names[-1])
            made = datetime.strptime(names[-1], "%Y%m%dT%H%M%SZ").replace(tzinfo=timezone.utc)
            media = any((folder / part).exists() for part in ("medien", "bilder.tar.gz"))
            done = {"at": iso(made), "ok": True, "media": media}
    last = attempt("Lauf der Sicherung", lambda: last_run(state, ENV.get("SICHERUNG_DIENST")))
    if last and not last["ok"] and (not done or last["at"] > done["at"]):
        return {**last, "media": False}
    return done


def release():
    """Die Fassung steht im Namen des Images, zum Beispiel aera-app:ba9deb5."""
    name = ENV.get("IMAGE")
    api = dict(pairs("CONTAINER")).get("api")
    if not name or not api:
        return None
    [info] = json.loads(run("docker", "inspect", "--type", "container", api))
    [image] = json.loads(run("docker", "inspect", "--type", "image", info["Image"]))
    for tag in image.get("RepoTags") or []:
        repository, _, commit = tag.rpartition(":")
        if repository == name and re.fullmatch(r"[0-9a-f]{7,40}", commit):
            return {"at": iso(parse(info["Created"])), "commit": commit}
    return None


def certificate():
    if not CERTIFICATE:
        return None
    text = run("openssl", "x509", "-enddate", "-noout", "-in", CERTIFICATE).strip().split("=", 1)[1]
    return iso(datetime.strptime(text, "%b %d %H:%M:%S %Y %Z").replace(tzinfo=timezone.utc))


def main():
    for folder, mode in ((OUT, 0o755), (STATE, 0o700)):
        folder.mkdir(parents=True, exist_ok=True)
        folder.chmod(mode)
    state = read_json(STATE / "zustand.json", {})
    now = host(state)
    report = {
        "version": 1,
        "at": iso(NOW),
        "host": now,
        "usage": state.get("usage", []),
        "services": attempt("Dienste", services),
        "backup": attempt("Sicherung", lambda: backup(state)),
        "cron": attempt("Cron", lambda: last_run(state, ENV.get("CRON_DIENST"))),
        "release": attempt("Fassung", release),
        "certificate_expires_at": attempt("Zertifikat", certificate),
        "errors": errors(state),
        "history": history(state, now),
    }
    write_json(STATE / "zustand.json", state, 0o600)
    write_json(OUT / "server.json", report, 0o644)

    # Erst nach dem Bericht: Ordner zu messen dauert, und einmal je Stunde genügt. Der nächste Bericht nennt es.
    hour = iso(NOW)[:13]
    if state.get("usage_hour") != hour:
        measured = attempt("Belegter Platz", usage)
        if measured is not None:
            write_json(STATE / "zustand.json", {**state, "usage": measured, "usage_hour": hour}, 0o600)


if __name__ == "__main__":
    main()
