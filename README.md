# Local Coding AI

Run start-local-ai.bat from this folder. The app opens at http://127.0.0.1:8765. Keep the terminal open while using it. The first model load can take a few minutes on a slow drive.

## Models

The app uses Qwen2.5-0.5B-Instruct as its only base model. Fine-tuned replacements are stored separately under models/adapters-qwen on the drive.

Qwen is a small local model and can make mistakes. It runs on the CPU and may be slow on an 8 GB computer. The app stores model files, runtime, data, and bot files beside this README.

## Online collection

The Online collection tab downloads attributed English Wikipedia introductions into data/corpus.sqlite3. Search the collection locally or use it as context in chat. The preset covers ten coding and machine-learning categories. You can also download search topics. Chat has an optional live Wikipedia checkbox that sends the question to Wikipedia and saves matching articles. Requests send the chosen terms to Wikipedia. Article links provide attribution under CC BY-SA.

Training includes the downloaded collection when the checkbox is enabled. Training creates a separate LoRA replacement, which you can review and activate in Models & training. AI-generated round-table notes are excluded from training by default.

## Round table

Enter a topic and choose one to three rounds. Seven roles take turns with the same local model. The full discussion is saved in data/roundtables and added to the library as unverified AI-generated material. This can take several minutes on CPU.

## Bots

Use Bot builder or type /makebot name | purpose in chat. The Qwen model can help choose a template when the automatic option is selected. Supported templates create local chat bots, task trackers, flashcards, and word counters. Each bot has a folder under bots with a launcher and editable configuration. Chat bots require the running local server. The other templates work offline. Type /help inside a bot for commands.

## Setup

The installed runtime is already on this drive. For a fresh copy, run setup-local-ai.bat. To install the larger chat model, run .venv\Scripts\python.exe download_chat_model.py from this folder. To download the preset collection, use the app or run .venv\Scripts\python.exe corpus.py --collection.
## Continuous learning and display

Open Learning mode, choose the length of each cycle, and start. The app saves each replacement on H: and continues from it. Chat keeps the active model until you select and activate a saved replacement. Stop learning to release the Windows stay-awake request. The optional display-off request is sent 15 seconds after starting. Keyboard or mouse input can wake the display. Lid closure, shutdown and Windows power policies may still interrupt work.

## Household volunteers

Open Household page in the app for the local addresses. Each person chooses Start helping on the separate page and may stop or close it at any time. The browser uses its own CPU and memory to prepare short excerpts from public Wikipedia articles. It cannot add its RAM to the host computer. Prepared examples are included in later training cycles when the collection option is enabled. Private chats and personal library notes are not shared with the volunteer page. A browser may use more memory than the selected text-batch estimate.
## Prompt lab and black page

Prompt lab asks the base model to draft questions from a matching public reference. Edit the questions and answers, then approve examples to include in future training. Approved examples are stored in data/approved-prompts.json.

The black-page option applies during both timed training and continuous learning. Move the pointer or press a key to reveal controls. Escape shows the app again. The separate display-off option applies to continuous learning.
# Assistant tools

Open **Tools** in the workspace for the calculator, approved apps, saved preferences,
notes, document import and search, study plans, and reminders. Data is stored under
`data/assistant-tools.json` and `data/documents` on the drive.

Chat accepts `/calc (12+8)/4`, `/remember I prefer short answers`,
`/preferences`, `/open notepad`, `/note Title | Text`, `/search topic`,
`/plan Python lists`, `/timer 5`, `/remind 10 Study break`, and
`/wiki topic`. App launches require confirmation. Plans use Qwen when it is
ready and use a basic template while it loads.

Use the Voice button in chat for dictation. Voice settings can enable spoken
replies, automatic sending, or the browser's speech service. Microphone access
requires browser permission. The browser speech service may send audio to its
provider, so it requires confirmation. Reminders appear while the app is open
and are delivered on the next visit if it was closed.

# Qwen tool sessions

Enable **Plan & use tools with Qwen** in Chat or type `/agent your task`.
Qwen can request up to four tools in a session and use their results in the
next step. The session panel shows actions and results. Saving notes or
preferences, setting reminders, opening apps, and searching Wikipedia require
approval. Stop ends the session. With the browser fallback, an in-flight model
request can finish in the background before stopping takes effect.

Additional direct commands include `/time`, `/convert 5 km to mi`,
`/date 2026-01-01 + 7`, `/stats some text`, `/sort` followed by lines,
`/listnotes`, and `/reminders`. Qwen can also use calculator, local search,
preferences, and the other assistant tools.

The small model may occasionally return an answer without the requested tool
format. Direct commands give predictable results. Tool sessions can take
several minutes per model step on this PC.

# Code & 3D workshop

Open **Code & 3D** or use `/code python | describe a program` and
`/design describe an object` in Chat. Qwen drafts editable source and simple
3D designs from boxes, spheres, cylinders, cones and toruses. Code is never
run automatically. Review and save it to the drive from the workshop.

Designs can be rotated, edited as JSON, and exported as OBJ or STL. Dimensions
and positions use millimeters. On older running servers, the browser asks you
to choose a save location. Select H: there. Updated servers save directly to
`generated-models` on the drive. Multiple parts remain separate meshes and
may need combining in a 3D editor before printing.

Qwen tool sessions can request code drafts, model previews and approved code
saves. Additional direct tools include percentages, number summaries, bill
splitting, durations, date differences, JSON formatting, unique lines, word
frequencies, case conversion, text replacement, reading estimates and choices.
See **Tools** for command examples.

