const API_BASE_URL = "https://api.olostep.com/v1";
const OLOSTEP_REQUEST_TIMEOUT_MS = 8_000;

export type OlostepFormat =
  | "markdown"
  | "html"
  | "text"
  | "json"
  | "raw_bytes"
  | "screenshot";

export interface OlostepScrapeOptions {
  formats?: OlostepFormat[];
  wait_before_scraping?: number;
  country?: string;
  [option: string]: unknown;
}

export interface OlostepScrapeResult {
  id: string;
  url?: string;
  result: {
    html_content?: string | null;
    markdown_content?: string | null;
    text_content?: string | null;
    json_content?: string | null;
    links_on_page?: unknown[] | null;
    page_metadata?: Record<string, unknown>;
    [key: string]: unknown;
  };
}

export interface OlostepBatchItem {
  custom_id: string;
  url: string;
  metadata?: Record<string, string>;
}

export interface OlostepBatchOutputSchema {
  [key: string]: unknown;
}

export interface OlostepBatch {
  id: string;
  status?: string;
  total_urls?: number;
  completed_urls?: number;
  [key: string]: unknown;
}

export interface OlostepBatchItemResult {
  custom_id?: string;
  url?: string;
  retrieve_id?: string;
  [key: string]: unknown;
}

export interface OlostepBatchResults {
  batch: OlostepBatch;
  items: OlostepBatchItemResult[];
}

export interface OlostepMonitor {
  id: string;
  status?: string;
  query?: string;
  [key: string]: unknown;
}

async function requestOlostep<T>(
  path: string,
  init?: RequestInit,
  timeoutMs = OLOSTEP_REQUEST_TIMEOUT_MS,
): Promise<T> {
  const apiKey = process.env.OLOSTEP_API_KEY?.trim();
  if (!apiKey) {
    throw new Error("OLOSTEP_API_KEY is not configured");
  }

  const controller = new AbortController();
  let timedOut = false;
  const timeout = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  try {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${apiKey}`,
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
      ...init?.headers,
    },
    signal: controller.signal,
  });

  if (!response.ok) {
    const body = await response.text();
    throw new Error(
      `Olostep request failed (${response.status} ${response.statusText}): ${body.slice(0, 1000)}`,
    );
  }

  return (await response.json()) as T;
  } catch (error) {
    if (timedOut) {
      throw new Error(`Olostep request timed out after ${timeoutMs} ms`);
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

export async function scrapeUrl(
  url: string,
  options: OlostepScrapeOptions = {},
): Promise<OlostepScrapeResult> {
  const response = await requestOlostep<OlostepScrapeResult>("/scrapes", {
    method: "POST",
    body: JSON.stringify({
      ...options,
      url_to_scrape: url,
      formats: options.formats ?? ["markdown", "html", "text"],
    }),
  });

  if (!response || typeof response.id !== "string" || !response.result) {
    throw new Error("Olostep returned an invalid scrape response");
  }

  return response;
}

export async function createBatch(
  items: OlostepBatchItem[],
  outputSchema: OlostepBatchOutputSchema,
): Promise<OlostepBatch> {
  if (items.length === 0) {
    throw new Error("At least one item is required to create an Olostep batch");
  }

  const response = await requestOlostep<OlostepBatch>("/batches", {
    method: "POST",
    body: JSON.stringify({ items, output_schema: outputSchema }),
  });

  if (!response || typeof response.id !== "string") {
    throw new Error("Olostep returned an invalid batch response");
  }

  return response;
}

export async function getBatchResults(
  batchId: string,
  maxWaitMs = 5 * 60_000,
): Promise<OlostepBatchResults> {
  const deadline = Date.now() + maxWaitMs;
  const requestBeforeDeadline = <T>(path: string): Promise<T> => {
    const remainingMs = deadline - Date.now();
    if (remainingMs <= 0) {
      throw new Error(`Olostep batch ${batchId} timed out before results were ready`);
    }
    return requestOlostep<T>(path, undefined, Math.min(remainingMs, OLOSTEP_REQUEST_TIMEOUT_MS));
  };
  let batch = await requestBeforeDeadline<OlostepBatch>(
    `/batches/${encodeURIComponent(batchId)}`,
  );
  while (batch.status && !["completed", "failed"].includes(batch.status)) {
    if (Date.now() >= deadline) {
      throw new Error(`Olostep batch ${batchId} timed out before results were ready`);
    }
    await new Promise((resolve) =>
      setTimeout(resolve, Math.min(2_000, deadline - Date.now())),
    );
    batch = await requestBeforeDeadline<OlostepBatch>(
      `/batches/${encodeURIComponent(batchId)}`,
    );
  }
  if (batch.status === "failed") {
    throw new Error(`Olostep batch ${batchId} failed`);
  }
  const items: OlostepBatchItemResult[] = [];
  let cursor: string | undefined;

  do {
    const query = new URLSearchParams();
    if (cursor) query.set("cursor", cursor);
    const suffix = query.size > 0 ? `?${query.toString()}` : "";
    const page = await requestBeforeDeadline<{
      items?: OlostepBatchItemResult[];
      cursor?: string | null;
      next_cursor?: string | null;
    }>(`/batches/${encodeURIComponent(batchId)}/items${suffix}`);

    if (!Array.isArray(page.items)) {
      throw new Error("Olostep returned invalid batch items");
    }

    for (const item of page.items) {
      if (item.retrieve_id) {
        const params = new URLSearchParams({
          retrieve_id: item.retrieve_id,
          formats: "markdown",
        });
        const retrieved = await requestBeforeDeadline<Record<string, unknown>>(
          `/retrieve?${params.toString()}`,
        );
        items.push({ ...item, ...retrieved });
      } else {
        items.push(item);
      }
    }

    cursor = page.next_cursor ?? page.cursor ?? undefined;
  } while (cursor);

  return { batch, items };
}

export async function createMonitor(
  url: string,
  schedule: string,
  webhookUrl: string,
): Promise<OlostepMonitor> {
  const response = await requestOlostep<OlostepMonitor>("/monitors", {
    method: "POST",
    body: JSON.stringify({
      query: `Watch ${url} for newly published regulatory product recall alerts and report changes.`,
      source_policy: { include_urls: [url], include_domains: ["dra.gov.pk"] },
      frequency: schedule,
      webhook: { url: webhookUrl },
    }),
  });

  if (!response || typeof response.id !== "string") {
    throw new Error("Olostep returned an invalid monitor response");
  }

  return response;
}
