"""Only public, explicitly selected fields are returned. No save names or game paths."""
import json
from collections import defaultdict
import fmsave


def fields(**kw):
    return {k: v for k, v in kw.items() if v is not None}


def uid(n):
    return str(n) if n is not None else None


def ground_name(name, number):
    return name or (f"#{number}" if number is not None else None)


def date(d):
    return d.isoformat() if d else None


def season_details(row, requested):
    # Optional FM27 season counters. Older builds can omit a field entirely.
    values = {}
    for key, attr in (
        ("shots", "shots"), ("onTarget", "shots_on_target"), ("passes", "passes_attempted"),
        ("completed", "passes_completed"), ("keyPasses", "key_passes"),
        ("interceptions", "interceptions"), ("tacklesWon", "tackles_completed"),
        ("cleanSheets", "clean_sheets"), ("playerOfMatch", "player_of_the_match"),
        ("sprints", "high_intensity_sprints"), ("yellowCards", "yellow_cards"), ("redCards", "red_cards"),
    ):
        n = getattr(row, attr, None)
        if type(n) is int and 0 <= n <= 1_000_000:
            values[key] = n
    for key, attr in (("expectedGoals", "expected_goals"), ("expectedAssists", "expected_assists"),
                      ("distanceKm", "distance_km")):
        n = getattr(row, attr, None)
        if type(n) in (float, int) and 0 <= n <= 1_000_000:
            values[key] = round(n, 2)
    if requested is not None:
        values = {k: v for k, v in values.items() if k in requested}
    for part, total in (("completed", "passes"), ("onTarget", "shots")):
        if part in values and values[part] > values.get(total, -1):
            del values[part]
    return values


def extract(save, season_fields=None):
    info = save.info
    if info.build not in supported.split(",") or info.game not in ("FM26", "FM27"):
        return {"error": "build"}
    if not info.game_date or "game_db" not in info.section_schemas:
        return {"error": "schema"}
    if sum(s.decompressed_size for s in info.sections) > 2_500_000_000:
        return {"error": "size"}
    coverage = {}
    def read(key, fn):
        try:
            result = fn()
            coverage[key] = "partial" if info.game == "FM27" or not info.known_build else "read"
            if not result:
                coverage[key] = "missing"
            return result
        except Exception:
            coverage[key] = "missing"
            return []
    def optional(fn):
        try:
            return fn()
        except Exception:
            return []
    managed = {m.club_uid: m.manager_name for m in optional(save.managed_clubs)}
    clubs = save.clubs()
    # The catalogue stays inside the browser. Only chosen clubs are read into the packet.
    ordered = list(dict.fromkeys(map(int,wanted.split(",")))) if wanted else list(managed)
    selected = set(ordered)
    if not selected:
        return {"catalogue": [[str(c.uid), c.name] for c in clubs if c.teams]}
    catalogue = {c.uid:c for c in clubs if c.uid in selected and c.teams}
    tracked = [catalogue[k] for k in ordered if k in catalogue]
    if not tracked:
        return {"error": "schema"}
    update(37)
    t_ids = {t.team_id for c in tracked for t in c.teams}
    roster = [p for p in save.players() if p.club_uid in selected or p.team_id in t_ids or p.loan_parent_club_uid in selected]
    ids = {p.uid for p in roster}
    public = ("pace", "finishing", "passing", "dribbling", "tackling", "stamina", "leadership", "strength", "heading", "reflexes")
    # A typed row is an expected return, not the day of injury. Avoid private diagnoses.
    expected = {}
    for row in optional(lambda: save.injuries()):
        if row.player_uid in ids and row.kind.value == 'typed' and row.date and row.date > info.game_date:
            expected[row.player_uid] = max(expected.get(row.player_uid,row.date),row.date)
    def availability(p):
        bans = [s for s in (p.suspensions or ()) if s.issued_date <= info.game_date]
        notes = []
        if bans:
            notes.append("Sperre · " + str(max(s.issued_date for s in bans)))
        if p.uid in expected:
            notes.append("Voraussichtliche Rückkehr · " + str(expected[p.uid]))
        return " · ".join(notes) or None
    players = [fields(id=uid(p.uid), identity=uid(p.unique_id), status=availability(p), name=p.name or f"#{p.uid}", born=date(p.birth_date), club=uid(p.team_club_uid or p.club_uid),
                      team=uid(p.team_id), position=", ".join(map(str,p.natural_positions)), height=p.height_cm,
                      group=("Profis" if p.team_slot == 0 else uid(p.team_slot)), loan=p.loan_parent_club_name if p.on_loan else None,
                      value=p.transfer_value, contract=date(p.contract.end) if p.contract else None,
                      wage=p.contract.wage if p.contract else None,
                      attributes={k:getattr(p.attributes,k) for k in public if 1 <= (getattr(p.attributes,k,None) or 0) <= 20}) for p in roster]
    coverage["players"] = "partial" if players else "missing"
    coverage["clubs"] = "partial"
    update(51)
    stats = [fields(player=uid(s.player_uid), team=uid(s.team_id), kind=s.kind.value, minutes=s.minutes, goals=s.goals,
                    assists=s.assists, appearances=s.starts+s.substitute_appearances, starts=s.starts, rating=s.average_rating,
                    **(season_details(s, season_fields) if info.game == "FM27" else {}))
             for s in read("stats", save.player_season_stats) if s.player_uid in ids and s.team_id is not None and not s.kind.value.startswith("calendar")]
    update(63)
    tables = [fields(competitionId=uid(t.competition_id),competition=t.competition_name or f"#{t.competition_id}", team=uid(r.team_id), name=r.club_name or f"#{r.team_id}",
                    position=r.position, played=r.played, points=r.points, won=r.won, drawn=r.drawn, lost=r.lost,
                    against=r.goals_against, **{"for":r.goals_for}) for t in read("tables",save.league_tables)
                    if any(r.team_id in t_ids for r in t.rows) for r in t.rows]
    past = [fields(player=uid(s.player_uid),team=uid(s.team_id),year=s.season_year,kind=s.kind.value,
                   appearances=s.starts+s.substitute_appearances,minutes=s.minutes,goals=s.goals,
                   assists=s.assists,rating=s.average_rating)
            for s in optional(save.player_season_history) if s.player_uid in ids and s.team_id is not None
            and s.kind.value=="league" and 1800<=s.season_year<=info.game_date.year]
    if len(past)>12000:
        past=sorted(past,key=lambda s:s["year"])[-12000:]
    coverage["history"]="partial" if past else "missing"
    matches = {}
    season_years = []
    team_stats = defaultdict(dict)
    kickoff = {}
    lookup = defaultdict(list)
    for m in read("matches",save.fixtures):
        if not m.date or not {m.home_team_id,m.away_team_id} & t_ids:
            continue
        key = f"{m.date}-{m.competition_id}-{m.home_team_id}-{m.away_team_id}"
        if key in matches:
            continue
        done = m.played and m.date <= info.game_date
        if m.date <= info.game_date and m.season_start_year and m.season_start_year<=info.game_date.year:
            season_years.append(m.season_start_year)
        kickoff[key]=m.kick_off_time
        matches[key] = fields(id=key, day=date(m.date), competition=m.competition_name or f"#{m.competition_id}",
                        home=m.home_club_name or f"#{m.home_team_id}", away=m.away_club_name or f"#{m.away_team_id}",
                        stage=m.round.label.name.replace("_"," ").title() if m.round and m.round.label.value!=-1 else None,
                        competitionId=uid(m.competition_id), homeId=uid(m.home_team_id), awayId=uid(m.away_team_id),
                        stadium=ground_name(m.stadium_name, getattr(m, "stadium_uid", None)),
                        stadiumId=uid(getattr(m, "stadium_uid", None)),
                        homeGoals=m.home_goals if done else None, awayGoals=m.away_goals if done else None, performances=[],events=[])
        for side in (m.home_team_id,m.away_team_id):
            lookup[m.date,m.competition_id,side].append(key)
    update(78)
    if matches:
        for row in optional(save.team_match_stats):
            key=f"{row.date}-{row.competition_id}-{row.home_team_id}-{row.away_team_id}"
            if key in matches and row.date <= info.game_date and (not kickoff[key] or kickoff[key]==row.kick_off_time):
                team_stats[key][row.is_home]=row
        for key,rows in team_stats.items():
            if len(rows)==2 and "homeGoals" in matches[key]:
                item = matches[key]
                for field, attr, limit in (
                    ("shots", "shots", 250), ("onTarget", "shots_on_target", 250),
                    ("possession", "possession_percent", 100), ("corners", "corners", 100),
                    ("fouls", "fouls_made", 200), ("yellowCards", "yellow_cards", 40),
                    ("redCards", "red_cards", 20), ("passes", "passes_attempted", 5000),
                    ("completed", "passes_completed", 5000),
                ):
                    pair = [getattr(rows[i], attr, None) for i in (True, False)]
                    if all(type(v) is int and 0 <= v <= limit for v in pair):
                        if field != "possession" or sum(pair) == 100:
                            item[field] = pair
                for part, total in (("completed", "passes"), ("onTarget", "shots")):
                    if part in item and (total not in item or any(a > b for a,b in zip(item[part],item[total]))):
                        del item[part]
                if min(r.expected_goals for r in rows.values())>=0:
                    matches[key]["xg"]=[round(rows[i].expected_goals,2) for i in (True,False)]
        for s in read("performances",save.player_match_stats):
            if s.player_uid not in ids or not s.has_stats or not s.stats_in_range or s.date>info.game_date:
                continue
            keys=lookup[s.date,s.competition_id,s.opponent_team_id]
            if len(keys)!=1:
                continue
            item=matches[keys[0]]
            if "homeGoals" not in item or any(p["player"]==uid(s.player_uid) for p in item["performances"]):
                continue
            if s.entered_at_minute is None and s.minutes:
                item["events"].append(dict(type="start",player=uid(s.player_uid)))
            for kind,number in (("goal",s.goals),("assist",s.assists)):
                if number and number>0:
                    item["events"].extend(dict(type=kind,player=uid(s.player_uid)) for _ in range(number))
            item["performances"].append(fields(player=uid(s.player_uid),minutes=s.minutes,goals=s.goals,assists=s.assists,rating=s.rating))
            for kind,minute in (("in",s.entered_at_minute),("out",s.left_at_minute)):
                if minute is not None:
                    item["events"].append(dict(type=kind,player=uid(s.player_uid),minute=minute))
        coverage.pop("performances",None)
        coverage["matches"]="partial"
    stadiums=defaultdict(list)
    for stadium in optional(save.stadiums):
        for club_uid in stadium.home_club_uids or ():
            if club_uid in selected:
                stadiums[club_uid].append(stadium)
    def ground_fields(c):
        grounds = stadiums[c.uid]
        if len(grounds) != 1:
            return fields(stadium=", ".join(g.name for g in grounds if g.name)[:140] or None)
        g = grounds[0]
        capacity = g.total_capacity or 0
        seats = getattr(g, "seated_capacity", 0) or 0
        length = (getattr(g, "pitch_length_dm", 0) or 0) / 10
        width = (getattr(g, "pitch_width_dm", 0) or 0) / 10
        built = getattr(g, "built_date", None)
        rebuilt = getattr(g, "rebuilt_date", None)
        def year(d):
            return d.year if d and 1800 <= d.year and d <= info.game_date else None
        return fields(stadium=ground_name(g.name, g.uid), stadiumId=uid(g.uid),
                      seats=seats if 1 <= seats <= min(capacity, 500000) else None,
                      pitchMetres=[length,width] if 90 <= length <= 120 and 45 <= width <= 90 else None,
                      builtYear=year(built), rebuiltYear=year(rebuilt) if not built or (rebuilt and rebuilt >= built) else None,
                      stadiumCapacity=capacity if 1 <= capacity <= 500000 else None)
    staff=defaultdict(list)
    for member in optional(save.staff):
        if member.club_uid in selected and member.name:
            job = member.job.label if member.job else None
            suffix = " · " + job.name.replace("_"," ").title() if job and job.value != -1 else ""
            staff[member.club_uid].append(member.name + suffix)
    def staff_list(club_uid):
        # Keep whole records, including people without a known role.
        lines = []
        size = 0
        for line in staff[club_uid]:
            if size + len(line) > 12000:
                coverage["clubs"] = "partial"
                break
            lines.append(line)
            size += len(line) + 1
        return "\n".join(lines) or None
    main=tracked[0]
    first=next((t for t in main.teams if t.slot==0),main.teams[0])
    finance = [fields(month=date(f.month),budget=f.transfer_budget_remaining,balance=f.balance,income=f.total_income,expenses=f.total_expenditure)
               for f in read("finances",save.finances) if f.club_uid==main.uid and f.month<=info.game_date]
    for k,rows in (("tables",tables),("matches",matches),("stats",stats),("finances",finance)):
        if not rows:
            coverage[k]="missing"
    # The current adapter exposes bids and negotiation phases. They provide
    # no evidence of registration, payment or a completed transfer.
    coverage["transfers"]="missing"
    update(92)
    return {"packet":fields(format="ovateo.fm/1",game=info.game,build=info.build,
            schema=".".join(str(info.section_schemas.get(k,0)) for k in ("game_info","game_db","humans","save_game_summary","transfer_man")),
            parser="fmsave/0.25.0",world=uid(info.career_id) or "unconfirmed",day=date(info.game_date),season=str(max(season_years,default=info.game_date.year)),
            manager=managed.get(main.uid),club=uid(main.uid),team=uid(first.team_id),
            league=next((r["competition"] for r in tables if r["team"]==uid(first.team_id)),None),
            players=players,stats=stats,history=past,tables=tables,matches=list(matches.values()),finances=finance,
            clubs=[fields(id=uid(c.uid),identity=uid(getattr(c,"unique_id",None)),name=c.name,**ground_fields(c),
                         staff=staff_list(c.uid)) for c in tracked],coverage=coverage),
            "managers":[[str(c.uid),c.name,managed.get(c.uid)] for c in tracked],
            "catalogue":[[str(c.uid),c.name] for c in clubs if c.teams]}


with fmsave.open("/input/save.fm",strict=True) as source:
    # Older web workers know only the base counters. The bundled Mac reader calls extract directly.
    requested = set(globals().get("season_fields", "").split(","))
    result = json.dumps(extract(source, requested),allow_nan=False)
result
