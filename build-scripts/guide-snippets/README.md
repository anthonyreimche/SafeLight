# Snippets for the user guide

These scripts make the short looping pictures beside the steps in [Getting Started](../../docs/user/getting-started.md) and [Using Extensions](../../docs/user/using-extensions.md). They drive a running Safelight with a real pointer and real keys, so after a change to the interface you run them again instead of recording by hand.

| File | What it does |
|---|---|
| `scenes.mjs` | What is clicked, where each step begins, and which part of the window its snippet shows. This is the file to edit. |
| `app.mjs` | Finds things on screen by their name, moves the pointer, and keeps every picture the window draws. |
| `timeline.mjs` | Picks the pictures of one step and shortens the pauses in it. |
| `snippet.mjs` | Crops them, draws the pointer, and writes the animated WebP and a still of the result. |
| `scrub-exif.mjs` | Takes names, serial numbers and locations out of the copies of the photos. |
| `pick-folder.cjs` | Answers the system's folder window, which can't be filmed. |

The snippets are WebP because the same pictures as GIF came out six to ten times larger.

## Make them again

1. Put the [sample photos](../../docs/user/images/README.md#sample-photos) in a folder of their own. If you use others, their licence has to let you show them, and `PHOTOS` in `scenes.mjs` has to say how many there are. The script copies them into the scratch folder and opens the copies.
2. Start Safelight on a new profile that has only the standard tools, because everything else you have installed would be in the picture. Close What's new if it opens, install any updates the Extensions window offers, and sort the Library by name, so the same photo comes first every time. Start it with `--remote-debugging-port=<port>`, and with these variables set:
   - `NODE_OPTIONS=--require=<full path of pick-folder.cjs>`
   - `GUIDE_FOLDER_FILE=<a text file>`, which the script writes the next folder into
3. Film the scenes, then cut the films into snippets. Filming needs Safelight running and cutting doesn't:

```
node build-scripts/guide-snippets/record.mjs film all --port <port> --photos <folder> --answer <the text file> --work <scratch folder>
node build-scripts/guide-snippets/record.mjs cut all --work <scratch folder> --out docs/user/images
```

Use the name of one scene instead of `all` to do just that one. Cutting prints the `width` and `style` that the page's `<img>` needs. The height goes into `style` because GitHub drops that attribute, and a `height` on its own would squash the picture on a phone there.

If something on screen has a new name, filming stops with "Nothing on screen answers to …" and leaves a picture of the window in the scratch folder. Change the name in `scenes.mjs`.

The last scene installs Image Comparison from GitHub, so uninstall it before you film that one again.

Look at each snippet before you publish it, and check that nothing private is in the picture.
