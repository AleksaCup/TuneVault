import { BatchWriteCommand, DynamoDBDocumentClient } from "@aws-sdk/lib-dynamodb";

export type DiscoveryContentType = "TRACK" | "ALBUM";

export type DiscoveryContentInput = {
  contentType: DiscoveryContentType;
  contentId: string;
  title: string;
  artistIds: string[];
  genreIds: string[];
  createdAt: string;
  imageUrl?: string;
};

const MAX_BATCH_SIZE = 25;

function normalizeStringList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return Array.from(new Set(value.map((item) => String(item).trim()).filter(Boolean)));
}

function chunk<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) chunks.push(items.slice(i, i + size));
  return chunks;
}

function toDiscoveryItems(input: DiscoveryContentInput) {
  const artistIds = normalizeStringList(input.artistIds);
  const genreIds = normalizeStringList(input.genreIds);
  const createdAt = String(input.createdAt || new Date().toISOString());
  const safeTitle = String(input.title || "Untitled");
  const safeContentId = String(input.contentId || "").trim();
  if (!safeContentId) return [];

  const discoveryKeys = [
    ...artistIds.map((artistId) => `ARTIST#${artistId}`),
    ...genreIds.map((genreId) => `GENRE#${genreId}`),
  ];
  const uniqueKeys = Array.from(new Set(discoveryKeys));
  const sortKey = `${createdAt}#${input.contentType}#${safeContentId}`;

  return uniqueKeys.map((discoveryKey) => ({
    discoveryKey,
    sortKey,
    contentType: input.contentType,
    contentId: safeContentId,
    title: safeTitle,
    artistIds,
    genreIds,
    createdAt,
    imageUrl: input.imageUrl ? String(input.imageUrl) : undefined,
  }));
}

export async function upsertDiscoveryContent(
  ddb: DynamoDBDocumentClient,
  tableName: string | undefined,
  input: DiscoveryContentInput
): Promise<void> {
  if (!tableName) return;
  const items = toDiscoveryItems(input);
  if (!items.length) return;

  for (const batch of chunk(items, MAX_BATCH_SIZE)) {
    await ddb.send(
      new BatchWriteCommand({
        RequestItems: { [tableName]: batch.map((item) => ({ PutRequest: { Item: item } })) },
      })
    );
  }
}

export async function deleteDiscoveryContent(
  ddb: DynamoDBDocumentClient,
  tableName: string | undefined,
  input: DiscoveryContentInput
): Promise<void> {
  if (!tableName) return;
  const items = toDiscoveryItems(input);
  if (!items.length) return;

  for (const batch of chunk(items, MAX_BATCH_SIZE)) {
    await ddb.send(
      new BatchWriteCommand({
        RequestItems: {
          [tableName]: batch.map((item) => ({
            DeleteRequest: { Key: { discoveryKey: item.discoveryKey, sortKey: item.sortKey } },
          })),
        },
      })
    );
  }
}
