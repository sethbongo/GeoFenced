# GeoAttend: Geofenced Event Attendance with QR Codes

## System Documentation (D1)

ITSD 85 Final Project

Prepared by: *(team members — to be filled in by the team)*

Instructor: *(to be filled in)*

Version 1.0, December 2026

---

### Contents

1. [Introduction](ch1-introduction.md)
2. [Review of Related Literature and Systems](ch2-related-literature.md)
3. [Requirements Specification](ch3-requirements.md)
4. [System Design](ch4-system-design.md)
5. [Implementation](ch5-implementation.md)
6. [Testing and Evaluation](ch6-testing-evaluation.md)
7. [Deployment and Operations](ch7-deployment-operations.md)
8. [Summary, Conclusions and Recommendations](ch8-summary.md)
9. [References](references.md)

Appendices

- A. API reference — [`docs/03-api/openapi.yaml`](../03-api/openapi.yaml), served live at `/api/docs`
- B. Diagrams — [`docs/diagrams`](../diagrams/README.md)
- C. Evaluation results — [`docs/evaluation/results/latest.md`](../evaluation/results/latest.md)
- D. UAT instruments — [`docs/evaluation/uat`](../evaluation/uat/README.md)
- E. Requirements checklist — [`REQUIREMENTS_CHECKLIST.md`](../../REQUIREMENTS_CHECKLIST.md)
- F. Operations runbooks — [`docs/operations`](../operations/README.md)
- G. User manual — [`docs/02-user-manual`](../02-user-manual/user-manual.md)

To produce a single PDF, concatenate the chapter files in order (for example with Pandoc:
`pandoc README.md ch*.md references.md -o GeoAttend-System-Documentation.pdf --toc`). Mermaid diagrams can be exported
to images with the Mermaid CLI or copied from a rendered GitHub view.
