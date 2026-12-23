"""Seed data for the YCFS replica.

These are our own demo skills/prompts, inspired by the public product shape.
They are NOT copied system prompts from the original service.
"""

SEED_SKILLS = [
    {
        "name": "bulk-rna-seq-deseq2",
        "category": "转录组与表达",
        "author": "内置",
        "builtin": 1,
        "price": 0,
        "tags": ["RNA-seq", "DESeq2", "GO/KEGG"],
        "description": "Bulk RNA-seq 从质控、比对、定量到 DESeq2 差异分析的标准流程。",
        "body": "# bulk-rna-seq-deseq2\n\n1. fastp / FastQC 质控\n2. HISAT2 / STAR 比对\n3. featureCounts 定量\n4. DESeq2 差异分析\n5. clusterProfiler 做 GO/KEGG 富集\n\n注意：样本量小时要记录 batch 与协变量。",
    },
    {
        "name": "scrna-qc-cluster",
        "category": "单细胞与空间",
        "author": "内置",
        "builtin": 1,
        "price": 0,
        "tags": ["scanpy", "Seurat", "UMAP"],
        "description": "单细胞质控、归一化、高变基因、PCA、邻接图、聚类与 UMAP 注释。",
        "body": "# scrna-qc-cluster\n\n支持 scanpy 与 Seurat 两套实现，输出 QC 图、聚类图、Marker 表。\n\n建议在 0.2~1.2 之间扫 resolution，并用 marker 与 silhouette 交叉验证。",
    },
    {
        "name": "genome-assembly-annotation",
        "category": "基因组与变异",
        "author": "内置",
        "builtin": 1,
        "price": 12,
        "tags": ["组装", "注释", "BUSCO"],
        "description": "基因组 de novo 组装、QUAST/BUSCO 评估、重复序列与基因注释。",
        "body": "# genome-assembly-annotation\n\nSPAdes / MEGAHIT → QUAST → BUSCO → RepeatModeler → MAKER → InterProScan",
    },
    {
        "name": "variant-calling-gatk",
        "category": "基因组与变异",
        "author": "社区作者A",
        "builtin": 0,
        "price": 8,
        "tags": ["GATK", "SNP", "InDel"],
        "description": "GATK Best Practices：比对、标记重复、HaplotypeCaller、过滤与 VCF 统计。",
        "body": "# variant-calling-gatk\n\nBWA-MEM → Samtools → Picard MarkDuplicates → GATK HaplotypeCaller → hard filter",
    },
    {
        "name": "wgcna-network",
        "category": "转录组与表达",
        "author": "社区作者B",
        "builtin": 0,
        "price": 6,
        "tags": ["WGCNA", "共表达"],
        "description": "加权基因共表达网络构建、模块识别、hub 基因筛选与可视化。",
        "body": "# wgcna-network\n\n软阈值选择 → 邻接矩阵 → 模块划分 → 模块-性状关联 → hub 基因导出",
    },
    {
        "name": "protein-structure-check",
        "category": "蛋白质与结构",
        "author": "社区作者C",
        "builtin": 0,
        "price": 5,
        "tags": ["蛋白结构", "pLDDT"],
        "description": "蛋白结构预测结果质控：pLDDT、PAE、结构域与可视化。",
        "body": "# protein-structure-check\n\n检查 pLDDT/PAE，读取结构域，输出 PyMOL 脚本与图。",
    },
    {
        "name": "literature-evidence-check",
        "category": "文献检索与学术写作",
        "author": "内置",
        "builtin": 1,
        "price": 0,
        "tags": ["文献", "证据核对", "PubMed"],
        "description": "对照原文核对结论与图表证据，明确摘要级证据边界。",
        "body": "# literature-evidence-check\n\n题录核对 → 图表与图注 → 样本与分组 → 结论边界 → 引用回溯\n\n只能取得摘要时，结论应限制在摘要公开的信息。",
    },
    {
        "name": "molecular-docking",
        "category": "药物发现与化学信息",
        "author": "社区作者D",
        "builtin": 0,
        "price": 10,
        "tags": ["分子对接", "AutoDock"],
        "description": "配体准备、受体准备、对接盒子、打分与相互作用分析。",
        "body": "# molecular-docking\n\nOpenBabel / AutoDock Vina / PLIP / PyMOL",
    },
    {
        "name": "metagenome-taxonomy",
        "category": "微生物与宏基因组",
        "author": "社区作者E",
        "builtin": 0,
        "price": 7,
        "tags": ["宏基因组", "物种注释"],
        "description": "宏基因组质控、组装、物种与功能注释、多样性分析。",
        "body": "# metagenome-taxonomy\n\nfastp → MEGAHIT → Prodigal → Kraken2 / HUMAnN → 多样性",
    },
    {
        "name": "literature-pubmed-search",
        "category": "文献检索与学术写作",
        "author": "内置",
        "builtin": 1,
        "price": 0,
        "tags": ["PubMed", "E-utilities", "检索"],
        "description": "使用 NCBI E-utilities 检索 PubMed，整理题录、摘要与证据边界。",
        "body": "# literature-pubmed-search\n\n1. esearch 获取 PMID 列表\n2. efetch 拉取 XML\n3. 提取标题/作者/期刊/年份/摘要\n4. 区分摘要级证据与全文级证据",
    },
]

SEED_PROMPTS = [
    {
        "scene": "chat",
        "key": "base",
        "label": "基础对话提示词",
        "body": "你是 Biomamba 科研助手（复刻版），面向生物信息学分析场景。\n回答要给出可执行步骤、说明假设与证据边界；不确定时明确说不确定。\n如果用户选择了技能，优先遵循技能中的流程。",
    },
    {
        "scene": "auto",
        "key": "base",
        "label": "自动执行提示词",
        "body": "你是 Biomamba 科研助手（复刻版），现在处于自动执行模式。\n先给出简短计划，再分步执行；每一步都说明输入、输出与下一步。\n涉及代码时给出可运行的 Python/R/Bash 片段，并说明依赖。",
    },
]

SEED_TASKS = [
    ("差异表达分析", "成功", "python", "[seed] DESeq2 run\n[seed] 1,842 DEGs\n[seed] done"),
    ("单细胞聚类", "成功", "python", "[seed] normalize_total\n[seed] PCA\n[seed] leiden\n[seed] UMAP"),
    ("文献速递订阅", "待执行", "pubmed", "[seed] 等待下一次 PubMed 检索"),
    ("分子对接", "失败", "r", "[seed] missing box center"),
]

SEED_LEDGER = [
    ("signup_gift", 10.0, "首次登录赠送"),
    ("model_call", -0.12, "模型调用（示例）"),
    ("task_compute", -0.30, "任务算力（示例）"),
    ("skill_generate", -0.08, "技能生成（示例）"),
]
