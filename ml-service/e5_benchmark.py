"""Direct-process CPU and bounded-concurrency benchmark for the selected E5 model."""
import argparse
import concurrent.futures
import hashlib
import json
import os
import statistics
import threading
import time
from pathlib import Path

import numpy as np
import psutil

from e5_model import E5Embedder
from e5_requirements import requirement_match
from server import skill_evidence


def percentile(values, q): return float(np.percentile(values, q)) if values else None


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--model", required=True)
    parser.add_argument("--dataset", required=True)
    parser.add_argument("--output", required=True)
    parser.add_argument("--requests", type=int, default=16)
    parser.add_argument("--slots", type=int, default=1)
    parser.add_argument("--max-in-flight", type=int, default=4)
    parser.add_argument("--requirement-level", action="store_true")
    args = parser.parse_args()
    process = psutil.Process(os.getpid()); rss_before = process.memory_info().rss
    started = time.perf_counter(); model = E5Embedder(args.model, threads=2); load_seconds = time.perf_counter() - started
    rss_loaded = process.memory_info().rss
    rows = [json.loads(line) for line in Path(args.dataset).open(encoding="utf-8")][:args.requests]
    slots = threading.BoundedSemaphore(args.slots); queue = threading.BoundedSemaphore(args.max_in_flight)
    cache = {}; cache_lock = threading.Lock()

    def request(row, use_cache=False):
        key = hashlib.sha256((row["cv"] + "\0" + row["jd"]).encode()).hexdigest()
        tick = time.perf_counter()
        with cache_lock:
            if use_cache and key in cache:
                return {"status": "cached", "latency_ms": (time.perf_counter() - tick) * 1000, "queue_ms": 0.0}
        if not queue.acquire(blocking=False): return {"status": "rejected", "latency_ms": 0.0, "queue_ms": 0.0}
        queued = time.perf_counter()
        acquired = slots.acquire(timeout=2)
        wait_ms = (time.perf_counter() - queued) * 1000
        if not acquired:
            queue.release(); return {"status": "rejected", "latency_ms": wait_ms, "queue_ms": wait_ms}
        try:
            value, _ = model.similarity(row["cv"], row["jd"])
            if args.requirement_level:
                requirement_match(model, row["cv"], row["jd"], skill_evidence)
        finally: slots.release(); queue.release()
        with cache_lock: cache[key] = value
        return {"status": "ok", "latency_ms": (time.perf_counter() - tick) * 1000, "queue_ms": wait_ms}

    # Warm model and populate the content-hash cache.
    request(rows[0])
    single = [request(row) for row in rows]
    cached = [request(row, use_cache=True) for row in rows]
    concurrency = {}
    for workers in (1, 2, 4, 8):
        began = time.perf_counter()
        with concurrent.futures.ThreadPoolExecutor(max_workers=workers) as executor:
            results = list(executor.map(request, rows))
        elapsed = time.perf_counter() - began
        success = [item for item in results if item["status"] == "ok"]
        concurrency[str(workers)] = {
            "requests": len(results), "completed": len(success),
            "rejected": sum(item["status"] == "rejected" for item in results),
            "error_rate": sum(item["status"] != "ok" for item in results) / len(results),
            "throughput_rps": len(success) / elapsed,
            "p50_ms": percentile([item["latency_ms"] for item in success], 50),
            "p95_ms": percentile([item["latency_ms"] for item in success], 95),
            "p99_ms": percentile([item["latency_ms"] for item in success], 99),
            "queue_p95_ms": percentile([item["queue_ms"] for item in success], 95),
        }
    output = {
        "artifact_bytes": sum(path.stat().st_size for path in Path(args.model).glob("*") if path.is_file()),
        "model_load_seconds": load_seconds,
        "rss_before_mb": rss_before / 1024 / 1024, "rss_loaded_mb": rss_loaded / 1024 / 1024,
        "peak_observed_rss_mb": process.memory_info().rss / 1024 / 1024,
        "single_uncached": {"p50_ms": percentile([x["latency_ms"] for x in single], 50), "p95_ms": percentile([x["latency_ms"] for x in single], 95)},
        "cached": {"p50_ms": percentile([x["latency_ms"] for x in cached], 50), "p95_ms": percentile([x["latency_ms"] for x in cached], 95)},
        "concurrency": concurrency,
        "scope": "Direct-process embedding benchmark; excludes HTTP, database, Redis and domain-service latency.",
        "requirement_level": args.requirement_level,
    }
    Path(args.output).write_text(json.dumps(output, indent=2), encoding="utf-8")
    print(json.dumps(output, indent=2))


if __name__ == "__main__": main()
