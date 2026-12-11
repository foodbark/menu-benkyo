# Menu Study (メニュー勉強)

<table align="center">
  <tr>
    <td><img src="screenshots/waifu.jpg" width="300" alt="The ramen deck in the Waifu theme"></td>
    <td><img src="screenshots/hazubando.jpg" width="300" alt="The ramen deck in the Hazubando theme"></td>
  </tr>
  <tr>
    <td align="center">waifu</td>
    <td align="center">husbando</td>
  </tr>
</table>

A phone-first web app for practising Japanese menu reading before a trip to Tokyo and Nagano.
Static files, no build step, no server state. Progress is kept in each browser's localStorage.

- `site/` is the whole app: `index.html` (markup and styles), `app.js` (logic), `words.js` (vocabulary), and one
  file per game.
- `server/nginx-menu.conf` is the nginx site for jester.
- `deploy.sh` rsyncs `site/` to jester.
- `screenshots/` holds the pictures at the top of this page.

## Modes

- **Flashcards**: 12 cards a round. Due cards come first, then new ones. "Again" brings a card back a few cards later.
- **Quiz**: 10 questions, pick the meaning from four choices, with a list of misses at the end.
- **Read the menu**: the deck laid out as a menu. Orderable items carry a typical price (the `PRICES` table at the
  bottom of `words.js`); general words are listed below them without one. Tap a line to check the reading and meaning.
- **Kana steps**: the kana from zero, one row of the table per level (あ い う え お, then か き く け こ, and so
  on through the voiced rows; 15 levels each for hiragana and katakana). A new kana starts with two answers to
  choose from and gains one each time you get it right; three right answers each passes the level and unlocks the
  next, while earlier rows keep coming back as review. Every answer shows a picture-book word, and a passed level
  lists everyday words you can now read. It opens on katakana, since loanwords are the quickest win.
- **Kana drill**: hiragana and katakana against the clock of your own patience; missed kana come up more often.
  With "Picture book" on, each answer shows a word from the decks that uses the kana, with its photo when there is
  one ("ら is for らーめん"), favouring words you are part-way through learning; turn it off for a pure speed drill.
  The words come from the food decks and from `site/kanawords.js`, a list of everyday words (タクシー, ホテル,
  えき, ゆき) that each carry an emoji as their picture; add a line there to add a word.

- **Ticket machine game** (`site/shokkenki.js`): practise the ramen-shop 食券機. The customer feeds in coins and
  notes, presses the Japanese buttons and collects tickets and change; the chef reads the tickets and builds the
  order. Two players pass one phone, or either role can be practised alone. An order is a plain object, ready to be
  sent between two phones later.

- **Izakaya game** (`site/izakaya.js`): practise ordering at the bar. The wall is hung with paper strips (a
  different set of dishes each round, under wooden section boards); the customer taps a strip, picks how many and
  which counter (つ for anything, 杯 for glasses, 本 for bottles and skewers), then says the whole order out loud.
  The bartender listens and loads the tray. Two players pass one phone, or either role alone. As with the ticket
  machine, an order is a plain object (`{ wall, lines }`) so it can be sent between two phones later.
  The strips use the Yusei Magic marker font (SIL Open Font License, `site/fonts/OFL.txt`), cut down to the
  characters the app uses by `tools/build-font.py`; rerun that after adding dishes with new kanji.

A right answer moves a card up a box and it comes back after 0.4, 1, 3, 7, 14, then 30 days. A card counts as
learned from box 3.

## Try it locally

```bash
python3 -m http.server 8000 -d site      # then open http://localhost:8000
```

## On the web

Every push to `main` publishes `site/` to GitHub Pages (`.github/workflows/pages.yml`):
<https://foodbark.github.io/menu-benkyo/>. It is HTTPS, so it works away from home and "Add to Home Screen" works.
Progress lives in each browser's localStorage per address, so it does not carry over from the jester copy.

It works with no signal. A service worker (`site/sw.js`, written by `tools/build-sw.mjs` during the deploy, so it is
not committed) saves every file on the phone the first time the app is opened; the line under the theme buttons
counts up and ends at "✓ Saved on this phone". After a later deploy only the changed files are fetched again. On an
iPhone the Home Screen app keeps its own copy, apart from Safari's, so open that one once while you have a signal.
To try the worker locally, run `node tools/build-sw.mjs` and open `http://localhost:8000/?sw`.

## Deploy to jester

One-time, at jester's keyboard (sudo over ssh does not work there):

```bash
sudo mkdir -p /var/www/menu-benkyo && sudo chown foodbark /var/www/menu-benkyo
# after copying server/nginx-menu.conf over (scp it to ~ first):
sudo cp ~/nginx-menu.conf /etc/nginx/sites-available/menu
sudo ln -sf /etc/nginx/sites-available/menu /etc/nginx/sites-enabled/menu
sudo nginx -t && sudo systemctl reload nginx
```

Then, from this checkout, whenever the app or the word list changes:

```bash
./deploy.sh
```

It is served at `http://menubenkyo.beckwithhaus` and `http://menubenkyo.bwh`, which are host entries on the router
(GL-MT6000 admin → Network → DNS → Edit Hosts: jester's address, then `menubenkyo.beckwithhaus menubenkyo.bwh`).
It also answers on port 8090 at jester's IP address with no DNS at all. A phone using Private DNS or a VPN skips
the router's names; use the IP address there.

On the phone, open the address and use "Add to Home Screen". The app only loads while the phone is on the home
network: it is plain HTTP, so it cannot install an offline copy.

## Pictures

About 250 food words have a photo, shown with the answer. `tools/fetch-images.mjs` downloads them from Wikimedia
Commons (mostly the lead image of the word's Japanese Wikipedia article) into `site/img/` and writes
`site/images.js`. `tools/picture-titles.json` says which article or Commons file to use for a word, or `false` for
no picture; edit it and rerun `node tools/fetch-images.mjs` to change one. The photos are under their authors'
Creative Commons licences; `images.js` records each Commons file name, where the author and licence are listed.
The script is deliberately slow because Wikimedia rate-limits anonymous requests.

## Themes

The "Theme" row at the bottom of the home screen switches themes. A theme is a folder in `site/themes/`
with a `theme.json` (name, accent colours, a fallback CSS background) and one picture per section, named:

`home` `all` `basics` `cook` `ingr` `sushi` `noodle` `dish` `nagano` `drink` `sweet` `talk` `kana`

with any of `.jpg .png .webp .gif .svg`. A section without its own picture uses `home`; a theme with no pictures
shows its fallback. To add or fill a theme, drop pictures into its folder (or make a new folder) and run
`node tools/build-themes.mjs`, which rewrites `site/themes.js`; `deploy.sh` runs it for you. Pictures around
1000 px wide and under 500 KB keep the app quick.

`ukiyoe` holds public-domain prints matched to each section (credits in its folder). `hazubando` and `waifu` are
our own generated pictures; their full-size originals live in `theme-originals/`, which git ignores. `citypop`,
`shonen`, `shojo` and `kaiju` are switched off with `"hidden": true` in their `theme.json`; remove that line to
bring one back. Sakura and Matsuri are drawn in CSS, and "My picture…" stores one image of your choosing in that
browser only.

With a theme on, cards are slightly see-through, flashcards flip to show the picture for a moment, and the eye
button hides the app while held (or tap it, then tap anywhere to come back).

## Adding words

Add a line to a deck in `site/words.js`: `[japanese, reading in kana, english, optional note]`. Leave the reading
`''` for words that are already all kana. Romaji is generated from the reading.
