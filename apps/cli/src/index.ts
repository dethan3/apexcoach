import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { createSqliteRepositories } from '@apexcoach/db';
import {
  buildMissingChunkEmbeddings,
  calculateNutritionPlan,
  CoachAgent,
  createCoachLanguageModelFromEnv,
  createEmbeddingProviderFromEnv,
  HybridRetriever,
  ingestKnowledgePack,
  PlanningService,
  ProgressVerificationService,
} from '@apexcoach/coach-core';
import { runRetrievalBenchmark } from './eval-benchmark.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..', '..', '..');

dotenv.config({ path: path.join(REPO_ROOT, '.env') });

function resolveFromRoot(p: string): string {
  return path.isAbsolute(p) ? p : path.resolve(REPO_ROOT, p);
}

function getPaths() {
  const knowledgePackDir = resolveFromRoot(
    process.env.KNOWLEDGE_PACK_DIR || './data/knowledge_pack',
  );
  const dbPath = resolveFromRoot(process.env.APEXCOACH_DB_PATH || './data/db/apexcoach.db');
  return { knowledgePackDir, dbPath };
}

function getFlagValue(args: string[], flag: string): string | undefined {
  const idx = args.indexOf(flag);
  if (idx === -1 || idx + 1 >= args.length) return undefined;
  return args[idx + 1];
}

async function main() {
  const [command, ...rest] = process.argv.slice(2);
  const { knowledgePackDir, dbPath } = getPaths();

  if (!command || command === 'help' || command === '--help') {
    console.log(`ApexCoach CLI
Usage:
  pnpm ingest [--source <source_id>]           Idempotent incremental ingestion from knowledge_pack
  pnpm embed [--source <source_id>] [--batch N] Build missing chunk embeddings via configured provider
  pnpm search "<query>" [--domain <domain>]    Run hybrid retrieval with [YYYY-MM-DD MM:SS] citations
  pnpm eval:retrieval                          Run multi-domain retrieval benchmark
  pnpm admin list                              List all registered accounts and roles
  pnpm admin create <user> <pass> [name]       Create an admin account directly from server CLI
  pnpm admin promote <user>                    Promote an existing user to admin
  pnpm admin demote <user>                     Demote an admin back to member
  pnpm admin reset-password <user> <newpass>   Reset a user's password and revoke old sessions
  tsx apps/cli/src/index.ts calc-nutrition --sex male --weight 80 --goal fat_loss --hours 5
  tsx apps/cli/src/index.ts ask "<question>" [--user <user_id>]
  tsx apps/cli/src/index.ts stats              Show database counts
`);
    return;
  }

  const { knowledge: repo, users: userRepo, training: trainingRepo, auth: authRepo } =
    createSqliteRepositories(dbPath);
  try {
    if (command === 'admin') {
      const [sub, ...args] = rest;
      const hashPwd = (pwd: string) => {
        const salt = crypto.randomBytes(16).toString('hex');
        const derived = crypto.scryptSync(pwd, salt, 64).toString('hex');
        return `${salt}:${derived}`;
      };

      if (!sub || sub === 'list') {
        const users = authRepo.listUsers();
        if (users.length === 0) {
          console.log('(No accounts registered yet)');
          return;
        }
        console.log(`Accounts (${users.length}):`);
        for (const u of users) {
          console.log(
            `  - [${u.role.padEnd(6)}] ${u.username} (${u.display_name}) | id=${u.user_id} | last_login=${u.last_login_at ?? 'never'}`,
          );
        }
        return;
      }

      if (sub === 'create') {
        const [username, password, displayName] = args;
        if (!username || !password || password.length < 6) {
          console.error('Usage: pnpm admin create <username> <password(>=6 chars)> [display_name]');
          process.exitCode = 1;
          return;
        }
        const normalized = username.trim().toLowerCase();
        if (authRepo.getUserByUsername(normalized)) {
          console.error(`User "${normalized}" already exists. Use "pnpm admin promote ${normalized}" instead.`);
          process.exitCode = 1;
          return;
        }
        const now = new Date().toISOString();
        const userId = `u_${crypto.randomUUID().slice(0, 12)}`;
        authRepo.createUser({
          user_id: userId,
          username: normalized,
          display_name: (displayName || username).trim(),
          password_hash: hashPwd(password),
          role: 'admin',
          created_at: now,
          last_login_at: null,
        });
        console.log(`Created admin account: ${normalized} (id=${userId})`);
        return;
      }

      if (sub === 'promote' || sub === 'demote') {
        const [username] = args;
        if (!username) {
          console.error(`Usage: pnpm admin ${sub} <username>`);
          process.exitCode = 1;
          return;
        }
        const user = authRepo.getUserByUsername(username);
        if (!user) {
          console.error(`User "${username}" not found.`);
          process.exitCode = 1;
          return;
        }
        const nextRole = sub === 'promote' ? 'admin' : 'member';
        authRepo.updateRole(user.user_id, nextRole);
        console.log(`Updated role: ${user.username} -> ${nextRole}`);
        return;
      }

      if (sub === 'reset-password') {
        const [username, newPassword] = args;
        if (!username || !newPassword || newPassword.length < 6) {
          console.error('Usage: pnpm admin reset-password <username> <new_password(>=6 chars)>');
          process.exitCode = 1;
          return;
        }
        const user = authRepo.getUserByUsername(username);
        if (!user) {
          console.error(`User "${username}" not found.`);
          process.exitCode = 1;
          return;
        }
        authRepo.updatePasswordHash(user.user_id, hashPwd(newPassword));
        authRepo.deleteSessionsForUser(user.user_id);
        console.log(`Password reset and sessions revoked for: ${user.username}`);
        return;
      }

      console.error(`Unknown admin subcommand: ${sub}`);
      process.exitCode = 1;
      return;
    }

    if (command === 'ingest') {
      const sourceId = getFlagValue(rest, '--source');
      const report = ingestKnowledgePack(repo, {
        knowledgePackDir,
        sourceIds: sourceId ? [sourceId] : undefined,
        logger: (msg) => console.log(`[ingest] ${msg}`),
      });
      console.log('\n=== Ingestion Summary ===');
      console.log(JSON.stringify(report, null, 2));
      console.log('\n=== Database Stats ===');
      console.log(JSON.stringify(repo.getStats(), null, 2));
      return;
    }

    if (command === 'embed') {
      const provider = createEmbeddingProviderFromEnv();
      if (!provider) {
        console.error(
          '[embed] No embedding provider configured. Set OPENAI_API_KEY / EMBEDDING_API_KEY in .env (or EMBEDDING_BASE_URL for relay).',
        );
        process.exitCode = 1;
        return;
      }
      const sourceId = getFlagValue(rest, '--source');
      const batchStr = getFlagValue(rest, '--batch');
      const batchSize = batchStr ? Number(batchStr) : Number(process.env.EMBEDDING_BATCH_SIZE || 32);
      console.log(`[embed] Provider: ${provider.name} (${provider.model}), batchSize=${batchSize}`);
      const res = await buildMissingChunkEmbeddings(repo, provider, {
        sourceId,
        batchSize,
        logger: (msg) => console.log(`[embed] ${msg}`),
      });
      console.log(`[embed] Done. Embedded ${res.embedded} chunk(s).`);
      console.log(JSON.stringify(repo.getStats(), null, 2));
      return;
    }

    if (command === 'stats') {
      console.log(JSON.stringify(repo.getStats(), null, 2));
      return;
    }

    if (command === 'calc-nutrition') {
      const sex = (getFlagValue(rest, '--sex') || 'male') as 'male' | 'female';
      const weight = Number(getFlagValue(rest, '--weight') || 75);
      const goal = (getFlagValue(rest, '--goal') || 'fat_loss') as
        | 'fat_loss'
        | 'bulking'
        | 'recomp'
        | 'strength'
        | 'rehab';
      const hours = Number(getFlagValue(rest, '--hours') || 5);
      const plan = calculateNutritionPlan({
        sex,
        weight_kg: weight,
        goal,
        weekly_training_hours: hours,
      });
      console.log(JSON.stringify(plan, null, 2));
      return;
    }

    if (command === 'ask') {
      const userId = getFlagValue(rest, '--user');
      const questionParts: string[] = [];
      for (let i = 0; i < rest.length; i++) {
        if (rest[i] === '--user') {
          i++;
          continue;
        }
        questionParts.push(rest[i]!);
      }
      const question = questionParts.join(' ').trim();
      if (!question) {
        console.error('Please provide a question, e.g. tsx apps/cli/src/index.ts ask "卧推肩痛怎么热身"');
        process.exitCode = 1;
        return;
      }
      const llm = createCoachLanguageModelFromEnv();
      if (!llm) {
        console.error(
          '[ask] OPENAI_API_KEY is not set in .env. Configure your OpenAI-compatible relay first.',
        );
        process.exitCode = 1;
        return;
      }
      const embeddingProvider = createEmbeddingProviderFromEnv();
      const retriever = new HybridRetriever(repo, embeddingProvider);
      const planningService = new PlanningService(repo, trainingRepo, retriever);
      const progressService = new ProgressVerificationService(userRepo, trainingRepo);
      const agent = new CoachAgent({
        knowledgeRepo: repo,
        userRepo,
        trainingRepo,
        retriever,
        planningService,
        progressService,
        model: llm.model,
      });
      console.log(`[ask] Model: ${llm.modelName} @ ${llm.baseUrl}`);
      const answer = await agent.ask(question, { userId });
      console.log('\n' + answer.text);
      console.log(`\n[Citations: ${answer.citations.join(' ') || 'none'} | Steps: ${answer.stepsCount}]`);
      return;
    }

    if (command === 'search') {
      const domain = getFlagValue(rest, '--domain');
      const queryParts: string[] = [];
      for (let i = 0; i < rest.length; i++) {
        if (rest[i] === '--domain') {
          i++;
          continue;
        }
        queryParts.push(rest[i]!);
      }
      const query = queryParts.join(' ').trim();
      if (!query) {
        console.error('Please provide a search query, e.g. pnpm search "卧推肩膀痛"');
        process.exitCode = 1;
        return;
      }

      const provider = createEmbeddingProviderFromEnv();
      const retriever = new HybridRetriever(repo, provider);
      const res = await retriever.search(query, {
        domains: domain ? [domain] : undefined,
        chunkTopK: 5,
        cardTopK: 4,
        claimTopK: 5,
      });

      console.log(`\nQuery: ${res.query}`);
      console.log(`Tokens: ${res.queryTokens.join(', ')}`);
      console.log(`Matched Concepts: ${res.matchedConcepts.map((c) => c.canonical_name).join(', ') || '(none)'}`);
      console.log(`Vector Search Active: ${res.usedVectorSearch}`);

      if (res.safetyAlerts.length > 0) {
        console.log(`\n[!] Safety / Rehab Priority Cards (${res.safetyAlerts.length}):`);
        for (const alert of res.safetyAlerts) {
          const tags = alert.resolvedCitations.map((c) => c.tag).slice(0, 2).join(' ');
          console.log(`  - [${alert.card.domain}/${alert.card.card_type}] ${alert.card.title} ${tags}`);
        }
      }

      console.log(`\nTop Cards (${res.cards.length}):`);
      for (const item of res.cards) {
        const tags = item.resolvedCitations.map((c) => c.tag).slice(0, 2).join(' ');
        console.log(`  - (${item.score.toFixed(4)}) [${item.card.domain}/${item.card.card_type}] ${item.card.title} ${tags}`);
      }

      console.log(`\nTop Claims (${res.claims.length}):`);
      for (const item of res.claims) {
        console.log(
          `  - ${item.citation.tag} [${item.claim.domain} | T${item.claim.evidence_tier}] ${item.claim.concept}: ${item.claim.stance} (适用前提: ${item.claim.applicable_context})`,
        );
      }

      console.log(`\nTop Chunks (${res.chunks.length}):`);
      for (const item of res.chunks) {
        console.log(
          `  - ${item.citation.tag} [${item.chunk.domain}] ${item.chunk.section_title} (video: ${item.citation.video_title?.slice(0, 32) ?? item.chunk.video_id})`,
        );
        console.log(`    ${item.chunk.text.replace(/\s+/g, ' ').slice(0, 120)}...`);
      }
      return;
    }

    if (command === 'eval-retrieval') {
      const provider = createEmbeddingProviderFromEnv();
      const retriever = new HybridRetriever(repo, provider);
      const summary = await runRetrievalBenchmark(retriever);

      console.log('\n=== Retrieval Evaluation Benchmark ===');
      console.log(
        `Passed: ${summary.passed}/${summary.total} (${(summary.passRate * 100).toFixed(1)}%) | Domain Hit: ${(summary.domainHitRate * 100).toFixed(1)}% | Citation Valid: ${(summary.avgCitationValidRate * 100).toFixed(1)}% | Vector: ${summary.usedVectorSearch}`,
      );
      console.log('');
      for (const c of summary.cases) {
        const mark = c.passed ? 'PASS' : 'FAIL';
        console.log(
          `[${mark}] ${c.id} | domain=${c.domainHit ? 'OK' : 'MISS'} | kw=[${c.keywordHits.join(',')}] | topChunk=${c.topChunkTag} | topCard=${c.topCardTitle}`,
        );
      }
      if (summary.passRate < 0.85) {
        process.exitCode = 1;
      }
      return;
    }

    console.error(`Unknown command: ${command}`);
    process.exitCode = 1;
  } finally {
    repo.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
