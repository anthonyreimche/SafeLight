# Tutorial videos

These scripts film the four short videos linked from the docs and the site. They drive a running Safelight with a real pointer and real keys, so after a change to the interface you run them again instead of recording by hand.

| File | What it does |
|---|---|
| `videos.mjs` | The four videos: what is clicked and what the captions say. This is the file to edit. |
| `app.mjs` | Finds things on screen by their name, moves the pointer, and keeps every picture the window draws. |
| `timeline.mjs` | Turns the pictures, the pointer's path and the captions into the frames of the video. |
| `encode.cjs`, `encode-page.cjs` | Draw those frames and encode them as H.264, with the encoder that comes with Electron. |
| `mp4.mjs` | Writes the MP4 file. |
| `scrub-exif.mjs` | Takes names, serial numbers and locations out of the copies of the photos. |
| `pick-folder.cjs` | Answers the system's folder window, which can't be filmed. |

## Film them again

1. Put the sample photos in a folder of their own. The ones used so far are listed in [Short videos](../../docs/user/videos.md#sample-photos), and `videos.mjs` names three of them. Use only photos whose licence lets you show them. The script copies them into the scratch folder and opens the copies.
2. Start Safelight on a new profile that has only the standard tools, because everything else you have installed would be in the picture. Close What's new if it opens. Start it with `--remote-debugging-port=<port>`, and with these variables set:
   - `NODE_OPTIONS=--require=<full path of pick-folder.cjs>`
   - `TUTORIAL_FOLDER_FILE=<a text file>`, which the script writes the next folder into
3. Film, then encode. Filming needs Safelight running and encoding doesn't:

```
node build-scripts/tutorial-videos/record.mjs film all --port <port> --photos <folder> --answer <the text file> --work <scratch folder>
node build-scripts/tutorial-videos/record.mjs encode all --work <scratch folder> --out <folder>
```

Use the name of one video instead of `all` to do just that one. Each video comes out as an `.mp4` and a `.webp` still, which belong in `site/video/`.

If something on screen has a new name, filming stops with "Nothing on screen answers to …" and leaves a picture of the window in the scratch folder. Change the name in `videos.mjs`.

The third video installs Image Comparison from GitHub, so uninstall it before you film that one again.

Watch each video before you publish it, and check that nothing private is in the picture.
