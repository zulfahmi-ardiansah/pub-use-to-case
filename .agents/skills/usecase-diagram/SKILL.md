---
name: usecase-diagram
description: Create UML use case diagrams as SVG with this repository's Use2Case tool. Use when the user asks to draw, generate, update or fix a use case diagram, to model actors and use cases from requirements, user stories, specs or code, or to write or validate a UCX (Use Case XML) file.
---

# Use Case Diagram (Use2Case)

Turn a description of a system into a UCX v1 XML file, render it with `src/use2case.js`, and deliver both the XML and the SVG. The XML is the source of truth; the SVG is always regenerated from it, never edited by hand.

The authoritative format reference is [SCHEMA.md](../../../SCHEMA.md). Read it before writing a non-trivial diagram, or when an error code is unfamiliar.

## Workflow

1. **Extract the model** from the user's material (requirements, stories, code, a conversation):
   - **Actors** are roles outside the system. A human role is `kind="human"`; an external system or service is `kind="system" side="right"`.
   - **Subjects** are the system boundaries. Use one per system or subsystem.
   - **Use cases** are user goals, written as verb + object ("Place Order"). They are not UI screens, functions or steps.
   - **Relationships:**
     - `association` connects an actor to a use case it takes part in;
     - `include` is a mandatory shared sub-behaviour;
     - `extend` is optional or conditional behaviour, written with `condition` and, if the base declares them, `points`;
     - `generalization` is specialisation between actors or between use cases.

   If the actors or the system boundary are genuinely ambiguous, ask the user once. Otherwise make a reasonable model and state your assumptions.
2. **Write the XML** to a `.xml` file, either where the user asks or next to their docs. Follow the [rules](#authoring-rules) below.
3. **Render** from the repository root:
   ```bash
   node src/use2case.js path/to/diagram.xml -o path/to/diagram.svg
   ```
   If the tool lives elsewhere, call it by its path. The script has no dependencies.
4. **Fix every error.** The exit code is `1` on any error, and stderr lists every problem with its line number. Fix the cause in the XML; don't fall back to `--lenient` to get output. Fix the earliest errors first: a skipped invalid element causes follow-up `E06` errors for everything that references it.
5. **Review the warnings:**
   - **W16** (unconnected use case) and **W17** (unused extension point) usually mean the model is incomplete. Connect or remove the element.
   - **W18** («shared» copies) is acceptable when it is intended.
   - **W19** and **W20** (routing or note placement gave up) mean the diagram is too dense. Split it.
6. **Check the picture** when you have a way to view images. One way is to screenshot the SVG with a headless browser and read the PNG. Check that the names are readable, the arrows point the right way, and the density is reasonable.
7. **Deliver** links to the XML and the SVG, a one-line summary of the model (how many actors and use cases), any assumptions you made, and any warnings you deliberately left in place.

## Authoring rules

- The root is `<diagram title="...">`. Declare actors, then subjects with their use cases, then **every relationship and note as a direct child of `<diagram>`**. Nesting a relationship inside another element is error E14.
- Every `id` must be unique across the file and match `[A-Za-z_][\w.-]*`. Use short, meaningful ids (`checkout`, `payGw`), because the error messages show them.
- An actor can never be inside a `<subject>`.
- An association must connect exactly one actor and one use case. Actor-to-actor and use-case-to-use-case links are `generalization`, `include` or `extend`.
- Direction matters:
  - `include from=` the **base** use case `to=` the **included** one;
  - `extend from=` the **extension** use case `to=` the **base** one;
  - `generalization child=` the specific element `parent=` the general one.
- Extension points: declare `<extensionPoint id name/>` inside the base use case, then reference them with `extend points="id1 id2"`.
- A use case shared by two subjects: declare it in one subject and add `subjects="otherSubjectId"`.
- Escape `&` as `&amp;` and `<` as `&lt;` in names. Use CDATA for note text that contains markup characters.
- Aim for about **20 use cases or fewer per diagram**. For a larger system, make one diagram per subsystem or per primary actor, and say that you split it.

## Template

```xml
<diagram title="System Name" desc="One sentence describing the scope.">
  <actor id="user" name="Customer"/>
  <actor id="ext" name="Payment Service" kind="system" side="right"/>

  <subject id="sys" name="System Name">
    <usecase id="main" name="Place Order">
      <extensionPoint id="epPay" name="payment"/>
    </usecase>
    <usecase id="auth" name="Authenticate"/>
    <usecase id="coupon" name="Apply Coupon"/>
  </subject>

  <association from="user" to="main"/>
  <association from="ext" to="main"/>
  <include from="main" to="auth"/>
  <extend from="coupon" to="main" points="epPay" condition="promo code entered"/>
  <note id="n1" for="ext">Called synchronously during checkout.</note>
</diagram>
```

## Updating an existing diagram

Edit the `.xml` file and re-render it to the same `.svg` path. Keep existing ids stable, because notes and other diagrams may reference them. If only an SVG exists and there's no XML, say so and rebuild the XML from what the SVG shows.

## Useful options

| Need | Use |
| --- | --- |
| Colour output | `--theme blue` |
| Output on stdout | Omit `-o`. |
| Preview a partly broken model while you discuss it with the user | `--lenient` (say that elements were skipped) |
| Programmatic use | `require('<repo>/src/use2case.js').render(xml, { theme, lenient })` returns `{ svg, warnings, errors }` |
