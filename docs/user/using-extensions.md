# Using Extensions

Safelight is extensible: panels, tools, themes, display transforms, and more are installed from GitHub, and every stock panel can be disabled and replaced by a community version. This page covers finding, installing, and managing extensions. To *build* one, see the [developer guide](../dev/extensions/README.md).

## The Extensions panel

The Extensions panel (**View ▸ Extensions**, or **Ctrl+Shift+X**) is where you browse the open source extension library, with master/detail browsing, READMEs, categories, and update checks. It covers the full lifecycle.

### Install an extension

1. Click the **Extensions** button at the top of the window, or press **Ctrl+Shift+X**.

   <picture>
     <source media="(prefers-reduced-motion: reduce)" srcset="images/open-extensions-still.webp">
     <img src="images/open-extensions.webp" width="720" loading="lazy" style="aspect-ratio:720/432" alt="The Extensions button in the top bar is clicked and the Extensions window opens with its list of categories">
   </picture>

2. Search for a name, or for what you want to do.

   <picture>
     <source media="(prefers-reduced-motion: reduce)" srcset="images/search-extensions-still.webp">
     <img src="images/search-extensions.webp" width="720" loading="lazy" style="aspect-ratio:720/420" alt="The words before and after are typed in the search box, and Image Comparison comes first in the results">
   </picture>

3. Click **Install** on the one you like. The first time, Safelight reminds you that extensions are made by other people. Click **I understand** to go on.

   <picture>
     <source media="(prefers-reduced-motion: reduce)" srcset="images/install-extension-still.webp">
     <img src="images/install-extension.webp" width="720" loading="lazy" style="aspect-ratio:720/420" alt="Install is clicked, then I understand in the notice, and the card gets a switch that shows the extension is on">
   </picture>

4. Close the window. The extension works at once, without a restart. This one, Image Comparison, adds **Compare** under the photo, which puts the original beside your edit.

   <picture>
     <source media="(prefers-reduced-motion: reduce)" srcset="images/use-extension-still.webp">
     <img src="images/use-extension.webp" width="720" loading="lazy" style="aspect-ratio:720/585" alt="Compare is clicked under the photo, and a divider with Before on its left and After on its right is dragged across it">
   </picture>

### Everything else in the panel

- **Find one by what it does** — the home page of **Browse** lists every category with the small groups inside it, such as **Grain and noise** or **Print**. Pick a group to see the few extensions that do that job, or a category to see all of it and narrow it with the groups along the top. An extension's page lists the others in its group, to compare. **All extensions** in the sidebar shows everything.
- **Find what you have** — **Browse** lists the extensions you have beside the ones you don't. Its filter shows **All**, only the **Installed** ones (the built-ins too) or only those **Not installed**, and the search box and the categories in the sidebar narrow any of them. Extensions with an update come first. Search for what you want done, such as "fix skin tone" or "photos are grainy", not only for a name; small typos are fine, and the best match comes first. Point at an installed extension's name to see its version.
- **Install** — browse official extensions (GitHub repos tagged with the `safelight-extension` topic; configurable in Preferences ▸ Extensions) or enter `owner/repo`, `owner/repo#branch`, or a github.com URL. The repo is downloaded into `<userData>/plugins/<id>/` and activated live — no restart.
- **See what uses AI** — **Local AI** on a card or page means the author says the extension uses an AI model that runs on your computer; **Online AI** means they say it sends photos to a server. It's their own statement, which Safelight doesn't check, and an extension without a tag hasn't said either way.
- **Disable / enable** — the toggle on each installed extension's card deactivates an extension and removes its contributions while keeping its files and settings. Re-enabling is instant.
- **Settings** — extensions that expose options get a section in **Preferences ▸ Extensions**; **Settings** in a card's ⚙ menu opens it, and so does **Open in Preferences** in the right-click menu of the extension's panels. The ⚙ menu (or a right-click on the card) also has **Change version…** and **Uninstall**.
- **Update** — Safelight checks each installed extension's latest GitHub release (or, for an extension that publishes from its main branch, the version on that branch). The **Updates** tab (first in the sidebar, with a badge showing the count) lists every installed extension that has a newer version. Open **What's new** on a row to read the release notes; its Update button, also on the extension's card in Browse, downloads the new version and reinstalls the extension in place — no restart, and your settings are kept. Updates can also be applied from an extension's detail page or, opt-in, automatically (Preferences ▸ Extensions). An update that needs a newer Safelight than you have is refused until you update Safelight itself.
- **Update Safelight itself** — Safelight has a card too, **Safelight Core**, which Browse shows under **Installed**. It has an **Update** button when a newer version is out, which is also first in the **Updates** tab. Its ⚙ menu opens **Preferences ▸ Updates** and, with **Change version…**, its page, where you can install another release or go back to an earlier one that can open your catalogues. On most systems Safelight closes for the installer.
- **See what's new at a glance** — the Extensions button in the top bar has a dot when updates came out since you last opened the window, and an arrow while Safelight downloads something.
- **Choose a version** — an extension that publishes releases has a version list on its detail page, with its release notes under **What's new**. Pick an older release to go back to it: Safelight keeps you on that version (the page says **Kept at**), so auto-update leaves it alone and the Updates badge doesn't count it, though the Updates tab still shows the newer one. To follow new releases again, pick **Latest** and click **Update** (or **Switch**, if you're on a pre-release). Pre-releases are in the list too; once you install one, you're offered newer pre-releases until a full release passes them.
- **Uninstall** — removes the extension *and deletes its files and stored settings*.

**Safelight Core** (the extension manager, stock themes, the Classic layout, and the built-in display transform) is locked and always on.

## The Essentials

Library, Develop and the standard tools (Basic, White Balance, Tone Curve, HSL, Colour Grading, Detail, Effects, Crop, Transform, Heal, Masking, Edit History, Histogram, Presets, Export, Accessibility and the Library panels) are the **Essentials**. They're official extensions, installed on first launch, and they update through the Extensions window like any other. That means a fix to one tool reaches you without a whole new Safelight release, and you can go back to an earlier version of one tool if an update changes something you rely on.

What happens to your edits:

- **Turning an Essential off or uninstalling it never deletes edits.** The values stay in each photo's edit. The photo just renders without that tool until it's back, and Develop says "This photo uses adjustments from Basic, which is turned off", with a button to turn it on.
- **Exports follow what's installed.** A photo exported while a tool it uses is off is exported without that tool's adjustments. Turn the tool back on before exporting delivered work.
- **Updating an Essential can change the look of photos it touches.** Each release renders every photo with that release's maths. If an update changes a look you've delivered, pick the earlier version from the tool's page in the Extensions window and Safelight keeps you on it.
- **Offline.** Installed extensions keep working without a connection. Installing and updating need GitHub, and so does the first launch, which downloads the Essentials.

## Are extensions safe?

Extensions are JavaScript running inside the app, installed from GitHub repos you choose. Install only extensions you trust — the same judgment you'd apply to IDE plugins.

## Where to start

Safelight installs nothing without asking: you pick extensions here or in the welcome setup's starter kits. A few to try first:

- **Advanced Library Sort** — custom sort orders, a live search bar, and smart searches.
- **Image Comparison** — before/after via hold-to-preview and a draggable split on the Develop canvas.
- **XMP Tools** — XMP sidecar read/write and Lightroom preset import. Lightroom `.xmp` presets need an importer like this one; without one, the Presets panel's Import says so and links to the **Presets** category in the Extensions window.

## Starter kits

Starter kits are groups of verified extensions by shooting style, curated in the Safelight extension registry. Open **Starter kits** in the Extensions window (or run the welcome setup again) to install a kit. Kits only list extensions on the verified list, and setup only installs the version that was reviewed: if an extension has moved past its review, or Safelight can't confirm its current version right now, setup skips it and you can install it from the Extensions window yourself. Setup never removes anything; uninstall extensions from **Browse** in the Extensions window, with its filter on **Installed**.

## Manual install

Extension installation downloads from GitHub. On a restricted network, you can install manually instead: clone the repo to a local folder, then drag-and-drop the folder onto the Extensions panel. If an install fails with "Failed to fetch", check your connection and whether `github.com`, `api.github.com`, `codeload.github.com` and `*.githubusercontent.com` are allowed through your firewall.
