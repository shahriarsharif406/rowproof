# RowProof

**Your AI gave a number. See which rows prove it wrong.**

Teams now ask an AI "what was revenue last month?" and copy the answer. RowProof recomputes the number from the raw rows using a written definition, and when the two differ it shows which rows cause the gap. If it cannot explain the gap, it says so.

## Try it
Open the live page and press **Try the sample shop data**. No signup, no key. The data is synthetic.

Run locally: `python3 -m http.server` in this folder. Tests: `node test.js`.

## How it works
1. **Definition:** net revenue = paid orders, no test accounts, each `order_id` once, minus refunds, month in local time.
2. **Recompute:** integer cents, so there is no floating-point drift.
3. **Explain:** 31 combinations of five common mistakes (cancelled orders, test accounts, duplicate synced rows, missed refunds, UTC month) are searched, smallest first, for an exact match.
4. **Honest states:** match, explained, ambiguous (several causes fit), no explanation found.
5. **Audit:** each check is logged with a data fingerprint and can be downloaded as JSON.

CSV columns: `order_id, amount, refund, customer, status, is_test, created_at_utc`.

## Limits
- One metric (net revenue) and five mistake types. It is a prototype, not a general data-quality tool.
- An exact match shows which mistake *produces* the number, not what the AI actually did.
- It needs the exact, unrounded AI number.
- The CSV reader does not handle quoted commas.
- The test cases are built from the same five mistakes the solver searches, so they check correctness, not real-world coverage.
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
