# Document editor

Open, edit and save Word documents in your browser. There is no sign-in, nothing to install, no ads and no cost.

Drop a .docx file on the page, make your changes and press Save. Your file never leaves your computer. The page is set up so that the browser blocks it from sending data anywhere, and it does not keep copies of your documents.

Access the app here: https://tirthadasbanerjee.com/document_editor/

## What you can do

**Text.** Change fonts, sizes, colors and highlighting. Use bold, italic, underline, strikethrough, superscript and subscript. Pick headings and other styles, set alignment, spacing and indents, and add links and page breaks.

**Lists, tables and pictures.** Make bulleted and numbered lists with several levels. Add tables, add or remove rows and columns, drag column edges, merge and split cells, and color cells. Add pictures by choosing, pasting or dropping them, and drag the corner to resize.

**Finding things.** Search the document and replace one match or all of them. Comments and footnotes are listed in a side panel.

**Saving.** In Chrome and Edge, Save writes back to the file you opened. Other browsers download a copy. "Print or PDF" prints the document or saves it as a PDF.

After the first visit the page also opens without an internet connection.

## How your formatting is protected

Many simple editors rebuild the whole file when they save, and formatting gets lost on the way. This one changes only the paragraphs and tables you edited. Everything else goes back into the file exactly as it was, including parts the editor cannot show.

## Current limits

- Only .docx files (also .docm and .dotx). Older .doc files and password-protected files cannot be opened yet.
- Page breaks can differ a little from Word, mostly when a font is missing on the computer.
- Headers, footers, comments, footnotes, equations and automatic citations are shown and kept, but not editable.
- Tracked changes are shown and kept. Your own edits are not tracked, and changes cannot be accepted or rejected here yet.
- Charts, drawings and some older picture types appear as gray boxes. They stay in the file.
- Text in several columns is shown as one column, and all pages are shown at one size. The file keeps its own layout.

Keep a backup of important documents, as you would with any editor.

## How it works

The app is plain HTML, CSS and JavaScript with no build step. A .docx file is a ZIP archive of XML files. `js/zip.js` opens the archive, `js/docfile.js` and `js/read.js` read the styles and text, `js/editor.js` handles editing, `js/pages.js` lays out the pages, and `js/write.js` puts your changes back. Typing and selection are handled by [ProseMirror](https://prosemirror.net), an open-source editing library.

## License

MIT. See `LICENSE`. Libraries used are listed in `THIRD-PARTY-NOTICES.md`.

Word is a trademark of Microsoft. This project is independent and is not connected with or endorsed by Microsoft.
