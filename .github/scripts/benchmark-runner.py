"""Measure utilization of the whole Linux runner during a benchmark job."""
import json
import os
import subprocess
import sys
import time
from pathlib import Path

ROOT = Path(os.environ["RUNNER_TEMP"])
PREFIX = "shardpilot-bench-"


def path(name):
    return ROOT / (PREFIX + name)


def sample():
    # guest and guest_nice are included in user and nice already.
    ticks = list(map(int, Path("/proc/stat").read_text().splitlines()[0].split()[1:9]))
    memory = {
        key: int(value.split()[0])
        for key, value in (line.split(":", 1) for line in Path("/proc/meminfo").read_text().splitlines())
    }
    total = sum(ticks)
    busy = total - ticks[3] - ticks[4]
    used = 100 * (1 - memory["MemAvailable"] / memory["MemTotal"])
    return [time.time(), busy, total, used]


def summarize(samples):
    first, last = samples[0], samples[-1]
    seconds = last[0] - first[0]
    busy = last[1] - first[1]
    total = last[2] - first[2]
    max_cpu = mem_seconds = 0
    for left, right in zip(samples, samples[1:]):
        elapsed = right[0] - left[0]
        ticks = right[2] - left[2]
        if ticks > 0:
            max_cpu = max(max_cpu, 100 * (right[1] - left[1]) / ticks)
        mem_seconds += elapsed * (left[3] + right[3]) / 2
    return dict(seconds=seconds, busy=busy, ticks=total, mem_seconds=mem_seconds,
                cpu_avg=100*busy/total, cpu_max=max_cpu,
                mem_avg=mem_seconds/seconds, mem_max=max(x[3] for x in samples))


def collect():
    with path("samples").open("x", buffering=1) as out:
        while True:
            print(json.dumps(sample()), file=out)
            if path("stop").exists():
                return
            time.sleep(1)


def report():
    path("stop").touch()
    for _ in range(50):
        if path("done").exists():
            break
        time.sleep(0.1)
    if not path("done").exists():
        raise RuntimeError("The utilization sampler did not finish")
    samples = list(map(json.loads, path("samples").read_text().splitlines()))
    result = dict(shard=int(os.environ["BENCH_SHARD"]), cpus=os.cpu_count(),
                  mem_kib=int(Path("/proc/meminfo").read_text().splitlines()[0].split()[1]),
                  source=subprocess.check_output(["git", "rev-parse", "HEAD:backend/src"], text=True).strip(),
                  all=summarize(samples), samples=len(samples))
    if path("start").exists() and path("end").exists():
        start, end = (float(path(i).read_text()) for i in ("start", "end"))
        inside = [s for s in samples if start <= s[0] <= end]
        if len(inside) > 1:
            result["gradle"] = summarize(inside)
    print("BENCH_UTIL", json.dumps(result))
    with open(os.environ["GITHUB_STEP_SUMMARY"], "a") as out:
        print("### Backend runner utilization", file=out)
        print("| Window | CPU mean | CPU peak | RAM mean | RAM peak | Samples window (s) |", file=out)
        print("|---|---:|---:|---:|---:|---:|", file=out)
        for name in ("all", "gradle"):
            if name in result:
                print(("| " + name + " | {cpu_avg:.1f}% | {cpu_max:.1f}% | {mem_avg:.1f}% | "
                       "{mem_max:.1f}% | {seconds:.1f} |").format(**result[name]), file=out)


if __name__ == "__main__":
    if sys.argv[1] == "sample":
        collect()
        path("done").touch()
    elif sys.argv[1] == "report":
        report()
