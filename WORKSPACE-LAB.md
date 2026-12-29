# Workspace lab

Start the app with start-local-ai.bat. If it was already running during an update, stop it normally and start it again, then refresh the browser.

## Continuous sessions

Open **Self-talk**, enter a goal, and press **Start self-talk**. It runs until you press **Stop**, close the server, or an error occurs. Windows receives an awake request for the duration of self-talk. The request is released when the session ends.

The optional moving screen saver covers the browser tab after 60 seconds of inactivity. Move the pointer or press a key to reveal its controls. Choose **Show workspace** to dismiss it or **Stop** to end self-talk. The browser must remain open and visible for the screen saver to appear. Windows may still turn the display off.

The **Round table** also continues until stopped. Full turns are logged under data/roundtables. Recent turns appear in the app and are saved to the library when stopped. Tool sessions finish when the model answers, encounters a repeated tool call, or is stopped.

## Workspace lab

Enable **Workspace lab** in Self-talk to let the planner choose among the actions you select. It can propose an exact edit to a selected UI file, compose a reusable tool from supported local operations, ask a second reviewer role, or use a local tool. Both roles use the same loaded Qwen model.

Open **Review changes & tools** to inspect proposals. Approval installs a tool or applies the displayed UI edit. Applied files are backed up under data/evolution and can be rolled back from the review queue. Refresh the browser after applying or rolling back UI changes. If the interface fails to load, restore the corresponding .backup file to its original UI filename while the app is stopped.

JavaScript edits require Node.js for a syntax check before application.

Approved tools appear under **Productivity → Lab tools**. The lab can also use approved tools. Tool composition currently supports text statistics, sorting lines, calculation, conversion, time, date arithmetic and workspace lists.

Choose **Save practice notes** to reuse recent topic-matched notes during the session and save recent turns to the library when stopped. Full practice notes are in data/evolution/notes.jsonl. These are unverified model outputs.

For weight training, also select **Train replacement adapters**. After four practice notes, the lab attempts a one-minute adapter-training batch using those notes and non-generated library references. It requires at least one reference and 1,500 MB of available RAM. Existing unrelated candidates are preserved. The active model stays unchanged until you activate a saved replacement in Models & training. Stop Self-talk to cancel an in-progress batch.

Sessions retain bounded recent context in memory, with logs on disk. The app stops if the drive has less than 512 MB free.

Qwen can require substantial RAM. The workspace shows a warning when available memory is low. Close unused apps if responses are very slow.
