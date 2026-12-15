# Contributing

Thank you for being here. Every project in the Open-Source Arena exists to solve a real problem for disabled people, and every contribution counts, whether it is code, design, research, testing, translation or a correction.

## Ways to help

- **Lived experience.** If you live with the disability a project serves, your feedback is the most valuable contribution there is. Open an issue describing what works, what doesn't, and what you actually need.
- **Research.** Add a better source, correct a wrong claim, or tell us about an existing tool we missed. If a good free solution already exists, tell us so we can pause the project and point people to it instead.
- **Design.** Interface flows, audio-first interactions, easy-read wording, icons and accessible layouts.
- **Code and hardware.** Prototypes, features, tests and open hardware designs for projects marked `build` or `upstream`.
- **Translation.** Interfaces, documentation and easy-read content in Indian and other languages.
- **Testing.** Sessions with real users, done ethically (see below).

## How to contribute

1. **Find something to work on.** Open issues are the problem statements each project solves. Comment on one to say you are taking it, so nobody duplicates your work.
2. **Fork** the repository to your own account.
3. **Create a branch** with a clear name:
   - `feature/<short-name>` for new functionality
   - `fix/<short-name>` for bug fixes
   - `docs/<short-name>` for documentation and research
   - `lang/<language-code>` for translations, for example `lang/kn` for Kannada
   - `support/<short-name>` for added support, such as a new device, language or disability group
4. **Make your change.** Keep each pull request focused on one thing.
5. **Open a pull request** against `main`. Explain what it changes, which problem ID it addresses (for example `BLD-001`), and how it was tested, especially with real users.
6. **Review.** A maintainer will review it, ask questions if needed, and merge it. Disagreement is normal. We decide by asking what serves the people affected best.

Have your own vision for a project? You are welcome to keep a long-running branch or fork with a different approach. Good ideas from forks are welcome back upstream.

## Quality bar for anything we ship

Every contribution must keep the project usable by the people it is for:

- **Accessibility first.** Interfaces meet WCAG 2.2 AA at minimum. They work with screen readers (TalkBack, VoiceOver, NVDA), keyboard only, switch access and large text. Touch targets are at least 48 by 48 dp.
- **Real devices.** Test on low-end Android phones, slow networks and offline mode, not only on new flagships.
- **Plain language.** Use short sentences and common words. Where a project serves people with cognitive disabilities, follow easy-read guidance.
- **Languages.** Never hard-code English text. Make every string translatable.
- **Privacy.** Collect the minimum data. Keep health, location and contact data on the device unless the user explicitly chooses otherwise.
- **Safety.** Features involving emergencies, health or safety need clear failure behaviour, testing with real users, and an honest statement of their limits.

## Working with disabled users ethically

- Ask for informed consent before any test session, and explain what you will record and why.
- Respect people's time. Pay or reimburse testers where you can.
- Never share a tester's personal or health information in issues, commits or screenshots.
- Credit people's insight (with their permission). Nothing about us without us.

## Licence of contributions

By contributing, you agree that your contribution is licensed under the same licence as the project (MIT).

## Code of conduct

Everyone taking part agrees to follow the [Code of Conduct](CODE_OF_CONDUCT.md).
