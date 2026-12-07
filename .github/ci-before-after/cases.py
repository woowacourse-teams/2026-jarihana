from hashlib import sha256
from collections import Counter
import json
from pathlib import Path
import re
import sys
import xml.etree.ElementTree as ET

identities = []
mode = sys.argv[1]
smoke_class = "com.project.jarihana.JarihanaApplicationTests"
all_modes = Counter()
smoke_modes = Counter()
for file in Path("build/test-results/test").glob("TEST-*.xml"):
    suite = ET.parse(file).getroot()
    for tag in ("system-out", "system-err"):
        for node in suite.iter(tag):
            modes = re.findall(r"Bootstrapping Spring Data JPA repositories in (\w+) mode", node.text or "")
            all_modes.update(modes)
            if suite.attrib["name"] == smoke_class:
                smoke_modes.update(modes)
    for case in suite.iter("testcase"):
        if any(case.find(status) is not None for status in ("failure", "error", "skipped")):
            raise SystemExit("A test did not pass")
        identities.append((case.attrib["classname"], case.attrib["name"]))
if not identities:
    raise SystemExit("No executed tests")
# Addition retains multiplicity and can be aggregated across different group sizes.
digest = sum(int.from_bytes(sha256(json.dumps(key, ensure_ascii=False).encode()).digest(), "big") for key in identities)
print("CI_CASES", len(identities), format(digest % (1 << 256), "064x"))
smoke = identities.count((smoke_class, "contextLoads()"))
print("CI_JPA", json.dumps({"modes": all_modes, "smoke": smoke, "smoke_modes": smoke_modes}))
if mode == "original":
    if set(all_modes) != {"DEFAULT"} or smoke != 1:
        raise SystemExit("Original tests must use DEFAULT and run contextLoads once")
elif mode == "lazy":
    if (not all_modes["LAZY"] or all_modes["DEFAULT"] != smoke
            or smoke_modes != Counter({"DEFAULT": smoke}) or set(all_modes) - {"DEFAULT", "LAZY"}):
        raise SystemExit("Expected LAZY outside the DEFAULT contextLoads suite")
else:
    raise SystemExit("Unknown benchmark mode")
