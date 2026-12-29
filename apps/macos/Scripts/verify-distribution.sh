#!/bin/bash
# Validate the signed output, not the entitlements requested in the project.
set -euo pipefail
app="$1"
test -f "$app/Contents/embedded.provisionprofile"
codesign --verify --strict --deep --all-architectures "$app"
python3 - "$app" <<'PY'
import plistlib, subprocess, sys
from pathlib import Path
app = Path(sys.argv[1])
contents = app / "Contents"
def entitlements(binary):
    result = subprocess.run(["codesign", "-d", "--entitlements", ":-", binary], capture_output=True, check=True)
    return plistlib.loads(result.stdout)
for binary in [app, contents / "MacOS/OvateoFM", contents / "Frameworks/WebRTC.framework",
               contents / "Frameworks/libpython3.14.dylib", *sorted((contents / "Frameworks").glob("*.so"))]:
    for arch in ["arm64", "x86_64"]:
        result = subprocess.run(["codesign", "-dv", "--arch", arch, "--verbose=3", binary], capture_output=True, check=True)
        status = result.stderr.decode()
        for field in ["Authority=Developer ID Application:", "TeamIdentifier=CY2659G6Q3", "Timestamp=", "(runtime)"]:
            if field not in status:
                sys.exit(f"{binary.name} ({arch}) missing {field}")
    subprocess.run(["codesign", "--verify", "--strict", "--all-architectures", binary], check=True)
values = entitlements(app)
assert values["com.apple.application-identifier"] == "CY2659G6Q3.com.ovateo.mac"
assert values["com.apple.developer.aps-environment"] == "production"
assert set(values["com.apple.developer.associated-domains"]) == {"applinks:ovateo.com", "webcredentials:ovateo.com"}
assert values["com.apple.security.app-sandbox"] and not values.get("com.apple.security.get-task-allow")
assert entitlements(contents / "MacOS/OvateoFM")["com.apple.security.inherit"]
print("Developer ID, Hardened Runtime, Sandbox, APNs und Domains geprüft.")
PY
