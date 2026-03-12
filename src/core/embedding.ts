import { GoogleGenAI } from '@google/genai';

export interface EmbeddingConfig {
  /** Model ID. Default: 'gemini-embedding-2-preview' */
  model?: string;
  /** Output embedding dimensions. Default: 768. Recommended: 768, 1536, 3072 */
  outputDimensionality?: number;
  /** Whether to use Vertex AI instead of the Gemini API. */
  vertexai?: boolean;
  /** Vertex AI project ID. Reads from GOOGLE_CLOUD_PROJECT if not provided. */
  projectId?: string;
  /** Vertex AI location. Reads from GOOGLE_CLOUD_LOCATION if not provided. Defaults to 'us-central1'. */
  location?: string;
}

const DEFAULT_MODEL = 'gemini-embedding-2-preview';
const DEFAULT_DIMENSIONS = 768;

/**
 * EmbeddingService wraps the @google/genai SDK for vector embedding generation.
 * 
 * For Gemini API: Reads GEMINI_API_KEY (or GOOGLE_API_KEY) from environment.
 * For Vertex AI: Reads GOOGLE_CLOUD_PROJECT and GOOGLE_CLOUD_LOCATION (defaults to 'us-central1').
 * 
 * Gracefully degrades to null when no credentials are configured — never throws.
 */
export class EmbeddingService {
  private ai: GoogleGenAI | null = null;
  private model: string;
  private dimensions: number;

  constructor(config?: EmbeddingConfig) {
    this.model = config?.model || DEFAULT_MODEL;
    this.dimensions = config?.outputDimensionality || DEFAULT_DIMENSIONS;

    const apiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
    const vertexai = config?.vertexai || !!process.env.GOOGLE_CLOUD_PROJECT;
    const projectId = config?.projectId || process.env.GOOGLE_CLOUD_PROJECT;
    const location = config?.location || process.env.GOOGLE_CLOUD_LOCATION || 'us-central1';

    try {
      if (vertexai && projectId) {
        this.ai = new GoogleGenAI({
          vertexai: true,
          project: projectId,
          location: location
        });
      } else if (apiKey) {
        this.ai = new GoogleGenAI({ apiKey });
      }
    } catch (e) {
      console.warn('[EmbeddingService] Failed to initialize GoogleGenAI:', (e as Error).message);
      this.ai = null;
    }
  }

  /** Returns true if the service has a valid API key and client. */
  isAvailable(): boolean {
    return this.ai !== null;
  }

  /**
   * Embed a single text string.
   * @param text - The text content to embed
   * @param taskType - Optional task type hint: 'RETRIEVAL_DOCUMENT', 'RETRIEVAL_QUERY', 'SEMANTIC_SIMILARITY', etc.
   * @returns The embedding vector, or null if unavailable/error
   */
  async embedText(text: string, taskType?: string): Promise<number[] | null> {
    if (!this.ai || !text.trim()) return null;

    try {
      const params: any = {
        model: this.model,
        contents: text,
        outputDimensionality: this.dimensions,
      };
      if (taskType) params.taskType = taskType;

      const response = await this.ai.models.embedContent(params);

      // The SDK returns response.embeddings (array) for batch, response.embedding for single
      if (response.embeddings && response.embeddings.length > 0) {
        return response.embeddings[0]!.values || null;
      }
      if ((response as any).embedding?.values) {
        return (response as any).embedding.values;
      }
      return null;
    } catch (e) {
      console.warn('[EmbeddingService] embedText error:', (e as Error).message);
      return null;
    }
  }

  /**
   * Embed multiple text strings in a single batch request.
   * @param texts - Array of text strings
   * @param taskType - Optional task type hint
   * @returns Array of embedding vectors (null for any that failed)
   */
  async embedBatch(texts: string[], taskType?: string): Promise<(number[] | null)[]> {
    if (!this.ai || texts.length === 0) return texts.map(() => null);

    try {
      const params: any = {
        model: this.model,
        contents: texts,
        outputDimensionality: this.dimensions,
      };
      if (taskType) params.taskType = taskType;

      const response = await this.ai.models.embedContent(params);

      if (response.embeddings) {
        return response.embeddings.map(e => e.values || null);
      }
      return texts.map(() => null);
    } catch (e) {
      console.warn('[EmbeddingService] embedBatch error:', (e as Error).message);
      return texts.map(() => null);
    }
  }

  /** Get the configured output dimensionality */
  getDimensions(): number {
    return this.dimensions;
  }

  /** Get the configured model ID */
  getModel(): string {
    return this.model;
  }
}
