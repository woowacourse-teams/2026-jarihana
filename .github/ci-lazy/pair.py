"""Run a matched pair on one hosted runner with the same warm Gradle home."""
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import time

ROOT = Path(os.environ["GITHUB_WORKSPACE"])
BACKEND = ROOT / "backend"
TMP = Path(os.environ["RUNNER_TEMP"])
OUT = TMP / "jpa-lazy-results"
BENCH = ROOT / ".github/ci-lazy"
HOME = Path.home()
BASE = "273652a86a9c1b8190cf7122a641add2db9f15f1"
CANDIDATE = "ab9913ff0b1fa52eba267ffe09e419b1259b0eed"
FILES = ["backend/build.gradle", "backend/src/test/java/com/project/jarihana/JarihanaApplicationTests.java"]
REVS = {"baseline": BASE, "lazy": CANDIDATE}

def call(*args, cwd=ROOT):
    subprocess.run(args, cwd=cwd, check=True)

def source(variant):
    for name in FILES:
        (ROOT / name).write_bytes(subprocess.check_output(["git", "show", f"{REVS[variant]}:{name}"], cwd=ROOT))

def project_snapshot(variant):
    return TMP / f"jpa-{variant}-project.tar"

def clear_project():
    for name in (".gradle", "build"):
        path = BACKEND / name
        if path.exists():
            shutil.rmtree(path)

def prepare():
    OUT.mkdir(exist_ok=True)
    changed = subprocess.check_output(["git", "diff", "--name-only", BASE, CANDIDATE], cwd=ROOT, text=True)
    assert sorted(changed.splitlines()) == sorted(FILES)
    call("git", "diff", "--exit-code", CANDIDATE, "HEAD", "--", "backend")
    (OUT / "cpu.txt").write_bytes(subprocess.check_output(["lscpu"]))
    for image in ("postgres:17", "testcontainers/ryuk:0.14.0"):
        call("docker", "pull", image)
    for variant in REVS:
        clear_project()
        source(variant)
        call("./gradlew", "test", "--test-dry-run", "--no-daemon", "--no-build-cache", "--console=plain", cwd=BACKEND)
        call("tar", "--exclude=build/test-results", "--exclude=build/reports", "-cf", project_snapshot(variant), ".gradle", "build", cwd=BACKEND)
    call("tar", "--exclude=.gradle/daemon", "--exclude=.gradle/workers", "-cf", TMP / "jpa-gradle-home.tar", ".gradle", cwd=HOME)

def run(variant):
    for _ in range(60):
        if not subprocess.check_output(["docker", "ps", "-q", "--filter", "label=org.testcontainers=true"]).strip():
            break
        time.sleep(1)
    else:
        raise RuntimeError("Previous Testcontainers are still running")
    clear_project()
    source(variant)
    shutil.rmtree(HOME / ".gradle")
    call("tar", "-xf", TMP / "jpa-gradle-home.tar", cwd=HOME)
    call("tar", "-xf", project_snapshot(variant), cwd=BACKEND)
    log = OUT / f"{variant}.log"
    with log.open("w") as stream:
        start = time.monotonic()
        result = subprocess.run(["./gradlew", "test", "--rerun", "--no-daemon", "--no-build-cache", "--offline", "--profile", "--console=plain"], cwd=BACKEND, stdout=stream, stderr=subprocess.STDOUT)
        elapsed = round(time.monotonic() - start, 3)
    print(log.read_text()[-5000:], flush=True)
    result.check_returncode()
    call("python3", BENCH / "read_results.py", BACKEND, variant, OUT / f"{variant}.json", str(elapsed))
    data = json.loads((OUT / f"{variant}.json").read_text())
    assert data["test_task_s"] and data["skipped"] == 0
    lines = log.read_text().splitlines()
    for task in ("compileJava", "compileTestJava"):
        assert f"> Task :{task} UP-TO-DATE" in lines, f"{task} did not have a warm compile"
    for profile in (BACKEND / "build/reports/profile").glob("profile-*.html"):
        shutil.copy(profile, OUT / f"{variant}-profile.html")

def compare():
    rows = [json.loads((OUT / f"{variant}.json").read_text()) for variant in REVS]
    assert rows[0]["test_digest"] == rows[1]["test_digest"]
    for row in rows:
        print(row["variant"], row["tests"], "tests", row["elapsed_s"], "wall seconds", row["test_task_s"], "test seconds")

if sys.argv[1] == "prepare":
    prepare()
elif sys.argv[1] == "compare":
    compare()
else:
    run(sys.argv[1])
