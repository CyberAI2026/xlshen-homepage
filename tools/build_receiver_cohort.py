"""Build the reception lab's anonymous per-learner summaries from OULAD.

Download the original ZIP from https://doi.org/10.24432/C5KK69, then run
`python tools/build_receiver_cohort.py path/to/oulad.zip` from the repository.
The UCI ZIP used for this release has SHA-256
f2ed1902616c1fe8d2824d872c0b7d2d72be435bf0124d077044fe4be2c6d3e4.

Source: Jakub Kuzilek, Martin Hlosta, Zdenek Zdrahal, Open University
Learning Analytics dataset, CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/).
Dataset paper: https://doi.org/10.1038/sdata.2017.171.
The course, roster, windows, derived metrics and row order are adaptations.
"""

import argparse
import csv
import io
import json
import random
from dataclasses import dataclass, field
from pathlib import Path
from zipfile import ZipFile


COURSE = ("BBB", "2013J")
MIDPOINT = 28
END = 56  # End of the second window, exclusive.
OUTPUT = Path(__file__).resolve().parents[1] / "site/assets/receiver-cohort.json"
MISSING = {"", "?"}


@dataclass
class Window:
    clicks: int = 0
    days: set = field(default_factory=set)
    resources: set = field(default_factory=set)

    def values(self):
        return [self.clicks, len(self.days), len(self.resources)]


def course_rows(archive, filename, expected_columns):
    with archive.open(filename) as raw, io.TextIOWrapper(raw, encoding="utf-8-sig", newline="") as stream:
        reader = csv.reader(stream)
        if next(reader) != ["code_module", "code_presentation", *expected_columns]:
            raise ValueError(f"Unexpected columns in {filename}")
        for module, presentation, *fields in reader:
            if (module, presentation) == COURSE:
                yield fields


def build(archive):
    roster = {}
    registrations = course_rows(archive, "studentRegistration.csv",
                                ["id_student", "date_registration", "date_unregistration"])
    for student, joined, left in registrations:
        if joined in MISSING or int(joined) > 0 or (left not in MISSING and int(left) < END):
            continue
        if student in roster:
            raise ValueError("Duplicated student in the cohort")
        roster[student] = (Window(), Window())
    if not roster:
        raise ValueError("No eligible students")

    activity = course_rows(archive, "studentVle.csv", ["id_student", "id_site", "date", "sum_click"])
    for student, resource, date, count in activity:
        day = int(date)
        if student not in roster or not 0 <= day < END:
            continue
        clicks = int(count)
        if clicks < 0:
            raise ValueError("Negative click count in course log")
        if clicks:
            window = roster[student][day >= MIDPOINT]
            window.clicks += clicks
            window.days.add(day)
            window.resources.add(resource)

    students = []
    for first, second in roster.values():
        combined = [first.clicks + second.clicks, len(first.days | second.days),
                    len(first.resources | second.resources)]
        students.append(first.values() + second.values() + combined)
    # Independent of registration order, raw identifiers and activity rank.
    students.sort()
    random.Random(201310).shuffle(students)
    return {"course": " ".join(COURSE), "source": "https://doi.org/10.24432/C5KK69",
            "license": "CC BY 4.0", "students": students}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path, help="Original UCI OULAD ZIP")
    parser.add_argument("--output", type=Path, default=OUTPUT)
    args = parser.parse_args()
    with ZipFile(args.archive) as source:
        data = build(source)
    args.output.write_text(json.dumps(data, separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"{len(data['students'])} learner rows written to {args.output}")
