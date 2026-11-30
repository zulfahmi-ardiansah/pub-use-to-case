# Use2Case — Use Case Diagrams from XML

![Version](https://img.shields.io/badge/version-1.0.0-blue?style=flat-square) ![Language](https://img.shields.io/badge/language-JavaScript-F7DF1E?style=flat-square&logo=javascript&logoColor=black) ![Node](https://img.shields.io/badge/node-14%2B-339933?style=flat-square&logo=nodedotjs&logoColor=white)

**Use2Case turns a small XML file into a clean UML use case diagram as SVG.** You write down *what* is in the diagram: who the actors are, what the system does, and how the pieces relate. The tool works out *where* everything goes. It positions the shapes, routes lines around obstacles and places the labels, then writes a standalone SVG.

Drawing use case diagrams by hand is slow, and every model change means rearranging shapes again. Most text-to-diagram tools either need Java and Graphviz (PlantUML) or don't support use case diagrams at all (Mermaid). Use2Case removes that friction. It is **one JavaScript file with zero dependencies**, and the same file works in two places:

- **Node.js**, as a command-line tool or a `require()`-able module, for build pipelines, documentation generators and scripts.
- **The browser**, with a single `<script>` tag, for rendering diagrams live in a web page.

See [Usage](#usage) to get started, or [SCHEMA.md](SCHEMA.md) to learn the XML format.

![Online Bookstore use case diagram rendered by Use2Case](examples/bookstore.svg)

---

## Built for UML

Use2Case follows the UML 2.5 use case notation:

- **Actors:** stick figures for people, and boxes marked «actor» for external systems.
- **Use cases:** ellipses, with an optional "extension points" compartment.
- **System boundaries (subjects):** rectangles. Packages are drawn as tabbed folders.
- **Relationships:**
  - **association**: a solid line, with optional multiplicities and arrowheads;
  - **«include»** and **«extend»**: dashed arrows; each extend condition gets a note automatically;
  - **generalization**: a hollow triangle, between actors or between use cases.
- **Notes:** folded-corner boxes attached to anything.

When two systems share a use case, their boundaries **overlap** and the shared use case sits in the overlap, which is how UML draws it. When three or more systems share one, each system gets a copy marked «shared».

### What "no chaos" means

Every diagram is checked against these rules:

- No two shapes overlap.
- No line passes through a shape it doesn't connect to.
- No label sits on another label, a shape or a note.
- No use case straddles a boundary.
- Line crossings are kept to a minimum. Some graphs can't be drawn without crossings, so they are reduced rather than guaranteed to be zero.

---

## How It Works

| # | Step | What happens |
| --- | --- | --- |
| 1 | Parse | A built-in XML parser reads the file and records line numbers for error messages. |
| 2 | Validate | References, nesting and cycles are checked, and every error and warning is collected. |
| 3 | Layer | Use cases are put in columns: included, extending and child use cases go to the right of their base. |
| 4 | Place | Subjects are stacked vertically and actors are placed beside the use cases they use. Several passes reorder everything to reduce crossings. |
| 5 | Route | Lines are drawn straight where possible. Otherwise they take the shortest detour, with one or two bends through corners or gaps. |
| 6 | Label | «include», names, multiplicities and notes go to the nearest spot where they don't collide. |
| 7 | Write | A standalone SVG is produced, with accessibility titles on every element. |

---

## Requirements

### Node.js

**Node.js 14 or later** is required for the command line or `require()`. Version 24 is the one that was tested. Download it from [nodejs.org](https://nodejs.org).

### Browser

For in-page rendering, any modern browser works. Nothing else is needed: no npm packages, Java, Graphviz or network access.

---

## Installation

1. **Get the code.** Clone or download this repository. There is nothing to install; the converter is the single file [src/use2case.js](src/use2case.js).
2. **Check that it works.** From the repository root, run:
   ```bash
   npm test
   ```
   The last line should read `49 passed, 0 failed.`

> **Note:** You can copy `src/use2case.js` into any other project on its own. It doesn't depend on anything else in this repository.

### Install as a Node.js package

To use Use2Case in another Node.js project, install it as a package. That gives you `require('use2case')` in your code and a `use2case` command in your project.

The quickest way is to install it straight from the public GitHub repository. Run this inside your project:

```bash
npm install github:zulfahmi-ardiansah/pub-use-to-case
```

npm downloads the repository and installs it under the name `use2case`. Your `package.json` records it as `"use2case": "github:zulfahmi-ardiansah/pub-use-to-case"`, so teammates get it with a plain `npm install`.

| To install… | Run this |
| --- | --- |
| The latest version (`main` branch) | `npm install github:zulfahmi-ardiansah/pub-use-to-case` |
| A specific branch | `npm install github:zulfahmi-ardiansah/pub-use-to-case#main` |
| A fixed commit (best for CI) | `npm install github:zulfahmi-ardiansah/pub-use-to-case#<commit-sha>` |
| With the full git URL | `npm install git+https://github.com/zulfahmi-ardiansah/pub-use-to-case.git` |

> **Note:** npm doesn't update a GitHub install by itself. To pick up the newest commit later, run `npm install github:zulfahmi-ardiansah/pub-use-to-case` again, or `npm update use2case`.

Without internet access, or to work on Use2Case and your project side by side, use one of the offline methods instead:

| Method | Best for | Run this inside your project |
| --- | --- | --- |
| **From a local folder** | Working on Use2Case and your project side by side | `npm install /path/to/use2case` |
| **From a packed file** | Sharing a fixed version with no network access | `npm install /path/to/use2case-1.0.0.tgz` |

**To make the packed file**, run this from the Use2Case repository root:

```bash
npm pack
```

This creates `use2case-1.0.0.tgz`, a 26 kB file containing the script, README.md and SCHEMA.md. Copy it anywhere and install it from there.

**After installing**, use it like any other package:

```js
const { render } = require('use2case');
const { svg } = render(xmlText);
```

Or run the command through `npx`:

```bash
npx use2case diagram.xml -o diagram.svg
```

You can also add it to the `scripts` section of your `package.json`, for example `"diagrams": "use2case docs/usecases.xml -o docs/usecases.svg"`, and then run `npm run diagrams`.

> **Note:** With the local-folder method, npm links to the folder, so any change to Use2Case is picked up immediately. With the packed-file method, your project gets a fixed copy. To update it, install the new file.

---

## Usage

### Command line

Render the bundled example from the repository root:

```bash
node src/use2case.js examples/bookstore.xml -o bookstore.svg
```

This writes `bookstore.svg` to the current folder. Warnings are printed to the terminal, but they don't stop the render.

### Arguments

| Argument | Required | Default | Description |
| --- | --- | --- | --- |
| `<input.xml>` | yes | none | The UCX file to render. |
| `-o`, `--out <file>` | no | screen | Where to write the SVG. Without it, the SVG is printed to the terminal. |
| `--lenient` | no | off | Skip broken elements and still produce a diagram. |
| `--theme <name>` | no | `mono` | `mono` (black and white) or `blue`. |
| `-h`, `--help` | no | none | Show usage information. |

The tool exits with `0` on success, `1` on invalid XML (the reasons are printed), and `2` on wrong arguments.

### In Node.js code

```js
const { render } = require('./src/use2case.js');
const { svg, warnings } = render(xmlText, { theme: 'blue' });
```

If the XML is invalid, `render` throws an error. Its `errors` list holds every problem found. Pass `lenient: true` to get a diagram anyway.

### In a web page

```html
<script src="src/use2case.js"></script>
<script>
  document.getElementById('diagram').innerHTML = Use2Case.render(xmlText).svg;
</script>
```

### Writing your first diagram

Here is a complete diagram:

```xml
<diagram title="Library">
  <actor id="member" name="Member"/>
  <subject id="lib" name="Library System">
    <usecase id="borrow" name="Borrow Book"/>
    <usecase id="auth" name="Authenticate"/>
  </subject>
  <association from="member" to="borrow"/>
  <include from="borrow" to="auth"/>
</diagram>
```

Everything else about the format is in [SCHEMA.md](SCHEMA.md).

---

## Options Reference

| Option | Command line | In code | Default | Description |
| --- | --- | --- | --- | --- |
| Theme | `--theme` | `theme` | `mono` | Colour palette: `mono` or `blue`. |
| Lenient mode | `--lenient` | `lenient` | off | Report problems instead of stopping. |
| Debug geometry | none | `debug` | off | Also returns the layout coordinates. The tests use this. |

> **Note:** The layout itself has no settings. The only placement hint in the XML is an actor's `side` (`left` or `right`). Everything else is automatic.

---

## Output

The tool produces one standalone `.svg` file. It has no external fonts, scripts or images, so it opens in any browser and can be embedded in Markdown, HTML, Word or Confluence. It never modifies the input XML.

---

## Testing

```bash
npm test          # runs all 49 checks; rendered diagrams go to tests/out/
npm run example   # regenerates the example SVGs in examples/
```

The tests render 24 different diagrams and measure each one against the rules in [What "no chaos" means](#what-no-chaos-means). The diagrams range from a single actor to a 46-node stress test. The tests also feed in 25 broken files and check that each one produces the right error code.

---

## Using with AI Agents

The repository includes an agent skill at [.agents/skills/usecase-diagram/SKILL.md](.agents/skills/usecase-diagram/SKILL.md). It teaches an AI coding agent to:

1. turn requirements, user stories or code into a UCX file;
2. render it and fix any errors;
3. check the result.

Agents that read `.agents/skills/` load it automatically when you ask for a use case diagram in this repository. For other agents, point them to the file.

---

## Project Structure

```text
├── src/
│   └── use2case.js               the converter (parser, layout, router, SVG writer, CLI)
├── examples/
│   ├── bookstore.xml             example input using every major feature
│   ├── bookstore.svg             rendered output (mono theme)
│   └── bookstore-blue.svg        rendered output (blue theme)
├── tests/
│   └── run.js                    test runner; output goes to tests/out/
├── .agents/skills/usecase-diagram/
│   └── SKILL.md                  agent skill
├── SCHEMA.md                     how to write the XML
└── package.json                  version and npm scripts
```

---

## Limitations

- **Big diagrams get busy.** The layout stays correct, but more than about 20 use cases with many links gets crowded. Split them into one diagram per subsystem or per actor, which is also good UML practice.
- **Text width is estimated.** Node can't measure fonts, so widths are estimated for Arial and Helvetica. With a much wider font, text may fit less tightly.
- **The layout can't be adjusted by hand.** That is deliberate: the same XML always gives the same picture.

---

## Troubleshooting

### `error: E00 XML syntax error at line N`

**Cause:** The XML is malformed. Usually a tag isn't closed, or there's an unescaped `&`.

**Solution:** Fix line N. Write `&` as `&amp;` and `<` as `&lt;` inside names.

### `error: E06 ... no element with id "x"`

**Cause:** There's a typo in an id, or the element it points to was itself invalid and was skipped.

**Solution:** Fix the errors from the top down. One broken element often causes several E06 errors after it.

### `error: E14 <include> ... may not be nested`

**Cause:** A relationship was written inside an actor, subject or use case.

**Solution:** Move every relationship and note so that it sits directly inside `<diagram>`.

### `warning: W18 ... shared by 3 subjects`

**Cause:** A use case belongs to three or more systems.

**Solution:** Nothing needs fixing: the use case is drawn as a «shared» copy in each system. If you want a single shape, share it between two systems only.

### The diagram looks crowded

**Cause:** There are too many use cases or links in one diagram.

**Solution:** Split it into smaller diagrams of about 20 use cases each.
