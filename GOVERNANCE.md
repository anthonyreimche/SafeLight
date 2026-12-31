# Governance

This page explains who makes decisions about Safelight and how you can take part. It describes how the project works today.

## Who decides

Safelight has one maintainer, Anthony Reimche, who founded it. The maintainer decides what goes into the core app and how it behaves, reviews every change, and builds and publishes every release.

## How work is chosen

Work on the core starts from a bug report, a feature request or the maintainer's own plan. All of it is public:

- [Issues](https://github.com/anthonyreimche/SafeLight/issues) hold the bugs and requests. New ones are labelled by type and priority automatically, and bugs are placed ahead of requests.
- The [project board](https://github.com/users/anthonyreimche/projects/4) shows where each one stands, and the [roadmap](ROADMAP.md) explains how to read it.

Priorities shift with what people build and ask for, so a place on the board isn't a promise.

## How a change gets into the core

1. Open an issue to discuss the idea before you build it.
2. Send a pull request. The [contribution guide](docs/dev/contributing.md) covers setup, tests and what to include, and [AI use](AI.md) covers work done with AI tools.
3. The type check and tests run on Windows, macOS and Linux.
4. The maintainer reviews the pull request and decides whether to merge it.

Most new features belong in an extension rather than the core, so a good idea may be sent that way instead. You keep the copyright to what you contribute, under the same GPL v3 as the rest of the project.

## Extensions

Extension authors run their own projects. They choose their licence, features and release schedule, and publishing one needs no approval.

The [extension registry](https://github.com/anthonyreimche/safelight-registry) is run by the project. Verified badges, bans and what the open source extension library shows are at the maintainer's discretion. [EXTENSIONS.md](EXTENSIONS.md) has the terms, and the registry's README explains how to appeal a ban.

## Becoming a maintainer

There is no set process for this yet. Contributions of every kind are welcome in the meantime, and the contribution guide lists [good places to start](docs/dev/contributing.md#where-to-start).

## Conduct and security

The [code of conduct](CODE_OF_CONDUCT.md) applies wherever the project is discussed. Report security problems privately, as [SECURITY.md](.github/SECURITY.md) describes.
