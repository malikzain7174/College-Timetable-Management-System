import unittest
from api.solve import solve, handler
import json
import os
import threading
from http.server import HTTPServer
from urllib.request import Request, urlopen
from urllib.error import HTTPError
from unittest.mock import patch

class SolverTests(unittest.TestCase):
    def test_http_readiness_and_authentication(self):
        server = HTTPServer(("127.0.0.1", 0), handler)
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        url = "http://127.0.0.1:" + str(server.server_port) + "/api/solve"
        try:
            with urlopen(url, timeout=5) as response:
                self.assertEqual(json.load(response), {"status":"ok", "engine":"CP-SAT"})
            model = json.dumps({"size":1,"constraints":[{"ids":[0],"lower":1,"upper":1}],"qualityDays":[]}).encode()
            with patch.dict(os.environ, {"CP_SAT_SOLVER_TOKEN":"synthetic-test-token-12345678901234567890"}):
                with self.assertRaises(HTTPError) as denied:
                    urlopen(Request(url, data=model, method="POST"), timeout=5)
                self.assertEqual(denied.exception.code, 401)
                with urlopen(Request(url, data=model, method="POST", headers={"Authorization":"Bearer "+os.environ["CP_SAT_SOLVER_TOKEN"],"Content-Type":"application/json"}), timeout=5) as response:
                    self.assertEqual(json.load(response)["selected"], [0])
        finally:
            server.shutdown()
            thread.join()
            server.server_close()

    def test_exact_choice(self):
        result = solve({"size": 3, "constraints": [
            {"ids":[0,1],"lower":1,"upper":1},
            {"ids":[2],"lower":1,"upper":1},
            {"ids":[0,2],"lower":0,"upper":1},
        ], "qualityDays":[]})
        self.assertEqual(result["status"],"OPTIMAL")
        self.assertEqual(result["selected"],[1,2])

    def test_infeasible(self):
        result = solve({"size":1,"constraints":[
            {"ids":[0],"lower":1,"upper":1},
            {"ids":[0],"lower":0,"upper":0}
        ],"qualityDays":[]})
        self.assertEqual(result["status"],"INFEASIBLE")

    def test_quality_gap(self):
        result = solve({"size":2,"constraints":[{"ids":[0,1],"lower":1,"upper":1}],"qualityDays":[[
            [{"campus":1,"fixed":1,"ids":[]}],
            [{"campus":1,"fixed":0,"ids":[0]}],
            [{"campus":1,"fixed":0,"ids":[1]}]
        ]]})
        self.assertEqual(result["status"],"OPTIMAL")
        self.assertEqual(result["selected"],[0])
        self.assertEqual(result["objective"],0)

    def test_campus_cost(self):
        result = solve({"size":2,"constraints":[{"ids":[0,1],"lower":1,"upper":1}],"qualityDays":[[
            [{"campus":1,"fixed":1,"ids":[]}],
            [{"campus":1,"fixed":0,"ids":[0]},{"campus":2,"fixed":0,"ids":[1]}]
        ]]})
        self.assertEqual(result["selected"],[0])
        self.assertEqual(result["objective"],0)

if __name__ == "__main__":
    unittest.main()
