# RowProof

**Your AI gave a number. See which rows prove it wrong.**

Teams now ask an AI "what was revenue last month?" and copy the answer. RowProof recomputes the number from the raw rows using a written definition, and when the two differ it shows which rows cause the gap. If it cannot explain the gap, it says so.

## Try it
Open the live page and press **Try the sample shop data**. No signup, no key. The data is synthetic.

Run locally: `python3 -m http.server` in this folder. Tests: `node test.js`.

## How it works
1. **Your definition:** pick net revenue, order count or average order value, and switch each rule on or off.
2. **Recompute:** integer cents, so there is no floating-point drift.
3. **Read the AI's number as written:** paste the number or the whole answer; if more than one number could be meant, it asks instead of guessing. `988,243.08` must match to the cent; `0.988M` is matched within its rounding, and the screen says so.
4. **Explain:** every combination of the active rules being broken (up to 31) is searched, smallest first.
5. **Honest states:** match, explained, ambiguous (several causes fit), no explanation found. A near miss is labelled a lead, not proof.
6. **Take it with you:** copy the finding as a short message, or download the audit log with a data fingerprint.

## Your own CSV
Needs an order id, amount, status and date (`YYYY-MM-DD`, optionally with time and offset). Refund, customer and test flag are optional. If the column names differ, the app asks which is which. Quoted fields and comma, semicolon or tab files are read. Paid statuses are `paid`, `completed` and `succeeded`.

## Limits
- Three metrics and five mistake types. It is a prototype, not a general data-quality tool.
- A match shows which mistake *produces* the number, not what the AI actually did.
- A rounded number is weaker evidence: more causes can fit it.
- One row per order. Files with one row per line item are not supported.
- Dates such as `03/04/2026` are refused because day and month cannot be told apart.
- The test cases are built from the same mistakes the solver searches, so they check correctness, not real-world coverage.
- The optional Gemini button needs your own key and has not been tested with a live key.

## How this differs from related work
- **Data observability tools** (Monte Carlo, Soda, Great Expectations) watch pipelines and data quality rules. RowProof starts from one reported number and works back to rows.
- **Project Blackbox** (a DataHub hackathon winner) traces a metric jump to its root cause. RowProof checks whether a stated number follows from the rows at all.
- "Tie-out" is an established accounting practice and RowProof does not claim to have invented it.

## Stack
Plain HTML, CSS and JavaScript. The 3D view is drawn on a 2D canvas, no libraries. Fonts: Bricolage Grotesque and IBM Plex Mono (SIL Open Font License), self-hosted.

## Use of AI
The code, design and text were produced with an AI coding assistant (Claude) under the direction of the project owner.

## License
MIT
