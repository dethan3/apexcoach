# 跨平台多学科健身知识包（`knowledge_pack`）

> **定位**：平台无关、零代码耦合、支持多博主/多学科增量扩展的纯数据知识资产包。所有文件严格采用 **`UTF-8`（无 BOM）+ `LF` 换行 + POSIX 相对路径**，可直接同步至 WSL/Linux 开发环境导入 SQLite 或 PostgreSQL（`pgvector`），也可直接用 Obsidian / Markdown 阅读器精读。

---

## 一、当前资产总览（2 个数据来源，共 **128 条** 干货视频）

- **1 号源 `douyin_tanchengyi`（谭成义 · 抖音）**：122 条（2025-09-19 ～ 2026-12-16）
- **2 号源 `bilibili_tanchengyi`（谭成义 · B站独有与持续增量）**：6 条（2025-10-25 ～ 2026-12-23，已与抖音 122 条做双维去重并过滤纯 BGM/生活 vlog）

| 资产层级 | 路径 | 规模统计 | 用途 |
| :--- | :--- | :--- | :--- |
| **配置与契约** | `config/`、`schema/` | 4 份规范文件 | 多源注册表、可扩展学科树、JSON Schema 与通用 SQL DDL |
| **01 原始精校字幕** | `sources/*/01_subtitles/` | **128 份**（70,511 句） | 秒级时间戳原始底账，保留完整回溯能力 |
| **02 高质量纯文本文章** | `sources/*/02_articles/` | **128 篇**（583,883 字） | 去口水噪声、逻辑分章、保留时间锚点的流畅文章 |
| **03 语义段落切片** | `sources/*/03_chunks.jsonl` | **878 条**（852 + 26） | 300～600 字语义块，供未来向量检索与 BM25 全文检索直接入库 |
| **04 卡片与原子观点** | `sources/*/04_cards_and_claims.jsonl` | **234 张卡片 + 499 条观点** | 结构化实体 + 带适用前提（`applicable_context`）的原子观点，支持多源冲突治理 |
| **权威实体库与词典** | `canonical/entities/`、`canonical/concepts.json` | **5 类实体 + 2,563 个概念** | 动作(113)、诊断(33)、计划(24)、营养(22)、理念(42) |
| **专题权威知识手册** | `canonical/books/` | **8 本手册**（194,939 字） | 跨期合并去重、标注 2025→2026 演进、附内联视频时间戳溯源 |

**卡片跨学科分布**：`hypertrophy` (123) · `rehab` (63) · `nutrition` (30) · `recovery` (16) · `performance` (2)

---

## 二、8 本专题知识手册直达索引

| 手册名称 | 篇幅 |
| :--- | :---: |
| [分化设计与周期排课手册](canonical/books/01_分化设计与周期排课手册.md) | 21,150 字 |
| [胸部训练与卧推精讲手册](canonical/books/02_胸部训练与卧推精讲手册.md) | 24,847 字 |
| [背部焚诀与划船下拉手册](canonical/books/03_背部焚诀与划船下拉手册.md) | 31,524 字 |
| [肩部刻画与关节防伤手册](canonical/books/04_肩部刻画与关节防伤手册.md) | 21,374 字 |
| [腿臀核心与下肢力学手册](canonical/books/05_腿臀核心与下肢力学手册.md) | 25,611 字 |
| [手臂二三头专项手册](canonical/books/06_手臂二三头专项手册.md) | 20,255 字 |
| [减脂增肌营养与补剂手册](canonical/books/07_减脂增肌营养与补剂手册.md) | 28,965 字 |
| [自然健美底层理念与疲劳管理手册](canonical/books/08_自然健美底层理念与疲劳管理手册.md) | 21,213 字 |

---

## 三、同步至 WSL / Linux 项目开发

在 WSL 终端中执行一行命令即可同步到原生 Linux 文件系统（避免在 `/mnt/d` 直接跑数据库带来的 I/O 与锁问题）：

```bash
mkdir -p ~/projects/fitness-coach/data
rsync -av --delete /mnt/d/yiwei/project/tcy/knowledge_pack/ ~/projects/fitness-coach/data/
```

数据库建表契约见 [sql_schema_common.sql](schema/sql_schema_common.sql)（同时兼容本地 SQLite 3 与云端 PostgreSQL + `pgvector`），JSON 校验规则见 [data_schemas.json](schema/data_schemas.json)。

---

## 四、后续增量扩充新博主 / 新学科指南

当你需要新增**营养学、运动康复、运动表现增强**等新账号或文献时，原有源目录完全不动：
1. 在 [sources.yaml](config/sources.yaml) 新增一条 `source_id` 配置（注明 `platform`、`primary_domains`、`evidence_tier`）；
2. 如新增全新学科，在 [taxonomy.yaml](config/taxonomy.yaml) 追加一行域定义（零改表结构）；
3. 将新源的产物放入 `sources/<new_source_id>/`（沿用 `01_subtitles/`、`02_articles/`、`03_chunks.jsonl`、`04_cards_and_claims.jsonl` 同构格式）；
4. 重新合并更新 `canonical/` 下的 `concepts.json`、`entities/*.jsonl` 与专题手册即可。
