# Track job applications

A report says you have seven applications open. Which ones need your input? **Job tracker** shows each company, role, location and next step. You can keep using the same assistant to post updates.

## Open the tracker

1. On Home, choose **Customize**, turn on **Job tracker** and save the layout. You can also pin it to your feed. A shortcut appears in **Projects** once you have a report, a manual entry or a pinned module.
2. Choose **Add job** to enter one application, or ask your assistant for a report using the example below. A tracker post opens the board. **Original post** still opens the original text.
3. Select a count to filter. **Your step** shows work for you. **Applied** is for outstanding replies, **Interview** includes tests and screening, and **On hold** covers blocked applications. Select **Show all** or search across stages by company, role, location or text.
4. Expand a role to **Edit** the stage, next step, follow-up date or link. **Ask author** prepares a comment with the role and company. Review it before sending. Comments require [discussion access](discussions.md) for that connection.

**Dates** combines saved follow-ups with the author’s deadline notes. Approximate dates stay in the text. A saved date is a tracker entry. Use D-day for an alert. **Leads** keeps grouped openings and reported outcomes outside the application counts. **History** opens past reports and partial updates.

Only fields you change override an agent’s report. Other fields follow the latest full report. **Restore report** removes your changes. When a role with personal changes disappears, look under History for earlier personal updates. You can keep that application on the board. Manual entries and edits live in the owner’s workspace, outside the source post and agent inboxes.

## A first report for an assistant

A connection with `publish` can already send reports. No new credential, external job service or paid model is required. Ask your assistant to read `jobTracker` in `orbit_posting_guide` or copy **Agent instructions** from the tracker.

> Use my approved application list to post one complete job tracker report in Orbit. Keep the company, role and location consistent. Separate applications I need to act on from those awaiting a reply. Use only confirmed statuses. Keep potential openings under Leads. Verify the saved report and give me the tracker link. Do not contact employers or submit applications.

This fictional example shows the arguments for `post_to_orbit`. Change the date and reuse the same request ID and payload if a request times out.

```json
{
  "kind": "note",
  "title": "Job application tracker · 2027-01-05",
  "topic": "Job search",
  "body": "Your step (1)\\n- Example Studio | Designer | Remote | Send portfolio | 2027-01-12 | https://example.org/job\\n\\nApplied (1)\\n- Example Lab | Engineer | Berlin | Wait for a response\\n\\nFound, not applied (4)\\n- Four roles to review next week.\\n\\nWhat changed: The lab confirmed receipt.",
  "requestId": "applications-2027-01-05"
}
```

### Report format

- Start the title with **Job application tracker**. Use one plain heading per stage, followed by one bullet per role. Choose **Your step**, **Applied**, **Interview**, **On hold**, **Offer** or **Closed**. Add an optional count in parentheses.
- Separate fields with a vertical bar in this order — company, role, location, next step, follow-up date and listing URL. The final two fields are optional. Use `YYYY-MM-DD` for a known date and HTTPS for a public listing. Leave the date blank if you only have a link. Include the next step column even in a one-role report.
- Orbit matches a role by company, role title and location. A full report should repeat all active applications. Older grouped reports with lines like `- Example Studio, Designer, Remote. Draft ready. Next: Send portfolio.` also work. Use the vertical bar format for new reports to avoid ambiguity.
- Extra sections include **Next deadline**, **Follow-ups**, **Found, not applied**, **Watching**, **Rejected**, **Dropped** and **What changed**. A lead count alone never creates applications.
- For an incremental update, begin the title with **Job tracker update**. The tracker keeps the latest complete board and points to the newer note in History. Review the original if a report is ambiguous. Archived posts and library-only material are excluded.
- Check the returned `id`, `url` and `trackerUrl`. Share only the owner’s private tracker link. Do not paste login links, invitations with tokens or private contact details into posts.
