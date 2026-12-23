import type { HybridRetriever } from '@apexcoach/coach-core';
import { CITATION_TAG_REGEX } from '@apexcoach/shared';

export interface BenchmarkCase {
  id: string;
  query: string;
  expectedDomain: string;
  expectedKeywords: string[];
  description: string;
}

export const RETRIEVAL_BENCHMARK_CASES: BenchmarkCase[] = [
  {
    id: 'hyp-01',
    query: '自然健美新手三分化训练计划怎么安排一周几练',
    expectedDomain: 'hypertrophy',
    expectedKeywords: ['三分化', '推', '拉', '下肢'],
    description: '三分化训练计划与频率',
  },
  {
    id: 'hyp-02',
    query: '杠铃卧推怎么做才能发力感更好胸肌募集更强',
    expectedDomain: 'hypertrophy',
    expectedKeywords: ['卧推', '胸', '杠铃'],
    description: '卧推教学与动作细节',
  },
  {
    id: 'hyp-03',
    query: '背阔肌下拉和划船找不到发力感总是斜方肌和二头代偿',
    expectedDomain: 'hypertrophy',
    expectedKeywords: ['背阔肌', '下拉', '划船'],
    description: '背部发力与代偿诊断',
  },
  {
    id: 'hyp-04',
    query: '哑铃侧平举怎么练三角肌中束才不耸肩',
    expectedDomain: 'hypertrophy',
    expectedKeywords: ['侧平举', '中束', '三角肌'],
    description: '肩部中束孤立训练',
  },
  {
    id: 'hyp-05',
    query: '保加利亚蹲和罗马尼亚硬拉怎么练臀腿',
    expectedDomain: 'hypertrophy',
    expectedKeywords: ['保加利亚蹲', '硬拉', '髋'],
    description: '下肢腿臀动作教学',
  },
  {
    id: 'hyp-06',
    query: '手臂肱肌怎么练能显大有线条刻度',
    expectedDomain: 'hypertrophy',
    expectedKeywords: ['肱肌', '弯举', '前屈'],
    description: '手臂肱肌专项训练',
  },
  {
    id: 'nut-01',
    query: '男生减脂期每天碳水蛋白质脂肪怎么算三餐怎么吃',
    expectedDomain: 'nutrition',
    expectedKeywords: ['减脂', '碳水', '蛋白'],
    description: '减脂饮食与宏量配比',
  },
  {
    id: 'nut-02',
    query: '一水肌酸每天吃几克需要冲击期吗减脂期能吃吗',
    expectedDomain: 'nutrition',
    expectedKeywords: ['肌酸', '冲击期', '减脂'],
    description: '肌酸剂量与减脂期适用性',
  },
  {
    id: 'nut-03',
    query: '减脂期每天喝多少水钠盐怎么控制晚上几点停水',
    expectedDomain: 'nutrition',
    expectedKeywords: ['饮水', '钠', '八点'],
    description: '饮水钠盐与晚间睡眠保护',
  },
  {
    id: 'nut-04',
    query: '休息日碳水怎么调整可以吃放纵餐吗',
    expectedDomain: 'nutrition',
    expectedKeywords: ['休息日', '碳水', '放纵'],
    description: '休息日与放纵餐策略',
  },
  {
    id: 'reh-01',
    query: '卧推肩膀前侧痛肩峰撞击弹响怎么热身改善',
    expectedDomain: 'rehab',
    expectedKeywords: ['肩', '热身', '肩胛'],
    description: '卧推肩痛与防伤热身',
  },
  {
    id: 'reh-02',
    query: '推肩肩关节不舒服冈上肌怎么激活',
    expectedDomain: 'rehab',
    expectedKeywords: ['肩', '激活', '弹力带'],
    description: '推肩关节不适与激活',
  },
  {
    id: 'reh-03',
    query: '深蹲足背屈受限脚踝活动度不够怎么办',
    expectedDomain: 'rehab',
    expectedKeywords: ['深蹲', '足背屈', '髋'],
    description: '下肢活动度受限诊断',
  },
  {
    id: 'rec-01',
    query: '怎么通过晨脉握力和睡眠HRV判断神经疲劳需要插休',
    expectedDomain: 'recovery',
    expectedKeywords: ['晨脉', '握力', '疲劳'],
    description: '客观疲劳监测与插休决策',
  },
  {
    id: 'rec-02',
    query: '练腿容易低血糖头晕氮泵什么时候喝合适',
    expectedDomain: 'nutrition',
    expectedKeywords: ['低血糖', '氮泵', '运动饮料'],
    description: '高消耗下肢训练血糖与氮泵时机',
  },
  {
    id: 'bili-01',
    query: '根据能力怎么选择深蹲模式泽奇蹲颈前深蹲足弓外八',
    expectedDomain: 'hypertrophy',
    expectedKeywords: ['深蹲', '泽奇蹲', '足弓'],
    description: 'B站新源：深蹲四级能力进阶与足弓标准',
  },
  {
    id: 'bili-02',
    query: '增肌减脂同时进行四要素麸质影响小脑和高温植物油怎么选油',
    expectedDomain: 'nutrition',
    expectedKeywords: ['麸质', '增肌减脂', '植物油'],
    description: 'B站新源：增肌减脂同步、麸质排查与烹饪油选择',
  },
  {
    id: 'bili-03',
    query: '缝匠肌外旋和悬垂举腿悬挂带怎么避免耸肩屈髋肌代偿',
    expectedDomain: 'hypertrophy',
    expectedKeywords: ['缝匠肌', '悬垂举腿', '屈髋'],
    description: 'B站新源：缝匠肌外旋与悬垂举腿细节',
  },
];

export interface BenchmarkCaseResult {
  id: string;
  query: string;
  passed: boolean;
  domainHit: boolean;
  keywordHits: string[];
  citationValidRate: number;
  topCardTitle: string;
  topChunkTag: string;
  topChunkSnippet: string;
}

export interface BenchmarkSummary {
  total: number;
  passed: number;
  passRate: number;
  domainHitRate: number;
  avgCitationValidRate: number;
  usedVectorSearch: boolean;
  cases: BenchmarkCaseResult[];
}

export async function runRetrievalBenchmark(retriever: HybridRetriever): Promise<BenchmarkSummary> {
  const results: BenchmarkCaseResult[] = [];
  let usedVectorSearch = false;

  for (const c of RETRIEVAL_BENCHMARK_CASES) {
    const res = await retriever.search(c.query, {
      chunkTopK: 6,
      cardTopK: 5,
      claimTopK: 6,
    });
    if (res.usedVectorSearch) usedVectorSearch = true;

    const corpusText = [
      ...res.cards.map((x) => `${x.card.title} ${x.card.concepts.join(' ')} ${JSON.stringify(x.card.payload)}`),
      ...res.claims.map((x) => `${x.claim.concept} ${x.claim.stance} ${x.claim.applicable_context}`),
      ...res.chunks.map((x) => `${x.chunk.section_title} ${x.chunk.text}`),
    ].join('\n');

    const keywordHits = c.expectedKeywords.filter((kw) => corpusText.includes(kw));
    const domainsFound = new Set<string>([
      ...res.cards.map((x) => x.card.domain),
      ...res.claims.map((x) => x.claim.domain),
      ...res.chunks.map((x) => x.chunk.domain),
    ]);
    const domainHit = domainsFound.has(c.expectedDomain);

    const allTags = [
      ...res.chunks.map((x) => x.citation.tag),
      ...res.claims.map((x) => x.citation.tag),
      ...res.cards.flatMap((x) => x.resolvedCitations.map((rc) => rc.tag)),
    ];
    const validTags = allTags.filter((tag) => {
      CITATION_TAG_REGEX.lastIndex = 0;
      return CITATION_TAG_REGEX.test(tag);
    });
    const citationValidRate = allTags.length > 0 ? validTags.length / allTags.length : 0;

    const passed = keywordHits.length >= Math.min(2, c.expectedKeywords.length) && citationValidRate === 1;

    results.push({
      id: c.id,
      query: c.query,
      passed,
      domainHit,
      keywordHits,
      citationValidRate,
      topCardTitle: res.cards[0]?.card.title ?? '(none)',
      topChunkTag: res.chunks[0]?.citation.tag ?? '(none)',
      topChunkSnippet: (res.chunks[0]?.chunk.section_title || res.chunks[0]?.chunk.text || '').slice(0, 60),
    });
  }

  const passedCount = results.filter((r) => r.passed).length;
  const domainHitCount = results.filter((r) => r.domainHit).length;
  const avgCit =
    results.reduce((sum, r) => sum + r.citationValidRate, 0) / Math.max(results.length, 1);

  return {
    total: results.length,
    passed: passedCount,
    passRate: passedCount / Math.max(results.length, 1),
    domainHitRate: domainHitCount / Math.max(results.length, 1),
    avgCitationValidRate: avgCit,
    usedVectorSearch,
    cases: results,
  };
}
