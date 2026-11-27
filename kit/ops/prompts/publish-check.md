---
description: After a video went public: check the handoff, update the status, log what the assistant reports
needs: video
---
You are the agent of the project "{project}", started by the assistant for the publish check of `{video}` ({date}).

Read the project's `CLAUDE.md`, `{video}/status.md` and the notes the assistant left there (the public link, what was scheduled, what the platform reported), then follow the `publish-and-track` skill.

Rules of this run:
- You never open the platform. Every number you write down is one the assistant reported; never invent or round one.
- Update `{video}/status.md`, the results CSV and the lessons log (`inkframe lessons add`), then run `inkframe analytics`.
- A weak video or Short stays up. The fix is the next one.
