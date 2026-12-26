# ÉcoParc: Operation Phénix

A cybersecurity escape game built into a web application. A school's server has been encrypted by ransomware, and the player has until 8 a.m. to recover it by solving three linked challenges in a 3D server room.

Built for **Nuit de l'Info 2026**, Cyber Escape Challenge (SupNum). The interface is in French.

## The mission

ÉcoParc is the platform of a fictional school that refurbishes old computers with Linux and donates them to families. When it opens, its dashboard is masked and its inventory is unreadable. Completing the mission restores them.

| Stage | Topic |
|---|---|
| Rack 01 · Web | SQL injection |
| Rack 02 · Network | DNS tunnelling, digital forensics |
| Rack 03 · Kernel | Reverse engineering, XOR cryptography |

Each challenge hides a flag worth 1,000 points. Hints cost 150 points, and the score drops by 1 point every 6 seconds. A built-in toolbox covers Base64, hexadecimal, XOR and ROT13, so players have nothing to install.

## Technical highlights

- **Server-side answers.** Flags are never sent to the browser. The server compares SHA-256 hashes.
- **Tamper-resistant progress.** Game state is held in a token signed with HMAC-SHA256.
- **A real but contained SQL injection.** Each attempt runs on a disposable in-memory SQLite database (sql.js).
- **Accessible 3D.** The Three.js scene simplifies itself for users who prefer reduced motion, and the racks can also be opened from cards.
- **Basic hardening.** Per-IP rate limiting, input validation and path traversal protection.
- **No web framework.** One Node.js server handles both the application and the game API.

## Getting started

Requires Node.js 18 or later.

```bash
git clone https://github.com/azizjenzri/ecoparc-cyber-escape.git
cd ecoparc-cyber-escape
npm install
npm start        # http://localhost:3000
```

Run the tests, which play the mission through the API and check that forged tokens are rejected:

```bash
npm test
```

## Configuration

| Variable | Purpose | Default |
|---|---|---|
| `PORT` | HTTP port | `3000` |
| `ESCAPE_SECRET` | Key that signs game tokens. **Set your own in production.** | Development value |
| `LEADERBOARD_FILE` | Where the leaderboard is stored | `data/leaderboard.json` |

## Project structure

```
server/index.js       Routes, static files, rate limiting
server/puzzles.js     Hashed flags, hints, network capture, ransomware script
server/sqli.js        Disposable SQLite database for the first challenge
server/token.js       Signed game token
public/js/escape.js   Mission flow, challenges and toolbox
public/js/scene3d.js  3D server room
test/                 End-to-end tests
```

## Documentation

The [full documentation](docs/DOCUMENTATION.md) (in French) covers the design in detail. **It contains the solutions to every challenge.**

## Credits

Interface inspired by [Relic Interface System](https://github.com/yuzushi-dev/relic-interface-system) (MIT). 3D rendering by Three.js (MIT), WebAssembly SQLite by sql.js (MIT). The school, the ransomware and all addresses are fictional.

## License

MIT
