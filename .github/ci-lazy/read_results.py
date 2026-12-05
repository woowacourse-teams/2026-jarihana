"""Collect Java test results and confirm which Spring Data bootstrap modes actually ran."""

import argparse
from collections import Counter
import hashlib
import json
import math
from pathlib import Path
import re
import sys
import xml.etree.ElementTree as ET


SMOKE_CLASS = "com.project.jarihana.JarihanaApplicationTests"
MODE_LOG = re.compile(r"Bootstrapping Spring Data JPA repositories in (\w+) mode\b")
START_LOG = re.compile(r"\bStarted [\w.$]+ in [\d.]+ seconds\b")
TASK_ROW = re.compile(r"<td\b[^>]*>\s*:test\s*</td>\s*<td\b[^>]*>\s*([^<]+?)\s*</td>")
DURATION = re.compile(r"(?:(\d+)h\s*)?(?:(\d+)m\s*)?([\d.]+)s")


def test_duration(backend):
    profiles = sorted((backend / "build/reports/profile").glob("profile-*.html"))
    if not profiles:
        return None
    row = TASK_ROW.search(profiles[-1].read_text(encoding="utf-8"))
    duration = row and DURATION.fullmatch(row.group(1).strip())
    if duration:
        hours, minutes, seconds = duration.groups()
        return round(int(hours or 0) * 3600 + int(minutes or 0) * 60 + float(seconds), 3)
    return None


def collect(backend, variant, elapsed):
    cases = []
    case_status = Counter()
    smoke_results = []
    modes = Counter()
    mode_by_class = {}
    starts = 0
    problems = []
    files = sorted((backend / "build/test-results/test").glob("TEST-*.xml"))
    for path in files:
        suite = ET.parse(path).getroot()
        name = suite.attrib["name"]
        for case in suite.iter("testcase"):
            identity = (case.attrib["classname"], case.attrib["name"])
            cases.append(identity)
            status = next((tag for tag in ("failure", "error", "skipped") if case.find(tag) is not None), "pass")
            case_status[status] += 1
            if identity == (SMOKE_CLASS, "contextLoads()"):
                smoke_results.append(status)

        local_modes = []
        for tag in ("system-out", "system-err"):
            for output in suite.iter(tag):
                log = output.text or ""
                local_modes.extend(MODE_LOG.findall(log))
                starts += len(START_LOG.findall(log))
        if local_modes:
            mode_by_class.setdefault(name, []).extend(local_modes)
            modes.update(local_modes)

    if not cases:
        problems.append("No JUnit test cases found")
    if case_status["failure"] or case_status["error"]:
        problems.append("JUnit test failures or errors")
    if smoke_results != ["pass"]:
        problems.append("Expected one passing JarihanaApplicationTests.contextLoads()")
    smoke_modes = mode_by_class.get(SMOKE_CLASS, [])
    if smoke_modes != ["DEFAULT"]:
        problems.append("Expected exactly one DEFAULT bootstrap in the contextLoads suite")
    if sum(modes.values()) < 2:
        problems.append("Expected JPA bootstrap logs from more than one context")
    if variant == "baseline":
        if set(modes) != {"DEFAULT"}:
            problems.append("Expected only DEFAULT bootstrap in baseline")
    elif set(modes) != {"LAZY", "DEFAULT"} or modes["DEFAULT"] != 1:
        problems.append("Expected LAZY everywhere except the one DEFAULT smoke context")

    encoded_cases = json.dumps(sorted(cases), ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    return {
        "variant": variant,
        "elapsed_s": elapsed,
        "test_task_s": test_duration(backend),
        "tests": len(cases),
        "failures": case_status["failure"],
        "errors": case_status["error"],
        "skipped": case_status["skipped"],
        "test_digest": hashlib.sha256(encoded_cases).hexdigest(),
        "spring_starts": starts,
        "jpa_modes": dict(sorted(modes.items())),
        "mode_by_class": mode_by_class,
        "context_loads": {"outcomes": smoke_results, "modes": smoke_modes},
        "validation_errors": problems,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("backend", type=Path)
    parser.add_argument("variant", choices=("baseline", "lazy"))
    parser.add_argument("output", type=Path)
    parser.add_argument("elapsed_seconds", type=float)
    args = parser.parse_args()
    if not math.isfinite(args.elapsed_seconds) or args.elapsed_seconds < 0:
        parser.error("Elapsed seconds must be a finite, nonnegative number")
    result = collect(args.backend, args.variant, args.elapsed_seconds)
    args.output.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({key: value for key, value in result.items() if key != "mode_by_class"}, ensure_ascii=False))
    return int(bool(result["validation_errors"]))


if __name__ == "__main__":
    sys.exit(main())
