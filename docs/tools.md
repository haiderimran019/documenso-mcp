# Tools

| Tool                             | What it does                                                                           | Changes anything?           |
| -------------------------------- | -------------------------------------------------------------------------------------- | --------------------------- |
| `documenso_list_envelopes`       | List documents, filter by status (DRAFT, PENDING, COMPLETED, REJECTED, CANCELLED)      | No                          |
| `documenso_get_envelope`         | One document's status and each recipient's signed / sent / opened status               | No                          |
| `documenso_list_templates`       | Templates with their ids and recipient slots                                           | No                          |
| `documenso_create_from_template` | New **draft** from a template, with recipients and optional prefilled fields           | Creates a draft, sends none |
| `documenso_create_from_pdf`      | New **draft** from a local PDF (under 10 MB); adds a signature box per signer          | Creates a draft, sends none |
| `documenso_send_envelope`        | Sends a draft for signing. **Emails real people.** Needs `confirm: true`, drafts only  | Yes, sends emails           |
| `documenso_download_signed`      | Saves the signed PDF of a completed document (default `~/Downloads`), never overwrites | Writes a file locally       |

Safety rules, checked in code:

- Creating a draft never sends email.
- Sending needs `confirm: true` and works only on drafts. Without it, the tool lists the recipients
  and stops.
- `documenso_download_signed` never overwrites a file.
- The two tools that use local files (`documenso_create_from_pdf` and `documenso_download_signed`)
  are turned off in [hosted mode](deploy.md).
