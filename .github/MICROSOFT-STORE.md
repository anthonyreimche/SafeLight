# Safelight in the Microsoft Store

A Store listing is free, and Microsoft signs the package, so people who install from the Store get no
SmartScreen warning. The installer on GitHub stays unsigned.

## Once: the account and the name

1. Open [storedeveloper.microsoft.com](https://storedeveloper.microsoft.com), choose **Individual**, and
   sign in with a personal Microsoft account. It asks for a government ID and a selfie on your phone.
2. In Partner Center, choose **New product ▸ MSIX or PWA app** and reserve the name **Safelight**. A name
   is held for three months. If it's taken, **Safelight Photo Editor** fits everywhere below.
3. Under **Product management ▸ Product identity**, copy the three values into `package.json`, under
   `build.appx`. They aren't secret.

   | Partner Center | `build.appx` |
   |---|---|
   | Package/Identity/Name | `identityName` |
   | Package/Identity/Publisher | `publisher` |
   | Package/Properties/PublisherDisplayName | `publisherDisplayName` |

## Every release

1. Closing the milestone also makes the Store package. On the **Milestone Release** run's page, under
   **Artifacts**, download **microsoft-store** and unzip it.
2. In Partner Center, start a new submission (or **Update**), replace the package with the `.appx`, and put
   the release's highlights in **What's new**.
3. Submit. Certification can take a few days, and people get the update by themselves after that.

A pre-release never goes to the Store.

`node build-scripts/package-store.mjs --trial` makes a package with a made-up identity, for trying one out.

## What to fill in

**Price:** free. **Markets:** all. **Category:** Photo + video. **Secondary category:** Multimedia design ▸
Photo + video production.

**Privacy policy:** `https://github.com/anthonyreimche/SafeLight/blob/main/PRIVACY.md`

**Website:** `https://anthonyreimche.github.io/SafeLight/site/`

**Support:** `https://github.com/anthonyreimche/SafeLight/issues`

**Age rating:** the questionnaire is yours to answer. Safelight has no violence, gambling, purchases, ads or
chat, and doesn't share a person's location. Some extensions can send a photo somewhere when asked to.

**Short description**

> A free, open source RAW photo editor where every tool can be kept, replaced or removed. There is no account, and photos stay on your own computer.

**Description**

> Safelight is a free, open source RAW photo editor and photo library. It has a full set of familiar tools, and each one can be moved, replaced or turned off.
>
> With most photo editors, the maker decides what's in the box. Safelight is a lean core plus real extensions, so you decide. The tools for tone, colour, masking and export, and even the photo library, are extensions. A tool that's turned off is gone from the screen instead of buried in a menu.
>
> Starter kits fit different ways of shooting. When a better tool comes along, it goes in beside the ones you have, and your layouts, shortcuts and finished edits stay as they were. Your originals are never touched, and an update to Safelight never changes an old edit.
>
> There is no account, no subscription and no paid edition. Your photos stay on your own computer.
>
> The first time you open Safelight, it shows you its standard tools and downloads the ones you choose. After that it works offline. More tools are in the open source extension library, made by photographers and developers who each publish their own. You choose what to install, and Safelight tells you who made it.
>
> Safelight is free software under the GNU GPL v3. Its source code is on GitHub.

**Features**

> - Opens RAW files from most cameras, and JPEG, TIFF, PNG and HEIC
> - Never changes your originals
> - Every tool can be moved, replaced or turned off
> - Starter kits for different ways of shooting
> - More tools in the open source extension library, all free
> - No account, no subscription, no ads
> - In English, French, German, Simplified Chinese and Traditional Chinese

**Search terms**

> raw photo editor, photo editor, raw developer, photo library, photo culling, open source photo, lightweight photo editor

**System requirements:** graphics that support WebGL 2. Leave memory empty: no minimum has been measured.

**Copyright:** © 2026 Anthony Reimche. **Licence terms:** GNU General Public License v3,
`https://github.com/anthonyreimche/SafeLight/blob/main/LICENSE`

### Pictures

In this order, with these captions:

| Picture | Caption |
|---|---|
| Develop | Develop a photo with the tools you chose |
| Few tools | Keep only the tools you use |
| Deep edits | Or go as deep as you like |
| Library | Sort, rate and find your photos |
| Extension library | Add a tool when you want one |

### Submission options

**Why Safelight needs `runFullTrust`**

> Safelight is a desktop photo editor built with Electron. It needs full trust because Electron apps run as ordinary desktop programs. Safelight reads RAW photos from the folders the user opens, on internal drives, memory cards and network drives, writes a small catalogue of ratings and edits beside those photos, and saves exported pictures where the user chooses. It never asks for administrator rights, installs no service or driver, and changes no system settings.

**Notes for certification**

> No account or sign-in is needed.
>
> 1. On first launch, a four-step setup opens. Step 3, "Extensions", has Safelight's standard tools already picked. Step 4 lists what will be downloaded, says that extensions are made by third parties, and installs them only when you click Install. This needs an internet connection once.
> 2. Then open any folder with photos in it. Double-click a photo to edit it. Export saves a copy.
>
> About extensions: Safelight is a photo editor with add-ons. They are JavaScript tools that add to photo editing, library and export, which is what the listing describes. None installs unless the user picks it and clicks Install. They come from public GitHub repositories through Safelight's own library, which can block an extension that turns out to be harmful. A copy from the Store never updates Safelight itself from anywhere else.
