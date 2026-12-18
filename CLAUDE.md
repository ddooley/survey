# CLAUDE.md

Notes for Claude Code working in this repository.

## What this is

A React survey engine. Surveys are written in DataHarmonizer's Survey
template (LinkML, 1-many tabs: Survey, Section, Question, Choice, Message,
Rule, RuleCondition, RuleAction; see `web/templates/survey/README.md` on the
`survey` branch of ddooley/DH_rework). This engine reads the JSON that
DataHarmonizer saves (`{schema, version, in_language, container: {Surveys:
[...], Sections: [...], ...}}`) and presents the survey.

`legacy/` holds the 2018 XML/XSLT version (Bail Options in British Columbia)
for reference. Don't develop it further.

## Commands

npm is the package manager.

- `npm test` runs Vitest (`tests/`).
- `npm run build` builds `dist/index.html`, one self-contained file
  (`scripts/inline.mjs` folds the script and CSS in). It must open from disk
  with no web server, so don't add anything that fetches files at run time.
- `npm run dev` serves on port 8081.
- `npm run convert-legacy` regenerates `surveys/bail_options.json` from
  `legacy/` with `tools/xml_to_survey.py`.

## Rules to keep

- `src/engine.js` stays pure: `evaluate(model, responses, pressed)` returns
  the state; React calls it on every change. Keep rule semantics in step with
  the Survey template README in DH_rework.
- Menu values may arrive as titles from DataHarmonizer; `model.js` normalizes
  them with `code()`. Multivalued fields may be JSON arrays or `|`/`;` text.
- Survey text is Markdown rendered by `src/markdown.jsx` into React
  elements. Never insert survey text as HTML.
- IDs of sections, questions, choices, messages and rules share one
  namespace within a survey.
