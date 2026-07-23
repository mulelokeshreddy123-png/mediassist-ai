// Seeds backend/data/insuranceFAQ.json into the vector store as globally
// shared "knowledge_base" chunks, so the chatbot can answer general insurance
// questions (e.g. "what is co-pay?") even for a user with zero uploaded
// policies. Safe to re-run — each article's previous chunks are replaced.
//
// Usage:  node scripts/ingestKnowledgeBase.js   (or: npm run ingest-kb)

require('dotenv').config();
const path = require('path');
const connectDB = require('../config/db');
const { upsertKnowledgeBaseArticle } = require('../services/vectorStore');
const mongoose = require('mongoose');

const articles = require(path.join(__dirname, '..', 'data', 'insuranceFAQ.json'));

(async () => {
  await connectDB();
  console.log(`[ingest-kb] embedding ${articles.length} knowledge-base articles...`);

  let totalChunks = 0;
  for (const article of articles) {
    const { chunkCount } = await upsertKnowledgeBaseArticle({
      articleId: article.articleId,
      title: article.title,
      text: article.text
    });
    totalChunks += chunkCount;
    console.log(`  ✓ ${article.title} -> ${chunkCount} chunk(s)`);
  }

  console.log(`[ingest-kb] done. ${totalChunks} total chunks indexed.`);
  await mongoose.connection.close();
  process.exit(0);
})().catch((err) => {
  console.error('[ingest-kb] failed:', err);
  process.exit(1);
});
