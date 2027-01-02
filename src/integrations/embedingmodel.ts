import { requestUrl, getIconIds } from 'obsidian';
import { IColorfulFoldersPlugin } from '../common/types';
import { AUTO_ICON_CATEGORIES } from '../common/constants';
import { LRUCache } from '../common/LRUCache';
import {
    buildVersionedCacheKey,
    DEFAULT_EMBED_TIMEOUT_MS,
    DEFAULT_MARGIN_THRESHOLD,
    DEFAULT_MIN_CONFIDENCE,
    DEFAULT_RRF_K,
    DEFAULT_SHORTLIST_K,
    dequantizeVector,
    EmbeddingModeUsed,
    EmbeddingProviderMeta,
    EmbeddingQuantizationMode,
    EmbeddingTelemetry,
    estimateVectorMemoryBytes,
    isMatryoshkaSupported,
    packBits,
    PrefixTemplateConfig,
    PROMPT_TEMPLATE_VERSION,
    QuantizedVectorRecord,
    reciprocalRankFusion,
    resolvePrefixTemplate,
    safeCosineSimilarity,
    shortlistByHamming,
    sliceAndNormalizeMatryoshka,
    storeQuantizedVector
} from './embeddingVectorOps';
import {
    calibrateConceptScores,
    CoarseDomain,
    CONCEPT_ANCHOR_HASH,
    CONCEPT_ANCHORS,
    CONCEPT_SET_VERSION,
    ConceptAnchorDefinition,
    inferCoarseDomainPrior,
    poolAnchorSimilarities
} from './conceptAnchors';

export type {
    CoarseDomain,
    ConceptAnchorDefinition,
    EmbeddingModeUsed,
    EmbeddingProviderMeta,
    EmbeddingQuantizationMode,
    EmbeddingTelemetry,
    PrefixTemplateConfig,
    QuantizedVectorRecord
};
export { CONCEPT_ANCHOR_HASH, CONCEPT_ANCHORS, CONCEPT_SET_VERSION, PROMPT_TEMPLATE_VERSION };

export interface VectorMatchResult {
    iconId: string;
    score: number;
    matchedTag: string;
    confidence: 'high' | 'medium' | 'low';
}

export interface EnrichedPromptContext {
    parentFolder?: string;
    pathHierarchy?: string[];
    childSamples?: string[];
    tags?: string[];
    frontmatter?: Record<string, string>;
    excerpt?: string;
}

export interface ClassificationTargetItem {
    path: string;
    name: string;
    isFolder?: boolean;
    parentFolder?: string;
    childSamples?: string[];
    tags?: string[];
    frontmatter?: Record<string, string>;
    excerpt?: string;
}

interface ConceptPrototypeEntry {
    id: string;
    domain: CoarseDomain;
    dims: number;
    positiveBits: Uint8Array[];
    positives: QuantizedVectorRecord[];
    negatives: QuantizedVectorRecord[];
}

interface IconVector {
    tokens: string[];
    tokenWeights: Map<string, number>;
    normalized: Map<string, number>;
    domains: Set<string>;
}

interface QueryContext {
    filename: string;
    lowerName: string;
    extension: string;
    parentFolder: string;
    pathDepth: number;
    isFolder: boolean;
}

const MAX_CACHE_SIZE = 512;
const DEFAULT_TOP_K = 3;
const DEFAULT_MIN_SCORE = 0.25;
const THREE_GRAM_MIN_LENGTH = 5;
const THREE_GRAM_MAX_LENGTH = 16;

const FILE_EXTENSION_DOMAINS: Record<string, string[]> = {
    '.py': ['python', 'code', 'terminal'],
    '.js': ['javascript', 'code', 'terminal'],
    '.ts': ['typescript', 'code', 'terminal'],
    '.jsx': ['react', 'code', 'layout'],
    '.tsx': ['react', 'code', 'layout'],
    '.java': ['java', 'code', 'terminal'],
    '.cpp': ['code', 'terminal', 'cpu'],
    '.c': ['code', 'terminal', 'cpu'],
    '.go': ['go', 'code', 'server'],
    '.rs': ['rust', 'code', 'terminal'],
    '.rb': ['ruby', 'code', 'terminal'],
    '.php': ['php', 'code', 'server'],
    '.swift': ['swift', 'code', 'terminal'],
    '.kt': ['kotlin', 'code', 'terminal'],
    '.sql': ['database', 'server', 'code'],
    '.json': ['braces', 'code', 'database'],
    '.yaml': ['file-text', 'code', 'database'],
    '.yml': ['file-text', 'code', 'database'],
    '.toml': ['file-text', 'code', 'database'],
    '.xml': ['file-text', 'code', 'database'],
    '.html': ['layout', 'code', 'monitor'],
    '.css': ['palette', 'code', 'layout'],
    '.scss': ['palette', 'code', 'layout'],
    '.md': ['file-text', 'pen-tool', 'notebook'],
    '.txt': ['file-text', 'notebook'],
    '.pdf': ['file-text', 'book-open'],
    '.docx': ['file-text', 'notebook'],
    '.png': ['image', 'photo', 'layout'],
    '.jpg': ['image', 'photo', 'layout'],
    '.jpeg': ['image', 'photo', 'layout'],
    '.gif': ['image', 'film', 'layout'],
    '.svg': ['image', 'layout', 'pen-tool'],
    '.mp3': ['music', 'headphones', 'audio'],
    '.wav': ['music', 'headphones', 'audio'],
    '.mp4': ['video', 'film', 'camera'],
    '.mov': ['video', 'film', 'camera'],
    '.zip': ['archive', 'package', 'box'],
    '.tar': ['archive', 'package', 'box'],
    '.gz': ['archive', 'package', 'box'],
    '.env': ['lock', 'key', 'shield-check'],
    '.gitignore': ['git-branch', 'code', 'terminal'],
    '.dockerfile': ['docker', 'server', 'box']
};

const FOLDER_HINT_DOMAINS: Record<string, string[]> = {
    'quotes': ['quote', 'sparkles', 'book-open'],
    'quote': ['quote', 'sparkles', 'book-open'],
    'statements': ['quote', 'lightbulb', 'brain'],
    'statement': ['quote', 'lightbulb', 'brain'],
    'questions': ['help-circle', 'lightbulb', 'compass'],
    'question': ['help-circle', 'lightbulb', 'compass'],
    'people': ['users', 'user', 'contact'],
    'dots': ['circle-dot', 'layers', 'sparkles'],
    'things': ['circle-dot', 'layers', 'sparkles'],
    'thing': ['circle-dot', 'layers', 'sparkles'],
    'sources': ['book-open', 'bookmark', 'library'],
    'books': ['book-open', 'book', 'library'],
    'book': ['book-open', 'book', 'library'],
    'movies': ['film', 'video', 'tv'],
    'movie': ['film', 'video', 'tv'],
    'films': ['film', 'video', 'tv'],
    'film': ['film', 'video', 'tv'],
    'games': ['gamepad-2', 'sword', 'trophy'],
    'game': ['gamepad-2', 'sword', 'trophy'],
    'podcasts': ['mic', 'headphones', 'radio'],
    'podcast': ['mic', 'headphones', 'radio'],
    'articles': ['file-text', 'newspaper', 'pen-tool'],
    'article': ['file-text', 'newspaper', 'pen-tool'],
    'papers': ['file-text', 'book-open', 'bookmark'],
    'paper': ['file-text', 'book-open', 'bookmark'],
    'tv': ['tv', 'film', 'video'],
    'songs': ['music', 'disc', 'headphones'],
    'song': ['music', 'disc', 'headphones'],
    'works': ['folder-kanban', 'layers', 'briefcase'],
    'work': ['folder-kanban', 'layers', 'briefcase'],
    'clippings': ['scissors', 'bookmark', 'newspaper'],
    'cards': ['credit-card', 'layers', 'layout'],
    'maps': ['map', 'compass', 'list-tree'],
    'atlas': ['map', 'globe', 'compass'],
    'calendar': ['calendar', 'clock', 'calendar-days'],
    'daily': ['calendar', 'sun', 'book-open'],
    'days': ['calendar', 'sun', 'clock'],
    'day': ['calendar', 'sun', 'clock'],
    'prompts': ['terminal', 'lightbulb', 'sparkles'],
    'habits': ['repeat', 'flame', 'calendar-check'],
    'fitness': ['dumbbell', 'heart-pulse', 'activity'],
    'recipes': ['utensils', 'coffee', 'cake'],
    'finance': ['dollar-sign', 'wallet', 'receipt'],
    'taxes': ['dollar-sign', 'receipt', 'file-text'],
    'tax': ['dollar-sign', 'receipt', 'file-text'],
    'areas': ['layout-grid', 'layers', 'compass'],
    'area': ['layout-grid', 'layers', 'compass'],
    'efforts': ['zap', 'target', 'folder-kanban'],
    'effort': ['zap', 'target', 'folder-kanban'],
    'household': ['home', 'heart', 'users'],
    'newsletters': ['mail', 'newspaper', 'send'],
    'newsletter': ['mail', 'newspaper', 'send'],
    'workshops': ['users', 'briefcase', 'presentation'],
    'workshop': ['users', 'briefcase', 'presentation'],
    'conferences': ['users', 'mic', 'globe'],
    'conference': ['users', 'mic', 'globe'],
    'entertainment': ['palette', 'film', 'music'],
    'inbox': ['inbox', 'plus-circle', 'sparkles'],
    '+': ['inbox', 'plus-circle', 'sparkles'],
    'projects': ['folder-kanban', 'layers', 'briefcase'],
    'notes': ['notebook', 'folder', 'file-text'],
    'documents': ['folder', 'file-text', 'book-open'],
    'images': ['image', 'folder', 'photo'],
    'videos': ['video', 'folder', 'film'],
    'music': ['music', 'folder', 'headphones'],
    'downloads': ['download', 'folder', 'package'],
    'archives': ['archive', 'folder', 'package'],
    'src': ['code', 'folder', 'terminal'],
    'source': ['code', 'folder', 'terminal'],
    'lib': ['code', 'folder', 'terminal'],
    'components': ['layout', 'code', 'folder'],
    'pages': ['layout', 'code', 'folder'],
    'styles': ['palette', 'code', 'folder'],
    'assets': ['folder', 'image', 'layers'],
    'public': ['globe', 'folder', 'server'],
    'tests': ['check-square', 'code', 'folder'],
    'config': ['settings', 'code', 'folder'],
    'scripts': ['terminal', 'code', 'folder'],
    'docs': ['book-open', 'folder', 'file-text'],
    'templates': ['layout', 'folder', 'file-text'],
    'resources': ['package', 'folder', 'box'],
    'resource': ['package', 'folder', 'box'],
    'reviews': ['search', 'calendar', 'check-square'],
    'review': ['search', 'calendar', 'check-square'],
    'records': ['calendar', 'clock', 'archive'],
    'record': ['calendar', 'clock', 'archive'],
    'meetings': ['calendar', 'clock', 'users'],
    'meeting': ['calendar', 'clock', 'users'],
    'ideas': ['lightbulb', 'brain', 'sparkles'],
    'idea': ['lightbulb', 'brain', 'sparkles'],
    'data': ['database', 'server', 'folder'],
    'backend': ['server', 'folder', 'code'],
    'frontend': ['layout', 'folder', 'code'],
    'api': ['webhook', 'server', 'folder'],
    'utils': ['wrench', 'code', 'folder'],
    'helpers': ['wrench', 'code', 'folder'],
    'models': ['database', 'code', 'folder'],
    'views': ['layout', 'folder', 'monitor'],
    'controllers': ['server', 'code', 'folder'],
    'routes': ['navigation', 'code', 'folder'],
    'middleware': ['server', 'code', 'gear'],
    'migrations': ['database', 'code', 'folder'],
    'seeds': ['database', 'code', 'folder'],
    'logs': ['file-text', 'clock', 'folder'],
    'build': ['box', 'code', 'folder'],
    'dist': ['package', 'box', 'folder'],
    'node_modules': ['package', 'box', 'folder'],
    'venv': ['box', 'python', 'folder'],
    'obsidian': ['settings', 'folder', 'code']
};

const LEADING_EMOJI_RE = /^[\p{Extended_Pictographic}\p{Emoji_Presentation}\uFE0F\u200D\s]+/u;
const NON_WORD_UNICODE_RE = /[^\p{L}\p{N}\s_-]/gu;

export function cleanSemanticTitle(title: string): string {
    if (!title) return '';
    return title
        .replace(LEADING_EMOJI_RE, '')                                                       // Strip leading emojis/pictographs
        .replace(/^\d{4}[-_.]\d{2}[-_.]\d{2}[-_.]?/, '')                                     // Strip dates (e.g. 2026-08-24-, 2026.08.24)
        .replace(/^\d{2}[-_.]\d{2}[-_.]\d{4}[-_.]?/, '')                                     // Strip dates (e.g. 24-08-2026-)
        .replace(/^\d{8,14}[\s._-]+/, '')                                                    // Strip Zettelkasten compact IDs (e.g. 20270102-note)
        .replace(/^v?\d+([._-]\d+)*[\s._-]+/i, '')                                           // Strip version/chapter prefixes (e.g. v1.0.3_, 01_, 1.2.)
        .replace(LEADING_EMOJI_RE, '')                                                       // Strip emojis placed after ID/date prefix
        .replace(/\.(md|png|svg|txt|json|py|js|ts|jsx|tsx|java|cpp|c|go|rs|rb|php|swift|kt|sql|yaml|yml|toml|xml|html|css|scss|pdf|docx|mp3|wav|mp4|mov|zip|tar|gz|env|canvas)$/i, '')
        .replace(/([a-z])([A-Z])/g, '$1 $2')                                                 // Split camelCase
        .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')                                           // Split acronyms
        .replace(/[\s._-]+/g, ' ')                                                           // Convert separators to spaces
        .trim();
}

export const ICON_SYNONYMS: Record<string, string[]> = {
    'trash-2': ['delete', 'remove', 'bin', 'garbage', 'rubbish', 'discard', 'cleanup', 'purge', 'clear', 'erase', 'junk', 'recycle-bin', 'destroy'],
    'trash': ['delete', 'remove', 'bin', 'garbage', 'rubbish', 'discard', 'cleanup', 'purge', 'clear', 'erase', 'junk', 'recycle-bin'],
    'database': ['sql', 'database', 'postgres', 'mysql', 'sqlite', 'mongodb', 'redis', 'storage', 'data', 'schema', 'query', 'records', 'tables', 'db', 'dataset', 'orm', 'migrations'],
    'shield-check': ['security', 'protection', 'privacy', 'auth', 'authentication', 'firewall', 'safe', 'guard', 'defense', 'secure', 'verified', 'antivirus', 'shield', 'permission'],
    'shield': ['security', 'protection', 'privacy', 'auth', 'authentication', 'firewall', 'safe', 'guard', 'defense', 'secure'],
    'lock': ['password', 'credentials', 'secrets', 'vault', 'private', 'tokens', 'keys', 'encryption', 'confidential', 'secure', 'protect', 'restricted'],
    'key': ['password', 'credentials', 'access', 'token', 'apikey', 'key', 'license', 'secret', 'auth', 'unlock'],
    'wrench': ['config', 'settings', 'configuration', 'setup', 'tools', 'repair', 'maintenance', 'options', 'preferences', 'tweaks', 'service', 'util', 'utilities'],
    'settings': ['config', 'settings', 'configuration', 'setup', 'options', 'preferences', 'system', 'admin', 'properties'],
    'zap': ['speed', 'fast', 'quick', 'energy', 'power', 'lightning', 'electricity', 'charge', 'performance', 'boost', 'turbo', 'instant', 'flash', 'action'],
    'flame': ['hot', 'fire', 'burn', 'streak', 'trending', 'passion', 'popular', 'energy', 'vitality', 'warmth'],
    'utensils': ['food', 'cooking', 'recipe', 'recipes', 'meal', 'dinner', 'lunch', 'breakfast', 'diet', 'nutrition', 'kitchen', 'restaurant', 'cafe', 'baking', 'culinary', 'dish', 'cook'],
    'coffee': ['coffee', 'tea', 'cafe', 'break', 'morning', 'espresso', 'drink', 'beverage', 'caffeine', 'mug'],
    'dollar-sign': ['finance', 'money', 'budget', 'rent', 'expense', 'income', 'salary', 'payment', 'billing', 'invoice', 'currency', 'cash', 'crypto', 'investment', 'stocks', 'trading', 'banking', 'revenue', 'tax', 'profit', 'cost'],
    'banknote': ['money', 'cash', 'finance', 'payment', 'salary', 'currency', 'funds', 'wealth'],
    'wallet': ['money', 'crypto', 'wallet', 'finances', 'payment', 'savings', 'budget', 'assets'],
    'credit-card': ['payment', 'billing', 'checkout', 'card', 'subscription', 'transaction', 'visa', 'mastercard', 'purchase'],
    'receipt': ['receipt', 'invoice', 'bill', 'expense', 'proof', 'transaction', 'statement', 'accounting', 'tax', 'taxes'],
    'heart-pulse': ['health', 'fitness', 'workout', 'exercise', 'gym', 'medical', 'cardio', 'doctor', 'hospital', 'medicine', 'wellness', 'body', 'training', 'pulse', 'vital', 'heart', 'healthcare'],
    'activity': ['activity', 'fitness', 'workout', 'analytics', 'performance', 'metrics', 'stats', 'pulse', 'monitoring'],
    'stethoscope': ['medical', 'doctor', 'clinic', 'health', 'hospital', 'medicine', 'checkup', 'physician'],
    'dumbbell': ['gym', 'fitness', 'workout', 'exercise', 'weightlifting', 'bodybuilding', 'strength', 'training', 'muscles'],
    'graduation-cap': ['education', 'study', 'school', 'university', 'college', 'course', 'degree', 'learning', 'lesson', 'lecture', 'student', 'exam', 'academy', 'homework', 'tutorial', 'diploma', 'academic', 'syllabus', 'session', 'semester', 'curriculum', 'high-school', 'ucla'],
    'book-open': ['reading', 'books', 'book', 'literature', 'library', 'documentation', 'notes', 'novel', 'study', 'research', 'guide', 'manual', 'reference'],
    'book': ['book', 'reading', 'novel', 'manual', 'handbook', 'guide', 'textbook'],
    'palette': ['design', 'art', 'color', 'theme', 'ui', 'ux', 'drawing', 'illustration', 'graphic', 'visual', 'creative', 'paint', 'sketch', 'styling'],
    'brush': ['art', 'paint', 'painting', 'drawing', 'creative', 'brush', 'artwork', 'canvas', 'illustration'],
    'camera': ['photo', 'photography', 'pictures', 'gallery', 'camera', 'snapshots', 'wallpaper', 'media', 'shots', 'capture'],
    'image': ['picture', 'photo', 'graphic', 'wallpaper', 'screenshot', 'artwork', 'banner', 'illustration'],
    'video': ['movie', 'film', 'video', 'youtube', 'stream', 'recording', 'cinema', 'clip', 'broadcast', 'vlog', 'footage'],
    'film': ['movie', 'cinema', 'film', 'video', 'production', 'theatre', 'show'],
    'music': ['audio', 'music', 'song', 'sound', 'podcast', 'playlist', 'track', 'album', 'tune', 'melody', 'headphones', 'radio', 'beats', 'spotify'],
    'headphones': ['music', 'audio', 'podcast', 'listening', 'sound', 'earphones', 'beats'],
    'mic': ['podcast', 'recording', 'audio', 'voice', 'interview', 'microphone', 'speech', 'talk'],
    'compass': ['travel', 'trip', 'journey', 'navigation', 'direction', 'vacation', 'destination', 'location', 'tour', 'explore', 'adventure', 'route', 'philosophy', 'guidance', 'vision'],
    'map-pin': ['location', 'place', 'address', 'destination', 'spot', 'venue', 'coordinates', 'pin', 'geo', 'travel'],
    'plane': ['flight', 'travel', 'trip', 'vacation', 'airport', 'holiday', 'voyage', 'flying', 'tourism', 'itinerary', 'paris', 'flight-ticket'],
    'calendar': ['schedule', 'meeting', 'standup', 'events', 'appointment', 'timeline', 'agenda', 'deadline', 'reminder', 'time', 'date', 'planning', 'daily', 'weekly', 'monthly'],
    'clock': ['time', 'timer', 'history', 'deadline', 'schedule', 'clock', 'duration', 'stopwatch', 'hours', 'minutes', 'tracking'],
    'check-square': ['tasks', 'todo', 'checklist', 'goals', 'milestone', 'action-items', 'progress', 'tracker', 'objectives', 'done', 'completed'],
    'target': ['goals', 'milestone', 'target', 'objective', 'aim', 'focus', 'accuracy', 'strategy', 'kpi', 'okr'],
    'git-branch': ['github', 'git', 'version-control', 'branch', 'repository', 'commit', 'pr', 'pull-request', 'merge', 'repo'],
    'terminal': ['terminal', 'console', 'bash', 'command-line', 'cli', 'shell', 'scripts', 'powershell', 'zsh', 'exec'],
    'code': ['code', 'programming', 'developer', 'software', 'source', 'script', 'algorithm', 'syntax', 'function'],
    'cpu': ['hardware', 'processor', 'chip', 'cpu', 'computer', 'system', 'performance', 'benchmark', 'tech', 'device', 'deeplearning', 'neuralnet', 'ai', 'ml', 'weights'],
    'server': ['server', 'backend', 'hosting', 'infrastructure', 'node', 'cluster', 'deployment', 'sysadmin', 'api'],
    'cloud': ['cloud', 'aws', 'azure', 'gcp', 'hosting', 'storage', 'backup', 'network', 'online', 'sync'],
    'mail': ['email', 'newsletter', 'inbox', 'messages', 'contact', 'communication', 'letters', 'outbox', 'correspondence', 'mail'],
    'send': ['send', 'submit', 'dispatch', 'forward', 'outbox', 'publish', 'deliver'],
    'message-square': ['chat', 'conversation', 'discussion', 'comments', 'feedback', 'messages', 'talk', 'forum', 'community'],
    'brain': ['ideas', 'thoughts', 'concept', 'thinking', 'mindset', 'philosophy', 'innovation', 'brainstorm', 'wisdom', 'reflection', 'insights', 'psychology', 'iq', 'mental', 'ai', 'intellect'],
    'lightbulb': ['idea', 'tips', 'insight', 'creativity', 'invention', 'solution', 'inspiration', 'eureka', 'bright', 'trick'],
    'sparkles': ['magic', 'ai', 'generative', 'special', 'clean', 'awesome', 'shine', 'glow', 'wonder', 'glamour', 'new', 'meditation', 'zen', 'mindfulness', 'spark', 'sparks', 'ideaverse', 'callout', 'callouts'],
    'file-text': ['notes', 'documentation', 'article', 'docs', 'readme', 'changelog', 'paper', 'summary', 'report', 'draft', 'memo', 'manuscript', 'content'],
    'pen-tool': ['writing', 'author', 'authoring', 'blog', 'draft', 'story', 'novel', 'literature', 'pen', 'vector', 'compose', 'essay'],
    'scale': ['legal', 'law', 'contract', 'contracts', 'agreement', 'agreements', 'terms', 'policy', 'compliance', 'court', 'justice', 'rules', 'regulations', 'lawyer', 'attorney', 'nda'],
    'gavel': ['court', 'judge', 'legal', 'law', 'verdict', 'ruling', 'auction', 'bidding'],
    'microscope': ['science', 'research', 'lab', 'biology', 'chemistry', 'physics', 'experiment', 'scientific', 'analysis', 'hypothesis', 'investigation'],
    'flask-conical': ['chemistry', 'experiment', 'formula', 'lab', 'science', 'potion', 'reaction', 'test'],
    'leaf': ['nature', 'plants', 'garden', 'ecology', 'environment', 'trees', 'flowers', 'green', 'agriculture', 'botany', 'organic', 'sustainability'],
    'tree-pine': ['nature', 'forest', 'trees', 'woods', 'environment', 'camping', 'outdoor', 'park'],
    'sun': ['weather', 'summer', 'day', 'light', 'morning', 'bright', 'sunny', 'energy', 'solar', 'warm'],
    'moon': ['night', 'dark', 'evening', 'sleep', 'dream', 'lunar', 'nocturnal', 'astronomy'],
    'gamepad-2': ['gaming', 'games', 'game', 'chess', 'rpg', 'playstation', 'xbox', 'nintendo', 'steam', 'quest', 'arcade', 'achievement', 'esports', 'videogames'],
    'sword': ['combat', 'rpg', 'war', 'attack', 'weapon', 'fight', 'strategy', 'defense', 'adventure'],
    'trophy': ['reward', 'winner', 'achievement', 'championship', 'contest', 'award', 'victory', 'gold', 'medal', 'rank'],
    'users': ['people', 'team', 'family', 'friends', 'contacts', 'community', 'clients', 'members', 'profile', 'colleagues', 'staff', 'group', 'audience', 'workshop', 'workshops', 'conference', 'conferences'],
    'user': ['profile', 'account', 'person', 'individual', 'avatar', 'identity', 'bio', 'resume', 'cv'],
    'shopping-cart': ['shopping', 'cart', 'buy', 'purchases', 'orders', 'ecommerce', 'products', 'market', 'checkout', 'storefront'],
    'shopping-bag': ['shopping', 'bag', 'boutique', 'merchandise', 'retail', 'fashion', 'goods'],
    'package': ['package', 'box', 'delivery', 'shipping', 'cargo', 'product', 'parcel', 'supplies', 'inventory'],
    'bell': ['notification', 'alerts', 'warnings', 'notices', 'urgent', 'important', 'announcements', 'alarms', 'subscribe'],
    'bookmark': ['bookmark', 'save', 'saved', 'favorites', 'reading-list', 'reference', 'pinned'],
    'star': ['star', 'featured', 'important', 'favorite', 'rating', 'vip', 'premium', 'best', 'highlight'],
    'folder-kanban': ['project', 'kanban', 'sprint', 'board', 'scrum', 'agile', 'workflow', 'management', 'roadmap', 'tracker'],
    'repeat': ['habit', 'routines', 'repeat', 'loop', 'cycle', 'recurring', 'daily-habit', 'frequency', 'practice', 'refresh'],
    'quote': ['quotes', 'sayings', 'proverbs', 'citation', 'wisdom', 'motto', 'statement', 'aphorism'],
    'yin-yang': ['yin', 'yang', 'yin-yang', 'yinyang', 'taoism', 'daoism', 'balance', 'dualism', 'harmony', 'zen', 'opposite', 'contrast'],
    'layout': ['layout', 'ui', 'ux', 'frontend', 'components', 'interface', 'template', 'wireframe', 'view', 'grid', 'drag-drop'],
    'help-circle': ['question', 'questions', 'faq', 'help', 'ask', 'inquiry', 'curiosity', 'mystery', 'unknown', 'how-to'],
    'inbox': ['inbox', 'capture', 'incoming', 'collect', 'plus', 'add', 'new-item'],
    'circle-dot': ['circle', 'dot', 'dots', 'enso', 'ouroboros', 'infinity', 'cycle', 'atomic', 'core'],
    'home': ['home', 'house', 'home-base', 'dashboard', 'hub', 'home-pro', 'start']
};

interface PostingItem {
    iconId: string;
    weight: number;
}

const HIGH_PRIORITY_CATEGORIES = AUTO_ICON_CATEGORIES
    .filter(cat => (cat.priority || 0) >= 110)
    .map(cat => {
        const raw: string[] = [];
        if (cat.lucide) raw.push(cat.lucide);
        if (cat.lucides) raw.push(...cat.lucides);
        return {
            rex: cat.rex,
            uniqueIcons: Array.from(new Set(raw))
        };
    })
    .filter(cat => cat.uniqueIcons.length > 0);

/** Canonical alias tie-breakers for ambiguous vault folder/file names during margin-gated disambiguation. */
const AMBIGUOUS_ALIAS_TIEBREAKERS: Readonly<Record<string, readonly string[]>> = {
    archive: ['archive', 'box', 'package'],
    archives: ['archive', 'box', 'package'],
    taxes: ['receipt', 'dollar-sign', 'file-text'],
    tax: ['receipt', 'dollar-sign', 'file-text'],
    contracts: ['scale', 'gavel', 'file-text'],
    contract: ['scale', 'gavel', 'file-text'],
    agreement: ['scale', 'file-text'],
    agreements: ['scale', 'file-text'],
    nda: ['scale', 'lock', 'shield-check'],
    logs: ['file-text', 'clock', 'terminal'],
    log: ['file-text', 'clock', 'terminal'],
    notes: ['notebook', 'file-text', 'book-open'],
    data: ['database', 'server', 'layers'],
    backup: ['hard-drive', 'cloud', 'archive'],
    backups: ['hard-drive', 'cloud', 'archive'],
    finance: ['banknote', 'dollar-sign', 'wallet'],
    finances: ['banknote', 'dollar-sign', 'wallet'],
    journal: ['calendar', 'book-open', 'pen-tool'],
    daily: ['calendar', 'sun', 'clock']
};

/** Pre-computed flat brand entries to avoid Object.entries() allocation on every lookup. */
interface BrandEntry {
    brand: string;
    primaryIcon: string;
}

const GENERIC_MODIFIER_WORDS = new Set([
    'quick', 'fast', 'slow', 'big', 'small', 'new', 'old', 'good', 'bad', 'best',
    'my', 'our', 'daily', 'weekly', 'monthly', 'annual', 'morning', 'evening', 'night',
    'temp', 'tmp', 'draft', 'final', 'copy', 'test', 'sample', 'general', 'misc', 'notes', 'note'
]);

const QUERY_CACHE_TTL_MS = 300000;
const DENSE_EMBED_BATCH_SIZE = 16;

function nowMs(): number {
    return typeof performance !== 'undefined' && typeof performance.now === 'function'
        ? performance.now()
        : Date.now();
}

export class EmbeddingModel {
    private plugin: IColorfulFoldersPlugin;
    private iconVectors: Map<string, IconVector> = new Map();
    private cleanIconIdMap: Map<string, string> = new Map();
    private synonymExactMap: Map<string, string> = new Map();
    private vectorNorms: Map<string, number> = new Map();
    private tokenIdf: Map<string, number> = new Map();
    private isInitialized = false;
    private queryCache: LRUCache<string, { result: VectorMatchResult[]; timestamp: number }> = new LRUCache(MAX_CACHE_SIZE);
    private cacheHitCount = 0;
    private cacheMissCount = 0;
    private conceptPrototypes: Map<string, ConceptPrototypeEntry> = new Map();
    private activeCacheNamespace = '';
    private lastTelemetry: EmbeddingTelemetry | null = null;
    private invertedIndex: Map<string, PostingItem[]> = new Map();

    // Derived from CONCEPT_ANCHORS for full backward compatibility with all 47 concept keys.
    private static readonly DENSE_CONCEPTS: Record<string, { prompt: string; icons: string[] }> = Object.fromEntries(
        Object.entries(CONCEPT_ANCHORS).map(([key, def]) => [key, { prompt: def.prompt, icons: [...def.icons] }])
    );

    public getConceptAnchors(): Readonly<Record<string, ConceptAnchorDefinition>> {
        return CONCEPT_ANCHORS;
    }

    private static readonly BRAND_DICTIONARY: Record<string, string[]> = {
        amazon: ['simple-icons-amazon', 'shopping-cart', 'package', 'store'],
        aws: ['simple-icons-amazonaws', 'cloud', 'server', 'database'],
        python: ['simple-icons-python', 'code', 'terminal', 'cpu'],
        react: ['simple-icons-react', 'code', 'atom', 'layers'],
        javascript: ['simple-icons-javascript', 'code', 'file-text'],
        typescript: ['simple-icons-typescript', 'code', 'file-text'],
        node: ['simple-icons-nodedotjs', 'code', 'server'],
        docker: ['simple-icons-docker', 'box', 'container', 'server'],
        github: ['simple-icons-github', 'code-2', 'git-branch', 'terminal'],
        gitlab: ['simple-icons-gitlab', 'code-2', 'git-branch', 'terminal'],
        youtube: ['simple-icons-youtube', 'video', 'play-circle', 'tv'],
        netflix: ['video', 'film', 'tv'],
        spotify: ['simple-icons-spotify', 'music', 'headphones', 'disc'],
        notion: ['notebook', 'file-text', 'layers'],
        figma: ['simple-icons-figma', 'pen-tool', 'layout', 'palette'],
        slack: ['message-square', 'hash', 'users'],
        discord: ['message-circle', 'headphones', 'gamepad-2'],
        twitter: ['simple-icons-x', 'message-circle', 'share-2'],
        x: ['simple-icons-x', 'share-2'],
        google: ['simple-icons-google', 'chrome', 'globe', 'search'],
        chrome: ['simple-icons-googlechrome', 'globe', 'search'],
        vscode: ['simple-icons-visualstudiocode', 'code', 'terminal'],
        obsidian: ['simple-icons-obsidian', 'notebook', 'book-open', 'file-text'],
        markdown: ['simple-icons-markdown', 'file-text', 'pen-tool']
    };

    private static readonly BRAND_ENTRIES: readonly BrandEntry[] = Object.entries(EmbeddingModel.BRAND_DICTIONARY)
        .map(([brand, candidates]) => ({ brand, primaryIcon: candidates[0] }));

    private static readonly STOP_WORDS = new Set([
        'a', 'about', 'above', 'after', 'again', 'against', 'all', 'am', 'an', 'and', 'any', 'are', "aren't", 'as', 'at',
        'be', 'because', 'been', 'before', 'being', 'below', 'between', 'both', 'but', 'by', 'can', 'could', 'did', 'do',
        'does', 'doing', 'down', 'during', 'each', 'everybody', 'everyone', 'few', 'for', 'from', 'further', 'get', 'getting',
        'got', 'had', 'has', 'have', 'he', 'her', 'here', 'him', 'himself', 'his', 'hit', 'how', 'i', 'if', 'in', 'into',
        'is', 'it', 'its', 'itself', 'just', 'me', 'more', 'most', 'my', 'myself', 'no', 'nor', 'not', 'now', 'of', 'off',
        'on', 'once', 'only', 'or', 'other', 'our', 'ours', 'out', 'over', 'own', 'plan', 'plans', 'same', 'she', 'should',
        'so', 'some', 'such', 'than', 'that', 'the', 'their', 'theirs', 'them', 'themselves', 'then', 'there', 'these',
        'they', 'this', 'those', 'through', 'to', 'too', 'under', 'until', 'up', 'very', 'was', 'we', 'were', 'what', 'when',
        'where', 'which', 'while', 'who', 'whom', 'why', 'with', 'you', 'your', 'yours', 'yourself', 'yourselves'
    ]);

    private static readonly THREE_GRAM_CACHE = new LRUCache<string, string[]>(1024);

    constructor(plugin: IColorfulFoldersPlugin) {
        this.plugin = plugin;
    }

    public getPrefixTemplate(): PrefixTemplateConfig {
        const settings = this.plugin?.settings;
        const isCustom = settings?.embeddingEngine === 'custom';
        const model = isCustom ? (settings?.embeddingCustomModel || 'bge-m3').trim() : 'builtin-idf-v2';
        if (!isCustom) {
            return resolvePrefixTemplate(model, 'noop');
        }
        return resolvePrefixTemplate(
            model,
            settings?.embeddingPrefixTemplate,
            settings?.embeddingQueryPrefix,
            settings?.embeddingAnchorPrefix
        );
    }

    public getProviderMeta(): EmbeddingProviderMeta {
        const settings = this.plugin?.settings;
        const isCustom = settings?.embeddingEngine === 'custom';
        const model = isCustom ? (settings?.embeddingCustomModel || 'bge-m3').trim() : 'builtin-idf-v2';
        const endpoint = isCustom ? (settings?.embeddingCustomEndpoint || 'http://localhost:11434').trim().replace(/\/+$/, '') : 'local';
        const rawDims = settings?.embeddingDimensions;
        const dimensions = typeof rawDims === 'number' && Number.isInteger(rawDims) && rawDims > 0 ? rawDims : 0;
        const rawQuant = settings?.embeddingQuantization;
        const quantization: EmbeddingQuantizationMode = rawQuant === 'int8' || rawQuant === 'bit' ? rawQuant : 'float32';
        const prefixCfg = this.getPrefixTemplate();
        return {
            provider: isCustom ? 'custom' : 'builtin',
            model,
            endpoint,
            dimensions,
            quantization,
            templateVersion: PROMPT_TEMPLATE_VERSION,
            conceptSetVersion: CONCEPT_SET_VERSION,
            anchorContentHash: CONCEPT_ANCHOR_HASH,
            prefixTemplateId: prefixCfg.id,
            matryoshkaEnabled: isCustom && isMatryoshkaSupported(model, settings?.embeddingMatryoshkaModels)
        };
    }

    public getLastTelemetry(): EmbeddingTelemetry | null {
        return this.lastTelemetry;
    }

    public getStoredConceptMemoryBytes(): number {
        let bytes = 0;
        this.conceptPrototypes.forEach(entry => {
            bytes += estimateVectorMemoryBytes(entry.positives);
            bytes += estimateVectorMemoryBytes(entry.negatives);
            for (const bits of entry.positiveBits) {
                bytes += bits.byteLength;
            }
        });
        return bytes;
    }

    public invalidateDenseCache(): void {
        this.conceptPrototypes.clear();
    }

    private syncCacheNamespace(): EmbeddingProviderMeta {
        const meta = this.getProviderMeta();
        const ns = buildVersionedCacheKey(meta, '');
        if (this.activeCacheNamespace !== ns) {
            this.queryCache.clear();
            this.conceptPrototypes.clear();
            this.activeCacheNamespace = ns;
        }
        return meta;
    }

    private recordTelemetry(
        meta: EmbeddingProviderMeta,
        modeUsed: EmbeddingModeUsed,
        startMs: number,
        results: readonly VectorMatchResult[],
        opts: {
            cacheHit: boolean;
            disambiguated: boolean;
            abstained?: boolean;
            tieBreakerCalled?: boolean;
            shortlistSize?: number;
            coarseDomain?: CoarseDomain | null;
            fallbackReason?: string;
            dimensions?: number;
        }
    ): void {
        const margin = results.length >= 2
            ? Math.max(0, results[0].score - results[1].score)
            : (results[0]?.score ?? 0);
        this.lastTelemetry = {
            modeUsed,
            latencyMs: Math.max(0, nowMs() - startMs),
            margin,
            cacheHit: opts.cacheHit,
            disambiguated: opts.disambiguated,
            abstained: opts.abstained ?? false,
            tieBreakerCalled: opts.tieBreakerCalled ?? false,
            shortlistSize: opts.shortlistSize,
            coarseDomain: opts.coarseDomain ?? null,
            fallbackReason: opts.fallbackReason,
            dimensions: opts.dimensions,
            providerMeta: meta
        };
    }

    public getCacheStats(): { hits: number; misses: number; size: number } {
        return {
            hits: this.cacheHitCount,
            misses: this.cacheMissCount,
            size: this.queryCache.size
        };
    }

    public clearCache(): void {
        this.queryCache.clear();
        this.conceptPrototypes.clear();
        this.cacheHitCount = 0;
        this.cacheMissCount = 0;
    }

    private extractCleanIconId(iconId: string): string {
        return iconId
            .replace(/^(lucide-|simple-icons-|si-|tabler-|fa-solid-|fa-regular-|bx-|octicon-|ra-|cf-|bi-|ri-|feather-|brand-)/i, '')
            .toLowerCase();
    }

    public initializeIndex(): void {
        if (this.isInitialized) return;

        this.cleanIconIdMap.clear();
        this.synonymExactMap.clear();

        // 1. Index Comprehensive Icon Synonyms Lexicon (Highest priority: 5.0)
        for (const [iconId, synonyms] of Object.entries(ICON_SYNONYMS)) {
            const vector = this.getOrCreateVector(iconId);
            const cleanId = this.extractCleanIconId(iconId);
            const lowerIcon = iconId.toLowerCase();
            vector.tokenWeights.set(lowerIcon, 5.0);
            vector.tokenWeights.set(cleanId, 4.5);

            this.synonymExactMap.set(lowerIcon, iconId);
            this.synonymExactMap.set(cleanId, iconId);

            for (const syn of synonyms) {
                const sLower = syn.toLowerCase();
                if (!this.synonymExactMap.has(sLower)) {
                    this.synonymExactMap.set(sLower, iconId);
                }
                const sNorm = sLower.replace(/[\s_-]+/g, '');
                if (!this.synonymExactMap.has(sNorm)) {
                    this.synonymExactMap.set(sNorm, iconId);
                }

                const weights = this.buildWeightedTokenMap(syn);
                weights.forEach((w, t) => {
                    vector.tokenWeights.set(t, (vector.tokenWeights.get(t) || 0) + w * 2.0);
                });
                vector.domains.add(syn);
            }
        }

        // 1b. Index Dense Concept Prompts into Vector Token Weights (High priority: 4.5)
        for (const [conceptKey, conceptDef] of Object.entries(EmbeddingModel.DENSE_CONCEPTS)) {
            for (let i = 0; i < conceptDef.icons.length; i++) {
                const iconId = conceptDef.icons[i];
                const vector = this.getOrCreateVector(iconId);
                const cleanId = this.extractCleanIconId(iconId);
                const rankWeight = 1.0 - (i * 0.15);
                vector.tokenWeights.set(iconId.toLowerCase(), Math.max(vector.tokenWeights.get(iconId.toLowerCase()) || 0, 4.0 * rankWeight));
                vector.tokenWeights.set(cleanId, Math.max(vector.tokenWeights.get(cleanId) || 0, 3.5 * rankWeight));

                const weights = this.buildWeightedTokenMap(conceptDef.prompt);
                weights.forEach((w, t) => {
                    vector.tokenWeights.set(t, (vector.tokenWeights.get(t) || 0) + (w * 1.8 * rankWeight));
                });
                vector.domains.add(conceptKey);
            }
        }

        for (const [brand, candidates] of Object.entries(EmbeddingModel.BRAND_DICTIONARY)) {
            for (const iconId of candidates) {
                const vector = this.getOrCreateVector(iconId);
                const weights = this.buildWeightedTokenMap(brand);
                weights.forEach((w, t) => {
                    vector.tokenWeights.set(t, (vector.tokenWeights.get(t) || 0) + w);
                });
                vector.domains.add(brand);
            }
        }

        for (const cat of AUTO_ICON_CATEGORIES) {
            const targets: string[] = [];
            if (cat.lucide) targets.push(cat.lucide);
            if (cat.lucides) targets.push(...cat.lucides);

            const rexClean = cat.rex.source
                .replace(/\\[sSwWdDbB][*+?]?/g, ' ')
                .replace(/[^a-zA-Z0-9\s|-]/g, ' ')
                .replace(/\|/g, ' ')
                .trim();
            const keywords = rexClean.split(/\s+/).filter(k => k.length >= 2);

            for (const iconId of targets) {
                const vector = this.getOrCreateVector(iconId);
                const cleanId = this.extractCleanIconId(iconId);
                vector.tokenWeights.set(iconId.toLowerCase(), 4.0);
                vector.tokenWeights.set(cleanId, 3.5);

                for (const kw of keywords) {
                    const weights = this.buildWeightedTokenMap(kw);
                    weights.forEach((w, t) => {
                        vector.tokenWeights.set(t, (vector.tokenWeights.get(t) || 0) + w * (cat.priority / 100));
                    });
                    vector.domains.add(kw);
                }
            }
        }

        const customIcons = this.plugin?.getCustomIconsMap() || {};
        for (const iconId of Object.keys(customIcons)) {
            const vector = this.getOrCreateVector(iconId);
            const cleanId = this.extractCleanIconId(iconId);

            vector.tokenWeights.set(iconId.toLowerCase(), 4.0);
            vector.tokenWeights.set(cleanId, 3.5);

            const weights = this.buildWeightedTokenMap(cleanId);
            weights.forEach((w, t) => {
                vector.tokenWeights.set(t, (vector.tokenWeights.get(t) || 0) + w * 1.5);
            });
        }

        const localIcons = this.plugin?.localFileSystemIcons || {};
        for (const iconId of Object.keys(localIcons)) {
            if (!localIcons[iconId]) continue;
            const vector = this.getOrCreateVector(iconId);
            const cleanId = this.extractCleanIconId(iconId);

            vector.tokenWeights.set(iconId.toLowerCase(), 4.0);
            vector.tokenWeights.set(cleanId, 3.5);

            const weights = this.buildWeightedTokenMap(cleanId);
            weights.forEach((w, t) => {
                vector.tokenWeights.set(t, (vector.tokenWeights.get(t) || 0) + w);
            });
        }

        try {
            const obsidianIconIds = getIconIds();
            if (Array.isArray(obsidianIconIds)) {
                for (const iconId of obsidianIconIds) {
                    const vector = this.getOrCreateVector(iconId);
                    const cleanId = this.extractCleanIconId(iconId);

                    vector.tokenWeights.set(iconId.toLowerCase(), 4.0);
                    vector.tokenWeights.set(cleanId, 3.5);

                    const weights = this.buildWeightedTokenMap(cleanId);
                    weights.forEach((w, t) => {
                        vector.tokenWeights.set(t, (vector.tokenWeights.get(t) || 0) + w);
                    });
                }
            }
        } catch {
            // Ignore if getIconIds is unavailable in current runtime
        }

        // Finalize vector normalization, compute smoothed IDF weights, populate cleanIconIdMap & inverted posting lists
        this.invertedIndex.clear();
        this.vectorNorms.clear();
        this.tokenIdf.clear();

        const totalDocs = Math.max(1, this.iconVectors.size);
        const docFreq = new Map<string, number>();
        this.iconVectors.forEach(vec => {
            vec.tokenWeights.forEach((_weight, token) => {
                docFreq.set(token, (docFreq.get(token) || 0) + 1);
            });
        });

        docFreq.forEach((df, token) => {
            // Smoothed BM25-style IDF so rare semantic terms outweigh generic tokens
            const idf = Math.log(1 + (totalDocs - df + 0.5) / (df + 0.5));
            this.tokenIdf.set(token, idf);
        });

        this.iconVectors.forEach((vec, iconId) => {
            let normSq = 0;
            vec.tokenWeights.forEach((weight, token) => {
                const idf = this.tokenIdf.get(token) || 1.0;
                const tfidf = weight * idf;
                normSq += tfidf * tfidf;
                let list = this.invertedIndex.get(token);
                if (!list) {
                    list = [];
                    this.invertedIndex.set(token, list);
                }
                list.push({ iconId, weight: tfidf });
            });
            const norm = Math.sqrt(normSq) || 1.0;
            this.vectorNorms.set(iconId, norm);

            const lower = iconId.toLowerCase();
            const clean = this.extractCleanIconId(iconId);
            const normClean = clean.replace(/[\s_-]+/g, '');
            this.cleanIconIdMap.set(lower, iconId);
            this.cleanIconIdMap.set(clean, iconId);
            this.cleanIconIdMap.set(normClean, iconId);
        });

        this.isInitialized = true;
    }

    private getOrCreateVector(iconId: string): IconVector {
        let vector = this.iconVectors.get(iconId);
        if (!vector) {
            vector = {
                tokens: [],
                tokenWeights: new Map(),
                normalized: new Map(),
                domains: new Set()
            };
            this.iconVectors.set(iconId, vector);
        }
        return vector;
    }

    /**
     * Builds a weighted token map preserving full file names, full un-split phrases, and full words with high weights,
     * while retaining subword 3-grams as lower-weighted fallbacks.
     */
    private buildWeightedTokenMap(text: string): Map<string, number> {
        const tokenWeights = new Map<string, number>();

        const addToken = (tok: string, weight: number) => {
            if (!tok || tok.length < 2) return;
            const lower = tok.toLowerCase().trim();
            const current = tokenWeights.get(lower) || 0;
            tokenWeights.set(lower, Math.max(current, weight));
        };

        const clean = text
            .replace(/([a-z])([A-Z])/g, '$1 $2')
            .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
            .toLowerCase()
            .replace(NON_WORD_UNICODE_RE, ' ')
            .trim();
        if (!clean) return tokenWeights;

        // 1b. Contiguous word n-grams (2-word and 3-word phrase tokens: 4.0 weight)
        const rawWordsAll = clean.split(/[\s_-]+/).filter(w => w.length >= 2);

        // 1. Full un-split clean phrase/filename (Highest priority: 5.5)
        addToken(rawWordsAll.join(' '), 5.5);
        addToken(rawWordsAll.join(''), 5.5);
        addToken(rawWordsAll.join('-'), 5.5);
        for (let i = 0; i < rawWordsAll.length - 1; i++) {
            const pairHyphen = `${rawWordsAll[i]}-${rawWordsAll[i + 1]}`;
            const pairClean = `${rawWordsAll[i]} ${rawWordsAll[i + 1]}`;
            addToken(pairHyphen, 4.0);
            addToken(pairClean, 4.0);
            if (i < rawWordsAll.length - 2) {
                const triHyphen = `${rawWordsAll[i]}-${rawWordsAll[i + 1]}-${rawWordsAll[i + 2]}`;
                const triClean = `${rawWordsAll[i]} ${rawWordsAll[i + 1]} ${rawWordsAll[i + 2]}`;
                addToken(triHyphen, 4.0);
                addToken(triClean, 4.0);
            }
        }

        // 2. Full individual word tokens (High priority)
        const filteredWords = rawWordsAll.filter(w => !EmbeddingModel.STOP_WORDS.has(w));
        const words = filteredWords.length > 0 ? filteredWords : rawWordsAll;

        for (const w of words) {
            addToken(w, 2.5);
        }

        // 3. Subword 3-grams for partial matching fallback (Low priority)
        for (const w of words) {
            if (w.length >= THREE_GRAM_MIN_LENGTH && w.length <= THREE_GRAM_MAX_LENGTH) {
                let grams = EmbeddingModel.THREE_GRAM_CACHE.get(w);
                if (!grams) {
                    grams = [];
                    for (let i = 0; i <= w.length - 3; i++) {
                        grams.push(w.substring(i, i + 3));
                    }
                    EmbeddingModel.THREE_GRAM_CACHE.set(w, grams);
                }
                for (const g of grams) {
                    addToken(g, 0.4);
                }
            }
        }

        return tokenWeights;
    }

    public tokenizeText(text: string): string[] {
        return Array.from(this.buildWeightedTokenMap(text).keys());
    }

    private normalizeVectorFromMap(weightsMap: Map<string, number>): Map<string, number> {
        const vec = new Map<string, number>();
        let normSq = 0;
        weightsMap.forEach(v => { normSq += v * v; });
        const norm = Math.sqrt(normSq) || 1.0;
        weightsMap.forEach((v, k) => vec.set(k, v / norm));
        return vec;
    }

    private computeCosineSimilarity(vecA: Map<string, number>, vecB: Map<string, number>): number {
        let dotProduct = 0;
        const iterVec = vecA.size <= vecB.size ? vecA : vecB;
        const otherVec = iterVec === vecA ? vecB : vecA;

        iterVec.forEach((val, key) => {
            const otherVal = otherVec.get(key);
            if (otherVal !== undefined) {
                dotProduct += val * otherVal;
            }
        });

        return dotProduct;
    }

    private buildQueryContext(titleOrPath: string, isFolder = false): QueryContext {
        const parts = titleOrPath.split(/[/\\]/);
        const rawFilename = parts.pop() || titleOrPath;
        const cleaned = cleanSemanticTitle(rawFilename);
        const filename = cleaned || rawFilename.replace(/\.[a-z0-9]+$/i, '');
        const lowerName = filename.toLowerCase().trim();
        
        const lastDot = rawFilename.lastIndexOf('.');
        const extension = lastDot !== -1 ? rawFilename.substring(lastDot).toLowerCase() : '';
        
        const parentFolder = parts.length > 0 ? parts[parts.length - 1] : 'Root';
        const pathDepth = parts.length;

        return {
            filename,
            lowerName,
            extension,
            parentFolder,
            pathDepth,
            isFolder
        };
    }

    private getExtensionBoosts(extension: string): string[] {
        if (Object.prototype.hasOwnProperty.call(FILE_EXTENSION_DOMAINS, extension)) {
            const arr = FILE_EXTENSION_DOMAINS[extension];
            return Array.isArray(arr) ? arr : [];
        }
        return [];
    }

    private getFolderHintBoosts(folderName: string): string[] {
        if (!folderName) return [];
        const normalized = folderName.toLowerCase().replace(/[^a-z0-9]/g, '');
        if (Object.prototype.hasOwnProperty.call(FOLDER_HINT_DOMAINS, normalized)) {
            const arr = FOLDER_HINT_DOMAINS[normalized];
            if (Array.isArray(arr)) return arr;
        }
        const lower = folderName.toLowerCase();
        if (Object.prototype.hasOwnProperty.call(FOLDER_HINT_DOMAINS, lower)) {
            const arr = FOLDER_HINT_DOMAINS[lower];
            if (Array.isArray(arr)) return arr;
        }

        // Check 4-digit calendar years (e.g. "2020", "2024")
        if (/^\d{4}$/.test(normalized)) {
            return ['calendar', 'clock', 'calendar-days'];
        }

        // Check constituent words of folder name (e.g. "Taxes 2024" -> "taxes", "LYT Workshops" -> "workshops")
        const tokens = lower.split(/[\s._-]+/).filter(t => t.length >= 2);
        for (const tok of tokens) {
            if (Object.prototype.hasOwnProperty.call(FOLDER_HINT_DOMAINS, tok)) {
                const arr = FOLDER_HINT_DOMAINS[tok];
                if (Array.isArray(arr)) return arr;
            }
        }
        return [];
    }

    private applyContextBoost(baseScore: number, iconId: string, context: QueryContext, precalculatedTokens?: string[]): number {
        let boost = 1.0;
        const lowerIcon = iconId.toLowerCase();

        const relevantTokens = precalculatedTokens || [
            ...this.getExtensionBoosts(context.extension),
            ...(context.isFolder ? this.getFolderHintBoosts(context.parentFolder) : [])
        ];
        
        for (const token of relevantTokens) {
            const lowerToken = token.toLowerCase();
            if (lowerIcon === lowerToken || lowerIcon.includes(lowerToken) || lowerToken.includes(lowerIcon)) {
                boost *= 1.25;
                break;
            }
        }

        if (context.isFolder && context.pathDepth === 1) {
            if (['folder', 'layers', 'archive', 'box'].some(t => lowerIcon.includes(t))) {
                boost *= 1.1;
            }
        }

        return baseScore * boost;
    }

    /**
     * Margin-gated tie-breaker: only triggers when top1Score - top2Score < marginThreshold.
     * Breaks near-ties on ambiguous names (e.g., Archive/, Taxes/, Contracts/) using
     * canonical aliases, folder/extension domain hints, and exact clean ID matches.
     */
    private disambiguateIfAmbiguous(
        results: VectorMatchResult[],
        context: QueryContext,
        relevantTokens: string[],
        marginThreshold = DEFAULT_MARGIN_THRESHOLD
    ): { results: VectorMatchResult[]; disambiguated: boolean } {
        if (results.length < 2) {
            return { results, disambiguated: false };
        }
        const margin = results[0].score - results[1].score;
        if (margin >= marginThreshold) {
            return { results, disambiguated: false };
        }

        const keyTokens = context.lowerName.split(/[\s._-]+/).filter(t => t.length >= 2);
        const aliasPreferred = new Set<string>();
        const fullKey = context.lowerName.replace(/[\s._-]+/g, '');
        const directAliases = AMBIGUOUS_ALIAS_TIEBREAKERS[fullKey] || AMBIGUOUS_ALIAS_TIEBREAKERS[context.lowerName];
        if (directAliases) {
            for (const a of directAliases) aliasPreferred.add(a);
        }
        for (const tok of keyTokens) {
            const list = AMBIGUOUS_ALIAS_TIEBREAKERS[tok];
            if (list) {
                for (const a of list) aliasPreferred.add(a);
            }
        }
        const relevantSet = new Set(relevantTokens.map(t => t.toLowerCase()));

        const scored = results.map((item, idx) => {
            const clean = this.extractCleanIconId(item.iconId);
            let bonus = 0;
            if (aliasPreferred.has(clean) || aliasPreferred.has(item.iconId.toLowerCase())) {
                bonus += 0.08;
            }
            if (relevantSet.has(clean) || relevantSet.has(item.iconId.toLowerCase())) {
                bonus += 0.05;
            }
            if (clean === fullKey || clean === context.lowerName) {
                bonus += 0.04;
            }
            return { item: { ...item, score: item.score + bonus }, idx };
        });

        const changed = scored.some(s => s.item.score !== results[s.idx].score);
        if (!changed) {
            return { results, disambiguated: false };
        }
        scored.sort((a, b) => (b.item.score - a.item.score) || (a.idx - b.idx));
        return { results: scored.map(s => s.item), disambiguated: true };
    }

    public findBestIcons(titleOrPath: string, options?: { topK?: number; minScore?: number; isFolder?: boolean; queryContext?: QueryContext }): VectorMatchResult[] {
        const startMs = nowMs();
        this.initializeIndex();
        const meta = this.syncCacheNamespace();

        const topK = options?.topK ?? DEFAULT_TOP_K;
        const minScore = options?.minScore ?? DEFAULT_MIN_SCORE;
        const isFolder = options?.isFolder ?? false;
        const context = options?.queryContext ?? this.buildQueryContext(titleOrPath, isFolder);

        const normQuery = `${titleOrPath.trim().toLowerCase()}|p:${context.parentFolder.toLowerCase()}|k:${topK}|m:${minScore}|f:${isFolder ? 1 : 0}`;
        const cacheKey = buildVersionedCacheKey(meta, normQuery);
        const cached = this.queryCache.get(cacheKey);
        if (cached && Date.now() - cached.timestamp < QUERY_CACHE_TTL_MS) {
            this.cacheHitCount++;
            this.recordTelemetry(meta, 'builtin', startMs, cached.result, { cacheHit: true, disambiguated: false });
            return cached.result;
        }
        this.cacheMissCount++;

        const relevantTokens = [
            ...this.getExtensionBoosts(context.extension),
            ...(context.isFolder ? this.getFolderHintBoosts(context.parentFolder) : [])
        ];

        const directMatch = this.tryDirectDictionaryMatch(context.lowerName, topK, context);
        if (directMatch.length > 0) {
            const boostedDirect: VectorMatchResult[] = directMatch.map((r): VectorMatchResult => ({
                ...r,
                confidence: 'high',
                score: this.applyContextBoost(r.score, r.iconId, context, relevantTokens)
            })).sort((a, b) => b.score - a.score);
            const disamb = this.disambiguateIfAmbiguous(boostedDirect, context, relevantTokens);
            const enriched = disamb.results.slice(0, topK);

            this.queryCache.set(cacheKey, { result: enriched, timestamp: Date.now() });
            this.recordTelemetry(meta, 'builtin', startMs, enriched, { cacheHit: false, disambiguated: disamb.disambiguated });
            return enriched;
        }

        const queryTokenWeights = this.buildWeightedTokenMap(context.filename);
        if (queryTokenWeights.size === 0) {
            const fallback = this.getFallbackIcons(context, topK);
            this.queryCache.set(cacheKey, { result: fallback, timestamp: Date.now() });
            this.recordTelemetry(meta, 'builtin', startMs, fallback, { cacheHit: false, disambiguated: false });
            return fallback;
        }

        // Fast IDF-Weighted Inverted Posting Accumulator (O(|Q ∩ D|))
        const accumulators = new Map<string, number>();
        let queryNormSq = 0;

        queryTokenWeights.forEach((qWeight, token) => {
            const idf = this.tokenIdf.get(token) || 1.0;
            const weightedQ = qWeight * idf;
            queryNormSq += weightedQ * weightedQ;
            const postings = this.invertedIndex.get(token);
            if (!postings) return;
            for (let i = 0; i < postings.length; i++) {
                const p = postings[i];
                accumulators.set(p.iconId, (accumulators.get(p.iconId) || 0) + weightedQ * p.weight);
            }
        });

        const queryNorm = Math.sqrt(queryNormSq) || 1.0;
        const scored: { iconId: string; rawScore: number }[] = [];

        accumulators.forEach((dotProduct, iconId) => {
            const docNorm = this.vectorNorms.get(iconId) || 1.0;
            const rawScore = dotProduct / (queryNorm * docNorm);
            if (rawScore >= minScore) {
                scored.push({ iconId, rawScore });
            }
        });

        const boosted = scored
            .map(s => ({
                iconId: s.iconId,
                score: this.applyContextBoost(s.rawScore, s.iconId, context, relevantTokens)
            }))
            .sort((a, b) => b.score - a.score);

        const rawResults: VectorMatchResult[] = boosted.slice(0, Math.max(topK + 2, 5)).map((r): VectorMatchResult => ({
            ...r,
            matchedTag: context.filename,
            confidence: r.score >= 0.7 ? 'high' : r.score >= 0.45 ? 'medium' : 'low'
        }));

        if (rawResults.length === 0) {
            const fallback = this.getFallbackIcons(context, topK);
            this.queryCache.set(cacheKey, { result: fallback, timestamp: Date.now() });
            this.recordTelemetry(meta, 'builtin', startMs, fallback, { cacheHit: false, disambiguated: false });
            return fallback;
        }

        const disamb = this.disambiguateIfAmbiguous(rawResults, context, relevantTokens);
        const result = disamb.results.slice(0, topK);

        this.queryCache.set(cacheKey, { result, timestamp: Date.now() });
        this.recordTelemetry(meta, 'builtin', startMs, result, { cacheHit: false, disambiguated: disamb.disambiguated });
        return result;
    }

    private isPersonName(name: string, parentFolder?: string): boolean {
        if (!name) return false;
        const clean = name.replace(/\.(md|txt|docx|pdf)$/i, '').trim();
        // If title contains standard document nouns, it is a document, not a person profile
        if (/\b(contract|agreement|nda|report|invoice|bill|receipt|statement|policy|terms|test|schedule|data|sheet|notes|summary|log|logs|flow|diagram|architecture)\b/i.test(clean)) {
            return false;
        }
        if (/^(dr|mr|mrs|ms|prof|professor|sir|lady)\b/i.test(clean)) {
            return true;
        }
        if (parentFolder && /^(people|contacts|friends|family|team|members|staff|clients|customers|authors|speakers|patients|candidates)$/i.test(parentFolder.trim())) {
            return true;
        }
        return false;
    }

    private tryDirectDictionaryMatch(lowerName: string, topK: number, context?: QueryContext): VectorMatchResult[] {
        const normLowerName = lowerName.replace(/[\s_-]+/g, '');

        const matchedDirectId = this.cleanIconIdMap.get(normLowerName) || this.cleanIconIdMap.get(lowerName);
        if (matchedDirectId) {
            return [{
                iconId: matchedDirectId,
                score: 0.99,
                matchedTag: lowerName,
                confidence: 'high'
            }];
        }

        if (this.plugin?.iconManager) {
            const isFile = context?.isFolder !== undefined ? !context.isFolder : undefined;
            const autoIcon = this.plugin.iconManager.getAutoIconData(lowerName, undefined, isFile);
            if (autoIcon && autoIcon.lucide) {
                return [{
                    iconId: autoIcon.lucide,
                    score: 0.98,
                    matchedTag: lowerName,
                    confidence: 'high'
                }];
            }
        }

        // Direct O(1) exact match against synonym map
        const exactSynIcon = this.synonymExactMap.get(lowerName) || this.synonymExactMap.get(normLowerName);
        if (exactSynIcon) {
            return [{
                iconId: exactSynIcon,
                score: 0.99,
                matchedTag: lowerName,
                confidence: 'high'
            }];
        }

        // Compute raw & bigram candidate tokens ONCE for both Brand and Synonym tiers
        let rawTokens: string[] = [];
        let candidateTokens: string[] = [];
        if (context) {
            rawTokens = context.lowerName.split(/[\s._-]+/).filter(t => t.length >= 2 && !EmbeddingModel.STOP_WORDS.has(t));
            candidateTokens = [...rawTokens];
            for (let i = 0; i < rawTokens.length - 1; i++) {
                candidateTokens.push(`${rawTokens[i]}${rawTokens[i + 1]}`);
                candidateTokens.push(`${rawTokens[i]}-${rawTokens[i + 1]}`);
            }

            // 1. Check Brand Dictionary on individual tokens & pairs (e.g. "docker", "type"+"script" -> "typescript")
            for (const tok of candidateTokens) {
                if (Object.prototype.hasOwnProperty.call(EmbeddingModel.BRAND_DICTIONARY, tok)) {
                    const brandIcons = EmbeddingModel.BRAND_DICTIONARY[tok];
                    if (Array.isArray(brandIcons) && brandIcons.length > 0) {
                        return brandIcons.slice(0, topK).map(iconId => ({
                            iconId,
                            score: 1.0,
                            matchedTag: tok,
                            confidence: 'high'
                        }));
                    }
                }
            }
        }

        // 2. Non-Markdown explicit media / binary extension match (e.g. .png, .jpg, .mp3, .mp4, .pdf)
        if (context && context.extension && !['.md', '.txt', '.json', '.yaml', '.yml', '.toml'].includes(context.extension)) {
            const extIcons = this.getExtensionBoosts(context.extension);
            if (['.png', '.jpg', '.jpeg', '.gif', '.svg', '.webp', '.mp3', '.wav', '.mp4', '.mov'].includes(context.extension) && extIcons.length > 0) {
                return extIcons.slice(0, topK).map((id, idx) => ({
                    iconId: id,
                    score: 0.98 - (idx * 0.02),
                    matchedTag: context.extension,
                    confidence: 'high'
                }));
            }
        }

        // 3. Check pre-filtered & pre-deduplicated high-priority whole-phrase conceptual categories
        if (context) {
            for (let i = 0; i < HIGH_PRIORITY_CATEGORIES.length; i++) {
                const cat = HIGH_PRIORITY_CATEGORIES[i];
                if (cat.rex.test(context.filename) || cat.rex.test(context.lowerName)) {
                    return cat.uniqueIcons.slice(0, topK).map((id, idx) => ({
                        iconId: id,
                        score: 0.98 - (idx * 0.02),
                        matchedTag: 'concept-match',
                        confidence: 'high'
                    }));
                }
            }
        }

        // 4. Specificity-weighted O(1) constituent keyword match against synonym exact map
        if (context && candidateTokens.length > 0) {
            const uniqueMap = new Map<string, { iconId: string; score: number; token: string }>();
            const headLen = Math.max(1, rawTokens.length);
            for (let i = 0; i < candidateTokens.length; i++) {
                const tok = candidateTokens[i];
                const synIcon = this.synonymExactMap.get(tok);
                if (!synIcon) continue;

                const isBigram = i >= rawTokens.length;
                const isModifier = !isBigram && GENERIC_MODIFIER_WORDS.has(tok);
                // Favor compound bigrams, specific/longer nouns, and right-hand head nouns over generic modifiers
                const lengthBonus = Math.min(0.05, Math.max(0, tok.length - 4) * 0.008);
                const positionBonus = isBigram ? 0.04 : ((i / headLen) * 0.025);
                const score = (isModifier ? 0.86 : 0.92) + lengthBonus + positionBonus;

                const prev = uniqueMap.get(synIcon);
                if (!prev || score > prev.score) {
                    uniqueMap.set(synIcon, { iconId: synIcon, score, token: tok });
                }
            }
            if (uniqueMap.size > 0) {
                return Array.from(uniqueMap.values())
                    .sort((a, b) => b.score - a.score)
                    .slice(0, topK)
                    .map(m => ({
                        iconId: m.iconId,
                        score: m.score,
                        matchedTag: m.token,
                        confidence: 'high'
                    }));
            }
        }

        if (context && this.isPersonName(context.filename, context.parentFolder)) {
            const personIcons = context.isFolder
                ? ['folder-users', 'users', 'user', 'contact']
                : ['user', 'contact', 'id-card', 'profile', 'user-check'];
            return personIcons.slice(0, topK).map(iconId => ({
                iconId,
                score: 0.98,
                matchedTag: 'person-name',
                confidence: 'high'
            }));
        }

        // Guard prefix scan to length >= 3 on both sides so tiny brands like "x" or names like "go"/"ai" never spuriously prefix-match
        if (lowerName.length >= 3) {
            const prefixMatches: { iconId: string; brand: string }[] = [];
            for (let i = 0; i < EmbeddingModel.BRAND_ENTRIES.length; i++) {
                const entry = EmbeddingModel.BRAND_ENTRIES[i];
                if (entry.brand.length >= 3 && (lowerName.startsWith(entry.brand) || entry.brand.startsWith(lowerName))) {
                    prefixMatches.push({ iconId: entry.primaryIcon, brand: entry.brand });
                }
            }

            if (prefixMatches.length > 0) {
                prefixMatches.sort((a, b) => {
                    const aStarts = a.brand.startsWith(lowerName) ? 1 : 0;
                    const bStarts = b.brand.startsWith(lowerName) ? 1 : 0;
                    return bStarts - aStarts;
                });
                return prefixMatches.slice(0, topK).map(m => ({
                    iconId: m.iconId,
                    score: 0.9,
                    matchedTag: m.brand,
                    confidence: 'high'
                }));
            }
        }

        return [];
    }

    private getFallbackIcons(context: QueryContext, topK: number): VectorMatchResult[] {
        const results: VectorMatchResult[] = [];
        const seen = new Set<string>();

        // 1. If inside a semantically typed parent folder (e.g. Quotes/, Questions/, People/, Scripts/, Maps/), inherit parent domain
        if (context.parentFolder) {
            const folderHints = this.getFolderHintBoosts(context.parentFolder);
            for (const iconId of folderHints) {
                if (!seen.has(iconId) && !['folder', 'box', 'package'].includes(iconId)) {
                    seen.add(iconId);
                    results.push({
                        iconId,
                        score: 0.75,
                        matchedTag: `folder:${context.parentFolder}`,
                        confidence: 'medium'
                    });
                }
                if (results.length >= topK) break;
            }
        }

        // 2. Extension Hints
        const extensionHints = this.getExtensionBoosts(context.extension);
        for (const iconId of extensionHints) {
            if (!seen.has(iconId)) {
                seen.add(iconId);
                results.push({
                    iconId,
                    score: 0.4,
                    matchedTag: context.extension,
                    confidence: 'low'
                });
            }
            if (results.length >= topK) break;
        }

        if (results.length < topK) {
            const isMultiWordSentence = !context.isFolder && context.filename.includes(' ') && context.filename.length > 12;
            let defaultIcons: string[];

            if (context.isFolder) {
                defaultIcons = ['folder', 'layers', 'box', 'folder-kanban'];
            } else if (isMultiWordSentence) {
                const sentencePalette = ['compass', 'sparkles', 'lightbulb', 'quote', 'brain', 'pen-tool', 'book-open', 'repeat', 'heart', 'star'];
                let hash = 0;
                for (let i = 0; i < context.filename.length; i++) {
                    hash = (hash << 5) - hash + context.filename.charCodeAt(i);
                    hash |= 0;
                }
                const absHash = Math.abs(hash);
                const firstIcon = sentencePalette[absHash % sentencePalette.length];
                const secondIcon = sentencePalette[(absHash + 3) % sentencePalette.length];
                const thirdIcon = sentencePalette[(absHash + 5) % sentencePalette.length];
                defaultIcons = [firstIcon, secondIcon, thirdIcon, 'sparkles'];
            } else {
                let hash = 0;
                for (let i = 0; i < context.filename.length; i++) {
                    hash = (hash << 5) - hash + context.filename.charCodeAt(i);
                    hash |= 0;
                }
                const conceptPalette = ['sparkles', 'compass', 'pen-tool', 'lightbulb', 'brain', 'star', 'book-open', 'layers'];
                const selected = conceptPalette[Math.abs(hash) % conceptPalette.length];
                defaultIcons = [selected, 'sparkles', 'compass', 'notebook'];
            }

            for (const iconId of defaultIcons) {
                if (!seen.has(iconId)) {
                    seen.add(iconId);
                    results.push({
                        iconId,
                        score: 0.3,
                        matchedTag: context.isFolder ? 'default-folder' : (isMultiWordSentence ? 'sentence-quote' : 'default-file'),
                        confidence: 'low'
                    });
                }
                if (results.length >= topK) break;
            }
        }

        return results;
    }

    private postProcessEmbedding(raw: number[], meta: EmbeddingProviderMeta): Float32Array | null {
        const vec = new Float32Array(raw);
        const allowList = this.plugin?.settings?.embeddingMatryoshkaModels;
        const processed = sliceAndNormalizeMatryoshka(
            vec,
            meta.dimensions > 0 ? meta.dimensions : undefined,
            meta.model,
            allowList
        );
        if (processed.ok === false) {
            if (this.plugin?.settings?.iconDebugMode) {
                console.warn(`Colorful Folders Embeddings: Rejected vector (${processed.reason}). Falling back to Mode 1.`);
            }
            return null;
        }
        return processed.vector;
    }

    private async requestWithTimeout<T>(fn: () => Promise<T>, timeoutMs: number): Promise<T> {
        let timer: number | undefined;
        try {
            return await Promise.race([
                fn(),
                new Promise<never>((_, reject) => {
                    timer = window.setTimeout(() => reject(new Error(`Embedding request timed out after ${timeoutMs}ms`)), timeoutMs);
                })
            ]);
        } finally {
            if (timer !== undefined) window.clearTimeout(timer);
        }
    }

    /**
     * Batched neural embedding fetcher preferring `/api/embed` (supports `input: string[]`),
     * with strict timeout protection, guarded Matryoshka slicing + L2 renormalization,
     * consistent dimension validation, and safe fallback to legacy endpoints.
     */
    public async fetchNeuralEmbeddingsBatch(texts: string[]): Promise<Array<Float32Array | null>> {
        if (!texts || texts.length === 0) return [];
        const settings = this.plugin?.settings;
        if (settings?.embeddingEngine === 'builtin') {
            return texts.map((): Float32Array | null => null);
        }

        const meta = this.syncCacheNamespace();
        const timeoutMs = typeof settings?.embeddingTimeoutMs === 'number' && settings.embeddingTimeoutMs > 0
            ? settings.embeddingTimeoutMs
            : DEFAULT_EMBED_TIMEOUT_MS;
        const endpoint = meta.endpoint;

        const out: Array<Float32Array | null> = new Array<Float32Array | null>(texts.length).fill(null);
        let expectedDim = meta.dimensions > 0 ? meta.dimensions : 0;

        // 1. Primary path: batched Ollama `/api/embed`
        try {
            const res = await this.requestWithTimeout(
                () => requestUrl({
                    url: `${endpoint}/api/embed`,
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ model: meta.model, input: texts })
                }),
                timeoutMs
            );
            const data = res.json as Record<string, unknown>;
            if (Array.isArray(data?.embeddings) && data.embeddings.length === texts.length) {
                for (let i = 0; i < texts.length; i++) {
                    const embeddings = data.embeddings as unknown[];
                    const raw: unknown = embeddings[i];
                    if (!Array.isArray(raw)) continue;
                    const vec = this.postProcessEmbedding(raw as number[], meta);
                    if (!vec) continue;
                    if (expectedDim === 0) expectedDim = vec.length;
                    if (vec.length !== expectedDim) continue;
                    out[i] = vec;
                }
                return out;
            }
        } catch {
            // Fall through to legacy OpenAI / Ollama single-item endpoints
        }

        // 2. Fallback path: OpenAI-compatible `/v1/embeddings` (supports batch `input`)
        try {
            const res = await this.requestWithTimeout(
                () => requestUrl({
                    url: `${endpoint}/v1/embeddings`,
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ model: meta.model, input: texts })
                }),
                timeoutMs
            );
            const data = res.json as Record<string, unknown>;
            if (Array.isArray(data?.data)) {
                for (let i = 0; i < data.data.length && i < texts.length; i++) {
                    const entry = data.data[i] as Record<string, unknown> | undefined;
                    if (!Array.isArray(entry?.embedding)) continue;
                    const vec = this.postProcessEmbedding(entry.embedding as number[], meta);
                    if (!vec) continue;
                    if (expectedDim === 0) expectedDim = vec.length;
                    if (vec.length !== expectedDim) continue;
                    out[i] = vec;
                }
                if (out.some(v => v !== null)) return out;
            }
        } catch {
            // Fall through to legacy single-item `/api/embeddings`
        }

        // 3. Legacy Ollama `/api/embeddings` per item
        for (let i = 0; i < texts.length; i++) {
            try {
                const res = await this.requestWithTimeout(
                    () => requestUrl({
                        url: `${endpoint}/api/embeddings`,
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ model: meta.model, prompt: texts[i] })
                    }),
                    timeoutMs
                );
                const data = res.json as Record<string, unknown>;
                if (Array.isArray(data?.embedding)) {
                    const vec = this.postProcessEmbedding(data.embedding as number[], meta);
                    if (!vec) continue;
                    if (expectedDim === 0) expectedDim = vec.length;
                    if (vec.length !== expectedDim) continue;
                    out[i] = vec;
                }
            } catch {
                // Keep null -> safe Mode 1 fallback per item
            }
        }

        return out;
    }

    public async fetchNeuralEmbedding(text: string): Promise<Float32Array | null> {
        const batch = await this.fetchNeuralEmbeddingsBatch([text]);
        return batch[0] ?? null;
    }

    /**
     * Builds a structured, instruction-framed contextual prompt for neural embedding models.
     * Prepends the configured asymmetric queryPrefix (defaults to no-op).
     */
    public buildEnrichedPrompt(titleOrPath: string, isFolder?: boolean, extra?: EnrichedPromptContext): string {
        const context = this.buildQueryContext(titleOrPath, isFolder);
        const rawParts = titleOrPath.split(/[/\\]/).filter(Boolean);
        const hierarchy = extra?.pathHierarchy && extra.pathHierarchy.length > 0
            ? extra.pathHierarchy.join(' > ')
            : rawParts.join(' > ');
        const parent = extra?.parentFolder || context.parentFolder;

        const parts: string[] = [
            `Task: Classify this Obsidian ${context.isFolder ? 'folder' : 'note'} for icon assignment.`,
            `Name: ${context.filename}`
        ];
        if (hierarchy && hierarchy !== context.filename) parts.push(`Hierarchy: ${hierarchy}`);
        if (parent && parent !== 'Root') parts.push(`Parent: ${parent}`);
        if (context.extension) parts.push(`Extension: ${context.extension}`);
        if (extra?.childSamples && extra.childSamples.length > 0) {
            parts.push(`Contains: ${extra.childSamples.slice(0, 5).join(', ')}`);
        }
        if (extra?.tags && extra.tags.length > 0) {
            parts.push(`Tags: ${extra.tags.slice(0, 6).join(', ')}`);
        }
        if (extra?.frontmatter) {
            const fmEntries = Object.entries(extra.frontmatter)
                .filter(([k, v]) => k && v)
                .slice(0, 5)
                .map(([k, v]) => `${k}=${String(v).slice(0, 32)}`);
            if (fmEntries.length > 0) {
                parts.push(`Frontmatter: ${fmEntries.join(', ').slice(0, 120)}`);
            }
        }
        if (extra?.excerpt) {
            const trimmedExcerpt = extra.excerpt.replace(/\s+/g, ' ').trim().slice(0, 200);
            if (trimmedExcerpt) parts.push(`Excerpt: ${trimmedExcerpt}`);
        }
        parts.push(`Type: ${context.isFolder ? 'Directory Folder' : 'File'}`);

        const body = parts.join(' | ');
        const prefix = this.getPrefixTemplate().queryPrefix;
        return prefix ? `${prefix}${body}` : body;
    }

    /**
     * Strict dimension-checked cosine similarity between two L2-normalized dense vectors.
     * Never silently truncates mismatched dimensions (returns 0 on mismatch).
     */
    public computeDenseCosineSimilarity(vecA: Float32Array | number[], vecB: Float32Array | number[]): number {
        const res = safeCosineSimilarity(vecA, vecB);
        if (res.ok === false) {
            if (res.reason === 'dimension-mismatch' && this.plugin?.settings?.iconDebugMode) {
                console.warn(`Colorful Folders Embeddings: Dimension mismatch (${res.actual} vs ${res.expected}).`);
            }
            return 0;
        }
        return res.score;
    }

    /**
     * Batch-embeds multi-prototype positive and negative exemplars for every concept in CONCEPT_ANCHORS,
     * keeping 1-bit signatures for fast Hamming shortlisting and Int8/Float32 records for exact rescoring.
     */
    private async ensureConceptVectorsLoaded(meta: EmbeddingProviderMeta): Promise<void> {
        const missingKeys = Object.keys(CONCEPT_ANCHORS).filter(
            key => !this.conceptPrototypes.has(key)
        );
        if (missingKeys.length === 0) return;

        const anchorPrefix = this.getPrefixTemplate().anchorPrefix;
        const jobMeta: Array<{ conceptKey: string; kind: 'pos' | 'neg'; text: string }> = [];
        for (const key of missingKeys) {
            const def = CONCEPT_ANCHORS[key];
            for (const p of def.positives) {
                jobMeta.push({ conceptKey: key, kind: 'pos', text: anchorPrefix ? `${anchorPrefix}${p}` : p });
            }
            for (const n of def.negatives) {
                jobMeta.push({ conceptKey: key, kind: 'neg', text: anchorPrefix ? `${anchorPrefix}${n}` : n });
            }
        }

        const accum = new Map<string, ConceptPrototypeEntry>();
        for (const key of missingKeys) {
            const def = CONCEPT_ANCHORS[key];
            accum.set(key, {
                id: key,
                domain: def.domain,
                dims: 0,
                positiveBits: [],
                positives: [],
                negatives: []
            });
        }

        for (let i = 0; i < jobMeta.length; i += DENSE_EMBED_BATCH_SIZE) {
            const chunk = jobMeta.slice(i, i + DENSE_EMBED_BATCH_SIZE);
            const texts = chunk.map(c => c.text);
            const vectors = await this.fetchNeuralEmbeddingsBatch(texts);
            for (let j = 0; j < chunk.length; j++) {
                const vec = vectors[j];
                if (!vec) continue;
                const entry = accum.get(chunk[j].conceptKey);
                if (!entry) continue;
                if (entry.dims === 0) entry.dims = vec.length;
                if (vec.length !== entry.dims) continue;
                if (chunk[j].kind === 'pos') {
                    entry.positiveBits.push(packBits(vec));
                    entry.positives.push(storeQuantizedVector(vec, meta.quantization));
                } else {
                    entry.negatives.push(storeQuantizedVector(vec, meta.quantization));
                }
            }
        }

        accum.forEach((entry, key) => {
            if (entry.positives.length > 0 && entry.dims > 0) {
                this.conceptPrototypes.set(key, entry);
            }
        });
    }

    public async findBestIconsDense(
        titleOrPath: string,
        denseVector: Float32Array | number[],
        options?: {
            topK?: number;
            minScore?: number;
            isFolder?: boolean;
            parentFolder?: string;
            childSamples?: string[];
            tags?: string[];
            tieBreaker?: (
                candidates: VectorMatchResult[],
                context: { titleOrPath: string; isFolder: boolean; margin: number }
            ) => Promise<VectorMatchResult[] | null>;
        }
    ): Promise<VectorMatchResult[]> {
        const startMs = nowMs();
        this.initializeIndex();
        const meta = this.syncCacheNamespace();
        const settings = this.plugin?.settings;
        const topK = options?.topK ?? DEFAULT_TOP_K;
        const minConfidence = options?.minScore ?? (
            typeof settings?.embeddingMinConfidence === 'number'
                ? settings.embeddingMinConfidence
                : DEFAULT_MIN_CONFIDENCE
        );
        const marginThreshold = typeof settings?.embeddingMarginThreshold === 'number'
            ? settings.embeddingMarginThreshold
            : DEFAULT_MARGIN_THRESHOLD;
        const timeoutMs = typeof settings?.embeddingTimeoutMs === 'number' && settings.embeddingTimeoutMs > 0
            ? settings.embeddingTimeoutMs
            : DEFAULT_EMBED_TIMEOUT_MS;
        const context = this.buildQueryContext(titleOrPath, options?.isFolder ?? false);
        const prior = inferCoarseDomainPrior({
            parentFolder: options?.parentFolder ?? context.parentFolder,
            tags: options?.tags,
            childSamples: options?.childSamples
        });

        // Validate and L2-normalize query vector strictly (never allow unnormalized or mismatched slices)
        const queryFloat = denseVector instanceof Float32Array ? denseVector : new Float32Array(denseVector);
        const normQuery = this.postProcessEmbedding(Array.from(queryFloat), meta);
        if (!normQuery) {
            const fallback = this.findBestIcons(titleOrPath, { ...options, queryContext: context });
            this.recordTelemetry(meta, 'builtin-fallback', startMs, fallback, {
                cacheHit: false,
                disambiguated: false,
                abstained: true,
                coarseDomain: prior.dominantDomain,
                fallbackReason: 'invalid-or-unsliceable-query-vector'
            });
            return fallback;
        }

        await this.ensureConceptVectorsLoaded(meta);

        // Stage 1: Fast 1-bit Hamming shortlist across all multi-prototype positive anchors
        const bitCandidates: Array<{ id: string; bits: Uint8Array; dims: number }> = [];
        this.conceptPrototypes.forEach(entry => {
            for (let i = 0; i < entry.positiveBits.length; i++) {
                bitCandidates.push({ id: entry.id, bits: entry.positiveBits[i], dims: entry.dims });
            }
        });

        const shortlistTarget = Math.max(DEFAULT_SHORTLIST_K, topK * 4);
        const shortlistRes = shortlistByHamming(
            normQuery,
            bitCandidates,
            Math.max(shortlistTarget * 3, 24)
        );
        if (shortlistRes.dimensionMismatch) {
            // Hard safety guarantee: invalidate poisoned concept cache & fall back cleanly to Mode 1
            this.conceptPrototypes.clear();
            const fallback = this.findBestIcons(titleOrPath, { ...options, queryContext: context });
            this.recordTelemetry(meta, 'builtin-fallback', startMs, fallback, {
                cacheHit: false,
                disambiguated: false,
                abstained: true,
                coarseDomain: prior.dominantDomain,
                fallbackReason: 'dimension-mismatch',
                dimensions: normQuery.length
            });
            return fallback;
        }

        const shortlistedIds = new Set<string>();
        for (const id of shortlistRes.ids) {
            shortlistedIds.add(id);
            if (shortlistedIds.size >= shortlistTarget) break;
        }

        // Stage 2: Exact Int8 / Float32 cosine rescore + multi-anchor pooling with hard-negative penalty
        const rawConceptScores = new Map<string, number>();
        let maxRawPooled = -Infinity;
        let sawDimensionMismatch = false;

        shortlistedIds.forEach(conceptKey => {
            const entry = this.conceptPrototypes.get(conceptKey);
            if (!entry) return;
            const posSims: number[] = [];
            for (const rec of entry.positives) {
                const vec = dequantizeVector(rec);
                if (!vec) continue;
                const sim = safeCosineSimilarity(normQuery, vec);
                if (sim.ok === false) {
                    if (sim.reason === 'dimension-mismatch') sawDimensionMismatch = true;
                    continue;
                }
                posSims.push(sim.score);
            }
            const negSims: number[] = [];
            for (const rec of entry.negatives) {
                const vec = dequantizeVector(rec);
                if (!vec) continue;
                const sim = safeCosineSimilarity(normQuery, vec);
                if (sim.ok === false) {
                    if (sim.reason === 'dimension-mismatch') sawDimensionMismatch = true;
                    continue;
                }
                negSims.push(sim.score);
            }
            if (posSims.length === 0) return;
            const pooled = poolAnchorSimilarities(posSims, negSims);
            rawConceptScores.set(conceptKey, pooled);
            if (pooled > maxRawPooled) maxRawPooled = pooled;
        });

        if (sawDimensionMismatch) {
            this.conceptPrototypes.clear();
            const fallback = this.findBestIcons(titleOrPath, { ...options, queryContext: context });
            this.recordTelemetry(meta, 'builtin-fallback', startMs, fallback, {
                cacheHit: false,
                disambiguated: false,
                abstained: true,
                coarseDomain: prior.dominantDomain,
                fallbackReason: 'dimension-mismatch',
                dimensions: normQuery.length
            });
            return fallback;
        }

        // Mode 1 sparse/lexical candidates
        const sparseRanked = this.findBestIcons(titleOrPath, {
            topK: Math.max(topK * 3, 10),
            minScore: 0.1,
            isFolder: options?.isFolder,
            queryContext: context
        });

        // Abstain cleanly when even the top pooled concept falls below minConfidenceThreshold
        if (rawConceptScores.size === 0 || maxRawPooled < minConfidence) {
            const fallback = sparseRanked.slice(0, topK);
            this.recordTelemetry(meta, 'builtin-fallback', startMs, fallback, {
                cacheHit: false,
                disambiguated: false,
                abstained: true,
                shortlistSize: shortlistedIds.size,
                coarseDomain: prior.dominantDomain,
                fallbackReason: rawConceptScores.size === 0 ? 'no-dense-concept-match' : 'low-confidence',
                dimensions: normQuery.length
            });
            return fallback;
        }

        // Stage 3: Domain calibration (mitigates 11-vs-3 bucket skew) + coarse-domain prior blend
        const calibrated = calibrateConceptScores(rawConceptScores, 'zscore');
        const denseIconScores = new Map<string, number>();
        const lowerClean = context.lowerName;

        rawConceptScores.forEach((rawScore, conceptKey) => {
            if (rawScore < minConfidence) return;
            const def = CONCEPT_ANCHORS[conceptKey];
            if (!def) return;
            const calScore = calibrated.get(conceptKey) ?? rawScore;
            const domainBonus = prior.bonuses.get(def.domain) ?? 0;
            const affinityHit = def.affinities.some(a => lowerClean.includes(a));
            const conceptWeight = (calScore * 0.65 + rawScore * 0.35) + domainBonus + (affinityHit ? 0.06 : 0);

            def.icons.forEach((iconId, idx) => {
                const rankWeight = 1.0 - (idx * 0.09);
                const score = conceptWeight * rankWeight;
                const existing = denseIconScores.get(iconId) || 0;
                if (score > existing) denseIconScores.set(iconId, score);
            });
        });

        const denseRanked = Array.from(denseIconScores.entries())
            .map(([iconId, score]) => ({ iconId, score }))
            .sort((a, b) => b.score - a.score);

        if (denseRanked.length === 0) {
            const fallback = sparseRanked.slice(0, topK);
            this.recordTelemetry(meta, 'builtin-fallback', startMs, fallback, {
                cacheHit: false,
                disambiguated: false,
                abstained: true,
                shortlistSize: shortlistedIds.size,
                coarseDomain: prior.dominantDomain,
                fallbackReason: 'no-dense-concept-match',
                dimensions: normQuery.length
            });
            return fallback;
        }

        // Stage 4: Hybrid Reciprocal Rank Fusion (RRF) combining dense neural + sparse lexical rankings
        const relevantTokens = [
            ...this.getExtensionBoosts(context.extension),
            ...(context.isFolder ? this.getFolderHintBoosts(context.parentFolder) : [])
        ];
        const fused = reciprocalRankFusion(
            [
                { items: denseRanked, weight: 1.0 },
                { items: sparseRanked, weight: 0.85 }
            ],
            DEFAULT_RRF_K
        );

        const maxRrf = fused[0]?.score || 1.0;
        const normalizedResults: VectorMatchResult[] = fused
            .map((entry): VectorMatchResult => {
                const normalizedScore = entry.score / maxRrf;
                const boostedScore = this.applyContextBoost(normalizedScore, entry.iconId, context, relevantTokens);
                return {
                    iconId: entry.iconId,
                    score: boostedScore,
                    matchedTag: context.filename,
                    confidence: boostedScore >= 0.7 ? 'high' : boostedScore >= 0.45 ? 'medium' : 'low'
                };
            })
            .sort((a, b) => b.score - a.score);

        const disamb = this.disambiguateIfAmbiguous(normalizedResults, context, relevantTokens, marginThreshold);
        let workingResults = disamb.results;
        let tieBreakerCalled = false;

        // Margin-gated optional LLM/reranker tie-breaker (strictly gated on top1 - top2 < marginThreshold)
        const preTieMargin = workingResults.length >= 2
            ? Math.max(0, workingResults[0].score - workingResults[1].score)
            : (workingResults[0]?.score ?? 0);
        const tieBreaker = options?.tieBreaker;
        if (tieBreaker && preTieMargin < marginThreshold) {
            tieBreakerCalled = true;
            try {
                const reranked = await this.requestWithTimeout(
                    () => tieBreaker(workingResults.slice(0, Math.max(topK, 5)), {
                        titleOrPath,
                        isFolder: context.isFolder,
                        margin: preTieMargin
                    }),
                    timeoutMs
                );
                if (Array.isArray(reranked) && reranked.length > 0) {
                    workingResults = reranked;
                }
            } catch {
                // Safe fallback to deterministic RRF results on timeout or error
            }
        }

        const finalResults = workingResults.slice(0, topK);

        this.recordTelemetry(meta, 'neural-hybrid', startMs, finalResults, {
            cacheHit: false,
            disambiguated: disamb.disambiguated,
            abstained: false,
            tieBreakerCalled,
            shortlistSize: shortlistedIds.size,
            coarseDomain: prior.dominantDomain,
            dimensions: normQuery.length
        });
        return finalResults;
    }

    /**
     * Async classification supporting both Built-in Sparse Vector Engine and Custom Neural Model
     * (using batched `/api/embed` calls when neural mode is enabled).
     */
    public async classifyTargetsAsync(
        targets: ClassificationTargetItem[],
        onProgress?: (completed: number, total: number, percentage: number) => void,
        topK = 3
    ): Promise<Record<string, string[]>> {
        const meta = this.syncCacheNamespace();
        const isCustomNeural = meta.provider === 'custom';

        const output: Record<string, string[]> = {};
        const uniqueNames = new Map<string, ClassificationTargetItem>();
        for (const item of targets) {
            const key = item.path.toLowerCase();
            if (!uniqueNames.has(key)) {
                uniqueNames.set(key, item);
            }
        }

        const items = Array.from(uniqueNames.values());
        const total = items.length;
        let completed = 0;

        if (isCustomNeural) {
            await this.ensureConceptVectorsLoaded(meta);
            for (let i = 0; i < items.length; i += DENSE_EMBED_BATCH_SIZE) {
                const chunk = items.slice(i, i + DENSE_EMBED_BATCH_SIZE);
                const prompts = chunk.map(item =>
                    this.buildEnrichedPrompt(item.name || item.path, item.isFolder, {
                        parentFolder: item.parentFolder,
                        childSamples: item.childSamples,
                        tags: item.tags,
                        frontmatter: item.frontmatter,
                        excerpt: item.excerpt
                    })
                );
                const denseVectors = await this.fetchNeuralEmbeddingsBatch(prompts);
                for (let j = 0; j < chunk.length; j++) {
                    const item = chunk[j];
                    const denseVec = denseVectors[j];
                    completed++;
                    if (onProgress && (completed % 5 === 0 || completed === total || total <= 10)) {
                        onProgress(completed, total, Math.round((completed / Math.max(1, total)) * 100));
                    }
                    if (denseVec) {
                        const matches = await this.findBestIconsDense(item.name || item.path, denseVec, {
                            topK,
                            isFolder: item.isFolder,
                            parentFolder: item.parentFolder,
                            childSamples: item.childSamples,
                            tags: item.tags
                        });
                        if (matches.length > 0) {
                            output[item.path] = matches.map(m => m.iconId);
                            continue;
                        }
                    }
                    const fallback = this.findBestIcons(item.name || item.path, { topK, isFolder: item.isFolder });
                    if (fallback.length > 0) {
                        output[item.path] = fallback.map(m => m.iconId);
                    }
                }
            }
            return output;
        }

        for (const item of items) {
            completed++;
            if (onProgress && (completed % 5 === 0 || completed === total || total <= 10)) {
                const pct = Math.round((completed / Math.max(1, total)) * 100);
                onProgress(completed, total, pct);
            }
            const matches = this.findBestIcons(item.name || item.path, { topK, isFolder: item.isFolder });
            if (matches.length > 0) {
                output[item.path] = matches.map(m => m.iconId);
            }
        }

        return output;
    }



    /**
     * Pre-calculates candidate icon IDs for a batch of items, supporting both Built-in Local and Custom Neural models.
     */
    public async getBatchVectorCandidatesAsync(
        items: ClassificationTargetItem[],
        topK = 5
    ): Promise<Record<string, string[]>> {
        const settings = this.plugin?.settings;
        if (settings?.embeddingEngine === 'custom') {
            return await this.classifyTargetsAsync(items, undefined, topK);
        }
        return this.getBatchVectorCandidates(items, topK);
    }

    public getBatchVectorCandidates(
        items: Array<{ path: string; name: string; isFolder?: boolean }>,
        topK = 5
    ): Record<string, string[]> {
        const candidateMap: Record<string, string[]> = {};
        for (const item of items) {
            const matches = this.findBestIcons(item.name || item.path, { topK, isFolder: item.isFolder });
            if (matches.length > 0) {
                candidateMap[item.path] = matches.map(m => m.iconId);
            } else {
                candidateMap[item.path] = item.isFolder
                    ? ['folder', 'layers', 'box', 'folder-kanban']
                    : ['file-text', 'notebook', 'edit-3', 'layers'];
            }
        }
        return candidateMap;
    }
}
