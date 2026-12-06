# Musical Hurt Feelings

A self-hosted party game for a room full of people with phones. Everyone secretly submits a song, the room scores each one from 0 to 10, and the TV reveals the verdict — and who picked it — game-show style. A leaderboard remembers every song from every game night.

Runs in one Docker container on your home network. No accounts, no app to install.

## Quick start

```bash
git clone https://github.com/Hippyjake/Musical-Hurt-Feelings.git
cd Musical-Hurt-Feelings
cp .env.example .env    # then edit .env and set HOST_PIN
docker compose up -d
```

- **TV:** open `http://<server-ip>:8000/?tv`
- **Phones:** scan the QR code on the TV, or open `http://<server-ip>:8000`

Game data is saved in `./data`. Other install options (Docker CLI, CasaOS, plain Python) are in [DEVELOPMENT.md](DEVELOPMENT.md).

## How to play

1. Put the TV screen up. Everyone scans the QR code and joins with a name.
2. Players submit songs (Spotify or YouTube links fill in the title). The queue keeps every pick a mystery — even from the host.
3. The host unlocks host controls with the PIN and picks a song.
4. Everyone scores it across the categories. The submitter keeps a poker face and can **call their shot** by predicting the room's average.
5. The host reveals: drumroll, the score lands, then the submitter is unmasked along with their prediction, the Champion and Executioner, and everyone's scores.
6. At the end, the host taps **Save tonight and start a new night**. Awards like **The Simon Cowell** and **The Hype Man** show on the leaderboard (`/leaderboard`).

## Highlights

- **Blind submissions** — nobody knows whose song is playing until the reveal.
- **Living room TV screen** — display only, never takes a seat, with an offline join QR code.
- **Synchronized reveal** — phones and TV drumroll together, so nobody gets spoiled.
- **Phone haptics** — buzzes on Android; iPhones work fine without it.
- **Leaderboard & awards** — every night, or all nights combined.

## Settings

Set these in `.env`:

| Variable     | Default | Purpose |
|--------------|---------|---------|
| `HOST_PIN`   | `1234`  | Unlocks the host controls. **Change it.** |
| `CATEGORIES` | `Composition,Musicianship,Originality,Vocals,Lyrical depth,Vibe` | Scoring categories, comma-separated |

## Troubleshooting

- **A phone can't reach the page.** Make sure it's on the same Wi-Fi (not a guest network or mobile data). On newer Android, allow **Nearby devices** for the browser in Settings → Apps → Permissions.
- **The QR code points to the wrong address.** Open the TV with the machine's network address (`http://192.168.x.x:8000/?tv`), not `localhost`.
- **The TV shows the phone layout.** Add `?tv` to the end of the address.
- **Can't unlock host controls.** Check the PIN with `docker exec <container> printenv HOST_PIN`.
- **Title auto-fill is empty.** The server needs internet for link lookups. Spotify only gives the track name, so type the artist.

More fixes, the API, project structure, tests, and backups are in [DEVELOPMENT.md](DEVELOPMENT.md).

## License

Copyright (C) 2026 Hippyjake. Free software under the [GNU AGPL v3.0](LICENSE): use, modify, and share it; if you run a modified version for others over a network, offer them its source.

Source: <https://github.com/Hippyjake/Musical-Hurt-Feelings>
