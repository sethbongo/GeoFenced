"""Build the ITSD 85 documentation PDFs (D1 System Documentation, D2 User Manual).

Reads the Markdown sources in docs/, writes formatted .docx files (A4, Times New Roman 12 pt,
1.5 line spacing, 1.5 in binding margin, chapter-numbered figures and tables, roman front-matter
page numbers) and converts them to PDF with Microsoft Word (fields, TOC, list of figures/tables
and PDF bookmarks are produced by Word).

Usage (from the repository root, Windows with Word installed):
    python scripts/docs/build_docs.py            # build D1 and D2 (.docx + .pdf)
    python scripts/docs/build_docs.py --no-pdf   # .docx only
"""
from __future__ import annotations

import os
import re
import subprocess
import sys
import tempfile

import yaml
from docx import Document
from docx.enum.section import WD_ORIENT, WD_SECTION
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_BREAK, WD_LINE_SPACING
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Inches, Pt, RGBColor
from PIL import Image

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
DOCS = os.path.join(ROOT, "docs")
TMP = tempfile.mkdtemp(prefix="geoattend-docs-")

# ---------------------------------------------------------------- project facts
SYSTEM = "GeoAttend"
TITLE = "GeoAttend: Geofenced Event Attendance with QR Codes"
SECTION = "BSIT4C"
TEAM = "KerwinNoja"
MEMBERS = [
    ("Seth Laurence B. Bongo", "s.bongo.sethlaurence@cmu.edu.ph"),
    ("Rod Andro C. Cutillar", "s.cutillar.rodandro@cmu.edu.ph"),
    ("Jummel Renz Gulmatico", "s.gulmatico.jummelrenz@cmu.edu.ph"),
]
INSTRUCTOR = "RINANTE M. BUNTOD"
UNIVERSITY = "CENTRAL MINDANAO UNIVERSITY"
COLLEGE = "College of Information Sciences and Computing"
PROGRAM = "Bachelor of Science in Information Technology"
COURSE = "ITSD 85 – Special Topics in Software Development"
TERM = "AY 2026–2027, First Semester"
DATE = "December 2026"
REPO_URL = "https://github.com/sethbongo/GeoFenced"
PREFIX = f"ITSD85_Final_{SECTION}_{TEAM}"

# ---------------------------------------------------------------- page geometry
A4_W, A4_H = Inches(8.27), Inches(11.69)
M_LEFT, M_OTHER = Inches(1.5), Inches(1.0)
TEXT_W = 8.27 - 2.5          # usable portrait width (in)
TEXT_H = 7.6                  # max figure height; Word shrinks taller pictures (in)
LAND_W, LAND_H = 11.69 - 2.5, 8.27 - 2.0 - 0.8

PROPER = {"GeoAttend", "Docker", "GitHub", "OWASP", "Flutter", "React", "ISO/IEC", "SUS", "API",
          "OpenAPI", "CSV", "QR", "GPS", "RA", "PostgreSQL", "Express", "Caddy"}


def lc_first(text: str) -> str:
    word = text.split(" ", 1)[0].strip(":,")
    if word in PROPER or (len(word) > 1 and not word[1:].islower()):
        return text
    return text[:1].lower() + text[1:]


# ================================================================ Markdown parsing
LINK_RE = re.compile(r"\[([^\]]+)\]\(([^)]+)\)")
IMG_RE = re.compile(r'^!\[([^\]]*)\]\(([^)\s]+)(?:\s+"([^"]+)")?\)\s*$')


def split_row(line: str) -> list[str]:
    line = line.strip()
    if line.startswith("|"):
        line = line[1:]
    if line.endswith("|") and not line.endswith("\\|"):
        line = line[:-1]
    cells = re.split(r"(?<!\\)\|", line)
    return [c.strip().replace("\\|", "|") for c in cells]


def parse_md(text: str, base_dir: str) -> list[tuple]:
    """Very small Markdown subset parser -> list of blocks."""
    lines = text.replace("\r\n", "\n").replace("\r", "\n").split("\n")
    blocks: list[tuple] = []
    i = 0
    pending_caption = None
    while i < len(lines):
        line = lines[i]
        s = line.strip()
        if not s:
            i += 1
            continue
        m = re.match(r"<!--\s*caption:\s*(.*?)\s*-->", s)
        if m:
            pending_caption = m.group(1)
            i += 1
            continue
        if s.startswith("<!--"):
            while i < len(lines) and "-->" not in lines[i]:
                i += 1
            i += 1
            continue
        if s.startswith("```"):
            i += 1
            buf = []
            while i < len(lines) and not lines[i].strip().startswith("```"):
                buf.append(lines[i])
                i += 1
            i += 1
            blocks.append(("code", "\n".join(buf)))
            continue
        m = re.match(r"^(#{1,4})\s+(.*)$", s)
        if m:
            blocks.append(("h", len(m.group(1)), m.group(2).strip()))
            i += 1
            continue
        if re.match(r"^-{3,}$", s):
            i += 1
            continue
        m = IMG_RE.match(s)
        if m:
            blocks.append(("img", m.group(1), os.path.normpath(os.path.join(base_dir, m.group(2))), m.group(3)))
            i += 1
            continue
        if s.startswith("|"):
            rows = []
            while i < len(lines) and lines[i].strip().startswith("|"):
                rows.append(split_row(lines[i]))
                i += 1
            header, body = rows[0], [r for r in rows[1:] if not all(re.match(r"^:?-{2,}:?$", c) for c in r)]
            img_cells = [IMG_RE.match(c) for r in body for c in r]
            if body and all(img_cells):
                items = [(h, os.path.normpath(os.path.join(base_dir, mm.group(2)))) for h, mm in zip(header, img_cells)]
                blocks.append(("grid", items))
            else:
                blocks.append(("table", header, body, pending_caption))
            pending_caption = None
            continue
        if re.match(r"^[-*]\s+", s) or re.match(r"^\d+\.\s+", s):
            ordered = bool(re.match(r"^\d+\.\s+", s))
            items = []
            while i < len(lines):
                l = lines[i]
                ls = l.strip()
                if not ls:
                    # a blank line ends the list unless the next line is another item
                    nxt = lines[i + 1].strip() if i + 1 < len(lines) else ""
                    if (ordered and re.match(r"^\d+\.\s+", nxt)) or (not ordered and re.match(r"^[-*]\s+", nxt)):
                        i += 1
                        continue
                    break
                mo = re.match(r"^(\d+)\.\s+(.*)$", ls) if ordered else re.match(r"^[-*]\s+(.*)$", ls)
                if mo and (len(l) - len(l.lstrip())) < 2:
                    items.append([mo.group(1), mo.group(2)] if ordered else ["•", mo.group(1)])
                elif l.startswith(" ") and items:
                    items[-1][1] += " " + ls
                else:
                    break
                i += 1
            blocks.append(("list", items))
            continue
        buf = [s]
        i += 1
        while i < len(lines):
            n = lines[i].strip()
            if (not n or n.startswith(("#", "|", "```", "<!--")) or re.match(r"^[-*]\s+", n)
                    or re.match(r"^\d+\.\s+", n) or IMG_RE.match(n)):
                break
            buf.append(n)
            i += 1
        blocks.append(("p", " ".join(buf)))
    return blocks


def expand_blocks(blocks: list[tuple]) -> list[tuple]:
    """Grids of landscape screenshots become separate full-width figures."""
    out = []
    for b in blocks:
        if b[0] == "grid":
            w, h = Image.open(b[1][0][1]).size
            if w > h:
                for label, path in b[1]:
                    out.append(("img", label, path, None))
                continue
        out.append(b)
    return out


# ================================================================ docx helpers
def set_cell_shading(cell, color: str):
    tcPr = cell._tc.get_or_add_tcPr()
    shd = OxmlElement("w:shd")
    shd.set(qn("w:val"), "clear")
    shd.set(qn("w:color"), "auto")
    shd.set(qn("w:fill"), color)
    tcPr.append(shd)


def set_table_title(table, title: str):
    tblPr = table._tbl.tblPr
    el = OxmlElement("w:tblCaption")
    el.set(qn("w:val"), title)
    tblPr.append(el)


def remove_borders(table):
    tblPr = table._tbl.tblPr
    borders = OxmlElement("w:tblBorders")
    for edge in ("top", "left", "bottom", "right", "insideH", "insideV"):
        e = OxmlElement(f"w:{edge}")
        e.set(qn("w:val"), "nil")
        borders.append(e)
    tblPr.append(borders)


def repeat_header(row):
    trPr = row._tr.get_or_add_trPr()
    el = OxmlElement("w:tblHeader")
    el.set(qn("w:val"), "true")
    trPr.append(el)


def cant_split(row):
    trPr = row._tr.get_or_add_trPr()
    trPr.append(OxmlElement("w:cantSplit"))


def add_field(paragraph, instr: str, placeholder: str = ""):
    run = paragraph.add_run()
    b = OxmlElement("w:fldChar")
    b.set(qn("w:fldCharType"), "begin")
    b.set(qn("w:dirty"), "true")
    run._r.append(b)
    run = paragraph.add_run()
    t = OxmlElement("w:instrText")
    t.set(qn("xml:space"), "preserve")
    t.text = f" {instr} "
    run._r.append(t)
    run = paragraph.add_run()
    s = OxmlElement("w:fldChar")
    s.set(qn("w:fldCharType"), "separate")
    run._r.append(s)
    paragraph.add_run(placeholder)
    run = paragraph.add_run()
    e = OxmlElement("w:fldChar")
    e.set(qn("w:fldCharType"), "end")
    run._r.append(e)


def set_pgnum(section, fmt: str, start: int | None):
    sectPr = section._sectPr
    for old in sectPr.findall(qn("w:pgNumType")):
        sectPr.remove(old)
    el = OxmlElement("w:pgNumType")
    el.set(qn("w:fmt"), fmt)
    if start is not None:
        el.set(qn("w:start"), str(start))
    sectPr.append(el)


def font_xml(style_or_run_element_rpr, name: str):
    rFonts = style_or_run_element_rpr.find(qn("w:rFonts"))
    if rFonts is None:
        rFonts = OxmlElement("w:rFonts")
        style_or_run_element_rpr.insert(0, rFonts)
    for att in list(rFonts.attrib):
        del rFonts.attrib[att]
    for att in ("w:ascii", "w:hAnsi", "w:cs", "w:eastAsia"):
        rFonts.set(qn(att), name)


def style_font(style, name="Times New Roman", size=12, bold=None, italic=None, color=RGBColor(0, 0, 0)):
    style.font.name = name
    style.font.size = Pt(size)
    if bold is not None:
        style.font.bold = bold
    if italic is not None:
        style.font.italic = italic
    style.font.color.rgb = color
    font_xml(style.element.get_or_add_rPr(), name)


def para_format(style, spacing=1.5, before=0, after=6, align=None, keep_next=None, first_indent=None):
    pf = style.paragraph_format
    pf.line_spacing = spacing
    pf.space_before = Pt(before)
    pf.space_after = Pt(after)
    if align is not None:
        pf.alignment = align
    if keep_next is not None:
        pf.keep_with_next = keep_next
    if first_indent is not None:
        pf.first_line_indent = first_indent


def new_document() -> Document:
    doc = Document()
    sec = doc.sections[0]
    sec.page_width, sec.page_height = A4_W, A4_H
    sec.left_margin, sec.right_margin = M_LEFT, M_OTHER
    sec.top_margin, sec.bottom_margin = M_OTHER, M_OTHER
    sec.footer_distance = Inches(0.5)
    st = doc.styles
    rpr_default = st.element.find(qn("w:docDefaults")).find(qn("w:rPrDefault")).find(qn("w:rPr"))
    font_xml(rpr_default, "Times New Roman")
    style_font(st["Normal"])
    para_format(st["Normal"], 1.5, 0, 6)
    st["Normal"].paragraph_format.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
    for name, size, before, after, align in (("Heading 1", 14, 0, 18, WD_ALIGN_PARAGRAPH.CENTER),
                                             ("Heading 2", 12, 12, 6, WD_ALIGN_PARAGRAPH.LEFT),
                                             ("Heading 3", 12, 10, 4, WD_ALIGN_PARAGRAPH.LEFT)):
        style_font(st[name], size=size, bold=True, italic=(name == "Heading 3"))
        para_format(st[name], 1.5 if name != "Heading 1" else 1.15, before, after, align, keep_next=True)
    st["Heading 1"].paragraph_format.page_break_before = True
    for name, size, align, keep in (("Table Caption", 11, WD_ALIGN_PARAGRAPH.LEFT, True),
                                    ("Figure Caption", 11, WD_ALIGN_PARAGRAPH.CENTER, False)):
        s = st.add_style(name, 1)
        s.base_style = st["Normal"]
        style_font(s, size=size)
        para_format(s, 1.0, 6 if name == "Table Caption" else 3, 4 if name == "Table Caption" else 12, align, keep)
    s = st.add_style("Table Text", 1)
    s.base_style = st["Normal"]
    style_font(s, size=10)
    para_format(s, 1.0, 0, 0, WD_ALIGN_PARAGRAPH.LEFT)
    s = st.add_style("Code Text", 1)
    s.base_style = st["Normal"]
    style_font(s, name="Consolas", size=8)
    para_format(s, 1.0, 0, 0, WD_ALIGN_PARAGRAPH.LEFT)
    s = st.add_style("Reference", 1)
    s.base_style = st["Normal"]
    para_format(s, 1.0, 0, 8, WD_ALIGN_PARAGRAPH.LEFT)
    s.paragraph_format.left_indent = Inches(0.45)
    s.paragraph_format.first_line_indent = Inches(-0.45)
    s = st.add_style("Front Heading", 1)
    s.base_style = st["Normal"]
    style_font(s, size=14, bold=True)
    para_format(s, 1.15, 0, 18, WD_ALIGN_PARAGRAPH.CENTER, keep_next=True)
    s.paragraph_format.page_break_before = True
    s = st.add_style("List Item", 1)
    s.base_style = st["Normal"]
    para_format(s, 1.5, 0, 3, WD_ALIGN_PARAGRAPH.LEFT)
    s.paragraph_format.left_indent = Inches(0.35)
    s.paragraph_format.first_line_indent = Inches(-0.25)
    # TOC entry styles
    for lvl in (1, 2):
        try:
            ts = st[f"TOC {lvl}"]
        except KeyError:
            ts = st.add_style(f"TOC {lvl}", 1)
        style_font(ts, size=12, bold=(lvl == 1))
        para_format(ts, 1.15, 4 if lvl == 1 else 0, 2, WD_ALIGN_PARAGRAPH.LEFT)
        ts.paragraph_format.left_indent = Inches(0.0 if lvl == 1 else 0.3)
    for part in doc.part.package.iter_parts():
        if str(part.partname).endswith("theme1.xml"):
            part._blob = re.sub(rb'typeface="(Cambria|Calibri)"', b'typeface="Times New Roman"', part.blob)
    footer_p = sec.footer.paragraphs[0]
    footer_p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    add_field(footer_p, "PAGE", "1")
    return doc


# ================================================================ renderer
class Renderer:
    def __init__(self, doc: Document, appendix_letter: str | None = None):
        self.doc = doc
        self.prefix = None
        self.fig_n = 0
        self.tbl_n = 0
        self.h2 = None
        self.h3 = None
        self.captions_seen: set[str] = set()
        self.labels: dict[str, str] = {}
        self.referenced: set[str] = set()

    # -- inline -------------------------------------------------------------
    def inline(self, paragraph, text: str, size=None, bold=False, italic=False):
        text = LINK_RE.sub(r"\1", text)
        text = re.sub(r"\{\{(fig|tbl):([\w-]+)\}\}", lambda m: self.ref(m.group(1), m.group(2)), text)
        tokens = re.split(r"(\*\*.+?\*\*|`[^`]+`|(?<![\w*])\*[^*\s][^*]*?\*(?![\w*]))", text)
        for tok in tokens:
            if not tok:
                continue
            if tok.startswith("**") and tok.endswith("**") and len(tok) > 4:
                self.inline(paragraph, tok[2:-2], size, True, italic)
            elif tok.startswith("`") and tok.endswith("`") and len(tok) > 2:
                r = paragraph.add_run(tok[1:-1])
                r.font.name = "Consolas"
                font_xml(r._r.get_or_add_rPr(), "Consolas")
                r.font.size = Pt((size or 12) - 1.5)
                r.bold = bold
            elif tok.startswith("*") and tok.endswith("*") and len(tok) > 2:
                self.inline(paragraph, tok[1:-1], size, bold, True)
            else:
                r = paragraph.add_run(tok)
                r.bold = bold or None
                r.italic = italic or None
                if size:
                    r.font.size = Pt(size)

    def ref(self, kind: str, key: str) -> str:
        self.referenced.add(f"{kind}:{key}")
        return self.labels.get(f"{kind}:{key}", f"[{kind}:{key}?]")

    # -- numbering pre-pass ---------------------------------------------------
    def prepass(self, blocks):
        prefix, f, t = None, 0, 0
        for b in blocks:
            if b[0] == "h" and b[1] == 1:
                prefix, f, t = self.chapter_prefix(b[2]), 0, 0
            elif b[0] in ("img", "grid"):
                f += 1
                if b[0] == "img" and b[3]:
                    self.labels[f"fig:{b[3]}"] = f"Figure {prefix}.{f}"
            elif b[0] == "table":
                t += 1

    @staticmethod
    def chapter_prefix(text: str):
        m = re.match(r"Chapter\s+(\d+)", text)
        if m:
            return m.group(1)
        m = re.match(r"Appendix\s+([A-Z])", text)
        if m:
            return m.group(1)
        return None

    # -- blocks ---------------------------------------------------------------
    def render(self, blocks, reference_style=False):
        self.prepass(blocks)
        for b in blocks:
            kind = b[0]
            if kind == "h":
                self.heading(b[1], b[2])
            elif kind == "p":
                p = self.doc.add_paragraph(style="Reference" if reference_style and re.match(r"^\[\d+\]", b[1]) else None)
                self.inline(p, b[1])
            elif kind == "list":
                for num, text in b[1]:
                    p = self.doc.add_paragraph(style="List Item")
                    p.paragraph_format.tab_stops.add_tab_stop(Inches(0.35))
                    p.add_run(("•" if num == "•" else f"{num}.") + "\t")
                    self.inline(p, text)
            elif kind == "code":
                self.code(b[1])
            elif kind == "table":
                self.table(b[1], b[2], b[3])
            elif kind == "img":
                self.figure(b[1], b[2], b[3])
            elif kind == "grid":
                self.grid(b[1])

    def heading(self, level, text):
        if level == 1:
            self.prefix = self.chapter_prefix(text)
            self.fig_n = self.tbl_n = 0
            self.h2 = self.h3 = None
        elif level == 2:
            self.h2 = re.sub(r"^(?:[A-Z](?:\.\d+)+|\d+(?:\.\d+)*)\.?\s+", "", text)
            self.h3 = None
        elif level == 3:
            self.h3 = re.sub(r"^(?:[A-Z](?:\.\d+)+|\d+(?:\.\d+)*)\.?\s+", "", text)
        h = self.doc.add_heading(level=min(level, 3))
        self.inline(h, text)

    def caption_text(self, override):
        if override:
            cap = override
        elif self.h3 and self.h2:
            cap = f"{self.h2}: {self.h3}"
        else:
            cap = self.h2 or self.h3 or "Table"
        key = f"{self.prefix}|{cap}"
        n = 2
        base = cap
        while key in self.captions_seen:
            cap = f"{base} (part {n})"
            key = f"{self.prefix}|{cap}"
            n += 1
        self.captions_seen.add(key)
        return cap

    def lead_in(self, text):
        p = self.doc.add_paragraph()
        p.paragraph_format.keep_with_next = True
        self.inline(p, text)

    def table(self, header, rows, caption_override):
        self.tbl_n += 1
        label = f"Table {self.prefix}.{self.tbl_n}" if self.prefix else f"Table {self.tbl_n}"
        landscape = bool(caption_override and caption_override.startswith("landscape:"))
        if landscape:
            caption_override = caption_override.split(":", 1)[1].strip()
            self.switch_orientation(True)
        cap = self.caption_text(caption_override)
        self.lead_in(f"{label} presents the {lc_first(cap)}.")
        cp = self.doc.add_paragraph(style="Table Caption")
        r = cp.add_run(label)
        r.bold = True
        cp.add_run(f"  {cap}")
        ncol = len(header)
        size = 10 if ncol <= 4 else (9 if ncol <= 6 else 8.5)
        t = self.doc.add_table(rows=1 + len(rows), cols=ncol)
        t.style = self.doc.styles["Table Grid"]
        t.alignment = WD_TABLE_ALIGNMENT.CENTER
        for ci, text in enumerate(header):
            cell = t.rows[0].cells[ci]
            cell.paragraphs[0].style = self.doc.styles["Table Text"]
            self.inline(cell.paragraphs[0], text, size=size, bold=True)
            set_cell_shading(cell, "D9D9D9")
        repeat_header(t.rows[0])
        for ri, row in enumerate(rows, start=1):
            for ci in range(ncol):
                text = row[ci] if ci < len(row) else ""
                cell = t.rows[ri].cells[ci]
                cell.paragraphs[0].style = self.doc.styles["Table Text"]
                self.inline(cell.paragraphs[0], text, size=size)
            cant_split(t.rows[ri])
        spacer = self.doc.add_paragraph()
        spacer.paragraph_format.space_after = Pt(4)
        spacer.paragraph_format.line_spacing = 1.0
        if landscape:
            self.switch_orientation(False)

    def code(self, text):
        lines = text.split("\n")
        longest = max((len(l) for l in lines), default=0)
        size = 8.5 if longest <= 80 else 7.5
        t = self.doc.add_table(rows=1, cols=1)
        t.style = self.doc.styles["Table Grid"]
        set_table_title(t, "code")
        if len(lines) <= 40:
            cant_split(t.rows[0])
        cell = t.rows[0].cells[0]
        set_cell_shading(cell, "F2F2F2")
        first = True
        for l in lines:
            p = cell.paragraphs[0] if first else cell.add_paragraph()
            first = False
            p.style = self.doc.styles["Code Text"]
            r = p.add_run(l if l else " ")
            r.font.size = Pt(size)
        spacer = self.doc.add_paragraph()
        spacer.paragraph_format.space_after = Pt(4)

    def scaled_image(self, path, max_w, max_h):
        """Return (temp path, width_in, height_in) sized for print at <= 300 dpi."""
        im = Image.open(path)
        w, h = im.size
        if os.sep + "diagrams" + os.sep in path:
            css_w = w / 3.0
            width = min(max_w, css_w * 0.667 / 72)   # keeps diagram text at <= 10 pt
        else:
            width = max_w
        height = width * h / w
        if height > max_h:
            height = max_h
            width = height * w / h
        target_px = int(width * 300)
        if w > target_px:
            im = im.resize((target_px, int(h * target_px / w)), Image.LANCZOS)
        out = os.path.join(TMP, f"img{abs(hash((path, target_px)))}.png")
        if im.mode in ("RGBA", "P"):
            bg = Image.new("RGB", im.size, "white")
            bg.paste(im.convert("RGBA"), mask=im.convert("RGBA").split()[-1])
            im = bg
        if "screenshots" in path:   # thin frame so white screens stand out from the page
            im = im.convert("RGB")
            framed = Image.new("RGB", (im.width + 4, im.height + 4), (150, 150, 150))
            framed.paste(im, (2, 2))
            im = framed
        im.save(out, optimize=True)
        return out, width, height

    def next_fig_label(self):
        self.fig_n += 1
        return f"Figure {self.prefix}.{self.fig_n}" if self.prefix else f"Figure {self.fig_n}"

    def figure(self, alt, path, fid):
        landscape = alt.startswith("landscape:")
        cap = alt.split(":", 1)[1].strip() if landscape else alt
        label = self.next_fig_label()
        if not (fid and f"fig:{fid}" in self.referenced):
            self.lead_in(f"{label} shows the {lc_first(cap)}.")
        if landscape:
            self.switch_orientation(True)
            img, w, h = self.scaled_image(path, LAND_W, LAND_H)
        else:
            shot = "screenshots" in path
            phone = shot and Image.open(path).size[1] > Image.open(path).size[0] * 1.5
            img, w, h = self.scaled_image(path, 2.2 if phone else (5.3 if shot else TEXT_W), 4.6 if phone else TEXT_H)
        p = self.doc.add_paragraph()
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER
        p.paragraph_format.keep_with_next = True
        p.paragraph_format.line_spacing = 1.0
        p.paragraph_format.space_before = Pt(6)
        p.add_run().add_picture(img, width=Inches(w))
        cp = self.doc.add_paragraph(style="Figure Caption")
        r = cp.add_run(label)
        r.bold = True
        cp.add_run(f"  {cap}")
        if landscape:
            self.switch_orientation(False)

    def grid(self, items):
        label = self.next_fig_label()
        labels = [l for l, _ in items]
        cap = (", ".join(labels[:-1]) + " and " + labels[-1] if len(labels) > 1 else labels[0]) + " screens"
        self.lead_in(f"{label} shows the {cap}.")
        n = len(items)
        w_each = min(1.6, (TEXT_W - 0.3) / n)
        t = self.doc.add_table(rows=2, cols=n)
        t.alignment = WD_TABLE_ALIGNMENT.CENTER
        remove_borders(t)
        set_table_title(t, "grid")
        for ci, (lab, path) in enumerate(items):
            img, w, h = self.scaled_image(path, w_each, 3.6)
            p = t.rows[0].cells[ci].paragraphs[0]
            p.alignment = WD_ALIGN_PARAGRAPH.CENTER
            p.paragraph_format.keep_with_next = True
            p.paragraph_format.line_spacing = 1.0
            p.add_run().add_picture(img, width=Inches(w))
            p2 = t.rows[1].cells[ci].paragraphs[0]
            p2.style = self.doc.styles["Table Text"]
            p2.alignment = WD_ALIGN_PARAGRAPH.CENTER
            p2.paragraph_format.keep_with_next = True
            r = p2.add_run(f"({chr(97 + ci)}) {lab}")
            r.italic = True
        for row in t.rows:
            cant_split(row)
        cp = self.doc.add_paragraph(style="Figure Caption")
        r = cp.add_run(label)
        r.bold = True
        cp.add_run(f"  {cap}")

    def switch_orientation(self, landscape: bool):
        sec = self.doc.add_section(WD_SECTION.NEW_PAGE)
        sec.orientation = WD_ORIENT.LANDSCAPE if landscape else WD_ORIENT.PORTRAIT
        sec.page_width, sec.page_height = (A4_H, A4_W) if landscape else (A4_W, A4_H)
        sec.left_margin, sec.right_margin = M_LEFT, M_OTHER
        sec.top_margin, sec.bottom_margin = M_OTHER, M_OTHER
        sec.different_first_page_header_footer = False
        set_pgnum(sec, "decimal", None)


# ================================================================ content sources
def read(path):
    with open(path, encoding="utf-8") as fh:
        return fh.read().replace("\r\n", "\n")


def clean_common(text: str) -> str:
    text = text.replace(" (ITSD 85 §19)", "")
    text = re.sub(r"§\s?(\d+(?:\.\d+)*)\s?[–-]\s?(\d+(?:\.\d+)*)", r"Sections \1–\2", text)
    text = re.sub(r"§\s?(\d+(?:\.\d+)*)", r"Section \1", text)
    return text


CH4_EDITS = [
    ("Diagram sources (Mermaid) are in [`docs/diagrams/README.md`](../diagrams/README.md); the figures referenced below are\n"
     "rendered from them.",
     "The diagrams in this chapter were drawn in Mermaid; their editable sources are kept in `docs/diagrams/README.md` and the "
     "exported images in the same folder."),
    ("See *Figure 1 — System architecture* (diagram 1).",
     "{{fig:arch}} shows the complete architecture, including the external OpenStreetMap services used by both clients.\n\n"
     '![System architecture of GeoAttend](../diagrams/fig-01-system-architecture.png "arch")'),
    ('*Figure 2* (diagram 2) shows the three actors and 15 use cases. "Scan QR and submit GPS check-in" always includes\n'
     '"Server verifies QR + GPS + geofence".',
     '{{fig:usecase}} shows the three actors and 15 use cases. "Scan QR and submit GPS check-in" always includes\n'
     '"Server verifies QR + GPS + geofence".\n\n'
     '![Use case diagram of GeoAttend](../diagrams/fig-02-use-cases.png "usecase")'),
    ("*Figure 3* (diagram 3) shows the nine tables. Design choices:",
     "{{fig:erd}} shows the nine tables with their primary, foreign and unique keys; every column is listed in the data "
     "dictionary (Section 4.4). Design choices:"),
    ("## 4.4 Data dictionary",
     '![landscape:Entity-relationship diagram of the GeoAttend database (key attributes)]'
     '(../diagrams/fig-03-erd-keys.png "erd")\n\n## 4.4 Data dictionary'),
    ("*Figure 5* (diagram 5). Login verifies", "{{fig:auth}} shows the login and token refresh sequence. Login verifies"),
    ("## 4.7 Geofence verification design",
     '![Sequence diagram of authentication and token refresh](../diagrams/fig-05-authentication-and-token-refresh.png "auth")'
     "\n\n## 4.7 Geofence verification design"),
    ("*Figure 4* (diagram 4). The server checks", "{{fig:checkin}} shows the check-in sequence. The server checks"),
    ("## 4.10 Privacy design (RA 10173)",
     '![Sequence diagram of a QR and GPS check-in](../diagrams/fig-04-check-in-sequence.png "checkin")'
     "\n\n## 4.10 Privacy design (RA 10173)"),
    ("*Figure 7* (diagram 7). Docker Compose services:",
     "{{fig:deploy}} shows the CI/CD pipeline and the deployed stack. Docker Compose services:"),
    ("## 4.12 UI wireframes",
     '![Deployment architecture and CI/CD pipeline](../diagrams/fig-07-deployment-and-ci-cd.png "deploy")'
     "\n\n## 4.12 UI wireframes"),
    ("Final screens are shown in the User Manual. The layout grid used:",
     "The wireframe below shows the layout grid used by both clients. {{fig:dash}} and {{fig:mobilehome}} show the final "
     "screens built from it; every other final screen appears in the User Manual (Appendix A)."),
    ("## 4.13 Sequence diagrams",
     '![Final web console dashboard (implements the web wireframe)](../02-user-manual/screenshots/02-dashboard.png "dash")\n\n'
     '![Final mobile Events screen (implements the mobile wireframe)](../02-user-manual/screenshots/mobile/04-home-events.png '
     '"mobilehome")\n\n## 4.13 Sequence diagrams'),
    ("- Check-in: diagram 4.\n- Authentication and refresh: diagram 5.\n- Event status lifecycle (state diagram): diagram 6.\n"
     "- CI/CD and deployment: diagram 7.",
     "- Check-in: {{fig:checkin}}.\n- Authentication and refresh: {{fig:auth}}.\n"
     "- Event status lifecycle (state diagram): {{fig:states}}.\n- CI/CD and deployment: {{fig:deploy}}.\n\n"
     '![State diagram of the event status lifecycle](../diagrams/fig-06-event-status-lifecycle.png "states")'),
]

CH7_EDITS = [
    ("Described in Section 5.10. Status:",
     "Described in Section 5.10; the pipeline is shown in {{fig:deploy}}. Status:"),
]


def apply_edits(text, edits, name):
    for old, new in edits:
        if old not in text:
            raise SystemExit(f"edit target not found in {name}: {old[:60]!r}")
        text = text.replace(old, new)
    return text


def chapters_blocks():
    d = os.path.join(DOCS, "01-system-documentation")
    blocks = []
    for fn in ["ch1-introduction.md", "ch2-related-literature.md", "ch3-requirements.md", "ch4-system-design.md",
               "ch5-implementation.md", "ch6-testing-evaluation.md", "ch7-deployment-operations.md", "ch8-summary.md"]:
        text = clean_common(read(os.path.join(d, fn)))
        if fn.startswith("ch4"):
            text = apply_edits(text, CH4_EDITS, fn)
        if fn.startswith("ch7"):
            text = apply_edits(text, CH7_EDITS, fn)
        blocks += expand_blocks(parse_md(text, d))
    return blocks


def references_blocks():
    text = read(os.path.join(DOCS, "01-system-documentation", "references.md"))
    text = text[re.search(r"^\[1\] ", text, re.M).start():]
    return [("h", 1, "References")] + parse_md(text, DOCS)


def user_manual_text(appendix: bool) -> str:
    text = read(os.path.join(DOCS, "02-user-manual", "user-manual.md"))
    if not appendix:
        return text
    out = []
    for line in text.split("\n"):
        m = re.match(r"^# Chapter (\d+) — (.*)$", line)
        if m:
            out.append(f"## A.{m.group(1)} {m.group(2)}")
            continue
        m = re.match(r"^## (\d+\.\d+) (.*)$", line)
        if m:
            out.append(f"### A.{m.group(1)} {m.group(2)}")
            continue
        line = re.sub(r"\bChapters? (\d)\b", r"Section A.\1", line)
        line = re.sub(r"\bSection (\d+\.\d+)\b", r"Section A.\1", line)
        out.append(line)
    return "\n".join(out)


def api_reference_blocks():
    spec = yaml.safe_load(read(os.path.join(DOCS, "03-api", "openapi.yaml")))
    rows = []
    for path, ops in spec["paths"].items():
        for method in ("get", "post", "put", "patch", "delete"):
            if method not in ops:
                continue
            op = ops[method]
            desc = op.get("description", "")
            m = re.search(r"Roles? — ([^.]+)\.", desc)
            roles = m.group(1).strip() if m else ("public" if op.get("security") == [] else "authenticated")
            auth = "None" if op.get("security") == [] else "Bearer JWT"
            codes = ", ".join(sorted(op.get("responses", {}).keys()))
            rows.append([method.upper(), f"`{path.replace('/api/v1', '') or '/'}`" if path.startswith("/api/v1") else f"`{path}`",
                         op.get("summary", ""), roles, auth, codes])
    info = spec.get("info", {})
    intro = (f"This appendix is an export of the OpenAPI {spec.get('openapi')} document `docs/03-api/openapi.yaml` "
             f"(\"{info.get('title', '')}\", version {info.get('version', '')}). The same document is served by the API as "
             f"interactive Swagger UI at `/api/docs`, where every operation shows its request schema, examples and every "
             f"response with an example. It lists {len(rows)} operations. Paths are relative to the base path `/api/v1` "
             f"except `/api/health`. Errors always use the envelope `{{ \"error\": {{ \"code\", \"message\", \"details\" }} }}`; "
             f"paginated lists return `{{ \"data\": [...], \"meta\": {{ \"page\", \"pageSize\", \"total\", \"totalPages\" }} }}`.")
    return [("h", 1, "Appendix B — API Reference"), ("h", 2, "B.1 Overview"), ("p", intro),
            ("h", 2, "B.2 Endpoint summary"),
            ("table", ["Method", "Path", "Summary", "Required role", "Auth", "Responses"], rows,
             "landscape:API operations documented in openapi.yaml")]


def section_of(md_text: str, start_heading: str, end_heading: str | None):
    s = md_text.index(start_heading)
    e = md_text.index(end_heading, s + 1) if end_heading else len(md_text)
    return md_text[s:e]


def test_cases_blocks():
    ev = read(os.path.join(DOCS, "evaluation", "results", "latest.md"))
    env = section_of(ev, "## Environment", "## Summary").replace("## Environment", "## C.1 Evaluation environment")
    summ = section_of(ev, "## Summary", "## Geofence verification cases").replace("## Summary", "## C.2 Summary")
    geo = section_of(ev, "## Geofence verification cases", "## QR token cases").replace(
        "## Geofence verification cases",
        "## C.3 Geofence verification test cases\n\n<!-- caption: landscape:Geofence verification test cases G01–G34 -->")
    qr = section_of(ev, "## QR token cases", "## Limitations").replace(
        "## QR token cases", "## C.4 QR token test cases\n\n<!-- caption: landscape:QR token test cases Q01–Q10 -->")
    lim = section_of(ev, "## Limitations", None).replace("## Limitations", "## C.5 Limitations")
    intro = ("The test cases below were executed by `backend/scripts/evaluate.ts` against the deployed Docker Compose stack "
             "on 2 December 2026. Every \"actual\" value is the server's response; nothing was entered by hand. The automated "
             "unit, integration, component, mobile and end-to-end test suites are summarized in Chapter 6.")
    text = "\n\n".join([intro, env, summ, geo, qr, lim])
    text = text.replace("| ID | Case | Expected | Actual | HTTP | Round trip (ms) | Correct |",
                        "| ID | Case | Expected | Actual | HTTP | Time (ms) | OK |")
    return [("h", 1, "Appendix C — Test Cases")] + parse_md(text, DOCS)


def demote(md: str, letter: str, num: int) -> str:
    out = []
    first = True
    for line in md.split("\n"):
        m = re.match(r"^(#+)\s+(.*)$", line)
        if m:
            if first:
                out.append(f"## {letter}.{num} {m.group(2)}")
                first = False
            else:
                out.append(f"### {m.group(2)}")
            continue
        out.append(line)
    return "\n".join(out)


def uat_blocks():
    d = os.path.join(DOCS, "evaluation", "uat")
    parts = [
        "The user acceptance test (UAT) uses the facilitator script, the System Usability Scale and an ISO/IEC 25010 "
        "quality questionnaire reproduced in this appendix. Each respondent signs the consent form in Appendix E and is "
        "identified only by a code (R1, R2, …).",
        demote(read(os.path.join(d, "uat-script.md")), "D", 1),
        demote(read(os.path.join(d, "sus-questionnaire.md")), "D", 2),
        demote(read(os.path.join(d, "iso25010-questionnaire.md")), "D", 3),
        "## D.4 Anonymized results\n\nAs reported in Sections 6.10–6.12, the user acceptance sessions had not yet been "
        "conducted when this version of the documentation was produced, so no respondent data is included and none has been "
        "invented. After the sessions, the anonymized responses are stored in `docs/evaluation/` as CSV and scored with "
        "`docs/evaluation/uat/score_uat.mjs`.",
    ]
    return [("h", 1, "Appendix D — UAT Instrument and Anonymized Results")] + parse_md("\n\n".join(parts), DOCS)


def consent_blocks():
    md = demote(read(os.path.join(DOCS, "evaluation", "uat", "consent-form.md")), "E", 1)
    return [("h", 1, "Appendix E — Consent Form Template")] + parse_md(md, DOCS)


def worklog_blocks():
    log = subprocess.run(["git", "log", "--reverse", "--format=%ad\t%h\t%an\t%s", "--date=short"], cwd=ROOT,
                         capture_output=True, text=True, encoding="utf-8").stdout.strip().split("\n")
    rows = [l.split("\t", 3) for l in log if l]
    rows = [[d, f"`{h}`", a, s.replace("|", "/")] for d, h, a, s in rows]
    intro = ("The work log below is generated from the Git history of the repository (oldest first). Each row is one "
             "commit on the `main` branch history; the full history, including diffs, is available in the repository "
             "(Appendix G).")
    return [("h", 1, "Appendix F — Work Log"), ("p", intro),
            ("table", ["Date", "Commit", "Author", "Description"], rows, "Commit history of the GeoAttend repository")]


def repo_blocks():
    rows = [
        ["GitHub repository", f"`{REPO_URL}`"],
        ["Release (tag v1.0)", f"`{REPO_URL}/releases/tag/v1.0`"],
        ["Web console", "`http://<host>:<PUBLIC_PORT>/` (port 8080 by default; the team machine used 18080)"],
        ["API documentation", "`http://<host>:<PUBLIC_PORT>/api/docs`"],
        ["Health check", "`http://<host>:<PUBLIC_PORT>/api/health`"],
        ["OpenAPI document", "`docs/03-api/openapi.yaml`"],
        ["Mobile app build", "CI artifact `geoattend-debug-apk` (debug APK)"],
    ]
    text = ("The deployment for this submission is served from the team's Docker host on the local network, as described in "
            "Sections 7.1–7.3; public HTTPS is supported by the configuration (Caddy automatic HTTPS or Cloudflare Tunnel).")
    return [("h", 1, "Appendix G — Repository, Release and Live URL"), ("p", text),
            ("table", ["Item", "Address"], rows, "Repository, release and system addresses")]


def team_blocks():
    rows = [[n, f"{PROGRAM}, {SECTION}", e] for n, e in MEMBERS]
    text = (f"GeoAttend was developed by Team {TEAM} of {SECTION}, {COLLEGE}, Central Mindanao University, for {COURSE} "
            f"({TERM}).")
    return [("h", 1, "Appendix H — Team Members' Profiles"), ("p", text),
            ("table", ["Name", "Program and section", "Email"], rows, "Team members")]


# ================================================================ front matter
ABSTRACT = (
    "Event attendance in universities is still commonly recorded with paper sign-in sheets or static QR codes, which can be "
    "signed or scanned on behalf of absent attendees and must be encoded by hand. This study developed GeoAttend, a web and "
    "mobile event attendance management system that records attendance only when an attendee scans a QR code that expires "
    "after 30 seconds and the attendee's phone reports a GPS position inside a polygon geofence drawn by the organizer. "
    "Every decision is made by the server: QR tokens are 256-bit random values stored only as SHA-256 hashes; GPS readings "
    "are checked for accuracy, freshness and the platform's mock-location flag; point-in-polygon membership is computed "
    "with Turf.js under an explicit boundary rule; and a database uniqueness constraint prevents duplicate attendance even "
    "under concurrent requests. The system consists of a React web console for administrators and organizers, a Flutter "
    "Android application for attendees, a Node.js and Express REST API documented with OpenAPI 3, and a PostgreSQL "
    "database, deployed with Docker Compose behind a Caddy reverse proxy, with a GitHub Actions CI/CD workflow and a "
    "self-hosted deployment job. In a controlled evaluation of 34 geofence cases and 15 QR cases against the "
    "deployed system, every case produced the expected decision and reason, giving 0% false acceptance and 0% false "
    "rejection, with a mean check-in round trip of 22 ms and a mean server processing time of 10.2 ms. A total of 223 "
    "automated tests pass, with 97.9% backend line coverage. Real-world GPS error, spoofing on compromised devices and "
    "user acceptance remain to be assessed in field studies."
)

ACK = [
    f"The team thanks {INSTRUCTOR.title().replace('M.', 'M.')}, the ITSD 85 instructor, for guidance throughout the "
    "project, and the College of Information Sciences and Computing of Central Mindanao University for the opportunity to "
    "build and present this work. The team also thanks the open-source communities whose software and data made GeoAttend "
    "possible, especially the contributors of OpenStreetMap (map data © OpenStreetMap contributors), Leaflet, Turf.js, "
    "Prisma, React, Flutter and PostgreSQL.",
    "**Declaration of AI tool use.** In line with Section 13 of the ITSD 85 Final Project Requirements and Guidelines, the "
    "team declares that Claude (Anthropic), an AI assistant, was used to help write and review source code, automated "
    "tests, configuration files, diagrams and documentation text, and to format this document and the User Manual. All "
    "AI-assisted output was reviewed by the team and checked by running the automated test suites (223 tests), linting "
    "and type checks, end-to-end tests against the deployed containers and the evaluation harness, and by comparing every "
    "reported figure with the test and evaluation records in the repository. The team takes full responsibility for the "
    "content of this document.",
]


def title_page(doc, doc_title: str, subtitle_lines: list[str]):
    def line(text, size=12, bold=False, after=0, italic=False):
        p = doc.add_paragraph()
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER
        p.paragraph_format.space_after = Pt(after)
        p.paragraph_format.line_spacing = 1.15
        r = p.add_run(text)
        r.font.size = Pt(size)
        r.bold = bold
        r.italic = italic
        return p

    line(UNIVERSITY, 14, True)
    line(COLLEGE, 12)
    line(PROGRAM, 12, after=60)
    line(TITLE, 20, True, after=18)
    line(doc_title, 16, True, after=60)
    for s in subtitle_lines:
        line(s, 12, italic=True)
    line("", after=48)
    line("Submitted by", 12, after=6)
    for n, _ in MEMBERS:
        line(n, 12, True)
    line("", after=6)
    line(f"Team {TEAM} · {SECTION}", 12, after=48)
    line(f"Instructor: {INSTRUCTOR}", 12)
    line(DATE, 12)


def page_break(doc):
    doc.add_paragraph().add_run().add_break(WD_BREAK.PAGE)


def front_heading(doc, text):
    p = doc.add_paragraph(style="Front Heading")
    p.add_run(text)


def front_matter_d1(doc, r: Renderer):
    title_page(doc, "System Documentation", [
        "A final project presented to the faculty of the",
        f"{COLLEGE}, Central Mindanao University,",
        f"in partial fulfillment of the requirements in {COURSE}",
    ])
    front_heading(doc, "APPROVAL SHEET")
    p = doc.add_paragraph()
    names = ", ".join(n for n, _ in MEMBERS[:-1]) + " and " + MEMBERS[-1][0]
    r.inline(p, f"This system documentation entitled **{TITLE}**, prepared and submitted by {names} of {SECTION}, in "
                f"partial fulfillment of the requirements in {COURSE}, has been examined and is recommended for acceptance "
                f"and approval.")
    for title_, name in (("Subject Instructor", INSTRUCTOR), ("Panel Member", ""), ("Panel Member", "")):
        doc.add_paragraph().paragraph_format.space_after = Pt(24)
        sig = doc.add_paragraph()
        sig.alignment = WD_ALIGN_PARAGRAPH.CENTER
        sig.paragraph_format.space_after = Pt(0)
        sig.paragraph_format.line_spacing = 1.0
        sig.add_run(name if name else "______________________________").bold = bool(name)
        if name:
            sig2 = doc.add_paragraph()
            sig2.alignment = WD_ALIGN_PARAGRAPH.CENTER
            sig2.paragraph_format.space_after = Pt(0)
            sig2.add_run("______________________________")
        t = doc.add_paragraph()
        t.alignment = WD_ALIGN_PARAGRAPH.CENTER
        t.paragraph_format.line_spacing = 1.0
        t.add_run(f"{title_}            Date: ______________").font.size = Pt(11)
    doc.add_paragraph().paragraph_format.space_after = Pt(12)
    p = doc.add_paragraph()
    r.inline(p, f"Accepted and approved in partial fulfillment of the requirements in {COURSE}.")
    front_heading(doc, "ABSTRACT")
    p = doc.add_paragraph()
    r.inline(p, ABSTRACT)
    p = doc.add_paragraph()
    r.inline(p, "**Keywords:** attendance system, geofencing, GPS, QR code, mobile application, point-in-polygon, REST API, "
                "CI/CD")
    front_heading(doc, "ACKNOWLEDGMENT")
    for para in ACK:
        p = doc.add_paragraph()
        r.inline(p, para)
    lists(doc)


def lists(doc):
    front_heading(doc, "TABLE OF CONTENTS")
    add_field(doc.add_paragraph(), 'TOC \\o "1-2" \\h \\z \\u', "Right-click and update field.")
    front_heading(doc, "LIST OF FIGURES")
    add_field(doc.add_paragraph(), 'TOC \\h \\z \\t "Figure Caption,1"', "Right-click and update field.")
    front_heading(doc, "LIST OF TABLES")
    add_field(doc.add_paragraph(), 'TOC \\h \\z \\t "Table Caption,1"', "Right-click and update field.")


def body_section(doc):
    sec = doc.add_section(WD_SECTION.NEW_PAGE)
    sec.different_first_page_header_footer = False
    set_pgnum(sec, "decimal", 1)


def setup_front_section(doc):
    sec = doc.sections[0]
    sec.different_first_page_header_footer = True
    set_pgnum(sec, "lowerRoman", 1)


def set_props(doc, title):
    cp = doc.core_properties
    cp.title = title
    cp.author = "; ".join(n for n, _ in MEMBERS)
    cp.subject = f"{COURSE} — {SYSTEM}"
    cp.keywords = "GeoAttend, geofencing, QR code, attendance"


# ================================================================ builders
def build_d1(out_docx):
    doc = new_document()
    set_props(doc, f"{SYSTEM} System Documentation")
    setup_front_section(doc)
    r = Renderer(doc)
    front_matter_d1(doc, r)
    body_section(doc)
    blocks = chapters_blocks()
    blocks += references_blocks()
    blocks += [("h", 1, "Appendix A — User Manual"),
               ("p", f"The complete User Manual (D2) is also delivered as a separate document, "
                     f"`{PREFIX}_UserManual.pdf`. Its content is reproduced here.")]
    blocks += expand_blocks(parse_md(user_manual_text(appendix=True), os.path.join(DOCS, "02-user-manual")))
    blocks += api_reference_blocks()
    blocks += test_cases_blocks()
    blocks += uat_blocks()
    blocks += consent_blocks()
    blocks += worklog_blocks()
    blocks += repo_blocks()
    blocks += team_blocks()
    # references chapter gets the hanging-indent style
    ref_start = next(i for i, b in enumerate(blocks) if b[0] == "h" and b[1] == 1 and b[2] == "References")
    app_start = next(i for i, b in enumerate(blocks) if b[0] == "h" and b[1] == 1 and b[2].startswith("Appendix A"))
    r.render(blocks[:ref_start])
    r.render(blocks[ref_start:app_start], reference_style=True)
    r.render(blocks[app_start:])
    doc.save(out_docx)


def build_d2(out_docx):
    doc = new_document()
    set_props(doc, f"{SYSTEM} User Manual")
    setup_front_section(doc)
    r = Renderer(doc)
    title_page(doc, "User Manual", ["Version 1.0", "For attendees, event organizers and system administrators"])
    lists(doc)
    body_section(doc)
    r.render(expand_blocks(parse_md(user_manual_text(appendix=False), os.path.join(DOCS, "02-user-manual"))))
    doc.save(out_docx)


# ================================================================ Word: fields + PDF
def word_finish(docx_path: str, pdf_path: str | None):
    import pythoncom
    import win32com.client

    pythoncom.CoInitialize()
    word = win32com.client.DispatchEx("Word.Application")
    word.Visible = False
    word.DisplayAlerts = 0
    try:
        doc = word.Documents.Open(os.path.abspath(docx_path), False, False, False)
        for t in doc.Tables:
            if t.Title in ("grid", "code"):
                continue
            t.AllowAutoFit = True
            t.AutoFitBehavior(1)   # wdAutoFitContent
            t.AutoFitBehavior(2)   # wdAutoFitWindow
        for _ in range(2):
            for story in doc.StoryRanges:
                story.Fields.Update()
            for toc in doc.TablesOfContents:
                toc.Update()
        doc.Repaginate()
        stats = {"pages": doc.ComputeStatistics(2)}
        for p in doc.Paragraphs:
            if p.Style.NameLocal == "Heading 1" and p.Range.Text.startswith(("Appendix A", "References")):
                key = "references_page" if p.Range.Text.startswith("References") else "appendix_a_page"
                stats[key] = p.Range.Information(1)   # wdActiveEndAdjustedPageNumber
        doc.Save()
        if pdf_path:
            doc.ExportAsFixedFormat(os.path.abspath(pdf_path), 17, False, 0, 0, 0, 0, 0, True, True, 1, True, True, False)
        doc.Close(False)
        return stats
    finally:
        word.Quit()
        pythoncom.CoUninitialize()


def main():
    make_pdf = "--no-pdf" not in sys.argv
    targets = {
        "d1": (os.path.join(DOCS, "01-system-documentation", f"{PREFIX}_SystemDocumentation"), build_d1),
        "d2": (os.path.join(DOCS, "02-user-manual", f"{PREFIX}_UserManual"), build_d2),
    }
    only = [a for a in sys.argv[1:] if a in targets] or list(targets)
    for key in only:
        base, fn = targets[key]
        fn(base + ".docx")
        print("wrote", base + ".docx")
        stats = word_finish(base + ".docx", base + ".pdf" if make_pdf else None)
        print("  ", stats, "->", base + ".pdf" if make_pdf else "")


if __name__ == "__main__":
    main()
