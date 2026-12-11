# Manual test checklist (MCP Inspector)

Use your **local** Documenso (`documenso-local`) and a token in `.env`:

```bash
cp .env.example .env   # then paste your token into .env
npm run inspect        # builds, then opens the Inspector in your browser
```

In the Inspector: **Connect**, open **Tools**, **List Tools**. You should see 7 tools.
Open http://localhost:8025 (Mailpit) in another tab.

Setup once: in Documenso, create a template with one SIGNER recipient and a signature field
(Templates > New template). Keep a small PDF on disk, e.g. `tests/fixtures/test.pdf`.

| #   | Tool                             | Good input                                                                                                               | Correct result                                                                                      | Bad input                                                                  | Correct result                                                           |
| --- | -------------------------------- | ------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| 1   | `documenso_list_envelopes`       | `{}`, then `{"status":"DRAFT"}`                                                                                          | A line per document: `title \| STATUS \| n/m signed \| created … \| id: …`, or "No documents found" | `{"perPage":500}`                                                          | Input validation error (max 100)                                         |
| 2   | `documenso_get_envelope`         | `{"envelopeId":"<id from #1>"}`                                                                                          | Status, signed count, one line per recipient with signed/sent/opened                                | `{"envelopeId":"envelope_doesnotexist"}`                                   | `isError`, "Not found (404) … Check the id"                              |
| 3   | `documenso_list_templates`       | `{}`                                                                                                                     | Your template with `id` and slots like `#12 SIGNER`                                                 | `{"page":0}`                                                               | Input validation error                                                   |
| 4   | `documenso_create_from_template` | `{"templateId":"<tpl id>","recipients":[{"email":"you@documenso.local","name":"You"}]}`                                  | "Created a DRAFT … Nothing has been sent", a draft id. Mailpit: **no** new email                    | `{"templateId":"<a document id>","recipients":[{"email":"a@b.c"}]}`        | `isError`, "is a document, not a template"                               |
| 5   | `documenso_create_from_pdf`      | `{"filePath":"<abs path>/tests/fixtures/test.pdf","title":"Manual test","recipients":[{"email":"you@documenso.local"}]}` | "Created a DRAFT", draft id; signature box on page 1 when opened in Documenso. Mailpit: no email    | `{"filePath":"~/nope.pdf","title":"x","recipients":[{"email":"a@b.c"}]}`   | `isError`, "File not found"                                              |
| 6   | `documenso_send_envelope`        | `{"envelopeId":"<draft id from #5>","confirm":true}`                                                                     | "Sent … Documenso is emailing: …"; the email appears in Mailpit within seconds                      | Same draft id **without** `confirm`; then a PENDING id with `confirm:true` | `isError` "confirmation required" (lists recipients); then "not a DRAFT" |
| 7   | `documenso_download_signed`      | Sign the document from the Mailpit email, then `{"envelopeId":"<that id>"}`                                              | "Saved the signed PDF …" with a path in `~/Downloads`; the PDF opens and shows the signature        | `{"envelopeId":"<a PENDING id>"}`                                          | `isError`, "not COMPLETED … Still waiting on: …"                         |

Also check:

- [ ] Wrong token in `.env` → every tool returns "Documenso rejected the API token (401)…"
- [ ] Wrong base URL (e.g. `http://localhost:3000`) → "not JSON … should end with /api/v2" or a 404 hint
- [ ] Documenso stopped (`docker compose stop documenso`) → "Could not reach Documenso …"
- [ ] The token never appears in any tool output or in the Inspector's server log pane
