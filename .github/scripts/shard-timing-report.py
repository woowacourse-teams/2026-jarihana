"""Keep JUnit timings and test identities without publishing application logs."""
from pathlib import Path
import xml.etree.ElementTree as ET

source = Path("build/test-results/test")
target = Path("build/shard-history-report")
target.mkdir(parents=True, exist_ok=True)
reports = sorted(source.glob("TEST-*.xml"))
if not reports:
    raise SystemExit("No JUnit XML for this shard")
for report in reports:
    suite = ET.parse(report).getroot()
    # Store only timing, suite status and test identities. The CI artifact is public.
    root = ET.Element("testsuite", {k: suite.attrib[k] for k in ("name", "tests", "skipped", "failures", "errors", "time")})
    for case in suite.iter("testcase"):
        entry = ET.SubElement(root, "testcase", {k: case.attrib[k] for k in ("classname", "name", "time")})
        for tag in ("skipped", "failure", "error"):
            if case.find(tag) is not None:
                ET.SubElement(entry, tag)
    ET.ElementTree(root).write(target / report.name, encoding="utf-8", xml_declaration=True)
