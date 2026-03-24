"""
Read competition documentation files (ODT, DOCX, PDF).
Extract text content for grading evaluation.
"""
import os


def read_odt(filepath: str) -> str:
    """Extract text from an ODT file using odfpy."""
    try:
        from odf.opendocument import load
        from odf import teletype
    except ImportError:
        return "[Error] odfpy not installed. Run: pip install odfpy"

    if not os.path.exists(filepath):
        return f"[Error] File not found: {filepath}"

    try:
        doc = load(filepath)
        paragraphs = []
        for elem in doc.text.childNodes:
            text = teletype.extractText(elem)
            if text.strip():
                paragraphs.append(text.strip())
        return "\n".join(paragraphs)
    except Exception as e:
        return f"[Error] Failed to read ODT: {e}"


def read_docx(filepath: str) -> str:
    """Extract text from a DOCX file using python-docx."""
    try:
        from docx import Document
    except ImportError:
        return "[Error] python-docx not installed. Run: pip install python-docx"

    if not os.path.exists(filepath):
        return f"[Error] File not found: {filepath}"

    try:
        doc = Document(filepath)
        paragraphs = []
        for para in doc.paragraphs:
            if para.text.strip():
                paragraphs.append(para.text.strip())
        return "\n".join(paragraphs)
    except Exception as e:
        return f"[Error] Failed to read DOCX: {e}"


def read_pdf(filepath: str) -> str:
    """Extract text from a PDF file using PyMuPDF (fitz)."""
    try:
        import fitz  # PyMuPDF
    except ImportError:
        return "[Error] PyMuPDF not installed. Run: pip install PyMuPDF"

    if not os.path.exists(filepath):
        return f"[Error] File not found: {filepath}"

    try:
        doc = fitz.open(filepath)
        text_parts = []
        for page in doc:
            text_parts.append(page.get_text())
        doc.close()
        return "\n".join(text_parts)
    except Exception as e:
        return f"[Error] Failed to read PDF: {e}"


def read_document(filepath: str) -> str:
    """Auto-detect file type and extract text."""
    if not os.path.exists(filepath):
        return f"[Error] File not found: {filepath}"

    ext = os.path.splitext(filepath)[1].lower()
    if ext == ".odt":
        return read_odt(filepath)
    elif ext == ".docx":
        return read_docx(filepath)
    elif ext == ".pdf":
        return read_pdf(filepath)
    elif ext in (".txt", ".md"):
        with open(filepath, "r", encoding="utf-8") as f:
            return f.read()
    else:
        return f"[Info] Unsupported format: {ext}. Supported: .odt, .docx, .pdf, .txt"
