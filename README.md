# survey

A survey engine for surveys written in DataHarmonizer's **Survey** template
(a LinkML schema; see `web/templates/survey` on the `survey` branch of
[ddooley/DH_rework](https://github.com/ddooley/DH_rework)).

DataHarmonizer is where a survey or form is written and managed: sections,
elements (questions, text blocks and references), choices, help messages
and rules, each in its own tab. This engine reads the JSON file
DataHarmonizer saves, presents the survey as one stand-alone web page and
collects the answers: it shows content sections such as an introduction,
instructions and a reference list, steps through the form's parts, shows and
hides questions as rules say, gives advice and alerts, opens help documents,
keeps a status bar of outcomes, and assembles report and printable form
sections.

The engine is React. It replaces the 2018 version, which drew XML documents
with XSLT and ran its logic in hand-written JavaScript; that version is kept
in `legacy/`.

## Use

```
npm install
npm run build        # dist/index.html: one file that opens from disk, no web server
npm test             # rule engine, model and UI tests (Vitest)
npm run dev          # development server on http://localhost:8081
```

Open `dist/index.html` in a browser. It starts with the Bail Options survey
built in; **Open a survey** in the menu loads any survey JSON saved from
DataHarmonizer, and **Save answers** / **Open answers** keep a respondent's
answers in a JSON file. Nothing is stored in the browser.

## Layout

- `src/model.js` reads a DataHarmonizer Survey file into an indexed model and
  lists problems (duplicate IDs, references that do not resolve).
- `src/engine.js` is the rule engine. `evaluate()` is a pure function from
  the model and the answers to what is shown, enabled and selected;
  `messagesFor()` works out the advice, alerts and documents a change brings
  up. The rule semantics are described at the top of the file and in the
  Survey template's README.
- `src/App.jsx` is the interface: menu, sections and their parts, reference
  lists, questions as option cards or chips, follow-up questions, help icons, a messages panel, document
  dialogs, status chips, print layout.
- `src/html.jsx` renders the html fields (simple HTML) as React
  elements; only simple tags are kept, so no markup or script from the file runs.
- `surveys/bail_options.json` is the Bail Options survey in DataHarmonizer's
  format.
- `tools/xml_to_survey.py` converted it from the legacy XML, help and info
  documents and the rules coded in `legacy/index.js`. Run
  `npm run convert-legacy` to repeat that; it prints the problems it found
  in the legacy files.
