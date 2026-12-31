export interface SeoGenerationRequest {
  cmsItemId: number;
  type: 'seo-generation';
  options?: {
    includeKeywords?: boolean;
    maxTitleLength?: number;
    maxDescriptionLength?: number;
  };
}

export interface SeoGenerationResponse {
  metaTitle: string;
  metaDescription: string;
  metaKeywords: string;
  ogTitle: string;
  ogDescription: string;
}

export interface AiAssistantRequest {
  cmsItemId: number;
  type: string;
  options?: Record<string, any>;
}

export interface CmsItemData {
  id: number;
  title: string;
  // `| null` throughout: these are nullable columns, and a column holding NULL is a different
  // statement from a field that was not provided. The service returns the row as it is.
  content: string | null;
  sitePath?: string | null;
  metaTitle?: string | null;
  metaDescription?: string | null;
  metaKeywords?: string | null;
}
