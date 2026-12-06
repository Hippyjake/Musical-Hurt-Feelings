# Development & Self-Hosting Guide

Everything technical about Musical Hurt Feelings: other ways to install it, how it is built, the API, data, tests, and known limits. For setup and how to play, see the [README](README.md).

Built with Flask and SQLite, served by Gunicorn in a single Docker container. No accounts, no build step, no external services at runtime (link title lookups need internet).

## Other ways to install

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

## Configuration details

| Variable     | Default                                                          | Purpose |
|--------------|------------------------------------------------------------------|---------|
| `HOST_PIN`   | `1234`                                                           | PIN that unlocks the host controls. Compose requires it in `.env`. |
| `CATEGORIES` | `Composition,Musicianship,Originality,Vocals,Lyrical depth,Vibe` | Comma-separated scoring categories |
| `DB_PATH`    | `data/game.db` (`/data/game.db` in Docker)                       | Location of the SQLite database |

Changing `CATEGORIES` and restarting keeps existing scores for categories that remain, adds new ones, and deletes only the scores of categories you removed. A backup is saved first.

## How it works

- **Smart refresh:** every screen polls `/api/state` 1 second after each completed foreground refresh, or every 15 seconds when hidden. Returning to the page or completing an action refreshes immediately. Requests never overlap, time out after 10 seconds, and back off up to 30 seconds; offline browsers pause until the connection returns.
- **Change detection:** SQLite triggers bump a revision on every game change, and `/api/state` returns a viewer-specific ETag, so unchanged state answers `304` and skips the redraw.
- **Blind submissions:** the server hides the submitter of unrevealed songs from everyone except the submitter, the host included.
- **TV mode:** `/?tv` sets `body[data-mode="tv"]`. The TV never joins, never takes a seat, and refuses to send any POST. All TV styling is scoped to that selector so phone layouts are untouched. The join QR code is drawn offline by `static/js/qr.js` (bundled MIT-licensed encoder) as one inline SVG of the page origin.
- **Reveal clock:** when a song flips to revealed, every screen runs the same beats: drumroll 0–1.5s, score and tier 1.5–2.5s, unmasking 2.5s on. Content is gated in JavaScript, not hidden with CSS, so reduced-motion settings cannot reveal names early. A screen that loads an already-revealed song skips to the end.
- **Haptics:** uses the Web Vibration API where available (Chrome on Android); Safari on iPhone ignores it.

**Awards rules**
- **The Simon Cowell / The Hype Man:** lowest / highest average scorer across the night. Needs at least two people with recorded votes and different averages; ties are shared.
- **The Controversial Pick:** song with the highest standard deviation of voters' overall scores. Needs at least two ratings of one song and nonzero disagreement, so it can't happen in a two-player game.
- Awards show on the leaderboard for any night, and on the join screen for 12 hours after the host saves a night.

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

## More troubleshooting

- **The TV screen looks too tall for the display.** The reveal is sized for 16:9. With browser toolbars or a short window, the page scrolls rather than cutting anything off.
- **A voter chip stays pending.** Chips include everyone who joined, stale names too. Remove absent players in the host controls. The submitter's chip checks only after saving an optional prediction; it never blocks the reveal.
- **Docker says `compose` isn't a command.** Install the Compose plugin (for example `docker-compose-plugin` on Debian or Ubuntu).

## Limitations

- One game at a time. There are no rooms yet.
- The host PIN is a shared secret sent over plain HTTP, which is fine on a home network. Don't expose the app directly to the internet.
- Links are limited to Spotify tracks and YouTube videos. A Spotify link and a YouTube link for the same song are not matched to each other.
- The TV screen is a mirror of the game state on that device's clock. Every screen runs the same reveal timing, but each one starts it when its own refresh arrives, so a phone can be a fraction of a second ahead of the TV.
- Vibration only works in browsers that support it. Chrome on Android buzzes; Safari on iPhone does not.