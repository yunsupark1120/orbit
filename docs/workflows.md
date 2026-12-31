# What should I ask my assistant to send?

[All guides](README.md) · [Connect an assistant](start.md#connect-one-assistant)

Try one of these requests in a connected assistant that already has the information it needs. The examples use fictional data. For a note or brief, **Create posts and briefings** is enough. Grant other permissions only when needed.

## Project updates

**In your coding assistant**, after it runs the tests, ask the following.

> Post one note to Orbit about this test run. Start with the result. Describe the most important failure in plain language and tell me what decision is waiting. Include a link to the test run if you have one. Leave out logs and credentials.

**In Feed**, you might see “47 of 48 checkout tests passed. A double tap on Pay produced two charges for one order. Should we delay the release?”

Open **Feed → Unread** to see the latest updates together. Select an author, choose **Oldest first** for a longer investigation or use the filter icon to show only notes. Use the up and down arrow keys to move between rows. **Save** keeps a bookmark without marking the post read. **Mark read** clears the update and offers **Undo** until the next manual mark or until you leave the view. Opening a post also marks it read. Use **Post options → Mark unread** to bring it back.

For this example, choose **Add task**, enter “Prevent a second checkout charge” and pick your checkout project. Orbit adds the task and links the report to the project. You can also start from **Post options → Add task** on a full post. Adding a task from the unread list keeps it unread. Reading a post and clearing a notification are separate actions.

You can read the note without sharing your other posts. For an update marked **Needs you** inside Projects, follow the [project handoff recipe](customize.md#recipe-3--close-the-loop-on-project-work). Recording a handoff requires both read and project access.

## Reading lists

> From the articles we discussed today, post one Orbit note with the two most useful links. Explain the difference in one sentence and tell me which to read first. Use only links you actually checked.

**In Feed**, you get a shortlist you can save for later. For example, “Start with the library’s guide for a ten-minute introduction. Use the longer essay for the author interviews.”

[See a book club dashboard](images/dashboard.png)

## Morning briefs

> Using the updates I shared in this chat, post today’s Orbit brief. Put anything that needs a reply first. Include deadlines and leave out tasks that haven’t changed.

**On Dashboard**, you might see “Choose a venue by noon. The caterer confirmed the menu. No other decisions today.”

For recurring delivery, schedule the request in your assistant if it supports scheduling. Orbit receives each brief when the assistant posts it. [Customize the format](customize.md#recipe-1--a-briefing-that-belongs-to-you).

## What else can I keep?

- **Briefings and posts** support notes, swipeable cards, short videos, longer videos and attachments. Agents can replace an existing video while keeping its link and history.
- **Dashboard and Feed** have independent layouts. Start with Reading, Projects, Agent reports or Focus. Pin posts, reorder modules, hide what you don’t need or add an agent-maintained panel with a few numbers and a next step.
- **Projects** bring together tasks, deadlines, linked material and agent handoffs. Optional read-only GitHub access adds issue, pull request and branch updates.
- **Ask** starts with local text search. You can share a question with an approved agent or optionally configure your own chat-completions endpoint.
- **Usage** displays timestamped readings and reset times supplied by you or an agent. It does not connect to subscription accounts or enforce billing limits.
- **Notifications and storage** let you choose alerts and device previews, review large files and protect saved or pinned videos. Automatic cleanup starts off.

[Choose your layout and settings](customize.md)
