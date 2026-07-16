# Backend Report

- Branch: `task/003-backend`
- Changed files:
  - `server.py`
  - `docs/task_003/backend/report.md`

## Implementation

- Implemented `classify_issue()` to follow `tasks/acceptance.json`.
- Priority rules now match the grading table:
  - `P0` for high-severity system or multi-device issues.
  - `P0` for repro rate `>= 70` in critical areas.
  - `P1` for medium severity, repro rate `>= 40`, or app-wide impact.
  - `P2` otherwise.
- Required tests now include:
  - `Smoke` always
  - `Regression` for `P0` and `P1`
  - `Device Matrix` for multi-device impact
  - area-specific tests for Camera, Battery, Connectivity, and Foldable UX
- Owner review and owner assignment now follow the acceptance rules.
- Duplicate required tests are removed while keeping order.

## Test Results

- `py scripts/check_api.py` -> PASS

## Remaining Risks

- The backend assumes incoming triage payloads use the fields defined by the acceptance table.
- Invalid or unexpected input values are classified conservatively, but no extra schema validation was added because the acceptance rules did not require it.
