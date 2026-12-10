import unittest
from api.solve import solve

class SolverTests(unittest.TestCase):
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
