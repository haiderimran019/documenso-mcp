# 60-second demo script

**Goal:** show an AI assistant preparing and sending a real e-signature request, safely, in one minute.

**Setup (before recording)**

- Local Documenso running (`documenso-local`), signed in, with a template called **Mutual NDA**
  that has one SIGNER slot and a signature field.
- Claude Code connected: `claude mcp list` shows `documenso` as connected.
- Screen layout: Claude Code terminal on the left, Mailpit (http://localhost:8025) on the right.
- Mailpit inbox emptied. Terminal font large (at least 18 pt). Notifications off.

| Time      | On screen                                       | You type / say                                                                                                                                                                   |
| --------- | ----------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0:00–0:08 | Title card: "Documenso MCP server (unofficial)" | Say: "Sending a contract for signature usually takes ten clicks. Here it's one sentence."                                                                                        |
| 0:08–0:18 | Claude Code                                     | Type: **"Using the documenso server, list my drafts."** Claude lists drafts (or says there are none).                                                                            |
| 0:18–0:32 | Claude Code                                     | Type: **"Create a draft NDA from my Mutual NDA template for alex@example.com, Alex Rivera."** Claude finds the template and creates a draft. Point out: "Nothing has been sent." |
| 0:32–0:45 | Claude Code                                     | Type: **"Send it."** Claude shows the title and recipient and asks you to confirm. Say: "It always asks before emailing anyone." Type: **"Yes, send it."**                       |
| 0:45–0:55 | Mailpit                                         | The signing email from Documenso arrives. Click it to show the "Sign document" button.                                                                                           |
| 0:55–1:00 | End card                                        | Show: "npx -y @haiderimran019/documenso-mcp · github.com/haiderimran019/documenso-mcp · Unofficial, not affiliated with Documenso"                                               |

**Tips**

- Do one dry run first, then delete the test draft in Documenso so the list is short.
- If Claude asks which template, answer "Mutual NDA". Keep the cut if it looks natural.
- Record at 1080p or higher. Trim dead time while Claude thinks, but don't speed up the confirmation step.
