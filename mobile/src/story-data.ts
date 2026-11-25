import { AppError } from './contracts.ts';
import { object } from './site-data.ts';
import { socialId } from './social-data.ts';
export function parseStoryUpload(value: unknown) {
  const data = object(value), id = socialId(data.id);
  if (!['processing', 'draft', 'published', 'error'].includes(String(data.status)) || (data.error != null && (typeof data.error !== 'string' || !/^[A-Z0-9_]{1,80}$/.test(data.error)))) throw new AppError('INVALID_RESPONSE');
  return { id, status: data.status as 'processing' | 'draft' | 'published' | 'error', error: data.error as string | undefined };
}
