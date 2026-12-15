const { MongoClient } = require("mongodb");
if (process.env.NODE_ENV !== "test") {
  require("dotenv").config();
}

const EMBEDDING_MODEL =
  process.env.EMBEDDING_MODEL || "Xenova/all-MiniLM-L6-v2";

let embeddingPipeline;

async function getEmbeddingPipeline() {
  if (!embeddingPipeline) {
    const pipelinePromise = import("@xenova/transformers").then(
      ({ pipeline }) =>
        pipeline("feature-extraction", EMBEDDING_MODEL)
    );
    embeddingPipeline = pipelinePromise.catch((error) => {
      embeddingPipeline = null;
      throw error;
    });
  }

  return embeddingPipeline;
}

async function generateEmbedding(text) {
  if (typeof text !== "string" || !text.trim()) {
    throw new TypeError("Embedding input must be a non-empty string.");
  }

  const extractor = await getEmbeddingPipeline();
  const output = await extractor(text.trim(), {
    pooling: "mean",
    normalize: true,
  });

  return Array.from(output.data);
}

function getProductText(product) {
  return [product.name, product.description, product.category]
    .filter((value) => typeof value === "string" && value.trim())
    .join("\n");
}

async function ingestProducts() {
  if (!process.env.MONGO_URI) {
    throw new Error("MONGO_URI must be set to ingest marketplace products.");
  }

  const client = new MongoClient(process.env.MONGO_URI);

  try {
    await client.connect();
    const products = client.db().collection("products");
    const cursor = products.find({
      name: { $type: "string" },
      $or: [
        { "embedding.0": { $exists: false } },
        { embeddingModel: { $ne: EMBEDDING_MODEL } },
      ],
    });
    let indexed = 0;

    for await (const product of cursor) {
      const text = getProductText(product);
      if (!text) {
        continue;
      }

      const embedding = await generateEmbedding(text);
      await products.updateOne(
        { _id: product._id },
        {
          $set: {
            embedding,
            embeddingModel: EMBEDDING_MODEL,
          },
        }
      );
      indexed += 1;
    }

    return indexed;
  } finally {
    await client.close();
  }
}

async function ingestData(textChunks) {
  if (
    !Array.isArray(textChunks) ||
    textChunks.some(
      (chunk) => typeof chunk !== "string" || !chunk.trim()
    )
  ) {
    throw new TypeError("Document chunks must be an array of non-empty strings.");
  }

  if (!process.env.MONGO_URI) {
    throw new Error("MONGO_URI must be set to ingest documents.");
  }

  const client = new MongoClient(process.env.MONGO_URI);

  try {
    await client.connect();
    const collection = client.db("Huduma-Shop").collection("documents");

    for (const chunk of textChunks) {
      const embedding = await generateEmbedding(chunk);
      await collection.insertOne({
        text: chunk,
        embedding,
        embeddingModel: EMBEDDING_MODEL,
      });
    }
    console.log("Knowledge documents vectorized and saved successfully.");
  } finally {
    await client.close();
  }
}

async function main() {
  if (process.argv.includes("--products-only")) {
    const indexed = await ingestProducts();
    console.log(`Indexed ${indexed} marketplace product(s).`);
    return;
  }

  await ingestData([
    "What product do you want?",
    "what can i help you with.",
  ]);
  const indexed = await ingestProducts();
  console.log(`Indexed ${indexed} marketplace product(s).`);
}

if (require.main === module) {
  main().catch((error) => {
    console.error("Ingestion failed:", error);
    process.exitCode = 1;
  });
}

module.exports = {
  EMBEDDING_MODEL,
  generateEmbedding,
  ingestData,
  ingestProducts,
};
