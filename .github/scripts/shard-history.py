"""Build a ShardPilot TSV from all shard-history-* artifacts of one successful CI run."""
from decimal import Decimal
from pathlib import Path
import argparse
import xml.etree.ElementTree as ET

parser = argparse.ArgumentParser()
parser.add_argument("reports", type=Path)
parser.add_argument("--shards", type=int, required=True)
args = parser.parse_args()
parts = {f"shard-history-{n}" for n in range(1, args.shards + 1)}
if not parts or {p.name for p in args.reports.glob("shard-history-*")} != parts:
    raise ValueError("Incomplete shard set")
durations = {}
for part in sorted(parts):
    files = sorted((args.reports / part).glob("TEST-*.xml"))
    if not files:
        raise ValueError(f"Empty shard: {part}")
    for file in files:
        suite = ET.parse(file).getroot()
        name = suite.attrib["name"]
        cases = list(suite.iter("testcase"))
        seconds = Decimal(suite.attrib["time"])
        if (name in durations or file.name != f"TEST-{name}.xml" or not cases
                or any(c.attrib["classname"] != name for c in cases)
                or len(cases) != int(suite.attrib["tests"])
                or any(int(suite.attrib[k]) for k in ("skipped", "errors", "failures"))
                or not seconds.is_finite() or seconds < 0):
            raise ValueError(f"Ambiguous or incomplete suite: {file}")
        # A Gradle suite has one wall time even when two methods share a display name.
        durations[name] = max(Decimal("0.001"), seconds)
print("# ShardPilot duration history: binary class name<TAB>seconds")
for name, seconds in sorted(durations.items()):
    print(f"{name}\t{seconds:.3f}")
