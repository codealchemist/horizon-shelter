# 11. Security and Privacy

## Today

- A static site with no accounts, no backend, no analytics and no user data leaving the browser.
- Saves, settings and the language stay in `localStorage`; save import validates the file and rejects unknown formats.
- Dev-server endpoints (`/__dev/…`) exist only in `vite dev`, never in the built site.
- The release check workflow runs on `pull_request_target` and never checks out or runs code from the pull request.
- Model build tools run sandboxed: Blender through `art/run_in_blender.py`, Sculta in a network-less container with no host folders.

## Online co-op (epic 5)

| Risk | Rule |
| :---- | :---- |
| A client sends commands it shouldn't | the host validates every command with the same checks as the UI and rejects the rest; clients never send state |
| A client sends malformed or huge messages | `src/net/protocol.ts` checks every message's shape and size before use and drops the peer after repeated bad messages `[ASSUMPTION]` |
| Player names injected into HTML | names are length-limited and escaped before they go into any UI string (the UI builds HTML strings) |
| Room codes guessed | random codes of enough length, short expiry in Netlify Blobs, joins limited per code |
| Signalling function abused | rate limits in the function code, message size caps, entries deleted once the connection opens |
| Players see each other's IP address | WebRTC shares network addresses between peers; the join screen says to play with people you know, and a TURN relay hides addresses only when it is used `[ASSUMPTION]` |
| A modified client cheats | co-op only, no competition or rankings (GDD §21), so the host's authority is enough; no anti-cheat |
| Secrets in the repo | a TURN service credential, if one is needed, lives in a Netlify environment variable and is handed out by a function as short-lived credentials, never committed |

## Privacy

- No personal data is collected; a player name is chosen freely and stays in the players' browsers and in the save.
- Netlify Blobs hold only room codes and connection offers, deleted after use or expiry.
