import { netflixBrowseSurface } from '../platforms/netflix';
import { hotstarBrowseSurface, hotstarObservationPath, hotstarTitlePath } from '../platforms/hotstar/routes';
import { APPLE_TV_ID, appleBrowseSurface, appleObservationPath, appleTitlePath } from '../platforms/apple-tv/routes';
import { platformIdForOrigin } from '../platforms/links';
import { CACHED_LOOKUP_BATCH_SIZE, HOTSTAR_POSTER_BATCH_SIZE, PROTOCOL_VERSION, type HotstarPosterEntry, type HotstarPosterRatingRequest, type Request, type TitleObservation } from './contracts';
import { validateFilmCredits } from './edition';
import { normaliseTitle } from './identity';

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const only = (v: Record<string, unknown>, keys: string[]) => Object.keys(v).every(k => keys.includes(k));
const string = (v: unknown, min: number, max: number): v is string => typeof v === 'string' && v.trim().length >= min && v.length <= max && !/[\u0000-\u001f]/.test(v);
const revision = (v: unknown) => Number.isSafeInteger(v) && Number(v) >= 0;
const releaseYear = (value: unknown) => Number.isInteger(value) && Number(value) >= 1888 && Number(value) <= new Date().getUTCFullYear() + 5;
type ContentPlatform = NonNullable<ReturnType<typeof platformIdForOrigin>>;
export function validRef(v: unknown): v is { platformId: ContentPlatform; titleId: string } {
  return isObject(v) && only(v, ['platformId', 'titleId']) && typeof v.titleId === 'string' &&
    (v.platformId === 'apple-tv' ? APPLE_TV_ID.test(v.titleId) :
      (v.platformId === 'netflix' || v.platformId === 'hotstar') && /^\d{1,12}$/.test(v.titleId));
}
export function validObservation(v: unknown): v is TitleObservation {
  if (!isObject(v) || !only(v, ['ref', 'displayTitle', 'mediaType', 'year', 'seasonCount', 'aliases', 'adapterVersion', 'pagePath', 'credits']) || !validRef(v.ref) ||
    !string(v.displayTitle, 1, 300) || typeof v.mediaType !== 'string' || !['movie', 'series', 'unknown'].includes(v.mediaType) ||
    !Number.isSafeInteger(v.adapterVersion) || Number(v.adapterVersion) < 1 || Number(v.adapterVersion) > 100000) return false;
  if (v.aliases !== undefined && (!Array.isArray(v.aliases) || v.aliases.length > 5 || !v.aliases.every(a => string(a, 1, 300)))) return false;
  const path = v.ref.platformId === 'hotstar' ? hotstarObservationPath(v.pagePath) : appleObservationPath(v.pagePath);
  if (v.ref.platformId === 'netflix' ? v.pagePath !== undefined : !path || path.titleId !== v.ref.titleId || path.mediaType !== v.mediaType) return false;
  if (v.credits !== undefined && (v.ref.platformId !== 'hotstar' || !path || !isObject(v.credits) || !only(v.credits, ['directors', 'actors']) ||
    !Array.isArray(v.credits.actors) || v.credits.actors.length > 12 || !validateFilmCredits(v.credits))) return false;
  if (v.seasonCount !== undefined && (v.ref.platformId !== 'hotstar' || v.mediaType !== 'series' ||
    !Number.isSafeInteger(v.seasonCount) || Number(v.seasonCount) < 1 || Number(v.seasonCount) > 200)) return false;
  if (v.ref.platformId === 'hotstar' && v.year !== undefined) {
    const meaning = v.mediaType === 'movie' ? 'movie_release' : 'season_release';
    if (!isObject(v.year) || v.year.meaning !== meaning || (v.mediaType === 'series' && v.seasonCount === undefined)) return false;
  }
  if (v.ref.platformId === 'apple-tv' && v.year !== undefined &&
    (!isObject(v.year) || v.year.meaning !== (v.mediaType === 'movie' ? 'movie_release' : 'series_start'))) return false;
  return v.year === undefined || (isObject(v.year) && only(v.year, ['value', 'meaning']) &&
    releaseYear(v.year.value) &&
    typeof v.year.meaning === 'string' && ['movie_release', 'series_start', 'season_release', 'unknown'].includes(v.year.meaning));
}

function posterKeyParts(key: unknown): [asset: string, title: string, mediaType: 'movie' | 'series'] | null {
  if (!string(key, 1, 800)) return null;
  let parts: unknown;
  try { parts = JSON.parse(key); } catch { return null; }
  if (!Array.isArray(parts) || parts.length !== 3 || JSON.stringify(parts) !== key) return null;
  const [asset, title, mediaType] = parts as unknown[];
  if (typeof asset !== 'string' || !/^[A-Za-z0-9_-]{1,100}(?:\.[A-Za-z0-9]{1,5})?$/.test(asset) ||
    !string(title, 1, 600) || normaliseTitle(title) !== title.normalize('NFC') ||
    (mediaType !== 'movie' && mediaType !== 'series')) return null;
  return [asset, title, mediaType];
}

function validHotstarPosterRatingRequest(poster: unknown): poster is HotstarPosterRatingRequest {
  if (!isObject(poster) || !only(poster, ['key', 'title', 'mediaType']) || !string(poster.title, 1, 300)) return false;
  const parts = posterKeyParts(poster.key);
  return !!parts && parts[1] === normaliseTitle(poster.title) && parts[2] === poster.mediaType;
}

export function validHotstarPosterEntry(entry: unknown): entry is HotstarPosterEntry {
  if (!isObject(entry) || !only(entry, ['key', 'value'])) return false;
  const parts = posterKeyParts(entry.key);
  if (!parts) return false;
  if (entry.value === null) return true;

  const binding = entry.value;
  if (!isObject(binding) || !only(binding, ['work', 'metadata']) || !isObject(binding.work) ||
    !only(binding.work, ['pagePath', 'titleId', 'mediaType'])) return false;
  const path = hotstarObservationPath(binding.work.pagePath);
  if (!path || path.titleId !== binding.work.titleId || path.mediaType !== binding.work.mediaType || path.mediaType !== parts[2]) return false;
  const metadata = binding.metadata;
  if (metadata === null) return true;
  if (!isObject(metadata) || !only(metadata, ['year', 'seasonCount'])) return false;
  if (metadata.year === undefined) return metadata.seasonCount === undefined;
  if (!releaseYear(metadata.year)) return false;
  if (parts[2] === 'movie') return metadata.seasonCount === undefined;
  return Number.isInteger(metadata.seasonCount) && Number(metadata.seasonCount) >= 1 && Number(metadata.seasonCount) <= 200;
}

const fields: Record<Request['type'], string[]> = {
  RELEASE_DEMAND: ['ref', 'posterKey'],
  GET_PUBLIC_STATUS: [], OPEN_SETTINGS: [], LOOKUP: ['observation'], LOOKUP_CACHED: ['observations'], REFRESH: ['observation', 'revision'],
  OPEN_CORRECTION: ['observation', 'revision'], GET_STATUS: [], UPDATE_SETTINGS: ['settings'],
  SET_API_KEY: ['key'], TEST_API_KEY: [], REMOVE_API_KEY: [], GET_CONTEXT: ['contextId'],
  SEARCH_MATCHES: ['contextId', 'query', 'page'], PREVIEW_MATCH: ['contextId', 'input', 'searchId'],
  CONFIRM_MATCH: ['contextId', 'previewId'], LIST_MATCHES: [], REMOVE_MATCH: ['ref', 'revision'],
  RESET_MATCHES: [], CLEAR_RATING_CACHE: [], EXPORT_DIAGNOSTICS: [], EXPORT_MATCHING_LOG: [], CLEAR_MATCHING_LOG: [],
  GET_MARKS: ['refs'], SET_MARK: ['observation', 'watched', 'plan', 'revision', 'epoch'], UNDO_MARK: ['ref', 'operationId', 'revision', 'epoch'],
  LIST_MARKS: [], RESET_MARKS: [], EXPORT_MARKS: [], OPEN_TITLES: [],
  GET_HOTSTAR_POSTERS: [], SAVE_HOTSTAR_POSTERS: ['entries'], LOOKUP_HOTSTAR_POSTER_RATING: ['poster']
};
export function validateRequest(raw: unknown): Request {
  if (!isObject(raw) || JSON.stringify(raw).length > (raw.type === 'LOOKUP_CACHED' ? 262144 : raw.type === 'SAVE_HOTSTAR_POSTERS' ? 30000 : 16000) || raw.protocol !== PROTOCOL_VERSION ||
    typeof raw.type !== 'string' || !Object.hasOwn(fields, raw.type)) throw new Error('Unsupported extension message.');
  const type = raw.type as Request['type'];
  if (!only(raw, ['protocol', 'type', ...fields[type]]) || !fields[type].every(k => type === 'RELEASE_DEMAND' || (type === 'PREVIEW_MATCH' && k === 'searchId') || (type === 'SET_MARK' && ['watched','plan'].includes(k)) || Object.hasOwn(raw, k))) throw new Error('Invalid extension message fields.');
  if ('observation' in raw && !validObservation(raw.observation)) throw new Error('Invalid title observation.');
  if (type === 'LOOKUP_CACHED' && (!Array.isArray(raw.observations) || !raw.observations.length ||
    raw.observations.length > CACHED_LOOKUP_BATCH_SIZE || !raw.observations.every(validObservation))) throw new Error('Invalid cached lookup batch.');
  if ('ref' in raw && !validRef(raw.ref)) throw new Error('Invalid platform title.');
  if (type === 'RELEASE_DEMAND' && 'posterKey' in raw && ('ref' in raw || !posterKeyParts(raw.posterKey))) throw new Error('Invalid Hotstar poster demand.');
  if ('revision' in raw && !revision(raw.revision)) throw new Error('Invalid mapping revision.');
  if ('epoch' in raw && !revision(raw.epoch)) throw new Error('Invalid marks generation.');
  if (type === 'SAVE_HOTSTAR_POSTERS' && (!Array.isArray(raw.entries) || raw.entries.length < 1 ||
    raw.entries.length > HOTSTAR_POSTER_BATCH_SIZE || !raw.entries.every(validHotstarPosterEntry))) throw new Error('Invalid Hotstar poster evidence.');
  if (type === 'LOOKUP_HOTSTAR_POSTER_RATING' && !validHotstarPosterRatingRequest(raw.poster)) throw new Error('Invalid Hotstar poster evidence.');
  if (type === 'GET_MARKS' && (!Array.isArray(raw.refs) || raw.refs.length > 100 || !raw.refs.every(validRef))) throw new Error('Invalid marks request.');
  if (type === 'SET_MARK' && ((!('watched' in raw) && !('plan' in raw)) || ('watched' in raw && typeof raw.watched !== 'boolean') || ('plan' in raw && (typeof raw.plan !== 'string' || !['none','want','pass'].includes(raw.plan))))) throw new Error('Invalid title mark.');
  if (type === 'UNDO_MARK' && !string(raw.operationId, 36, 36)) throw new Error('Invalid undo operation.');
  if ('contextId' in raw && !string(raw.contextId, 36, 36)) throw new Error('Invalid correction context.');
  if ('previewId' in raw && !string(raw.previewId, 36, 36)) throw new Error('Invalid match preview.');
  if ('searchId' in raw && !string(raw.searchId, 36, 36)) throw new Error('Invalid search reference.');
  if (type === 'SET_API_KEY' && (typeof raw.key !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(raw.key))) throw new Error('Enter a valid OMDb key.');
  if (type === 'SEARCH_MATCHES' && (!string(raw.query, 1, 160) || !Number.isInteger(raw.page) || Number(raw.page) < 1 || Number(raw.page) > 100)) throw new Error('Enter a title and a valid search page.');
  if (type === 'PREVIEW_MATCH' && !string(raw.input, 1, 256)) throw new Error('Enter an IMDb ID or title URL.');
  if (type === 'UPDATE_SETTINGS') {
    const settings = raw.settings;
    if (!isObject(settings) || !only(settings, ['enabled', 'corner', 'cacheOnly', 'ratingsEnabled','marksEnabled','shadeWatched','fadePassed','automaticMatching','matchingLogEnabled']) ||
      ['ratingsEnabled','marksEnabled','shadeWatched','fadePassed','automaticMatching','matchingLogEnabled'].some(key => key in settings && typeof settings[key] !== 'boolean') ||
      ('enabled' in settings && typeof settings.enabled !== 'boolean') ||
      ('cacheOnly' in settings && typeof settings.cacheOnly !== 'boolean') ||
      ('corner' in settings && (typeof settings.corner !== 'string' || !['top-left', 'top-right'].includes(settings.corner)))) throw new Error('Invalid settings.');
  }
  return raw as unknown as Request;
}

export type SenderRole = 'content' | 'popup' | 'options' | 'correction' | 'titles';
type ExtensionPageSender = { role: Exclude<SenderRole, 'content'> };
type ContentSender = { role: 'content'; platformId: ContentPlatform };
type AuthorisedRequest = ContentSender | ExtensionPageSender;

function contentPlatform(url: URL): ContentPlatform | undefined {
  return url.protocol !== 'https:' || url.username || url.password ? undefined : platformIdForOrigin(url.origin);
}

const browseSurfaces = { netflix: netflixBrowseSurface, hotstar: hotstarBrowseSurface, 'apple-tv': appleBrowseSurface };

function resolveSender(sender: chrome.runtime.MessageSender, extensionId: string, command?: Request['type']): (ContentSender & { url: URL }) | ExtensionPageSender {
  if (sender.id !== extensionId || !sender.url || !URL.canParse(sender.url)) throw new Error('Message sender is not authorised.');
  const url = new URL(sender.url);
  if (url.protocol === 'chrome-extension:' && url.hostname === extensionId) {
    const roles: Record<string, ExtensionPageSender['role']> = { '/popup.html': 'popup', '/options.html': 'options', '/correction.html': 'correction', '/titles.html': 'titles' };
    const role = roles[url.pathname]; if (role && !sender.tab?.incognito) return { role };
  }
  const platformId = contentPlatform(url);
  if (!platformId || sender.frameId !== 0 || sender.tab?.id === undefined || !sender.documentId ||
      sender.tab.incognito || (sender.documentLifecycle !== undefined && sender.documentLifecycle !== 'active'))
    throw new Error('Message sender is not authorised.');

  // Chrome can retain the content script's starting URL after an in-page navigation.
  const tabUrl = sender.tab.url ?? sender.url;
  if (!URL.canParse(tabUrl)) throw new Error('Message sender is not authorised.');
  const currentUrl = new URL(tabUrl);
  if (currentUrl.origin !== url.origin || contentPlatform(currentUrl) !== platformId ||
      (!browseSurfaces[platformId](currentUrl) && command !== 'RELEASE_DEMAND' && command !== 'GET_PUBLIC_STATUS'))
    throw new Error('Message sender is not authorised.');
  return { role: 'content', platformId, url: currentUrl };
}

export function authoriseSender(sender: chrome.runtime.MessageSender, extensionId: string, command?: Request['type']): SenderRole {
  return resolveSender(sender, extensionId, command).role;
}

export function authoriseRequest(sender: chrome.runtime.MessageSender, extensionId: string, request: Request): AuthorisedRequest {
  const authority = resolveSender(sender, extensionId, request.type);
  const { role } = authority;
  authoriseCommand(role, request.type);
  if (authority.role !== 'content') return authority;

  const { url, platformId } = authority;
  if (platformId !== 'hotstar' && (request.type === 'GET_HOTSTAR_POSTERS' || request.type === 'SAVE_HOTSTAR_POSTERS' ||
    request.type === 'LOOKUP_HOTSTAR_POSTER_RATING' || request.type === 'RELEASE_DEMAND' && request.posterKey !== undefined))
    throw new Error('This page cannot access Hotstar poster evidence.');
  const observations = 'observations' in request ? request.observations : 'observation' in request ? [request.observation] : [];
  const refs = observations.length ? observations.map(observation => observation.ref) : 'refs' in request ? request.refs :
    'ref' in request && request.ref ? [request.ref] : [];
  if (refs.some(ref => ref.platformId !== platformId)) throw new Error('Invalid platform title for this page.');
  for (const observation of observations) if (observation.credits) {
    const title = hotstarTitlePath(url);
    if (title?.titleId !== observation.ref.titleId || title.mediaType !== observation.mediaType)
      throw new Error('Invalid title credits for this page.');
  }
  if (platformId === 'apple-tv' && observations.some(observation => observation.year &&
    appleTitlePath(url)?.titleId !== observation.ref.titleId)) throw new Error('Invalid title year for this page.');
  return { role, platformId };
}
export function authoriseCommand(role: SenderRole, type: Request['type']): void {
  const allowed: Record<SenderRole, Request['type'][]> = {
    content: ['GET_PUBLIC_STATUS', 'LOOKUP', 'LOOKUP_CACHED', 'REFRESH', 'OPEN_CORRECTION', 'OPEN_SETTINGS', 'RELEASE_DEMAND', 'GET_MARKS','SET_MARK','UNDO_MARK','OPEN_TITLES', 'GET_HOTSTAR_POSTERS', 'SAVE_HOTSTAR_POSTERS', 'LOOKUP_HOTSTAR_POSTER_RATING'],
    popup: ['GET_STATUS', 'UPDATE_SETTINGS', 'OPEN_SETTINGS','OPEN_TITLES'],
    options: ['GET_STATUS', 'UPDATE_SETTINGS', 'SET_API_KEY', 'TEST_API_KEY', 'REMOVE_API_KEY', 'LIST_MATCHES', 'REMOVE_MATCH', 'RESET_MATCHES', 'CLEAR_RATING_CACHE', 'EXPORT_DIAGNOSTICS', 'EXPORT_MATCHING_LOG', 'CLEAR_MATCHING_LOG', 'OPEN_TITLES','LIST_MARKS','RESET_MARKS','EXPORT_MARKS'],
    correction: ['GET_STATUS', 'GET_CONTEXT', 'SEARCH_MATCHES', 'PREVIEW_MATCH', 'CONFIRM_MATCH', 'OPEN_SETTINGS'],
    titles: ['GET_STATUS','GET_PUBLIC_STATUS','LIST_MARKS','SET_MARK','UNDO_MARK','RESET_MARKS','EXPORT_MARKS','OPEN_SETTINGS']
  };
  if (!allowed[role].includes(type)) throw new Error('This page cannot perform that operation.');
}
