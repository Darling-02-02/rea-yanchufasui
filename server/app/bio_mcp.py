"""Bioinformatics MCP server (stdio, JSON-RPC 2.0).

Run as ``python -m app.bio_mcp`` (development) or ``ycfs-backend.exe --mcp-bio``
(frozen). Exposes a set of read-only bioinformatics tools over the Model Context
Protocol so agents and the workbench itself can call them.
"""

import asyncio
import json
import re
import sys
from typing import Any

import httpx

if __package__:
    from . import config, pubmed
else:  # allow `python app/bio_mcp.py` from an agent MCP config
    sys.path.insert(0, str(__import__("pathlib").Path(__file__).resolve().parent.parent))
    from app import config, pubmed

PROTOCOL_VERSION = "2024-11-05"
SERVER_NAME = "bioinfo"
SERVER_VERSION = "0.1.0"

_HTTP: httpx.AsyncClient | None = None


async def _http() -> httpx.AsyncClient:
    global _HTTP
    if _HTTP is None:
        _HTTP = httpx.AsyncClient(
            timeout=httpx.Timeout(30.0, connect=10.0),
            follow_redirects=True,
            headers={"User-Agent": f"{config.PUBMED_TOOL}/0.1 (bioinformatics workbench)"},
        )
    return _HTTP


def _clip(text: Any, limit: int = 800) -> str:
    s = "" if text is None else str(text)
    return s if len(s) <= limit else s[:limit] + "…"


async def _get_json(url: str, params: dict | None = None, headers: dict | None = None) -> Any:
    client = await _http()
    r = await client.get(url, params=params, headers=headers)
    r.raise_for_status()
    return r.json()


async def _get_text(url: str, params: dict | None = None) -> str:
    client = await _http()
    r = await client.get(url, params=params)
    r.raise_for_status()
    return r.text


# ---------------------------------------------------------------------------
# tool implementations
# ---------------------------------------------------------------------------
async def tool_pubmed_search(args: dict) -> dict:
    query = str(args.get("query", "")).strip()
    retmax = max(1, min(int(args.get("retmax", 5)), 20))
    years = str(args.get("years", "")).strip()
    rows = await pubmed.search_pubmed(query, count=retmax, years=years)
    return {
        "query": query,
        "count": len(rows),
        "results": [
            {
                "pmid": r["pmid"],
                "title": r["title"],
                "journal": r["journal"],
                "year": r["year"],
                "authors": r["authors"],
                "doi": r["doi"],
                "url": r["url"],
                "summary": _clip(r.get("summary"), 500),
            }
            for r in rows
        ],
    }


async def tool_pubmed_abstract(args: dict) -> dict:
    pmid = str(args.get("pmid", "")).strip()
    if not pmid.isdigit():
        raise ValueError("pmid 必须是数字")
    client = await _http()
    r = await client.get(
        pubmed.EFETCH,
        params={
            "db": "pubmed",
            "id": pmid,
            "retmode": "xml",
            "tool": config.PUBMED_TOOL,
            "email": config.PUBMED_EMAIL,
        },
    )
    r.raise_for_status()
    records = pubmed.parse_pubmed_xml(r.text)
    if not records:
        return {"pmid": pmid, "found": False}
    rec = records[0]
    return {"pmid": pmid, "found": True, **rec}


async def tool_geo_search(args: dict) -> dict:
    query = str(args.get("query", "")).strip()
    retmax = max(1, min(int(args.get("retmax", 3)), 10))
    params = {"db": "gds", "term": query, "retmax": retmax, "retmode": "json", "tool": config.PUBMED_TOOL, "email": config.PUBMED_EMAIL}
    client = await _http()
    r = await client.get("https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi", params=params)
    r.raise_for_status()
    ids = r.json().get("esearchresult", {}).get("idlist", [])
    if not ids:
        return {"query": query, "count": 0, "results": []}
    r2 = await client.get(
        "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi",
        params={"db": "gds", "id": ",".join(ids), "retmode": "json", "tool": config.PUBMED_TOOL, "email": config.PUBMED_EMAIL},
    )
    r2.raise_for_status()
    result = r2.json().get("result", {})
    rows = []
    for uid in ids:
        item = result.get(uid, {})
        rows.append(
            {
                "uid": uid,
                "accession": item.get("accession", ""),
                "title": item.get("title", ""),
                "summary": _clip(item.get("summary", ""), 500),
                "taxon": item.get("taxon", ""),
                "gdsType": item.get("gdstype", ""),
                "samples": item.get("n_samples"),
                "url": item.get("ftp_link") or f"https://www.ncbi.nlm.nih.gov/geo/query/acc.cgi?acc={item.get('accession', '')}",
            }
        )
    return {"query": query, "count": len(rows), "results": rows}


async def tool_ensembl_lookup(args: dict) -> dict:
    symbol = str(args.get("symbol", "")).strip()
    species = str(args.get("species", "homo_sapiens")).strip() or "homo_sapiens"
    data = await _get_json(
        f"https://rest.ensembl.org/lookup/symbol/{species}/{symbol}",
        params={"content-type": "application/json", "expand": 1},
    )
    transcripts = data.get("Transcript") or []
    return {
        "id": data.get("id"),
        "display_name": data.get("display_name"),
        "description": _clip(data.get("description"), 400),
        "biotype": data.get("biotype"),
        "species": data.get("species"),
        "chromosome": data.get("seq_region_name"),
        "start": data.get("start"),
        "end": data.get("end"),
        "strand": data.get("strand"),
        "assembly": data.get("assembly_name"),
        "transcripts": len(transcripts),
        "canonical_transcript": data.get("canonical_transcript"),
    }


async def tool_mygene_query(args: dict) -> dict:
    q = str(args.get("q", "")).strip()
    species = str(args.get("species", "human")).strip() or "human"
    size = max(1, min(int(args.get("size", 3)), 10))
    data = await _get_json(
        "https://mygene.info/v3/query",
        params={
            "q": q,
            "species": species,
            "size": size,
            "fields": "symbol,name,entrezgene,alias,summary,genomic_pos,ensembl.gene,type_of_gene",
        },
    )
    hits = []
    for h in data.get("hits", []):
        ens = h.get("ensembl")
        if isinstance(ens, list):
            ens_ids = [x.get("gene") for x in ens if isinstance(x, dict) and x.get("gene")]
        elif isinstance(ens, dict):
            ens_ids = [ens.get("gene")]
        else:
            ens_ids = []
        hits.append(
            {
                "id": h.get("_id"),
                "symbol": h.get("symbol"),
                "name": h.get("name"),
                "entrezgene": h.get("entrezgene"),
                "ensembl": ens_ids[:3],
                "type": h.get("type_of_gene"),
                "summary": _clip(h.get("summary"), 600),
                "score": h.get("_score"),
            }
        )
    return {"query": q, "count": len(hits), "results": hits}


async def tool_uniprot_search(args: dict) -> dict:
    query = str(args.get("query", "")).strip()
    size = max(1, min(int(args.get("size", 3)), 10))
    data = await _get_json(
        "https://rest.uniprot.org/uniprotkb/search",
        params={"query": query, "size": size, "format": "json", "fields": "accession,id,protein_name,gene_names,organism_name,length"},
    )
    rows = []
    for r in data.get("results", []):
        rows.append(
            {
                "accession": r.get("primaryAccession"),
                "id": r.get("uniProtkbId"),
                "protein_name": _clip(((r.get("proteinDescription") or {}).get("recommendedName") or {}).get("fullName", {}).get("value"), 200),
                "genes": [g.get("geneName", {}).get("value") for g in (r.get("genes") or []) if g.get("geneName")],
                "organism": (r.get("organism") or {}).get("scientificName"),
                "length": (r.get("sequence") or {}).get("length"),
            }
        )
    return {"query": query, "count": len(rows), "results": rows}


async def tool_uniprot_entry(args: dict) -> dict:
    acc = str(args.get("accession", "")).strip()
    data = await _get_json(f"https://rest.uniprot.org/uniprotkb/{acc}.json")
    comments = []
    for c in data.get("comments", []):
        if c.get("commentType") == "FUNCTION":
            for t in c.get("texts", []):
                comments.append(_clip(t.get("value"), 600))
    return {
        "accession": data.get("primaryAccession"),
        "id": data.get("uniProtkbId"),
        "protein_name": _clip(((data.get("proteinDescription") or {}).get("recommendedName") or {}).get("fullName", {}).get("value"), 200),
        "genes": [g.get("geneName", {}).get("value") for g in (data.get("genes") or []) if g.get("geneName")],
        "organism": (data.get("organism") or {}).get("scientificName"),
        "length": (data.get("sequence") or {}).get("length"),
        "function": comments[:2],
        "subcellular": [
            x.get("location", {}).get("value")
            for c in data.get("comments", [])
            if c.get("commentType") == "SUBCELLULAR LOCATION"
            for x in c.get("subcellularLocations", [])
        ][:4],
        "keywords": [k.get("name") for k in data.get("keywords", [])][:10],
    }


async def tool_pdb_entry(args: dict) -> dict:
    pdb_id = str(args.get("pdb_id", "")).strip().upper()
    data = await _get_json(f"https://data.rcsb.org/rest/v1/core/entry/{pdb_id}")
    info = data.get("rcsb_entry_info") or {}
    return {
        "pdb_id": pdb_id,
        "title": (data.get("struct") or {}).get("title"),
        "method": info.get("experimental_method"),
        "resolution": info.get("resolution_combined"),
        "deposited": (data.get("rcsb_accession_info") or {}).get("deposit_date"),
        "released": (data.get("rcsb_accession_info") or {}).get("initial_release_date"),
        "polymer_entities": info.get("polymer_entity_count"),
        "chains": info.get("deposited_polymer_entity_instance_count"),
        "url": f"https://www.rcsb.org/structure/{pdb_id}",
    }


async def tool_pdb_search(args: dict) -> dict:
    query = str(args.get("query", "")).strip()
    rows = max(1, min(int(args.get("rows", 3)), 10))
    client = await _http()
    r = await client.post(
        "https://search.rcsb.org/rcsbsearch/v2/query",
        json={
            "query": {"type": "terminal", "service": "full_text", "parameters": {"value": query}},
            "return_type": "entry",
            "request_options": {"paginate": {"start": 0, "rows": rows}},
        },
    )
    r.raise_for_status()
    if not r.text.strip():
        return {"query": query, "total": 0, "results": []}
    payload = r.json()
    ids = [x.get("identifier") for x in payload.get("result_set", [])][:rows]
    entries = []
    for pid in ids:
        try:
            entries.append(await tool_pdb_entry({"pdb_id": pid}))
        except Exception:
            entries.append({"pdb_id": pid})
    return {"query": query, "total": payload.get("total_count", len(ids)), "results": entries}


async def tool_alphafold_prediction(args: dict) -> dict:
    acc = str(args.get("uniprot_id", "")).strip()
    data = await _get_json(f"https://alphafold.ebi.ac.uk/api/prediction/{acc}")
    if not data:
        return {"uniprot_id": acc, "found": False}
    d = data[0]
    return {
        "uniprot_id": acc,
        "found": True,
        "entry_id": d.get("entryId"),
        "gene": d.get("gene"),
        "protein": d.get("uniprotDescription"),
        "organism": d.get("organismScientificName"),
        "pLDDT": d.get("globalMetricValue"),
        "pdb_url": d.get("pdbUrl"),
        "pae_image_url": d.get("paeImageUrl"),
        "version": d.get("latestVersion"),
    }


async def tool_kegg_find(args: dict) -> dict:
    query = str(args.get("query", "")).strip()
    kind = str(args.get("kind", "genes")).strip() or "genes"
    allowed = {"genes", "pathway", "compound", "disease", "drug", "ko", "genome", "module", "enzyme"}
    if kind not in allowed:
        raise ValueError(f"kind 必须是 {sorted(allowed)} 之一")
    text = await _get_text(f"https://rest.kegg.jp/find/{kind}/{query}")
    rows = []
    for line in text.splitlines():
        if "\t" not in line:
            continue
        kid, desc = line.split("\t", 1)
        rows.append({"id": kid, "description": _clip(desc, 300)})
        if len(rows) >= 20:
            break
    return {"query": query, "kind": kind, "count": len(rows), "results": rows}


async def tool_reactome_search(args: dict) -> dict:
    query = str(args.get("query", "")).strip()
    species = str(args.get("species", "Homo sapiens")).strip() or "Homo sapiens"
    rows = max(1, min(int(args.get("rows", 5)), 20))
    data = await _get_json(
        "https://reactome.org/ContentService/search/query",
        params={"query": query, "species": species, "cluster": "true"},
    )
    out = []
    for group in data.get("results", []):
        for e in (group.get("entries") or [])[:rows]:
            out.append(
                {
                    "type": group.get("typeName"),
                    "id": e.get("stId") or e.get("dbId"),
                    "name": re.sub(r"<[^>]+>", "", str(e.get("name") or "")).strip(),
                    "species": e.get("species"),
                    "url": f"https://reactome.org/content/detail/{e.get('stId')}" if e.get("stId") else "",
                }
            )
            if len(out) >= rows:
                break
        if len(out) >= rows:
            break
    return {"query": query, "count": len(out), "results": out}


async def tool_string_network(args: dict) -> dict:
    protein = str(args.get("protein", "")).strip()
    species = int(args.get("species", 9606))
    limit = max(1, min(int(args.get("limit", 8)), 20))
    data = await _get_json(
        "https://string-db.org/api/json/network",
        params={"identifiers": protein, "species": species},
    )
    rows = [
        {
            "preferredName_A": x.get("preferredName_A"),
            "preferredName_B": x.get("preferredName_B"),
            "score": round(float(x.get("score") or 0), 3),
        }
        for x in data
    ]
    rows.sort(key=lambda x: -x["score"])
    return {"protein": protein, "species": species, "count": len(rows), "results": rows[:limit]}


async def tool_gprofiler_enrichment(args: dict) -> dict:
    genes = args.get("genes") or []
    if isinstance(genes, str):
        genes = [g.strip() for g in genes.replace(";", ",").replace("\n", ",").split(",") if g.strip()]
    genes = [str(g) for g in genes][:300]
    if not genes:
        raise ValueError("genes 不能为空")
    organism = str(args.get("organism", "hsapiens")).strip() or "hsapiens"
    sources = args.get("sources") or ["GO:BP"]
    if isinstance(sources, str):
        sources = [s.strip() for s in sources.split(",") if s.strip()]
    threshold = float(args.get("threshold", 0.05))
    client = await _http()
    r = await client.post(
        "https://biit.cs.ut.ee/gprofiler/api/gost/profile/",
        json={"organism": organism, "query": genes, "sources": sources, "user_threshold": threshold},
    )
    r.raise_for_status()
    rows = []
    for x in r.json().get("result", [])[:12]:
        rows.append(
            {
                "source": x.get("source"),
                "term_id": x.get("native") or x.get("term_id"),
                "name": x.get("name"),
                "p_value": x.get("p_value"),
                "significant": x.get("significant"),
                "intersection_size": x.get("intersection_size"),
                "query_size": x.get("query_size"),
                "term_size": x.get("term_size"),
                "intersections": (x.get("intersections") or [])[:10],
            }
        )
    return {"organism": organism, "genes": genes[:20], "sources": sources, "count": len(rows), "results": rows}


async def tool_clinicaltrials_search(args: dict) -> dict:
    term = str(args.get("term", "")).strip()
    page_size = max(1, min(int(args.get("page_size", 3)), 10))
    data = await _get_json(
        "https://clinicaltrials.gov/api/v2/studies",
        params={"query.term": term, "pageSize": page_size, "fields": "NCTId,BriefTitle,OverallStatus,Condition,BriefSummary,StartDate,LeadSponsorName"},
    )
    rows = []
    for s in data.get("studies", []):
        p = s.get("protocolSection") or {}
        ident = p.get("identificationModule") or {}
        status = p.get("statusModule") or {}
        cond = p.get("conditionsModule") or {}
        desc = p.get("descriptionModule") or {}
        rows.append(
            {
                "nct_id": ident.get("nctId"),
                "title": ident.get("briefTitle"),
                "status": status.get("overallStatus"),
                "conditions": cond.get("conditions", []),
                "start": (status.get("startDateStruct") or {}).get("date"),
                "sponsor": (p.get("sponsorCollaboratorsModule") or {}).get("leadSponsor", {}).get("name"),
                "summary": _clip(desc.get("briefSummary"), 400),
                "url": f"https://clinicaltrials.gov/study/{ident.get('nctId')}",
            }
        )
    return {"term": term, "count": len(rows), "total": data.get("totalCount"), "results": rows}


async def tool_europepmc_search(args: dict) -> dict:
    query = str(args.get("query", "")).strip()
    limit = max(1, min(int(args.get("limit", 5)), 20))
    data = await _get_json(
        "https://www.ebi.ac.uk/europepmc/webservices/rest/search",
        params={"query": query, "format": "json", "pageSize": limit, "resultType": "lite"},
    )
    rows = []
    for r in (data.get("resultList") or {}).get("result", []):
        rows.append(
            {
                "id": r.get("id"),
                "source": r.get("source"),
                "pmid": r.get("pmid"),
                "doi": r.get("doi"),
                "title": r.get("title"),
                "authors": r.get("authorString"),
                "journal": r.get("journalTitle"),
                "year": r.get("pubYear"),
                "url": f"https://europepmc.org/article/{r.get('source', 'MED')}/{r.get('id', '')}",
            }
        )
    return {"query": query, "hitCount": data.get("hitCount"), "count": len(rows), "results": rows}


async def tool_interpro_protein(args: dict) -> dict:
    acc = str(args.get("uniprot_id", "")).strip()
    data = await _get_json(
        f"https://www.ebi.ac.uk/interpro/api/entry/interpro/protein/uniprot/{acc}",
        headers={"Accept": "application/json"},
    )
    rows = []
    for r in data.get("results", [])[:15]:
        md = r.get("metadata") or {}
        rows.append(
            {
                "accession": md.get("accession"),
                "name": md.get("name"),
                "type": md.get("type"),
                "member_databases": list((md.get("member_databases") or {}).keys()),
                "url": f"https://www.ebi.ac.uk/interpro/entry/InterPro/{md.get('accession')}/",
            }
        )
    return {"uniprot_id": acc, "count": data.get("count", len(rows)), "results": rows}


TOOLS: list[dict] = [
    {
        "name": "pubmed_search",
        "description": "Search PubMed via NCBI E-utilities and return titles, journals, years, authors, DOIs and short summaries.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "query": {"type": "string", "description": "PubMed query, e.g. 'TP53 CRISPR'"},
                "retmax": {"type": "integer", "description": "Number of records (1-20)", "default": 5},
                "years": {"type": "string", "description": "Optional year or range, e.g. '2020-2025'"},
            },
            "required": ["query"],
        },
        "handler": tool_pubmed_search,
    },
    {
        "name": "pubmed_abstract",
        "description": "Fetch the full PubMed record and abstract for one PMID.",
        "inputSchema": {
            "type": "object",
            "properties": {"pmid": {"type": "string", "description": "PubMed ID"}},
            "required": ["pmid"],
        },
        "handler": tool_pubmed_abstract,
    },
    {
        "name": "geo_search",
        "description": "Search NCBI GEO DataSets and return GSE accession, title, summary, organism and sample count.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "query": {"type": "string", "description": "GEO query, e.g. 'breast cancer RNA-seq'"},
                "retmax": {"type": "integer", "description": "Number of datasets (1-10)", "default": 3},
            },
            "required": ["query"],
        },
        "handler": tool_geo_search,
    },
    {
        "name": "ensembl_lookup",
        "description": "Look up a gene by symbol in Ensembl (id, location, biotype, transcripts).",
        "inputSchema": {
            "type": "object",
            "properties": {
                "symbol": {"type": "string", "description": "Gene symbol, e.g. TP53"},
                "species": {"type": "string", "description": "Ensembl species, e.g. homo_sapiens", "default": "homo_sapiens"},
            },
            "required": ["symbol"],
        },
        "handler": tool_ensembl_lookup,
    },
    {
        "name": "mygene_query",
        "description": "Query MyGene.info for gene annotation (symbol, Entrez, Ensembl, summary).",
        "inputSchema": {
            "type": "object",
            "properties": {
                "q": {"type": "string", "description": "Query, e.g. 'symbol:TP53' or 'TP53'"},
                "species": {"type": "string", "default": "human"},
                "size": {"type": "integer", "default": 3},
            },
            "required": ["q"],
        },
        "handler": tool_mygene_query,
    },
    {
        "name": "uniprot_search",
        "description": "Search UniProtKB for proteins and return accession, name, gene, organism and length.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "query": {"type": "string", "description": "UniProt query, e.g. 'TP53 AND organism_id:9606'"},
                "size": {"type": "integer", "default": 3},
            },
            "required": ["query"],
        },
        "handler": tool_uniprot_search,
    },
    {
        "name": "uniprot_entry",
        "description": "Fetch a UniProtKB entry (function, subcellular location, keywords) by accession.",
        "inputSchema": {
            "type": "object",
            "properties": {"accession": {"type": "string", "description": "UniProt accession, e.g. P04637"}},
            "required": ["accession"],
        },
        "handler": tool_uniprot_entry,
    },
    {
        "name": "pdb_search",
        "description": "Full-text search RCSB PDB structures.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "query": {"type": "string", "description": "Structure search, e.g. 'p53 DNA binding'"},
                "rows": {"type": "integer", "default": 3},
            },
            "required": ["query"],
        },
        "handler": tool_pdb_search,
    },
    {
        "name": "pdb_entry",
        "description": "Fetch metadata for a PDB entry (title, method, resolution, release date, chains).",
        "inputSchema": {
            "type": "object",
            "properties": {"pdb_id": {"type": "string", "description": "PDB ID, e.g. 1TUP"}},
            "required": ["pdb_id"],
        },
        "handler": tool_pdb_entry,
    },
    {
        "name": "alphafold_prediction",
        "description": "Fetch AlphaFold DB prediction metadata (pLDDT, PDB/PAE URLs) for a UniProt accession.",
        "inputSchema": {
            "type": "object",
            "properties": {"uniprot_id": {"type": "string", "description": "UniProt accession, e.g. P04637"}},
            "required": ["uniprot_id"],
        },
        "handler": tool_alphafold_prediction,
    },
    {
        "name": "kegg_find",
        "description": "Search KEGG (genes, pathway, compound, disease, drug, ko, genome, module, enzyme).",
        "inputSchema": {
            "type": "object",
            "properties": {
                "query": {"type": "string", "description": "KEGG query, e.g. TP53 or hsa04115"},
                "kind": {"type": "string", "default": "genes"},
            },
            "required": ["query"],
        },
        "handler": tool_kegg_find,
    },
    {
        "name": "reactome_search",
        "description": "Search Reactome pathways and reactions.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "query": {"type": "string", "description": "Pathway query, e.g. TP53"},
                "species": {"type": "string", "default": "Homo sapiens"},
                "rows": {"type": "integer", "default": 5},
            },
            "required": ["query"],
        },
        "handler": tool_reactome_search,
    },
    {
        "name": "string_network",
        "description": "Fetch STRING protein-protein interaction partners and confidence scores.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "protein": {"type": "string", "description": "Protein/gene symbol, e.g. TP53"},
                "species": {"type": "integer", "default": 9606},
                "limit": {"type": "integer", "default": 8},
            },
            "required": ["protein"],
        },
        "handler": tool_string_network,
    },
    {
        "name": "gprofiler_enrichment",
        "description": "Run g:Profiler enrichment for a gene list (GO:BP, GO:MF, GO:CC, KEGG, REAC, etc.).",
        "inputSchema": {
            "type": "object",
            "properties": {
                "genes": {"type": "array", "items": {"type": "string"}, "description": "Gene symbols"},
                "organism": {"type": "string", "default": "hsapiens"},
                "sources": {"type": "array", "items": {"type": "string"}, "default": ["GO:BP"]},
                "threshold": {"type": "number", "default": 0.05},
            },
            "required": ["genes"],
        },
        "handler": tool_gprofiler_enrichment,
    },
    {
        "name": "clinicaltrials_search",
        "description": "Search ClinicalTrials.gov v2 studies.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "term": {"type": "string", "description": "Search term, e.g. 'CRISPR cancer'"},
                "page_size": {"type": "integer", "default": 3},
            },
            "required": ["term"],
        },
        "handler": tool_clinicaltrials_search,
    },
    {
        "name": "europepmc_search",
        "description": "Search Europe PMC (papers and preprints) with PMID/DOI/year metadata.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "query": {"type": "string", "description": "Europe PMC query"},
                "limit": {"type": "integer", "default": 5},
            },
            "required": ["query"],
        },
        "handler": tool_europepmc_search,
    },
    {
        "name": "interpro_protein",
        "description": "List InterPro domains for a UniProt protein.",
        "inputSchema": {
            "type": "object",
            "properties": {"uniprot_id": {"type": "string", "description": "UniProt accession, e.g. P04637"}},
            "required": ["uniprot_id"],
        },
        "handler": tool_interpro_protein,
    },
]

TOOL_MAP = {t["name"]: t for t in TOOLS}


# ---------------------------------------------------------------------------
# JSON-RPC / MCP plumbing
# ---------------------------------------------------------------------------
def _result(req_id, result):
    return {"jsonrpc": "2.0", "id": req_id, "result": result}


def _error(req_id, code, message):
    return {"jsonrpc": "2.0", "id": req_id, "error": {"code": code, "message": message}}


async def handle_request(msg: dict) -> dict | None:
    method = msg.get("method", "")
    req_id = msg.get("id")
    params = msg.get("params") or {}
    if method == "initialize":
        return _result(
            req_id,
            {
                "protocolVersion": params.get("protocolVersion") or PROTOCOL_VERSION,
                "capabilities": {"tools": {"listChanged": False}},
                "serverInfo": {"name": SERVER_NAME, "version": SERVER_VERSION},
                "instructions": "Read-only bioinformatics tools: PubMed, GEO, Ensembl, MyGene, UniProt, PDB, AlphaFold, KEGG, Reactome, STRING, g:Profiler, ClinicalTrials, Europe PMC, InterPro.",
            },
        )
    if method in ("notifications/initialized", "notifications/cancelled"):
        return None
    if method == "ping":
        return _result(req_id, {})
    if method == "tools/list":
        return _result(req_id, {"tools": [{"name": t["name"], "description": t["description"], "inputSchema": t["inputSchema"]} for t in TOOLS]})
    if method == "tools/call":
        name = params.get("name", "")
        args = params.get("arguments") or {}
        spec = TOOL_MAP.get(name)
        if not spec:
            return _result(req_id, {"content": [{"type": "text", "text": f"Unknown tool: {name}"}], "isError": True})
        try:
            data = await spec["handler"](args)
            text = json.dumps(data, ensure_ascii=False, indent=2)
            return _result(req_id, {"content": [{"type": "text", "text": text}], "isError": False})
        except Exception as e:
            return _result(req_id, {"content": [{"type": "text", "text": f"Tool {name} failed: {e}"}], "isError": True})
    if req_id is None:
        return None
    return _error(req_id, -32601, f"Method not found: {method}")


async def serve() -> None:
    if hasattr(sys.stdin, "reconfigure"):
        sys.stdin.reconfigure(encoding="utf-8", errors="replace")
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    global _HTTP
    try:
        while True:
            line = await asyncio.to_thread(sys.stdin.readline)
            if not line:
                break
            line = line.strip()
            if not line:
                continue
            try:
                msg = json.loads(line)
            except Exception:
                continue
            response = await handle_request(msg)
            if response is not None:
                sys.stdout.write(json.dumps(response, ensure_ascii=False) + "\n")
                sys.stdout.flush()
    finally:
        if _HTTP is not None:
            await _HTTP.aclose()


def main() -> None:
    asyncio.run(serve())


if __name__ == "__main__":
    main()
