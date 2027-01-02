# 24. Auto is a switch the thumb drops into, and menus wear brand colours

Date: 2027-01-02
Status: accepted (amends [0022](./0022-slider-in-place.md); the slider still is the
line on the page, with one ink and a cost line under it)

## Context

The owner recorded another app's thinking slider on their iPhone and asked for
its mechanism here, and for its coloured developer icons in place of our plain
ones "for the menus".

In the recording the line is a thick filled pill with the thumb as a dot inside
its leading end. Auto is not on it. Auto is a switch to the right, and there is
one thumb for both: dragged off the end, it crosses the gap into the switch, the
line draining as the switch fills.

## Decision

**Auto leaves the ladder.** The stops are Low · Medium · High · Max, and Auto is a
switch past Max. That is also what it means: Auto sends no level, so it was never
a depth below Low. Nothing stored or sent changes.

**One thumb.** It can be dragged from either control into the other. Let go past
half way and it goes on; before that it goes back. An end that is pulled past
gives up to 6px.

**Leaving Auto goes back to the last level chosen**, or to Medium.

**Two controls to assistive tech**, a `slider` and a `switch`. The arrow keys never
enter Auto; the switch has its own tab stop. A tap on it toggles, so nothing needs
a drag (WCAG 2.5.7).

**The level's word has a gauge**, whose needle follows the finger between stops.
Under Auto both fold away, because the switch already says "Auto".

**Every slider looks like this one.** The routing slider is the same component. The
avatar zoom and the owner's accent strength have no named stops and stay native
ranges, drawn the same way (`.range-pill`).

**Developer marks in menus wear their brand's colours** (`DeveloperIcon brand`): the
model sheet, the model button in Settings, and the Library's filter chips. The
colours come from thesvg.org. OpenAI, xAI and Z.ai publish none, so they take the
text colour, and so does Kimi's K beside its blue dot. A chosen filter chip keeps its
ink, because nothing coloured goes on Laser.

**Anthropic's mark is the Claude burst**, everywhere. Its corporate A is black and
white. Kimi and Gemini already had their product's mark for the same reason.

## Alternatives

- **Keep Auto as the first stop and only restyle.** The drag between the two
  controls is the mechanism that was asked for.
- **Colour the marks with the `--dev-*` accents.** Those are tuned for the Library
  cards' tint, are fainter than the brands' own, and some differ in hue.
- **Colour the result chips and Library cards too.** They are not menus. The
  cards have a colour system of their own ([0003](./0003-developer-accents.md)).

## Consequences

- Auto moved from the left end to the right. Anyone used to dragging left for it
  lands on Low.
- On the keyboard, Home goes to Low. It used to go to Auto.
- Some brand colours are below 3:1 on one of the two themes. The model's name is
  beside every mark, so none carries meaning alone.
- Not checked on an iPhone. See `docs/runbooks/ios-verification.md`.
