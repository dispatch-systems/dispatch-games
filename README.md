# Dispatch Games

Games for the people who work at delivery companies, played against their own team and everyone
else's. The site is one Cloudflare Worker: files the browser loads, and a small API with a D1
database behind it.

| Directory     | Holds                                                                                     |
| ------------- | ----------------------------------------------------------------------------------------- |
| `src/games/`  | The games, a folder each, and `index.ts`, which lists them                                |
| `src/site/`   | The pages around them, in React                                                           |
| `src/worker/` | The API, every address under `/api/`                                                      |
| `migrations/` | The database, a file for each change to it                                                |
| `tests/`      | `worker/` runs in Cloudflare's own runtime, `screens/` in a browser, and the rest in Node |
| `tooling/`    | What the build and the checks use                                                         |

`cloudflare.config.ts` says what the Worker is given, and `vite.config.ts` how it is built.

## Working on it

Node 26 (`.node-version`), then:

```sh
npm ci
npx playwright install --only-shell chromium
npm run dev     # the site on this machine, with DSPs and players made up for it
npm run check   # everything a pull request has to pass
```

`npm run dev` prints how to sign in, and a link to `/admin`. The tests in `tests/screens/` start the
site themselves, so none may be running.

A change is a pull request into `dev`, squashed. `dev` is the test site and `main` the live one,
and a release is `dev` merged into `main`. A merge deploys neither: `npm run build`, with
`-- --mode dev` for the test site, and then `npm run release` put a branch on Cloudflare.

A migration that has been deployed is never edited: a change to a table is a new file.

## A daily game

Its folder has `rules.ts`, or files like it, which the page and the server may both use, and
`server.ts`, which only the server does: it makes a day, takes a player's moves and says what they
may see (`src/games/daily.ts`). `src/games/servers.ts` lists them.

`screens.tsx` is what the site shows of it (`src/games/screens.ts`): the day while it is played and
once it is over, how to play, and what is shared. The site has the rest of a game's page, which is
the same for each: its buttons, statistics, result and places. A game is loaded apart from the
page it is opened from, once that page is up, and is given the room that is left on its own, which
it sizes itself by. It is played without scrolling on every screen `tests/screens/` lists, phones
held sideways among them. What more than one game draws is in `src/games/shared/`.

A day is the same for everyone and turns at midnight Pacific. It is drawn a week ahead, each night,
from the list items used least.

## A game played at any time

It is played in rounds, one after another, and a player's best counts for the day, the month and
all time. It has a daily game's folder and line in `index.ts`, and less of a server: `server.ts` is
one function (`src/games/anytime.ts`), which is given what a round was made from and what was sent
of it, and says what it scored, how long it took and whether only a machine would score so.
`src/games/servers.ts` lists it under `ANYTIME`, and the site and the API have the rest: rounds,
bests, boards, sharing and reports.

A player holds one round of each game, a number from the API that everything left to chance in it
is made from. `finish` sends it back with how it was played, and is answered with what it scored
and the next one, so playing again waits for nothing. A round counts once, on the day the API hears
of it, and can't have been played for longer than the player has held it. The browser keeps one
that got no answer and sends it again.

Stack Up sends when each crate was dropped, and the server plays it again by the same `rules.ts`.
Its rules are in whole numbers, so both come to the same score. A game that can't be played again
sends its points and its time in place of its moves. Its `server.ts` then refuses more points than
can be scored in that time, which can't be longer than the round was held. What is left to cheat
with is a very good score, and `machine` puts that on the platform owner's list.

`screens.tsx` exports `AnytimeScreens` (`src/games/screens.ts`): the round while it is played and
once it is over, how to play, and what is shared.

## Accounts

Every player belongs to a DSP and signs in with its short code, a username and a password.
Whoever claims a DSP proves an email address first, and is its owner. The others join by its
invite link. Only an owner's address is kept, and no name leaves the DSP.

The site sends email from `MAIL_FROM`, an address on a domain the Cloudflare account sends email
for, named when it is built. Without one it sends none.

## Dispatch

A DSP that is on Dispatch has the site in its dashboard, in a frame. Its people come in with a
ticket the dashboard gets for them and need no password, though they can set one
(`src/worker/arrivals.ts`). Its name, short code, station and people are as Dispatch last said, and
can't be changed here (`src/worker/dispatch.ts`). `src/site/frame.ts` is what the page and the
dashboard tell each other.

What members had in the games Dispatch once had itself waits in `moves`, and is their player's as
soon as they have one here.

Both sides sign with one secret, `DISPATCH_SECRET`, set on Cloudflare. A site that is to have it is
built with `WITH_DISPATCH=1`, and one without it answers nothing at `/api/dispatch/`. `EMBEDDED_BY`
is the addresses that may hold the site, with spaces between, where they aren't Dispatch's own.

`npm run dev` makes a secret for this machine and prints it, with a member to come in as.

## Leaderboards

A player's own DSP sees them as they are. The boards other DSPs see hold verified DSPs alone, and
each is made at most once a minute, whoever looks, and an all-time one every five. A DSP's own
score is the average of its best five players. Overall, and the board of DSPs, count the daily games
alone.

The platform owner verifies DSPs, hides games and answers reports at `/admin`. `npm run admin`
prints a link that lets them in once.

## What a visit costs

Files are free to serve and the API is not, so a game asks the server only for what it can't know,
and the site keeps what it was told. A test holds the longest day of every daily game to 40
requests, and `npm run sizes` the first visit to 90 KB.

One address, and one player, may ask for so much a minute, each request counted by what answering it
costs (`COSTS` in `src/worker/routes.ts`). A DSP has 500 players at most, a player is signed in with
100 browsers, and 1,000 emails are sent in a day. Nobody honest should meet any of these.

## The lists

What the daily games are made from, such as the words and puzzles still to come, is kept out of
this repository and written to the database from a private one.

## License

Copyright 2026 Dillon Lillehaug. Dispatch Games is source-available under the Functional Source
License, version 1.1, with Apache 2.0 as its future license ([LICENSE](LICENSE)). Anyone may use,
change and share it, including running it for their own business, but not offer it or anything
built from it to others as a competing commercial product or service, hosted or not. Two years
after each version is released, that version is also available under the Apache License 2.0.

The words Wordy takes come from [SCOWL](http://wordlist.aspell.net), under
[its own notices](src/games/wordy/SCOWL-COPYRIGHT.txt). The typeface is [Bricolage Grotesque](https://github.com/ateliertriay/bricolage), under the
[SIL Open Font License](src/site/font/OFL.txt). The map in Pin City is drawn from
[us-atlas](https://github.com/topojson/us-atlas) (ISC), which is made from the Census Bureau's
boundaries.
