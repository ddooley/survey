# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

A legacy client-side web application (circa 2018) that guides bail lawyers through judicial interim release (JIR) processes in British Columbia. It generates two outputs: a Submissions document for court hearings and a JIR Form for the Justice Centre.

**No build system, package manager, linting, or test framework exists.** Files are served directly by IIS with an ASP.NET backend.

## Architecture

The application uses a multi-frame layout (`index2.html`) with four iframes:
- `bail_frame` — the interactive form (XML → XSLT → XHTML)
- `info_frame` — background legal information
- `help_frame` — context-sensitive help
- `status_frame` — outcomes and submission summary

Frame coordination happens via `top.window` global state; parent window (`index2.html`) orchestrates all iframe children.

### Data Model: XML + XSLT

All form content lives in three large XML documents:
- `bail_document.xml` — the main bail form (four sections: Preliminary, Primary Ground, Secondary/Tertiary Grounds, Nature of Offence, plus Submissions and JIR sections)
- `info_document.xml` — reference information
- `help_document.xml` — contextual help content

Each XML file has a corresponding XSL stylesheet (`bail_stylesheet.xsl`, etc.) that transforms it into interactive XHTML at runtime in the browser. XSD schemas define the valid structure.

### Declarative Help/Conditional Logic

Interactivity is driven by `<help>` elements inside the XML:
```xml
<answer id="IDAGKICF">
  <help type="show"><id>JIR_publicationban</id></help>
  <help type="document"><id>info_13</id></help>
  <paragraph>Yes</paragraph>
</answer>
```

Help types: `show`, `hide`, `set`, `advice`, `alert`, `document`. When a user selects an answer, the JavaScript reads the help declarations and acts accordingly — no imperative form logic is embedded in JS.

### JavaScript

- `page.js` — navigation menu hierarchy, section visibility, main `doInput()` dispatcher
- `page_bail.js` — bail form specifics: input tracking, conditional help triggers, ID lookup tables, auto-scroll
- `page_info.js` / `page_help.js` — info/help section handlers

All JS is ES5. The main entry point for any form interaction is `doInput(anInput, autoScroll)` in `page.js`.

## Backend (ASP.NET)

Three ASPX endpoints in `/admin/` handle server-side persistence:
- `bail_save.aspx` — saves bail form data
- `help_save.aspx` — saves help content edits
- `info_save.aspx` — saves info document edits

Credentials and save paths are in `admin/web.config`. The admin section uses the Xopus XML editor (configured in `admin/config.xml`).

## Development Notes

- The login page (`index.html`) is a simple HTML form; `index2.html` is the full application shell.
- `programmer_notes.html` contains developer notes on deprecated UI patterns.
- `instructions.html` explains the user-facing workflow.
- The `/reference/` folder contains legal precedent documents (Word format).
- Changes to form logic require editing XML (`bail_document.xml`) and potentially the XSLT stylesheet — not JavaScript.
- Shared global state between frames uses `top.window` properties; be careful about naming collisions.
