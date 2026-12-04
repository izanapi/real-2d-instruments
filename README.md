# real 2d instruments

Two instruments for a phone browser, each on one screen.

- [real 2d shaker](https://real-2d-shaker.gotrio5.chatgpt.site/) — tap or swipe the pads, play built-in rhythms, and record two-bar loops.
- [real 2d drummer](https://real-2d-drummer.gotrio5.chatgpt.site/) — flick the pads, slide between drums, and play along with the kick sequencer, Fill Practice, or a click.

## Run locally

Serve this directory with a static web server. For example, run `python3 -m http.server 8080` and open `http://localhost:8080`. The first interaction enables sound. Play the instruments in the foreground.

## Audio

Shaker and the Synth drum kit generate sound in the browser. Dry uses [Virtuosity Drums](https://versilian-studios.com/virtuosity-drums/) by Versilian Studios and Karoryfer Samples. Rock uses [Big Rusty Drums](https://shop.karoryfer.com/pages/free-big-rusty-drums/) by Karoryfer Samples, in [Audizer's Punchy mix](https://audizer.com/free-drum-kits/big-rusty/). Both sample collections are [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). Source and processing notes are in [drummer/samples](drummer/samples/).
