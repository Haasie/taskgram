# Weekreview (weekly review)

A weekly look at what has gone quiet, with one decision per item. An item disappears as soon as you decide.

- **Route:** `#/weekreview` · **Default:** off · **Folder:** `modules/weekreview/`

## What it shows

| Section | Appears when | Choices |
| --- | --- | --- |
| Projects | an open project in the menu has **no next action** (nothing but inbox/someday tasks, and no *next step* on its radar card), or had **no movement** for 14 days | add a next action, *still fine*, finish project |
| Waiting a long time | a task has been on Waiting for 7 days | keep waiting, today, next week (Monday), someday, delegate, complete |
| Old in the inbox | a task has been in the inbox for 14 days | today, next week, someday, delegate, complete |

- **Movement** is the latest of: a change to the project, a change to one of its open tasks, a completed task. A project
  with a task planned in the future is never called quiet.
- ***Still fine* / *keep waiting*** hides the item until the next review (6 days).
- Waiting tasks with a future start date are left out, and so are tasks an agent recently picked up.
- Two counts at the top: items to review, and tasks completed in the last 7 days next to the 7 days before.

Task decisions work offline; *still fine* and *finish project* on a project need a connection.

## Data in Postgram

| Field | Meaning |
| --- | --- |
| task `metadata.waiting_since` | Day the task went to Waiting. Kept by the Taskgram server, also when the module is off. Without it the last change is used and the row says *unchanged for n days*. |
| task / project `metadata.reviewed_at` | Day you chose *still fine* / *keep waiting* |

## Settings (Settings → Modules → Weekreview)

| Setting | Default |
| --- | --- |
| Project is stalled after (days) | 14 |
| Waiting is long after (days) | 7 |
| Inbox task is old after (days) | 14 |
