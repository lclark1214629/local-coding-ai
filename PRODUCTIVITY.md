# Productivity studio

Open Local Coding AI with start-local-ai.bat and choose **Productivity** in the sidebar. Refresh the browser if the app was already open.

## Tools

- Tasks, projects, study events and saved word definitions are stored with the workspace on H: when the local server is running.
- The PDF reader opens a local PDF, displays pages and extracts selectable text. Qwen can summarize the current page. Scanned documents need OCR, which is not included.
- The CSV chart maker reads a file or pasted CSV with headers. Choose label and numeric columns, draw a bar or line chart, and save the SVG. The chart shows up to 80 numeric rows.
- The file explorer reads a folder you select. It lists up to 5,000 files, to a depth of eight folders, and previews supported text files. Folder access must be granted again when the page is reopened.
- Folder backup copies a selected source to a new timestamped folder inside a selected destination. Choose a folder on H: for the destination. Stop leaves any partial copy in place. Avoid choosing a destination inside the source folder. Folder writing requires a browser with the File System Access API, such as Chrome or Edge.
- Weather sends the city name and selected coordinates to Open-Meteo when you request a forecast. Dictionary lookup sends the word to the public English Dictionary API unless you already saved it locally.
- The image editor crops and resizes a selected image and saves PNG. The save dialog lets you choose a location when supported.
- The syntax checker checks JavaScript, JSON or Python without running the code. Python checking needs the updated server. If it asks you to restart, stop the app normally and start it again with start-local-ai.bat.

## Qwen

Turn on **Plan & use tools with Qwen** in Chat, or use /agent followed by a task. Productivity sessions can list tasks, events, projects and words, check JavaScript or JSON syntax, open a tool card, and propose new tasks, events or projects. Opening a card or adding an item requires approval. File selection, backup, image export and online lookups remain under your control.

You can also type /tasks, /calendar, /projects or /words in chat for an immediate local list.

PDF.js is stored locally under runtime/pdf-tools/node_modules/pdfjs-dist with its license. No PDF is uploaded to an online service by the reader.
