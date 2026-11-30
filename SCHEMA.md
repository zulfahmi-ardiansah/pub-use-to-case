# How to Write a Use Case Diagram (UCX)

This guide explains the XML format that [Use2Case](README.md) reads. You don't need to know UML in depth: each part is explained in plain words, with a small example.

**The key idea:** you only say *what* is in the diagram. The tool decides where everything goes, so you never write positions or sizes.

---

## The Big Picture

A diagram file has three kinds of things:

| Thing | What it means | XML tag |
| --- | --- | --- |
| **Actor** | Someone or something *outside* the system that uses it: a customer, an admin, a payment service. | `<actor>` |
| **System** | The boundary of what you're building. It is drawn as a big rectangle. | `<subject>` |
| **Use case** | Something the system does for an actor, written as a goal: "Borrow Book", "Pay Invoice". | `<usecase>` |

Then you **connect** them with relationships: who uses what, and which use case includes or extends another.

Here is a complete, working diagram:

```xml
<diagram title="Library">
  <actor id="member" name="Member"/>

  <subject id="lib" name="Library System">
    <usecase id="borrow" name="Borrow Book"/>
    <usecase id="login" name="Log In"/>
  </subject>

  <association from="member" to="borrow"/>
  <include from="borrow" to="login"/>
</diagram>
```

Read it as: *"A Member borrows a book in the Library System, and borrowing a book always includes logging in."*

---

## Five Rules to Remember

1. **Everything goes inside `<diagram>`.** It's the outer tag, and there is only one.
2. **Every element gets an `id`.** It must be unique, must start with a letter, and must have no spaces. Examples: `member`, `borrow_book`, `pay.card`.
3. **`name` is what people see.** It can contain spaces, and long names wrap automatically.
4. **Actors stay outside the system.** Never put an `<actor>` inside a `<subject>`.
5. **Connections go at the bottom.** Write every relationship and note directly inside `<diagram>`, not inside another element.

---

## Actors

An actor is a role, not a specific person. Write "Customer", not "John".

| Attribute | Needed? | What it does |
| --- | --- | --- |
| `id` | yes | Unique name used to connect it. |
| `name` | yes | The label shown under the figure. |
| `kind` | no | `human` (the default) draws a stick figure. `system` draws a box, which suits external services such as a payment gateway. |
| `side` | no | `left` or `right`, to choose which side it stands on. If you leave it out, the tool decides. |
| `abstract` | no | `true` shows the name in *italics*, for a general role that is never used directly. |

**Example:** `<actor id="bank" name="Bank API" kind="system" side="right"/>`

**Tip:** People usually go on the left and external systems on the right. Readers expect that.

---

## Systems (Subjects)

A subject is the rectangle around the use cases, labelled with the system's name.

| Attribute | Needed? | What it does |
| --- | --- | --- |
| `id` | yes | Unique name. |
| `name` | yes | Shown in bold at the top left. |
| `stereotype` | no | A small label above the name, such as `subsystem`, which shows as «subsystem». |

You can have several subjects. They are stacked from top to bottom.

---

## Use Cases

A use case is an oval inside a system. Name it with a verb and an object: "Place Order", "Reset Password".

| Attribute | Needed? | What it does |
| --- | --- | --- |
| `id` | yes | Unique name. |
| `name` | yes | Text inside the oval. |
| `abstract` | no | `true` shows the name in *italics*. Use it for a general use case that others specialise, like "Pay" specialised into "Pay by Card". |
| `subjects` | no | Other systems that share this use case. See [Shared Use Cases](#shared-use-cases). |

A use case can also sit **outside** any system. Just put it directly inside `<diagram>`.

---

## Connecting Things

There are four kinds of connection. Picking the right one is the most important part of a use case diagram.

| Connection | Use it when… | How it looks | XML |
| --- | --- | --- | --- |
| **Association** | An actor takes part in a use case. | Solid line | `<association from="actor" to="usecase"/>` |
| **Include** | A use case *always* uses another one, such as "Checkout" always including "Log In". | Dashed arrow labelled «include», pointing to the included one | `<include from="checkout" to="login"/>` |
| **Extend** | A use case *sometimes* adds to another, such as "Apply Coupon" optionally extending "Checkout". | Dashed arrow labelled «extend», pointing to the base one | `<extend from="coupon" to="checkout"/>` |
| **Generalization** | One thing is a special kind of another, such as "VIP" being a kind of "Customer". | Solid line with a hollow triangle at the general one | `<generalization child="vip" parent="customer"/>` |

### Getting the direction right

This is the most common mistake:

- **Include:** `from` is the main use case, and `to` is the part it always includes.
- **Extend:** `from` is the optional add-on, and `to` is the main use case it adds to. This is the reverse of include.
- **Generalization:** `child` is the specific one, and `parent` is the general one.

### Extra options for associations

| Attribute | What it does |
| --- | --- |
| `fromMult`, `toMult` | Small numbers at each end showing how many take part: `1`, `0..1`, `1..*` or `*`. |
| `navigable` | Adds arrowheads: `to`, `from` or `both`. Leave it out for a plain line. |
| `name` | A label in the middle of the line. |
| `id` | Needed only if you want to attach a note to this line. |

### Extra options for extend

| Attribute | What it does |
| --- | --- |
| `condition` | When the extension happens, for example `condition="customer has a coupon"`. It is shown in a note on the arrow. |
| `points` | Where in the main use case the extension happens. See [Extension Points](#extension-points). |

---

## Extension Points

An extension point names a spot in a use case where optional behaviour can be added. Extension points are listed inside the oval, under the name.

To use one, put `<extensionPoint id="..." name="..."/>` *inside* the main use case. Then refer to its id from the extend with `points="..."`.

```xml
<usecase id="checkout" name="Checkout">
  <extensionPoint id="atPayment" name="payment"/>
</usecase>
...
<extend from="coupon" to="checkout" points="atPayment" condition="has coupon"/>
```

---

## Packages

A package groups related use cases inside a system. It is drawn as a folder with a tab. Packages can be nested inside each other.

**Example:** inside a subject, `<package id="billing" name="Billing">` … `</package>` wraps the billing use cases.

Empty packages are not drawn.

---

## Notes

A note is a comment box connected to something with a dotted line. The text goes between the tags.

| Attribute | Needed? | What it does |
| --- | --- | --- |
| `id` | yes | Unique name. |
| `for` | no | The ids it points to, separated by spaces. A note can point to actors, use cases, systems, packages, other notes, or any connection that has an `id`. If you leave `for` out, the note floats on its own. |

**Example:** `<note id="n1" for="checkout login">Both steps need HTTPS.</note>`

Notes are plain text: tags inside them are shown as written. Line breaks are kept.

---

## Shared Use Cases

Sometimes one use case belongs to two systems, such as "Track Order" being part of both the Web Shop and the Back Office.

Declare it once, in one system, and list the other system in `subjects`:

```xml
<subject id="shop" name="Web Shop">
  <usecase id="track" name="Track Order" subjects="backoffice"/>
</subject>
<subject id="backoffice" name="Back Office"/>
```

| Shared by | What you get |
| --- | --- |
| 2 systems | The two rectangles overlap, and the use case sits once in the overlap. |
| 3 or more systems | Each system gets its own copy, marked «shared». |

---

## Optional Extras

These work on most elements and are never required:

| Attribute | What it does |
| --- | --- |
| `stereotype` | Adds a «label» above the name. Separate several with commas. |
| `desc` | A description that isn't drawn but is read aloud by screen readers. |
| `title` (on `<diagram>`) | Draws a frame around the whole diagram, labelled "uc *Title*". |

To show special characters in names, write `&amp;` for **&**, `&lt;` for **<**, and `&quot;` for **"**.

---

## When Something Is Wrong

The tool checks the file before drawing. **Errors** (codes starting with E) stop the drawing. **Warnings** (codes starting with W) don't. Every message includes the line number.

| Code | What it means | How to fix it |
| --- | --- | --- |
| E00 | The XML itself is broken: an unclosed tag, a typo, or `&` not escaped. | Look at the line number given. |
| E01 | The outer tag isn't `<diagram>`. | Rename it to `<diagram>`. |
| E02 | Unknown tag. | Check the spelling. Tags are case-sensitive. |
| E03 | A required `id` or `name` is missing, or the id has spaces or starts with a digit. | Add it, or rename the id. |
| E05 | Two elements share the same id. | Make the ids unique. |
| E06 | A connection points to an id that doesn't exist. | Fix the typo. Also fix earlier errors first, because one broken element can cause several E06 errors. |
| E07 | An association isn't between one actor and one use case. | Use generalization, include or extend instead. |
| E08 | An include or extend doesn't connect two different use cases. | Check both ids. |
| E09 | An extend uses an extension point the main use case doesn't have. | Add the `<extensionPoint>` to the main use case. |
| E10 | A generalization mixes an actor and a use case. | Connect like with like. |
| E11 | A loop: A includes B and B includes A, or A is a kind of B and B is a kind of A. | Remove one side of the loop. |
| E12 | A wrong value, such as `side="top"`. | Use one of the allowed values. |
| E13 | A wrong multiplicity, such as `1-*`. | Use `1`, `0..1`, `1..*` or `*`. |
| E14 | A tag is in a place it isn't allowed, such as an actor inside a system. | Move it. See [Five Rules to Remember](#five-rules-to-remember). |
| E15 | `side` is used on something other than an actor. | Remove it. |
| W04 | Unknown attribute; it is ignored. | Check the spelling. |
| W16 | A use case isn't connected to anything. | Connect it, or remove it. |
| W17 | An extension point is never used. | Use it in an extend, or remove it. |
| W18 | A use case is shared by 3 or more systems. | Nothing: it's drawn as «shared» copies. |
| W19 | A line couldn't avoid every shape. | The diagram is too crowded. Split it. |
| W20 | A note couldn't find free space. | Shorten it, or split the diagram. |

---

## Tips for Good Diagrams

- **Keep it small.** About 20 use cases or fewer per diagram. For a big system, make one diagram per subsystem or per main actor.
- **Name goals, not screens.** Write "Place Order", not "Order Page" or "Click Submit".
- **Don't show order of steps.** Use case diagrams show *what*, not *in which order*. Use an activity or sequence diagram for flow.
- **Include for "always", extend for "sometimes".** If you're unsure, include is usually the safer choice.
- **Fix the warnings too.** They usually mean something was forgotten.

A full example that uses every feature is in [examples/bookstore.xml](examples/bookstore.xml). The rendered result is [examples/bookstore.svg](examples/bookstore.svg).
