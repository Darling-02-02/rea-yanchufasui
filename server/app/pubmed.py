import re
import xml.etree.ElementTree as ET

import httpx

from . import config

ESEARCH = "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi"
EFETCH = "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/efetch.fcgi"


class PubMedError(RuntimeError):
    pass


def build_term(query: str, years: str = "") -> str:
    term = (query or "").strip()
    if not term:
        return term
    y = (years or "").strip()
    m = re.match(r"^(\d{4})\s*[-–~]\s*(\d{4})$", y)
    if m:
        term = f'({term}) AND ("{m.group(1)}"[Date - Publication] : "{m.group(2)}"[Date - Publication])'
    elif re.match(r"^\d{4}$", y):
        term = f'({term}) AND ("{y}"[Date - Publication])'
    return term


def _text(el) -> str:
    if el is None:
        return ""
    return "".join(el.itertext()).strip()


def parse_pubmed_xml(xml_text: str) -> list[dict]:
    try:
        root = ET.fromstring(xml_text)
    except Exception as e:
        raise PubMedError(f"PubMed XML 解析失败: {e}") from e
    out = []
    for art in root.findall(".//PubmedArticle"):
        pmid = _text(art.find(".//MedlineCitation/PMID"))
        title = _text(art.find(".//Article/ArticleTitle"))
        journal = _text(art.find(".//Article/Journal/Title"))
        year = _text(art.find(".//Article/Journal/JournalIssue/PubDate/Year"))
        if not year:
            year = _text(art.find(".//Article/Journal/JournalIssue/PubDate/MedlineDate"))[:4]
        authors = []
        for a in art.findall(".//Article/AuthorList/Author"):
            last = _text(a.find("LastName"))
            initials = _text(a.find("Initials"))
            if last:
                authors.append((last + " " + initials).strip())
            else:
                coll = _text(a.find("CollectiveName"))
                if coll:
                    authors.append(coll)
        abstract_parts = []
        for ab in art.findall(".//Article/Abstract/AbstractText"):
            label = ab.attrib.get("Label")
            txt = _text(ab)
            if txt:
                abstract_parts.append((label + ": " + txt) if label else txt)
        abstract = "\n".join(abstract_parts).strip()
        doi = ""
        for aid in art.findall(".//ArticleIdList/ArticleId"):
            if aid.attrib.get("IdType") == "doi":
                doi = _text(aid)
                break
        out.append(
            {
                "pmid": pmid,
                "title": title or "(无标题)",
                "authors": ", ".join(authors[:8]) + (" et al." if len(authors) > 8 else ""),
                "journal": journal,
                "year": year,
                "abstract": abstract,
                "doi": doi,
                "url": f"https://pubmed.ncbi.nlm.nih.gov/{pmid}/" if pmid else "",
            }
        )
    return out


def summarize_abstract(abstract: str) -> tuple[str, str, list[str], str]:
    text = re.sub(r"\s+", " ", abstract or "").strip()
    if not text:
        return ("无摘要（仅题录）。", "未提供摘要。", [], "仅题录级证据，不能推断方法或结论。")
    sentences = re.split(r"(?<=[.!?。！？])\s+", text)
    sentences = [s.strip() for s in sentences if len(s.strip()) > 30]
    summary = (sentences[0] if sentences else text)[:500]
    methods = "摘要未单独标注方法段。"
    for s in sentences:
        if re.search(r"\b(method|methods|we |using|performed|analy[sz]ed|collected|sequenc)\b", s, re.I):
            methods = s[:400]
            break
    findings = [s[:300] for s in sentences[1:4]] or [summary]
    boundary = "仅基于 PubMed 摘要；样本量、图表与统计细节需回原文核对，不能把摘要级证据外推为机制结论。"
    return (summary, methods, findings, boundary)


async def search_pubmed(query: str, count: int = 5, years: str = "", mode: str = "精读") -> list[dict]:
    term = build_term(query, years)
    if not term:
        raise PubMedError("检索关键词不能为空")
    count = max(1, min(int(count or 5), 20))
    params_common = {"db": "pubmed", "tool": config.PUBMED_TOOL, "email": config.PUBMED_EMAIL}
    try:
        async with httpx.AsyncClient(timeout=httpx.Timeout(40.0, connect=10.0), follow_redirects=True) as client:
            r = await client.get(
                ESEARCH,
                params={**params_common, "term": term, "retmax": count, "retmode": "json", "sort": "relevance"},
            )
            r.raise_for_status()
            ids = r.json().get("esearchresult", {}).get("idlist", [])
            if not ids:
                return []
            r2 = await client.get(
                EFETCH,
                params={**params_common, "id": ",".join(ids), "retmode": "xml"},
            )
            r2.raise_for_status()
            records = parse_pubmed_xml(r2.text)
    except PubMedError:
        raise
    except Exception as e:
        raise PubMedError(f"PubMed 请求失败: {e}") from e
    by_id = {rec["pmid"]: rec for rec in records}
    ordered = [by_id[i] for i in ids if i in by_id] or records
    for rec in ordered:
        summary, methods, findings, boundary = summarize_abstract(rec["abstract"])
        rec["summary"] = summary
        rec["methods"] = methods
        rec["findings"] = findings
        rec["boundary"] = boundary
        rec["mode"] = mode
    return ordered
