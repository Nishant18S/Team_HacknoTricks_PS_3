# GridSentinel – Technical note (Team HacknoTricks, PS-03)

> Template for the Stage 2 technical note. Replace every [bracket]. Report only aggregated results.

## 1. Problem and approach
GridSentinel ranks areas for theft inspection by expected recovery per inspection, with reasons,
on top of a feeder-level AT&C energy audit. An ESP32 node demonstrates near-real-time energy balance.

## 2. Data
| Source | Use | Licence / terms |
|---|---|---|
| Masked hackathon dataset ([files]) | Training, validation, scoring | Under NDA; kept locally; deleted by 31 Jan 2027 |
| [External source, if any] | [use] | [licence + link] |
| IoT rig telemetry | Demo only | Own data |

Data preparation: [rows, months, cleaning steps, how raw tables were aggregated to area × month].

## 3. Models
| Component | Model | Library / version | Licence |
|---|---|---|---|
| Inspection hit | LightGBM classifier (+ isotonic calibration if ≥ 300 held-out rows) | lightgbm [x.y] | MIT |
| Assessment amount | LightGBM quantile regression (0.1/0.5/0.9) on log1p | lightgbm [x.y] | MIT |
| Anomaly score | Isolation Forest | scikit-learn [x.y] | BSD-3 |
| Explanations | SHAP TreeExplainer | shap [x.y] | MIT |
| Baselines | Logistic regression; median amount; random selection | scikit-learn [x.y] | BSD-3 |

Key settings: [n_estimators, learning_rate, num_leaves …]. Features: see README §10.

## 4. Validation (held-out months [YYYY-MM … YYYY-MM])
| Metric | GridSentinel | Baseline |
|---|---|---|
| PR-AUC | [ ] | [logistic] |
| Hit rate in top 10% of list | [ ] | [random = base rate] |
| Lift vs random | [ ]× | 1.0× |
| Amount RMSLE | [ ] | [median] |
| P10–P90 coverage | [ ] | – |

## 5. Impact assumptions
[Energy input, realisation, cost per inspection, uplift used in the business case – with sources.]

## 6. Security, privacy, responsible AI
Data local only, git-ignored, pre-commit hook; no third-party AI services touch data; RBAC (officer,
manager, admin); JWT in httpOnly cookie; audit log of views/exports/plan saves; ranks areas not
people; fairness cap on repeated inspection; reasons shown for every flag; officers decide.

## 7. How to run
See README.md. Hidden-test scoring: `python ml/scripts/score_hidden.py --history data/raw --test data/test`.
