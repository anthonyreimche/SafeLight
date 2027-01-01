# Project history (`api.git`)

Needs Safelight 3.2.10.

A project can keep a history: a real git repository that records the catalogue's state at each snapshot. Any git tool can read it, push it or pull it. `api.git` is how an extension, such as a Git History panel, works with that history.

## Who gets it

`api.git` is given only to an extension whose manifest declares it:

```json
"permissions": { "git": true }
```

Every other extension gets `undefined`, and so does the browser build. The declaration is shown in the store, like other permissions. Remotes are guarded separately (see [Remotes](#remotes)).

## What a history holds

The history sits in the project's working folder (`.safelight/git`). If that folder is redirected, for example because the photo folder is read-only, the history moves with it. It is a bare repository: there is no work tree. The catalogue itself plays that part. If you want files to browse, `git clone` the history.

Each commit holds a text mirror of the catalogue:

| Path | Holds |
|---|---|
| `safelight.json` | The catalogue's id and the mirror's format (1). |
| `photos/<hh>/<name>.json` | One file per photo (masters and virtual copies alike), named after its key: its path in the project ("/", Unicode NFC) plus a virtual copy's name, as Studio Collab keys photos. Catalogue ids are made at random by each computer's import, so the key, not the id, matches a photo between computers; the id that wrote the file is kept in it. |
| `blobs/<hh>/<name>/<rest>` | Extensions' per-photo data (`putPhotoData`), byte for byte. Files over the size set in Preferences are left out, listed in `status().leftOut`, and never removed or written over by a checkout, switch or merge. Data stored with `putLocalPhotoData` (3.4.0) is in no version: see [Data that stays on this computer](#data-that-stays-on-this-computer). |
| `sections/<extension id>/<id>.json` | Project data an extension registered with `registerHistorySection`. |
| `workspace.json` | The saved layout that was showing, with its extension lock. The lock is never stored as accepted, and its recording time is left out. |

A photo's file holds:

- its rating, flag, colour label and keywords;
- its turn, stack, copy name and input profile;
- its edit at the history cursor, exactly as stored;
- the times its parts last changed. A merge compares these times.

The photo's file facts (EXIF, size, dates), its previews and its edit's history steps are never committed. Source photos are never committed either. Keys are sorted, and numbers are written exactly, never rounded. As a result, a slider move shows as a one-line diff, and a new default or an extension update changes no file.

The workspace belongs to the profile, not the project. It never counts as a change on its own. It is recorded whenever something else is committed.

## Calls

Every call that fails rejects with a `GitErrorLike`: an `Error` that has a `code` (see `GitErrorCode`, both in `safelight.d.ts`), for example:

- `author-needed`
- `read-only-folder`
- `main-window-only`
- `auth-required`
- `remote-refused`

| Call | Does |
|---|---|
| `status()`, `useStatus()` | Shows the branch, HEAD, and how many photos differ from HEAD. `useStatus` keeps it fresh while a component uses it. |
| `head()` | Says whether the project has a history, and the branch and commit HEAD is on, in one quick call that doesn't compare the catalogue. Use it at start-up: `status()` returns the branch too, but works out the whole comparison first, which takes a while on a big catalogue. Needs Safelight 3.2.10. |
| `init()` | Starts the history with a commit of everything. Needs a name in Preferences ▸ Previews ▸ Your name. |
| `commit(message?)` | Commits the catalogue as it is now. Returns null when nothing changed. |
| `log({ ref?, photoId?, limit? })` | Lists commits, newest first. With `photoId`, only those that changed that photo. A commit Safelight made by itself has `auto`, the reason its `Safelight-Auto:` trailer gives (`"closed"`, `"caught-up"`, `"before-batch"`, `"before-restore"`, `"before-switch"`, `"before-merge"`); `message` leaves the trailer out. |
| `diff({ from, to?, photoIds? })` | Lists the changes per photo and setting. With `to` left out, it compares against the catalogue now. |
| `changedSince(ref)` | Gives the ids of the photos that differ from `ref`, for a grid filter. |
| `readPhoto(ref, id)` | Returns a photo as a commit holds it, its params with every setting filled in. Its `edit` can go straight into Image Comparison's `compare.reference`. |
| `readWorkspace(ref)` | Returns the workspace a commit was made with. |
| `checkout({ ref, photoIds? })` | Writes a commit's state back (see [Writing back](#writing-back)). HEAD stays where it is. |
| `branches.list/create/switch/rename/remove` | Manages branches. `switch` commits first, moves HEAD, then writes the branch's state back. |
| `branches.nameProblem(name)` | Says why `create` would refuse a name, as a `GitNameProblem` (`code` `"bad-name"` or `"name-taken"`, and core's reason in `message`), or null when it would take it. Nothing is made, so you can turn a name down before you commit or switch. Needs Safelight 3.2.10. |
| `merge(ref)`, `resolve(picks)` | Merges another branch in, or takes a different side of a conflict (see [Merging](#merging)). |
| `tags.list/create/remove` | Manages tags. A tag with a message is annotated. |
| `remotes.list/add/remove/fetch/push/pull` | Works with https remotes (see [Remotes](#remotes)). |
| `objects.pack({ ref, have? })`, `objects.unpack(pack, { as })` | Carries commits without a remote, as Studio Collab does. `unpack` checks that every commit holds only a Safelight history before pointing `refs/remotes/<as>` at it. |
| `onChange(cb)` | Calls `cb` after any change to the history, from any window. |
| `onWillWriteBack(cb)`, `onDidWriteBack(cb)` | Tell you before and after the history writes its state into the catalogue: see [Before and after a write-back](#before-and-after-a-write-back). Needs Safelight 3.2.10. |

Branch and tag names follow git's rules, and also refuse what Windows can't hold in a file name. Names that differ only by case count as the same name.

### Writing back

A checkout writes a commit's state back as ordinary edits, so the grid, Develop, History, the other windows and Studio Collab all see the change:

- **Ratings, flags, labels and keywords** go in one catalogue write, with stacks, copy names, input profiles and turns. Together they make one Library undo step.
- **Each photo's edit** gets one History step, written the way Paste Settings writes. The photo open in Develop is settled first.
- **What's checked first:** uncommitted changes are committed before anything is written. If that commit fails, nothing is written.
- **What a restore never does:** it never adds or removes a photo. Photos missing on either side are listed in `notInCatalogue` and `notInCommit`.

A checkout of a whole commit also does more:

- It gives back registered sections.
- It asks the workspace extension lock to use the versions that commit's workspace recorded.

Every whole checkout first lets an earlier checkout's lock go; so do a branch switch and leaving the project. A checkout of some photos never touches the lock.

A branch switch or fast-forward writes the branch's state back first and moves HEAD only once that has worked, so a failed write-back leaves HEAD where it was. Every write (commits, checkouts, switches, merges, the automatic snapshots) runs one at a time.

### Before and after a write-back

Needs Safelight 3.2.10.

`onWillWriteBack(cb)` is called before a write-back puts anything into the catalogue. This happens in the window doing it, the main window. `onDidWriteBack(cb)` is called once the write-back has ended. Both return the call that removes the listener, and both are removed when your extension stops.

The event is `{ kind, ref?, photoIds? }`:

| `kind` | When | `ref` | `photoIds` |
|---|---|---|---|
| `"switch"` | `branches.switch` | the branch | |
| `"checkout"` | `checkout` | the commit's id | the photos named, if any |
| `"fast-forward"` | `merge` or `pull` when ours is behind | the ref as given | |
| `"merge"` | `merge` or `pull`, three-way | the ref as given | |
| `"restore"` | `resolve` | | the photos it writes |

- **Listeners are awaited.** Each is awaited for up to 5 seconds before anything is written. A listener that throws, or takes longer, never stops the write-back.
- **When "will" fires:** after the commit of uncommitted changes that comes first, and before the catalogue is touched. It doesn't fire for a merge with nothing to write (`up-to-date`).
- **When "did" fires:** the event comes back with `ok`. By then HEAD has moved for a switch or fast-forward, and the merge commit is made for a merge. `ok: false` means the write-back failed partway, and the catalogue may hold part of it. For a switch or fast-forward, HEAD has not moved in that case.

Pause anything that sends the catalogue's changes elsewhere in "will", and resume it in "did". Studio Collab does this, so another branch's look never reaches the room.

### Merging

A merge works setting by setting, where a setting is a record field, or one key of the edit's params or extension values:

- **One side changed it:** that side's value is taken.
- **Keywords:** they merge as sets, so they never conflict.
- **Both sides changed it differently:** the side whose part changed last wins. That is the record group's change time, or the edit's for edit settings. The setting is then listed in `conflicts`.
- **Both sides made an edit of a photo the base never edited:** each side is compared with the photo's starting look, so only the sliders each side moved count.
- **Extension data files and sections:** each merges as a whole file. Where both sides changed one, ours is kept and it is listed in `conflicts` with `setting: "file:<path>"` and an empty `photoId`.
- **The workspace:** never merged.

The merged photos are written back, then committed with two parents. To take a different side of a conflict, pass it to `resolve()`. That writes the value back and commits it.

### Remotes

Only https remotes work. ssh and folder remotes may come later. Safelight keeps a project's remotes itself, not in the history's own config, which travels with a copied folder: the address and the branches a fetch or push moves are given on every call, and a proxy, push address or upstream in the folder's config decides nothing. A fetched branch that holds anything but a Safelight history is taken out again, and the fetch fails.

- **Asking first:** before an extension first uses a remote of a project, Safelight asks the person in a native dialogue that names the extension and the host. A remote already in the folder's config needs this too.
- **Credentials:** when the host wants a user name and password or token, Safelight asks for them in its own window and, if the person ticks Remember, keeps them in the OS keychain. Your extension never sees them.
- **Redirects:** a redirect to another host is refused.
- **Uninstall:** uninstalling an extension forgets what the person allowed it and what was kept for it.

## Data that stays on this computer

Needs Safelight 3.4.0.

An extension stores data that must not leave with the history, such as faces, with [`api.develop.putLocalPhotoData`](stores.md). Such data is in no commit, and isn't counted by `status()`. A commit that holds some, made before the extension kept it this way or on another computer, never brings it back: a checkout, a switch and a merge pass over it, and list it nowhere.

`api.develop.removeLocalPhotoDataFromHistory(key)` takes an extension's own data out of the versions already saved, once the person has agreed. It changes every commit that holds some:

- **What stays:** the author, dates and message of each commit, every other file in it, and the branches, tags and merges. A commit that held nothing but that data stays too, as an empty one.
- **What changes:** a commit that held the data, and every commit after it, gets a new id, and a signature on it is dropped. Commits before the first one that held it keep theirs. Don't keep commit ids across `onChange`: one you held may be gone.
- **Carried refs** (`refs/remotes/…`) change along with the branches. What is on a remote or another computer doesn't. A push to a remote that has the old commits is refused, and fetching from it or unpacking from a teammate who has them brings them back.
- **If Safelight stops partway,** the history is whole, and the next open finishes the job.

## Who writes

Only the main window writes a history. A pop-out reads it, and its writes reject with `main-window-only`. A read-only folder or read-only open reads its own history (the folder's, not the redirected copy's) and writes none.

## Automatic snapshots

These follow Preferences ▸ Previews ▸ Project history:

- **Closing a project, or opening another,** commits what changed.
- **Opening a project** commits, once the window has been idle a while, whatever changed while the history wasn't looking: the app quit, or the command line wrote.
- **Paste Settings** on several photos takes a snapshot first.

- **An extension writing edits to several photos** gets a snapshot too, whether it asks or not. When one extension's edit steps reach a second photo within ten seconds of each other, and at least one of those photos isn't the one the person has open, Safelight first takes one snapshot of the catalogue as it stood before that run's first write. Editing by hand with the panels, one photo after another, never counts.

`api.catalog.beforeBatch(label, ids)` asks for the same snapshot before your own batch, under a name you choose. It never rejects, and does nothing without a history.

A notice about the open project, such as a merge's outcome, can pass `project: true` to `api.ui.notify`, so it is taken down when the project is closed or another opened (3.2.10).

## Your own project data

`api.registerHistorySection({ id, read, write })` keeps project data you hold outside the catalogue in the history, as `sections/<your id>/<id>.json`:

- `read()` returns your value for the open project as JSON, or null for none. It is called when a commit is made.
- `write(value)` takes a value back on a whole checkout or a merge.

No extra permission is needed.
