<p align="center"><img src="docs/banner.png" alt="Just open the file. The words Sign in to continue, Start your free trial and Download our app are crossed out, next to a Word document open in the editor." width="100%"></p>

<h1 align="center">Document editor</h1>

<p align="center"><b>Open, edit and save Word files in your browser.</b><br>
No sign-in. Nothing to install. No ads. Your file never leaves your computer.</p>

## You know this feeling

You sit down at a new computer. You have one Word file and one typo to fix. Then this happens.

<p align="center"><img src="docs/open.gif" alt="Pop-ups asking you to sign in, pay and download pile up over a file. Then the same file is dropped on this page and simply opens." width="100%"></p>

This app skips all of that. Drop the file on the page and start typing.

Access here: https://tirthadasbanerjee.com/document_editor/

## See the whole thing, with sound



https://github.com/user-attachments/assets/f9d861fa-6133-4967-b2c1-2d35c26f4d66



## Do the everyday things

<table>
<tr>
<td width="50%"><img src="docs/text.gif" alt="Fixing a typo and highlighting words"><br><b>Fix a typo, mark what matters.</b> Fonts, sizes, colors, headings, lists, spacing and links are all there.</td>
<td width="50%"><img src="docs/table.gif" alt="Adding a row to a table and filling it in"><br><b>Grow a table.</b> Add rows and columns, merge cells, drag the edges, color the boxes.</td>
</tr>
<tr>
<td width="50%"><img src="docs/replace.gif" alt="Replacing the word hotel with cabin everywhere"><br><b>The hotel is now a cabin.</b> Change a word everywhere with one press.</td>
<td width="50%"><img src="docs/picture.gif" alt="Dropping a picture into the page"><br><b>Drop in a picture.</b> Then pull its corner to resize it.</td>
</tr>
</table>

When you are done, press Save. Chrome and Edge write straight back to your file, and other browsers download a copy. You can also print, or save a PDF.

## Your formatting survives

Many simple editors rebuild your whole file when they save it, and that is how things break. This one touches only the paragraphs and tables you edited.

<p align="center"><img src="docs/keep.png" alt="Everything in the file is copied as it was. Only the paragraph you edited changes." width="100%"></p>

Even the parts it cannot show, such as charts, go back into your file untouched.

## Your file is your business

There is no server, so there is nowhere for your file to go. The page also tells the browser to block it from sending data anywhere, and it keeps no copy of your documents. After the first visit it even opens with the internet switched off.

## What it cannot do yet

It is made for quick, everyday edits. Keep a backup of anything important.

<details>
<summary><b>See the full list</b></summary>

- It opens .docx files (also .docm and .dotx). Old .doc files and password-protected files do not open yet.
- Headers, footers, comments, footnotes, equations and automatic citations are shown and kept, but cannot be edited.
- Tracked changes are shown and kept. Your own edits are not tracked, and changes cannot be accepted or rejected here.
- Charts, drawings and some older picture types appear as gray boxes. They stay in the file.
- Text in several columns is shown as one column, and all pages are shown at one size. The file keeps its own layout.
- Page breaks can differ a little from Word, mostly when a font is missing on the computer.

</details>

## For the curious

<details>
<summary><b>How it works inside</b></summary>

It is plain HTML, CSS and JavaScript, with no build step. A .docx file is really a ZIP archive full of text files. `js/zip.js` opens the archive, `js/docfile.js` and `js/read.js` read the styles and text, `js/editor.js` handles editing, `js/pages.js` lays out the pages, and `js/write.js` puts your changes back. Typing and selecting are handled by [ProseMirror](https://prosemirror.net), an open-source editing library.

</details>

Free under the [MIT license](LICENSE). The libraries it uses are listed in [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md). The voice in the video is [Kokoro](https://github.com/hexgrad/kokoro), an open-source voice.

<sub>Word is a trademark of Microsoft. This project is independent and is not connected with or endorsed by Microsoft.</sub>
