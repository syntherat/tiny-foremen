# Teammates' work

When you pull somebody else's commits, their work builds in your city, as if it was done here. Nothing is
fetched from GitHub or anywhere: the server only asks the git on your computer, and only what was pulled counts.

![A teammate's building site](images/pulled-work.jpg)

## What counts

One edit for each file changed in each commit, the unit of the work done before
([town.md](town.md#work-done-before-servertownpastts)), for the folders the town has.

| Commit | Counts |
|---|---|
| A teammate's, newly arrived in the branch | yes, at once |
| Your own, made on this computer or elsewhere | no: what agents did here was counted as they did it. Work you type by hand isn't counted either |
| A merge | no, the commits in it do |
| One that was only fetched | not until it is pulled, merged or checked out |
| Rebased or picked | once: a commit is known by its author, the author's time, its title and its files |
| Squashed, or taken back | only files that end up in a state the project never had before |
| From before the city was started, or from before this was built | no: the first look only notes where the branches are |
| A repository put into the folder later | no, but its files get their buildings as always |

A branch counts when you check it out. Going back and forth between branches counts nothing again. Repositories in
the project's folders count too, and a project that is a folder of a larger repository sees only its own files.

## Who is you

- the address in git's settings for the project (`git config user.email`)
- every address you made commits with here (git's own log of the branch, `git log -g`)
- addresses you said yes to

An address that looks like yours (the same name, or the same words before the `@`) is asked about once, in an alert:
"Is ... you?" Its work waits for the answer. Everybody else is a teammate.

## How it looks

| Piece | What |
|---|---|
| Sites | the same as ever, at the same real speed. A few at a time, however big the pull ([building-works.md](building-works.md)) |
| Crew | red helmets, on every site a teammate's work began |
| Board | "Built by" and a name, at the site's front corner. Who did most in the folder is on it |
| Alert | "12 commits by Alex, 3 buildings go up". "Go there" goes to the next of them; it stays a day, or until you put it away |

Homes, shops and streets that follow from the work are the city's own: they have the usual crew. If the city was
closed during the pull, its small buildings stand already when you open it, as with an agent's work.

## Names

Names and addresses are read from git when the page needs them. They are not in the city database, the saved towns
or the server's log. What is remembered (where the branches were, which folders went up a level, which addresses you
answered for, as marks that can't be read back) is in `~/.claude/tiny-foremen/pulled/<folder>-<hash>.json`.

## Files

| File | Job |
|---|---|
| `server/town/pulled.ts` | what is new in the branches, whose it is, what is remembered |
| `server/town/watch.ts` | notices `.git/HEAD` and `.git/logs/HEAD`, which git writes last when a branch moves. A repository that keeps its files elsewhere (a worktree, a folder of a larger one) is looked at 5 seconds after a file changed |
| `server/project.ts` | `look`, `countPulled`: adds the work, sees which buildings went up a level, tells the page first and the city then |
| `shared/pulled.ts` | what the page is told (`event: pulled`) |
| `client/city/guests.ts` | whose site it is, and the boards; the crew's helmets are in `townspeople.ts` |
| `client/city/ui/{alertBook,desk}.ts` | the alerts; the answer goes to `POST /api/pulled` |

If the server stops between noting the commits and saving the town, those commits are missed: rather that than
counting them twice. If git is missing, broken or takes more than 30 seconds, nothing counts and the next look tries again.

Tests: `server/town/pulled.test.ts` (made-up repositories: pull, rebase, squash, branches, nested repositories),
`client/city/ui/ui.test.ts` (what the alert says).
