/** Synthetic adapter contract. No game file or production service is used. */
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { loadPyodide } from 'pyodide';
import { builds, seasonDetails, snapshot } from '@aera/core/fm';
const reader = new URL('../public/fm-reader/', import.meta.url);
const py = await loadPyodide();
py.unpackArchive(new Uint8Array(await readFile(new URL('runtime/fmsave.zip', reader))), 'zip', {
  extractDir: '/home/pyodide',
});
const source = await readFile(new URL('read.py', reader), 'utf8');
py.globals.set('supported', builds.join(','));
py.runPython(`
from datetime import date
from types import SimpleNamespace as Model
from contextlib import nullcontext
import fmsave
from fmsave.models.season_stats import SeasonStatsKind
from fmsave.models.meta import SaveInfo
import compression.zstd
day=date(2027,12,24)
wanted=''
update=lambda progress:None
info=Model(game_date=day,career_id=42,known_build=False,sections=[],section_schemas={"game_db":4000,"game_info":1})
club=Model(uid=4,unique_id=904,name="Testclub",teams=[Model(team_id=8,slot=0)])
player=Model(uid=17,unique_id=311,ability=Model(ca=141,pa=189),name="Testperson",birth_date=date(2000,1,1),team_club_uid=4,loan_parent_club_uid=None,
             club_uid=4,team_id=8,team_slot=0,natural_positions=["ST"],height_cm=180,on_loan=False,
             transfer_value=None,contract=None,attributes=Model(pace=16,ambition=17),suspensions=[])
stat=Model(player_uid=17,team_id=8,kind=SeasonStatsKind.LEAGUE,minutes=270,goals=1,assists=1,starts=3,substitute_appearances=0,average_rating=7.3)
stat.__dict__.update(expected_goals=0.767,expected_assists=0.0,passes_attempted=123,passes_completed=98,
    distance_km=17.8,key_passes=8,shots=3,shots_on_target=5,tackles_completed=None,red_cards=-1,
    yellow_cards=2,interceptions=7,high_intensity_sprints=11,player_of_the_match=2,clean_sheets=1)
match=Model(date=day,competition_id=3,competition_name="Nord",home_team_id=8,away_team_id=9,home_club_name="Testclub",away_club_name="Gäste",
           played=True,home_goals=1,away_goals=0,stadium_name=None,stadium_uid=720,season_start_year=2027,kick_off_time=None,round=None)
team=lambda side: Model(date=day,competition_id=3,home_team_id=8,away_team_id=9,is_home=side,shots=3,expected_goals=0.75,
    shots_on_target=2, possession_percent=62 if side else 38, passes_attempted=450,passes_completed=321,
    corners=7, fouls_made=10,yellow_cards=0,red_cards=1)
performance=Model(player_uid=17,has_stats=True,stats_in_range=True,date=day,opponent_team_id=9,competition_id=3,minutes=90,
                  goals=1,assists=0,rating=8.0,entered_at_minute=None,left_at_minute=None)
history=Model(**vars(stat),season_year=2026)
row=Model(team_id=8,club_name="Testclub",position=2,played=3,points=6,won=2,drawn=0,lost=1,goals_for=5,goals_against=4)
table=Model(competition_id=3,competition_name="Nord",rows=[row])
injury=Model(player_uid=17,date=date(2028,1,10),kind=Model(value="typed"),type_name="private")
money=Model(club_uid=4,month=date(2027,11,1),transfer_budget_remaining=85000,balance=120000,total_income=2200,total_expenditure=1300)
save=Model(info=info,managed_clubs=lambda:[Model(club_uid=4,manager_name="Testtrainer")],clubs=lambda:[club],players=lambda:[player],
           player_season_stats=lambda:[stat],player_season_history=lambda:[history],league_tables=lambda:[table],fixtures=lambda:[match,match],
           team_match_stats=lambda:[team(True),team(False)],player_match_stats=lambda:[performance],injuries=lambda:[injury],finances=lambda:[money],staff=lambda:[],stadiums=lambda:[])
stadium=Model(uid=720,name=None,home_club_uids=(4,),total_capacity=8150,seated_capacity=5300,
  pitch_length_dm=1050,pitch_width_dm=680,built_date=date(1958,4,2),rebuilt_date=date(2030,1,1))
save.stadiums=lambda:[stadium]
save.staff=lambda:[Model(club_uid=4,name=f'Person {i}',job=Model(label=Model(name='ASSISTANT_MANAGER',value=1)) if i else None) for i in range(60)]
fmsave.open=lambda file,strict: nullcontext(save)
`);
for (const build of builds) {
  py.globals.set('build', build);
  py.globals.set('season_fields', seasonDetails.join(','));
  py.runPython('info.build=build;info.game="FM"+build[:2]');
  const text = py.runPython(source);
  const data = snapshot.parse(JSON.parse(text).packet);
  assert.equal(data.build, build);
  assert.equal(data.stats[0]?.kind, 'league');
  if (data.game === 'FM27') {
    assert.equal(data.stats[0]?.expectedGoals, 0.77);
    assert.equal(data.stats[0]?.expectedAssists, 0);
    assert.equal(data.stats[0]?.completed, 98);
    assert.equal(data.stats[0]?.sprints, 11);
    assert.equal(data.stats[0]?.distanceKm, 17.8);
    assert.equal(data.stats[0]?.playerOfMatch, 2);
    assert.equal(data.stats[0]?.onTarget, undefined);
    assert.equal(data.stats[0]?.tacklesWon, undefined);
    assert.equal(data.stats[0]?.redCards, undefined);
    // A page opened before the update still validates each row against the original strict schema.
    const base = {
      player: '17',
      team: '8',
      kind: 'league',
      minutes: 270,
      goals: 1,
      assists: 1,
      starts: 3,
      appearances: 3,
      rating: 7.3,
    };
    const readStats = () => snapshot.parse(JSON.parse(py.runPython(source)).packet).stats;
    py.globals.delete('season_fields');
    assert.deepEqual(readStats(), [base]);
    py.globals.set('season_fields', '');
    assert.deepEqual(readStats(), [base]);
    // A completed-pass count needs its total. Unrelated keys must never opt in extra data.
    py.globals.set('season_fields', 'expectedAssists,completed,ability');
    assert.deepEqual(readStats(), [{ ...base, expectedAssists: 0 }]);
    const native = JSON.parse(py.runPython('json.dumps(extract(save))')).packet;
    assert.deepEqual(snapshot.parse(native).stats, data.stats);
    py.globals.set('season_fields', seasonDetails.join(','));
  } else assert.equal(data.stats[0]?.expectedGoals, undefined);
  assert.equal(data.players[0]?.identity, '311');
  assert.equal(data.clubs[0]?.identity, '904');
  assert.equal(data.clubs[0]?.stadiumId, '720');
  assert.equal(data.clubs[0]?.stadiumCapacity, 8150);
  assert.equal(data.clubs[0]?.builtYear, 1958);
  assert.equal(data.clubs[0]?.rebuiltYear, undefined);
  assert.deepEqual(data.clubs[0]?.pitchMetres, [105, 68]);
  assert.equal(data.clubs[0]?.seats, 5300);
  assert.equal(data.clubs[0]?.staff?.split('\n').length, 60);
  assert.equal(data.clubs[0]?.staff?.split('\n').at(-1), 'Person 59 · Assistant Manager');
  assert.deepEqual(data.matches[0]?.possession, [62, 38]);
  assert.deepEqual(data.matches[0]?.completed, [321, 321]);
  assert.deepEqual(data.matches[0]?.onTarget, [2, 2]);
  assert.deepEqual(data.matches[0]?.yellowCards, [0, 0]);
  assert.equal(data.matches[0]?.stadium, '#720');
  assert.equal(data.matches[0]?.stadiumId, '720');
  assert.equal(data.players[0]?.status, 'Voraussichtliche Rückkehr · 2028-01-10');
  assert.equal(data.history[0]?.year, 2026);
  assert.equal(data.tables[0]?.points, 6);
  assert.equal(data.tables[0]?.competitionId, '3');
  assert.equal(data.finances[0]?.budget, 85000);
  assert.equal(data.finances[0]?.expenses, 1300);
  assert.deepEqual(data.players[0]?.attributes, { pace: 16 });
  assert.equal(data.matches.length, 1);
  assert.deepEqual(data.matches[0]?.xg, [0.75, 0.75]);
  assert.equal(data.matches[0]?.events.filter((e) => e.type === 'goal').length, 1);
  assert.doesNotMatch(text, /private|ability|ambition|"ca"|"pa"|save\.fm/);
}
py.runPython(`
other=Model(uid=14,name='Süd',teams=[Model(team_id=18,slot=0)])
save.clubs=lambda:[club,other]
save.managed_clubs=lambda:[Model(club_uid=4,manager_name='A'),Model(club_uid=14,manager_name='B')]
save.transfer_offers=lambda:[Model(player_uid=17,status=5,fee=99999999)]
wanted='14,4'
`);
const both = JSON.parse(py.runPython(source));
const selected = snapshot.parse(both.packet);
assert.equal(selected.manager, 'B');
assert.equal(selected.team, '18');
assert.equal(selected.club, '14');
assert.equal(selected.clubs.length, 2);
assert.deepEqual(both.managers, [
  ['14', 'Süd', 'B'],
  ['4', 'Testclub', 'A'],
]);
assert.equal(selected.finances.length, 0);
assert.deepEqual(selected.transfers, []);
assert.equal(selected.coverage.transfers, 'missing');
py.runPython('wanted="14"');
assert.equal(snapshot.parse(JSON.parse(py.runPython(source)).packet).players.length, 0);
py.runPython('wanted="";save.managed_clubs=lambda:[]');
assert.equal(JSON.parse(py.runPython(source)).catalogue.length, 2);
py.runPython('info.build="27.9.9+0"');
assert.equal(JSON.parse(py.runPython(source)).error, 'build');
py.runPython('info.build=build;info.section_schemas={}');
assert.equal(JSON.parse(py.runPython(source)).error, 'schema');
console.log(
  'Synthetische Adapterprüfung erfolgreich · ' + builds.length + ' Buildkennungen · keine echten Spielstände',
);

py.globals.set('collectorSource', await readFile(new URL('ovateo-bilder.py', reader), 'utf8'));
py.runPython(`
collector={"__name__":"fm_pictures"}
exec(collectorSource,collector)
from pathlib import Path
base=Path('/testgraphics')
personal=Path('/manual')
base.mkdir()
(base/'config.xml').write_text('''<record><list id="maps">
<record from="TCM1_904" to="graphics/pictures/club/904/logo"/>
<record from="wrong" to="graphics/pictures/comp/904/logo"/>
<record from="face_311" to="graphics/pictures/person/311/portrait"/>
<record from="tiny" to="graphics/pictures/person/311/icon"/>
<record from="render" to="graphics/pictures/person/r-560/portrait"/>
<record from="away" to="graphics/pictures/stadium/992/background"/>
<record from="../outside" to="graphics/pictures/person/312/portrait"/>
<record from="a" to="graphics/pictures/person/313/portrait"/>
<record from="b" to="graphics/pictures/person/313/portrait"/>
</list></record>''')
for name in ['TCM1_904','wrong','face_311','tiny','render','away','a','b']:
    (base/(name+'.png')).touch()
Path('/outside.png').touch()
(personal/'Stadien').mkdir(parents=True)
(personal/'Stadien/720.jpg').touch()
wanted={('player',str(n)) for n in [311,312,313,560]}|{('stadium','720'),('stadium','992'),('crest','904')}
found,conflicts,issues=collector['find_pictures'](base,wanted,personal)
assert issues==0 and conflicts=={('player','313')}
assert {k:v.name for k,v in found.items()}=={
    ('player','311'):'face_311.png',('player','560'):'render.png',('crest','904'):'TCM1_904.png',
    ('stadium','720'):'720.jpg',('stadium','992'):'away.png'}
(base/'config.xml').write_text('<!DOCTYPE record [<!ENTITY x "a">]><record/>')
assert collector['find_pictures'](base,wanted,personal)[2]==1
`);
