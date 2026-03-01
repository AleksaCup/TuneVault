import { APIGatewayProxyHandlerV2 } from "aws-lambda";
import { DynamoDB } from "aws-sdk";

const ddb = new DynamoDB.DocumentClient();

const headers = {
  "Access-Control-Allow-Origin": process.env.CORS_ALLOW_ORIGIN ?? "http://localhost:4200",
  "Access-Control-Allow-Headers": "Content-Type,Authorization,X-Amz-Date,X-Amz-Security-Token",
  "Access-Control-Allow-Methods": "OPTIONS,GET",
};

type FeedItem = {
  contentType: "TRACK" | "ALBUM";
  contentId: string;
  title: string;
  artistIds: string[];
  genreIds: string[];
  imageUrl?: string;
  createdAt?: string;
  score: number;
  reasons: string[];
};

const MIN_FEED_ITEMS = 4;

function extractUserId(event: any): string | null {
  const claims = event?.requestContext?.authorizer?.jwt?.claims ?? event?.requestContext?.authorizer?.claims ?? {};
  return typeof claims.sub === "string" && claims.sub ? claims.sub : null;
}

function normalizeStringList(value: unknown): string[] {
  if (Array.isArray(value)) return value.map(String).filter(Boolean);
  if (typeof value === "string") return [value];
  return [];
}

function hourBucket(hour: number): string {
  if (hour >= 5 && hour < 12) return "MORNING";
  if (hour >= 12 && hour < 18) return "AFTERNOON";
  if (hour >= 18 && hour < 23) return "EVENING";
  return "NIGHT";
}

function hasEnv(v?: string): v is string {
  return typeof v === "string" && v.trim().length > 0;
}

async function safeQuery(label: string, params: DynamoDB.DocumentClient.QueryInput) {
  try {
    return await ddb.query(params).promise();
  } catch (e) {
    console.error(`feed ${label} query failed`, e);
    return { Items: [] as DynamoDB.DocumentClient.ItemList };
  }
}

function upsertCandidate(
  map: Map<string, FeedItem>,
  raw: any,
  scoreDelta: number,
  reason: string
) {
  const contentType = String(raw.contentType ?? "TRACK") as "TRACK" | "ALBUM";
  const contentId = String(raw.contentId ?? "");
  if (!contentId) return;

  const key = `${contentType}#${contentId}`;
  const createdAt = raw.createdAt ? String(raw.createdAt) : undefined;
  const title = String(raw.title ?? "Untitled");

  const ageDays = createdAt ? (Date.now() - new Date(createdAt).getTime()) / 86400000 : 365;
  const recencyBonus = Math.max(0, 3 - ageDays / 7);
  const score = scoreDelta + recencyBonus;

  const existing = map.get(key);
  if (!existing) {
    map.set(key, {
      contentType,
      contentId,
      title,
      artistIds: normalizeStringList(raw.artistIds),
      genreIds: normalizeStringList(raw.genreIds),
      imageUrl: raw.imageUrl ? String(raw.imageUrl) : undefined,
      createdAt,
      score,
      reasons: [reason],
    });
    return;
  }

  existing.score += score;
  if (!existing.reasons.includes(reason)) existing.reasons.push(reason);
}

export const handler: APIGatewayProxyHandlerV2 = async (event) => {
  try {
    const userId = extractUserId(event);
    if (!userId) {
      return { statusCode: 401, headers, body: JSON.stringify({ message: "Unauthorized" }) };
    }

    const subscriptionsTable = process.env.SUBSCRIPTIONS_TABLE;
    const ratingsTable = process.env.RATINGS_TABLE;
    const listeningHistoryTable = process.env.LISTENING_HISTORY_TABLE;
    const discoveryContentTable = process.env.DISCOVERY_CONTENT_TABLE;
    const userRatingsIndex = process.env.USER_RATINGS_INDEX || "UserRatingsIndex";
    const genresTable = process.env.GENRES_TABLE;

    if (!hasEnv(subscriptionsTable) || !hasEnv(discoveryContentTable)) {
      return { statusCode: 500, headers, body: JSON.stringify({ message: "Feed not configured" }) };
    }

    const subsRes = await safeQuery("subs", {
      TableName: subscriptionsTable,
      KeyConditionExpression: "userId = :uid",
      ExpressionAttributeValues: { ":uid": userId },
    });

    const ratingsRes = hasEnv(ratingsTable)
      ? await safeQuery("ratings", {
          TableName: ratingsTable,
          IndexName: userRatingsIndex,
          KeyConditionExpression: "userId = :uid",
          ExpressionAttributeValues: { ":uid": userId },
          ScanIndexForward: false,
          Limit: 50,
        })
      : { Items: [] as DynamoDB.DocumentClient.ItemList };

    const historyRes = hasEnv(listeningHistoryTable)
      ? await safeQuery("history", {
          TableName: listeningHistoryTable,
          KeyConditionExpression: "userId = :uid",
          ExpressionAttributeValues: { ":uid": userId },
          ScanIndexForward: false,
          Limit: 120,
        })
      : { Items: [] as DynamoDB.DocumentClient.ItemList };

    const isNewAccount =
      (subsRes.Items?.length ?? 0) === 0 &&
      (ratingsRes.Items?.length ?? 0) === 0 &&
      (historyRes.Items?.length ?? 0) === 0;

    const keyWeights = new Map<string, number>();
    const bump = (key: string, delta: number) => keyWeights.set(key, (keyWeights.get(key) ?? 0) + delta);

    for (const sub of subsRes.Items ?? []) {
      const sid = String(sub.subscriptionId ?? "");
      if (sid.startsWith("GENRE#")) bump(sid, 4);
      if (sid.startsWith("ARTIST#")) bump(sid, 5);
    }

    for (const row of ratingsRes.Items ?? []) {
      const ratingId = Number(row.ratingId ?? 0);
      const genreIds = normalizeStringList(row.genreIds);
      const artistIds = normalizeStringList(row.artistIds);

      const sentiment = ratingId === 3 ? 4 : ratingId === 2 ? 2 : ratingId === 1 ? -4 : 0;
      const updatedAtRaw = row.updatedAt ? String(row.updatedAt) : "";
      let recencyMultiplier = 1;
      if (updatedAtRaw) {
        const days = (Date.now() - new Date(updatedAtRaw).getTime()) / 86400000;
        recencyMultiplier = days <= 3 ? 1.8 : days <= 7 ? 1.4 : days <= 30 ? 1.1 : 0.8;
      }

      const weight = sentiment * recencyMultiplier;
      for (const gid of genreIds) bump(`GENRE#${gid}`, weight);
      for (const aid of artistIds) bump(`ARTIST#${aid}`, weight + 0.5);
    }

    const nowHour = new Date().getHours();
    const currentBucket = hourBucket(nowHour);

    for (const row of historyRes.Items ?? []) {
      const listenedAt = String(row.listenedAt ?? "");
      const artistIds = normalizeStringList(row.artistIds);
      const genreIds = normalizeStringList(row.genreIds);

      let timeBonus = 0.8;
      if (listenedAt) {
        const h = new Date(listenedAt).getHours();
        if (!Number.isNaN(h)) timeBonus = hourBucket(h) === currentBucket ? 1.8 : 0.7;
      }

      for (const gid of genreIds) bump(`GENRE#${gid}`, timeBonus);
      for (const aid of artistIds) bump(`ARTIST#${aid}`, timeBonus + 0.3);
    }

    const candidates = new Map<string, FeedItem>();

    // Pass 1: strongest interaction keys
    const primaryKeys = Array.from(keyWeights.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 12);

    for (const [key, w] of primaryKeys) {
      if (w <= 0) continue;
      const res = await safeQuery("discovery-primary", {
        TableName: discoveryContentTable,
        KeyConditionExpression: "discoveryKey = :k",
        ExpressionAttributeValues: { ":k": key },
        ScanIndexForward: false,
        Limit: 40,
      });
      for (const item of res.Items ?? []) upsertCandidate(candidates, item, w, key);
    }

    // Pass 2: if too few, broaden to more interaction keys
    if (candidates.size < MIN_FEED_ITEMS) {
      const extraKeys = Array.from(keyWeights.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(12, 30);

      for (const [key, w] of extraKeys) {
        const res = await safeQuery("discovery-extra", {
          TableName: discoveryContentTable,
          KeyConditionExpression: "discoveryKey = :k",
          ExpressionAttributeValues: { ":k": key },
          ScanIndexForward: false,
          Limit: 30,
        });
        for (const item of res.Items ?? []) upsertCandidate(candidates, item, Math.max(0.2, w), `EXTRA:${key}`);
        if (candidates.size >= MIN_FEED_ITEMS) break;
      }
    }

    // Pass 3: new account fallback -> newest content by genres list
    if (candidates.size < MIN_FEED_ITEMS && isNewAccount && hasEnv(genresTable)) {
      const genresRes = await safeQuery("genres-all", {
        TableName: genresTable,
        KeyConditionExpression: "genreId = :g",
        ExpressionAttributeValues: { ":g": "ALL_GENRES" },
        ProjectionExpression: "itemKey",
        Limit: 60,
      });

      const genreIds = (genresRes.Items ?? [])
        .map((x: any) => String(x.itemKey ?? "").trim())
        .filter(Boolean)
        .slice(0, 20);

      for (const genreId of genreIds) {
        const res = await safeQuery("discovery-newest", {
          TableName: discoveryContentTable,
          KeyConditionExpression: "discoveryKey = :k",
          ExpressionAttributeValues: { ":k": `GENRE#${genreId}` },
          ScanIndexForward: false,
          Limit: 20,
        });
        for (const item of res.Items ?? []) upsertCandidate(candidates, item, 0.5, "NEWEST_FALLBACK");
        if (candidates.size >= MIN_FEED_ITEMS) break;
      }
    }

    const items = Array.from(candidates.values())
      .sort((a, b) => {
        if (b.score !== a.score) return b.score - a.score;
        return String(b.createdAt ?? "").localeCompare(String(a.createdAt ?? ""));
      })
      .slice(0, 30);

    return { statusCode: 200, headers, body: JSON.stringify({ items }) };
  } catch (error) {
    console.error("Feed failed", error);
    return { statusCode: 500, headers, body: JSON.stringify({ message: "Failed to build feed" }) };
  }
};
