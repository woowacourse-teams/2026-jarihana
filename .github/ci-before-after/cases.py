from hashlib import sha256
import json
from pathlib import Path
import xml.etree.ElementTree as ET

identities = []
for file in Path("build/test-results/test").glob("TEST-*.xml"):
    for case in ET.parse(file).iter("testcase"):
        if any(case.find(status) is not None for status in ("failure", "error", "skipped")):
            raise SystemExit("A test did not pass")
        identities.append((case.attrib["classname"], case.attrib["name"]))
if not identities:
    raise SystemExit("No executed tests")
# Addition retains multiplicity and can be aggregated across different group sizes.
digest = sum(int.from_bytes(sha256(json.dumps(key, ensure_ascii=False).encode()).digest(), "big") for key in identities)
print("CI_CASES", len(identities), format(digest % (1 << 256), "064x"))
