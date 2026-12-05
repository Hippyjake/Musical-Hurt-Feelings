# Musical Hurt Feelings

A self-hosted party game for a room full of people with phones. Everyone submits a song, then the whole room scores each song from 0 to 10 in several categories. The host reveals the scores, and a leaderboard keeps track of every song from every game night.

Built with Flask and SQLite. It runs in a single Docker container and needs no accounts.

## Features

**Players**
- Join with just a name. Rejoining with the same name restores your seat.
- Submit a song with an optional Spotify track or YouTube video link. Pasting a link auto-fills the title (and the artist for YouTube).
- Score the song that is playing with a 0 to 10 slider per category. You can change your scores until the reveal, and you can't score your own song.
- **Blind submissions:** the queue and voting screen hide who picked each song, including from the host. You can still recognize your own picks; everyone sees the submitter at the reveal.
- **Call Your Shot:** while your song is being voted on, predict the room's average with a 0 to 10 slider in half-point steps. Save or update your prediction until the reveal. The saved guess appears for everyone with an accuracy label once scores are revealed; it does not affect scoring or awards.
- Voter chips show names with a check mark when scores are saved. Everyone gets a chip to preserve the mystery; the submitter's chip checks when they save a prediction, not a vote.
- The reveal shows the overall average, a bar for each category, and a "Who gave what" breakdown.
- A three-phase layout focuses on the queue, voting, then the reveal. Song submission lives in the queue accordion and closes after submitting; administrative host controls are also collapsible.
- A permanent small SVG/title bar keeps more room available for gameplay from the join screen onward.
- Phase transitions, voting glow, reveal lighting, score count-up, and voter-chip bounces add movement. Reduced-motion preferences are respected; newer browser animation features have fallbacks.
- Phones buzz on supported browsers when a score snaps to a whole number, when the drumroll starts, and when the score lands. iPhones do not vibrate in Safari; everything still works there without the buzz.
- Smart refresh checks for changes 1 second after each completed foreground refresh, or every 15 seconds when hidden. Returning to the page or completing an action requests an immediate refresh. Unchanged state skips the redraw; slow requests never overlap, time out after 10 seconds, and retry with backoff up to 30 seconds. Browser offline detection pauses requests until the connection returns.

**Living room TV screen** (`/?tv`)
- Open `http://<server-ip>:8000/?tv` on a laptop, smart TV, or streaming stick and the page becomes a display only. It never joins the game, never takes a seat, and has no buttons to press.
- **Scan to join:** the TV shows a QR code and the plain network address, so guests can join from the couch without typing an IP. The code is drawn on the page by `static/js/qr.js` and needs no internet, CDN, or external library.
- **Between rounds:** a large QR hero and player pills sit on the left, with the next two queued songs (shown as mystery picks, plus a count of anything still waiting) and the Top 3 podium on the right.
- **While a song plays:** the QR code shrinks to a small badge in the header corner, and the stage shows the song title, artist, the "keep your poker face" reminder, and live voter chips.
- **At the reveal:** the results take the full width of the screen in two columns, sized to fit a 16:9 display without scrolling. The title spans the top, the left column holds the score, verdict, submitter unmask, prediction roast, and the Champion and Executioner cards, and the right column holds the category bars and each player's average as a pill badge.
- Everything is scaled for reading from across the room, and the whole mode is scoped to `body[data-mode="tv"]` so phone layouts are untouched.

**The reveal, beat by beat**
Phones and the TV run the same timed sequence, so a phone that refreshed early cannot spoil the room:
1. **Drumroll (0 to 1.5 seconds):** the score and the submitter stay hidden behind a pulsing drumroll indicator, with a buzz on phones that support vibration.
2. **Verdict (1.5 to 2.5 seconds):** the room average and the tier label appear together.
3. **Unmasking (2.5 seconds on):** the submitter is revealed, followed by the prediction roast, the highest and lowest voter, the category bars, and the full player breakdown.

A screen that opens or reloads on a song that was already revealed skips straight to the finished state.

**Host** (unlocked with the host PIN)
- Choose which queued song plays next, or remove a queued song.
- Reveal the scores.
- Remove players (unless their scores are part of revealed results).
- Save tonight's results and start a new game night, or delete everything.
- Step down as host on that device.

**Leaderboard page** (`/leaderboard`)
- Rankings with each category's average, plus an "Every score" table showing each person's votes.
- Switch between tonight, any past night, or all nights.
- Songs that share a Spotify or YouTube link are combined into one entry.
- An **Awards** card for the selected night (see below).

**End-of-night awards**
- **The Simon Cowell:** the player whose scores averaged lowest across the night.
- **The Hype Man:** the player whose scores averaged highest.
- **The Controversial Pick:** the song whose voters disagreed the most (highest standard deviation of each voter's overall score for it).
- Simon Cowell and Hype Man require at least two people with recorded votes and different averages; ties at either extreme are shared. Controversial Pick requires at least two ratings of a song and nonzero disagreement. A two-player game can produce the first two awards if both players rate each other's songs, but a song with only one rating cannot be controversial. They appear on the leaderboard page for any night or all nights, and on the join screen for 12 hours after the host saves a night.

**Default categories:** Composition, Musicianship, Originality, Vocals, Lyrical depth, Vibe.

## Quick start

### Docker Compose

```bash
git clone https://github.com/Hippyjake/Musical-Hurt-Feelings.git
cd Musical-Hurt-Feelings
cp .env.example .env    # then edit .env and set HOST_PIN
docker compose up -d
```

Open `http://<server-ip>:8000` on any phone on the same network, and `http://<server-ip>:8000/?tv` on the television. Game data is stored in `./data`.

### Docker without Compose

```bash
docker build -t musical-hurt-feeling:latest .
docker run -d --name musical-hurt-feeling -p 8000:8000 \
  -e HOST_PIN=your-pin \
  -v "$PWD/data:/data" \
  --restart unless-stopped \
  musical-hurt-feeling:latest
```

### CasaOS

CasaOS can't build images, so build the image first (see above), then import this compose text in the CasaOS app installer:

```yaml
name: musical-hurt-feeling
services:
  musical-hurt-feeling:
    image: musical-hurt-feeling:latest
    pull_policy: never
    container_name: musical-hurt-feeling
    ports:
      - "8000:8000"
    environment:
      HOST_PIN: "your-pin"
    volumes:
      - /DATA/Documents/musical-hurt-feeling/data:/data
    restart: unless-stopped
x-casaos:
  main: musical-hurt-feeling
  port_map: "8000"
  title:
    en_us: Musical Hurt Feelings
```

After any code change, rebuild the image and click Save in the app's CasaOS settings to recreate the container.

### Without Docker

```bash
pip install -r requirements.txt
HOST_PIN=your-pin python run.py
```

The app listens on port 8000 and stores its database in `data/game.db`.

## Configuration

All settings are environment variables.

| Variable     | Default                                                          | Purpose                                              |
|--------------|------------------------------------------------------------------|------------------------------------------------------|
| `HOST_PIN`   | `1234`                                                           | PIN that unlocks the host controls. **Change it.** Compose requires it in `.env`. |
| `CATEGORIES` | `Composition,Musicianship,Originality,Vocals,Lyrical depth,Vibe` | Comma-separated list of scoring categories           |
| `DB_PATH`    | `data/game.db` (`/data/game.db` in Docker)                       | Location of the SQLite database                      |

Changing `CATEGORIES` and restarting keeps existing scores for categories that remain, adds new ones, and deletes only the scores of categories you removed. A backup is saved first.

## How a game night works

1. Open the TV screen on the television: `http://<server-ip>:8000/?tv`.
2. Everyone else scans the QR code on the TV, or opens the address, and joins with a name.
3. Players submit songs.
4. The host unlocks the host controls with the PIN and picks the first song.
5. Everyone except the submitter scores it, without seeing who picked it. The submitter keeps a poker face and can save a prediction of the final average. Scores and predictions remain editable until the reveal.
6. The host reveals the scores. The TV and every phone drumroll together, then show the average, the submitter, the prediction, and the player breakdown.
7. At the end, the host taps **Save tonight and start a new night**. The results move into the archive and everyone rejoins for a fresh game.

## Project structure

```
.
├── run.py                  # Entry point: creates the Flask app and registers blueprints
├── config.py               # Environment variables and constants
├── database.py             # SQLite connection, schema, WAL mode, migrations, backups,
│                           #   and shared queries (current night, current song)
├── utils/
│   └── helpers.py          # Link sanitizing, oEmbed lookups, JSON error helper
├── blueprints/
│   ├── views.py            # HTML pages: / and /leaderboard
│   ├── game.py             # Player actions: state, leaderboard data, join, submit, score, predict, lookup
│   └── host.py             # Host actions: pick song, reveal, remove, new night, reset
├── static/
│   ├── index.html          # Game page, including the TV lobby and sidebar markup
│   ├── leaderboard.html    # Leaderboard page
│   ├── icon.png            # App icon
│   ├── icon.svg            # Compact header logo
│   ├── css/                # One stylesheet per page, plus shared awards.css
│   └── js/                 # Page scripts, awards.js, smart-refresh.js (poll scheduler),
│                           #   and qr.js (offline QR code drawn as inline SVG)
├── tests/                  # Browser-independent refresh tests and Flask/SQLite state tests
├── Dockerfile
├── docker-compose.yml
├── requirements.txt
├── .env.example            # Template for HOST_PIN and other settings
├── .gitignore
├── .dockerignore
└── LICENSE                 # GNU AGPL v3 (official text)
```

## API

Responses are JSON except an unchanged conditional `/api/state` request, which returns HTTP 304 with no body. Errors return `{"error": "..."}` with a 4xx status.

| Method | Path                   | Purpose                                                     |
|--------|------------------------|-------------------------------------------------------------|
| GET    | `/api/state`           | Players, categories, songs, current song and the last saved night (`?player_id=`); viewer-specific ETag supports `If-None-Match` / 304 |
| GET    | `/api/leaderboard`     | Revealed songs and nights (`?night=<id>` or `?night=all`)    |
| POST   | `/api/join`            | Join tonight's game with a name                             |
| POST   | `/api/songs`           | Submit a song                                               |
| POST   | `/api/score`           | Save or update your scores for a song                       |
| POST   | `/api/predict`         | Save or update the submitter's prediction (`player_id`, `song_id`, `value`) |
| GET    | `/api/lookup`          | Validate a link and fetch title and artist (`?url=`)        |
| POST   | `/api/host/<action>`   | Host actions. Body includes `pin`                           |

Host actions: `check`, `current`, `reveal`, `remove`, `remove_player`, `newnight`, `reset`.

The TV screen reads `/api/state` like any other device and never posts to it. A page in TV mode refuses to send scores, predictions, or host commands.

## Tests and updates

Run the refresh scheduler tests with Node.js 18 or newer (no npm dependencies), and the state tests with Python after installing `requirements.txt`:

```bash
node --test tests/smart-refresh.test.cjs
python -m unittest discover -s tests -p 'test_*.py'
```

Tests use a temporary database and do not change your saved nights. Node.js is needed only for the tests, not to run the game.

After applying a patch, rebuild and recreate the container to serve the new files:

```bash
docker compose up -d --build
```

Reload any already-open phones and the TV once to load updated scripts. With CasaOS, rebuild the image and recreate the app as described above. Existing game data stays in the mounted data folder. The refresh revision table and its triggers are installed automatically on startup, with no manual database reset.

## Data and backups

- The database is a single SQLite file in WAL mode, so you will also see `game.db-wal` and `game.db-shm` next to it.
- A timestamped copy is saved to `data/backups/` before **Delete everything**, before removing categories, and before a database upgrade.
- To keep a copy yourself, copy `game.db` while the app is stopped.

## Troubleshooting

- **A guest's phone can't reach the page** (`ERR_TOO_MANY_RETRIES`, "site can't be reached"). On newer Android versions, allow **Nearby devices** for their browser under Settings, Apps, the browser, Permissions. Also check that they are on the same Wi-Fi (not a guest network) and that Android isn't switching them to mobile data.
- **The QR code or the address on the TV is wrong.** The code is built from the address the TV itself loaded. If the TV opened `localhost` or `127.0.0.1`, reopen it with the machine's network address (`http://192.168.x.x:8000/?tv`) so the code points somewhere a phone can reach.
- **The TV screen shows a phone layout.** The TV mode only turns on for the `/?tv` address. Add `?tv` to the end of the address, or use the **Open Living Room TV Screen** link on the join screen.
- **The TV screen looks too tall for the display.** The reveal layout is sized for a 16:9 screen. If the browser is showing toolbars or the window is short, the page can still scroll rather than cut anything off.
- **Can't unlock host controls.** The PIN is whatever `HOST_PIN` was when the container was created. Check it with `docker exec <container> printenv HOST_PIN`.
- **A voter chip stays pending.** It includes everyone who joined, including stale names. Remove absent players in the host controls. The submitter's chip checks only after saving a prediction; a prediction is optional and does not prevent the host from revealing.
- **Title auto-fill is empty.** The server needs internet access to look up links. Spotify only returns the track name, so type the artist by hand.
- **Docker says `compose` isn't a command.** Install the Compose plugin (for example `docker-compose-plugin` on Debian or Ubuntu).

## Limitations

- One game at a time. There are no rooms yet.
- The host PIN is a shared secret sent over plain HTTP, which is fine on a home network. Don't expose the app directly to the internet.
- Links are limited to Spotify tracks and YouTube videos. A Spotify link and a YouTube link for the same song are not matched to each other.
- The TV screen is a mirror of the game state on that device's clock. Every screen runs the same reveal timing, but each one starts it when its own refresh arrives, so a phone can be a fraction of a second ahead of the TV.
- Vibration only works in browsers that support it. Chrome on Android buzzes; Safari on iPhone does not.

## License

Copyright (C) 2026 Hippyjake

This project is free software, licensed under the [GNU Affero General Public License v3.0](LICENSE) (AGPL-3.0). You can use, study, modify, and share it. If you modify it and let other people use it over a network, the AGPL requires you to offer those users the source code of your modified version.

Source code: <https://github.com/Hippyjake/Musical-Hurt-Feelings>
