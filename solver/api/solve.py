"""CP-SAT optimization worker; accepts only numeric candidate models, never DB credentials."""
import hmac
import json
import os
import sys
from http.server import BaseHTTPRequestHandler
from ortools.sat.python import cp_model

MAX_BYTES = 2 * 1024 * 1024
MAX_OPTIONS = 10000
MAX_CONSTRAINTS = 100000

def integer(value, minimum, maximum):
    if type(value) is not int or not minimum <= value <= maximum:
        raise ValueError("invalid integer")
    return value

def solve(payload):
    size = integer(payload["size"], 0, MAX_OPTIONS)
    constraints = payload["constraints"]
    quality_days = payload["qualityDays"]
    if not isinstance(constraints, list) or len(constraints) > MAX_CONSTRAINTS or not isinstance(quality_days, list) or len(quality_days) > 2000:
        raise ValueError("model limit")
    model = cp_model.CpModel()
    choices = [model.new_bool_var(f"x{i}") for i in range(size)]
    def vars_for(indices):
        if not isinstance(indices, list) or len(indices) > size:
            raise ValueError("invalid indices")
        checked = [integer(i, 0, size-1) for i in indices]
        if len(set(checked)) != len(checked):
            raise ValueError("duplicate index")
        return [choices[i] for i in checked]
    for c in constraints:
        lo = integer(c["lower"], 0, MAX_OPTIONS)
        hi = integer(c["upper"], 0, MAX_OPTIONS)
        if lo > hi:
            raise ValueError("invalid bounds")
        model.add_linear_constraint(sum(vars_for(c["ids"])), lo, hi)
    objective = []
    for day_index, day in enumerate(quality_days):
        if not isinstance(day, list) or len(day) > 100:
            raise ValueError("invalid day")
        occupancy, campuses = [], []
        for period, groups in enumerate(day):
            if not isinstance(groups, list) or len(groups) > 50:
                raise ValueError("invalid campus groups")
            indicators = {}
            for g in groups:
                campus = integer(g["campus"], 1, 2147483647)
                fixed = integer(g["fixed"], 0, 1)
                if campus in indicators:
                    raise ValueError("duplicate campus")
                v = model.new_bool_var(f"campus_{day_index}_{period}_{campus}")
                model.add(v == fixed + sum(vars_for(g["ids"])))
                indicators[campus] = v
            occupied = model.new_bool_var(f"occupied_{day_index}_{period}")
            model.add(occupied == sum(indicators.values()))
            occupancy.append(occupied)
            campuses.append(indicators)
        # Gap = an unoccupied teaching period between two occupied periods.
        for i in range(1, len(day)-1):
            before = model.new_bool_var(f"before_{day_index}_{i}")
            after = model.new_bool_var(f"after_{day_index}_{i}")
            model.add_max_equality(before, occupancy[:i])
            model.add_max_equality(after, occupancy[i+1:])
            gap = model.new_bool_var(f"gap_{day_index}_{i}")
            model.add(gap >= before + after - occupancy[i] - 1)
            objective.append(2 * gap)
        # Count campus changes between consecutive occupied teaching periods.
        for i in range(len(day)):
            for j in range(i+1, len(day)):
                between = sum(occupancy[i+1:j])
                for a, left in campuses[i].items():
                    for b, right in campuses[j].items():
                        if a == b:
                            continue
                        switch = model.new_bool_var(f"switch_{day_index}_{i}_{j}_{a}_{b}")
                        model.add(switch >= left + right - between - 1)
                        objective.append(5 * switch)
    model.minimize(sum(objective))
    solver = cp_model.CpSolver()
    solver.parameters.num_search_workers = 1
    solver.parameters.random_seed = 0
    solver.parameters.max_deterministic_time = 2.0
    solver.parameters.max_time_in_seconds = 10.0
    status = solver.solve(model)
    result = {"status": solver.status_name(status)}
    if status in (cp_model.OPTIMAL, cp_model.FEASIBLE):
        result["selected"] = [i for i, x in enumerate(choices) if solver.value(x)]
        result["objective"] = int(round(solver.objective_value))
    return result

class handler(BaseHTTPRequestHandler):
    def do_GET(self):
        # Readiness probe: fixed tiny synthetic problem, no user data or secrets.
        result = solve({"size": 1, "constraints": [{"ids": [0], "lower": 1, "upper": 1}], "qualityDays": []})
        ready = result["status"] == "OPTIMAL" and result.get("selected") == [0]
        body = json.dumps({"status": "ok" if ready else "unavailable", "engine": "CP-SAT"}).encode()
        self.send_response(200 if ready else 503)
        self.send_header("Content-Type", "application/json")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_POST(self):
        token = os.environ.get("CP_SAT_SOLVER_TOKEN", "")
        supplied = self.headers.get("Authorization", "")
        if len(token) < 32 or not hmac.compare_digest(supplied.encode(), ("Bearer " + token).encode()):
            self.send_error(401)
            return
        try:
            length = integer(int(self.headers.get("Content-Length", "0")), 1, MAX_BYTES)
            result = solve(json.loads(self.rfile.read(length)))
        except (ValueError, TypeError, KeyError, OverflowError):
            self.send_error(400)
            return
        body = json.dumps(result).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

if __name__ == "__main__":
    print(json.dumps(solve(json.loads(sys.stdin.buffer.read(MAX_BYTES + 1)))))
