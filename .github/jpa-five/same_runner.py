"""Compare the two repository bootstrap modes on one disposable CI VM."""
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import time

from evidence import collect


BACKEND = Path.cwd()
TEMP = Path(os.environ["RUNNER_TEMP"])
GRADLE = Path(os.environ.get("GRADLE_USER_HOME", Path.home() / ".gradle")).resolve()
GROUP = int(os.environ["BENCH_GROUP"])
ROUND = int(os.environ["BENCH_ROUND"])
IMAGES = ["postgres:17", "testcontainers/ryuk:0.14.0", "alpine:3.17"]
GRADLE_ARGS = ["./gradlew", "test", "--no-daemon", "--no-build-cache", "--console=plain",
               "-Pshardpilot.count=5", f"-Pshardpilot.index={GROUP}",
               "--init-script", "../.github/jpa-five/mode.gradle"]


def output(*args):
    return subprocess.check_output(args, text=True).strip()


def boot_id():
    return Path("/proc/sys/kernel/random/boot_id").read_text().strip()


def image_ids():
    return {tag: output("docker", "image", "inspect", "-f", "{{.Id}}", tag) for tag in IMAGES}


def prepare():
    for tag in IMAGES:
        subprocess.run(["docker", "pull", tag], check=True)
    subprocess.run([*GRADLE_ARGS, "--test-dry-run", "--rerun"],
                   check=True, env={**os.environ, "JPA_BENCH_MODE": "baseline"})
    # Both timed invocations restore these immutable files at the identical paths.
    subprocess.run(["tar", "--exclude=./daemon", "--exclude=./workers", "-cf",
                    TEMP / "user.tar", "-C", GRADLE, "."], check=True)
    subprocess.run(["tar", "--exclude=build/reports", "--exclude=build/test-results",
                    "-cf", TEMP / "project.tar", ".gradle", "build"], check=True)
    checksums = output("sha256sum", TEMP / "user.tar", TEMP / "project.tar")
    return hashlib.sha256(checksums.encode()).hexdigest()


def restore():
    for _ in range(60):
        if not output("docker", "ps", "-q", "--filter", "label=org.testcontainers=true"):
            break
        time.sleep(1)
    else:
        raise RuntimeError("The preceding run still has a live Testcontainer")
    for path in (GRADLE, BACKEND / ".gradle", BACKEND / "build"):
        shutil.rmtree(path)
    GRADLE.mkdir()
    subprocess.run(["tar", "-xf", TEMP / "user.tar", "-C", GRADLE], check=True)
    subprocess.run(["tar", "-xf", TEMP / "project.tar"], check=True)


def task_duration():
    profile, = Path("build/reports/profile").glob("profile-*.html")
    row = re.search(r"<td\b[^>]*>\s*:test\s*</td>\s*<td\b[^>]*>\s*([^<]+?)\s*</td>",
                    profile.read_text()).group(1)
    h, m, s = re.fullmatch(r"(?:(\d+)h\s*)?(?:(\d+)m\s*)?([\d.]+)s", row).groups()
    return round(int(h or 0) * 3600 + int(m or 0) * 60 + float(s), 3)


def measure(mode, snapshot):
    restore()
    env = {**os.environ, "JPA_BENCH_MODE": mode}
    start = time.monotonic()
    run = subprocess.run([*GRADLE_ARGS, "--rerun", "--offline", "--profile"], env=env,
                         stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    elapsed = round(time.monotonic() - start, 3)
    print(run.stdout[-8000:], flush=True)
    run.check_returncode()
    lines = run.stdout.splitlines()
    for task in ("compileJava", "compileTestJava"):
        if f"> Task :{task} UP-TO-DATE" not in lines:
            raise RuntimeError(f"{task} did not start with a warm compile cache")
    record = collect(mode, GROUP)
    required_mode = "DEFAULT" if mode == "baseline" else "LAZY"
    if (record["validation_errors"] or not record["jpa_modes"].get(required_mode)
            or record["tests"] != [326, 332, 456, 304, 338][GROUP - 1]
            or record["context_loads"]["count"] != int(GROUP == 5)):
        raise RuntimeError(f"Unexpected test evidence: {record}")
    record.update(elapsed_s=elapsed, test_task_s=task_duration(), compile_warm=True,
                  boot_id=boot_id(), snapshot=snapshot)
    print("JPA_MEASURE", json.dumps(record), flush=True)
    return record


def main():
    snapshot = prepare()
    initial_boot = boot_id()
    initial_images = image_ids()
    docker_inventory = output("docker", "image", "ls", "--no-trunc", "-q").splitlines()
    order = ["baseline", "lazy"] if (GROUP + ROUND) % 2 == 0 else ["lazy", "baseline"]
    variants = []
    for mode in order:
        record = measure(mode, snapshot)
        if record["boot_id"] != initial_boot or image_ids() != initial_images:
            raise RuntimeError("VM or Docker image mismatch")
        if sorted(docker_inventory) != sorted(output("docker", "image", "ls", "--no-trunc", "-q").splitlines()):
            raise RuntimeError("A timed test changed the Docker image inventory")
        variants.append(record)
    if variants[0]["test_digest"] != variants[1]["test_digest"]:
        raise RuntimeError("OFF and ON ran different test cases")
    pair = dict(round=ROUND, group=GROUP, order=order, variants=variants, boot_id=initial_boot,
                runner=os.environ["RUNNER_NAME"], sha=os.environ["GITHUB_SHA"],
                gradle_hit=os.environ.get("JAVA_HIT"), compile_hit=os.environ.get("COMPILE_HIT"),
                snapshot=snapshot, image_ids=initial_images)
    directory = TEMP / "pair-result"
    directory.mkdir()
    (directory / f"pair-{GROUP}-{ROUND}.json").write_text(json.dumps(pair, indent=2))
    print("JPA_PAIR", json.dumps(pair), flush=True)


if __name__ == "__main__":
    main()
