# Folium product documents

The plan for taking Folium from the finished rebuild to a Word-class editor with Claude-powered AI.
Version 1.1, December 2026.

| Document | What it answers |
|---|---|
| [Product Requirements Document](Folium_Product_Requirements_Document.pdf) | What Folium must do to match Microsoft Word, which Word problems it fixes, who it is for, the V1 scope, AI rules, KPIs and risks |
| [Frontend Specification](Folium_Frontend_Specification.pdf) | The design system (Folium carmine and mint), components, editor and AI interactions, accessibility and responsive rules |
| [Screen Flow, Backend & Database Plan](Folium_Screen_Flow_Backend_and_Database_Plan.pdf) | Every screen with its ID (A1, E1, I2…), design order, screen maps, button connections, architecture and database changes |
| [Development Plan](Folium_Development_Plan.pdf) | Milestones M1–M11, the build steps with rules and test scenarios, timeline, risks |

## How the documents map to GitHub

- Each build step in the Development Plan (§4.1) is one issue, titled `[M1.1]` to `[M11.4]`.
- Each milestone (`M1 Design system & new shell` … `M11 Hardening & public beta`) is a GitHub
  milestone with its due date.
- Issues labelled `design` need their screen designed in Claude Design and approved before coding.
  Issues labelled `ai` use the Claude API. Screen IDs in issues refer to the Screen Flow plan §3.

## Changing the documents

The PDFs are built from the Python sources in [`source/`](source/). Edit the text there, then:

```bash
cd docs/product/source && ./build.sh
```

It needs Python 3 with Pillow, the frontend's `node_modules` (Playwright renders the PDFs) and the
Inter font. Set `CHROME_PATH` to use an installed Chrome. Add a row to the change log in `dev.py`
for every new version.
