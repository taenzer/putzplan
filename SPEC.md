# Putzplan – Specification (MVP)

> Status: 2026-12-02 · Result of a grilling session (42 decisions, see [appendix](#appendix-decision-log)).
> App name still open; working title "Putzplan" (configured in one central place).
>
> **Language convention:** code, specs and documentation are written in **English**.
> The user interface is **German only** (all UI strings centralised, i18n-ready).

## 1. Goal

A lean web app that lets a household (e.g. a shared flat / WG) manage its cleaning schedule:
blocks of tasks are distributed round-robin in fixed **rounds**, every task is actively checked
off and logged, members can help each other, hand tasks over to each other and pause.

## 2. Glossary

The English term is used in code and docs, the German term is the UI label.

| Term (code/docs) | UI label (de) | Meaning |
|---|---|---|
| **Household** | Haushalt | Group sharing one cleaning schedule. A person can belong to several households. |
| **Admin** | Admin | Exactly one per household, configures everything. Role is transferable. |
| **Member** | Mitglied | Every person in the household, including the admin. |
| **Round** | Runde | Recurring period (1, 2 or 4 weeks) for which blocks are distributed. |
| **Block** | Block | Group of tasks (e.g. "Bathroom"). Assigned to one person as a whole. |
| **Task** | Aufgabe | Item of a block. May have subtasks (exactly one level). |
| **Subtask** | Unteraufgabe | Item of a task. |
| **Leaf** | – | Task without subtasks, or a subtask. Only leaves are checked off. |
| **Container** | – | Task with subtasks. Not checked off itself; complete when all its subtasks are done. Due and repeated as one unit with them. |
| **Interval** | Intervall | "Every k rounds", set on tasks only (default 1); subtasks follow their task. |
| **Responsible** | verantwortlich | Person who owns an item in the current round (via assignment or handover). |
| **Help out** | Mithelfen | Checking off someone else's item directly. Shows up in the recap as a takeover. |
| **Handover** | Übergabe | Actively passing responsibility for an item to another person (with a reason). |
| **Rejection** | Zurückweisen | Recipient sends a handover back. |
| **Complaint** | Beanstandung | Re-opening a completed leaf with a reason ("wasn't clean"). |
| **Recap** | Recap | Summary of the previous round (a "pillory"). |
| **Orphaned** | herrenlos | Item without a responsible person (e.g. after a member left). |
| **Fairness hint** | Fairness-Hinweis | Suggestion to hand a task over to someone who hasn't done it in a while. |
| **Inbox** | Neu für dich | In-app notification area. |

## 3. Roles & permissions

| Action | Member | Admin |
|---|:-:|:-:|
| Check off own, others' and orphaned leaves (help out) | ✔ | ✔ |
| Undo own check-offs in the current round | ✔ | ✔ |
| File a complaint on a completed leaf | ✔ | ✔ |
| Hand over own items / reject received handovers | ✔ | ✔ |
| Hand over **other people's** items | ✘ | ✘ |
| Write comments, edit/delete own | ✔ | ✔ |
| Pause oneself for future rounds | ✔ | ✔ |
| Pause other people / the whole household | ✘ | ✔ |
| Edit blocks, tasks, intervals, settings | ✘ | ✔ |
| Create / regenerate invite link, remove members | ✘ | ✔ |
| Transfer admin role | ✘ | ✔ |
| Leave household | ✔ | only after transferring the admin role |

All members see everything: all blocks, responsibilities, reasons, comments, the event log.

## 4. Accounts, households, invitations

- **Login** exclusively via third parties or passwordless: **Google**, **Microsoft**, **email magic link**. No passwords of our own.
- Display name is taken from the provider and is editable.
- **Profile picture** („Profilbild“, account page): everyone has an avatar, shown wherever a person appears (top bar, check-offs by someone else, the others' progress lines, comments, plan column heads, member list). It is either an uploaded **photo** (cropped to a square and scaled to 256 px in the browser; JPEG, PNG or WebP, at most 200 KB) or the person's initial in white on a **colour** chosen from a fixed palette of ten (until one is chosen, a colour derived from the user id). A photo takes precedence over the colour; it can be removed again. This matters most when several members share an initial. Photos are only served to signed-in people who share a household with their owner, and are deleted with the account.
- **Without an invite link**: after the first login → "create household" → the person becomes admin. Further households can be created at any time. Creating a household requires the admin's **display name** (prefilled from the provider if it has one; magic-link sign-ins have none).
- **Multiple households** per person, switchable via a menu.
- **Invitation**: one link per household, multi-use, **valid for 7 days**. The admin can regenerate it at any time (the old one becomes invalid). Open link → log in → join.
- **New members** enter the rotation from the **next round**, but can help out immediately.
- **Leaving / removal** takes effect immediately. The person's open items in the current round become **orphaned** (anyone can check them off, otherwise they appear in the recap under "no one responsible"). History is kept with the person's name.
- **Admin role** is transferable; there is always exactly one admin.
- **Account deletion**: history is kept but anonymised ("Former member").

## 5. Configuration

### 5.1 Structure

```
Household
└── Block            (e.g. Bathroom)        – order defined by the admin
    └── Task         (e.g. Shower)          – leaf or container
        └── Subtask  (e.g. Drain)           – always a leaf
```

- New households start **empty** (no templates).
- Every task and subtask can have an optional short **description** („Beschreibung“, max. 255 characters), e.g. what to use or what to watch out for. It is shown below the item's name in the round, and like everything else in the configuration it takes effect from the next round (§5.3).
- Every task has an **interval** "every k rounds" (k ≥ 1, default 1), whether it has subtasks or not. Subtasks have no interval of their own: they are due together with their task (§7). Blocks have no interval.
- Deleting blocks/tasks = **archiving**; history is preserved.

### 5.2 Household settings

| Setting | Values | Default |
|---|---|---|
| Round length | 1, 2 or 4 weeks | 1 week |
| Start weekday | weekday, starts 00:00 | Monday |
| Time zone | IANA time zone | Europe/Berlin |
| Fairness threshold X | integer ≥ 1 | 2 |
| Household name | text | – |

### 5.3 Changes take effect from the next round

- The admin edits a **draft** at any time. When each round starts, the draft is applied and written into the round as a **frozen snapshot**. Configuration does not change the current round on its own.
- **Apply now** (admin): while a round runs and blocks or tasks have pending changes, the admin can apply them to the running round right away ("Jetzt übernehmen" on the manage page, after a confirmation). The round is re-planned with the draft, as if it had started with it:
  - Blocks and items that stay keep their assignment, responsible person and progress; names, descriptions, intervals and order follow the draft.
  - New tasks join their block with its current holder; new subtasks get their task's responsible person.
  - Items that are no longer due (deleted, or not due under a changed interval) leave the round if they are open; checked-off ones stay, so the recap keeps them. A block left without items leaves the round. A task that changes between leaf and container starts open again.
  - Blocks new to the round are assigned by the app: to the active member with the fewest blocks in the round, then to whoever has gone longest without the block. Existing assignments are not touched.
  - Household settings are not part of it; they keep taking effect from the next round. The other members get a notification.
- Pending changes are visibly marked ("from Mon 14 Dec").
- All members see the **upcoming rounds, expected**, on the plan page (§15): who gets which block, round by round. "Expected", because due-ness depends on what still gets done in the current round; later rounds assume every round before them is completed in full.
- Exceptions (take effect immediately, as they are not task configuration): inviting/removing members, transferring the admin role, entering pauses (which themselves only affect future rounds).

## 6. Rounds

### 6.1 Cadence

- Fixed length per household, starting on the start weekday at 00:00 in the household's time zone.
- Rounds run **automatically** one after another; nobody has to start anything.
- **First round**: the admin sets everything up and clicks "start plan" once. The first round starts on the **next start weekday**; until then the distribution is visible on the plan page (§15).
- **Taking over a running plan**: when starting the plan, the admin can instead pick an **earlier start weekday whose round is still running** (e.g. last Monday with weekly rounds), for households that already run their plan on paper. The first round then runs immediately; everyone who was a member when the plan was started takes part. Rounds that would already have ended cannot be chosen.
- **Manual first assignment**: when starting the plan, the admin can also assign the blocks of the first round by hand (prefilled with the app's suggestion), in any distribution. From the second round on everything is automatic; the rotation (§8) continues from the manual assignment as if the app had made it.

### 6.2 End of round

- Unchecked items **expire** and are logged as "not done". **No carry-over.**
- After the end, nothing can be checked off, undone, complained about, handed over or commented on anymore.
- Handovers and rejections are only possible within the round.

### 6.3 Pauses

- **Pausing a person**: one or more **whole future rounds** are selected (not the current one), round by round on the plan page (§15). Each person for themselves, the admin for everyone. Visible to all.
  - Paused people get **no blocks** in those rounds, **cannot receive handovers** and are **not suggested** by the fairness hint. They may still help out.
  - For spontaneous absence during the current round: use handovers.
- **Pausing the household** (admin only, whole future rounds): the round does not take place and is **frozen**. It does not count towards intervals; the rotation resumes exactly where it stopped. The recap shows "paused".
- If **all** members are individually paused in a round, it is treated as a household pause.

## 7. Due-ness

- A **task** is due in a round if at least k (non-paused) rounds have passed since its **last completion**, or if it has **never** been completed.
- A task and its subtasks are **one unit**: a container counts as completed only in a round in which **all** its subtasks were done, and a due container comes with **all** of its subtasks.
- If a due task expires (for a container: any subtask stays open), the whole task stays due until it is done. The rhythm counts **from the last actual completion**.
- A **block** is due if at least one of its tasks is due. Only due blocks are distributed.
- Within a round, a block contains only its due items.

## 8. Distribution (rotation)

At the start of every (non-paused) round:

1. **Active members** = members not paused in this round.
2. Determine **due blocks** (chapter 7).
3. **Quota**: all due blocks are distributed; every person gets `⌊B/M⌋` or `⌈B/M⌉` blocks (B = blocks, M = active members). Who receives one of the `B mod M` extra slots **rotates**: priority goes to whoever has gone longest without an extra.
4. **Round-robin per block**: every block has its own queue. Priority goes to the person who has **gone longest without** this block (never → first). The basis is the **original assignment**; handovers do not shift the queue.
5. **Matching**: blocks are matched to quota slots so that as many blocks as possible land with their first choice (min-cost assignment, cost = rank in the block's queue). Ties are broken by a fixed order (join order, shifted by one each round) so the result is deterministic.

There is deliberately **no algorithmic workload balancing**. Fairness for rare tasks inside regular blocks is handled by the hint in chapter 11.

## 9. Checking off, helping out, undo, complaints

- Only **leaves** are checked off. **Timestamp and person** are logged.
- A **container** automatically gets its own timestamp when its last due subtask is completed. If a subtask is re-opened afterwards, the container is open again too.
- **Help out**: every member can check off any leaf of any block directly, without an intermediate step. If it is not their own, it appears in the recap as a takeover.
- **Undo**: own check-offs only, current round only.
- **Complaint**: every member can file a complaint, with a **mandatory reason**, on a leaf checked off by **someone else** in the current round. The leaf is open again and lies with the **responsible person** (not with whoever checked it off). Complaints appear in the recap.
- The log is **append-only**: check-off, undo, complaint, handover and rejection are all stored as timestamped events.

## 10. Handover

- Only the **responsible person** can hand over. The admin cannot hand over on behalf of others either.
- **Blocks, tasks and subtasks** can be handed over.
- **Inheritance**: handing over a block includes all its tasks and subtasks; handing over a task includes all its subtasks. Only **open** items the handing-over person is responsible for move. Completed items stay where they are.
- **Reason is mandatory** (short, max. 280 characters).
- Target: an active (non-paused) member other than oneself.
- The handover takes effect **immediately**. The recipient is notified in the app.
- **Rejection**: the recipient can reject the handover, **reason optional**. All items of that handover that are still open and still with the recipient go back to the person who handed them over.
- **Passing on**: the new responsible person can hand over all or part of it again.
- Orphaned items cannot be handed over, only checked off.

## 11. Fairness hint

- Per **task** (level 1, leaf or container).
- A task was "**done**" in a round by whoever checked it off. For containers: whoever checked off most of its subtasks; on a tie, the responsible person. Expired means nobody did it.
- The hint appears for the currently responsible person if they did the task **the last X times it was due, in a row** (X = household setting, default 2).
- Suggested is the active member who has **gone longest without** doing the task (never → first).
- Example text (UI, German): „Du hast *Fenster putzen* die letzten 3 Male gemacht, *Kim* zuletzt vor 9 Runden. Übertragen?"
- One click opens the handover with a **pre-filled reason**. The hint can be dismissed for the current round.

## 12. Comments

- Per **block and round**, as a thread.
- All members can comment, max. **280 characters** per comment.
- Own comments can be edited and deleted during the current round, read-only afterwards.

## 13. Recap

- **Deferred:** not shown in this version; it returns with the statistics of the next version. What follows describes it as planned.
- Shown at the top of the home screen during the **entire following round** (collapsible), visible to all.
- Content:
  1. **Completion rate per person**: completed / responsible leaves at the end of the round (regardless of who completed them), plus "done for others: n". Paused people are shown as "paused".
  2. **Not done, with names**: all expired leaves with the responsible person, or "no one responsible".
  3. **Takeovers & handovers**: who did what for whom, who handed what to whom (incl. reason), rejections, complaints.
- **No ranking**, no titles.
- If the household was paused: "round paused".

## 13a. Statistics

Its own page (`/stats`, bottom-nav item **Statistik**), visible to every member. A first, deliberately small version:

- **Data:** only **closed rounds** (the running round would distort the rate) and only **current members**. Counted in leaves. Range toggle: **all closed rounds** (default) or **the last 4**. A line names the number of rounds and their period.
- **Ranking** (a deliberate exception to "no ranking" in §13, which concerns the recap): by **rate** = leaves a person was responsible for at the end of the round **and checked off themselves** ÷ leaves they were responsible for. Ties are broken by everything they checked off (own + for others); equal values share a place. People with nothing assigned in the range are not ranked.
- **Podium** for places 1–3 (2 – 1 – 3, pedestals rising and avatars popping in one after another, confetti for first place; no motion with reduced motion). Below it two highlights: **most help** (most leaves done for others) and **most done** (all leaves checked off).
- **Table** (all members, viewer highlighted, horizontally scrollable with a sticky name column): place, rate, assigned, done (themselves), done by others, expired, helped others ("Übernommen"), complained about (own leaves that got a complaint), complaints filed, handed over, received, rejected, comments written, rounds taken part in. A collapsible legend explains each column.

## 14. Notifications

MVP: **in-app only**: unread notifications with a count at the top of the home screen ("Benachrichtigungen"); swiping one away or tapping it (which opens the block it is about) marks it as read. They are about
- a received handover,
- a rejection of one's own handover,
- a complaint on a leaf one is responsible for or checked off,
- the start of a new round (new assignment),
- the admin applying changes to the running round right away (§5.3).

No push, no emails (except the magic-link login).

## 15. User interface

- **Mobile-first**, installable as a **PWA**, also usable on desktop. Offline support is not a goal.
- **German only**, all strings centralised (i18n-ready).
- **Home screen** from top to bottom:
  1. **Round and progress**: "Runde 7 (14.12.–20.12.)" with a countdown to the end of the round (whole days while at least one day is left, then hh:mm:ss; its colour shows the urgency and turns neutral once everything is done) and a progress bar of the viewer's top-level tasks ("3/9 erledigt"; a task with subtasks counts once; complained tasks in yellow). Under it, one thin line per other member with tasks in the round shows their progress, counted the same way, with their avatar at its tip (the line in the accent once they are through). A checkered **finish line** runs right of all the bars.
  2. **Notifications** ("Benachrichtigungen", §14)
  3. Recap of the previous round (collapsible) – deferred to the next version (§13)
  4. **My tasks** ("Meine Aufgaben"): own blocks plus individually taken-over items as collapsed cards with a progress ring (all leaves; complained ones in yellow). Expanding a card lists its tasks to check off; subtasks are indented under their task, descriptions sit behind an ⓘ icon, check-offs by someone else show their avatar and "erledigt von …" and open the complaint form when tapped. **Press and hold** a task or subtask (desktop: right-click) to hand it over, or a card's header to hand over the whole block; a bottom sheet asks for the recipient and the reason (§10). A handover to the viewer shows as a note at the top of the expanded card with a "Zurückweisen" button. Fairness hints sit under their task and open the same handover sheet, pre-filled.
  5. **The others** ("Die anderen"): all other blocks, visually reduced, with a small progress ring; expandable for helping out (check off, undo own check-offs, complain about others'), including orphaned items. Tasks with subtasks look as in "My tasks" (progress pie, count, subtasks indented behind a guide line), only smaller and tighter.
- Every card has a small comments badge (count) left of its expand chevron; it opens the block's thread in a bottom sheet (§12).
- **Rewards**: confetti and a short two-note "pling" when checking off, a "Super!" when a card is complete and a full-screen "Alles erledigt!" with a short fanfare once all of one's own tasks of the round are done. The sounds are synthesised in the browser and follow the device's silent mode where the browser allows it.
- Bottom navigation: **Start**, **Plan**, **Statistik**, **Verwalten**. The top bar shows the household name with the **current page's title** under it ("Start", "Plan", "Statistik", "Verwalten", …); pages show no large title of their own. On the right of the top bar: a **help** icon (question mark) and the viewer's avatar, which leads to the account page. Further: household switcher (icon right next to the household name in the header, vertically centred on the name; only shown to members of more than one household; lists all households and "create another household", which is also on the account page).
- **URLs carry no household id** (`/`, `/plan`, `/manage`, …): the app shows the **active household**, kept in a cookie and set by the switcher (and on creating or joining a household); without a valid one, the user's first household. Old links of the form `/h/<id>/…` make that household active and continue at the same page.
- **Plan page** ("Plan"): who does what when, as a grid: one row per round, one column per member (the viewer first, as "Du", marked only in the column head – their avatar with an accent ring, name in the accent; green blocks mean "done" only). The column heads form a row of their own in the style of the date tiles ("von" / "bis" over the dates, avatar and name over each member) and stay fixed at the top; the page has no visible title above them. Each row starts with two small calendar tiles for the round's first and last day (day of month over the short month, e.g. "21 Dez" and "27 Dez"; filled in the accent for the running round, hatched when the round is paused, muted when it is over); a thin separator with the month name marks where the start month changes. The page opens with the running round as it stands (blocks with their current holder) as the **top row**. **Scrolling down** shows upcoming rounds as expected, loaded lazily 8 at a time as the end comes near (the first 12 come with the page, at most 52 are planned ahead). Scrolling up stops at the running round: **past rounds** take a deliberate pull beyond the top, like pull-to-refresh ("Ziehen für frühere Runden" → "Loslassen …"; on desktop a fresh wheel or trackpad scroll up at the top – the momentum of scrolling up to the running round does not count; keyboard users get a button on focus). The browser's own pull-to-refresh is off on the page while this is possible. Once pulled, past rounds load 8 at a time while scrolling further up, back to the first round. A cell shows the member's blocks, "frei", or "Pause" on a hatched background. In past rounds each block shows **what got done**: a check when complete, otherwise done/total (amber; red when nothing was done). Blocks held by no current member (orphaned, or a former member's in past rounds) get a column "Andere"; a round that does not take place (household pause, or everyone paused) is one hatched box across all member columns ("Pause · ganzer Haushalt" / "alle pausiert"). Tapping a cell opens a bottom sheet with that member's blocks and (due) tasks and subtasks in that round, ticked off as they were done in past and running rounds; in an upcoming round it also holds the **pause switch** (one's own cell; the admin's every cell). Tapping a round's date tile (admin) or its pause box opens the round's pause sheet: the switch for the whole round (admin only) and the members' pause switches (one's own; the admin's all). Changes apply immediately and recompute the upcoming rounds.
- **Help page** ("Anleitung", `/help`): every feature explained in plain words, one short section each (idea, home screen, progress, checking off, helping out, complaints, handovers, fairness hint, comments, notifications, plan, pauses, managing blocks, inviting, account), with a table of contents and screenshots of a demo household that follow the device's light or dark mode.
- **Manage page** ("Haushalt verwalten"): one central place with tabs for the configuration (blocks & tasks), members & invitation, and the household settings. Every member sees it read-only (§3); only the admin gets the editors, the invite link, the member actions and the "start plan" step while the plan has not started.
- **Block editor** (admin): blocks are cards listing their tasks, without any settings in the list. Tapping a task opens a bottom sheet with its name, description, interval ("Wiederholen", collapsed by default) and subtasks; a subtask opens in the same sheet with a way back (name and description only). Press-and-hold and drag (mouse: just drag) reorders blocks, tasks and subtasks; swiping left deletes after a confirmation; a pencil next to a title toggles renaming; a floating + button opens a small menu to create a block or a task. Keyboard: Alt+↑/↓ moves the focused row, Delete deletes it.

## 16. Technology & operations

| Topic | Decision |
|---|---|
| Framework | **Next.js** (App Router, TypeScript) |
| Auth | **Auth.js**: Google, Microsoft Entra ID (personal + organisational accounts), email magic link via **existing SMTP** |
| Database | **PostgreSQL** via **Drizzle ORM** |
| Hosting | **Own server**, Docker Compose (app + Postgres). TLS / reverse proxy via the server's existing infrastructure. |
| Secrets | OAuth client secrets, SMTP credentials, `AUTH_SECRET` only via environment variables, never in the repo |
| Round transitions | Time-based and **lazy**: an idempotent `advanceRounds(household)` runs on every access (in a transaction with a lock) and creates/closes due rounds, including several missed ones. No cron needed. |
| Backups | Regular `pg_dump` (operational recommendation) |

## 17. Data model (sketch)

```
user, account, session, verification_token      – Auth.js standard tables; user also has
                                                    avatar_color?, avatar_version? (null = no photo)
user_avatar(user_id, content_type, data, updated_at)  – uploaded profile photo

household(id, name, timezone, round_length_weeks, start_weekday,
          fairness_threshold, plan_started_at,
          first_round_starts_at, first_round_assignments?) – draft settings; manual
                                                    assignment of the first round (§6.1)
membership(household_id, user_id, role[admin|member], joined_at, left_at)
invite(household_id, token, expires_at, created_by, revoked_at)

block(id, household_id, name, position, archived_at)            – draft
task(id, block_id, parent_task_id?, name, description?, position,
     interval_rounds?, archived_at)                             – draft; interval on tasks only, subtasks follow

pause(household_id, user_id?, from_date, to_date, created_by)   – user_id null = whole household;
                                                                  UI selects rounds, stored as date range
round(id, household_id, seq, active_seq?, starts_at, ends_at,
      status[active|closed|paused], settings_snapshot,
      config_applied_at?)                                       – active_seq counts non-paused rounds only;
                                                                  config_applied_at: last "apply now" (§5.3)
round_block(id, round_id, block_id, name, position,
            assigned_user_id)                                   – original assignment (basis of rotation)
round_item(id, round_block_id, task_id, parent_item_id?, name, description?,
           is_leaf, interval_rounds?, responsible_user_id?,     – null = orphaned
           completed_at?, completed_by?)                        – cache; source of truth is the event log

handover(id, round_id, from_user_id, to_user_id, root_kind[block|item],
         root_id, reason, created_at, rejected_at?, reject_reason?)
handover_item(handover_id, round_item_id)

event(id, household_id, round_id, actor_user_id, type, round_item_id?,
      payload, created_at)                                      – append-only:
      checked | unchecked | complained | container_completed | container_reopened |
      handed_over | handover_rejected | expired
comment(id, round_block_id, author_user_id, text, created_at, edited_at?, deleted_at?)
notification(id, user_id, household_id, type, payload, created_at, read_at?)
hint_dismissal(round_item_id, user_id)
```

Important for later statistics: all events are logged completely and immutably; round snapshots preserve names and structure as they were at the time.

## 18. Out of scope for the MVP

- Statistics beyond the first version in §13a (charts over time, per task, per block)
- Push notifications, email notifications, reminders
- Templates for new households
- Additional UI languages (English)
- Effort points / algorithmic workload balancing
- Offline mode
- Final app name

## 19. Details fixed while writing (please review)

These points were not asked individually but were fixed while writing the spec, consistent with the decisions:

1. A new task is due immediately in the first round after it takes effect ("never completed"). A new subtask comes along the next time its task is due.
2. Recap completion rate = completed / responsible leaves at round end, regardless of who completed them. Helping out is counted separately.
3. A rejection only returns the still-open items of the handover that are still with the recipient.
4. Complaints exist only for leaves and only for other people's check-offs (own → undo).
5. Orphaned items cannot be handed over.
6. Reasons for handovers and complaints: max. 280 characters.
7. Changing the start weekday: the first round after the change starts at the end of the current round and ends on the new start weekday closest to its regular end (transition round). Changing the round length takes effect from the next round.
8. Pauses are selected as rounds in the UI and stored internally as a date range. A person counts as paused for a round if its start date lies within the range. Un-pausing one round of a longer pause splits the range around it.
9. If all members are individually paused, the round counts as a household pause (frozen).
10. The fairness hint can be dismissed per round.

---

## Appendix: decision log

| # | Topic | Decision |
|---|---|---|
| 1 | Round cadence | Fixed length per household (1/2/4 weeks, default 1), fixed start weekday 00:00 (default Monday), automatic |
| 2 | Distribution | Automatic round-robin |
| 3 | Frequency | Interval per task ("every k rounds"), subtasks follow their task; a block is only distributed if something in it is due |
| 4 | Fairness | No algorithmic balancing; instead a hint suggesting a handover |
| 5 | Blocks per person | No fixed n; all due blocks are distributed evenly ±1, the extra rotates |
| 6 | Checking off | Leaves only; containers get an automatic timestamp when all children are done |
| 7 | End of round | Open items expire and are logged, no carry-over; recap of the previous round |
| 8 | Rhythm | Interval counts from the last completion; undone items stay due (a task with an open subtask repeats as a whole) |
| 9 | Recap | Completion rate per person, not-done with names, takeovers & handovers; no ranking |
| 10 | Helping out | Check off directly, logged |
| 11 | Undo | Undo own check-offs + complaints with reason |
| 12 | Handover | Immediate, rejectable, reason mandatory |
| 13 | Handover levels | Block, task and subtask; inherited downwards; only open items move |
| 14 | Rejection | Reason optional |
| 15 | Fairness hint | "Done" = who checked it off; threshold X (default 2); suggestion = longest without |
| 16 | Comments | Everyone, max. 280 characters, own editable during the current round |
| 17 | Pause – who | Each person for themselves, admin for everyone |
| 18 | Pause – how | Select whole future rounds |
| 19 | Household pause | Frozen (doesn't count for intervals or rotation) |
| 20 | Households | Multiple per person |
| 21 | Admin | Exactly one, transferable |
| 22 | Invitation | Multi-use link, valid 7 days, regenerable |
| 23 | Leaving | Open items become orphaned |
| 24 | First round | Admin clicks "start plan", starts on the next start weekday |
| 25 | Config changes | From the next round; pending changes marked + preview for everyone |
| 26 | Notifications | In-app only |
| 27 | Login | Google, Microsoft, email magic link |
| 28 | Hosting | Own server, Docker Compose |
| 29 | Stack | Next.js + Auth.js + Postgres (Drizzle) |
| 30 | Mail | Existing SMTP |
| 31 | UI | Mobile-first PWA, German only |
| 32 | Round-robin | Per block, longest-without first, then balance to ±1 |
| 33 | Home screen | Inbox → recap → my tasks → the others |
| 34 | Templates | None; households start empty |
| 35 | Name "sprint" | "Round" (UI: „Runde") |
| 36 | Name "block" | "Block" |
| 37 | Name "group" | "Household" (UI: „Haushalt") |
| 38 | Name "owner" | "Admin" |
| 39 | Name "recap" | "Recap" |
| 40 | App name | Later; working title "Putzplan" |
| 41 | Admin intervention | Admin may not hand over on behalf of others |
| 42 | Language | Code, specs and docs in English; UI in German |
| 43 | Statistics | Own page; podium by own-completion rate over closed rounds plus a table of counts; the one place with a ranking |
