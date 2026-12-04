# Sefer Reader

A distraction-free, page-by-page reader for any sefer on [Sefaria](https://www.sefaria.org).

- Text fills the screen: one column on a phone, two on a tablet or laptop. No scrolling.
- Tap the left side for the next page, the right side to go back (reversed in English). Tap the middle for the menu.
- Swipe, arrow keys and the space bar also turn pages.
- Hebrew, English, or both. Choice of Hebrew and English fonts, text size, line spacing, margins, one or two columns, and Auto/Light/Sepia/Dark themes.
- A library home page: search, Continue reading (with progress), and browsing by category the way Sefaria's home page does, down to a page for each book with its description, author and date, and a grid of chapters or dapim.
- Commentaries inline: in the reader menu, pick from the commentaries Sefaria links to the current text (Rashi, Ramban, Onkelos, Tosafot, Mishnah Berurah and more). Each comment appears under its pasuk or se'if, smaller and set in, in Rashi script by default. Choices are remembered per book.
- Print or save as PDF from the reader menu: text reflowed for A4 or Letter in two columns (Hebrew starting on the right), or Hebrew and English side by side, with chosen commentaries, a running header and page numbers. Print this section or this and the next 1 to 19.
- Search the text itself (Hebrew works best): from the home page search box, or from a sefer's page or the reader menu to search just that sefer. Matching words are highlighted, "Exact phrase" is available, and tapping a result opens the chapter on that pasuk.
- Paste a link from sefaria.org (or the Sefaria app) into any search box and it opens here, on the right verse. On Android, share a Sefaria link to the installed app. The reader menu has Open on Sefaria and Copy link.
- App feel: install to the home screen, full screen, tap side and tap area, larger menus and buttons, keep-screen-on, and a daily reminder you add to your calendar.
- Shnayim Mikra: the week's parsha in seven daily portions with a week planner and progress ticks. Choose this or last week, Chutz La'aretz or Eretz Yisrael, and the layout: Chumash on the right with Rashi (or Targum Onkelos where there is no Rashi) alongside each pasuk, Chumash and Targum, with Rashi, or Targum separately. Has its own text size, spacing, margins and Hebrew font, separate from the rest of the app. Opens at the first aliyah (then at the aliyah and page you were last on), with previous/next-day arrows. Rashi is shown in a classic printed Rashi face (Mekorot, SIL OFL, hosted in fonts/) without nikud, with the modern Noto Rashi face, vowels and a Small/Medium/Large size as options. Rashi is sized by measured letter height (about 78% of the Chumash by default), not by font size. Read each pasuk once or twice, or Chumash only with one tap. Prints to A4 and saves for offline.
- Quick d'var Torah: one popular source on the week's parsha for each day (not Rashi, not the Torah text itself), chosen from Sefaria's own topic rankings: the editor-curated picks first (with Sefaria's title and blurb), then the rest ordered by how often other sources refer to them. Pick another day or another source, or filter by type (Midrash, Rishonim, Acharonim, Talmud/Zohar and more) and length (short up to 60 words, medium up to 200, long beyond), using Sefaria's own category and era for each source.
- Today's learning on the home page (Daf Yomi, parasha, Rambam, Mishnah Yomit and Sefaria's other daily schedules), with a Choose button to show only the ones you follow.
- Works offline: sections you read and the ones after them are saved (5 to 50 ahead, in settings), and any book can be downloaded from its page.
- Text with trop uses a font that places the cantillation marks correctly, and trop or all nikud can be hidden.
- Your place and settings are saved on each device.
- Every page has its own link: `…/#Berakhot_2a` (a text), `…/#/b/Berakhot` (a book), `…/#/c/Talmud` (a category).

It's a static site (`index.html`, `styles.css`, `app.js`) that loads everything straight from Sefaria's public API, so any static host works.

## Publish with GitHub Pages

Repository → Settings → Pages → Source: "Deploy from a branch" → Branch: `main`, folder `/ (root)` → Save.
After a minute the site is live at `https://<username>.github.io/<repo>/`.

## Add to your phone's home screen

- iPhone/iPad: open the site in Safari → Share → Add to Home Screen.
- Android: open in Chrome → ⋮ → Add to Home screen.

It then opens full-screen like an app.
