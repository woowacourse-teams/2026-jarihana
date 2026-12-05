"""Read Gradle JUnit XML and print one comparable record per CI test shard."""

import argparse
from collections import Counter
import hashlib
import json
from pathlib import Path
import platform
import re
import xml.etree.ElementTree as ET


SMOKE_CLASS = "com.project.jarihana.JarihanaApplicationTests"
MODE = re.compile(r"Bootstrapping Spring Data JPA repositories in (\w+) mode\b")
START = re.compile(r"\bStarted [\w.$]+ in [\d.]+ seconds\b")


def encode(value):
    return json.dumps(value, ensure_ascii=False, separators=(",", ":")).encode("utf-8")


def cpu_model():
    cpuinfo = Path("/proc/cpuinfo")
    if cpuinfo.is_file():
        for line in cpuinfo.read_text().splitlines():
            if line.startswith("model name"):
                return line.partition(":")[2].strip()
    return platform.processor() or platform.machine()


def collect(mode, shard):
    backend = Path("backend") if Path("backend/build.gradle").is_file() else Path(".")
    cases = []
    statuses = Counter()
    modes = Counter()
    smoke_outcomes = []
    smoke_modes = []
    starts = 0
    problems = []
    for path in sorted((backend / "build/test-results/test").glob("TEST-*.xml")):
        suite = ET.parse(path).getroot()
        for case in suite.iter("testcase"):
            identity = (case.attrib["classname"], case.attrib["name"])
            cases.append(identity)
            status = next((tag for tag in ("failure", "error", "skipped") if case.find(tag) is not None), "pass")
            statuses[status] += 1
            if identity == (SMOKE_CLASS, "contextLoads()"):
                smoke_outcomes.append(status)
        suite_modes = []
        for tag in ("system-out", "system-err"):
            for output in suite.iter(tag):
                log = output.text or ""
                suite_modes.extend(MODE.findall(log))
                starts += len(START.findall(log))
        modes.update(suite_modes)
        if suite.attrib["name"] == SMOKE_CLASS:
            smoke_modes.extend(suite_modes)

    if not cases or statuses["pass"] != len(cases):
        problems.append("Expected one or more test cases and all passed")
    if smoke_outcomes or smoke_modes:
        if smoke_outcomes != ["pass"] or smoke_modes != ["DEFAULT"]:
            problems.append("Expected exactly one passing contextLoads with a DEFAULT startup")
    if mode == "baseline" and set(modes) - {"DEFAULT"}:
        problems.append("Found a non-DEFAULT startup in baseline")
    if mode == "lazy" and (set(modes) - {"DEFAULT", "LAZY"} or modes["DEFAULT"] != len(smoke_modes)):
        problems.append("Expected only LAZY startups outside the contextLoads suite")

    # Summing per-case digests modulo 2**256 also permits comparisons across shard assignments.
    multiset = sum(int.from_bytes(hashlib.sha256(encode(case)).digest(), "big") for case in cases)
    return {
        "mode": mode, "shard": shard, "tests": len(cases), "cpu": cpu_model(),
        "test_digest": hashlib.sha256(encode(sorted(cases))).hexdigest(),
        "case_sum256": f"{multiset % (1 << 256):064x}",
        "failures": statuses["failure"], "errors": statuses["error"], "skipped": statuses["skipped"],
        "context_loads": {"count": len(smoke_outcomes), "outcomes": smoke_outcomes, "modes": smoke_modes},
        "spring_starts": starts, "jpa_modes": dict(sorted(modes.items())), "validation_errors": problems,
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("mode", choices=("baseline", "lazy"))
    parser.add_argument("shard", type=int, choices=range(1, 6))
    args = parser.parse_args()
    result = collect(args.mode, args.shard)
    print("JPA_SHARD_EVIDENCE " + json.dumps(result, ensure_ascii=False, separators=(",", ":")), flush=True)
    raise SystemExit(int(bool(result["validation_errors"])))
