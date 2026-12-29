"""Exercise the release reader against the same synthetic data as the web adapter."""
import json
import re
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import zipfile

app = Path(sys.argv[1]) / 'Contents'
adapter = app / 'Resources/OvateoReader.zip'
fixture = Path('../web/scripts/test-fm-reader.ts').read_text().split('py.runPython(`', 1)[1].split('`);', 1)[0]
assert 'fmsave.open=lambda' in fixture
with tempfile.TemporaryDirectory() as directory:
    # Only this temporary archive sees the synthetic match and fmsave stub.
    root = Path(directory)
    (root / 'MacOS').mkdir()
    (root / 'Resources').mkdir()
    (root / 'Frameworks').symlink_to(app / 'Frameworks')
    cli = root / 'MacOS/OvateoFM'
    shutil.copy2(app / 'MacOS/OvateoFM', cli)
    with zipfile.ZipFile(adapter) as src, zipfile.ZipFile(root / 'Resources/OvateoReader.zip', 'w') as dst:
        for item in src.infolist():
            body = src.read(item)
            if item.filename == 'ovateo_reader.py':
                body = body.replace(b"except Exception:\n        text =", b"except Exception:\n        raise\n        text =")
                body = (fixture + '\nimport sys\ninfo.build, sys.argv[2] = sys.argv[2], ""\ninfo.game="FM"+info.build[:2]\n').encode() + body
            dst.writestr(item, body)
    source = Path('../../packages/core/src/fm.ts').read_text().split('export const builds = [', 1)[1].split(']', 1)[0]
    builds = re.findall(r"'([0-9.+]+)'", source)
    assert builds
    packets = []
    for build in builds:
        answer = subprocess.check_output([cli, Path(__file__), build], timeout=35)
        packet = json.loads(answer)['packet']
        assert packet['build'] == build
        assert packet['players'][0]['identity'] == '311'
        assert packet['clubs'][0]['stadiumId'] == '720'
        assert packet['matches'][0]['possession'] == [62, 38]
        assert packet['tables'][0]['points'] == 6
        stat = packet['stats'][0]
        if packet['game'] == 'FM27':
            assert stat['expectedGoals'] == 0.77 and stat['expectedAssists'] == 0
            assert stat['completed'] == 98 and stat['sprints'] == 11 and stat['distanceKm'] == 17.8
            assert not {'onTarget', 'tacklesWon', 'redCards'}.intersection(stat)
        else:
            assert 'expectedGoals' not in stat
        assert all(key not in answer for key in (b'private', b'ability', b'ambition', b'save.fm', b'test-reader.py'))
        packets.append(packet)
    subprocess.run(['../../node_modules/.bin/tsx', '-e',
                    'import {snapshot} from "../../packages/core/src/fm.ts";'
                    'import {readFileSync} from "node:fs";'
                    'for (const packet of JSON.parse(readFileSync(0, "utf8"))) snapshot.parse(packet);'],
                   input=json.dumps(packets).encode(), check=True, timeout=30)
    print('FM adapter fixture passed for', len(packets), 'builds')
