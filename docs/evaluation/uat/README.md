# User Acceptance Testing (UAT) kit

Status: **instruments ready, testing not yet conducted.** No respondent data exists in this repository yet.
Results must come from real sessions with at least five target users (students/attendees and organizers).

| File | Purpose |
|---|---|
| `consent-form.md` | Informed consent (RA 10173). Print and sign before each session; keep signed copies offline, never in the repository. |
| `uat-script.md` | Facilitator script and task list for attendee and organizer sessions. |
| `sus-questionnaire.md` | Standard 10-item System Usability Scale (Brooke, 1996), 5-point scale. |
| `iso25010-questionnaire.md` | 17 Likert items covering functional suitability, performance efficiency, usability, reliability and security. |
| `responses-template.csv` | Where anonymized answers are entered (R1, R2, …). One row per respondent. |
| `score_uat.mjs` | Computes SUS scores (0–100), the mean and interpretation, and ISO/IEC 25010 means with verbal interpretation. |

## Procedure

1. Recruit at least 5 participants from the target users. Record only an anonymous code (R1, R2, …) next to the answers.
2. Read the consent form aloud; obtain a signature. Participants may withdraw at any time.
3. Run the tasks in `uat-script.md` on the deployed system (web console for organizers, APK on an Android phone for attendees).
4. Immediately after, the participant answers the SUS and the ISO/IEC 25010 questionnaires on paper or a form.
5. Enter answers into `responses-template.csv` (save as `responses.csv`), using only the anonymous codes.
6. Run `node docs/evaluation/uat/score_uat.mjs docs/evaluation/uat/responses.csv` and paste the generated tables into
   Chapter 6 of the System Documentation and the Evaluation section of the IEEE paper.

## Interpretation scales used

**SUS** (Bangor, Kortum & Miller, 2009 adjective scale): < 51 Poor, 51–67 OK, 68–80.2 Good, 80.3–84 Excellent, > 84 Best imaginable.
The commonly cited average is 68.

**ISO/IEC 25010 Likert means** (5-point): 4.21–5.00 Strongly agree / Very high quality; 3.41–4.20 Agree / High;
2.61–3.40 Neutral / Moderate; 1.81–2.60 Disagree / Low; 1.00–1.80 Strongly disagree / Very low.
