"""Shared styling and helpers for the Folium product documents (docs/product)."""
import base64 as _b64
import html as _h
import io as _io
import os as _os

HERE = _os.path.dirname(_os.path.abspath(__file__))
REPO = _os.path.abspath(_os.path.join(HERE, "..", "..", ".."))
BUILD = _os.path.join(HERE, "build")
_os.makedirs(BUILD, exist_ok=True)


def _logo_b64():
    """The real Folium logo, scaled down so it adds little to each page."""
    from PIL import Image
    im = Image.open(_os.path.join(REPO, "frontend", "public", "images", "websitelogo.png"))
    im = im.resize((round(im.width * 140 / im.height), 140), Image.LANCZOS)
    buf = _io.BytesIO(); im.save(buf, "PNG", optimize=True)
    data = _b64.b64encode(buf.getvalue()).decode()
    with open(_os.path.join(BUILD, "logo.b64"), "w") as f:
        f.write(data)
    return data


LOGO_B64 = _logo_b64()

# Folium palette (also documented in the Frontend Specification)
C = {
    "ink": "#1F1A1A", "ink2": "#555050", "ink3": "#858080",
    "line": "#E6E1E1", "paper": "#FFFFFF", "canvas": "#F7F6F5",
    "leaf": "#D41F26", "leaf600": "#8C1419", "leaf100": "#FBE1E2", "leaf50": "#FDF2F2",
    "ai": "#1F7A6C", "ai100": "#E3F5F1", "mint": "#95D9CD",
    "amber": "#B86E12", "amber100": "#FBEFD9",
    "red": "#8C1419", "red100": "#F6DADB", "green": "#1F7A4D",
    "blue": "#2563A8", "blue100": "#E2ECF7",
}

CSS = f"""
@page {{ size: A4; margin: 18mm 16mm 20mm 16mm; }}
* {{ box-sizing: border-box; }}
html {{ -webkit-print-color-adjust: exact; print-color-adjust: exact; }}
body {{ font-family: 'Inter', sans-serif; font-size: 10pt; line-height: 1.5; color: {C['ink']}; margin: 0; }}
h1 {{ font-family: 'Inter Display','Inter',sans-serif; font-size: 19pt; font-weight: 700; color: {C['leaf600']};
     margin: 0 0 8pt; padding-bottom: 5pt; border-bottom: 2px solid {C['leaf']}; break-after: avoid; }}
h1.newpage {{ break-before: page; }}
h2 {{ font-size: 13pt; font-weight: 650; margin: 16pt 0 5pt; color: {C['ink']}; break-after: avoid; }}
h3 {{ font-size: 10.5pt; font-weight: 650; margin: 11pt 0 3pt; color: {C['leaf600']}; break-after: avoid; }}
p {{ margin: 0 0 6pt; }}
ul, ol {{ margin: 0 0 7pt; padding-left: 16pt; }}
li {{ margin: 0 0 2pt; }}
code {{ font-family: 'DejaVu Sans Mono', monospace; font-size: 8.4pt; background: {C['canvas']}; padding: 0 3px; border-radius: 3px; }}
pre {{ font-family: 'DejaVu Sans Mono', monospace; font-size: 8pt; background: {C['ink']}; color: #E9EFEC;
      padding: 8pt 10pt; border-radius: 6px; white-space: pre-wrap; break-inside: avoid; line-height: 1.45; }}
table {{ width: 100%; border-collapse: collapse; margin: 4pt 0 10pt; font-size: 8.8pt; break-inside: auto; }}
thead {{ display: table-header-group; }}
tr {{ break-inside: avoid; }}
th {{ background: {C['leaf']}; color: #fff; text-align: left; font-weight: 600; padding: 5pt 6pt; vertical-align: bottom; }}
td {{ padding: 4.5pt 6pt; border-bottom: 1px solid {C['line']}; vertical-align: top; }}
tr:nth-child(even) td {{ background: {C['leaf50']}; }}
td.k {{ font-weight: 600; white-space: nowrap; }}
.small {{ font-size: 8.4pt; color: {C['ink2']}; }}
.muted {{ color: {C['ink3']}; }}
.callout {{ border-left: 4px solid {C['leaf']}; background: {C['leaf50']}; padding: 7pt 10pt; margin: 6pt 0 10pt;
           border-radius: 0 6px 6px 0; break-inside: avoid; }}
.callout .t {{ font-weight: 700; color: {C['leaf600']}; margin-bottom: 2pt; }}
.callout.ai {{ border-color: {C['ai']}; background: {C['ai100']}; }} .callout.ai .t {{ color: {C['ai']}; }}
.callout.warn {{ border-color: {C['amber']}; background: {C['amber100']}; }} .callout.warn .t {{ color: {C['amber']}; }}
.callout.risk {{ border-color: {C['red']}; background: {C['red100']}; }} .callout.risk .t {{ color: {C['red']}; }}
.callout p:last-child, .callout ul:last-child {{ margin-bottom: 0; }}
.tag {{ display: inline-block; font-size: 7.4pt; font-weight: 700; padding: 0 5px; border-radius: 9px; line-height: 1.55;
       letter-spacing: .02em; white-space: nowrap; }}
.v1 {{ background: {C['leaf100']}; color: {C['leaf600']}; }}
.v2 {{ background: {C['blue100']}; color: {C['blue']}; }}
.v3 {{ background: {C['amber100']}; color: {C['amber']}; }}
.aitag {{ background: {C['ai100']}; color: {C['ai']}; }}
.done {{ background: #E6E9E7; color: {C['ink2']}; }}
.hi {{ background: {C['red100']}; color: {C['red']}; }} .med {{ background: {C['amber100']}; color: {C['amber']}; }} .lo {{ background: {C['leaf100']}; color: {C['leaf600']}; }}
.grid2 {{ display: grid; grid-template-columns: 1fr 1fr; gap: 8pt 12pt; }}
.grid3 {{ display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 8pt; }}
.card {{ border: 1px solid {C['line']}; border-radius: 8px; padding: 8pt 10pt; break-inside: avoid; background: #fff; }}
.card h3 {{ margin-top: 0; }}
.figure {{ break-inside: avoid; margin: 6pt 0 10pt; text-align: center; }}
.figure svg {{ max-width: 100%; height: auto; }}
.caption {{ font-size: 8pt; color: {C['ink3']}; margin-top: 3pt; text-align: center; }}
.avoid {{ break-inside: avoid; }}
.pb {{ break-before: page; }}
/* cover */
.cover {{ height: 255mm; display: flex; flex-direction: column; break-after: page; }}
.cover .brand {{ display: flex; align-items: center; gap: 8pt; font-weight: 700; font-size: 15pt; color: {C['ink']}; }}
.cover .band {{ margin-top: 48mm; }}
.cover .kicker {{ font-size: 9.5pt; font-weight: 700; letter-spacing: .14em; text-transform: uppercase; color: {C['leaf']}; }}
.cover .title {{ font-family: 'Inter Display','Inter'; font-size: 34pt; font-weight: 750; line-height: 1.08; margin: 6pt 0 10pt; color: {C['ink']}; }}
.cover .sub {{ font-size: 12.5pt; color: {C['ink2']}; max-width: 135mm; }}
.cover .meta {{ margin-top: auto; }}
.cover .meta table td {{ background: transparent !important; }}
.leafbar {{ height: 6px; width: 70mm; background: linear-gradient(90deg,{C['leaf']},{C['mint']}); border-radius: 3px; margin: 14pt 0; }}
.toc {{ columns: 2; column-gap: 14pt; font-size: 9pt; }}
.toc div {{ break-inside: avoid; padding: 1.5pt 0; border-bottom: 1px dotted {C['line']}; }}
.swatch {{ display: inline-block; width: 12px; height: 12px; border-radius: 3px; vertical-align: -2px; border: 1px solid rgba(0,0,0,.12); margin-right: 4px; }}
"""

LOGO = '<img src="data:image/png;base64,' + LOGO_B64 + '" style="height:34px;width:auto" alt="Folium logo">'


def esc(s):
    return _h.escape(str(s))


def table(headers, rows, widths=None, cls=""):
    """rows: list of lists; cells are raw HTML strings."""
    cols = ""
    if widths:
        cols = "<colgroup>" + "".join(f'<col style="width:{w}">' for w in widths) + "</colgroup>"
    th = "".join(f"<th>{h}</th>" for h in headers)
    trs = "".join("<tr>" + "".join(f"<td>{c}</td>" for c in r) + "</tr>" for r in rows)
    return f'<table class="{cls}">{cols}<thead><tr>{th}</tr></thead><tbody>{trs}</tbody></table>'


def kv(rows):
    return table(["Field", "Value"], [[f"<b>{k}</b>", v] for k, v in rows], ["28%", "72%"])


def callout(title, body, kind=""):
    return f'<div class="callout {kind}"><div class="t">{title}</div>{body}</div>'


def tag(text, cls="v1"):
    return f'<span class="tag {cls}">{text}</span>'


def ul(items):
    return "<ul>" + "".join(f"<li>{i}</li>" for i in items) + "</ul>"


def ol(items):
    return "<ol>" + "".join(f"<li>{i}</li>" for i in items) + "</ol>"


def figure(svg, caption):
    return f'<div class="figure">{svg}<div class="caption">{caption}</div></div>'


def cover(kicker, title, sub, meta_rows):
    meta = kv(meta_rows)
    return f"""<section class="cover">
<div class="brand">{LOGO}<span>Folium</span></div>
<div class="band"><div class="kicker">{kicker}</div><div class="title">{title}</div>
<div class="leafbar"></div><div class="sub">{sub}</div></div>
<div class="meta">{meta}</div></section>"""


def page(title, body):
    return f"""<!DOCTYPE html><html><head><meta charset="utf-8"><title>{esc(title)}</title>
<style>{CSS}</style></head><body>{body}</body></html>"""


# ---------------------------------------------------------------- diagrams
FILL = {
    "leaf": (C["leaf100"], C["leaf"]), "ai": (C["ai100"], C["ai"]), "amber": (C["amber100"], C["amber"]),
    "blue": (C["blue100"], C["blue"]), "grey": ("#F1EFEF", "#8F8A8A"), "red": (C["red100"], C["red"]),
    "white": ("#FFFFFF", "#9AA5A0"), "dark": (C["ink"], C["ink"]),
}


def _lines(text):
    return str(text).split("\n")


def diagram(w, h, nodes, edges=(), lanes=(), notes=()):
    """nodes: dict id -> (x, y, w, h, label, kind[, sublabel]); edges: (a, b, label, opts)
    opts: 'a'/'b' sides ('t','b','l','r'), 'dash', 'color', 'via' list of points."""
    out = [f'<svg viewBox="0 0 {w} {h}" width="{w}" xmlns="http://www.w3.org/2000/svg" font-family="Inter, sans-serif">',
           '<defs>']
    for name, col in [("g", C["ink2"]), ("ai", C["ai"]), ("leaf", C["leaf"]), ("amber", C["amber"])]:
        out.append(f'<marker id="ar{name}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">'
                   f'<path d="M0,0 L10,5 L0,10 z" fill="{col}"/></marker>')
    out.append('</defs>')
    for (x, y, lw, lh, label, kind) in lanes:
        bg, st = FILL[kind]
        out.append(f'<rect x="{x}" y="{y}" width="{lw}" height="{lh}" rx="8" fill="{bg}" fill-opacity=".45" stroke="{st}" stroke-opacity=".35" stroke-dasharray="4 3"/>')
        out.append(f'<text x="{x+8}" y="{y+14}" font-size="9.5" font-weight="700" fill="{st}">{esc(label)}</text>')

    def anchor(n, side):
        x, y, nw, nh = nodes[n][:4]
        return {"t": (x + nw / 2, y), "b": (x + nw / 2, y + nh), "l": (x, y + nh / 2), "r": (x + nw, y + nh / 2)}[side]

    for e in edges:
        a, b, label = e[0], e[1], e[2] if len(e) > 2 else ""
        o = e[3] if len(e) > 3 else {}
        ax, ay, aw, ah = nodes[a][:4]
        bx, by, bw, bh = nodes[b][:4]
        if "a" in o:
            sa = o["a"]
        else:
            dx = (bx + bw / 2) - (ax + aw / 2); dy = (by + bh / 2) - (ay + ah / 2)
            sa = ("r" if dx > 0 else "l") if abs(dx) * 0.6 > abs(dy) else ("b" if dy > 0 else "t")
        sb = o.get("b", {"r": "l", "l": "r", "t": "b", "b": "t"}[sa])
        p1 = anchor(a, sa); p2 = anchor(b, sb)
        pts = [p1] + o.get("via", []) + [p2]
        if not o.get("via") and p1[0] != p2[0] and p1[1] != p2[1] and not o.get("straight"):
            if sa in "lr":
                mx = (p1[0] + p2[0]) / 2
                pts = [p1, (mx, p1[1]), (mx, p2[1]), p2] if sb in "lr" else [p1, (p2[0], p1[1]), p2]
            else:
                my = (p1[1] + p2[1]) / 2
                pts = [p1, (p1[0], my), (p2[0], my), p2] if sb in "tb" else [p1, (p1[0], p2[1]), p2]
        col = o.get("color", "g")
        stroke = {"g": C["ink2"], "ai": C["ai"], "leaf": C["leaf"], "amber": C["amber"]}[col]
        d = " ".join(f"{'M' if i == 0 else 'L'}{px:.1f},{py:.1f}" for i, (px, py) in enumerate(pts))
        dash = ' stroke-dasharray="4 3"' if o.get("dash") else ""
        out.append(f'<path d="{d}" fill="none" stroke="{stroke}" stroke-width="1.3"{dash} marker-end="url(#ar{col})"/>')
        if label:
            i = (len(pts) - 1) // 2
            lx = (pts[i][0] + pts[i + 1][0]) / 2 + o.get("lx", 0)
            ly = (pts[i][1] + pts[i + 1][1]) / 2 + o.get("ly", -4)
            lines = _lines(label)
            tw = max(len(s) for s in lines) * 4.7 + 8
            out.append(f'<rect x="{lx - tw/2:.1f}" y="{ly - 9:.1f}" width="{tw:.1f}" height="{11*len(lines)+2}" rx="3" fill="#fff" fill-opacity=".92"/>')
            for k, s in enumerate(lines):
                out.append(f'<text x="{lx:.1f}" y="{ly + k*11:.1f}" font-size="8" text-anchor="middle" fill="{stroke}">{esc(s)}</text>')
    for nid, n in nodes.items():
        x, y, nw, nh, label, kind = n[:6]
        sub = n[6] if len(n) > 6 else ""
        bg, st = FILL[kind]
        txt = "#fff" if kind == "dark" else C["ink"]
        out.append(f'<rect x="{x}" y="{y}" width="{nw}" height="{nh}" rx="6" fill="{bg}" stroke="{st}" stroke-width="1.2"/>')
        lines = _lines(label); subs = _lines(sub) if sub else []
        total = len(lines) * 11 + len(subs) * 9.5
        cy = y + nh / 2 - total / 2 + 8.5
        for k, s in enumerate(lines):
            out.append(f'<text x="{x + nw/2}" y="{cy + k*11:.1f}" font-size="9.2" font-weight="650" text-anchor="middle" fill="{txt}">{esc(s)}</text>')
        for k, s in enumerate(subs):
            out.append(f'<text x="{x + nw/2}" y="{cy + len(lines)*11 + k*9.5:.1f}" font-size="7.6" text-anchor="middle" fill="{C["ink2"] if kind != "dark" else "#cfd8d3"}">{esc(s)}</text>')
    for (x, y, text, size, col) in notes:
        out.append(f'<text x="{x}" y="{y}" font-size="{size}" fill="{col}">{esc(text)}</text>')
    out.append("</svg>")
    return "".join(out)


def write(name, title, body):
    with open(_os.path.join(BUILD, f"{name}.html"), "w") as f:
        f.write(page(title, body))
