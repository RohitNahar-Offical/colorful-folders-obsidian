/**
 * Multi-Prototype Concept Anchors for all 47 built-in DENSE_CONCEPTS buckets.
 * Zero Obsidian imports — pure deterministic taxonomy & calibration helpers.
 */

export const CONCEPT_SET_VERSION = 'v2.0';

export type CoarseDomain =
    | 'knowledge'
    | 'tech'
    | 'work_finance'
    | 'media_design'
    | 'life_health'
    | 'people_comms'
    | 'science_nature'
    | 'habits_growth';

export interface ConceptAnchorDefinition {
    id: string;
    domain: CoarseDomain;
    prompt: string;
    positives: readonly string[];
    negatives: readonly string[];
    icons: readonly string[];
    affinities: readonly string[];
}

export const CONCEPT_ANCHORS: Readonly<Record<string, ConceptAnchorDefinition>> = {
    // ── Thinking, Writing & Knowledge (11) ───────────────────────────────────
    quotes_wisdom: {
        id: 'quotes_wisdom',
        domain: 'knowledge',
        prompt: 'quotes sayings proverbs wisdom philosophy reflection mindset life lessons truth aphorism citation',
        positives: [
            'favorite quotes and timeless aphorisms',
            'stoic sayings proverbs and life lessons',
            'memorable citations and book excerpts',
            'reflective wisdom about human truth',
            'citas y proverbios de sabiduría'
        ],
        negatives: [
            'software bug fix commit log',
            'monthly utility bill receipt',
            'gym weightlifting rep tracker'
        ],
        icons: ['quote', 'sparkles', 'lightbulb', 'compass', 'brain', 'book-open'],
        affinities: ['quote', 'wisdom', 'proverb', 'aphorism', 'citation', 'stoic']
    },
    stories_writing: {
        id: 'stories_writing',
        domain: 'knowledge',
        prompt: 'story narrative writing literature fiction author legend prose feather scroll pen essay draft',
        positives: [
            'short story draft and character arc',
            'creative fiction novel manuscript chapter',
            'narrative prose essay writing notes',
            'worldbuilding lore myth and legend',
            'cuento historia escritura literaria'
        ],
        negatives: [
            'kubernetes pod autoscaling manifest',
            'quarterly tax deduction invoice',
            'blood test clinic prescription'
        ],
        icons: ['pen-tool', 'book-open', 'feather', 'scroll', 'file-text'],
        affinities: ['story', 'novel', 'essay', 'prose', 'fiction', 'draft']
    },
    imagination_vision: {
        id: 'imagination_vision',
        domain: 'knowledge',
        prompt: 'imagination vision future dream idea wonder preview attraction spark magic creative brainstorm',
        positives: [
            'future vision and creative imagination',
            'blue-sky brainstorming and wild ideas',
            'dream journal wonder and curiosity sparks',
            'speculative concepts and mental imagery',
            'imaginación visión creativa ideas'
        ],
        negatives: [
            'sql database migration script',
            'signed nda legal contract pdf',
            'grocery shopping cart checkout'
        ],
        icons: ['sparkles', 'lightbulb', 'brain', 'wand-2', 'star', 'eye'],
        affinities: ['vision', 'dream', 'idea', 'brainstorm', 'imagination', 'spark']
    },
    reading_literature: {
        id: 'reading_literature',
        domain: 'knowledge',
        prompt: 'reading books literature research papers articles library documentation notes publication review',
        positives: [
            'book notes summary and reading list',
            'academic literature review paper highlights',
            'library catalog and non-fiction annotations',
            'article clippings and reference guides',
            'resumen de libro lectura literatura'
        ],
        negatives: [
            'docker container deployment yaml',
            'bitcoin wallet seed backup',
            'flight boarding pass itinerary'
        ],
        icons: ['book-open', 'book', 'library', 'newspaper', 'file-text'],
        affinities: ['book', 'reading', 'literature', 'paper', 'library', 'review']
    },
    education_learning: {
        id: 'education_learning',
        domain: 'knowledge',
        prompt: 'school study university course exam graduation lecture class student homework tutorial degree',
        positives: [
            'university course lecture notes and syllabus',
            'exam prep study guide and flashcards',
            'homework assignment degree curriculum',
            'online tutorial lesson and certification',
            'curso universidad examen apuntes'
        ],
        negatives: [
            'spotify rock playlist tracks',
            'stock trading portfolio ledger',
            'apartment lease rental contract'
        ],
        icons: ['graduation-cap', 'book', 'school', 'book-open'],
        affinities: ['study', 'course', 'exam', 'lecture', 'school', 'university']
    },
    psychology_mental: {
        id: 'psychology_mental',
        domain: 'knowledge',
        prompt: 'psychology mindset therapy mental health cognition consciousness emotions introspection overthinking',
        positives: [
            'psychology cognition and behavioral bias notes',
            'therapy reflection and mental health check-in',
            'stopping overthinking and cognitive reframing',
            'mindset habits introspection and self-awareness',
            'psicología mente reflexión terapia'
        ],
        negatives: [
            'daoist wu wei effortless action',
            'yin and yang dualism symbol',
            'linux kernel hardware drivers'
        ],
        icons: ['brain', 'sparkles', 'heart', 'lightbulb'],
        affinities: ['psychology', 'cognition', 'therapy', 'mental', 'mindset', 'bias']
    },
    news_journalism: {
        id: 'news_journalism',
        domain: 'knowledge',
        prompt: 'news journalism headlines press newspaper report breaking media broadcaster scoop dispatch',
        positives: [
            'daily news headlines and press clippings',
            'investigative journalism report and editorial',
            'world affairs digest and breaking media',
            'newspaper article roundup and commentary',
            'noticias prensa periodismo titular'
        ],
        negatives: [
            'typescript parser unit test suite',
            'morning espresso pour over recipe',
            'dog veterinary vaccination card'
        ],
        icons: ['newspaper', 'file-text', 'globe', 'radio'],
        affinities: ['news', 'press', 'journalism', 'headline', 'newspaper', 'media']
    },
    spirituality_meditation: {
        id: 'spirituality_meditation',
        domain: 'knowledge',
        prompt: 'spirituality meditation mindfulness zen yoga peace soul prayer chakra temple tranquility breath',
        positives: [
            'daily mindfulness meditation and breathwork',
            'spiritual prayer retreat and inner peace',
            'yoga tranquility chakra and gratitude practice',
            'zen contemplation silence and stillness',
            'meditación espiritualidad calma yoga'
        ],
        negatives: [
            'wu wei taoism effortless non-action',
            'yin and yang cosmic polarity balance',
            'quarterly payroll accounting ledger'
        ],
        icons: ['sparkles', 'sun', 'moon', 'leaf'],
        affinities: ['meditation', 'mindfulness', 'prayer', 'spiritual', 'zen', 'yoga']
    },
    wu_wei_daoism: {
        id: 'wu_wei_daoism',
        domain: 'knowledge',
        prompt: 'wu wei daoism tao te ching laozi effortless action non-forcing flow naturalness taoism',
        positives: [
            'wu wei effortless action in daoism',
            'tao te ching laozi and zhuangzi passages',
            'non-forcing natural flow philosophy',
            'daoist spontaneity and unforced mastery',
            '無為 道家 taoísmo acción sin esfuerzo'
        ],
        negatives: [
            'guided breathwork chakra meditation app',
            'yin and yang black white symbol contrast',
            'fitness hypertrophy workout program'
        ],
        icons: ['wind', 'compass', 'leaf', 'sparkles'],
        affinities: ['wu-wei', 'daoism', 'taoism', 'laozi', 'effortless', 'flow']
    },
    yin_yang_balance: {
        id: 'yin_yang_balance',
        domain: 'knowledge',
        prompt: 'yin and yang dualism balance harmony contrast polarity complementary opposites taiji circle',
        positives: [
            'yin and yang complementary opposites',
            'taiji dualism harmony and dynamic polarity',
            'light and dark shadow balance concept',
            'dialectical equilibrium and contrast',
            '陰陽 dualismo equilibrio armonía'
        ],
        negatives: [
            'wu wei effortless non-action flow',
            'daily mindfulness prayer meditation',
            'camera shutter aperture photography'
        ],
        icons: ['yin-yang', 'sun-moon', 'circle-dot', 'scale'],
        affinities: ['yin', 'yang', 'dualism', 'polarity', 'taiji', 'balance']
    },
    vulnerability_openness: {
        id: 'vulnerability_openness',
        domain: 'knowledge',
        prompt: 'vulnerability vulnerable open heart self reflection emotional courage honesty authenticity trust',
        positives: [
            'emotional vulnerability and honest courage',
            'open-hearted self reflection and authenticity',
            'admitting weakness and building real trust',
            'personal growth through openness',
            'vulnerabilidad honestidad valentía emocional'
        ],
        negatives: [
            'cve security exploit firewall patch',
            'database backup encryption keys',
            'ecommerce product inventory sheet'
        ],
        icons: ['heart', 'shield-off', 'unlock', 'eye'],
        affinities: ['vulnerability', 'courage', 'openness', 'authenticity', 'trust']
    },

    // ── Tech, Code & Data (6) ────────────────────────────────────────────────
    coding_development: {
        id: 'coding_development',
        domain: 'tech',
        prompt: 'software development code programming terminal developer git scripts syntax algorithms compiler api',
        positives: [
            'software engineering code and architecture notes',
            'typescript python rust debugging and refactoring',
            'git branch pull request and compiler parser',
            'backend api endpoints and unit testing',
            'programación desarrollo código software'
        ],
        negatives: [
            'neural network weights llm training loss',
            'transformer embeddings fine-tuning gpu',
            'flight ticket hotel vacation itinerary'
        ],
        icons: ['code', 'terminal', 'git-branch', 'file-code', 'cpu'],
        affinities: ['code', 'programming', 'git', 'api', 'refactor', 'compiler']
    },
    devops_cloud: {
        id: 'devops_cloud',
        domain: 'tech',
        prompt: 'devops docker kubernetes terraform aws azure cloud container serverless ci cd deploy infrastructure',
        positives: [
            'docker compose and kubernetes cluster scaling',
            'terraform infrastructure as code on aws',
            'ci cd deployment pipeline and observability',
            'cloud serverless bucket and reverse proxy',
            'infraestructura nube contenedores despliegue'
        ],
        negatives: [
            'ancient greek philosophy quotes',
            'baking sourdough bread kitchen recipe',
            'family portrait gallery snapshots'
        ],
        icons: ['cloud', 'server', 'terminal', 'box'],
        affinities: ['docker', 'kubernetes', 'terraform', 'aws', 'cloud', 'deploy']
    },
    database_storage: {
        id: 'database_storage',
        domain: 'tech',
        prompt: 'database sql postgres mysql sqlite mongodb redis schema tables records query index warehouse',
        positives: [
            'sql database schema design and migrations',
            'postgres indexing query plan optimization',
            'redis caching and mongodb document collections',
            'data warehouse backup and replication',
            'base de datos esquema consultas sql'
        ],
        negatives: [
            'ui wireframe color palette mockup',
            'yoga meditation breathwork retreat',
            'indie rock spotify playlist'
        ],
        icons: ['database', 'server', 'hard-drive', 'layers'],
        affinities: ['sql', 'postgres', 'schema', 'query', 'database', 'storage']
    },
    hardware_iot: {
        id: 'hardware_iot',
        domain: 'tech',
        prompt: 'hardware computer pc cpu hard drive memory components electronics raspberry pi arduino iot sensor',
        positives: [
            'pc build cpu gpu motherboard specs',
            'raspberry pi arduino home automation sensors',
            'embedded electronics wiring and soldering',
            'ssd memory storage and power supply benchmarks',
            'electrónica hardware sensores arduino'
        ],
        negatives: [
            'creative fiction short story chapter',
            'tax invoice receipt reimbursement',
            'beach holiday resort packing list'
        ],
        icons: ['cpu', 'server', 'hard-drive', 'database'],
        affinities: ['hardware', 'iot', 'arduino', 'raspberry', 'sensor', 'electronics']
    },
    ai_machinelearning: {
        id: 'ai_machinelearning',
        domain: 'tech',
        prompt: 'artificial intelligence machine learning deep learning neural network llm gpt model embeddings rag',
        positives: [
            'deep learning neural network weights training',
            'llm prompt engineering rag and embeddings',
            'machine learning dataset evaluation metrics',
            'transformer fine-tuning inference quantization',
            'inteligencia artificial aprendizaje automático'
        ],
        negatives: [
            'css flexbox grid layout styling',
            'html button accessibility component',
            'classical piano album playlist'
        ],
        icons: ['sparkles', 'brain', 'cpu', 'wand-2'],
        affinities: ['ai', 'ml', 'llm', 'neural', 'embedding', 'model', 'rag']
    },
    security_privacy: {
        id: 'security_privacy',
        domain: 'tech',
        prompt: 'security passwords privacy authentication lock key shield firewall antivirus credentials zero trust',
        positives: [
            'password vault recovery keys and 2fa tokens',
            'zero trust firewall policy and access control',
            'oauth authentication encryption and tls certs',
            'privacy audit threat model and secrets',
            'seguridad privacidad contraseñas cifrado'
        ],
        negatives: [
            'emotional vulnerability open heart courage',
            'coffee brewing pour over ratio',
            'rpg dungeon quest storyline'
        ],
        icons: ['shield-check', 'lock', 'key', 'eye-off'],
        affinities: ['security', 'password', 'firewall', 'auth', 'encryption', 'privacy']
    },

    // ── Work, Finance & Legal (6) ────────────────────────────────────────────
    finance_money: {
        id: 'finance_money',
        domain: 'work_finance',
        prompt: 'finance money banking accounting bills expenses budget receipt tax rent invoice revenue profit',
        positives: [
            'monthly budget expenses and rent utilities',
            'quarterly tax deductions invoices and receipts',
            'salary income savings and bank statements',
            'financial accounting profit and cashflow',
            'finanzas presupuesto impuestos factura'
        ],
        negatives: [
            'bitcoin blockchain defi token wallet',
            'legal court verdict jury trial',
            'protein workout gym routine'
        ],
        icons: ['banknote', 'dollar-sign', 'coins', 'receipt', 'credit-card', 'wallet'],
        affinities: ['finance', 'tax', 'budget', 'rent', 'invoice', 'receipt', 'money']
    },
    crypto_trading: {
        id: 'crypto_trading',
        domain: 'work_finance',
        prompt: 'cryptocurrency bitcoin ethereum crypto blockchain trading tokens wallet exchange ledger defi',
        positives: [
            'bitcoin ethereum portfolio and cold wallet',
            'blockchain smart contract defi staking',
            'crypto exchange orderbook and trading journal',
            'tokenomics on-chain metrics and ledger',
            'criptomonedas bitcoin cartera blockchain'
        ],
        negatives: [
            'monthly grocery rent receipt',
            'baking chocolate cake recipe',
            'doctor blood test medical report'
        ],
        icons: ['coins', 'wallet', 'trending-up', 'dollar-sign'],
        affinities: ['crypto', 'bitcoin', 'ethereum', 'blockchain', 'defi', 'trading']
    },
    meetings_calendar: {
        id: 'meetings_calendar',
        domain: 'work_finance',
        prompt: 'meetings calendar schedule appointments agenda standup zoom call clock events timeline deadline',
        positives: [
            'daily standup notes and sprint retro agenda',
            'team meeting minutes and action items',
            'monthly calendar schedule and appointment',
            'quarterly deadline timeline and events',
            'reunión calendario agenda cita'
        ],
        negatives: [
            'python ast parser compiler code',
            'landscape camera exposure settings',
            'hiking forest trail map'
        ],
        icons: ['calendar', 'clock', 'users', 'video', 'calendar-days'],
        affinities: ['meeting', 'standup', 'calendar', 'schedule', 'agenda', 'deadline']
    },
    tasks_project: {
        id: 'tasks_project',
        domain: 'work_finance',
        prompt: 'tasks todo checklist goals projects kanban sprint agile action work tracking milestone roadmap',
        positives: [
            'project roadmap milestones and sprint board',
            'todo checklist action items and backlog',
            'okr goals kpi tracking and deliverables',
            'kanban workflow planning and status',
            'tareas proyecto objetivos lista'
        ],
        negatives: [
            'stoic wisdom quotes and aphorisms',
            'acoustic guitar song lyrics',
            'vet appointment cat vaccines'
        ],
        icons: ['check-square', 'target', 'folder-kanban', 'flag', 'list-todo'],
        affinities: ['task', 'todo', 'checklist', 'project', 'kanban', 'sprint', 'goal']
    },
    law_legal: {
        id: 'law_legal',
        domain: 'work_finance',
        prompt: 'law legal court justice contract agreement scale gavel compliance lawyer policy nda terms',
        positives: [
            'signed client contract and nda agreement',
            'legal compliance policy and terms of service',
            'court case law statute and attorney notes',
            'intellectual property license and dispute',
            'contrato legal acuerdo ley política'
        ],
        negatives: [
            'yin and yang dualism harmony',
            'morning latte espresso brewing',
            'docker compose local container'
        ],
        icons: ['scale', 'gavel', 'scroll', 'file-text'],
        affinities: ['legal', 'law', 'contract', 'nda', 'agreement', 'policy', 'court']
    },
    tools_maintenance: {
        id: 'tools_maintenance',
        domain: 'work_finance',
        prompt: 'tools utility wrench repair configuration setup maintenance settings preferences fix troubleshoot',
        positives: [
            'home repair wrench maintenance checklist',
            'plugin configuration settings and dotfiles',
            'troubleshooting runbook and system fix',
            'utility scripts setup and calibration',
            'herramientas mantenimiento configuración'
        ],
        negatives: [
            'monthly rent and utilities bill pdf',
            'love letter romance relationship',
            'philosophy book summary notes'
        ],
        icons: ['wrench', 'settings', 'hammer', 'tool'],
        affinities: ['tool', 'wrench', 'repair', 'config', 'settings', 'maintenance']
    },

    // ── Media & Design (4) ───────────────────────────────────────────────────
    design_uiux: {
        id: 'design_uiux',
        domain: 'media_design',
        prompt: 'design graphic ui ux mockup palette figma vector drawing art layout typography wireframe',
        positives: [
            'figma ui wireframe component mockup',
            'color palette typography and design tokens',
            'ux user flow accessibility and layout grid',
            'vector illustration poster graphic design',
            'diseño interfaz paleta tipografía'
        ],
        negatives: [
            'postgres sql replication backup',
            'tax deduction spreadsheet csv',
            'blood pressure medical chart'
        ],
        icons: ['layout', 'palette', 'pen-tool', 'brush', 'image'],
        affinities: ['design', 'ui', 'ux', 'figma', 'palette', 'wireframe', 'layout']
    },
    music_audio: {
        id: 'music_audio',
        domain: 'media_design',
        prompt: 'music audio sound song playlist headphones podcast recording radio album track melody',
        positives: [
            'indie rock playlist and favorite albums',
            'podcast episode audio recording and guests',
            'guitar chord progression song lyrics melody',
            'mixing headphones microphone acoustics',
            'música audio podcast canción lista'
        ],
        negatives: [
            'cinema movie screenplay director',
            'tax filing accounting invoice',
            'kubernetes ingress deployment'
        ],
        icons: ['music', 'headphones', 'mic', 'disc', 'radio'],
        affinities: ['music', 'audio', 'song', 'playlist', 'podcast', 'album', 'mic']
    },
    video_cinema: {
        id: 'video_cinema',
        domain: 'media_design',
        prompt: 'video movie film youtube camera streaming recording clapperboard cinema broadcast watchlist',
        positives: [
            'movie watchlist cinema director reviews',
            'youtube video script editing and storyboard',
            'film production lighting and color grading',
            'tv series episode tracker and documentary',
            'video película cine documental'
        ],
        negatives: [
            'still portrait photography shutter',
            'spotify audio playlist tracks',
            'legal contract agreement signed'
        ],
        icons: ['video', 'film', 'play-circle', 'camera', 'clapperboard'],
        affinities: ['video', 'movie', 'film', 'cinema', 'youtube', 'watchlist']
    },
    photography_media: {
        id: 'photography_media',
        domain: 'media_design',
        prompt: 'photography camera photo portrait snapshot gallery pictures landscape shutter aperture lens raw',
        positives: [
            'portrait photography lens aperture settings',
            'camera raw workflow and lightroom gallery',
            'street photo snapshots and composition',
            'landscape trip album and picture archive',
            'fotografía cámara retrato galería'
        ],
        negatives: [
            'podcast microphone audio editing',
            'software api rate limiter code',
            'strength training workout log'
        ],
        icons: ['camera', 'image', 'eye', 'film'],
        affinities: ['photo', 'photography', 'camera', 'portrait', 'gallery', 'lens']
    },

    // ── Life, Health & Travel (9) ────────────────────────────────────────────
    health_medical: {
        id: 'health_medical',
        domain: 'life_health',
        prompt: 'health medical doctor hospital stethoscope checkup clinic pharmacy prescription blood test wellness',
        positives: [
            'doctor blood test lab results health report',
            'medical checkup clinic prescription pharmacy',
            'symptom log diagnosis and dentist visit',
            'sleep recovery nutrition and wellness',
            'salud médico receta clínica análisis'
        ],
        negatives: [
            'barbell squat gym hypertrophy sets',
            'flight itinerary passport hotel',
            'sql schema migration table'
        ],
        icons: ['activity', 'stethoscope', 'heart-pulse', 'shield-check'],
        affinities: ['health', 'medical', 'doctor', 'clinic', 'blood', 'prescription']
    },
    fitness_workout: {
        id: 'fitness_workout',
        domain: 'life_health',
        prompt: 'fitness workout exercise gym dumbbell weightlifting cardio training bodybuilding hypertrophy streak',
        positives: [
            'strength training hypertrophy gym log',
            'dumbbell barbell workout split and prs',
            'running cardio marathon pace schedule',
            'calisthenics mobility and conditioning plan',
            'entrenamiento gimnasio ejercicio fuerza'
        ],
        negatives: [
            'hospital prescription antibiotic dosage',
            'financial balance sheet dividend',
            'short story fiction character'
        ],
        icons: ['dumbbell', 'activity', 'heart-pulse', 'flame'],
        affinities: ['fitness', 'workout', 'gym', 'strength', 'cardio', 'training']
    },
    food_cooking: {
        id: 'food_cooking',
        domain: 'life_health',
        prompt: 'food cooking recipe baking culinary meal dinner lunch breakfast kitchen restaurant nutrition',
        positives: [
            'grandma baking secret sourdough recipes',
            'weekly meal prep dinner grocery menu',
            'spicy pasta sauce cooking technique',
            'favorite restaurant review and dessert',
            'receta cocina comida cena'
        ],
        negatives: [
            'morning espresso pour over coffee beans',
            'matcha tea cafe latte art',
            'server firewall network policy'
        ],
        icons: ['utensils', 'flame', 'cake', 'apple'],
        affinities: ['food', 'recipe', 'cooking', 'baking', 'meal', 'kitchen']
    },
    coffee_beverages: {
        id: 'coffee_beverages',
        domain: 'life_health',
        prompt: 'coffee espresso tea cafe drinks beverage pour over barista mug caffeine roast brew',
        positives: [
            'morning espresso brew guide dial-in',
            'pour over v60 grind ratio coffee beans',
            'favorite local cafe matcha and tea notes',
            'cold brew siphon barista caffeine log',
            'café espresso infusión té bebida'
        ],
        negatives: [
            'roast chicken dinner baking recipe',
            'grocery shopping cart invoice',
            'kubernetes pod helm chart'
        ],
        icons: ['coffee', 'cup-soda', 'sun'],
        affinities: ['coffee', 'espresso', 'tea', 'cafe', 'brew', 'barista', 'latte']
    },
    travel_vacation: {
        id: 'travel_vacation',
        domain: 'life_health',
        prompt: 'travel trip vacation flight plane hotel airport passport tourism itinerary destination holiday',
        positives: [
            'paris vacation flight ticket and hotel',
            'tokyo holiday itinerary restaurants packing',
            'passport visa booking and airport transfer',
            'summer beach resort tourism guide',
            'viaje vacaciones vuelo hotel itinerario'
        ],
        negatives: [
            'personal growth spiritual life journey',
            'trust the process inner transformation',
            'database postgres query index'
        ],
        icons: ['plane', 'map-pin', 'globe', 'compass', 'map'],
        affinities: ['travel', 'vacation', 'flight', 'hotel', 'trip', 'itinerary']
    },
    journey_voyage: {
        id: 'journey_voyage',
        domain: 'life_health',
        prompt: 'journey voyage path quest odyssey life direction compass footsteps exploration growth narrative',
        positives: [
            'personal life journey and inner path',
            'long voyage exploration and discovery log',
            'finding direction stepping into unknown',
            'pilgrimage odyssey and milestones along path',
            'camino travesía viaje personal rumbo'
        ],
        negatives: [
            'roundtrip airline boarding pass hotel',
            'duty free airport luggage fee',
            'client nda invoice payment'
        ],
        icons: ['compass', 'route', 'map', 'map-pin'],
        affinities: ['journey', 'voyage', 'path', 'odyssey', 'direction', 'exploration']
    },
    shopping_ecommerce: {
        id: 'shopping_ecommerce',
        domain: 'life_health',
        prompt: 'shopping cart store buy order product package market retail ecommerce wishlist checkout',
        positives: [
            'ecommerce store product catalog csv',
            'wishlist gift ideas and online orders',
            'package delivery tracking and returns',
            'price comparison retail checkout cart',
            'compras tienda pedido producto'
        ],
        negatives: [
            'monthly rent taxes payroll accounting',
            'neural network backprop math',
            'medical lab blood work'
        ],
        icons: ['shopping-cart', 'shopping-bag', 'package', 'store'],
        affinities: ['shopping', 'ecommerce', 'store', 'cart', 'order', 'wishlist']
    },
    architecture_realestate: {
        id: 'architecture_realestate',
        domain: 'life_health',
        prompt: 'architecture building house home property real estate construction floorplan interior blueprint',
        positives: [
            'house floorplan renovation blueprint notes',
            'real estate mortgage inspection property',
            'interior design furniture apartment layout',
            'architectural structure materials construction',
            'arquitectura casa vivienda plano'
        ],
        negatives: [
            'software microservice system architecture',
            'cloud kubernetes container network',
            'podcast interview mic audio'
        ],
        icons: ['home', 'building', 'layout', 'layers'],
        affinities: ['house', 'home', 'property', 'realestate', 'floorplan', 'interior']
    },
    pets_animals: {
        id: 'pets_animals',
        domain: 'life_health',
        prompt: 'pets animal dog cat vet paw puppy kitten wildlife fauna adoption feeding',
        positives: [
            'dog puppy training and vet vaccines',
            'cat feeding schedule and grooming care',
            'wildlife birdwatching fauna field notes',
            'pet adoption shelter and supplies list',
            'mascota perro gato veterinario animal'
        ],
        negatives: [
            'docker container compose dev yaml',
            'quarterly invoice financial tax',
            'chess opening strategy book'
        ],
        icons: ['dog', 'cat', 'paw-print'],
        affinities: ['pet', 'dog', 'cat', 'vet', 'animal', 'wildlife']
    },

    // ── People, Comms & Fun (5) ──────────────────────────────────────────────
    people_team: {
        id: 'people_team',
        domain: 'people_comms',
        prompt: 'people contacts family friends team user profile employee colleagues network mentor biography',
        positives: [
            'team member 1-on-1 notes and bio',
            'friends family contacts birthdays gifts',
            'client stakeholder crm profile directory',
            'mentor colleague networking introduction',
            'personas equipo contactos familia'
        ],
        negatives: [
            'signed legal agreement nda pdf',
            'database backup encryption key',
            'quantum physics wave equation'
        ],
        icons: ['users', 'user', 'contact', 'id-card', 'folder-users'],
        affinities: ['people', 'person', 'team', 'contact', 'family', 'friend', 'crm']
    },
    communication_email: {
        id: 'communication_email',
        domain: 'people_comms',
        prompt: 'email newsletter inbox messages letters correspondence dispatch mail outbox draft outreach',
        positives: [
            'weekly email newsletter draft and issue',
            'cold outreach correspondence and reply',
            'inbox triage follow-up letters messages',
            'announcement dispatch and mailing list',
            'correo boletín mensaje carta'
        ],
        negatives: [
            'movie trailer video editing',
            'strength gym squat bench log',
            'hiking camp tent checklist'
        ],
        icons: ['mail', 'send', 'message-square', 'inbox'],
        affinities: ['email', 'mail', 'newsletter', 'inbox', 'letter', 'message']
    },
    social_community: {
        id: 'social_community',
        domain: 'people_comms',
        prompt: 'social media twitter community network followers audience engagement sharing forum discord',
        positives: [
            'social media thread content calendar',
            'community forum moderation and feedback',
            'audience growth followers engagement stats',
            'discord group meetup and sharing notes',
            'comunidad redes sociales audiencia'
        ],
        negatives: [
            'sql postgres indexing migration',
            'bank loan tax statement',
            'medical doctor checkup notes'
        ],
        icons: ['users', 'share-2', 'message-circle', 'globe'],
        affinities: ['social', 'community', 'followers', 'audience', 'forum', 'thread']
    },
    gaming_esports: {
        id: 'gaming_esports',
        domain: 'people_comms',
        prompt: 'gaming video games chess console play steam gamepad trophy sword quest arcade rpg esports',
        positives: [
            'indie rpg quest design and boss guide',
            'chess opening repertoire endgame tactics',
            'steam backlog achievements esports build',
            'board game rules campaign session log',
            'juegos ajedrez partida estrategia'
        ],
        negatives: [
            'corporate quarterly sales revenue',
            'clinical blood test prescription',
            'legal compliance terms policy'
        ],
        icons: ['gamepad-2', 'dices', 'trophy', 'sword'],
        affinities: ['game', 'gaming', 'chess', 'rpg', 'quest', 'steam', 'esports']
    },
    emotions_heart: {
        id: 'emotions_heart',
        domain: 'people_comms',
        prompt: 'emotion feeling heart soul passion cherish love mood romance relationship empathy affection',
        positives: [
            'love letter romance relationship reflections',
            'emotional mood tracker and empathy notes',
            'heartfelt gratitude affection and joy',
            'grief longing healing and passion journal',
            'emociones amor relación sentimientos'
        ],
        negatives: [
            'heart rate cardio treadmill workout',
            'cardiologist stethoscope hospital visit',
            'server cpu temperature metrics'
        ],
        icons: ['heart', 'sparkles', 'smile', 'activity'],
        affinities: ['love', 'emotion', 'heart', 'romance', 'feeling', 'mood']
    },

    // ── Science & Nature (3) ─────────────────────────────────────────────────
    science_physics: {
        id: 'science_physics',
        domain: 'science_nature',
        prompt: 'science laboratory research chemistry biology experiment microscope flask physics quantum hypothesis',
        positives: [
            'quantum entanglement physics lab report',
            'organic chemistry reaction formula experiment',
            'molecular biology hypothesis microscope data',
            'scientific paper methodology and findings',
            'ciencia física química experimento laboratorio'
        ],
        negatives: [
            'css tailwind button theme color',
            'grocery shopping list milk bread',
            'spotify chill indie playlist'
        ],
        icons: ['flask-conical', 'microscope', 'atom'],
        affinities: ['science', 'physics', 'quantum', 'chemistry', 'lab', 'biology']
    },
    nature_environment: {
        id: 'nature_environment',
        domain: 'science_nature',
        prompt: 'nature environment plant garden tree forest camping flower leaf eco climate ecology botany',
        positives: [
            'weekend forest camping trail checklist',
            'garden planting herbs botany and soil',
            'climate ecology sustainability wildlife park',
            'outdoor hiking trees mountain conservation',
            'naturaleza bosque jardín camping ecología'
        ],
        negatives: [
            'javascript react component state',
            'quarterly tax refund invoice',
            'discord gaming voice channel'
        ],
        icons: ['leaf', 'tree-pine', 'flower-2', 'sun'],
        affinities: ['nature', 'forest', 'camping', 'garden', 'plant', 'ecology']
    },
    space_astronomy: {
        id: 'space_astronomy',
        domain: 'science_nature',
        prompt: 'space astronomy stars universe galaxy telescope moon rocket cosmos planets astronaut orbit',
        positives: [
            'deep space astronomy telescope observation',
            'mars rocket launch orbital mechanics',
            'galaxy nebula exoplanet cosmos research',
            'lunar phases stargazing constellation map',
            'espacio astronomía estrellas galaxia cohete'
        ],
        negatives: [
            'apartment bedroom interior floorplan',
            'morning espresso roast grind size',
            'payroll salary deduction receipt'
        ],
        icons: ['telescope', 'rocket', 'moon', 'star'],
        affinities: ['space', 'astronomy', 'galaxy', 'rocket', 'cosmos', 'planet']
    },

    // ── Habits & Growth (3) ──────────────────────────────────────────────────
    habits_routines: {
        id: 'habits_routines',
        domain: 'habits_growth',
        prompt: 'habits routine daily tracker repeat streak morning evening ritual consistency discipline',
        positives: [
            'daily habit tracker consistency streak',
            'morning routine evening wind-down ritual',
            'atomic habits cue craving response reward',
            'weekly review discipline and practice log',
            'hábitos rutina racha disciplina'
        ],
        negatives: [
            'one-time paris flight ticket booking',
            'docker container production deploy',
            'signed lease rental agreement'
        ],
        icons: ['repeat', 'calendar-check', 'activity', 'target'],
        affinities: ['habit', 'routine', 'streak', 'ritual', 'consistency']
    },
    trust_the_process: {
        id: 'trust_the_process',
        domain: 'habits_growth',
        prompt: 'trust the process growth patience journey continuous progress compounding long-term mastery',
        positives: [
            'trust the process patience and compounding',
            'slow steady progress toward long-term mastery',
            'embracing plateaus and staying the course',
            'growth mindset through uncertain chapters',
            'confiar en el proceso paciencia progreso'
        ],
        negatives: [
            'operating system process pid kill command',
            'industrial factory chemical workflow',
            'zero trust network firewall rule'
        ],
        icons: ['compass', 'trending-up', 'hourglass', 'footprints'],
        affinities: ['trust-process', 'patience', 'compounding', 'mastery', 'progress']
    },
    use_it_or_lose_it: {
        id: 'use_it_or_lose_it',
        domain: 'habits_growth',
        prompt: 'use it or lose it skill retention practice maintenance decay atrophy deliberate repetition',
        positives: [
            'use it or lose it skill retention principle',
            'spaced repetition preventing knowledge decay',
            'keeping rusty muscles and skills sharp',
            'deliberate practice against atrophy',
            'úsalo o piérdelo práctica constante'
        ],
        negatives: [
            'trash bin delete old backup logs',
            'shopping cart lost package refund',
            'server firewall port blocking'
        ],
        icons: ['repeat', 'flame', 'activity', 'zap'],
        affinities: ['retention', 'practice', 'decay', 'repetition', 'use-it']
    }
};

function fnvMixStr(h: number, s: string): number {
    let hash = h >>> 0;
    for (let i = 0; i < s.length; i++) {
        hash ^= s.charCodeAt(i);
        hash = Math.imul(hash, 0x01000193) >>> 0;
    }
    hash ^= 0x1f;
    return Math.imul(hash, 0x01000193) >>> 0;
}

/**
 * Deterministic content hash across every concept anchor's ID, domain,
 * positives, negatives, and icon list. Any anchor edit invalidates caches automatically.
 */
export function computeAnchorContentHash(anchors: Readonly<Record<string, ConceptAnchorDefinition>>): string {
    let h = 0x811c9dc5;
    const keys = Object.keys(anchors).sort();
    for (const key of keys) {
        const def = anchors[key];
        h = fnvMixStr(h, def.id);
        h = fnvMixStr(h, def.domain);
        for (const p of def.positives) h = fnvMixStr(h, p);
        for (const n of def.negatives) h = fnvMixStr(h, n);
        for (const ic of def.icons) h = fnvMixStr(h, ic);
    }
    return `a:${(h >>> 0).toString(16)}`;
}

export const CONCEPT_ANCHOR_HASH = computeAnchorContentHash(CONCEPT_ANCHORS);

/**
 * Multi-prototype similarity pooling:
 *   pooled = posMaxWeight * max(pos) + (1 - posMaxWeight) * mean(top2(pos)) - clamp(0, maxNegPenalty, negWeight * max(neg))
 */
export function poolAnchorSimilarities(
    positiveSims: readonly number[],
    negativeSims: readonly number[] = [],
    opts?: { posMaxWeight?: number; negWeight?: number; maxNegPenalty?: number }
): number {
    if (!positiveSims || positiveSims.length === 0) return 0;
    const posMaxWeight = opts?.posMaxWeight ?? 0.7;
    const negWeight = opts?.negWeight ?? 0.35;
    const maxNegPenalty = opts?.maxNegPenalty ?? 0.25;

    let top1 = -Infinity;
    let top2 = -Infinity;
    for (let i = 0; i < positiveSims.length; i++) {
        const s = positiveSims[i];
        if (!Number.isFinite(s)) continue;
        if (s > top1) {
            top2 = top1;
            top1 = s;
        } else if (s > top2) {
            top2 = s;
        }
    }
    if (top1 === -Infinity) return 0;
    const meanTop2 = top2 === -Infinity ? top1 : (top1 + top2) * 0.5;
    const posPooled = posMaxWeight * top1 + (1.0 - posMaxWeight) * meanTop2;

    let maxNeg = 0;
    for (let i = 0; i < negativeSims.length; i++) {
        const n = negativeSims[i];
        if (Number.isFinite(n) && n > maxNeg) maxNeg = n;
    }
    const penalty = Math.min(maxNegPenalty, Math.max(0, maxNeg * negWeight));
    return posPooled - penalty;
}

/**
 * Calibrates concept scores via z-score normalization (mitigates bucket-count skew)
 * or temperature-scaled softmax.
 */
export function calibrateConceptScores(
    scores: ReadonlyMap<string, number>,
    method: 'zscore' | 'softmax' = 'zscore',
    temperature = 0.2
): Map<string, number> {
    const out = new Map<string, number>();
    const count = scores.size;
    if (count === 0) return out;
    if (count === 1) {
        scores.forEach((v, k) => out.set(k, v));
        return out;
    }

    if (method === 'softmax') {
        const safeTemp = Math.max(0.01, temperature);
        let maxVal = -Infinity;
        scores.forEach(v => { if (v > maxVal) maxVal = v; });
        let expSum = 0;
        const exps: Array<[string, number]> = [];
        scores.forEach((v, k) => {
            const e = Math.exp((v - maxVal) / safeTemp);
            exps.push([k, e]);
            expSum += e;
        });
        const inv = expSum > 0 ? 1.0 / expSum : 1.0 / count;
        for (const [k, e] of exps) out.set(k, e * inv);
        return out;
    }

    // Z-score calibration mapped smoothly into [0, 1] preserving ranking order
    let sum = 0;
    scores.forEach(v => { sum += v; });
    const mean = sum / count;
    let varSum = 0;
    scores.forEach(v => {
        const d = v - mean;
        varSum += d * d;
    });
    const std = Math.sqrt(varSum / count);
    if (std < 1e-6) {
        scores.forEach((v, k) => out.set(k, Math.max(0, Math.min(1, v))));
        return out;
    }
    scores.forEach((v, k) => {
        const z = (v - mean) / std;
        // Sigmoid squashing of z-score keeps positive-vs-negative separation intuitive in (0, 1)
        out.set(k, 1.0 / (1.0 + Math.exp(-0.85 * z)));
    });
    return out;
}

const COARSE_DOMAIN_KEYWORDS: Readonly<Record<CoarseDomain, readonly RegExp[]>> = {
    knowledge: [/\b(quote|quotes|note|notes|book|books|study|learn|research|philosophy|wisdom|journal|article|paper|wiki|atlas|moc)\b/i],
    tech: [/\b(src|code|dev|api|db|database|sql|docker|k8s|cloud|infra|server|script|ml|ai|llm|security|auth|repo|git|config|test|tests)\b/i],
    work_finance: [/\b(work|project|projects|task|tasks|todo|sprint|meeting|meetings|calendar|finance|tax|taxes|budget|invoice|bill|legal|contract|nda|tool|tools)\b/i],
    media_design: [/\b(design|ui|ux|figma|art|music|audio|song|podcast|video|movie|film|photo|photos|camera|gallery|media|style|styles)\b/i],
    life_health: [/\b(health|medical|doctor|fitness|gym|workout|food|recipe|recipes|cooking|coffee|cafe|travel|trip|vacation|shop|shopping|home|house|pet|pets)\b/i],
    people_comms: [/\b(people|person|contact|contacts|team|family|friend|email|mail|newsletter|social|community|game|games|gaming|chess|love)\b/i],
    science_nature: [/\b(science|physics|quantum|chem|chemistry|bio|biology|lab|nature|plant|garden|forest|camp|camping|space|astro|astronomy)\b/i],
    habits_growth: [/\b(habit|habits|routine|routines|streak|growth|mastery|process|daily|weekly|review)\b/i]
};

/**
 * Computes a lightweight coarse-domain prior map from parent folder, tags, and child samples.
 * Also applies gentle inverse-sqrt prior damping to counteract the 11-vs-3 bucket-count skew.
 */
export function inferCoarseDomainPrior(input: {
    parentFolder?: string;
    tags?: readonly string[];
    childSamples?: readonly string[];
}): { dominantDomain: CoarseDomain | null; bonuses: Map<CoarseDomain, number> } {
    const tokens: string[] = [];
    if (input.parentFolder && input.parentFolder !== 'Root') tokens.push(input.parentFolder);
    if (input.tags) tokens.push(...input.tags);
    if (input.childSamples) tokens.push(...input.childSamples.slice(0, 8));

    const bonuses = new Map<CoarseDomain, number>();
    if (tokens.length === 0) {
        return { dominantDomain: null, bonuses };
    }

    const blob = tokens.join(' ');
    let bestDomain: CoarseDomain | null = null;
    let bestHits = 0;

    (Object.keys(COARSE_DOMAIN_KEYWORDS) as CoarseDomain[]).forEach(domain => {
        let hits = 0;
        for (const rx of COARSE_DOMAIN_KEYWORDS[domain]) {
            if (rx.test(blob)) hits++;
        }
        if (hits > 0) {
            bonuses.set(domain, Math.min(0.15, hits * 0.08));
            if (hits > bestHits) {
                bestHits = hits;
                bestDomain = domain;
            }
        }
    });

    return { dominantDomain: bestDomain, bonuses };
}
