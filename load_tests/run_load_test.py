"""
FuelSlot Load Test Execution Script
Runs Locust in headless mode against a running FuelSlot API server and outputs latency percentiles, RPS, and error rates.

Usage:
    python load_tests/run_load_test.py --host http://localhost:8000 --users 25 --spawn-rate 5 --run-time 20s
"""

import argparse
import subprocess
import sys
import os

def main():
    parser = argparse.ArgumentParser(description="Run FuelSlot Locust Load Tests Headless")
    parser.add_argument("--host", default="http://localhost:8000", help="Target API host URL")
    parser.add_argument("--users", type=int, default=30, help="Peak concurrent users")
    parser.add_argument("--spawn-rate", type=int, default=5, help="User ramp up per second")
    parser.add_argument("--run-time", default="20s", help="Load test duration (e.g. 30s, 1m, 5m)")
    parser.add_argument("--html", default="load_tests/report.html", help="HTML report output path")
    parser.add_argument("--csv", default="load_tests/results", help="CSV results prefix")
    args = parser.parse_args()

    locustfile_path = os.path.join(os.path.dirname(__file__), "locustfile.py")
    cmd = [
        sys.executable, "-m", "locust",
        "-f", locustfile_path,
        "--headless",
        "--host", args.host,
        "-u", str(args.users),
        "-r", str(args.spawn_rate),
        "--run-time", args.run_time,
        f"--html={args.html}",
        f"--csv={args.csv}",
        "--only-summary"
    ]

    print("=" * 70)
    print("  FuelSlot Forecourt Architecture — Headless Load Test")
    print(f"  Target: {args.host} | Users: {args.users} | Rate: {args.spawn_rate}/s | Duration: {args.run_time}")
    print("=" * 70)

    result = subprocess.run(cmd)
    sys.exit(result.returncode)

if __name__ == "__main__":
    main()
