"""Made-up data in the F1DB shape. For tests only: never publish it."""


def result(pos, driver, team, grid, points):
    return {"positionNumber": pos, "driverId": driver, "constructorId": team,
            "gridPositionNumber": grid, "points": points}


def race(i, year, rnd, day, results):
    standings = [{"positionDisplayOrder": n, "positionText": str(n), "driverId": f"d{n}",
                  "points": 100 - n * 10} for n in (1, 2, 3, 4)]
    teams = [{"positionDisplayOrder": n, "positionText": str(n), "constructorId": f"t{n}",
              "points": 150 - n * 20} for n in (1, 2)]
    return {"id": i, "year": year, "round": rnd, "date": day, "time": None,
            "grandPrixId": "gp", "circuitId": "c", "courseLength": 5.0, "turns": 15,
            "laps": 55, "raceResults": results,
            "driverStandings": standings if results else None,
            "constructorStandings": teams if results else None}


DB = {
    "drivers": [{"id": f"d{n}", "name": f"Sample Driver {n}"} for n in (1, 2, 3, 4)],
    "constructors": [{"id": f"t{n}", "name": f"Sample Team {n}"} for n in (1, 2)],
    "circuits": [{"id": "c", "fullName": "Sample Circuit", "placeName": "Sample City",
                  "countryId": "x"}],
    "countries": [{"id": "x", "name": "Sampleland"}],
    "grandsPrix": [{"id": "gp", "fullName": "Sample Grand Prix"}],
    "races": [
        race(1, 2024, 1, "2024-12-08", [result(1, "d1", "t1", 1, 25), result(2, "d2", "t1", 2, 18),
                                        result(3, "d3", "t2", 4, 15), result(4, "d4", "t2", 3, 12)]),
        race(2, 2025, 1, "2025-12-07", [result(1, "d2", "t1", 3, 25), result(2, "d1", "t1", 1, 18),
                                        result(3, "d4", "t2", 2, 15), result(None, "d3", "t2", None, None)]),
        race(3, 2026, 1, "2026-12-06", None),
    ],
}
