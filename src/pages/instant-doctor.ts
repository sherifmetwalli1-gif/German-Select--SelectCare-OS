/**
 * Video consultation: who can be reached now, and the doctors to book
 * SelectCareOS™ Branding - Inspired by SurgeryBridge doctor-availability
 * 
 * Features:
 * - Doctors who are signed in and patients waiting (real numbers from /api/video/status)
 * - Link into the waiting room, links to booking
 * - Multi-language support
 */

import { Context } from 'hono'

// Complete German Select Medical Team for Instant Consultations
// Source: www.germanselect.org/our-team/
const INSTANT_DOCTORS = [
  // FOUNDERS & LEADERSHIP
  {
    id: 'dr-metwalli',
    name: 'Dr. med. Sherif Akram Metwalli, M.Sc.',
    title: 'Founder, CEO & CMO',
    specialization: 'Plastic & Reconstructive Surgery',
    avatar: 'SM',
    languages: ['German', 'English', 'Arabic']
  },
  // CHIEF BARIATRIC SURGEON
  {
    id: 'dr-sherif-aly',
    name: 'Dr. Sherif Aly, FACS',
    title: 'Chief Consultant Bariatric Surgery',
    specialization: 'Bariatric Surgery',
    avatar: 'SA',
    languages: ['German', 'English', 'Arabic']
  },
  // GENERAL SURGERY
  {
    id: 'dr-hesham-elzahi',
    name: 'Dr. Hesham El Zahi',
    title: 'Consultant General Surgery',
    specialization: 'General & GI Surgery',
    avatar: 'HE',
    languages: ['German', 'English', 'Arabic']
  },
  // CARDIOLOGY
  {
    id: 'dr-muller',
    name: 'Dr. K. Müller',
    title: 'Assoc. Prof., Deputy Head of Cardiology',
    specialization: 'Cardiology',
    avatar: 'KM',
    languages: ['German', 'English']
  },
  // ORTHOPEDICS
  {
    id: 'dr-weber',
    name: 'Dr. L. Weber',
    title: 'Senior Consultant, Head of Arthroscopy Unit',
    specialization: 'Orthopedics',
    avatar: 'LW',
    languages: ['German', 'English']
  },
  // ANESTHESIA
  {
    id: 'dr-koch',
    name: 'Dr. P. Koch',
    title: 'Dept. Head Anesthesia & Pain Management',
    specialization: 'Anesthesia & Pain Management',
    avatar: 'PK',
    languages: ['German', 'English']
  },
  {
    id: 'dr-hoffmann',
    name: 'Dr. J. Hoffmann',
    title: 'Consultant',
    specialization: 'Internal Medicine & Gastroenterology',
    avatar: 'JH',
    languages: ['German', 'English']
  }
];

export function instantDoctorPage(c: Context): string {
  const lang = c.req.query('lang') || 'en';
  
  // Translations
  const t: Record<string, Record<string, string>> = {
    en: {
      title: 'Talk to a Doctor by Video',
      subtitle: 'See which doctors are online now, or book a time that suits you',
      doctorsOnline: 'Doctors Online',
      patientsInQueue: 'In Queue',
      instantConnect: 'Online Waiting Room',
      instantConnectDesc: 'Join the waiting room when a doctor is online',
      connectNow: 'Go to the Waiting Room',
      perSession: 'per 30 min session',
      guaranteedResponse: 'You see the free times first',
      underMinutes: 'By Appointment',
      boardCertified: 'German-Trained Doctors',
      boardCertifiedDesc: 'See each profile',
      multiLanguage: 'Multi-Language',
      multiLanguageDesc: 'EN, DE, AR, FR supported',
      howItWorks: 'How It Works',
      step1Title: 'Choose',
      step1Desc: 'Join the waiting room or select a specific doctor',
      step2Title: 'Waiting Room',
      step2Desc: 'A doctor who is online accepts your call',
      step3Title: 'Video Consultation',
      step3Desc: 'You talk by video in your browser',
      step4Title: 'Next Steps',
      step4Desc: 'The doctor explains what comes next',
      availableDoctors: 'Our Doctors',
      selectDoctor: 'Select a Doctor',
      viewProfile: 'View Profile',
      bookNow: 'Book Now',
      online: 'Online',
      busy: 'Busy',
      offline: 'Offline',
      available: 'Available',
      languages: 'Languages',
      emergency: 'Emergency',
      emergencyDesc: 'Life-threatening situation?',
      emergencyCall: 'Call Emergency',
      emergencyNote: 'For immediate medical emergencies, call local emergency services',
      consultationFee: 'Consultation Fee',
    },
    de: {
      title: 'Arztgespräch per Video',
      subtitle: 'Sehen Sie, welche Ärzte gerade online sind, oder buchen Sie einen Termin',
      doctorsOnline: 'Ärzte Online',
      patientsInQueue: 'In Warteschlange',
      instantConnect: 'Online-Wartezimmer',
      instantConnectDesc: 'Gehen Sie ins Wartezimmer, wenn ein Arzt online ist',
      connectNow: 'Zum Wartezimmer',
      perSession: 'pro 30 Min. Sitzung',
      guaranteedResponse: 'Freie Zeiten vorab sehen',
      underMinutes: 'Mit Termin',
      boardCertified: 'In Deutschland ausgebildet',
      boardCertifiedDesc: 'Siehe Profile der Ärzte',
      multiLanguage: 'Mehrsprachig',
      multiLanguageDesc: 'EN, DE, AR, FR unterstützt',
      howItWorks: 'So funktioniert es',
      step1Title: 'Auswählen',
      step1Desc: 'Gehen Sie ins Wartezimmer oder wählen Sie einen bestimmten Arzt',
      step2Title: 'Wartezimmer',
      step2Desc: 'Ein Arzt, der online ist, nimmt Ihren Anruf an',
      step3Title: 'Video-Konsultation',
      step3Desc: 'Sie sprechen per Video im Browser',
      step4Title: 'Nächste Schritte',
      step4Desc: 'Der Arzt erklärt, wie es weitergeht',
      availableDoctors: 'Unsere Ärzte',
      selectDoctor: 'Wählen Sie einen Arzt',
      viewProfile: 'Profil ansehen',
      bookNow: 'Jetzt buchen',
      online: 'Online',
      busy: 'Beschäftigt',
      offline: 'Offline',
      available: 'Verfügbar',
      languages: 'Sprachen',
      emergency: 'Notfall',
      emergencyDesc: 'Lebensbedrohliche Situation?',
      emergencyCall: 'Notfall anrufen',
      emergencyNote: 'Bei sofortigen medizinischen Notfällen rufen Sie den lokalen Notdienst an',
      consultationFee: 'Konsultationsgebühr',
    },
    ar: {
      title: 'تحدث مع طبيب عبر الفيديو',
      subtitle: 'شاهد الأطباء المتصلين الآن أو احجز موعداً يناسبك',
      doctorsOnline: 'أطباء متصلين',
      patientsInQueue: 'في الانتظار',
      instantConnect: 'غرفة الانتظار',
      instantConnectDesc: 'ادخل غرفة الانتظار عندما يكون أحد الأطباء متصلاً',
      connectNow: 'إلى غرفة الانتظار',
      perSession: 'لكل جلسة 30 دقيقة',
      guaranteedResponse: 'ترى الأوقات المتاحة أولاً',
      underMinutes: 'بموعد',
      boardCertified: 'تدريب ألماني',
      boardCertifiedDesc: 'انظر ملف كل طبيب',
      multiLanguage: 'متعدد اللغات',
      multiLanguageDesc: 'يدعم EN, DE, AR, FR',
      howItWorks: 'كيف يعمل',
      step1Title: 'اختر',
      step1Desc: 'ادخل غرفة الانتظار أو اختر طبيباً محدداً',
      step2Title: 'غرفة الانتظار',
      step2Desc: 'يقبل مكالمتك طبيب متصل',
      step3Title: 'استشارة فيديو',
      step3Desc: 'تتحدثان عبر الفيديو في المتصفح',
      step4Title: 'الخطوات التالية',
      step4Desc: 'يشرح لك الطبيب ما يلي',
      availableDoctors: 'أطباؤنا',
      selectDoctor: 'اختر طبيباً',
      viewProfile: 'عرض الملف',
      bookNow: 'احجز الآن',
      online: 'متصل',
      busy: 'مشغول',
      offline: 'غير متصل',
      available: 'متاح',
      languages: 'اللغات',
      emergency: 'طوارئ',
      emergencyDesc: 'حالة تهدد الحياة؟',
      emergencyCall: 'اتصل بالطوارئ',
      emergencyNote: 'للحالات الطبية الطارئة، اتصل بخدمات الطوارئ المحلية',
      consultationFee: 'رسوم الاستشارة',
    },
    fr: {
      title: 'Parler à un médecin en vidéo',
      subtitle: 'Voyez quels médecins sont en ligne ou réservez un rendez-vous',
      doctorsOnline: 'Médecins en ligne',
      patientsInQueue: 'En attente',
      instantConnect: 'Salle d\'attente en ligne',
      instantConnectDesc: 'Entrez dans la salle d\'attente quand un médecin est en ligne',
      connectNow: 'Vers la salle d\'attente',
      perSession: 'par session de 30 min',
      guaranteedResponse: 'Créneaux libres visibles avant',
      underMinutes: 'Sur rendez-vous',
      boardCertified: 'Formés en Allemagne',
      boardCertifiedDesc: 'Voir chaque profil',
      multiLanguage: 'Multilingue',
      multiLanguageDesc: 'EN, DE, AR, FR supportés',
      howItWorks: 'Comment ça marche',
      step1Title: 'Choisir',
      step1Desc: 'Entrez dans la salle d\'attente ou choisissez un médecin',
      step2Title: 'Salle d\'attente',
      step2Desc: 'Un médecin en ligne accepte votre appel',
      step3Title: 'Consultation Vidéo',
      step3Desc: 'Vous parlez en vidéo dans votre navigateur',
      step4Title: 'Et ensuite',
      step4Desc: 'Le médecin explique la suite',
      availableDoctors: 'Nos médecins',
      selectDoctor: 'Sélectionner un médecin',
      viewProfile: 'Voir profil',
      bookNow: 'Réserver',
      online: 'En ligne',
      busy: 'Occupé',
      offline: 'Hors ligne',
      available: 'Disponible',
      languages: 'Langues',
      emergency: 'Urgence',
      emergencyDesc: 'Situation mettant la vie en danger?',
      emergencyCall: 'Appeler les urgences',
      emergencyNote: 'Pour les urgences médicales immédiates, appelez les services d\'urgence locaux',
      consultationFee: 'Frais de consultation',
    }
  };
  
  const tr = t[lang] || t.en;
  const isRTL = lang === 'ar';
  
  return `<!DOCTYPE html>
<html lang="${lang}" dir="${isRTL ? 'rtl' : 'ltr'}">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>${tr.title} - SelectCareOS™</title>
    <meta name="description" content="${tr.subtitle}">
    <link rel="stylesheet" href="/static/vendor/inter/inter.css">
    <link rel="stylesheet" href="/static/vendor/fontawesome/css/all.min.css">
    <style>
        :root {
            --navy: #001F3F;
            --navy-light: #003366;
            --gold: #C9A227;
            --gold-light: #E8D5A3;
            --cream: #F8F6F0;
            --coral: #FF6B35;
            --green: #22C55E;
        }
        
        body {
            font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
            background: var(--cream);
        }
        
        .bg-navy { background-color: var(--navy); }
        .bg-gold { background-color: var(--gold); }
        .bg-cream { background-color: var(--cream); }
        .text-navy { color: var(--navy); }
        .text-gold { color: var(--gold); }
        .border-gold { border-color: var(--gold); }
        
        .gradient-navy {
            background: linear-gradient(135deg, var(--navy) 0%, #002244 50%, #001530 100%);
        }
        
        .gradient-gold {
            background: linear-gradient(135deg, var(--gold) 0%, #D4AF37 100%);
        }
        
        /* Glassmorphism */
        .glass {
            background: rgba(255, 255, 255, 0.1);
            backdrop-filter: blur(10px);
            border: 1px solid rgba(255, 255, 255, 0.2);
        }
        
        .glass-dark {
            background: rgba(0, 31, 63, 0.8);
            backdrop-filter: blur(10px);
            border: 1px solid rgba(201, 162, 39, 0.2);
        }
        
        /* Cards */
        .card {
            background: white;
            border-radius: 20px;
            box-shadow: 0 4px 20px rgba(0, 31, 63, 0.08);
            transition: all 0.3s ease;
        }
        
        .card:hover {
            box-shadow: 0 8px 30px rgba(0, 31, 63, 0.15);
            transform: translateY(-4px);
        }
        
        /* Doctor Cards */
        .doctor-card {
            position: relative;
            overflow: hidden;
        }
        
        .doctor-card::before {
            content: '';
            position: absolute;
            top: 0;
            ${isRTL ? 'right' : 'left'}: 0;
            width: 4px;
            height: 100%;
            background: var(--gold);
            transform: scaleY(0);
            transition: transform 0.3s ease;
        }
        
        .doctor-card:hover::before {
            transform: scaleY(1);
        }
        
        /* Status Indicators */
        .status-online {
            background: var(--green);
            animation: pulse 2s infinite;
        }
        
        .status-busy {
            background: #F59E0B;
            animation: pulse 2s infinite;
        }
        
        .status-offline {
            background: #9CA3AF;
        }
        
        @keyframes pulse {
            0%, 100% { opacity: 1; }
            50% { opacity: 0.5; }
        }
        
        /* Buttons */
        .btn-gold {
            background: var(--gold);
            color: var(--navy);
            padding: 14px 28px;
            border-radius: 12px;
            font-weight: 600;
            transition: all 0.3s;
            display: inline-block;
            text-decoration: none;
        }
        
        .btn-gold:hover {
            background: #B8922A;
            transform: translateY(-2px);
            box-shadow: 0 8px 20px rgba(201, 162, 39, 0.4);
        }
        
        .btn-navy {
            background: var(--navy);
            color: white;
            padding: 14px 28px;
            border-radius: 12px;
            font-weight: 600;
            transition: all 0.3s;
        }
        
        .btn-navy:hover {
            background: var(--navy-light);
        }
        
        .btn-outline {
            background: transparent;
            border: 2px solid var(--gold);
            color: var(--gold);
            padding: 12px 26px;
            border-radius: 12px;
            font-weight: 600;
            transition: all 0.3s;
        }
        
        .btn-outline:hover {
            background: var(--gold);
            color: var(--navy);
        }
        
        .btn-emergency {
            background: #DC2626;
            color: white;
            padding: 14px 28px;
            border-radius: 12px;
            font-weight: 600;
            transition: all 0.3s;
            animation: emergency-pulse 1.5s infinite;
        }
        
        @keyframes emergency-pulse {
            0%, 100% { box-shadow: 0 0 0 0 rgba(220, 38, 38, 0.4); }
            50% { box-shadow: 0 0 0 10px rgba(220, 38, 38, 0); }
        }
        
        /* Step numbers */
        .step-number {
            width: 48px;
            height: 48px;
            background: var(--gold);
            color: var(--navy);
            border-radius: 50%;
            display: flex;
            align-items: center;
            justify-content: center;
            font-weight: 700;
            font-size: 18px;
        }
        
        /* Timer animation */
        .timer-display {
            font-family: 'Courier New', monospace;
            font-size: 3rem;
            font-weight: 700;
            color: var(--gold);
        }
        
        /* Avatar gradient ring */
        .avatar-ring {
            background: linear-gradient(135deg, var(--gold), var(--navy));
            padding: 3px;
            border-radius: 50%;
        }
        
        .avatar-inner {
            background: white;
            border-radius: 50%;
            width: 100%;
            height: 100%;
            display: flex;
            align-items: center;
            justify-content: center;
            font-weight: 700;
            color: var(--navy);
        }
        
        /* Bottom nav */
        .bottom-nav {
            position: fixed;
            bottom: 0;
            left: 0;
            right: 0;
            background: white;
            border-top: 1px solid #E5E7EB;
            padding: 8px 0 max(20px, env(safe-area-inset-bottom));
            z-index: 100;
        }
        
        .bottom-nav .nav-item {
            display: flex;
            flex-direction: column;
            align-items: center;
            padding: 8px 12px;
            color: #9CA3AF;
            font-size: 10px;
            text-decoration: none;
            transition: all 0.2s;
        }
        
        .bottom-nav .nav-item:hover { color: #6B7280; }
        .bottom-nav .nav-item.active { color: var(--gold); }
        .bottom-nav .nav-item i { font-size: 22px; margin-bottom: 4px; }
        
        main { padding-bottom: 100px; }
        
        /* Loading shimmer */
        @keyframes shimmer {
            0% { background-position: -200% 0; }
            100% { background-position: 200% 0; }
        }
        
        .shimmer {
            background: linear-gradient(90deg, #f0f0f0 25%, #e0e0e0 50%, #f0f0f0 75%);
            background-size: 200% 100%;
            animation: shimmer 1.5s infinite;
        }
        
        /* Video call button animation */
        .video-btn {
            position: relative;
            overflow: hidden;
        }
        
        .video-btn::after {
            content: '';
            position: absolute;
            top: -50%;
            left: -50%;
            width: 200%;
            height: 200%;
            background: linear-gradient(45deg, transparent, rgba(255,255,255,0.3), transparent);
            transform: rotate(45deg);
            animation: shine 3s infinite;
        }
        
        @keyframes shine {
            0% { transform: translateX(-100%) rotate(45deg); }
            100% { transform: translateX(100%) rotate(45deg); }
        }
        
        /* Connection animation */
        .connecting-dots span {
            animation: dots 1.4s infinite ease-in-out;
            animation-fill-mode: both;
        }
        
        .connecting-dots span:nth-child(1) { animation-delay: -0.32s; }
        .connecting-dots span:nth-child(2) { animation-delay: -0.16s; }
        
        @keyframes dots {
            0%, 80%, 100% { transform: scale(0); }
            40% { transform: scale(1); }
        }
    </style>
    <link rel="stylesheet" href="/static/site.css">
</head>
<body class="bg-cream">
    <!-- Navigation -->
    <nav class="bg-navy py-4 px-6 sticky top-0 z-50 shadow-lg">
        <div class="max-w-7xl mx-auto flex items-center justify-between">
            <a href="/" class="text-white text-xl font-bold">
                SelectCare<span class="text-gold">OS</span>™
            </a>
            <div class="flex items-center gap-4">
                <!-- Language Selector -->
                <select id="langSelect" onchange="changeLang(this.value)" class="bg-white/10 text-white border border-white/20 rounded-lg px-3 py-2 text-sm">
                    <option value="en" ${lang === 'en' ? 'selected' : ''}>🇬🇧 EN</option>
                    <option value="de" ${lang === 'de' ? 'selected' : ''}>🇩🇪 DE</option>
                    <option value="ar" ${lang === 'ar' ? 'selected' : ''}>🇸🇦 AR</option>
                    <option value="fr" ${lang === 'fr' ? 'selected' : ''}>🇫🇷 FR</option>
                </select>
                <a href="/booking" class="btn-gold text-sm py-2 px-4">
                    <i class="fas fa-calendar-check ${isRTL ? 'ml-2' : 'mr-2'}"></i>Book
                </a>
            </div>
        </div>
    </nav>

    <main>
        <!-- Hero Section with Live Stats -->
        <section class="gradient-navy py-16 px-6">
            <div class="max-w-6xl mx-auto">
                <div class="text-center mb-10">
                    <h1 class="text-4xl md:text-5xl font-bold text-white mb-4">
                        ${tr.title}
                    </h1>
                    <p class="text-xl text-white/70 max-w-2xl mx-auto">
                        ${tr.subtitle}
                    </p>
                </div>
                
                <!-- Live Stats Grid -->
                <div class="grid grid-cols-2 max-w-xl mx-auto gap-4 mb-10">
                    <div class="glass rounded-2xl p-6 text-center">
                        <div class="text-4xl font-bold text-gold" id="doctorsOnline">–</div>
                        <p class="text-white/70 text-sm">${tr.doctorsOnline}</p>
                    </div>
                    <div class="glass rounded-2xl p-6 text-center">
                        <div class="text-4xl font-bold text-white" id="queueCount">–</div>
                        <p class="text-white/70 text-sm">${tr.patientsInQueue}</p>
                    </div>
                    </div>
                
                <!-- Instant Connect Card -->
                <div class="max-w-xl mx-auto">
                    <div class="card p-8 text-center border-2 border-gold">
                        <div class="w-20 h-20 mx-auto bg-gold/10 rounded-full flex items-center justify-center mb-6">
                            <i class="fas fa-video text-gold text-3xl"></i>
                        </div>
                        <h2 class="text-2xl font-bold text-navy mb-2">${tr.instantConnect}</h2>
                        <p class="text-gray-600 mb-6">${tr.instantConnectDesc}</p>
                        
                        <button onclick="startInstantConnect()" class="btn-gold video-btn w-full text-lg py-4 mb-4">
                            <i class="fas fa-video ${isRTL ? 'ml-2' : 'mr-2'}"></i>${tr.connectNow}
                        </button>
                        
                        <div class="flex items-center justify-center gap-2 text-sm text-gray-500">
                            <span class="font-bold text-navy">€50</span>
                            <span>/ ${tr.perSession}</span>
                        </div>
                        
                        <!-- Features -->
                        <div class="grid grid-cols-3 gap-4 mt-8 pt-8 border-t">
                            <div class="text-center">
                                <div class="w-10 h-10 mx-auto bg-green-100 rounded-full flex items-center justify-center mb-2">
                                    <i class="fas fa-calendar-check text-green-600"></i>
                                </div>
                                <p class="text-xs font-semibold text-navy">${tr.underMinutes}</p>
                                <p class="text-xs text-gray-500">${tr.guaranteedResponse}</p>
                            </div>
                            <div class="text-center">
                                <div class="w-10 h-10 mx-auto bg-blue-100 rounded-full flex items-center justify-center mb-2">
                                    <i class="fas fa-certificate text-blue-600"></i>
                                </div>
                                <p class="text-xs font-semibold text-navy">${tr.boardCertified}</p>
                                <p class="text-xs text-gray-500">${tr.boardCertifiedDesc}</p>
                            </div>
                            <div class="text-center">
                                <div class="w-10 h-10 mx-auto bg-purple-100 rounded-full flex items-center justify-center mb-2">
                                    <i class="fas fa-globe text-purple-600"></i>
                                </div>
                                <p class="text-xs font-semibold text-navy">${tr.multiLanguage}</p>
                                <p class="text-xs text-gray-500">${tr.multiLanguageDesc}</p>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </section>

        <!-- How It Works -->
        <section class="py-16 px-6 bg-white">
            <div class="max-w-6xl mx-auto">
                <h2 class="text-3xl font-bold text-navy text-center mb-12">${tr.howItWorks}</h2>
                
                <div class="grid md:grid-cols-4 gap-8">
                    <div class="text-center">
                        <div class="step-number mx-auto mb-4">1</div>
                        <h3 class="font-bold text-navy mb-2">${tr.step1Title}</h3>
                        <p class="text-sm text-gray-600">${tr.step1Desc}</p>
                    </div>
                    <div class="text-center">
                        <div class="step-number mx-auto mb-4">2</div>
                        <h3 class="font-bold text-navy mb-2">${tr.step2Title}</h3>
                        <p class="text-sm text-gray-600">${tr.step2Desc}</p>
                    </div>
                    <div class="text-center">
                        <div class="step-number mx-auto mb-4">3</div>
                        <h3 class="font-bold text-navy mb-2">${tr.step3Title}</h3>
                        <p class="text-sm text-gray-600">${tr.step3Desc}</p>
                    </div>
                    <div class="text-center">
                        <div class="step-number mx-auto mb-4">4</div>
                        <h3 class="font-bold text-navy mb-2">${tr.step4Title}</h3>
                        <p class="text-sm text-gray-600">${tr.step4Desc}</p>
                    </div>
                </div>
            </div>
        </section>

        <!-- Available Doctors -->
        <section class="py-16 px-6 bg-cream">
            <div class="max-w-6xl mx-auto">
                <div class="flex items-center justify-between mb-8">
                    <h2 class="text-3xl font-bold text-navy">${tr.availableDoctors}</h2>
                </div>
                
                <div class="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
                    ${INSTANT_DOCTORS.map(doctor => `
                        <div class="card doctor-card p-6 cursor-pointer" onclick="selectDoctor('${doctor.id}')">
                            <div class="flex items-start gap-4">
                                <!-- Avatar with status -->
                                <div class="relative">
                                    <div class="avatar-ring w-16 h-16">
                                        <div class="avatar-inner text-xl">${doctor.avatar}</div>
                                    </div>
                                </div>
                                
                                <div class="flex-1">
                                    <h3 class="font-bold text-navy">${doctor.name}</h3>
                                    <p class="text-sm text-gold">${doctor.specialization}</p>
                                    <p class="text-xs text-gray-500">${doctor.title}</p>
                                </div>
                            </div>
                            
                            <!-- Languages -->
                            <div class="mt-4 pt-4 border-t">
                                <div class="flex items-center gap-2 mb-3">
                                    <i class="fas fa-globe text-gold text-sm"></i>
                                    <span class="text-xs text-gray-600">${doctor.languages.join(', ')}</span>
                                </div>
                                
                                <!-- Status & Action -->
                                <div class="flex items-center justify-between">
                                    <a href="/doctor/${doctor.id}" class="text-xs text-gold hover:underline">${tr.viewProfile}</a>
                                    <a href="/booking?doctor=${doctor.id}" onclick="event.stopPropagation()" class="btn-gold text-xs py-2 px-4">${tr.bookNow}</a>
                                </div>
                            </div>
                        </div>
                    `).join('')}
                </div>
            </div>
        </section>

        <!-- Emergency Section -->
        <section class="py-12 px-6 bg-red-50 border-y-2 border-red-200">
            <div class="max-w-4xl mx-auto text-center">
                <div class="inline-flex items-center gap-3 mb-4">
                    <i class="fas fa-exclamation-triangle text-red-600 text-2xl"></i>
                    <h2 class="text-2xl font-bold text-red-700">${tr.emergency}</h2>
                </div>
                <p class="text-red-600 mb-6">${tr.emergencyDesc}</p>
                
                <a href="tel:112" class="btn-emergency inline-flex items-center gap-2">
                    <i class="fas fa-phone-alt"></i>
                    ${tr.emergencyCall} (112)
                </a>
                
                <p class="text-sm text-red-500 mt-4">
                    <i class="fas fa-info-circle ${isRTL ? 'ml-1' : 'mr-1'}"></i>
                    ${tr.emergencyNote}
                </p>
            </div>
        </section>
    </main>

    <!-- Bottom Navigation -->
    <nav class="bottom-nav">
        <div class="flex justify-around items-center max-w-md mx-auto">
            <a href="/" class="nav-item">
                <i class="fas fa-home"></i>
            </a>
            <a href="/services" class="nav-item">
                <i class="fas fa-concierge-bell"></i>
            </a>
            <a href="/instant-doctor" class="nav-item active">
                <i class="fas fa-video"></i>
            </a>
            <a href="/doctors" class="nav-item">
                <i class="fas fa-user-md"></i>
            </a>
            <a href="/dashboard" class="nav-item">
                <i class="fas fa-user"></i>
            </a>
        </div>
    </nav>

    <script>
        const LANG = '${['en', 'de', 'ar', 'fr'].includes(lang) ? lang : 'en'}';
        function changeLang(l) { window.location.href = '/instant-doctor?lang=' + l; }
        function selectDoctor(id) { window.location.href = '/doctor/' + id; }
        // The waiting room and the call live on their own page, which loads no outside scripts.
        function startInstantConnect() { window.location.href = '/video?lang=' + LANG; }
        // Real numbers only: doctors who are signed in and taking calls, patients who are waiting.
        async function updateLiveStats() {
            const s = await fetch('/api/video/status').then((r) => (r.ok ? r.json() : null)).then((j) => j && j.data).catch(() => null);
            document.getElementById('doctorsOnline').textContent = s ? s.doctorsOnline : '–';
            document.getElementById('queueCount').textContent = s ? s.waiting : '–';
        }
        updateLiveStats();
        setInterval(updateLiveStats, 15000);
    </script>
</body>
</html>`;
}
