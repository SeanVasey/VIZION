# 21. The green top

Date: 2026-12-22
Status: accepted (supersedes the ORDER and the blurred bars of
[0019](./0019-prompt-first-and-quiet.md); its flat surfaces, one-screen rule and
single primary button are RETAINED)

## Context

ADR-0019 put the prompt first and removed the ornament. The owner tried it on
and turned it down: "It's kind of ugly", "I liked the original with the
selections on top", and the change should be "more significant than just
rearrange and take some design stuff out". Two mocked directions followed, and
the owner chose the first, the one with the green panel.

## Decision

**The top of every signed-in screen is a panel of the brand green.** The logo
row is sticky. Below it, at full size, is one word: the chosen mode on Enhance,
the screen's name on Library and Settings.

**Selections are on top again.** Mode, that mode's own options, model and
thinking sit on the panel. The prompt is under it, on the bare page, and ENHANCE
rests on the nav.

**The composer and the result are two screens on one route.** A run replaces the
composer, and the result replaces the run. "Edit prompt" and "Back to your
result" go between them, and nothing is lost either way. A draft that differs
from what produced the result opens the composer, so a resumed prompt is never
hidden behind an old result.

**The result is the text.** Original and Enhanced are two sides of one switch,
additions carry a highlighter and an underline, and Copy, Save, Refine and More
sit on one bar. Everything rarer is inside More.

**Ink on green, by scope.** `.laser-panel` re-points the text roles, so a
control placed on it turns to ink with no variant of its own. This is how the
rule against Laser text on light holds without asking every component to know.

**One quiet fill.** Secondary buttons, fields and option rows share
`--fill-quiet` with no outline. The chosen option is `.is-on`: ink on light,
white on dark.

## Alternatives

- **The second mocked direction.** Not chosen.
- **Green only on Enhance.** Library and Settings would look like another app.
- **Green behind the iPhone's clock.** The installed app's status bar draws
  white text, which is unreadable on this green. The strip above the logo row is
  ink instead.

## Consequences

- The floating "New prompt" button moved into the bar. It had covered model
  names on Library and "Save changes" on Settings. Its blur, and the scroll
  listener that existed only to switch that blur off, are deleted.
- The bars are opaque, so nothing on a page is blurred any more. The dial's
  capsule keeps its frost, and inside the model sheet its halo.
- Mode icons carry no printed label. The chosen one is spelled out at full size;
  the others have accessible names and a `title`.
- Additions stop being highlighted when more than 85% of the result is new:
  marking every line marks nothing. The caption says so and Compare still shows
  them.
- Result text is Reddit Sans. Only Reformat, whose output can be JSON or XML,
  stays monospaced.
- Not checked on an iPhone. The dark strip, the sticky bar under Safari's
  collapsing toolbar, and the panel's look on an OLED screen are on the manual
  list in `docs/runbooks/ios-verification.md`.
